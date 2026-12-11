// Close-ups of all glTF critter models on the table -> test/out/mdl-grid-<view>-<clip>.png   (node test/mdl-shots.js [clip] [top,seated] [scale])
const lib = require('./shots-lib'); const path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const clip = process.argv[2] || 'Idle', views = (process.argv[3] || 'top,seated').split(','), S = +process.argv[4] || 1.5;
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2000);
  await page.addStyleTag({ content: 'body > :not(.w3d-canvas):not(.rb-snacktray):not(.rb-sn-ghost){visibility:hidden !important}.w3d-fg{visibility:visible !important}' });
  for (const v of views) {
    await page.evaluate(v => RB.TiltView.set(v), v); await sleep(1800);
    await page.evaluate(([clip, S]) => {
      const W = RB.World3D; RB.Critters._c3.cr.forEach(c => { c.x = -60; c.z = -60; c.st = 'sleep'; c.t = 99; }); (window._ma || []).forEach(a => a.remove()); window._ma = [];
      RB.Models.names().forEach((n, i) => { const g = W.pickGround(180 + (i % 4) * 250, 270 + Math.floor(i / 4) * 210, null, 0); const a = W.addModelActor({ model: n, layer: 'fg', pos: [g.x, 0, g.z], scl: S, yaw: 0 }); a.play(clip); window._ma.push(a); });
    }, [clip, S]);
    await sleep(1200);
    await page.screenshot({ path: path.resolve(__dirname, 'out', 'mdl-grid-' + v + '-' + clip + '.png') });
  }
  console.log(errors.filter(e => !/Failed to load|NAVIGATION/.test(e)).slice(0, 5)); await browser.close();
})();
