// Emotion close-ups of the glTF critters -> test/out/emo-<view>-<name>.png (+ emo-sheet-<view>.png via PIL)   node test/emo-shots.js [top,seated] [creatureIndex]
const lib = require('./shots-lib'); const path = require('path'); const { execSync } = require('child_process'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const views = (process.argv[2] || 'top,seated').split(','), ci = +process.argv[3] || 0, OUT = path.resolve(__dirname, 'out');
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2000);
  await page.addStyleTag({ content: 'body > :not(.w3d-canvas):not(.rb-snacktray):not(.rb-sn-ghost){visibility:hidden !important}.w3d-fg{visibility:visible !important}' });
  const cases = [['neutral', {}], ['happy', { ex: 'happy' }], ['love', { ex: 'love' }], ['sleepy', { ex: 'sleepy' }], ['curious', { ex: 'curious' }], ['startled', { ex: 'startled' }], ['sad', { ex: 'sad' }], ['dizzy', { ex: 'dizzy' }], ['proud', { ex: 'proud' }], ['sleep', { st: 'sleep' }], ['lookup', { vk: 1 }], ['pet', { st: 'pet', ex: 'love' }]];
  for (const v of views) {
    await page.evaluate(v => RB.TiltView.set(v), v); await sleep(1800);
    const files = [];
    for (const [name, o] of cases) {
      await page.evaluate(([o, ci]) => {
        const C = RB.Critters._c3; C.cr.forEach((c, i) => { if (i !== ci) { c.x = -60; c.z = -60; c.st = 'sleep'; c.t = 99; } }); const c = C.cr[ci]; const W = RB.World3D;
        const g = W.pickGround(550, 330, null, 0); c.x = g.x; c.z = g.z; c.u = 5.2; c.exForce = o.ex || null; c.st = o.st || 'idle'; c.t = 99; c.sub = ''; c.tx = c.x; c.tz = c.z; c.vk = o.vk ? 1 : (o.vk === 0 ? 0 : c.vk);
        clearInterval(window._hold); window._hold = setInterval(() => { c.t = 99; c.x = g.x; c.z = g.z; c.u = 5.2; c.exForce = o.ex || null; if (o.vk) c.vk = 1; if (o.st === 'pet') { c.petUntil = Date.now() + 500; } }, 30);
      }, [o, ci]);
      await sleep(1500);
      const pos = await page.evaluate(() => { const c = RB.Critters._c3.cr[0]; return null; });
      const f = path.join(OUT, 'emo-' + v + '-' + name + '.png'); await page.screenshot({ path: f, clip: { x: 390, y: 130, width: 320, height: 280 } }); files.push(f);
    }
    execSync('python3 -c "\nfrom PIL import Image\nimport sys\nfs=sys.argv[2:]\nim=[Image.open(f) for f in fs]\nw,h=im[0].size\nS=Image.new(\'RGB\',(w*4,h*3))\nfor i,x in enumerate(im): S.paste(x,((i%4)*w,(i//4)*h))\nS.save(sys.argv[1])" ' + path.join(OUT, 'emo-sheet-' + v + '.png') + ' ' + files.join(' '));
  }
  console.log(errors.filter(e => !/Failed to load|NAVIGATION/.test(e)).slice(0, 5)); await browser.close();
})();
