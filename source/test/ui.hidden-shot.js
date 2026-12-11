// Screenshot-Helfer: Play/Hide-Split ueber einem Battlefield + Reveal-Showcase (gestellter View)
const L = require('./shots-lib');
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  await L.startAIGame(page, 'lux');
  await page.evaluate(() => {
    const S = RB.UI._S, v = JSON.parse(JSON.stringify(S.view)), me = v.me, hand = v.players[me].hand.filter(c => c.defId);
    const c = hand[0]; v.legal = v.legal.filter(a => !(a.cardId === c.id)); const bfs = v.battlefields.map(b => b.id);
    v.legal.push({ type: 'play', cardId: c.id, to: 'base', accelerate: false }, { type: 'play', cardId: c.id, to: bfs[0], accelerate: false }, { type: 'hide', cardId: c.id, bf: bfs[0] }, { type: 'hide', cardId: c.id, bf: bfs[1] });
    window.__hc = c.id; RB.UI._applyView(v, false);
  });
  await L.sleep(1500);
  const a = await L.center(page, '.hand-me .card[data-card-id="' + await page.evaluate(() => window.__hc) + '"]', 0);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 20, a.y - 40, { steps: 3 });
  const r = await page.evaluate(() => { const e = document.querySelector('[data-dest="bf0"]'); const b = e.getBoundingClientRect(); return { l: b.left, w: b.width, t: b.top, h: b.height }; });
  await page.mouse.move(r.l + r.w * .15, r.t + r.h / 2, { steps: 6 }); await L.sleep(300); await L.snap(page, 'hide-split-hide');
  await page.mouse.move(r.l + r.w * .85, r.t + r.h / 2, { steps: 6 }); await L.sleep(300); await L.snap(page, 'hide-split-play');
  const r1 = await page.evaluate(() => { const b = document.querySelector('[data-dest="bf1"]').getBoundingClientRect(); return { l: b.left, w: b.width, t: b.top, h: b.height }; });
  await page.mouse.move(r1.l + r1.w * .6, r1.t + r1.h / 2, { steps: 6 }); await L.sleep(300); await L.snap(page, 'hide-only');
  await page.mouse.up(); await L.sleep(300);
  console.log(errors.slice(0, 5)); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
