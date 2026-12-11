// Screenshots der 3D-Welt (voll):  node test/w3d.shot.js [mobile] [tag]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mobile = process.argv.includes('mobile'); const tag = process.argv[process.argv.length - 1].replace(/\W/g, '') || 'x';
  const { page, browser, errors } = await lib.open({ w: mobile ? 915 : 1440, h: mobile ? 412 : 900, mobile });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full'; }); await page.reload(); await sleep(400);
  await lib.startAIGame(page); await lib.playUntil(page, async () => false, 14).catch(() => {}); await sleep(5000);
  console.log(JSON.stringify(await page.evaluate(() => RB.World3D.stats())));
  await lib.snap(page, 'w3d-' + (mobile ? 915 : 1440) + '-' + tag); console.log(errors.slice(0, 3)); await browser.close();
})();
