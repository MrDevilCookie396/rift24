// Short musical cues for game moments -> assets/audio/ogg/sting_*.ogg + sting.json (mono).
// Written on D with open fifths / octaves only, so the runtime can transpose them to the chord root of the running loop.
'use strict';
const path = require('path'), fs = require('fs'), A = require('./lib');
const OUT = path.join(__dirname, '..', 'ogg');
const chord = (m, inst, notes, t, dur, vel, o) => notes.forEach((p, i) => m.note(inst, p, t + i * 0.008, dur, vel, o));
const run = (m, inst, notes, t, step, dur, vel, o) => notes.forEach((p, i) => m.note(inst, p, t + i * step, dur, vel, o));
// name: [seconds, peak dBFS, builder]
const S = {
  turn: [1.8, -7, m => { run(m, 'horn', ['D4', 'A4'], 0, 0.14, 0.12, 0.7, { att: 0.03 }); chord(m, 'horn', ['D4', 'D5'], 0.3, 0.7, 0.75, { att: 0.04 }); run(m, 'harp', ['D4', 'A4', 'D5', 'A5'], 0, 0.07, 0.9, 0.6); m.note('timp', 'D3', 0.3, 0.3, 0.45); }],
  turnopp: [1.8, -10, m => { run(m, 'celli', ['A3', 'D3'], 0, 0.28, 0.4, 0.65, { att: 0.04 }); chord(m, 'trombone', ['D3', 'A3'], 0.28, 0.6, 0.5, { att: 0.12 }); m.note('timp', 'D3', 0.28, 0.4, 0.3, { rate: 0.75 }); }],
  showdown: [2.4, -4, m => { m.note('timproll', 'D3', 0, 0.35, 0.8, { att: 0.02, swell: [0.3, 1] }); chord(m, 'trombone', ['D3', 'A3', 'D4'], 0.36, 0.8, 0.85, { att: 0.02 }); chord(m, 'horn', ['A3', 'D4'], 0.36, 0.9, 0.85, { att: 0.02 }); m.note('taiko', 'A2', 0.36, 0.6, 0.95); m.note('cymbal', 'crash2', 0.36, 1, 0.4); }],
  conquer: [2.4, -5, m => { run(m, 'trumpet', ['D4', 'A4', 'D5'], 0, 0.13, 0.11, 0.75, { att: 0.015 }); chord(m, 'trumpet', ['A4', 'D5'], 0.42, 0.8, 0.8, { att: 0.02 }); chord(m, 'horn', ['D4', 'A4'], 0.42, 0.9, 0.75); m.note('timp', 'D3', 0.42, 0.4, 0.7); run(m, 'glock', ['D6', 'A6'], 0.45, 0.1, 0.8, 0.4); }],
  hold: [2.6, -8, m => { chord(m, 'choir', ['D4', 'A4', 'D5'], 0, 1.2, 0.65, { att: 0.2 }); chord(m, 'horn', ['D4', 'A4'], 0.05, 1.0, 0.55, { att: 0.15 }); run(m, 'harp', ['D4', 'A4', 'D5', 'A5', 'D6'], 0.1, 0.11, 1.2, 0.55); m.note('glock', 'D6', 0.65, 0.8, 0.35); }],
  bighit: [1.6, -6, m => { chord(m, 'trombone', ['D2', 'A2'], 0, 0.22, 0.9, { att: 0.01 }); m.note('tuba', 'D2', 0, 0.3, 0.8); chord(m, 'spic', ['D2', 'D3'], 0, 0.2, 0.9); m.note('taiko', 'A2', 0, 0.7, 0.95); m.note('bassdrum', 'hit1', 0, 0.6, 0.6); }],
  draw: [1.1, -14, m => { run(m, 'harp', ['A4', 'D5', 'A5'], 0, 0.055, 0.6, 0.5); m.note('glock', 'D6', 0.16, 0.5, 0.25, { lp: 6000 }); }],
  breath: [5.2, -12, m => { chord(m, 'choir', ['D4', 'A4'], 0, 2.4, 0.42, { att: 1.1, rel: 1.6 }); chord(m, 'violas', ['D3', 'A3'], 0, 2.4, 0.4, { att: 1.0, rel: 1.4 }); run(m, 'harp', ['D4', 'A4', 'D5', 'E5', 'A5'], 0.5, 0.34, 1.6, 0.4); }]
};
const meta = {};
for (const [name, [secs, peak, fn]] of Object.entries(S)) {
  const m = new A.Mix(secs, 1.2); fn(m); const s = m.render({ rt: 1.8, wet: 0.42 });
  for (let i = 0; i < s.n; i++) s.L[i] = s.R[i] = (s.L[i] + s.R[i]) * 0.5;
  let n = s.n - 1; while (n > 0 && Math.abs(s.L[n]) < 0.002) n--;
  n = Math.min(n + 2400, Math.round((secs + 0.6) * A.SR), s.n); const out = { L: s.L.slice(0, n), R: s.R.slice(0, n), n };
  const f = Math.min(n, A.SR * 0.35 | 0); for (let i = 0; i < f; i++) { out.L[n - 1 - i] *= i / f; out.R[n - 1 - i] *= i / f; }
  A.gain(out, A.db(peak) / A.peakOf(out));
  A.encode(out, path.join(OUT, 'sting_' + name + '.ogg'), 40, true);
  meta[name] = { len: +(n / A.SR).toFixed(3), peak };
  console.log(name, meta[name], (fs.statSync(path.join(OUT, 'sting_' + name + '.ogg')).size / 1024).toFixed(0) + ' KB');
}
fs.writeFileSync(path.join(OUT, 'sting.json'), JSON.stringify(meta, null, 1));
