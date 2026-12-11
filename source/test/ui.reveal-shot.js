// Screenshot-Helfer: gestelltes Reveal-Ereignis (Tempo normal) -> Showcase nach 1,2 s und nach 2,6 s
const L = require('./shots-lib');
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  await page.evaluate(() => { localStorage.setItem('rb.tempo', 'normal'); }); await page.goto(L.HTML.replace('#tempo=schnell', '#tempo=normal')); await L.sleep(500);
  await L.startAIGame(page, 'lux');
  await page.evaluate(() => {
    const S = RB.UI._S, v = S.view, opp = 1 - v.me; const ids = Object.keys(RB.Cards.defs).filter(k => /unit/i.test(RB.Cards.defs[k].type || '')).slice(100, 102);
    RB.UI._revealFx({ type: 'reveal', player: opp, from: 'deck', sourceId: v.players[opp].legend && v.players[opp].legend.id, cards: ids.map((d, i) => ({ id: 'rv' + i, defId: d, name: RB.Cards.defs[d].name })) }, 0);
  });
  console.log(await page.evaluate(() => ({ fx: RB.UI._S.fxOn, err: String(RB.UI._S.fxErr || ''), evl: RB.UI._S.evLast, fxEls: document.querySelectorAll('.reveal-plate').length })));
  await L.sleep(900); console.log(await page.evaluate(() => [document.querySelectorAll('.reveal-plate').length, document.querySelectorAll('.fx .ghost, .ghost').length, (document.querySelector('.reveal-plate')||{}).textContent]));
  await L.snap(page, 'reveal-1s'); await L.sleep(1600); await L.snap(page, 'reveal-2.9s');
  console.log(errors.slice(0, 5)); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
