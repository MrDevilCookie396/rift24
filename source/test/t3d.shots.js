// Table3D screenshots: node test/t3d.shots.js [tag] [t3=1|0]  (env TURN=n)  -> test/out/t3d-<tag>-{top,seated,zoom}.png
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const tag = process.argv[2] || 'x', t3 = process.argv[3] !== '0';
  const { page, browser, errors } = await lib.open({ w: 1440, h: 900 });
  await page.evaluate(h => { location.hash = h; }, '#tempo=schnell&fx=aus&t3d=' + (t3 ? 1 : 0)); await page.reload(); await sleep(400);
  await lib.startAIGame(page);
  await lib.playUntil(page, st => st.turn >= (+process.env.TURN || 7) && st.dkind === 'main' && st.dme === 1, 900).catch(() => {});
  await page.evaluate(() => { const b = [...document.querySelectorAll('[data-act="settings"]')].find(e => e.getBoundingClientRect().width > 2); b.click(); }); await sleep(400); await page.evaluate(() => document.querySelector('[data-fxmode="voll"]').click()); await sleep(300); await page.evaluate(() => { const s = document.querySelector('.settings-pop'); if (s) s.remove(); });
  await page.evaluate(t3 => { RB.World3D.quality('high'); RB.World3D.table3d(!!t3); }, t3); await sleep(4000);
  const info = await page.evaluate(() => ({ units: document.querySelectorAll('.units .cw').length, st: RB.World3D.stats(), t3: RB.World3D._t3 && RB.World3D._t3.stats() }));
  console.log(JSON.stringify(info));
  const path = require('path'), out = path.resolve(__dirname, 'out');
  const shot = async n => { await page.screenshot({ path: path.join(out, 't3d-' + tag + '-' + n + '.png') }); };
  await page.mouse.move(1395, 560); await sleep(1500); await shot('top');
  await page.evaluate(() => RB.TiltView.set('seated')); await sleep(4500); await shot('seated');
  await page.evaluate(() => RB.TiltView.set('top')); await sleep(2500);
  await page.mouse.move(720, 420); await page.mouse.wheel(0, -700); await sleep(3500); await shot('zoom');
  console.log(errors.filter(e => !/NAVIGATION/.test(e)).slice(0, 5)); await browser.close();
})();
