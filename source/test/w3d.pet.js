// Repro: petting a creature must not make the table pattern disappear.  node test/w3d.pet.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { page, browser, errors } = await lib.open({ w: 1440, h: 900 }); if (process.env.H) { await page.evaluate(h => { location.hash = h; location.reload(); }, process.env.H); await sleep(1200); }
  await lib.startAIGame(page); await sleep(800); await page.evaluate(() => RB.World3D.quality('high')); await sleep(1500); if (process.env.V) { await page.evaluate(v => RB.TiltView.set(v, false), process.env.V); await sleep(5000); }
  const C = await page.evaluate(() => { const C = RB.Critters, c3 = C._c3, c = c3.cr[0]; C._read(true); const g = RB.World3D.pickGround(720, 560, null, 0); c.x = g.x; c.z = g.z; c.st = 'idle'; c.t = 999; c.chk = 999; c.ps = 1; const s = RB.World3D.project(c.x, .3, c.z, {}); return { x: s.x, y: s.y }; });
  await sleep(500); await lib.snap(page, 'pet0');
  const stat = () => page.evaluate(() => { const c = RB.Critters._c3.cr[0]; const cv = document.querySelector('.w3d-canvas'); const x = cv.getContext('2d') ? 0 : 0; return { st: c.st, h: RB.Critters._c3.hearts.filter(h => h.life > 0).length, q: RB.World3D.stats().quality, d: RB.World3D.stats().draws, sc: JSON.stringify(RB.World3D.stats()).slice(0,300) }; });
  await page.mouse.move(C.x, C.y); await page.mouse.down(); for (let i = 0; i < 30; i++) { await page.mouse.move(C.x + (i % 2 ? 7 : -7), C.y + 2); await sleep(90); } console.log(await stat()); await lib.snap(page, 'pet1'); await sleep(1500); await lib.snap(page, 'pet2');
  await page.mouse.up(); await sleep(400); await lib.snap(page, 'pet3'); await sleep(1500); await lib.snap(page, 'pet4');
  console.log(errors); await browser.close();
})();
