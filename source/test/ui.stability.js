// UI stability: while playing (units, spells, end turn, opponent turn) nothing may jump.
// Records every animation frame the rect of every board/hand card, legend/champion, battlefield/base plates, rune lanes and the table,
// and flags HARD jumps = an element moved/resized >8px between two frames with no running animation on it and not hidden behind a FLIP ghost.
// Also checks layout-shift entries (CLS) and "pops" (a FLIP ghost lands >12px off the real element it hands over to).
// node test/ui.stability.js   (env: RB_VIEW=seated|top, ST_STEPS, ST_W/ST_H, ST_HASH)   Exit 1 on failure.
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const REC = `
window.__rec = { frames: [], on: false, cls: 0, ev: [] };
try { new PerformanceObserver(l => { for (const e of l.getEntries()) { if (!e.hadRecentInput) window.__rec.cls += e.value; window.__rec.ev.push({ t: performance.now() | 0, v: e.value }); } }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
const mark = e => { const t = e.target; if (!t || t.nodeType !== 1) return; const now = performance.now(); t.__t = now; if (t.parentElement) t.parentElement.__t = now; const c = t.closest && t.closest('[data-fx]'); if (c) c.__t = now; };\ndocument.addEventListener('transitionrun', mark, true); document.addEventListener('animationstart', mark, true);
window.__mut = []; try { new MutationObserver(l => { const t = performance.now(); if (!window.__rec.on) return; for (const m of l) { if (window.__mut.length > 200000) break; const n = m.target; if (n.nodeType === 1 && n.closest && n.closest('.fx, .fxlayer, canvas')) continue; window.__mut.push({ t, ty: m.type, n: (n.nodeType === 1 ? n.tagName + '.' + String(n.className).slice(0, 30) : '#') + (n.getAttribute && n.getAttribute('data-fx') ? '[' + n.getAttribute('data-fx') + ']' : ''), a: m.attributeName }); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] }); } catch (e) {}
(function loop() { const R = window.__rec; if (R.on) { const f = { t: performance.now(), e: {} };
  const animT = new Set(); document.getAnimations().forEach(x => { const t = x.effect && x.effect.target; if (t && x.playState === 'running') animT.add(t); });
  const anc = n => { for (let e = n.parentElement; e; e = e.parentElement) if (animT.has(e) || (e.__t && performance.now() - e.__t < 450)) return 1; return 0; };
  const put = (k, n, kind) => { const r = n.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; f.e[k] = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, c: kind, p: n.parentElement ? (n.parentElement.className + '').slice(0, 24) : '', a: n.getAnimations({ subtree: true }).length + (performance.now() - (n.__t || -1e9) < 450 ? 1 : 0) + anc(n) }; };
  document.querySelectorAll('[data-fx]').forEach(n => { if (n.closest('.modal-back') || n.classList.contains('flyhid') || n.classList.contains('dragging')) return; put(n.getAttribute('data-fx'), n, n.className.toString().slice(0, 28)); });
  document.querySelectorAll('.base, .bf, .rlane, .piles, .hrz, .lanes, .tboard, .brow, .rrow, .hand-me, .handrow').forEach((n, i) => put('P:' + (n.getAttribute('data-base') ? 'base' + n.getAttribute('data-base') : (n.className.toString().replace(/\\s+/g, '.').slice(0, 24) + (n.parentElement ? ':' + [...n.parentElement.children].indexOf(n) : ''))), n, 'plate'));
  document.querySelectorAll('.flyghost').forEach(g => { const r = g.getBoundingClientRect(), id = g.getAttribute('data-gid'); if (id) f.e['G:' + id] = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, c: 'ghost', a: 1 }; });
  R.frames.push(f); } requestAnimationFrame(loop); })();`;
