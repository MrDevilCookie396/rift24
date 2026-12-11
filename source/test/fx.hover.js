// Hover a board card in the 3D table and snapshot; verifies hit-testing (elementFromPoint at the card centre resolves to the card).
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w, h] = [+process.argv[2] || 1440, +process.argv[3] || 900];
  const { page, browser, errors } = await lib.open({ w, h });
  await lib.startAIGame(page);
  await lib.playUntil(page, st => document && false, 1).catch(() => 0);
  for (let i = 0; i < 120; i++) { const n = await lib.count(page, '.units .cw:not(.back)'); if (n >= 3) break; await lib.botStep(page); }
  await sleep(800);
  const c = await lib.center(page, '.bf .units .cw:not(.back)', 0);
  if (c) {
    await page.mouse.move(c.x, c.y); await sleep(400);
    const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const cw = e && e.closest('.cw'); return { ok: !!cw, hover: !!(cw && cw.matches(':hover')) }; }, [c.x, c.y]);
    console.log('hit', JSON.stringify(hit)); await lib.snap(page, `fx-hover-${w}x${h}`);
  } else console.log('no unit found');
  console.log('errors', errors.slice(0, 5)); await browser.close();
})();
