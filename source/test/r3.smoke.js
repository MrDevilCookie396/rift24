// R3 (new 3D engine) smoke test. node build.js && node test/r3.smoke.js   (env: R3_STEPS, R3_SHOTS=0, R3_PART=anim|main|mobile|2v2)
// Headless WebGL = SwiftShader (slow): plays on the Low tier with a capped frame rate, switches to High only for screenshots.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'), fs = require('fs');
const L = require('./shots-lib');
const HTML = 'file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell&fx=voll&r3=1&r3q=0&r3fps=3&r3test=1';
const OUT = path.resolve(__dirname, 'out/shots'); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; return c; };
const sleep = L.sleep;

async function open(w, h, mobile) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext(mobile ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });
  const page = await ctx.newPage(); page.__mobile = mobile; const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  if (mobile) page.__cdp = await ctx.newCDPSession(page);
  await page.goto(HTML);
  return { page, browser, errors };
}
const r3 = (page, fn, arg) => page.evaluate(fn, arg);
async function shots(page, tag) {
  if (process.env.R3_SHOTS === '0') return;
  for (const [biome, view] of [['highland', 'seated'], ['cliffs', 'seated'], ['valley', 'top']]) {
    await r3(page, ([biome, view]) => { localStorage.setItem('rb.r3cam', view); const R = RB.R3; R.debug.setFpsCap(.001); R.debug.setTier(2); R.debug.setBiome(biome); R.setView(); R.debug.renderOnce(2); R.debug.renderOnce(2); }, [biome, view]);
    await page.screenshot({ path: path.join(OUT, 'r3-' + biome + '-' + tag + '.png'), timeout: 120000 });
  }
  await r3(page, () => { const R = RB.R3; localStorage.removeItem('rb.r3cam'); R.debug.setBiome(null); R.debug.setTier(0); R.debug.setFpsCap(3); R.setView(); });
}
const nonBlank = page => r3(page, () => { const c = RB.R3.debug.ctx; RB.R3.debug.renderOnce(2); const k = document.createElement('canvas'); k.width = 64; k.height = 40; const g = k.getContext('2d'); g.drawImage(c.cv, 0, 0, 64, 40); const d = g.getImageData(0, 0, 64, 40).data, set = new Set(); for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3)); return set.size; });
// DOM card elements of the board must each have a 3D card at the same place
const coverage = page => r3(page, () => { RB.R3.debug.renderOnce(.016); const S = RB.UI._S, els = new Set([...RB.R3.debug.ctx.cards.entries.values()].map(e => e.it.el)); const dom = [...S.el.table.querySelectorAll('.bd3d .card[data-card-id]')]; const miss = dom.filter(e => !els.has(e)); return { dom: dom.length, missing: miss.length, what: miss.slice(0, 4).map(e => e.getAttribute('data-zone') + ':' + e.parentNode.parentNode.className), n: els.size }; });
// layout rule: every card sits upright or at exactly 90 degrees, and no two cards on the board overlap (deck stacks and opponents' fans excluded)
const tidy = page => r3(page, () => { RB.R3.debug.renderOnce(.016); const list = [...RB.R3.debug.ctx.cards.entries.values()].filter(e => !/^(deck|rdeck|oh)/.test(e.key)).map(e => { const it = e.it, turned = Math.abs(it.rot || 0) > .01; let w = (e.land ? 1.4 : 1) * it.s, h = (e.land ? 1 : 1.4) * it.s; if (turned) [w, h] = [h, w]; return { k: e.key, x: it.x, z: it.z, w, h, rot: it.rot || 0 }; });
  const tilted = list.filter(a => a.rot !== 0 && Math.abs(Math.abs(a.rot) - Math.PI / 2) > 1e-6).map(a => a.k), over = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if ((a.w + b.w) / 2 - Math.abs(a.x - b.x) > .02 && (a.h + b.h) / 2 - Math.abs(a.z - b.z) > .02) over.push(a.k + '/' + b.k); }
  return { n: list.length, tilted, over: over.slice(0, 6) }; });