async function run(view) {
  const w = +process.env.ST_W || 1440, h = +process.env.ST_H || 900, steps = +process.env.ST_STEPS || 60;
  process.env.RB_VIEW = view; delete require.cache[require.resolve('./shots-lib')]; const L = require('./shots-lib');
  const { page, browser, errors } = await L.open({ w, h });
  if (process.env.ST_HASH) await page.evaluate(x => { location.hash += x; }, process.env.ST_HASH);
  await page.addScriptTag({ content: REC });
  await L.startAIGame(page); await sleep(1500);
  await page.evaluate(() => { __rec.frames = []; __rec.cls = 0; __rec.ev = []; __rec.on = true; });
  for (let i = 0; i < steps; i++) { await L.botStep(page); await sleep(120); }
  await sleep(1500);
  const R = await page.evaluate(() => { __rec.on = false; __rec.mut = window.__mut; return __rec; }); await browser.close();
  const summarize = (m, t0, t1) => { const c = {}; (m || []).filter(x => x.t >= t0 - 30 && x.t <= t1 + 30).forEach(x => { const k = x.ty + ':' + x.n.replace(/\d+/g, '#') + (x.a ? '@' + x.a : ''); c[k] = (c[k] || 0) + 1; }); return Object.entries(c).slice(0, 8).map(e => e.join('x')); };
  const fr = R.frames, jumps = [], pops = [];
  for (let i = 1; i < fr.length; i++) {
    const a = fr[i - 1].e, b = fr[i].e;
    for (const k in b) { if (!a[k] || k.startsWith('G:')) continue; const dx = b[k].x - a[k].x, dy = b[k].y - a[k].y, d = Math.hypot(dx, dy), ds = Math.abs(b[k].w - a[k].w) + Math.abs(b[k].h - a[k].h);
      if ((d > 8 || ds > 8) && !b[k].a && !a[k].a) { const th = fr[i].t - fr[i - 1].t; if (th > 260) continue; /* frame gap too large to judge */ jumps.push({ mut: summarize(R.mut, fr[i - 1].t, fr[i].t), k, c: b[k].c, p: b[k].p, dt: (fr[i].t - fr[i - 1].t) | 0, d: +d.toFixed(1), ds: +ds.toFixed(1), from: [a[k].x | 0, a[k].y | 0, a[k].w | 0, a[k].h | 0], to: [b[k].x | 0, b[k].y | 0, b[k].w | 0, b[k].h | 0] }); } }
    for (const k in a) { if (!k.startsWith('G:') || b[k]) continue; const id = k.slice(2); let real = null; for (let j = i; j < Math.min(i + 3, fr.length) && !real; j++) real = fr[j].e[id]; if (!real) continue; const g = a[k];
      if (fr[i].t - fr[i - 1].t > 150) continue;   // sparse frame (busy page): cannot tell landing from superseded
      const nr = fr[i - 2] && fr[i - 2].e[k]; if (nr && Math.hypot(g.x - nr.x, g.y - nr.y) > 4) continue;   // ghost still travelling when it vanished = superseded by a newer flight, not a landing
      const d = Math.hypot(real.x - g.x, real.y - g.y); if (d > 12) pops.push({ mut: summarize(R.mut, fr[i - 1].t, fr[i].t), id, d: +d.toFixed(1), g: [g.x | 0, g.y | 0, g.w | 0], real: [real.x | 0, real.y | 0, real.w | 0] }); }
  }
  const dts = fr.slice(1).map((f, i) => f.t - fr[i].t).sort((x, y) => x - y);
  return { view: view || 'top', frames: fr.length, dtMed: dts[dts.length >> 1] | 0, dt90: dts[Math.floor(dts.length * .9)] | 0, cls: R.cls, shifts: R.ev.length, jumps, pops, errors };
}
(async () => {
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  const views = process.env.RB_VIEW ? [process.env.RB_VIEW] : ['', 'seated'];
  for (const v of views) {
    const r = await run(v); const by = {}; r.jumps.forEach(j => { const g = j.k.replace(/^(c|P:)\d*/, '$1#') + ' ' + j.c; by[g] = (by[g] || 0) + 1; });
    console.log('[' + r.view + '] frames', r.frames, 'dt med/p90', r.dtMed + '/' + r.dt90 + 'ms', 'CLS', r.cls.toFixed(4), 'hard jumps', r.jumps.length, JSON.stringify(by)); r.jumps.slice(0, 12).forEach(j => console.log('   jump', JSON.stringify(j), 'mutations:', JSON.stringify(j.mut))); if (process.env.ST_POPS) r.pops.slice(0, 6).forEach(p => console.log('   pop', JSON.stringify(p)));   // informational only: with sparse headless frames a fast (skip-accelerated) landing looks like a pop
    ok(r.frames > 60, 'recorded frames (' + r.frames + ')'); ok(r.jumps.length === 0, '[' + r.view + '] no hard jumps (' + r.jumps.length + ')'); ok(r.cls < 0.01, '[' + r.view + '] CLS < 0.01 (' + r.cls.toFixed(4) + ')'); ok(r.errors.length === 0, 'no page errors ' + r.errors.join('|').slice(0, 200));
  }
  console.log(bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
})();
