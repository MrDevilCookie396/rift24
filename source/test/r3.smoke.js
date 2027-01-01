// R3 (new 3D engine) smoke test. node build.js && node test/r3.smoke.js   (env: R3_STEPS, R3_SHOTS=0, R3_PART=anim|creatures|main|mobile|2v2)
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
// Creatures: spawn per biome, stand on the ground, keep clear of card slots, petting / feeding / ball, presence sync.
// toys, pick up & throw, name tag, buttons stay free (part of the creatures run; R3_PART=toys runs only this)
async function toysAndHands(page, C) {
  const shot = async (name, clip) => { if (process.env.R3_SHOTS === '0') return; await page.screenshot({ path: path.join(OUT, 'r3-toy-' + name + '.png'), clip, timeout: 120000 }); };
  const close = async (name, x, z, d, up) => { if (process.env.R3_SHOTS === '0') return; const url = await C(a => RB.R3.debug.creatures.debug.closeUp(...a), [x, z, d, up]); fs.writeFileSync(path.join(OUT, 'r3-toy-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64')); };
  const around = (p, w = 360, h = 300) => ({ x: Math.max(0, Math.min(1440 - w, p.x - w / 2)), y: Math.max(0, Math.min(900 - h, p.y - h / 2)), width: w, height: h });
  await C(() => { const R = RB.R3; RB.Critters.setRole('solo'); R.debug.setTier(0); R.debug.setBiome('highland'); R.debug.renderOnce(2); R.debug.renderOnce(2); const D = R.debug.creatures.debug; R.debug.creatures.clearToys(); D.step(8); });
  // every toy through the tray
  const tray = async open => { if (await C(() => document.querySelector('.r3-tray').classList.contains('open')) !== open) await page.click('[data-r3-tray]', { timeout: 60000 }); };
  await tray(true);
  await shot('tray', { x: 0, y: 40, width: 420, height: 180 });
  for (const k of ['coin', 'chip', 'die', 'ball', 'bell', 'feather']) await page.click('[data-r3-toy="' + k + '"]', { timeout: 60000 });
  await tray(false);
  const t = await C(() => { const D = RB.R3.debug.creatures.debug; D.step(6); return { kinds: D.toys().map(q => q.k), onCard: D.onCard() }; });
  ok(new Set(t.kinds).size === 6, 'tray: all six toys (' + t.kinds.join(',') + ')');
  // dropped right over cards: they hop off
  const onCards = await C(() => { const D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures, r = D.cardRects(); cr.clearToys(); const a = r[0], b = r[r.length - 1];
    for (const [k, c] of [['coin', a], ['chip', a], ['die', b], ['ball', b]]) { const q = cr.spawnToy(k, c[0], c[1]); q.x = c[0]; q.z = c[1]; q.vx = q.vz = 0; q.y = 1.5; q.vy = 0; } D.step(8); return { rects: r.length, on: D.onCard(), n: D.toys().length }; });
  ok(onCards.rects > 0 && onCards.on === 0 && onCards.n === 4, 'no toy comes to rest on a card (' + onCards.on + ' of ' + onCards.n + ')');
  // die shows a result, coin lands on a face, chips stack
  const res = await C(() => { const D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures; cr.clearToys(); const d = cr.spawnToy('die', -10, 2), c = cr.spawnToy('coin', -10, 3.5), h1 = cr.spawnToy('chip', 10, 2), h2 = cr.spawnToy('chip', 10, 2); D.step(2); h2.x = h1.x; h2.z = h1.z; h2.y = .8; h2.vx = h2.vz = 0; cr.toys.roll(d, 6); cr.toys.flip(c, 1); D.step(6); return { val: d.val, mode: d.mode + c.mode, face: c.face, stacked: h2.on === h1.id, x: d.x, z: d.z }; });
  ok(res.val === 6 && !res.mode && res.face === 1, 'die settles on its number, coin on its face');
  ok(res.stacked, 'chips stack');
  await C(() => { const cr = RB.R3.debug.creatures; cr.toys.roll(cr.toys.list.find(q => q.k === 'die'), 5); cr.debug.step(3.5); RB.R3.debug.renderOnce(.016); });
  const dp = await C(() => { const q = RB.R3.debug.creatures.toys.list.find(q => q.k === 'die'); return { x: q.x, z: q.z }; }); await close('die', dp.x, dp.z, 3.2, .4);
  // a group picture of all toys
  const line = await C(() => { const D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures; cr.clearToys(); const s = D.list()[0]; ['coin', 'chip', 'die', 'ball', 'bell', 'feather'].forEach((k, i) => { const q = cr.spawnToy(k, -11.4 + i * .82, 1.4, { y: 0 }); q.x = -11.4 + i * .82; q.z = 1.4 + (i % 2) * .5; q.y = 0; q.vx = q.vz = q.vy = 0; q.mode = ''; }); D.step(.1); return true; });
  await close('all', -9.4, 1.6, 6.4, .2);
  // bell: everybody looks and comes over
  const bell = await C(() => { const D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures; cr.clearToys(); D.step(6); const b = cr.spawnToy('bell', -10.2, 1.5); D.step(1.5); const d0 = D.list().map(c => Math.hypot(c.x - b.x, c.z - b.z)); cr.toys.act(b); const states = D.list().map(c => c.st); D.step(12); const d1 = D.list().map(c => Math.hypot(c.x - b.x, c.z - b.z)); return { rings: D.stats.rings, walking: states.filter(s => s === 'walk').length, d0: d0.reduce((a, v) => a + v, 0), d1: d1.reduce((a, v) => a + v, 0) }; });
  ok(bell.rings >= 1 && bell.walking >= 1 && bell.d1 < bell.d0, 'bell: they come (' + bell.walking + ' walking, distance ' + bell.d0.toFixed(0) + ' -> ' + bell.d1.toFixed(0) + ')');
  // feather tickles
  const tk = await C(() => { const D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures; cr.clearToys(); D.step(4); D.set(0, 'idle', 10); const c = D.entry(0), f = cr.spawnToy('feather', c.x, c.z); f.held = 'local'; f.x = c.x; f.z = c.z; D.step(.2); const st = D.list()[0].st; f.held = null; return { st, n: D.stats.tickles }; });
  ok(tk.n >= 1 && tk.st === 'giggle', 'feather tickle -> giggle');
  // real pointer: tap and drag a toy
  await C(() => { const cr = RB.R3.debug.creatures; cr.clearToys(); cr.debug.step(2); cr.spawnToy('coin', -9.9, 1.4, { y: 0 }); cr.debug.step(3); RB.R3.debug.renderOnce(.03); });
  const coin = await C(() => { const D = RB.R3.debug.creatures.debug, q = D.toys()[0]; return Object.assign(D.toyScreen(q.id), { id: q.id, x0: q.x, z0: q.z, free: !RB.R3.debug.pickAt(D.toyScreen(q.id).x, D.toyScreen(q.id).y) }); });
  await page.mouse.click(coin.x, coin.y);
  ok(await C(() => RB.R3.debug.creatures.debug.toys()[0].mode === 'flip'), 'click on the coin flips it');
  await C(() => RB.R3.debug.creatures.debug.step(4));
  const c2 = await C(() => { const D = RB.R3.debug.creatures.debug, q = D.toys()[0]; return Object.assign(D.toyScreen(q.id), { x0: q.x, z0: q.z }); });
  await page.mouse.move(c2.x, c2.y); await page.mouse.down(); await page.mouse.move(c2.x + 10, c2.y + 30, { steps: 3 }); await page.mouse.move(c2.x + 30, c2.y + 90, { steps: 4 });
  const held = await C(() => { const D = RB.R3.debug.creatures.debug; D.step(.3); return D.toys()[0]; });
  await sleep(200); await page.mouse.up();
  const moved = await C(() => { const D = RB.R3.debug.creatures.debug; D.step(4); return D.toys()[0]; });
  ok(held.held === 'local' && Math.hypot(moved.x - c2.x0, moved.z - c2.z0) > .5, 'drag moves the toy (' + Math.hypot(moved.x - c2.x0, moved.z - c2.z0).toFixed(1) + ')');
  // pick a creature up with the mouse and throw it
  await C(() => { const R = RB.R3, D = R.debug.creatures.debug; R.debug.creatures.clearToys(); D.step(8); for (const c of D.list()) { D.move(c.i, c.hx, c.hz); D.set(c.i, 'idle', 20); } D.step(.3); R.debug.renderOnce(.03); });
  const cp = await C(() => { const D = RB.R3.debug.creatures.debug; for (const c of D.list().sort((a, b) => D.screenOf(a.i).y - D.screenOf(b.i).y)) { const p = D.screenOf(c.i); if (document.elementFromPoint(p.x, p.y) === RB.R3.debug.ctx.cv && !RB.R3.debug.pickAt(p.x, p.y)) return { i: c.i, x: p.x, y: p.y }; } return null; });
  if (!cp) console.log('     grab:', await C(() => { const D = RB.R3.debug.creatures.debug; return JSON.stringify(D.list().map(c => { const p = D.screenOf(c.i), e = document.elementFromPoint(p.x, p.y); return [c.kind, c.st, Math.round(p.x), Math.round(p.y), e && (e.tagName + '.' + e.className).slice(0, 60), !!RB.R3.debug.pickAt(p.x, p.y)]; })); }));
  if (ok(cp, 'a creature can be grabbed')) {
    await page.mouse.move(cp.x, cp.y); await C(() => RB.R3.debug.renderOnce(.03));
    const tag = await C(() => { const e = document.querySelector('.r3-tag'); return e && e.style.opacity === '1' ? e.textContent : ''; });
    ok(tag && /Glimfox|Wisplet/.test(tag), 'hover: name and mood tag "' + tag + '"');
    await shot('tag', around(cp));
    const to = { x: cp.x < 720 ? cp.x + 120 : cp.x - 120, y: cp.y - 40 };
    await page.mouse.down(); await page.mouse.move(cp.x + 5, cp.y - 20, { steps: 2 }); await page.mouse.move(to.x, to.y, { steps: 5 });
    const h = await C(i => { const D = RB.R3.debug.creatures.debug; D.step(.4); RB.R3.debug.renderOnce(.03); return { st: D.list()[i].st, y: D.entry(i).y }; }, cp.i);
    ok(h.st === 'held' && h.y > .8, 'drag lifts it, dangling (' + h.st + ', ' + h.y.toFixed(1) + ')');
    await shot('held', around(to));
    await page.mouse.up();
    const th = await C(i => { const D = RB.R3.debug.creatures.debug, a = D.list()[i].st; D.step(3.5); const c = D.entry(i), r = D.cardRects(); return { a, st: c.st, y: c.y, card: r.some(q => Math.abs(c.x - q[0]) < q[2] && Math.abs(c.z - q[1]) < q[3]), thrown: D.stats.thrown }; }, cp.i);
    ok(th.a === 'fly' && th.thrown >= 1 && th.y === 0 && !th.card, 'thrown: flies and lands beside the cards (' + th.a + ' -> ' + th.st + ')');
    await C(i => { const D = RB.R3.debug.creatures.debug; D.pickUp(i); D.step(.2); D.launch(i, 6, 1); D.step(1.4); }, cp.i);
    const dz = await C(i => { const D = RB.R3.debug.creatures.debug; RB.R3.debug.renderOnce(.03); const c = D.entry(i); return { st: c.st, x: c.x, z: c.z }; }, cp.i);
    ok(dz.st === 'dizzy', 'a hard throw leaves it dizzy (' + dz.st + ')');
    await close('dizzy', dz.x, dz.z, 5, .9);
  }
  // buttons and hand stay free; visits onto the empty arena
  const hud = await C(() => { const D = RB.R3.debug.creatures.debug; const bad = []; let rects = 0; for (let n = 0; n < 12; n++) { D.step(5); const h = D.hud(); rects = h.rects; const l = D.list(); bad.push(...h.covered.filter(k => l.some(c => c.kind === k && c.st !== 'walk'))); } return { bad: bad.length, rects }; });
  ok(hud.rects > 5 && hud.bad <= 2, 'creatures keep clear of buttons and hand (' + hud.bad + ' of 48 samples, ' + hud.rects + ' rects)');
  const vis = await C(() => { const D = RB.R3.debug.creatures.debug; D.step(4); let p = null, i = 0; for (; i < 4 && !p; i++) p = D.visit(i); if (!p) return { none: true }; D.step(9); const r = D.cardRects(), c = D.entry(i - 1); return { arena: Math.abs(c.x) < 9.2 && Math.abs(c.z) < 4.9, card: r.some(q => Math.abs(c.x - q[0]) < q[2] && Math.abs(c.z - q[1]) < q[3]) }; });
  ok(vis.none || !vis.card, 'arena visit never ends on a card ' + JSON.stringify(vis));
  // presence: toys in the src/toys.js format, both directions
  const sy = await C(() => { const Cr = RB.Critters, D = RB.R3.debug.creatures.debug, cr = RB.R3.debug.creatures; cr.clearToys(); Cr.setRole('host');
    const ok1 = Cr.applyIntent({ t: 'tspawn', k: 'die', cid: -5, x: .08, y: .5, vx: 0, vy: 0 }, true); D.step(3); const id = D.toys()[0].id;
    const ok2 = Cr.applyIntent({ t: 'tact', id, r: 3 }, true); D.step(5); const val = D.toys()[0].val;
    const ok3 = Cr.applyIntent({ t: 'throw', id: D.list()[0].id, vx: .1, vy: 0 }, true); const flying = D.list()[0].st; D.step(3);
    const snap = Cr.snapshot(), entry = snap.y[0];
    Cr.setRole('guest'); cr.clearToys(); const got = []; Cr.onIntent(i => got.push(i)); snap.y = [[41, 4, 80, 500], [42, 0, 920, 500]]; Cr.applySnapshot(snap); D.step(.5);
    const kinds = D.toys().map(q => q.k).sort().join(); cr.spawnToy('ball', -10, 2); const spawned = got.some(i => i.t === 'tspawn' && i.k === 'ball' && i.cid < 0);
    Cr.setRole('solo'); cr.clearToys(); return { ok1, ok2, ok3, val, flying, entry, kinds, spawned }; });
  ok(sy.ok1 && sy.ok2 && sy.val === 3 && sy.ok3 && sy.flying === 'fly' && sy.entry.length >= 4, 'host applies toy and throw intents ' + JSON.stringify(sy.entry));
  ok(sy.kinds === 'bell,coin' && sy.spawned, 'guest builds toys from the snapshot and sends intents (' + sy.kinds + ')');
}
async function toysOnly() {
  const { page, browser, errors } = await open(1440, 900);
  await page.route(/^https?:/, r => r.abort());
  await L.startAIGame(page); for (let i = 0; i < 24; i++) await L.botStep(page); await sleep(1000);
  await r3(page, () => { localStorage.setItem('rb.r3hint', '1'); RB.R3.debug.setFpsCap(.001); });
  await toysAndHands(page, (fn, arg) => r3(page, fn, arg));
  ok(!errors.length, 'toys: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
}
async function creatures() {
  const KINDS = { highland: ['glimfox', 'wisp'], cliffs: ['puffkin', 'crab'], valley: ['mosshop', 'frog'] };
  const { page, browser, errors } = await open(1440, 900);
  await page.route(/^https?:/, r => r.abort());
  await L.startAIGame(page); for (let i = 0; i < 24; i++) await L.botStep(page); await sleep(1000);
  await r3(page, () => localStorage.setItem('rb.r3hint', '1'));
  const C = (fn, arg) => r3(page, fn, arg);
  const setup = (biome, tier) => C(([biome, tier]) => { const R = RB.R3; R.debug.setFpsCap(.001); R.debug.setTier(tier); R.debug.setBiome(biome); R.debug.renderOnce(2); R.debug.renderOnce(2); R.debug.creatures.debug.step(1); }, [biome, tier]);
  const portrait = async (i, name) => { const url = await C(i => RB.R3.debug.creatures.debug.portrait(i), i); fs.writeFileSync(path.join(OUT, 'r3-creature-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64')); };
  // centres on the board must stay out of every card: in world space and projected onto the screen
  const walk = seconds => C(seconds => { const R = RB.R3, D = R.debug.creatures.debug; R.debug.renderOnce(.016); const ctx = R.debug.ctx, S = RB.UI._S;
    const rects = [...S.el.table.querySelectorAll('.bd3d .card[data-card-id]')].map(e => e.getBoundingClientRect()).filter(r => r.width > 5);
    let bad = [], air = 0, samples = 0, moved = 0; const start = D.list();
    for (let t = 0; t < seconds; t += .5) { D.step(.5); if (t % 12 < .5) for (let i = 0; i < start.length; i++) D.idle(0);
      for (const c of D.list()) { samples++; if (Math.abs(c.y - c.ground) > .3) air++; if (c.st === 'hop') continue;
        if (D.cardRects().some(q => Math.abs(c.x - q[0]) < q[2] + .1 && Math.abs(c.z - q[1]) < q[3] + .1)) bad.push(c.kind + ' world ' + c.x.toFixed(1) + ',' + c.z.toFixed(1));
        else if (c.onArena) { const v = ctx.v3.set(c.x, c.y, c.z).project(ctx.camera), x = (v.x + 1) / 2 * ctx.w, y = (1 - v.y) / 2 * ctx.h; if (rects.some(r => x > r.left + 3 && x < r.right - 3 && y > r.top + 3 && y < r.bottom - 3)) bad.push(c.kind + ' screen ' + Math.round(x) + ',' + Math.round(y)); } } }
    for (const c of D.list()) { const s = start[c.i]; moved = Math.max(moved, Math.hypot(c.x - s.x, c.z - s.z)); }
    return { bad: bad.slice(0, 4), air, samples, moved }; }, seconds);
  for (const biome of process.env.R3_FAST ? [] : ['highland', 'cliffs', 'valley']) {   // R3_FAST=1: skip the long walk in every landscape
    await setup(biome, 2);
    const list = await C(() => RB.R3.debug.creatures.debug.list());
    ok(list.length === 4 && KINDS[biome].every(k => list.some(c => c.kind === k)), biome + ': ' + list.map(c => c.kind).join(', '));
    const w = await walk(45); ok(!w.bad.length, biome + ': never on a card slot (' + w.samples + ' samples) ' + w.bad.join(' / '));
    ok(w.air === 0 && w.moved > 1, biome + ': feet on the terrain, they wander (moved ' + w.moved.toFixed(1) + ')');
    const seen = await C(() => { const D = RB.R3.debug.creatures.debug; return D.list().filter(c => { const p = D.screenOf(c.i); return p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight; }).length; });
    ok(seen >= 3, biome + ': on screen ' + seen + '/4');
    if (process.env.R3_SHOTS !== '0') {
      await C(() => { RB.R3.debug.renderOnce(.03); }); await page.screenshot({ path: path.join(OUT, 'r3-creature-board-' + biome + '.png'), timeout: 120000 });
      for (const k of KINDS[biome]) { const i = list.findIndex(c => c.kind === k); await C(i => { const D = RB.R3.debug.creatures.debug; D.set(i, 'idle', 30); D.step(.6); }, i); await portrait(i, k); }
    }
  }
  // petting: a real click on the creature
  await setup('valley', 0);
  ok(await C(() => RB.R3.debug.creatures.debug.list().length === 2), 'low tier: two creatures');
  await setup('valley', 2);
  const pos = await C(() => { const D = RB.R3.debug.creatures.debug; for (let i = 0; i < 4; i++) { const p = D.screenOf(i); if (document.elementFromPoint(p.x, p.y) === RB.R3.debug.ctx.cv && !RB.R3.debug.pickAt(p.x, p.y)) return { i, x: p.x, y: p.y }; } return null; });
  if (ok(pos, 'a creature is clickable')) {
    await page.mouse.click(pos.x, pos.y); await C(() => RB.R3.debug.creatures.debug.step(.3));
    const r = await C(i => { const D = RB.R3.debug.creatures.debug; return { pets: D.stats.pets, st: D.list()[i].st }; }, pos.i);
    ok(r.pets >= 1 && (r.st === 'happy' || r.st === 'pet'), 'click pets it (' + r.st + ')');
    if (process.env.R3_SHOTS !== '0') await portrait(pos.i, 'petted');
  }
  // feeding through the tray
  await page.click('[data-r3-tray]', { timeout: 60000 }); await page.click('[data-r3-snack="cookie"]', { timeout: 60000 });
  ok(await C(() => RB.R3.debug.creatures.debug.snacks().length === 1), 'tray drops a snack');
  const fed = await C(() => { const D = RB.R3.debug.creatures.debug; let ate = false; for (let t = 0; t < 25 && D.snacks().length; t += .5) { D.step(.5); if (D.list().some(c => c.st === 'eat')) ate = true; } return { ate, left: D.snacks().length, fed: D.stats.fed }; });
  ok(fed.ate && fed.fed >= 3 && !fed.left, 'a creature runs to the food and eats it (' + fed.fed + ' bites)');
  // food thrown onto a free spot of the board: fetched along a path around the cards
  await C(() => { const D = RB.R3.debug.creatures.debug; RB.R3.debug.creatures.feed(0, 0, 'berry'); }); const w2 = await walk(14);
  ok(!w2.bad.length, 'snack on the board: walks around the cards ' + w2.bad.join(' / '));
  await page.click('[data-r3-toy="ball"]', { timeout: 60000 });
  ok(await C(() => { const D = RB.R3.debug.creatures.debug; D.step(2); return !!D.ball(); }), 'ball toy');
  // presence sync: exactly the calls RB.Presence makes on RB.Critters
  const host = await C(() => { const Cr = RB.Critters; Cr.setRole('host'); Cr.seed(7); const s = Cr.snapshot(); return { s, n: JSON.stringify(s).length }; });
  ok(host.s && host.s.v === 2 && host.s.c.length === 4 && host.s.r === 7 && host.n < 1500, 'host snapshot (' + host.n + ' bytes)');
  const applied = await C(() => { const Cr = RB.Critters, D = RB.R3.debug.creatures.debug, a = D.stats.pets; const p1 = Cr.applyIntent({ t: 'pet', id: D.list()[0].id, x: .2, y: .8 }, true), p2 = Cr.applyIntent({ t: 'snack', x: .1, y: .3, k: 'star' }, true); D.step(.2); return { p1, p2, pets: D.stats.pets - a, sn: D.snacks().some(s => s.k === 'star') }; });
  ok(applied.p1 && applied.p2 && applied.pets === 1 && applied.sn, 'host applies guest intents (pet, snack)');
  const guest = await C(snap => { const Cr = RB.Critters, D = RB.R3.debug.creatures.debug, got = []; Cr.setRole('guest'); Cr.onIntent(i => got.push(i));
    snap.c[0][1] = 120; snap.c[0][2] = 180; snap.c[0][6] = 4; snap.s = [[99, 2, 900, 200, 3]];
    Cr.applySnapshot(snap); for (let i = 0; i < 30; i++) D.step(1 / 30);
    const c = D.list()[0], B = D.BND, wx = B.x0 + (1 - .12) * (B.x1 - B.x0), wz = B.z0 + (1 - .18) * (B.z1 - B.z0);
    RB.R3.debug.creatures.pet(RB.R3.debug.creatures.debug.entry(0)); RB.R3.debug.creatures.feed(-10, 3, 'cookie');
    return { d: Math.hypot(c.x - wx, c.z - wz), st: D.list()[0].st, snack: D.snacks().some(s => s.k === 'star'), got: got.map(i => i.t), xy: got.every(i => i.x >= 0 && i.x <= 1) }; }, host.s);
  ok(guest.d < 2 && (guest.st === 'cheer' || guest.st === 'pet') && guest.snack, 'guest follows the snapshot, mirrored (off by ' + guest.d.toFixed(1) + ', ' + guest.st + ')');
  ok(guest.got.includes('pet') && guest.got.includes('snack') && guest.xy, 'guest emits intents: ' + guest.got.join(','));
  await C(() => RB.Critters.setRole('solo'));
  // reactions: a point for me -> cheer; a long quiet spell -> sleep
  const rx = await C(() => { const D = RB.R3.debug.creatures.debug, R = RB.R3, v = RB.UI._S.view; D.step(8); R.debug.renderOnce(.016); const a = D.stats.cheers; v.players[v.me].points++; R.debug.renderOnce(.016); D.step(.2); const cheer = D.list().filter(c => c.st === 'cheer').length; v.players[v.me].points--; D.step(8); D.idle(120); D.step(12); return { n: D.stats.cheers - a, cheer, asleep: D.list().filter(c => c.st === 'sleep').length }; });
  ok(rx.n >= 1 && rx.cheer >= 2, 'cheer when I score (' + rx.cheer + ')');
  ok(rx.asleep >= 2, 'asleep after a long idle (' + rx.asleep + ')');
  if (process.env.R3_SHOTS !== '0') await portrait(1, 'asleep');
  await toysAndHands(page, C);
  await C(() => { localStorage.setItem('rb.critters', '0'); RB.Critters.setOn(false); RB.R3.debug.renderOnce(.016); });
  ok(await C(() => RB.R3.debug.creatures.count === 0 && !document.querySelector('.r3-tray')), 'setting "Critters: off" removes them');
  ok(!errors.length, 'creatures: no console errors ' + errors.slice(0, 4).join(' / '));
  await browser.close();
  const m = await open(915, 412, true); await m.page.route(/^https?:/, r => r.abort());
  await L.startAIGame(m.page); for (let i = 0; i < 16; i++) await L.botStep(m.page); await sleep(800);
  await m.page.evaluate(() => { localStorage.setItem('rb.r3hint', '1'); const R = RB.R3; R.debug.setFpsCap(.001); R.debug.setTier(1); R.debug.setBiome('valley'); R.debug.renderOnce(2); R.debug.renderOnce(2); R.debug.creatures.debug.step(2); R.debug.renderOnce(.03); });
  ok(await m.page.evaluate(() => RB.R3.debug.creatures.count === 2), 'mobile: two creatures');
  await m.page.evaluate(() => { const cr = RB.R3.debug.creatures; cr.spawnToy('ball', -10.4, 1); cr.spawnToy('die', 10.4, 1); cr.spawnToy('bell', -10.4, -2); cr.debug.step(6); RB.R3.debug.renderOnce(.03); });
  const mh = await m.page.evaluate(() => { const D = RB.R3.debug.creatures.debug; return { h: D.hud(), on: D.onCard() }; });
  ok(!mh.h.covered.length && mh.on === 0, 'mobile: creatures clear of buttons, toys off the cards ' + JSON.stringify(mh.h.covered));
  if (process.env.R3_SHOTS !== '0') await m.page.screenshot({ path: path.join(OUT, 'r3-creature-915.png'), timeout: 120000 });
  ok(!m.errors.length, 'creatures mobile: no console errors ' + m.errors.slice(0, 3).join(' / '));
  await m.browser.close();
}
(async () => {
  const parts = { anim, creatures, main, mobile, '2v2': team, toys: toysOnly }, only = process.env.R3_PART;
  for (const k of Object.keys(parts)) if (only ? only === k : k !== 'toys') { try { await parts[k](); } catch (e) { ok(false, k + ': ' + e.message); } }
  console.log(bad ? bad + ' FAILED' : 'R3 smoke: all passed'); process.exit(bad ? 1 : 0);
})();