const checkTidy = async (page, tag) => { const t = await tidy(page); ok(!t.tilted.length && !t.over.length, tag + ': ' + t.n + ' board cards in clean slots (upright or 90 deg, no overlap) ' + [...t.tilted, ...t.over].join(' ')); };
async function playTo(page, pred, max) { for (let i = 0; i < max; i++) { const st = await page.evaluate(L.probe); if (st.over) return false; if (await pred(st)) return true; await L.botStep(page); } return false; }
const myMain = st => st.dkind === 'main' && st.dme === 1 && !st.setup && st.chain === 0;

async function main() {
  const { page, browser, errors } = await open(1440, 900);
  await L.startAIGame(page);
  ok(await r3(page, () => RB.R3.active && document.documentElement.classList.contains('r3on') && !!document.querySelector('canvas.r3-canvas')), 'R3 active with #r3=1');
  ok(await r3(page, () => getComputedStyle(document.querySelector('.table .bd3d')).opacity === '0' && !document.querySelector('canvas.w3d')), 'DOM board hidden, World3D off');
  const colors = await nonBlank(page); ok(colors > 60, 'canvas renders (distinct colours in thumbnail: ' + colors + ')');
  const st = await r3(page, () => RB.R3.debug.stats());
  ok(['legend', 'champ', 'deck', 'trash', 'runes', 'base'].every(k => st.zones.filter(z => z === k).length === 2) && st.zones.filter(z => z === 'bf').length === 2, 'all zones in scene for both seats + battlefields: ' + st.zones.join(' '));
  // runes on the board -> 3D click opens the same popover as the DOM board
  const gotRunes = await playTo(page, async s => myMain(s) && await r3(page, () => !!document.querySelector('.rlane.me .card[data-card-id]') && !RB.UI._S.popover), 40);
  if (ok(gotRunes, 'reached own main phase with runes')) {
    const cov = await coverage(page); ok(cov.missing === 0, 'every DOM board card has a 3D card (' + cov.dom + ' cards, ' + cov.n + ' meshes) ' + cov.what);
    await page.keyboard.press('Escape'); await r3(page, () => RB.R3.debug.renderOnce(2));
    const p = await r3(page, () => { const e = [...document.querySelectorAll('.rlane.me .card[data-card-id]')].pop(); const id = e.getAttribute('data-card-id'); const o = RB.R3.debug.screenOf(id); const h = RB.R3.debug.pickAt(o.x, o.y); return { x: o.x, y: o.y, id, hit: h && h.card && h.card.id, top: document.elementFromPoint(o.x, o.y).className }; });
    ok(p.hit === p.id && /r3-canvas/.test(p.top), 'ray at a 3D rune hits that rune (' + p.hit + ')');
    const items = () => page.evaluate(() => [...document.querySelectorAll('.popover .pop-item span')].map(e => e.textContent).join(' | '));
    await page.mouse.click(p.x, p.y); await sleep(250); const via3d = await items();
    await page.keyboard.press('Escape'); await sleep(150);
    await r3(page, id => document.querySelector('.rlane.me .card[data-card-id="' + id + '"]').click(), p.id); await sleep(250); const viaDom = await items();
    ok(/Exhaust/.test(via3d) && via3d === viaDom, 'pick = same action as DOM click: "' + via3d + '"');
    await page.keyboard.press('Escape'); await sleep(100);
    // hover -> zoom preview, right click -> pinned preview
    await page.mouse.move(700, 60); await r3(page, () => RB.R3.debug.renderOnce(.1)); await sleep(200);
    await page.mouse.move(p.x, p.y); await r3(page, () => RB.R3.debug.renderOnce(.1)); await sleep(700);
    ok(await r3(page, () => RB.UI._S.el.preview.style.display !== 'none'), 'hovering a 3D card shows the big card preview');
    await page.mouse.move(700, 60); await r3(page, () => RB.R3.debug.renderOnce(.1)); await sleep(200);
    await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(200);
    ok(await r3(page, () => RB.UI._S.pinned && RB.UI._S.el.preview.style.display !== 'none'), 'right click pins the zoom');
    await r3(page, () => RB.UI._X.hidePreview()); await page.mouse.move(700, 60);
  }
  // drag a hand card onto the 3D base / a 3D battlefield
  let dragged = null;
  for (let t = 0; t < 30 && !dragged; t++) {
    if (!await playTo(page, async s => myMain(s) && s.playable > 0, 30)) break;
    await page.keyboard.press('Escape'); await r3(page, () => RB.R3.debug.renderOnce(2));
    const d = await r3(page, () => { const S = RB.UI._S; const c = [...document.querySelectorAll('.hand-me .card.playable')].find(e => (S.plays[e.getAttribute('data-card-id')] || []).some(a => a.to)); if (!c) return null; const id = c.getAttribute('data-card-id'); const to = S.plays[id].find(a => a.to).to; const dest = document.querySelector('.table [data-dest="' + to + '"]').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { id, to, a: { x: r.left + r.width / 2, y: r.top + 30 }, b: { x: dest.left + dest.width * .7, y: dest.top + dest.height * .5 } }; });
    if (!d) { await page.keyboard.press('e'); await L.botStep(page); continue; }
    await L.drag(page, d.a, d.b); await sleep(600);
    dragged = await r3(page, d => ({ left: !document.querySelector('.hand-me .card[data-card-id="' + d.id + '"]'), ui: !!(RB.UI._S.popover || (RB.UI._S.view.decision || {}).kind !== 'main'), to: d.to }), d);
  }
  ok(dragged && (dragged.left || dragged.ui), 'dragging a hand card onto a 3D zone plays it (' + JSON.stringify(dragged) + ')');
  // play several turns with the bot
  const t0 = (await page.evaluate(L.probe)).turn; let steps = 0; const N = +process.env.R3_STEPS || 110;
  for (; steps < N; steps++) { const r = await L.botStep(page); if (r.did === 'over') break; if (r.st.turn >= t0 + 4) break; }
  const t1 = (await page.evaluate(L.probe)).turn; ok(t1 >= t0 + 2 || steps < N, 'bot played turns ' + t0 + ' -> ' + t1 + ' in ' + steps + ' steps');
  await checkTidy(page, 'desktop');
  const cov2 = await coverage(page); ok(cov2.missing === 0, 'board still in sync (' + cov2.dom + ' cards) ' + cov2.what);
  ok(await r3(page, () => !RB.R3.debug.error), 'no render errors');
  await sleep(1200); await shots(page, '1440');
  // fps per tier (SwiftShader, CPU-only: real GPUs are one to two orders of magnitude faster)
  const perf = await r3(page, () => { const c = RB.R3.debug.ctx, gl = c.renderer.getContext(), px = new Uint8Array(4), out = {}; RB.R3.debug.setFpsCap(.001); for (const q of [0, 1, 2]) { RB.R3.debug.setTier(q); RB.R3.debug.renderOnce(2); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < 2; i++) { RB.R3.debug.renderOnce(.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } const s = RB.R3.debug.stats(); out['tier' + q] = { msPerFrame: Math.round((performance.now() - t) / 2), calls: s.calls, tris: s.tris }; } RB.R3.debug.setTier(0); return out; });
  console.log('     SwiftShader frame times', JSON.stringify(perf));
  // switch back to Classic in the settings, and on again
  await r3(page, () => { RB.R3.debug.setFpsCap(2); document.querySelector('[data-act="settings"]').click(); });
  await r3(page, () => document.querySelector('[data-engine="0"]').click()); await sleep(500);
  ok(await r3(page, () => !RB.R3.active && !document.querySelector('canvas.r3-canvas') && !document.documentElement.classList.contains('r3on') && getComputedStyle(document.querySelector('.table .bd3d')).opacity === '1' && document.querySelector('.rlane.me').getBoundingClientRect === Element.prototype.getBoundingClientRect), 'setting "Classic" restores the DOM board');
  await r3(page, () => document.querySelector('[data-engine="1"]').click()); await sleep(800);
  ok(await r3(page, () => RB.R3.active), 'setting "New (Preview)" switches back');
  ok(!errors.length, 'no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function mobile() {
  const { page, browser, errors } = await open(915, 412, true);
  await L.startAIGame(page); for (let i = 0; i < 40; i++) await L.botStep(page); await sleep(1200);
  ok(await r3(page, () => RB.R3.active), 'mobile landscape: R3 active');
  const cov = await coverage(page); ok(cov.missing === 0, 'mobile: board cards in 3D (' + cov.dom + ') ' + cov.what);
  await checkTidy(page, 'mobile');
  await shots(page, '915');
  ok(!errors.length, 'mobile: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function team() {
  const { page, browser, errors } = await open(1440, 900);
  await r3(page, () => { const b = document.querySelector('[data-act="start-2v2"]'); b && b.click(); });
  for (let i = 0; i < 60; i++) { const st = await page.evaluate(L.probe); if (st.phase === 'main' && !st.setup && i > 8) break; await L.botStep(page); }
  await sleep(1500);
  const st = await r3(page, () => RB.R3.debug.stats());
  ok(st && st.zones.filter(z => z === 'base').length === 4, '2v2: four seats in the arena');
  if (st) await checkTidy(page, '2v2');
  if (process.env.R3_SHOTS !== '0') { await r3(page, () => { RB.R3.debug.setFpsCap(.001); RB.R3.debug.setTier(2); RB.R3.debug.renderOnce(2); RB.R3.debug.renderOnce(2); }); await page.screenshot({ path: path.join(OUT, 'r3-2v2-1440.png'), timeout: 120000 }); }
  ok(!errors.length, '2v2: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
// Animations: play a card, gain a rune, fight - sampled under a frozen renderer clock. No pop-in: the object exists and travels
// through intermediate positions; no classic DOM flight copy is ever visible while R3 is on.
async function anim() {
  const { page, browser, errors } = await open(1440, 900);
  await page.route(/^https?:/, r => r.abort());
  await L.startAIGame(page);
  const clock = (ms, dt) => r3(page, ([ms, dt]) => { RB.R3.debug.clock(ms); if (dt) RB.R3.debug.renderOnce(dt); }, [ms, dt]);
  const domFlights = () => r3(page, () => [...document.querySelectorAll('.fx .ghost.cw, .fx .ghost.card, .fx .flyghost')].filter(e => getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('drag-ghost')).length);
  const pose = id => r3(page, id => RB.R3.debug.pose(id), id);
  const idle = () => r3(page, () => { const S = RB.UI._S, d = S.view && S.view.decision; return !!d && d.kind === 'main' && d.player === S.view.me && !(S.view.chain || []).length && !S.vq.length; });
  const toMain = async max => { for (let i = 0; i < max; i++) { if (await idle()) return true; await L.botStep(page); } return false; };
  let T = 1e6;
  // 1) play a unit from the hand
  let play = null;
  for (let i = 0; i < 8 && !play; i++) {
    await toMain(60); T += 60000; await clock(T, 2); await clock(T, 2);
    play = await r3(page, () => { const S = RB.UI._S; for (const id of Object.keys(S.plays)) { const a = S.plays[id].find(a => a.type === 'play' && a.to); if (a && S.loc[id] && S.loc[id].zone === 'hand' && /unit/i.test(RB.Engine.cardInfo(S.loc[id].card.defId).type)) { RB.UI._X.send(a); return { id }; } } return null; });
    if (!play) { await r3(page, () => { const a = RB.UI._S.view.legal.find(a => a.type === 'endTurn'); a && RB.UI._X.send(a); }); await sleep(500); }
  }
  if (ok(play, 'played a unit')) {
    const path = []; let flights = 0;
    for (const t of [16, 150, 260, 340, 900, 3500]) { await clock(T + t, .1); path.push(await pose(play.id)); flights += await domFlights(); }
    const end = path[path.length - 1], far = p => p && Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z);
    ok(path.every(p => p) && far(path[0]) > 1.5, 'the card exists from the first frame and starts away from its slot (' + (path[0] && far(path[0]).toFixed(1)) + ')');
    ok(path.slice(1, 4).some(p => p && p.moving && far(p) > .3 && far(p) < far(path[0]) - .3), 'it is seen at intermediate positions (' + path.map(p => p && far(p).toFixed(1)).join(' > ') + ')');
    ok(!end.moving && flights === 0, 'it settles; no classic DOM flight copy');
  }
  // 2) gain runes: end the turn, the next channel flies from the rune deck
  let rune = null;
  for (let turn = 0; turn < 3 && !rune; turn++) {
    await toMain(60); T += 60000; await clock(T, 2); await clock(T, 2);
    const before = await r3(page, () => { const v = RB.UI._S.view; return v.players[v.me].runes.map(r => r.id); });
    await r3(page, () => { const a = RB.UI._S.view.legal.find(a => a.type === 'endTurn'); a && RB.UI._X.send(a); });
    for (let i = 0; i < 90 && !rune; i++) {
      rune = await r3(page, before => { const v = RB.UI._S.view; const n = v.players[v.me].runes.find(r => before.indexOf(r.id) < 0); return n ? { id: n.id } : null; }, before);
      if (!rune) await L.botStep(page);
    }
  }
  if (ok(rune, 'channelled a new rune')) {
    const path = []; let flights = 0;
    for (const t of [0, 200, 320, 460, 2500]) { if (t) await clock(T + t, .1); path.push(await pose(rune.id)); flights += await domFlights(); }
    const end = path[path.length - 1], far = p => p && Math.hypot(p.x - end.x, p.z - end.z);
    ok(path.every(p => p) && path.slice(0, 4).some(p => p.moving && far(p) > .4), 'the rune travels from the rune deck into its row (' + path.map(p => p && far(p).toFixed(1)).join(' > ') + ')');
    ok(!end.moving && flights === 0, 'rune settles; no classic DOM flight copy');
  }
  // 3) combat: move into an enemy-held battlefield and pass until it resolves
  let fought = false;
  for (let i = 0; i < 40 && !fought; i++) {
    await clock(null); await toMain(60); T += 60000; await clock(T, 2); await clock(T, 2);
    const moved = await r3(page, () => { const S = RB.UI._S, v = S.view; const foe = v.battlefields.find(b => (b.units || []).some(u => u.controller !== v.me)); const m = foe && v.legal.find(a => a.type === 'move' && a.to === foe.id); if (!m) return false; window.__n = S.evLast || 0; RB.UI._X.send(m); return true; });
    if (!moved) { await r3(page, () => { const S = RB.UI._S; for (const id of Object.keys(S.plays)) { const a = S.plays[id].find(a => a.type === 'play' && a.to); if (a) { RB.UI._X.send(a); return; } } const e = S.view.legal.find(a => a.type === 'endTurn'); e && RB.UI._X.send(e); }); await sleep(500); continue; }
    await clock(T + 3000, .1); T += 4000; await clock(T, 2);
    for (let k = 0; k < 30 && !fought; k++) {
      const st = await r3(page, () => { const S = RB.UI._S, v = S.view; if ((v.events || []).some(e => e.n > window.__n && e.type === 'combatTotals')) return 'done'; const d = v.decision; if (d && !d.waiting && d.player === v.me) { const a = v.legal.find(a => a.type === 'pass'); if (a) { RB.UI._X.send(a); return 'pass'; } } return 'wait'; });
      if (st === 'done') fought = true; else if (st === 'wait') { await sleep(400); if (k % 4 === 3) await L.botStep(page); }
    }
  }
  if (ok(fought, 'fought a combat')) {
    const seen = []; let flights = 0;
    for (const t of [100, 700, 1300, 2000, 9000]) { await clock(T + t, .1); seen.push(await r3(page, () => RB.R3.debug.actors())); flights += await domFlights(); }
    ok(seen.slice(0, 4).some(a => a.fx > 20), 'combat is told in 3D (effects alive: ' + seen.map(a => a.fx).join(' ') + ')');
    ok(seen[4].busy === 0 && seen[4].leaving === 0 && flights === 0, 'everything settles; no classic DOM flight copy');
  }
  await clock(null);
  ok(await r3(page, () => !RB.R3.debug.error && !RB.UI._S.fxErr), 'no render / story errors ' + await r3(page, () => String(RB.R3.debug.error || RB.UI._S.fxErr && RB.UI._S.fxErr.stack || '')));
  ok(!errors.length, 'anim: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
(async () => {
  const parts = { anim, main, mobile, '2v2': team }, only = process.env.R3_PART;
  for (const k of Object.keys(parts)) if (!only || only === k) { try { await parts[k](); } catch (e) { ok(false, k + ': ' + e.message); } }
  console.log(bad ? bad + ' FAILED' : 'R3 smoke: all passed'); process.exit(bad ? 1 : 0);
})();
