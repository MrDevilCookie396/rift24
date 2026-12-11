// Misst CPU-Frame-Zeit, Draw-Calls, Dreiecke der 3D-Welt (headless = Software-GL, nur relative Werte).  node test/world3d.perf.js [w h] [mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const num = process.argv.filter(a => /^\d+$/.test(a)).map(Number), mobile = process.argv.includes('mobile'); const { page, browser } = await lib.open({ w: num[0] || (mobile ? 915 : 1440), h: num[1] || (mobile ? 412 : 900), mobile });
  await lib.startAIGame(page); await sleep(2000);
  for (const q of ['high', 'low']) {
    const r = await page.evaluate(async q => { RB.World3D.quality(q); await new Promise(r => setTimeout(r, 800)); const f0 = RB.World3D.state.frames, t0 = performance.now(); await new Promise(r => setTimeout(r, 3000)); const n = RB.World3D.state.frames - f0, el = performance.now() - t0; const s = RB.World3D.stats(); return { q, fps: +(n / el * 1000).toFixed(1), cpuMs: s.frameMs, draws: s.draws, tris: s.tris, points: s.points, dpr: s.dpr, size: s.w + 'x' + s.h }; }, q);
    console.log(JSON.stringify(r));
  }
  await browser.close();
})();
