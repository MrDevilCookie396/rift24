const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w, h] = [+process.argv[2] || 1440, +process.argv[3] || 900], mobile = process.argv.includes('mobile');
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  await lib.startAIGame(page);
  for (let i = 0; i < 160; i++) { const n = await lib.count(page, '.units .cw:not(.back)'); if (n >= 4) break; await lib.botStep(page); }
  await sleep(1200); await lib.snap(page, `fxb-${w}x${h}${mobile ? 'm' : ''}`);
  console.log(JSON.stringify(await page.evaluate(() => ['.table','.bd3d','.tboard','.bf','.brow','.hand','.units'].map(s => { const e = document.querySelector(s); const r = e && e.getBoundingClientRect(); return s + ' ' + (r ? [r.left, r.top, r.width, r.height].map(Math.round) : null); }))));
  console.log('errors', errors.slice(0, 5)); await browser.close();
})();
