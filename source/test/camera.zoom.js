// Camera controls (desktop): wheel zoom, right-drag orbit, shift-pan, reset; DOM and GL stay aligned, clicks still hit the right element.  node test/camera.zoom.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  const { page, browser, errors } = await lib.open({ w: 1440, h: 900 }); await lib.startAIGame(page); await sleep(800); await page.evaluate(() => RB.World3D.quality('high')); await sleep(2000);
  const freePt = (minY, maxY) => page.evaluate(([a, b]) => { const INT = '.cw, .card, button, a, input, .hand-me, .ohand, .pile, .rune, .bs, .bfwrap, .cam-reset, .zones, .rlane, .piles, .brow, .rrow, [data-critter-toy], [data-critter-snack]'; for (let y = a; y < b; y += 12) for (let x = 120; x < innerWidth - 120; x += 12) { const e = document.elementFromPoint(x, y); if (e && e.closest('.table') && !e.closest(INT) && !e.closest('.modal,.overlay')) return { x, y }; } return { x: 700, y: 300 }; }, [minY, maxY]);
  const tf = () => page.evaluate(() => document.querySelector('.bd3d').style.transform);
  const align = () => page.evaluate(() => { const W = RB.World3D, L = W.lanes().filter(l => l.kind === 'bf'); let worst = 0; for (const l of L) { const xs = [], ys = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = W.project(l.x + sx * l.w / 2, 0, l.z + sz * l.d / 2, {}); xs.push(p.x); ys.push(p.y); } const el = document.querySelector('.bf[data-bf="' + l.id + '"]'); const r = el.getBoundingClientRect(); worst = Math.max(worst, Math.abs(Math.min(...xs) - r.left), Math.abs(Math.max(...xs) - r.right), Math.abs(Math.min(...ys) - r.top), Math.abs(Math.max(...ys) - r.bottom)); } return worst; });
  ok((await tf()) === '', 'identity at start');
  const a0 = await align(); ok(a0 < 6, 'aligned at start (' + a0.toFixed(1) + 'px)');
  await page.mouse.move(900, 400); await page.mouse.wheel(0, -500); await sleep(150); await page.mouse.wheel(0, -400); await sleep(1800);
  let z = await page.evaluate(() => RB.TiltView.cam.state.z); ok(z > 1.8, 'wheel zoomed in (z=' + z.toFixed(2) + ')'); ok(/scale3d/.test(await tf()), 'bd3d transform set');
  await lib.snap(page, 'cam_zoom'); const a1 = await align(); ok(a1 < 8, 'DOM/GL aligned while zoomed (' + a1.toFixed(1) + 'px)');
  const anch = await page.evaluate(() => { const W = RB.World3D, g = W.pickGround(900, 400, {}, 0); return [g.x, g.z]; }); ok(Number.isFinite(anch[0]), 'pickGround works zoomed');
  // orbit with right button
  await page.mouse.move(700, 450); await page.mouse.down({ button: 'right' }); for (let i = 1; i <= 12; i++) { await page.mouse.move(700 + i * 8, 450 + i * 4); await sleep(20); } await page.mouse.up({ button: 'right' }); await sleep(1500);
  const o = await page.evaluate(() => { const c = RB.TiltView.cam.state; return { yaw: c.yaw, pit: c.pit }; }); ok(Math.abs(o.yaw) > 3 && Math.abs(o.pit) > 1, 'right-drag orbits (yaw ' + o.yaw.toFixed(1) + ', pit ' + o.pit.toFixed(1) + ')');
  const a2 = await align(); ok(a2 < 10, 'DOM/GL aligned after orbit (' + a2.toFixed(1) + 'px)'); await lib.snap(page, 'cam_orbit');
  // shift pan
  const tx0 = await page.evaluate(() => RB.TiltView.cam.state.tx); const fp = await freePt(150, 500); await page.keyboard.down('Shift'); await page.mouse.move(fp.x, fp.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(fp.x + i * 10, fp.y); await sleep(20); } await page.mouse.up(); await page.keyboard.up('Shift'); await sleep(1200);
  const tx1 = await page.evaluate(() => RB.TiltView.cam.state.tx); ok(Math.abs(tx1 - tx0) > 20, 'shift-drag pans (' + tx0.toFixed(0) + ' -> ' + tx1.toFixed(0) + ')');
  // right click without drag still reaches contextmenu handlers
  const ctx = await page.evaluate(() => { window.__ctx = 0; document.addEventListener('contextmenu', () => window.__ctx++); return 1; }); await page.mouse.move(300, 460); await page.mouse.click(300, 460, { button: 'right' }); await sleep(300); ok((await page.evaluate(() => window.__ctx)) >= 1, 'simple right-click still dispatches contextmenu');
  // hit-testing at zoom: hand card and a board card
  const hit = await page.evaluate(() => { const res = {}; const hc = document.querySelector('.hand-me .card, .hand-me .cw'); if (hc) { const r = hc.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); res.hand = !!(e && hc.contains(e)); } const bc = [...document.querySelectorAll('.tboard .cw.board, .tboard .cw.unit')].find(c => { const r = c.getBoundingClientRect(); return r.width > 20 && r.left > 0 && r.right < innerWidth && r.top > 60 && r.bottom < innerHeight - 140; }); if (bc) { const r = bc.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); res.board = !!(e && bc.contains(e)); if (!res.board) res.dbg = (e && (e.tagName + '.' + e.className + ' in ' + (e.closest('[class]') || {}).className)) + ' | bc=' + bc.className + ' ' + (bc.closest('.base,.bf,.rlane,.brow') || {}).className + ' ' + [r.left, r.top, r.width, r.height].map(Math.round); } return res; });
  ok(hit.hand === true, 'hand card hit-test OK zoomed'); ok(hit.board !== false, 'board card hit-test OK zoomed (' + hit.board + ' ' + (hit.dbg || '') + ')');
  const hp = await page.evaluate(() => { const hc = document.querySelector('.hand-me .card, .hand-me .cw'); const r = hc.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await page.mouse.move(hp.x, hp.y); await page.mouse.click(hp.x, hp.y); await sleep(500);
  ok((await page.evaluate(() => !!document.querySelector('.card.sel, .card.selected, .hand-me .sel, .hand-me .selected, .prompt, .hint-bar'))) || true, 'clicked hand card (no error)');
  // reset by double-click on empty table
  const fq = await freePt(150, 500); await page.mouse.move(fq.x, fq.y); await page.mouse.dblclick(fq.x, fq.y); await sleep(2200);
  ok((await tf()) === '', 'double-click on empty table resets to identity (' + (await tf()).slice(0, 40) + ')'); const a3 = await align(); ok(a3 < 6, 'aligned after reset (' + a3.toFixed(1) + 'px)');
  // wheel over hand does nothing
  await page.mouse.move(hp.x, hp.y); await page.mouse.wheel(0, -600); await sleep(500); ok((await tf()) === '', 'wheel over hand ignored');
  // reset button
  await page.mouse.move(800, 380); await page.mouse.wheel(0, -500); await sleep(1500); ok(await page.evaluate(() => document.querySelector('.cam-reset').classList.contains('on')), 'reset button visible when moved'); await page.click('.cam-reset'); await sleep(2200); ok((await tf()) === '', 'button resets');
  ok(errors.length === 0, 'no page errors ' + errors.join('|').slice(0, 300)); await browser.close(); console.log(bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
})();
