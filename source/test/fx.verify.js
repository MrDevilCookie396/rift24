// Verification: critters stay clear of UI, canvases below decision UI, hit-testing intact. node test/fx.verify.js w h [mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w, h] = [+process.argv[2] || 1440, +process.argv[3] || 900], mobile = process.argv.includes('mobile');
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  await lib.startAIGame(page);
  for (let i = 0; i < 200; i++) { if (await lib.count(page, '.units .cw:not(.back)') >= 4) break; await lib.botStep(page); }
  await sleep(2500); await lib.snap(page, `fxv-${w}x${h}${mobile ? 'm' : ''}`);
  console.log(JSON.stringify(await page.evaluate(() => { const z = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).zIndex : null; }; const C = RB.Critters; return { pcanvas: z('.pcanvas'), efx: z('.efxcanvas'), decide: z('.decide-host'), n: C._list().length, vis: C._list().filter(c => c.al > .3).length, hitOnCanvas: document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== document.querySelector('canvas.rb-critters') }; })), errors.slice(0, 4));
  await browser.close();
})();
