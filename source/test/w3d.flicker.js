// Flicker-Messung: Luminanz-Varianz Frame-zu-Frame (Canvas-Readback, preserveDrawingBuffer).  node test/w3d.flicker.js [frames] [WxH]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const N = +process.argv[2] || 60, [W, H] = (process.argv[3] || '800x500').split('x').map(Number);
  const { page, browser, errors } = await lib.open({ w: W, h: H });
  await page.addInitScript(() => { window.__W3D_KEEP = true; }); await page.reload(); await sleep(400);
  await lib.startAIGame(page); await sleep(1500);
  await page.evaluate(() => { RB.World3D.quality('high'); }); await sleep(1500);
  const r = await page.evaluate(async N => {
    const W = RB.World3D, cv = document.querySelector('.w3d-canvas'), c2 = document.createElement('canvas'); c2.width = 96; c2.height = 60; const x = c2.getContext('2d', { willReadFrequently: true });
    const regs = { all: [0, 0, 1, 1], table: [.2, .35, .8, .75], far: [.1, .15, .9, .35] }, out = {}; for (const k in regs) out[k] = [];
    let desync = 0, last = W.state.frames, t0 = performance.now(), ts = [];
    for (let n = 0; n < N;) {
      await new Promise(r => setTimeout(r, 8)); if (W.state.frames === last) continue; last = W.state.frames; ts.push(performance.now());
      if (W.state.bgFrames !== W.state.fgFrames) desync++;
      x.drawImage(cv, 0, 0, 96, 60); const d = x.getImageData(0, 0, 96, 60).data;
      for (const k in regs) { const [a, b, c, e] = regs[k]; let s = 0, m = 0; for (let j = Math.floor(b * 60); j < Math.floor(e * 60); j++) for (let i = Math.floor(a * 96); i < Math.floor(c * 96); i++) { const o = (j * 96 + i) * 4; s += .2126 * d[o] + .7152 * d[o + 1] + .0722 * d[o + 2]; m++; } out[k].push(s / m); }
      n++;
    }
    const st = a => { const m = a.reduce((p, q) => p + q, 0) / a.length; const dd = a.slice(1).map((v, i) => Math.abs(v - a[i])); return { mean: +m.toFixed(2), sd: +Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / a.length).toFixed(3), meanAbsDelta: +(dd.reduce((p, q) => p + q, 0) / dd.length).toFixed(3), maxDelta: +Math.max(...dd).toFixed(3) }; };
    const res = {}; for (const k in out) res[k] = st(out[k]); res.fps = +(1000 * (ts.length - 1) / (ts[ts.length - 1] - ts[0])).toFixed(1); res.dpr = W.state.dpr; res.bgFrames = W.state.bgFrames; res.fgFrames = W.state.fgFrames; res.desync = desync; res.layers = !!W.state.layers; res.stable = !!W.state.stable; res.view = document.documentElement.className.match(/view-\w+/) + ''; return res;
  }, N);
  console.log(JSON.stringify(r)); const bad = r.all.maxDelta > 6 || r.bgFrames !== r.fgFrames || r.desync; console.log(bad ? 'FLICKER TEST FAIL' : 'flicker test ok'); console.log(errors.length ? errors.slice(0, 3) : 'no errors'); await browser.close();
})();
