// Node-Test: alle 3D-Themen + Tisch bauen, keine NaN, Dreiecks-/Partikelbudget, Themenwahl fuer alle Battlefields.  node test/world3d.geometry.js
const RB = require('./load'); const W = RB.World3D; let bad = 0;
const fail = m => { console.log('FAIL', m); bad++; };
const keys = Object.keys(W._meta); const budget = { tris: 22000, pts: 400 };
for (const k of keys) {
  if (!W._themes[k]) { fail('theme missing ' + k); continue; }
  const b = new W.Builder(7); b.def = { name: k + ' test', id: k }; W._themes[k](b, { A: 2, r: b.r });
  const all = b.sol.concat(b.tra); for (let i = 0; i < all.length; i++) if (!isFinite(all[i])) { fail(k + ' NaN at ' + i); break; }
  const pts = b.pa.length / 14, tris = (b.sol.length / 13) / 3; if (tris > budget.tris) fail(k + ' too many tris ' + tris); if (pts > budget.pts) fail(k + ' too many particles ' + pts);
  for (let i = 0; i < b.sol.length; i += 13) if (Math.abs(b.sol[i]) > 4 || b.sol[i + 1] > 3 || Math.abs(b.sol[i + 2]) > 2.2 || b.sol[i + 1] < -.6) { fail(k + ' vertex out of range ' + b.sol.slice(i, i + 3).map(v => v.toFixed(2))); break; }
  console.log(k.padEnd(9), 'tris', String(tris | 0).padStart(6), 'trans', (b.tra.length / 39) | 0, 'particles', pts, 'lights', b.lights.length);
}
const tb = new W.Builder(1); W._buildTable(tb, { W: 13.6, D: 5.9, bf: [{ x: 0, z: -2.5, w: 5, d: 2.3 }], bases: [{ x: 0, z: -.9, w: 10, d: 1.4, me: true }] }, false); console.log('table tris', (tb.sol.length / 39) | 0, 'lights', tb.lights.length); if (tb.sol.some(v => !isFinite(v))) fail('table NaN');
const bfs = Object.values(RB.Cards.defs).filter(c => c.type === 'battlefield'); const cnt = {}; bfs.forEach(c => { const t = W.themeOf(c); cnt[t] = (cnt[t] || []).concat(c.name); });
Object.keys(cnt).forEach(t => console.log(t, cnt[t].length, cnt[t].slice(0, 6).join('; ')));
if (!bfs.length || Object.keys(cnt).some(t => !W._themes[t])) fail('theme mapping');
console.log(bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
