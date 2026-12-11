// Visual check for the 3D table: node test/fx.shots.js [w h] [mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w, h] = [+process.argv[2] || 1440, +process.argv[3] || 900], mobile = process.argv.includes('mobile');
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  if (process.argv.includes('reduced')) { await page.goto(lib.HTML.replace('fx=voll', 'fx=reduziert')); await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(400); }
  await lib.startAIGame(page);
  await sleep(600); await lib.snap(page, `fx-main-${w}x${h}`);
  const r = await lib.playUntil(page, st => (st.showdown || 0) || st.movable > 0 && Math.random() < .02, 300).catch(() => null);
  await sleep(500); await lib.snap(page, `fx-more-${w}x${h}`);
  console.log('errors', errors.slice(0, 5)); await browser.close();
})();
