// Card art on the 3D board when the image host sends no CORS headers (plain browser). node build.js && node test/r3.faces.js
// Placeholder pictures come from a local server: /nocors/... like the real host in a browser, /cors/... like inside the app.
const http = require('http'), path = require('path'), fs = require('fs'), zlib = require('zlib');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const L = require('./shots-lib');
const OUT = path.resolve(__dirname, 'out/shots'); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; return c; };
const sleep = L.sleep;

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); const out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return out; };
// a gaudy picture that cannot be mistaken for a generated face: white frame, magenta title bar on top, colour per file, diagonal
function png(w, h, seed) {
  let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const raw = Buffer.alloc((w * 3 + 1) * h), base = [60 + s % 160, 60 + (s >> 8) % 160, 60 + (s >> 16) % 160];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; const c = x < 30 || y < 30 || x > w - 31 || y > h - 31 ? [245, 245, 245] : y < h * .18 ? [230, 30, 200] : Math.abs(x / w - y / h) < .04 ? [20, 20, 20] : base; raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const server = http.createServer((q, res) => {
  const m = /^\/(cors|nocors)\/.*?(\d+)x(\d+)\.png$/.exec(q.url); const head = { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=600' };
  if (m && m[1] === 'cors') head['Access-Control-Allow-Origin'] = '*';
  res.writeHead(m ? 200 : 404, head); res.end(m ? png(+m[2] / 2 | 0, +m[3] / 2 | 0, q.url) : '');
});

async function open(w, h, mode, mobile) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext(mobile ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });
  const page = await ctx.newPage(); page.__mobile = mobile; const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|CORS policy/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  if (mobile) page.__cdp = await ctx.newCDPSession(page);
  await page.route(/^https:/, r => r.abort());
  await page.goto('file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell&fx=voll&r3=1&r3q=0&r3fps=3&r3test=1');
  await page.evaluate(base => { RB.Images.get = id => base + '/' + id + (/^bf_/.test(id) ? '-1038x744.png' : '-744x1039.png'); }, 'http://127.0.0.1:' + server.address().port + '/' + mode);
  return { page, browser, errors };
}
const ev = (page, fn, arg) => page.evaluate(fn, arg);
// every DOM face against the projected corners of its mesh; every visible face-up board card has one, static backs have none
const check = page => ev(page, () => {
  const R = RB.R3.debug; R.renderOnce(.016); const c = R.ctx, used = R.faces ? R.faces.slots : new Map(), v = c.v3;
  let worst = 0; const missing = [], leaked = [];
  for (const [e, s] of used) {
    const G = e.face.geometry; G.computeBoundingBox(); const b = G.boundingBox;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) { v.set(x, 0, z).applyMatrix4(e.face.matrixWorld).project(c.camera); const X = (v.x + 1) / 2 * c.w, Y = (1 - v.y) / 2 * c.h; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    // corners are rounded, so the DOM box (of the square element) equals the box of the mesh bounds
    const r = s.el.getBoundingClientRect(); worst = Math.max(worst, Math.abs(r.left - x0), Math.abs(r.right - x1), Math.abs(r.top - y0), Math.abs(r.bottom - y1));
  }
  const all = [...c.cards.entries.values(), ...c.cards.leaving];
  for (const e of all) { if (!e.root.visible) continue; const still = !(e.anim || e.out || e.lunge || e.shake) && !['picked', 'selected'].includes(e.it.glow); const up = !e.it.back && e.tx && e.tx.dom;
    if (up && !used.has(e)) missing.push(e.key); if (e.it.back && still && used.has(e)) leaked.push(e.key); }
  return { n: used.size, worst: +worst.toFixed(2), missing, leaked, turned: [...used.keys()].filter(e => Math.abs(e.root.rotation.y) > 1.5).length, backs: all.filter(e => e.it.back).length, visible: [...used.values()].filter(s => s.el.isConnected && s.el.style.display !== 'none').length };
});
const good = (t, tag) => ok(t.n > 0 && t.visible === t.n && t.worst < 3 && !t.missing.length && !t.leaked.length, tag + ' ' + JSON.stringify(t));
async function shot(page, name) {
  await ev(page, () => { const R = RB.R3; R.debug.setFpsCap(.001); R.debug.setTier(1); R.debug.renderOnce(2); R.debug.renderOnce(2); });
  await sleep(500); await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 180000 });
  await ev(page, () => { RB.R3.debug.setTier(0); RB.R3.debug.setFpsCap(3); });
}

