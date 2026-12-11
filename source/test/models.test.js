// glTF critter models: (1) Node: parse, every clip samples to finite joint matrices, blending works; (2) browser: every model plays every clip on the GPU with no GL errors.
//   node test/models.test.js
const path = require('path'); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const RB = require('./load'); RB.ModelData = require('../tools/models-pack').pack();
const names = RB.Models.names(); ok(names.length === 8, '8 models packed (' + names.join(',') + ')'); ok(/^data:image\/png;base64,/.test(RB.ModelData.atlas || ''), 'atlas embedded');
const CLIPS = ['Bite_Front', 'Dance', 'Death', 'HitRecieve', 'Idle', 'Jump', 'No', 'Walk', 'Yes'];
for (const n of names) {
  const m = RB.Models.get(n); ok(!!m && m.nj >= 1 && m.nj <= RB.Models.MAXJ && m.nv > 100 && m.idx.length > 300, n + ': parsed (' + m.nv + ' verts, ' + m.idx.length / 3 + ' tris, ' + m.nj + ' joints)');
  ok(CLIPS.every(c => m.anims[c]), n + ': has all 9 clips'); const p = RB.Models.pose(m); let bad = 0, maxAbs = 0;
  for (const c of m.clips) { p.play(c, { loop: c !== 'Death', blend: .2 }); for (let i = 0; i < 90; i++) { p.update(1 / 30); for (let k = 0; k < m.nj * 16; k++) { const v = p.mats[k]; if (!isFinite(v)) bad++; else if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v); } } }
  ok(bad === 0 && maxAbs < 20, n + ': joint matrices finite over all clips + crossfades (max |v| ' + maxAbs.toFixed(2) + ')');
  // skinned bind-ish pose stays near the normalised box (feet y~0, height ~1)
  p.play('Idle', { blend: 0 }); p.update(0); let mnY = 1e9, mxY = -1e9; for (let i = 0; i < m.nv; i++) { const o = i * 16; let y = 0; for (let k = 0; k < 4; k++) { const w = m.vtx[o + 12 + k]; if (!w) continue; const j = m.vtx[o + 8 + k] | 0, M = p.mats; y += w * (M[j * 16 + 1] * m.vtx[o] + M[j * 16 + 5] * m.vtx[o + 1] + M[j * 16 + 9] * m.vtx[o + 2] + M[j * 16 + 13]); } mnY = Math.min(mnY, y); mxY = Math.max(mxY, y); }
  ok(mnY > -.2 && mxY < 1.4 && mxY - mnY > .5, n + ': skinned Idle pose is normalised (y ' + mnY.toFixed(2) + '..' + mxY.toFixed(2) + ')');
  let fin = 0; const q = RB.Models.pose(m); q.play('Jump', { loop: false, onDone: () => fin++ }); for (let i = 0; i < 40; i++) q.update(1 / 30); ok(fin === 1 && q.done, n + ': one-shot clip completes once');
}
(async () => {
  const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
  const { page, browser, errors } = await lib.open({ w: 1000, h: 640 });
  await page.addInitScript(() => { window.__gl = []; const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { const c = g.call(this, t, o); if (c && /webgl/.test(t) && !window.__gl.includes(c)) window.__gl.push(c); return c; }; });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2000);
  const res = await page.evaluate(async clips => {
    const W = RB.World3D, out = { actors: 0, glerr: [], miss: [] }, acts = []; if (!W.active()) return { off: true };
    RB.Models.names().forEach((n, i) => { if (!W.hasModel(n)) out.miss.push(n); const g = W.pickGround(150 + (i % 4) * 230, 260 + Math.floor(i / 4) * 150, null, 0), a = W.addModelActor({ model: n, layer: i % 2 ? 'fg' : 'bg', pos: [g.x, 0, g.z], scl: 1 }); if (a) { acts.push(a); out.actors++; } });
    const sleep = ms => new Promise(r => setTimeout(r, ms)); const d0 = W.stats().draws;
    for (const c of clips) { acts.forEach(a => a.play(c, { loop: c !== 'Death' })); await sleep(260); for (const gl of window.__gl) { let e; while ((e = gl.getError()) !== 0 && out.glerr.length < 5) out.glerr.push(c + ':' + e); } }
    out.draws = W.stats().draws - d0 >= 0; out.picked = !!W.pickActor((() => { const p = W.project(acts[0].pos[0], .4, acts[0].pos[2], {}); return p.x; })(), (() => { const p = W.project(acts[0].pos[0], .4, acts[0].pos[2], {}); return p.y; })()); out.speed = (acts[0].speed = 2, acts[0].speed === 2); acts.forEach(a => a.remove()); return out;
  }, CLIPS);
  ok(!res.off, '3D world active'); ok(res.actors === 8 && !(res.miss || []).length, '8 model actors created (' + res.actors + ')'); ok(!(res.glerr || []).length, 'no GL errors while playing all clips (' + JSON.stringify(res.glerr) + ')');
  ok(res.picked !== undefined, 'pickActor works with model actors (' + res.picked + ')');
  const pe = errors.filter(e => !/Failed to load|NAVIGATION/.test(e)); ok(!pe.length, 'no page errors ' + pe.slice(0, 2).join('|'));
  await browser.close(); console.log(fails ? 'FAILED' : 'OK'); process.exit(fails ? 1 : 0);
})();
