// Board views with the glTF critters (Top + Seated) -> test/out/mdl-board-<view>.png   (node test/mdl-board.js [seed])
const lib = require('./shots-lib'); const path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const seed = +process.argv[2] || 7;
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await page.evaluate(s => RB.Critters.seed(s), seed); await sleep(3500);
  for (const v of ['top', 'seated']) {
    await page.evaluate(v => RB.TiltView.set(v), v); await sleep(2200);
    console.log(v, await page.evaluate(() => RB.Critters._c3.cr.map(c => c.mdl + ':' + c.st + ':' + (c.clip || '')).join(' ')));
    await page.screenshot({ path: path.resolve(__dirname, 'out', 'mdl-board-' + v + '.png') });
  }
  console.log(errors.filter(e => !/Failed to load|NAVIGATION/.test(e)).slice(0, 5)); await browser.close();
})();