async function browserCase() {
  const { page, browser, errors } = await open(1440, 900, 'nocors');
  await L.startAIGame(page); for (let i = 0; i < 30; i++) await L.botStep(page); await sleep(1500);
  const st = await ev(page, () => RB.R3.debug.stats());
  ok(st.img.domArt > 0 && st.img.imgOk === 0 && await ev(page, () => !!document.querySelector('.r3-faces') && !!document.querySelector('.r3-over') && !document.querySelector('.r3-hint')), 'no CORS: DOM faces on, no hint ' + JSON.stringify(st.img));
  ok(await ev(page, () => { const e = document.elementFromPoint(700, 400); return !e || !e.closest('.r3-faces, .r3-over'); }), 'the layers do not take the pointer');
  // static board
  let T = 1e6; const clock = (ms, dt) => ev(page, ([ms, dt]) => { RB.R3.debug.clock(ms); if (dt) RB.R3.debug.renderOnce(dt); }, [ms, dt]);
  await clock(T += 60000, 2); await clock(T, 2); good(await check(page), 'static board: aligned');
  await shot(page, 'r3-faces-1440');
  await clock(null);
  // play a unit and follow it
  let play = null;
  for (let i = 0; i < 40 && !play; i++) {
    play = await ev(page, () => { const S = RB.UI._S, v = S.view, d = v.decision; if (!d || d.kind !== 'main' || d.player !== v.me || (v.chain || []).length || S.vq.length) return null; for (const id of Object.keys(S.plays)) { const a = S.plays[id].find(a => a.type === 'play' && a.to); if (a && S.loc[id] && S.loc[id].zone === 'hand' && /unit/i.test(RB.Engine.cardInfo(S.loc[id].card.defId).type)) { RB.R3.debug.clock(2e7); RB.UI._X.send(a); return { id }; } } return null; });
    if (!play) await L.botStep(page);
  }
  if (ok(play, 'played a unit')) {
    const seen = [];
    for (const t of [16, 120, 220, 320, 3500]) { await clock(2e7 + t, .1); const r = await check(page); const p = await ev(page, id => { const R = RB.R3.debug; const e = R.ctx.cards.get(id); const s = R.faces.slots.get(e); if (!s) return null; const b = s.el.getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2), Math.round(b.width)]; }, play.id); seen.push(p); good(r, '  flight t=' + t); }
    ok(seen.every(p => p) && Math.hypot(seen[0][0] - seen[4][0], seen[0][1] - seen[4][1]) > 40, 'the art travels with the card ' + JSON.stringify(seen));
  }
  // exhaust: a rune turns by 90 degrees, its art turns with it
  await clock(null);
  for (let i = 0; i < 40; i++) { if (await ev(page, () => !!RB.R3.debug.ctx.layout.items.find(it => it.zone === 'runes' && Math.abs(it.rot) > 1))) break; await L.botStep(page); }
  await clock(3e7, 2); await clock(3e7, 2);
  const t = await check(page); good(t, 'with exhausted cards: aligned');
  ok(t.turned > 0, 'exhausted (turned) cards carry art: ' + t.turned);
  ok(await ev(page, () => { const R = RB.R3.debug; const e = [...R.faces.slots.keys()].find(e => e.it.zone === 'runes' && Math.abs(e.it.rot) > 1); if (!e) return false; const r = R.faces.slots.get(e).el.getBoundingClientRect(); return r.width > r.height; }), 'an exhausted rune face is wider than high');
  await shot(page, 'r3-faces-exh-1440');
  // face-down: a card turned over shows the back picture, never the front
  const flip = await ev(page, () => { const R = RB.R3.debug; const [e, s] = [...R.faces.slots].find(([e]) => e.it.zone === 'runes'); const front = s.img.src; e.root.rotation.z = Math.PI; e.root.updateMatrixWorld(true); R.faces.render(R.ctx.cards, R.ctx.camera, R.ctx.parts.scene, null); const now = R.faces.slots.get(e); const res = !now || now.img.src !== front; e.root.rotation.z = 0; return res; });
  ok(flip, 'turned over: front art is not shown');
  // hover preview still has its picture
  const p = await ev(page, () => { const R = RB.R3.debug; const e = [...R.ctx.cards.entries.values()].find(e => e.it.zone === 'runes' && e.it.mine); return R.screenOf(e.key); });
  await page.mouse.move(700, 60); await clock(null); await ev(page, () => RB.R3.debug.renderOnce(.1)); await page.mouse.move(p.x, p.y); await ev(page, () => RB.R3.debug.renderOnce(.1)); await sleep(900);
  ok(await ev(page, () => { const pv = RB.UI._S.el.preview; return pv.style.display !== 'none' && [...pv.querySelectorAll('img')].some(i => i.naturalWidth > 0); }), 'hover preview shows art');
  ok(await ev(page, () => !RB.R3.debug.error), 'no render errors'); ok(!errors.length, 'no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function loadCase() {
  const { page, browser, errors } = await open(1440, 900, 'nocors');
  await L.startAIGame(page); for (let i = 0; i < 6; i++) await L.botStep(page); await sleep(1500);
  await ev(page, () => { RB.R3.debug.renderOnce(2); }); await sleep(500); await ev(page, () => RB.R3.debug.renderOnce(2));
  // load: 40 cards
  const ms = await ev(page, () => { const R = RB.R3.debug, c = R.ctx, cards = c.cards, src = [...R.faces.slots.keys()][0]; const real = cards.entries, fake = new Map(); for (let i = 0; i < 40; i++) { const root = new src.root.constructor(), m = new src.face.constructor(src.face.geometry, src.faceM); m.position.y = src.face.position.y; root.add(m); root.rotation.copy(src.root.rotation); root.scale.copy(src.root.scale); root.position.x = -8 + (i % 10) * 1.7; root.position.z = -3 + (i / 10 | 0) * 2; cards.scene.add(root); fake.set(i, Object.assign({}, src, { key: 'f' + i, root, face: m })); }
    const list = { scene: cards.scene, entries: fake, leaving: [] }; let t = performance.now(); R.faces.render(list, c.camera, c.parts.scene, null); const first = performance.now() - t; t = performance.now(); for (let i = 0; i < 5; i++) R.faces.render(list, c.camera, c.parts.scene, null); const again = (performance.now() - t) / 5; const n = R.faces.slots.size; for (const e of fake.values()) cards.scene.remove(e.root); R.renderOnce(.016); return { n, first: +first.toFixed(1), again: +again.toFixed(1), pool: document.querySelectorAll('.r3-face').length }; });
  ok(ms.n === 40 && ms.pool <= 60, '40 cards: layer cost (SwiftShader, incl. overlay pass) ' + JSON.stringify(ms));
  // off and on again
  await ev(page, () => { document.querySelector('[data-act="settings"]').click(); }); await ev(page, () => document.querySelector('[data-engine="0"]').click()); await sleep(600);
  ok(await ev(page, () => !document.querySelector('.r3-faces') && !document.querySelector('.r3-over')), 'Classic: layers removed');
  await ev(page, () => document.querySelector('[data-engine="1"]').click()); await sleep(1500); await ev(page, () => { RB.R3.debug.renderOnce(2); RB.R3.debug.renderOnce(2); });
  await sleep(800); await ev(page, () => RB.R3.debug.renderOnce(2));
  ok(await ev(page, () => !!document.querySelector('.r3-faces') && RB.R3.debug.faces.slots.size > 0), 'and back again');
  ok(await ev(page, () => !RB.R3.debug.error), 'no render errors'); ok(!errors.length, 'no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function mobileCase() {
  const { page, browser, errors } = await open(915, 412, 'nocors', true);
  await L.startAIGame(page); for (let i = 0; i < 40; i++) await L.botStep(page); await sleep(1500);
  await ev(page, () => { RB.R3.debug.clock(5e7); RB.R3.debug.renderOnce(2); RB.R3.debug.renderOnce(2); });
  good(await check(page), 'mobile 915: aligned'); await shot(page, 'r3-faces-915');
  ok(!errors.length, 'mobile: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function appCase() {
  const { page, browser, errors } = await open(1440, 900, 'cors');
  await L.startAIGame(page); for (let i = 0; i < 20; i++) await L.botStep(page); await sleep(2000);
  const st = await ev(page, () => { RB.R3.debug.renderOnce(2); return RB.R3.debug.stats(); });
  ok(st.img.imgOk > 0 && st.img.domArt === 0 && await ev(page, () => !document.querySelector('.r3-faces') && !document.querySelector('.r3-over')), 'with CORS (app path): WebGL textures, no DOM faces ' + JSON.stringify(st.img));
  await shot(page, 'r3-faces-app-1440');
  ok(!errors.length, 'app path: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
server.listen(0, '127.0.0.1', async () => {
  const parts = { browser: browserCase, load: loadCase, mobile: mobileCase, app: appCase }, only = process.env.R3_PART;
  for (const k of Object.keys(parts)) if (!only || only === k) { try { await parts[k](); } catch (e) { ok(false, k + ': ' + e.message); } }
  console.log(bad ? bad + ' FAILED' : 'R3 faces: all passed'); server.close(); process.exit(bad ? 1 : 0);
});
