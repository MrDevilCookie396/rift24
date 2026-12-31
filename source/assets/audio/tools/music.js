// Original score for Riftbound Arena ("Rift theme", D minor) -> assets/audio/ogg/mus_*.ogg
// node music.js [name ...]
'use strict';
const path = require('path'), A = require('./lib');
const { note, Mix } = A;
const OUT = path.join(__dirname, '..', 'ogg');
const CH = { Dm: ['D', 'F', 'A'], Bb: ['Bb', 'D', 'F'], F: ['F', 'A', 'C'], C: ['C', 'E', 'G'], Gm: ['G', 'Bb', 'D'], A: ['A', 'C#', 'E'], Am: ['A', 'C', 'E'], D: ['D', 'F#', 'A'], G: ['G', 'B', 'D'], Bm: ['B', 'D', 'F#'], Em: ['E', 'G', 'B'], E: ['E', 'G#', 'B'], Cm: ['C', 'Eb', 'G'], Eb: ['Eb', 'G', 'Bb'], Fm: ['F', 'Ab', 'C'], Db: ['Db', 'F', 'Ab'], Ab: ['Ab', 'C', 'Eb'], Bbm: ['Bb', 'Db', 'F'], B: ['B', 'D#', 'F#'] };
// chord name transposed by n semitones (only names known to CH)
const PCS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const chordPc = c => note(CH[c][0] + '1') % 12;
function transpose(c, n) { const t = PCS[(chordPc(c) + n) % 12] + c.replace(/^[A-G](#|b)?/, ''); if (!CH[t]) throw new Error('chord ' + t); return t; }
// lowest midi >= lo with the pitch class
const up = (pc, lo) => { let m = note(pc + '1'); while (m < lo) m += 12; return m; };
const voice = (c, lo) => CH[c].map(p => up(p, lo)).sort((a, b) => a - b);
// The Rift theme: [note, beats] per bar (leap of a fifth, then a falling answer)
const THEME = [
  [['A3', .75], ['D4', .25], ['A4', 2], ['G4', .5], ['A4', .5]], [['Bb4', 1.5], ['A4', .5], ['F4', 2]],
  [['C5', 1.5], ['Bb4', .5], ['A4', 1], ['G4', .5], ['F4', .5]], [['G4', 3], ['E4', .5], ['G4', .5]],
  [['A4', .75], ['A4', .25], ['D5', 2], ['C5', .5], ['A4', .5]], [['Bb4', 1], ['C5', 1], ['D5', 1], ['F5', 1]],
  [['E5', 1.5], ['D5', .5], ['C#5', 2]], [['D5', 4]]
];
const HARM = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'A', 'Dm'];
const BRIDGE = [[['F4', 2], ['A4', 2]], [['G4', 3], ['E4', 1]], [['D4', 2], ['F4', 1], ['G4', 1]], [['A4', 4]], [['Bb4', 2], ['D5', 2]], [['C5', 3], ['A4', 1]], [['G4', 2], ['Bb4', 2]], [['A4', 2], ['C#5', 2]]];
const BHARM = ['F', 'C', 'Gm', 'Dm', 'Bb', 'F', 'Gm', 'A'];

function score(bpm, bars, seed) {
  const b = 60 / bpm, m = new Mix(bars * 4 * b, 5), r = A.rng(seed);
  const S = { m, b, bars, r,
    t: (bar, beat) => (bar * 4 + beat) * b,
    // humanised note: beat position/length in beats
    n(inst, p, bar, beat, len, vel, o) { m.note(inst, p, this.t(bar, beat) + (r() - 0.5) * 0.014, len * b, Math.min(1, vel * (0.92 + r() * 0.16)), o); },
    mel(inst, bar, line, vel, tr, o) { let at = 0; line.forEach(x => { this.n(inst, note(x[0]) + (tr || 0), bar, at, x[1] * 0.97, vel * (at === 0 ? 1.06 : 1), o); at += x[1]; }); },
    pad(inst, bar, chord, len, vel, lo, o) { voice(chord, lo).forEach((p, i) => this.n(inst, p, bar, 0.01 * i, len, vel, o)); },
    harp(bar, chord, vel, pat, lo) { const v = voice(chord, lo || 50), all = [v[0], v[1], v[2], v[0] + 12, v[1] + 12, v[2] + 12, v[0] + 24];
      pat.forEach((k, i) => { if (k >= 0) this.n('harp', all[k], bar, i * 4 / pat.length, 2, vel * (i % 4 ? 0.82 : 1)); }); }
  };
  return S;
}
const root = (c, lo) => up(CH[c][0], lo);
const fifth = (c, lo) => up(CH[c][2], lo);
const bassline = (S, bar, c, len, vel) => { S.n('basses', root(c, 28), bar, 0, len, vel); S.n('celli', root(c, 38), bar, 0, len, vel * 0.8); };

const PIECES = {
  // Menu: harp and low strings, then the theme on horn, answered by violins; 16 bars
  menu: { prog: [0, 1, 2, 3].map(i => ['Dm', 'Bb', 'Gm', 'A'][i]).concat(HARM, ['Dm', 'Bb', 'Gm', 'A']), bpm: 72, bars: 16, lufs: -19.5, kbps: 56, fn(S) {
    for (let bar = 0; bar < 16; bar++) {
      const sec = bar < 4 ? 0 : bar < 12 ? 1 : 2, c = sec === 1 ? HARM[bar - 4] : ['Dm', 'Bb', 'Gm', 'A'][bar % 4];
      bassline(S, bar, c, 4, sec === 0 ? 0.55 : 0.68);
      S.pad('violas', bar, c, 4.05, sec === 1 ? 0.55 : 0.45, 53);
      S.harp(bar, c, sec === 1 ? 0.42 : 0.6, sec === 1 ? [0, 2, 3, 4, 5, 4, 3, 2] : [0, 1, 2, 3, 4, 5, 6, 4]);
      if (sec === 0) S.pad('choir', bar, c, 4.1, 0.4, 57);
      if (sec === 1) { S.mel('horn', bar, THEME[bar - 4], bar < 8 ? 0.72 : 0.88, -12); S.pad('violins', bar, c, 4.05, bar < 8 ? 0.38 : 0.45, 64, { gain: 0.6 });
        if (bar >= 8) { S.mel('violins', bar, THEME[bar - 4], 0.7); S.pad('choir', bar, c, 4.1, 0.5, 55); S.n('timp', 'D3', bar, 0, 1, bar === 8 ? 0.8 : 0.35, { rate: A.mf(up(CH[c][0], 41)) / A.mf(note('D3')) }); } }
      if (sec === 2) { const line = [[['F5', 2], ['E5', 1], ['D5', 1]], [['D5', 3], ['F5', 1]], [['Bb4', 2], ['D5', 2]], [['C#5', 2], ['E5', 2]]][bar - 12]; S.mel(bar < 14 ? 'flute' : 'oboe', bar, line, 0.68); }
    }
    S.n('cymbal', 'swell1', 7, 0, 4, 0.4); S.n('glock', 'D6', 8, 0, 2, 0.5); S.n('glock', 'A6', 12, 0, 2, 0.4);
  } },
  // Calm exploration: soft strings, harp, woodwind fragments of the theme; 16 bars
  calm: { prog: ['Dm', 'F', 'Bb', 'C', 'Dm', 'Gm', 'Bb', 'A', 'F', 'C', 'Gm', 'Dm', 'Bb', 'F', 'Gm', 'A'], bpm: 76, bars: 16, lufs: -20.5, kbps: 52, fn(S) {
    const prog = ['Dm', 'F', 'Bb', 'C', 'Dm', 'Gm', 'Bb', 'A', 'F', 'C', 'Gm', 'Dm', 'Bb', 'F', 'Gm', 'A'];
    prog.forEach((c, bar) => {
      bassline(S, bar, c, 4, 0.45); S.pad('violas', bar, c, 4.1, 0.38, 53, { att: 0.5 }); if (bar >= 8) S.pad('violins', bar, c, 4.1, 0.28, 65, { att: 0.8, gain: 0.55 });
      S.harp(bar, c, 0.45, bar % 2 ? [0, -1, 2, 3, -1, 4, 2, -1] : [0, 2, 3, -1, 4, 3, -1, 1]);
      if (bar % 4 === 2) S.n('cpizz', root(c, 40), bar, 2, 1, 0.5);
    });
    S.mel('flute', 1, [['A4', 2], ['C5', 1], ['A4', 1]], 0.55); S.mel('flute', 2, [['F4', 4]], 0.5);
    S.mel('clarinet', 4, THEME[0], 0.55); S.mel('clarinet', 5, [['Bb4', 3], ['A4', 1]], 0.5);
    S.mel('oboe', 6, [['F4', 1], ['G4', 1], ['A4', 1], ['D5', 1]], 0.45); S.mel('oboe', 7, [['C#5', 4]], 0.45);
    [8, 9, 10, 11].forEach(i => S.mel('flute', i, BRIDGE[i - 8], 0.55));
    S.mel('horn', 12, [['F4', 2], ['D4', 2]], 0.45, -12); S.mel('horn', 13, [['C4', 4]], 0.45, -12); S.mel('clarinet', 14, [['Bb4', 2], ['G4', 2]], 0.5); S.mel('clarinet', 15, [['A4', 3], ['E4', 1]], 0.45);
    [[3, 'G6'], [7, 'E6'], [11, 'D6'], [15, 'A6']].forEach(x => S.n('glock', x[1], x[0], 3, 1, 0.35));
  } },
  // Rising tension: spiccato ostinato, pizzicato, horn swells; 16 bars
  tension: { prog: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A'], bpm: 96, bars: 16, lufs: -19.5, kbps: 52, fn(S) {
    const prog = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A'];
    for (let bar = 0; bar < 16; bar++) {
      const c = prog[bar % 8], lo = root(c, 38), f = fifth(c, 38);
      [lo, lo, f, lo, lo + 12, lo, f, lo].forEach((p, i) => S.n('spic', p, bar, i / 2, 0.4, i % 4 === 0 ? 0.75 : 0.5));
      S.n('basses', root(c, 28), bar, 0, 3.8, 0.55);
      S.pad('violas', bar, c, 4, 0.42, 52, { swell: [0.6, 1.1] });
      if (bar >= 4) [0, 1.5, 3].forEach(x => S.n('cpizz', f + 12, bar, x, 0.5, 0.55));
      if (bar % 2 === 0) S.n('horn', root(c, 50), bar, 0, 7.5, 0.55, { swell: [0.25, 1], att: 0.8 });
      S.n('timp', 'D3', bar, 0, 0.5, 0.4); S.n('timp', 'D3', bar, 2.5, 0.5, 0.25);
      if (bar >= 8) { S.n('violins', fifth(c, 69), bar, 0, 4, 0.45, { swell: [0.5, 1.1], att: 0.6, gain: 0.7 }); [0.5, 1.5, 2.5, 3.5].forEach(x => S.n('wood', x % 2 > 1 ? 'hit2' : 'hit1', bar, x, 0.2, 0.3)); }
      if (bar === 7 || bar === 15) S.n('timproll', 'D3', bar, 2, 2, 0.6, { swell: [0.2, 1] });
    }
    S.mel('oboe', 4, [['D5', 2], ['F5', 2]], 0.55); S.mel('oboe', 5, [['E5', 1], ['D5', 3]], 0.5); S.mel('oboe', 6, [['Bb4', 2], ['D5', 2]], 0.55); S.mel('oboe', 7, [['C#5', 4]], 0.55);
    S.mel('celli', 12, THEME[0], 0.7, -12); S.mel('celli', 13, THEME[1], 0.7, -12); S.mel('celli', 14, [['G4', 2], ['Bb4', 2]], 0.75, -12); S.mel('celli', 15, [['A4', 4]], 0.8, -12);
    S.n('cymbal', 'swell2', 15, 0, 4, 0.5);
  } },
  // Combat: taiko, timpani, 16th ostinato, the theme in horns and trombones; 16 bars
  combat: { prog: HARM, bpm: 128, bars: 16, lufs: -18.5, kbps: 60, fn(S) {
    for (let bar = 0; bar < 16; bar++) {
      const th = bar % 8, c = HARM[th], lo = root(c, 38), f = fifth(c, 38), hi = bar >= 8;
      for (let i = 0; i < 16; i++) S.n('spic', [lo, lo, lo + 12, lo, f, lo, lo + 12, lo][i % 8], bar, i / 4, 0.22, i % 4 === 0 ? 0.8 : 0.45);
      [0, 1.5, 2, 3].forEach((x, i) => S.n('taiko', i % 2 ? 'C3' : 'A2', bar, x, 0.5, x === 0 ? 0.95 : 0.6));
      if (hi) [0.75, 2.75, 3.5, 3.75].forEach(x => S.n('taiko', 'F3', bar, x, 0.3, 0.4, { pan: 0.35 }));
      S.n('snare', 'hit1', bar, 1, 0.2, 0.55); S.n('snare', 'hit2', bar, 3, 0.2, 0.65);
      S.n('basses', root(c, 28), bar, 0, 3.8, 0.75); S.n('tuba', root(c, 29), bar, 0, 1.5, 0.6);
      [0, 2.5].forEach(x => voice(c, 45).forEach(p => S.n('trombone', p, bar, x, 0.45, hi ? 0.8 : 0.65)));
      S.mel('horn', bar, THEME[th], 0.95, -12, { att: 0.04 });
      if (hi) { S.mel('violins', bar, THEME[th], 0.85); S.mel('trumpet', bar, THEME[th], 0.65, -0, { att: 0.02 }); }
      else voice(c, 62).forEach((p, i) => { [0.5, 1.5, 3.5].forEach(x => S.n('violins', p, bar, x, 0.3, 0.55, { att: 0.02, rel: 0.15, gain: 0.7 })); });
      if (th === 0) { S.n('cymbal', 'crash1', bar, 0, 2, 0.6); S.n('bassdrum', 'hit1', bar, 0, 1, 0.8); }
      if (th === 7) { S.n('timproll', 'D3', bar, 2, 2, 0.8, { swell: [0.3, 1] }); S.n('cymbal', 'swell1', bar, 1, 3, 0.45); }
      else { S.n('timp', 'D3', bar, 0, 0.5, 0.7); if (th % 2) S.n('timp', 'E3', bar, 3.5, 0.5, 0.45); }
    }
  } },
  // High stakes (two points from winning): choir, full brass, driving drums; 16 bars
  stakes: { prog: ['Dm', 'Bb', 'Gm', 'A', 'Dm', 'F', 'Gm', 'A'].concat(HARM), bpm: 140, bars: 16, lufs: -18.5, kbps: 60, fn(S) {
    const prog = ['Dm', 'Bb', 'Gm', 'A', 'Dm', 'F', 'Gm', 'A'];
    for (let bar = 0; bar < 16; bar++) {
      const k = bar % 8, th = bar >= 8, c = th ? HARM[k] : prog[k], v = voice(c, 62);
      for (let i = 0; i < 8; i++) S.n('spic', i % 2 ? root(c, 50) : root(c, 38), bar, i / 2, 0.4, i % 2 ? 0.55 : 0.85);
      for (let i = 0; i < 16; i++) S.n('vpizz', [v[0], v[1], v[2], v[1]][i % 4] + 12, bar, i / 4, 0.2, i % 4 === 0 ? 0.55 : 0.33);
      for (let i = 0; i < 8; i++) S.n('taiko', i % 2 ? 'C3' : 'A2', bar, i / 2, 0.3, [0.95, 0.35, 0.45, 0.6, 0.8, 0.35, 0.6, 0.5][i]);
      S.pad('choir', bar, c, 4, 0.75, 55, { att: 0.2 });
      S.n('basses', root(c, 28), bar, 0, 3.9, 0.8); S.n('tuba', root(c, 29), bar, 0, 3, 0.55);
      if (th) { S.mel('trumpet', bar, THEME[k], 0.85, 0, { att: 0.02 }); S.mel('horn', bar, THEME[k], 0.95, -12, { att: 0.04 }); S.mel('violins', bar, THEME[k], 0.9, 12, { gain: 0.6 }); S.pad('trombone', bar, c, 3.8, 0.6, 45); }
      else { S.pad('horn', bar, c, 3.9, 0.7, 50, { swell: [0.6, 1.1] }); S.n('violins', v[2] + 12, bar, 0, 4, 0.7, { swell: [0.6, 1.1] }); [0, 1.5, 3].forEach(x => S.n('trombone', root(c, 45), bar, x, 0.4, 0.8)); }
      if (k === 0) { S.n('cymbal', 'crash2', bar, 0, 2, 0.6); S.n('bassdrum', 'hit2', bar, 0, 1, 0.85); }
      if (k === 3 || k === 7) S.n('timproll', 'D3', bar, 2, 2, 0.75, { swell: [0.3, 1] }); else S.n('timp', 'D3', bar, 0, 0.5, 0.75);
    }
  } },
  // Victory fanfare in D major (theme head turned to major), one-shot
  victory: { bpm: 100, bars: 4, lufs: -17, kbps: 64, once: 1, fn(S) {
    const line = [['A3', .33], ['D4', .33], ['F#4', .34], ['A4', 2], ['G4', .5], ['A4', .5]];
    S.n('timproll', 'D3', 0, 0, 1, 0.8, { swell: [0.3, 1] });
    S.mel('trumpet', 0, line, 0.95); S.mel('horn', 0, line, 0.9, -12);
    S.mel('trumpet', 1, [['B4', 1], ['C#5', 1], ['D5', 2]], 0.95); S.mel('horn', 1, [['G4', 2], ['A4', 2]], 0.85, -12);
    [['D', 0], ['G', 1], ['D', 2]].forEach(x => { const c = x[0], bar = x[1], len = bar === 2 ? 7 : 4;
      S.pad('violins', bar, c, len, 0.85, 62); S.pad('violas', bar, c, len, 0.7, 54); S.pad('choir', bar, c, len, 0.85, 57); S.pad('trombone', bar, c, len, 0.6, 45); S.n('basses', root(c, 28), bar, 0, len, 0.85); S.n('tuba', root(c, 29), bar, 0, len, 0.6);
      S.n('timp', 'D3', bar, 0, 1, 0.9); S.n('bassdrum', 'hit1', bar, 0, 1, 0.6); });
    S.mel('trumpet', 2, [['F#5', 7]], 0.9); S.mel('violins', 2, [['D6', 7]], 0.7); S.n('cymbal', 'crash1', 2, 0, 4, 0.8); S.n('cymbal', 'crash2', 0, 1, 3, 0.5);
    ['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6'].forEach((p, i) => S.n('harp', p, 2, i * 0.12, 3, 0.75));
    ['D6', 'F#6', 'A6'].forEach((p, i) => S.n('glock', p, 2, 1 + i * 0.25, 2, 0.6));
  } },
  // Defeat: the theme falling, horn then solo oboe, one-shot
  defeat: { bpm: 66, bars: 3, lufs: -20, kbps: 56, once: 1, fn(S) {
    S.mel('horn', 0, [['A4', 1.5], ['F4', .5], ['E4', 2]], 0.7, -12); S.mel('oboe', 1, [['D4', 1], ['F4', 1], ['E4', 2]], 0.6); S.mel('celli', 2, [['D3', 5]], 0.7);
    [['Dm', 0], ['Gm', 1], ['Dm', 2]].forEach(x => { S.pad('violas', x[1], x[0], x[1] === 2 ? 5 : 4, 0.55, 50, { swell: [1, 0.7] }); S.n('basses', root(x[0], 28), x[1], 0, x[1] === 2 ? 5 : 4, 0.65); });
    S.pad('choir', 2, 'Dm', 5, 0.45, 50); S.n('timp', 'D3', 0, 0, 1, 0.55); S.n('timp', 'D3', 2, 0, 1, 0.45); S.n('harp', 'D2', 2, 0, 4, 0.7);
  } }
};

require('./variants')(PIECES, { THEME, HARM, BRIDGE, root, fifth, bassline, voice, note, transpose });

function renderPiece(name) {
  const P = PIECES[name], S = score(P.bpm, P.bars, 1000 + name.length * 31 + P.bpm); P.fn(S);
  const out = S.m.render({ loop: !P.once, rt: 2.4, wet: 0.5 });
  if (P.once) { // fade the end and drop trailing silence
    let e = out.n - 1; while (e > 0 && Math.abs(out.L[e]) + Math.abs(out.R[e]) < 0.004) e--; const n = Math.min(out.n, e + A.SR / 2 | 0);
    out.L = out.L.slice(0, n); out.R = out.R.slice(0, n); out.n = n; const f = A.SR * 1.2 | 0; for (let i = 0; i < f; i++) { const g = i / f; out.L[n - 1 - i] *= g; out.R[n - 1 - i] *= g; }
  }
  A.normalise(out, P.lufs, !P.once);
  return { out, P, secs: out.n / A.SR };
}
// loop files carry PAD seconds of the loop on both sides so codec delay cannot open a seam
const PAD = 0.5;
function padded(s) { const p = PAD * A.SR | 0, o = A.stereo(s.n + 2 * p); for (let i = 0; i < o.n; i++) { const j = ((i - p) % s.n + s.n) % s.n; o.L[i] = s.L[j]; o.R[i] = s.R[j]; } return o; }
module.exports = { PIECES, renderPiece, padded, PAD };
if (require.main === module) {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PIECES), fs = require('fs');
  const metaFile = path.join(OUT, 'music.json'), meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile)) : {};
  for (const name of names) {
    const t0 = Date.now(), r = renderPiece(name), f = path.join(OUT, 'mus_' + name + '.ogg');
    A.encode(r.P.once ? r.out : padded(r.out), f, r.P.kbps);
    const l = A.loudness(r.out);
    meta[name] = { loop: !r.P.once, len: +(r.out.n / A.SR).toFixed(5), pad: r.P.once ? 0 : PAD, bpm: r.P.bpm, roots: r.P.prog && r.P.prog.map(chordPc), lufs: l.I, peak: l.peak, render: (Date.now() - t0) / 1000 };
    console.log(name, meta[name], (fs.statSync(f).size / 1024).toFixed(0) + ' KB');
  }
  fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
}
