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

/* demo 2 (90 s): biome flavours -> breath -> calm variant -> tension -> combat -> high stakes -> victory, with stingers in key as at runtime */
{
  const m2 = A.stereo(90 * SR), put = (buf, at, from, dur, g, fin, fout, rate) => {
    const a = Math.round(at * SR), o = from * SR, r = rate || 1, n = Math.min(Math.round(dur * SR), Math.floor((buf.n - o - 2) / r));
    for (let i = 0; i < n && a + i < m2.n; i++) { let e = g; const t = i / SR, rest = (n - i) / SR; if (t < fin) e *= Math.sin(t / fin * Math.PI / 2); if (rest < fout) e *= Math.sin(rest / fout * Math.PI / 2);
      const p = o + i * r, k = p | 0, f = p - k; m2.L[a + i] += (buf.L[k] + (buf.L[k + 1] - buf.L[k]) * f) * e; m2.R[a + i] += (buf.R[k] + (buf.R[k + 1] - buf.R[k]) * f) * e; }
  };
  // [track, start, end, fade-in, fade-out]
  const plan = [['calm_highland', 0, 16, 1.5, 2.4], ['calm_cliffs', 13.6, 30, 2.4, 2.4], ['calm_valley', 27.6, 42, 2.4, 2], ['calm3', 46, 55, 1.8, 1.8],
    ['tension2', 53.6, 63, 1.8, 0.9], ['combat2', 62.2, 72, 0.7, 0.9], ['stakes3', 71.2, 83, 0.7, 0.6]];
  for (const [n, a, b, fin, fout] of plan) put(mus(n), a, meta[n].pad, b - a, 1, fin, fout);
  put(mus('victory'), 82.5, 0, 7.5, 1, 0.05, 1.2);
  const sting = (name, at, g) => { // transpose to the chord root of the loop that is in front at that moment
    const cur = plan.filter(p => at >= p[1] && at < p[2]).pop(); let shift = 0;
    if (cur) { const M = meta[cur[0]], bar = Math.floor(((at - cur[1]) % M.len) / (240 / M.bpm)); shift = ((M.roots[bar % M.roots.length] - 2 + 18) % 12) - 6; }
    put(A.decode(path.join(OGG, 'sting_' + name + '.ogg')), at, 0, 9, g || 1, 0, 0, Math.pow(2, shift / 12));
  };
  sting('turn', 6); sting('draw', 9); sting('turnopp', 21); sting('draw', 34); sting('hold', 37); sting('breath', 41.6); sting('turn', 50); sting('showdown', 62); sting('bighit', 67.5); sting('conquer', 76);
  A.limit(m2, A.db(-2.2)); A.encode(m2, path.join(OUT, 'r3-music-demo2.ogg'), 112);
  console.log('r3-music-demo2.ogg', JSON.stringify(A.loudness(path.join(OUT, 'r3-music-demo2.ogg'), true)));
}
