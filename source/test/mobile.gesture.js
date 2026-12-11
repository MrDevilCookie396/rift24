// Mobile hand gestures (touch via CDP): only a deliberate drag ABOVE the play line + release there plays a card.
// node test/mobile.gesture.js   (915x412 and 740x360)
const L = require('./shots-lib.js'); const sleep = L.sleep;
const sizes = [[915, 412], [740, 360]];
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const state = page => page.evaluate(() => {
  const S = RB.UI._S, v = S.view, d = v && v.decision, me = v && v.me;
  const hand = v ? v.players[me].hand.map(c => c.id) : [];
  const myMain = !!d && d.player === me && (d.kind === 'main' || d.kind === 'priority');
  const ids = hand.filter(id => (S.plays[id] || []).length || (S.hides[id] || []).length);
  return { myMain, hand, ids, sig: JSON.stringify(hand) + (v && v.log ? v.log.length : 0) + (v && v.eventSeq), pop: !!S.popover, drag: !!S.drag, fan: RB.Mobile.fanState(), thr: RB.Mobile.fanThr(), line: !!document.querySelector('.m-fanline.ready'), lineShown: !!document.querySelector('.m-fanline.show'), cancelShown: !!document.querySelector('.m-fancancel.show'), chips: !!document.querySelector('.m-fanact.show') };
});
const pt = (page, id) => page.evaluate(id => RB.Mobile.fanPoint(id), id);
// Finger sequence: [{x,y,wait?}], first = touchStart, last = release
async function finger(page, pts, o) {
  o = o || {}; const c = page.__cdp, P = (x, y) => [{ x, y, id: 1 }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(pts[0].x, pts[0].y) });
  for (let i = 1; i < pts.length; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(pts[i].x, pts[i].y) }); await sleep(pts[i].wait != null ? pts[i].wait : 24); if (o.probe && o.probe[i]) await o.probe[i](); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(450);
}
const lerp = (a, b, n) => Array.from({ length: n }, (_, i) => ({ x: a.x + (b.x - a.x) * (i + 1) / n, y: a.y + (b.y - a.y) * (i + 1) / n }));

(async () => {
  for (const [w, h] of sizes) {
    const { page, browser, errors } = await L.open({ w, h, mobile: true });
    await L.startAIGame(page);
    let st = null;
    for (let i = 0; i < 500; i++) { st = await state(page); if (st.myMain && st.ids.length && st.fan.idx === -1) { await sleep(500); st = await state(page); if (st.myMain && st.ids.length) break; } await L.botStep(page); }
    const tag = w + 'x' + h + ': ';
    ok(st.myMain && st.ids.length > 0 && !!st.thr, tag + 'reached my main phase with a playable card (' + (st.ids || []).length + ' playable)');
    if (!(st.myMain && st.ids.length)) { await browser.close(); continue; }
    const id = st.ids[0], G = st.thr; let p = await pt(page, id);
    const none = async (label, s0) => { const s1 = await state(page); ok(s1.sig === s0.sig && !s1.pop && !s1.drag && s1.hand.includes(id), tag + label + ' -> nothing played (hand ' + s1.hand.length + ', no popover)'); return s1; };

    // A) browse and release: slide across the fan, lift, release
    let s0 = await state(page);
    await finger(page, [p, ...lerp(p, { x: p.x + 60, y: p.y }, 5), ...lerp({ x: p.x + 60, y: p.y }, { x: p.x - 50, y: p.y }, 6)]);
    await none('A browse + release', s0);
    // B) browse, then slide down off the fan and release
    s0 = await state(page); p = await pt(page, id);
    await finger(page, [p, ...lerp(p, { x: p.x + 40, y: p.y }, 4), ...lerp({ x: p.x + 40, y: p.y }, { x: p.x + 40, y: p.y + 30 }, 4)]);
    await none('B browse then slide down', s0);
    // C) short flick up (stays below the play line) and release
    s0 = await state(page); p = await pt(page, id);
    const flickTo = { x: p.x, y: G.fanTop - Math.min(45, (G.fanTop - G.thr) * .7) };
    await finger(page, [p, ...lerp(p, flickTo, 3)].map(q => Object.assign(q, { wait: 8 })));
    await none('C short flick up (below line)', s0);
    // C2) fast flick right up to just under the line
    s0 = await state(page); p = await pt(page, id);
    await finger(page, [p, ...lerp(p, { x: p.x, y: G.thr + 6 }, 4)].map(q => Object.assign(q, { wait: 6 })));
    await none('C2 flick to just below the line', s0);
    // D) lift (tap), then a quick tap outside retracts the fan; nothing else happens
    s0 = await state(page); p = await pt(page, id);
    await page.touchscreen.tap(p.x, p.y); await sleep(300); let sd = await state(page);
    ok(sd.fan.sticky === id, tag + 'D tap lifts the card'); ok(sd.chips, tag + 'D lifted card offers Play/Hide buttons');
    await page.touchscreen.tap(w / 2, h * 0.3); await sleep(350); sd = await state(page);
    ok(sd.fan.sticky === null && !sd.chips, tag + 'D tap outside retracts the fan'); await none('D tap outside', s0);
    // D2) tapping the lifted card again must not play it
    await page.touchscreen.tap(p.x, p.y); await sleep(300); p = await pt(page, id); await page.touchscreen.tap(p.x, p.y); await sleep(400);
    sd = await state(page); ok(sd.hand.includes(id) && !sd.pop, tag + 'D2 tapping the lifted card again does not play'); await page.touchscreen.tap(w / 2, h * 0.3); await sleep(300);
    // F) armed above the line, then slide back down and release: cancelled
    s0 = await state(page); p = await pt(page, id); let armed = false, cancelShown = false;
    const up = lerp(p, { x: p.x, y: G.thr - 40 }, 10), down = lerp({ x: p.x, y: G.thr - 40 }, { x: p.x, y: G.fanTop + 10 }, 6);
    const pts = [p, ...up, { x: p.x, y: G.thr - 40, wait: 250 }, ...down];
    await finger(page, pts, { probe: { [up.length + 1]: async () => { const s = await state(page); armed = s.line; cancelShown = s.cancelShown; } } });
    ok(armed, tag + 'F line turns gold (armed) above the line'); ok(cancelShown, tag + 'F "drop here to cancel" area visible while dragging');
    await none('F armed then slide back down + release', s0);
    // E) deliberate: drag clearly above the line and release there
    s0 = await state(page); p = await pt(page, id);
    const tgt = { x: p.x, y: G.thr - 45 };
    await finger(page, [p, ...lerp(p, tgt, 12), { x: tgt.x, y: tgt.y, wait: 150 }]); await sleep(700);
    const s1 = await state(page);
    ok(!s1.hand.includes(id) || s1.pop || s1.sig !== s0.sig, tag + 'E deliberate drag above the line + release plays (hand ' + s0.hand.length + ' -> ' + s1.hand.length + ', popover ' + s1.pop + ')');
    const errs = errors.filter(e => !/Failed to load/.test(e)); ok(errs.length === 0, tag + 'no page errors' + (errs.length ? ' ' + errs[0] : ''));
    if (process.argv.includes('--shot')) await L.snap(page, 'mg-' + w);
    await browser.close();
  }
  console.log(fails ? 'GESTURE TEST FAILED (' + fails + ')' : 'GESTURE TEST OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
