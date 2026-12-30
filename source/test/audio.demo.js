// Listening demos from the shipped .ogg files: node test/audio.demo.js
// -> test/out/r3-music-demo.ogg (60 s: calm -> combat -> high stakes -> victory, crossfades as in the game) and r3-sfx-demo.ogg
const path = require('path'), fs = require('fs'), A = require('../assets/audio/tools/lib');
const OGG = path.join(__dirname, '../assets/audio/ogg'), OUT = path.join(__dirname, 'out'), SR = A.SR;
const meta = JSON.parse(fs.readFileSync(path.join(OGG, 'music.json'))), sfxMeta = JSON.parse(fs.readFileSync(path.join(OGG, 'sfx.json')));
fs.mkdirSync(OUT, { recursive: true });
const mix = A.stereo(60 * SR);
function add(buf, at, from, dur, g, fin, fout) {
  const a = Math.round(at * SR), o = Math.round(from * SR), n = Math.min(Math.round(dur * SR), buf.n - o);
  for (let i = 0; i < n && a + i < mix.n; i++) { let e = g; const t = i / SR; if (t < fin) e *= Math.sin(t / fin * Math.PI / 2); const rest = (n - i) / SR; if (rest < fout) e *= Math.sin(rest / fout * Math.PI / 2); mix.L[a + i] += buf.L[o + i] * e; mix.R[a + i] += buf.R[o + i] * e; }
}
const mus = n => A.decode(path.join(OGG, 'mus_' + n + '.ogg'));
const fx = (n, at, g) => add(A.decode(path.join(OGG, 'sfx_' + n + '_0.ogg')), at, 0, 9, g == null ? 0.8 : g, 0, 0);
const calmBeat = 60 / meta.calm.bpm, tC = Math.ceil(18 / calmBeat) * calmBeat, tS = tC + Math.ceil(18 / (60 / meta.combat.bpm)) * (60 / meta.combat.bpm), tV = tS + 30 * (60 / meta.stakes.bpm);
add(mus('calm'), 0, meta.calm.pad, tC + 0.9, 1, 1.5, 0.9);
add(mus('combat'), tC, meta.combat.pad, tS - tC + 0.9, 1, 0.7, 0.9);
add(mus('stakes'), tS, meta.stakes.pad, tV - tS + 0.4, 1, 0.7, 0.5);
add(mus('victory'), tV, 0, 60 - tV, 1, 0.05, 1);
fx('turn', 2, 0.6); fx('draw', 5); fx('play', 8); fx('shim_calm', 8.16, 0.5); fx('showdown', tC - 0.66, 0.7); fx('hit_med', 24); fx('clash', 27); fx('spell_fury', 31); fx('score', tS - 0.2, 0.7); fx('hit_heavy', tS + 6);
A.limit(mix, A.db(-2.2));
A.encode(mix, path.join(OUT, 'r3-music-demo.ogg'), 128);
// every effect once, in the order of the list
const names = Object.keys(sfxMeta); let total = 0.3; const at = names.map(n => { const t = total; total += sfxMeta[n][0].len + 0.25; return t; });
const all = A.stereo(Math.ceil(total * SR));
names.forEach((n, k) => { const b = A.decode(path.join(OGG, 'sfx_' + n + '_0.ogg')), a = Math.round(at[k] * SR); for (let i = 0; i < b.n && a + i < all.n; i++) { all.L[a + i] += b.L[i]; all.R[a + i] += b.R[i]; } });
A.encode(all, path.join(OUT, 'r3-sfx-demo.ogg'), 128);
for (const f of ['r3-music-demo.ogg', 'r3-sfx-demo.ogg']) console.log(f, JSON.stringify(A.loudness(path.join(OUT, f), true)));
console.log('sfx order:', names.map((n, i) => n + '@' + at[i].toFixed(1)).join(' '));
