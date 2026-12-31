package app.riftboundarena.fan;

import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves card images from the card hosts with "Access-Control-Allow-Origin: *", so the 3D renderer
 * may upload them as WebGL textures. Downloaded files are kept in a size-capped LRU disk cache
 * (file modification time = last use), which also makes them available offline.
 *
 * The download happens lazily on the first read of the response stream, not inside
 * shouldInterceptRequest itself, so one slow image does not hold up other requests.
 */
final class CardImageProxy {

    private static final String TAG = "RiftboundArena";
    /** Keep in sync with desktop/main.js. */
    private static final String[] HOSTS = {"cmsassets.rgpub.io", "wiki.leagueoflegends.com"};
    /** The app's own origin (WebViewAssetLoader domain) and the path that mirrors the card hosts. */
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_PATH = "/cardimg/";
    private static final long MAX_CACHE_BYTES = 400L * 1024 * 1024;
    private static final long MAX_FILE_BYTES = 12L * 1024 * 1024;
    private static final int TIMEOUT_MS = 12000;

    private final File dir;
    /** Approximate total size of the cache, -1 = not measured yet. */
    private long cacheBytes = -1;

    CardImageProxy(File cacheDir) {
        dir = new File(cacheDir, "cardimg");
    }

    /** Returns null if the request is not for a card host; the caller then handles it as before. */
    WebResourceResponse intercept(WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            return null;
        }
        if (APP_HOST.equalsIgnoreCase(uri.getHost())) {
            // Same-origin form /cardimg/<card host>/<path> (see src/cardimg.js): no CORS involved.
            String path = uri.getEncodedPath();
            if (path == null || !path.startsWith(APP_PATH)) {
                return null;
            }
            String remote = "https://" + path.substring(APP_PATH.length());
            if (uri.getEncodedQuery() != null) {
                remote += "?" + uri.getEncodedQuery();
            }
            uri = Uri.parse(remote);
            if (!isCardHost(uri.getHost())) {
                return empty("text/plain", 404, "Not Found");
            }
        } else if (!isCardHost(uri.getHost())) {
            return null;
        }
        String method = request.getMethod();
        if ("OPTIONS".equalsIgnoreCase(method)) {
            return empty(mimeFor(uri), 204, "No Content");
        }
        if ("HEAD".equalsIgnoreCase(method)) {
            return empty(mimeFor(uri), 200, "OK");
        }
        if (!"GET".equalsIgnoreCase(method)) {
            return null;
        }
        String userAgent = null;
        Map<String, String> requestHeaders = request.getRequestHeaders();
        if (requestHeaders != null) {
            userAgent = requestHeaders.get("User-Agent");
        }
        WebResourceResponse cached = fromCache(uri);
        if (cached != null) {
            return cached;
        }
        InputStream body = new LazyStream(uri.toString(), userAgent);
        return new WebResourceResponse(mimeFor(uri), null, 200, "OK", corsHeaders(), body);
    }

    /** A cached picture with its real type and length, or null if it has to be downloaded. */
    private WebResourceResponse fromCache(Uri uri) {
        try {
            File file = new File(dir, key(uri.toString()));
            long length = file.length();
            if (!file.isFile() || length == 0) {
                return null;
            }
            String mime = sniff(file, mimeFor(uri));
            file.setLastModified(System.currentTimeMillis());
            Map<String, String> headers = corsHeaders();
            headers.put("Content-Length", Long.toString(length));
            return new WebResourceResponse(mime, null, 200, "OK", headers, new FileInputStream(file));
        } catch (IOException e) {
            return null;
        }
    }

    /** MIME type from the first bytes; the host may send another format than the name says. */
    private static String sniff(File file, String fallback) throws IOException {
        byte[] b = new byte[12];
        try (InputStream in = new FileInputStream(file)) {
            if (in.read(b) < 12) {
                return fallback;
            }
        }
        if ((b[0] & 0xff) == 0x89 && b[1] == 'P') return "image/png";
        if ((b[0] & 0xff) == 0xff && (b[1] & 0xff) == 0xd8) return "image/jpeg";
        if (b[0] == 'R' && b[1] == 'I' && b[8] == 'W' && b[9] == 'E') return "image/webp";
        return fallback;
    }

    private static boolean isCardHost(String host) {
        for (String h : HOSTS) {
            if (h.equalsIgnoreCase(host)) {
                return true;
            }
        }
        return false;
    }

    private static String mimeFor(Uri uri) {
        String p = uri.getPath() == null ? "" : uri.getPath().toLowerCase(Locale.ROOT);
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".avif")) return "image/avif";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "image/png";
    }

    private static Map<String, String> corsHeaders() {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        h.put("Access-Control-Allow-Headers", "*");
        h.put("Cross-Origin-Resource-Policy", "cross-origin");
        h.put("Cache-Control", "public, max-age=31536000, immutable");
        return h;
    }

    private static WebResourceResponse empty(String mime, int status, String reason) {
        return new WebResourceResponse(mime, null, status, reason, corsHeaders(),
                new ByteArrayInputStream(new byte[0]));
    }

    /** Cached file for the URL, downloading it first if necessary. */
    private File obtain(String url, String userAgent) throws IOException {
        File file = new File(dir, key(url));
        if (file.isFile() && file.length() > 0) {
            file.setLastModified(System.currentTimeMillis());
            return file;
        }
        if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("cannot create cache dir");
        }
        File tmp = File.createTempFile("rbimg_", ".tmp", dir);
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            c.setRequestProperty("Accept", "image/webp,image/png,image/*;q=0.8");
            if (userAgent != null) {
                c.setRequestProperty("User-Agent", userAgent);
            }
            int status = c.getResponseCode();
            String type = c.getContentType();
            // Never cache error pages or bot-check HTML as a card image.
            if (status != 200 || type == null || !type.startsWith("image/")) {
                throw new IOException("HTTP " + status + " " + type);
            }
            long expected = c.getContentLength();
            long total = 0;
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > MAX_FILE_BYTES) {
                        throw new IOException("file too large");
                    }
                    out.write(buf, 0, n);
                }
            }
            if (total == 0 || (expected >= 0 && total != expected)) {
                throw new IOException("incomplete download");
            }
            if (!tmp.renameTo(file)) {
                throw new IOException("rename failed");
            }
            added(total);
            return file;
        } finally {
            if (tmp.exists() && !tmp.delete()) {
                Log.w(TAG, "cannot delete " + tmp);
            }
            if (c != null) {
                c.disconnect();
            }
        }
    }

    /** Accounts for a new file and drops the least recently used ones when over the cap. */
    private synchronized void added(long bytes) {
        if (cacheBytes >= 0) {
            cacheBytes += bytes;
            if (cacheBytes <= MAX_CACHE_BYTES) {
                return;
            }
        }
        File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        long sum = 0;
        final Map<File, Long> used = new HashMap<>();
        for (File f : files) {
            sum += f.length();
            used.put(f, f.lastModified());
        }
        if (sum > MAX_CACHE_BYTES) {
            Arrays.sort(files, new Comparator<File>() {
                @Override
                public int compare(File a, File b) {
                    return Long.compare(used.get(a), used.get(b));
                }
            });
            for (File f : files) {
                if (sum <= MAX_CACHE_BYTES * 9 / 10) {
                    break;
                }
                if (f.getName().endsWith(".tmp")
                        && System.currentTimeMillis() - used.get(f) < 10 * 60 * 1000) {
                    continue; // download in progress
                }
                long len = f.length();
                if (f.delete()) {
                    sum -= len;
                }
            }
        }
        cacheBytes = sum;
    }

    private static String key(String url) throws IOException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(url.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format(Locale.ROOT, "%02x", b & 0xff));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    /** Opens (and if needed downloads) the file when the WebView first reads from the stream. */
    private final class LazyStream extends InputStream {
        private final String url;
        private final String userAgent;
        private InputStream in;
        private IOException failure;

        LazyStream(String url, String userAgent) {
            this.url = url;
            this.userAgent = userAgent;
        }

        private InputStream in() throws IOException {
            if (failure != null) {
                throw failure;
            }
            if (in == null) {
                try {
                    in = new FileInputStream(obtain(url, userAgent));
                } catch (IOException | RuntimeException e) {
                    // The image element gets an error and the game draws its own card face.
                    Log.w(TAG, "card image failed: " + url + " (" + e.getMessage() + ")");
                    failure = new IOException("card image unavailable", e);
                    throw failure;
                }
            }
            return in;
        }

        @Override
        public int read() throws IOException {
            return in().read();
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            return in().read(b, off, len);
        }

        @Override
        public long skip(long n) throws IOException {
            return in().skip(n);
        }

        @Override
        public int available() throws IOException {
            return in().available();
        }

        @Override
        public void close() throws IOException {
            if (in != null) {
                in.close();
            }
        }
    }
}
