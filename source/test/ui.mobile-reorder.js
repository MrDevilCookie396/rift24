// Mobile: lifted hand card -> the left/right buttons (fa-mv) move it one slot. Usage: node test/ui.mobile-reorder.js  (writes test/out/shots/mobile-reorder.png)
const L = require('./shots-lib.js'); const sleep = L.sleep;
(async () => {
  const { page, browser, errors } = await L.open({ w: 915, h: 412, mobile: true });
  await L.startAIGame(page);
  const st = () => page.evaluate(() => { const S = RB.UI._S, v = S.view, d = v && v.decision; return { main: !!d && d.player === v.me && (d.kind === 'main' || d.kind === 'priority'), hand: v ? RB.UI.orderedHand(v.players[v.me]).map(c => c.id) : [], fan: RB.Mobile.fanState() }; });
  let s; for (let i = 0; i < 500; i++) { s = await st(); if (s.main && s.hand.length > 2 && s.fan.idx === -1) { await sleep(500); s = await st(); if (s.main && s.hand.length > 2) break; } await L.botStep(page); }
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
  ok(s.main && s.hand.length > 2, 'reached my main phase with a hand of ' + s.hand.length);
  const id = s.hand[1], p = await page.evaluate(id => RB.Mobile.fanPoint(id), id);
  await page.touchscreen.tap(p.x, p.y); await sleep(350);
  let b = await page.evaluate(() => [...document.querySelectorAll('.fa-mv')].map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, dis: e.disabled, w: r.width | 0, h: r.height | 0, top: (() => { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t && !!t.closest('.fa-mv'); })() }; }));
  ok(b.length === 2 && b.every(x => x.top && x.w >= 36 && x.h >= 36), 'lifted card shows two reachable move buttons ' + JSON.stringify(b.map(x => [x.w, x.h])));
  await L.snap(page, 'mobile-reorder');
  await page.touchscreen.tap(b[1].x, b[1].y); await sleep(350);
  let s2 = await st(); const exp = s.hand.slice(); exp.splice(1, 1); exp.splice(2, 0, id);
  ok(JSON.stringify(s2.hand) === JSON.stringify(exp) && s2.fan.sticky === id, 'right button moves the lifted card one slot right and keeps it lifted');
  b = await page.evaluate(() => [...document.querySelectorAll('.fa-mv')].map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
  await page.touchscreen.tap(b[0].x, b[0].y); await sleep(350); s2 = await st();
  ok(JSON.stringify(s2.hand) === JSON.stringify(s.hand), 'left button moves it back');
  if (errors.length) { console.log(errors.join('\n')); fails++; }
  await browser.close(); process.exit(fails ? 1 : 0);
})();
