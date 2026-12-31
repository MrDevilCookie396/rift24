(function (root) { const RB = root.RB;
// Self test for CI (.github/workflows/android-e2e.yml): index.html#selftest-cardimg loads card pictures the way the
// 3D renderer does, uploads them as WebGL textures, reads the pixels back and logs "RB-SELFTEST RESULT:PASS|FAIL".
if (!root.location || root.location.hash !== '#selftest-cardimg') return;
const log = m => console.log('RB-SELFTEST ' + m);
const load = url => new Promise((ok, fail) => {
  const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
  const t = setTimeout(() => fail(new Error('timeout')), 40000);
  im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); fail(new Error('image load error')); }; im.src = url;
});
function upload(gl, im) {
  const k = Math.min(1, 1024 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  while (gl.getError() !== gl.NO_ERROR) { /* clear old errors */ }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const px = new Uint8Array(c.width * c.height * 4); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const err = gl.getError(); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
  if (err !== gl.NO_ERROR) throw new Error('gl error ' + err);
  const colors = new Set(); for (let i = 0; i < px.length; i += 4 * 97) colors.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
  if (colors.size < 16) throw new Error('blank texture (' + colors.size + ' colors)');
  return c.width + 'x' + c.height + ', ' + colors.size + ' colors';
}
async function run() {
  const urls = ['annie_fiery', 'bf_altar', 'rune_fury'].map(id => RB.Images.get(id));
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2') || cv.getContext('webgl');
  log('start ' + root.location.origin + ' | ' + navigator.userAgent);
  if (!gl) { log('RESULT:FAIL no WebGL'); return; }
  let bad = 0;
  for (const remote of urls) {
    const url = RB.CardImg.url(remote);
    try { log('ok ' + url + ' ' + upload(gl, await load(url))); } catch (e) { bad++; log('failed ' + url + ' ' + (e && e.message)); }
  }
  // information only, does not count: would the remote address also work (CORS headers added by the app)?
  try { log('INFO direct cross-origin: ok ' + upload(gl, await load(urls[0] + '?direct=1'))); } catch (e) { log('INFO direct cross-origin: failed ' + (e && e.message)); }
  log(bad ? 'RESULT:FAIL ' + bad + ' of ' + urls.length + ' images' : 'RESULT:PASS');
}
run().catch(e => log('RESULT:FAIL ' + (e && e.stack || e)));
})(typeof globalThis !== 'undefined' ? globalThis : this);
