// UI perf: plays bot steps with CPU throttle (default 4x) and reports frame-time p50/p95, long tasks, layout/style-recalc counts+durations, DOM nodes, JS heap.
// node test/perf.ui.js [--mobile] [--steps N] [--rate 4] [--json] [--nocheck]   Fails (exit 1) if thresholds regress (env PERF_P95, PERF_LT, PERF_NODES override).
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1] && !/^--/.test(process.argv[i + 1]) ? +process.argv[i + 1] : true); };
const REC = `window.__pf={fr:[],lt:[],on:false}; try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(window.__pf.on)window.__pf.lt.push(e.duration)}).observe({type:'longtask',buffered:false})}catch(e){}
(function f(){let p=performance.now();function loop(t){if(window.__pf.on)window.__pf.fr.push(t-p);p=t;requestAnimationFrame(loop)}requestAnimationFrame(loop)})();`;
async function metrics(cdp) { const m = {}; (await cdp.send('Performance.getMetrics')).metrics.forEach(x => m[x.name] = x.value); return m; }
(async () => {
  const mobile = !!arg('mobile'), steps = arg('steps', 45) | 0, rate = arg('rate', 4);
  const { page, browser, errors } = await lib.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
  const fxm = process.argv.indexOf('--fx') > 0 ? process.argv[process.argv.indexOf('--fx') + 1] : ''; if (fxm) { await page.goto(lib.HTML.replace('fx=voll', 'fx=' + fxm)); await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(500); page.__navs = 0; errors.length = 0; }
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  await page.addScriptTag({ content: REC });
  await lib.startAIGame(page); await sleep(1200);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate(() => { __pf.fr = []; __pf.lt = []; __pf.on = true; RB.UI._S.pf = []; RB.UI._S.pfp = {}; });
  const m0 = await metrics(cdp);
  for (let i = 0; i < steps; i++) { await lib.botStep(page); await sleep(100); }
  await sleep(1200);
  // optional long session: --long N more steps; DOM nodes / heap must stay bounded (sampled at 1/3 and end)
  let grow = null;
  if (arg('long', 0)) { const nS = async () => page.evaluate(() => ({ n: document.getElementsByTagName('*').length, h: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0 })); const a = await nS(); const N = arg('long', 0) | 0; for (let i = 0; i < N; i++) { await lib.botStep(page); await sleep(60); if (i === N >> 1) { await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); } } await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); await sleep(600); const b = await nS(); grow = { nodes0: a.n, nodes1: b.n, heap0: +a.h.toFixed(1), heap1: +b.h.toFixed(1) }; }
  const m1 = await metrics(cdp);
  const R = await page.evaluate(() => { __pf.on = false; return { fr: __pf.fr, lt: __pf.lt, nodes: document.getElementsByTagName('*').length, pf: RB.UI._S.pf, pfp: RB.UI._S.pfp }; });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const fr = R.fr.slice().sort((a, b) => a - b), q = p => fr[Math.min(fr.length - 1, Math.floor(fr.length * p))] || 0;
  const d = k => (m1[k] - m0[k]);
  const out = { mode: mobile ? 'mobile' : 'desktop', rate, frames: fr.length, p50: +q(.5).toFixed(1), p95: +q(.95).toFixed(1), p99: +q(.99).toFixed(1), longTasks: R.lt.length, longTaskMs: Math.round(R.lt.reduce((a, b) => a + b, 0)), maxLongTask: Math.round(Math.max(0, ...R.lt)),
    layouts: d('LayoutCount'), layoutMs: Math.round(d('LayoutDuration') * 1000), recalcs: d('RecalcStyleCount'), recalcMs: Math.round(d('RecalcStyleDuration') * 1000), scriptMs: Math.round(d('ScriptDuration') * 1000), taskMs: Math.round(d('TaskDuration') * 1000),
    nodes: R.nodes, cdpNodes: m1.Nodes, heapMB: +(m1.JSHeapUsedSize / 1048576).toFixed(1), errors: errors.length, grow };
  const rd = (R.pf || []).map(x => x.render).sort((a, b) => a - b); out.renders = rd.length; out.renderMed = +(rd[rd.length >> 1] || 0).toFixed(1); out.renderP95 = +(rd[Math.floor(rd.length * .95)] || 0).toFixed(1); out.renderSum = Math.round(rd.reduce((a, b) => a + b, 0));
  out.parts = Object.entries(R.pfp || {}).map(([k, v]) => k + ':' + Math.round(v[0]) + '/' + Math.round(v[1])).join(' ');
  console.log(JSON.stringify(out)); if (errors.length) console.log(errors.slice(0, 4).join('\n'));
  await browser.close();
  if (process.argv.includes('--nocheck')) return;
  const T = { p95: 300 * rate, lt: 120 * rate, nodes: 6000 };   // coarse gates for the shared headless CPU (software GL): catch gross regressions only; per-run numbers are the real report
  T.p95 = +process.env.PERF_P95 || T.p95; T.lt = +process.env.PERF_LT || T.lt; T.nodes = +process.env.PERF_NODES || T.nodes;
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  ok(out.p95 <= T.p95, 'frame p95 ' + out.p95 + 'ms <= ' + T.p95); ok(out.longTasks <= T.lt, 'long tasks ' + out.longTasks + ' <= ' + T.lt); ok(out.nodes <= T.nodes, 'DOM nodes ' + out.nodes + ' <= ' + T.nodes); ok(!errors.length, 'no page errors'); if (grow) { ok(grow.nodes1 <= Math.max(grow.nodes0 * 1.5, grow.nodes0 + 800), 'long session: DOM nodes bounded ' + grow.nodes0 + ' -> ' + grow.nodes1); ok(grow.heap1 <= grow.heap0 * 2.5 + 30, 'long session: heap bounded ' + grow.heap0 + ' -> ' + grow.heap1 + ' MB'); }
  process.exit(bad ? 1 : 0);
})();
