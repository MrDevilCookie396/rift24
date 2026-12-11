// Face-preset grid on one model: node test/emo-face.js [Model] [top|seated] [scale] -> test/out/emo-face-<Model>-<view>.png
const lib = require('./shots-lib'); const path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const model = process.argv[2] || 'Cat', v = process.argv[3] || 'top', S = +process.argv[4] || 1.6;
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2000);
  await page.addStyleTag({ content: 'body > :not(.w3d-canvas):not(.rb-snacktray):not(.rb-sn-ghost){visibility:hidden !important}.w3d-fg{visibility:visible !important}' });
  await page.evaluate(([v, L]) => { window.__lean = L; RB.TiltView.set(v); }, [v, +process.argv[5] || 0]); await sleep(1800);
  await page.evaluate(([model, S]) => {
    const W = RB.World3D; RB.Critters._c3.cr.forEach(c => { c.x = -60; c.z = -60; c.st = 'sleep'; c.t = 99; }); (window._ma || []).forEach(a => a.remove()); window._ma = [];
    const pre = [{}, { shape: 1, lu: .05 }, { shape: 2 }, { shape: 3 }, { lu: .5, ll: .2, look: [.3, .2] }, { shape: 4, blush: 1 }, { tear: 1, tilt: .35, lu: .2, ps: 1.2 }, { ps: .5, lu: 0, ia: .9, look: [-.4, .3] }];
    pre.forEach((p, i) => { const g = W.pickGround(180 + (i % 4) * 250, 270 + Math.floor(i / 4) * 210, null, 0); const a = W.addModelActor({ model, layer: 'fg', pos: [g.x, 0, g.z], scl: S, yaw: 0 }); a.pose.setLean(0, -(window.__lean || 0)); a.face.build(Object.assign({ raw: 1 }, p)); a.facePar = p; window._ma.push(a); });
  }, [model, S]);
  await sleep(1200);
  await page.screenshot({ path: path.resolve(__dirname, 'out', 'emo-face-' + model + '-' + v + '.png') });
  console.log(errors.filter(e => !/Failed to load|NAVIGATION/.test(e)).slice(0, 5)); await browser.close();
})();
