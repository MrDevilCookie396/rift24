// Micro benchmark of the critters render loop on a bare page (isolated from the heavy game page): node test/fx.micro.js [w h] [n]
const { chromium } = require('/opt/npm-tools/node_modules/playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const w = +process.argv[2] || 1440, h = +process.argv[3] || 900, n = +process.argv[4] || 3;
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const p = await b.newPage({ viewport: { width: w, height: h } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.setContent('<html class="fx-voll"><body style="margin:0"><div class="table" style="position:relative;width:' + w + 'px;height:' + (h - 40) + 'px;background:#123"></div></body></html>');
  await p.addScriptTag({ content: fs.readFileSync(path.join(__dirname, '../src/critters.js'), 'utf8') });
  await p.evaluate(() => RB.Critters._wake()); await p.waitForTimeout(600);
  const r = await p.evaluate(async n => { const C = RB.Critters; const t0 = performance.now(), f0 = C._stats.frames, m0 = C._stats.ms; C._stats.max = 0; let d = [], l = performance.now(); await new Promise(res => { let k = 0; (function f(t) { d.push(t - l); l = t; if (++k < 180) requestAnimationFrame(f); else res(); })(l); }); d.shift(); d.sort((a, b) => a - b);
    return { critters: C._list().length, tickMsAvg: +((C._stats.ms - m0) / (C._stats.frames - f0)).toFixed(3), tickMsMax: +C._stats.max.toFixed(2), rafAvg: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2), rafP95: +d[Math.floor(d.length * .95)].toFixed(2) }; }, n);
  console.log(JSON.stringify(r), errs); await p.screenshot({ path: path.join(__dirname, 'out/shots/fx-micro.png') }); await b.close();
})();
