'use strict';
const { app, BrowserWindow, Menu, net, protocol, screen, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// Keep in sync with app/src/main/java/app/riftboundarena/fan/CardImageProxy.java
const CARD_HOSTS = new Set(['cmsassets.rgpub.io', 'wiki.leagueoflegends.com']);
const APP_ORIGIN = 'app://riftbound';
const APP_DIR = path.join(__dirname, 'app');

// A fixed, secure origin: localStorage (decks, settings), clipboard and WebRTC behave like on https.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Some image hosts reject unknown clients, so present a plain Chrome user agent.
app.userAgentFallback = app.userAgentFallback
  .replace(/ (Electron|riftbound-arena|RiftboundArena|Riftbound Arena)\/\S+/gi, '');

let win = null;

const openExternal = url => { if (/^https?:\/\//i.test(url)) shell.openExternal(url).catch(() => {}); };

function serveApp() {
  protocol.handle('app', request => {
    const { host, pathname } = new URL(request.url);
    let file = null;
    try { file = path.join(APP_DIR, decodeURIComponent(pathname)); } catch (e) { /* malformed URL */ }
    if (host !== 'riftbound' || !file || !file.startsWith(APP_DIR + path.sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// Card images need CORS headers to be usable as WebGL textures.
function addCardCors(ses) {
  const redirected = new Set();   // ids of requests that started on a card host and were redirected
  ses.webRequest.onHeadersReceived((details, callback) => {
    let card = redirected.has(details.id);
    try { card = card || CARD_HOSTS.has(new URL(details.url).hostname); } catch (e) { /* ignore */ }
    if (!card) return callback({});
    if (details.statusCode >= 300 && details.statusCode < 400) redirected.add(details.id);
    else redirected.delete(details.id);
    const headers = {};
    for (const [name, value] of Object.entries(details.responseHeaders || {})) {
      if (!/^(access-control-allow-(origin|credentials)|cross-origin-resource-policy)$/i.test(name)) headers[name] = value;
    }
    headers['Access-Control-Allow-Origin'] = ['*'];
    headers['Cross-Origin-Resource-Policy'] = ['cross-origin'];
    callback({ responseHeaders: headers });
  });
}

function restrictPermissions(ses) {
  const allowed = new Set(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'pointerLock']);
  const ok = (permission, url) => allowed.has(permission) && String(url || '').startsWith(APP_ORIGIN);
  ses.setPermissionRequestHandler((wc, permission, callback) => callback(ok(permission, wc.getURL())));
  ses.setPermissionCheckHandler((wc, permission, origin) => ok(permission, origin));
}

const stateFile = () => path.join(app.getPath('userData'), 'window.json');

function loadState() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; } catch (e) { /* first start */ }
  const out = { width: 1600, height: 900, maximized: !!s.maximized, fullscreen: !!s.fullscreen };
  if (Number.isFinite(s.width) && Number.isFinite(s.height)) { out.width = s.width; out.height = s.height; }
  const area = screen.getPrimaryDisplay().workAreaSize;
  out.width = Math.max(1024, Math.min(out.width, area.width));
  out.height = Math.max(600, Math.min(out.height, area.height));
  // Restore the position only if it is still on a connected screen.
  const visible = Number.isFinite(s.x) && Number.isFinite(s.y) && screen.getAllDisplays().some(({ workArea: a }) =>
    s.x < a.x + a.width - 100 && s.x + out.width > a.x + 100 && s.y >= a.y - 10 && s.y < a.y + a.height - 100);
  if (visible) { out.x = s.x; out.y = s.y; }
  return out;
}

function saveState() {
  if (!win || win.isDestroyed()) return;
  const state = Object.assign(win.getNormalBounds(), { maximized: win.isMaximized(), fullscreen: win.isFullScreen() });
  try { fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch (e) { /* not critical */ }
}

function createWindow() {
  const state = loadState();
  win = new BrowserWindow({
    x: state.x, y: state.y, width: state.width, height: state.height,
    minWidth: 1024, minHeight: 600,
    title: 'Riftbound Arena',
    backgroundColor: '#0B1630',
    icon: path.join(APP_DIR, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  if (state.maximized) win.maximize();
  if (state.fullscreen) win.setFullScreen(true);
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);
  win.on('closed', () => { win = null; });

  const wc = win.webContents;
  wc.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      if (!input.isAutoRepeat) win.setFullScreen(!win.isFullScreen());
    }
  });
  wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (event, url) => {
    if (url.startsWith(APP_ORIGIN + '/')) return;
    event.preventDefault();
    openExternal(url);
  });
  win.loadURL(APP_ORIGIN + '/index.html');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    serveApp();
    addCardCors(session.defaultSession);
    restrictPermissions(session.defaultSession);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
