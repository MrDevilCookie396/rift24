// Frame-time measurement on a crowded board (rAF deltas via performance.now) + critter checks. node test/fx.perf.js [w h] [mobile] [aus]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w, h] = [+process.argv[2] || 1440, +process.argv[3] || 900], mobile = process.argv.includes('mobile');
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  if (process.argv.includes("aus")) { await page.goto(lib.HTML.replace('fx=voll', 'fx=aus')); await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(400); }
  if (process.argv.includes('nocrit')) await page.evaluate(() => RB.Critters.setOn(false));
  await lib.startAIGame(page);
  for (let i = 0; i < 220; i++) { const n = await lib.count(page, '.units .cw:not(.back)'); if (n >= 5) break; await lib.botStep(page); }
  await sleep(1500);
  if (process.argv.includes('shot')) await lib.snap(page, `fx-critters-${w}x${h}${mobile ? 'm' : ''}`);
  const res = await page.evaluate(() => new Promise(done => { const d = []; let p = performance.now(), n = 0; function f(t) { d.push(t - p); p = t; if (++n < 90) requestAnimationFrame(f); else { d.shift(); d.sort((a, b) => a - b); const avg = d.reduce((a, b) => a + b, 0) / d.length; done({ avg: +avg.toFixed(2), p50: +d[d.length >> 1].toFixed(2), p95: +d[Math.floor(d.length * .95)].toFixed(2), max: +d[d.length - 1].toFixed(2) }); } } requestAnimationFrame(f); }));
  const cr = await page.evaluate(() => { const C = RB.Critters; if (!C) return null; return { running: C.running, n: C._list().length, cv: !!document.querySelector('canvas.rb-critters'), pe: document.querySelector('canvas.rb-critters') && getComputedStyle(document.querySelector('canvas.rb-critters')).pointerEvents, ms: C._stats.frames ? +(C._stats.ms / C._stats.frames).toFixed(3) : null, max: +C._stats.max.toFixed(2) }; });
  console.log('frame', JSON.stringify(res), 'critters', JSON.stringify(cr), 'errors', errors.slice(0, 5)); await browser.close();
})();
