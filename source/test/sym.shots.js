// Screenshots of the point-symmetric layout: node test/sym.shots.js [view] [mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mobile = process.argv.includes('mobile'); const view = process.argv[2] && process.argv[2] !== 'mobile' ? process.argv[2] : '';
  const { page, browser } = await lib.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
  await lib.startAIGame(page); await sleep(800);
  if (view) await page.evaluate(v => RB.TiltView.set && RB.TiltView.set(v), view); await sleep(1800);
  await lib.snap(page, 'sym_' + (mobile ? 'mobile' : (view || 'top'))); await browser.close();
})();
