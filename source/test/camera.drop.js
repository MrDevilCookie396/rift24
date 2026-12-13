// After camera zoom+orbit+pan, dragging a hand card to own base / a battlefield still plays there; highlight follows the transformed element.  node test/camera.drop.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  const { page, browser, errors } = await lib.open({ w: 1440, h: 900 }); await lib.startAIGame(page); await sleep(800); await page.evaluate(() => RB.World3D.quality('high')); await sleep(1500);
  // get to my main phase with a playable card
  const pu = await lib.playUntil(page, st => st.playable > 0 && st.turn >= 1, 200); ok(pu.ok, 'reached a playable hand card');
  // camera: zoom + orbit + pan
  await page.mouse.move(900, 400); await page.mouse.wheel(0, -300); await sleep(1200);
  await page.mouse.move(700, 450); await page.mouse.down({ button: 'right' }); for (let i = 1; i <= 12; i++) { await page.mouse.move(700 + i * 8, 450 + i * 4); await sleep(20); } await page.mouse.up({ button: 'right' }); await sleep(1200);
  await page.keyboard.down('Shift'); await page.mouse.move(600, 380); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(600 + i * 10, 380); await sleep(20); } await page.mouse.up(); await page.keyboard.up('Shift'); await sleep(1200);
  const info = await page.evaluate(() => { const m = RB.TiltView.cam.state; return { z: m.z, yaw: m.yaw, tx: m.tx }; }); console.log('cam', JSON.stringify(info));
  const hand = await page.evaluate(() => [...document.querySelectorAll('.hand-me .card.playable')].map((c, i) => { const r = c.getBoundingClientRect(); return { i, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
  let res = null;
  for (const h of hand) {
    await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x, h.y - 40, { steps: 4 }); await sleep(100);
    const t = await page.evaluate(() => { const b = document.querySelector('.base.mine'); const r = b && b.getBoundingClientRect(); const dest = [...document.querySelectorAll('[data-dest]')].filter(e => e.classList.contains('dest-ok')).map(e => e.getAttribute('data-dest')); return { dest, base: r && { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, w: r.width, h: r.height } }; });
    if (t.dest.length) { res = Object.assign({ h }, t); break; }
    await page.mouse.up(); await sleep(200);
  }
  ok(!!res, 'found a draggable hand card with destinations'); if (!res) { await browser.close(); process.exit(1); }
  console.log('dests', res.dest);
  const baseDest = res.dest.includes('base'); const tgt = baseDest ? 'base' : res.dest[0];
  const g = await page.evaluate(t => { const e = document.querySelector('[data-dest="' + t + '"]'); const r = e.getBoundingClientRect(); let best = null; for (let y = Math.max(r.top, 0) + 4; y < Math.min(r.bottom, innerHeight) - 4; y += 8) for (let x = Math.max(r.left, 0) + 4; x < Math.min(r.right, innerWidth) - 4; x += 8) { const u = document.elementFromPoint(x, y); if (u && e.contains(u)) { if (!best) best = { x, y }; } } return best ? { x: best.x, y: best.y, l: r.left, t: r.top, r: r.right, b: r.bottom } : null; }, tgt); ok(!!g, 'a visible hit point exists inside the transformed ' + tgt + ' rect'); if (!g) { await browser.close(); process.exit(1); }
  await page.mouse.move(g.x, g.y, { steps: 6 }); await sleep(150);
  const hv = await page.evaluate(t => { const e = document.querySelector('[data-dest="' + t + '"]'); return { hover: e.classList.contains('dest-hover'), okc: e.classList.contains('dest-ok'), under: !!(document.elementFromPoint(innerWidth / 2, innerHeight / 2)) }; }, tgt);
  console.log(JSON.stringify(g), await page.evaluate(([x,y]) => { const e=document.elementFromPoint(x,y); const b=document.querySelector('.base.mine'); const cs=getComputedStyle(b); return {el:e&&(e.tagName+'.'+e.className), chain:[...(function*(){let n=e;while(n&&n!==document.body){yield n.tagName+'.'+String(n.className).slice(0,30);n=n.parentElement}})()].slice(0,8), pe:cs.pointerEvents, vp:[innerWidth,innerHeight]}; },[g.x,g.y]));
  ok(hv.hover && hv.okc, 'target ' + tgt + ' highlighted + hover at its transformed rect');
  ok(await page.evaluate(() => !document.querySelector('.fx-arrow .aim-land')), 'no axis-aligned bbox overlay (stale window) drawn over the transformed base');
  await lib.snap(page, 'cam_drop');
  const hb = await page.evaluate(() => RB.UI._S.view.players[RB.UI._S.view.me].hand.length);
  const before = await page.evaluate(() => document.querySelectorAll('.tboard .cw, .base .cw, .bf .cw').length);
  await page.mouse.up(); await sleep(1500);
  const after = await page.evaluate(() => document.querySelectorAll('.tboard .cw, .base .cw, .bf .cw').length);
  console.log('cards on board', before, '->', after);
  const ha = await page.evaluate(() => RB.UI._S.view.players[RB.UI._S.view.me].hand.length);
  /* the unit may still sit on the chain (priority 'Continue' needs a confirm) => accept hand -1 as played */
  ok(after === before + 1 || ha === hb - 1, 'card was played into the base via real mouse drag (hand ' + hb + '->' + ha + ', board ' + before + ' -> ' + after + ')');
  ok(errors.length === 0, 'no page errors ' + errors.join('|').slice(0, 300)); await browser.close(); console.log(bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
})();
