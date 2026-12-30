// Sound design: layered samples + synthesis -> assets/audio/ogg/sfx_<name>_<variant>.ogg
// node sfx.js [name ...]
'use strict';
const path = require('path'), fs = require('fs'), A = require('./lib');
const { SR, Mix, stereo, note, mf } = A;
const OUT = path.join(__dirname, '..', 'ogg');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// RBJ biquad with exponential frequency sweep
function filt(x, type, f0, f1, q) {
  const n = x.length; let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2; const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) { const f = clamp(f0 * Math.pow((f1 || f0) / f0, i / n), 20, SR * 0.45), w = 2 * Math.PI * f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * (q || 0.8)), a0 = 1 + al;
      if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 = -2 * c / a0; a2 = (1 - al) / a0; }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; out[i] = y;
  }
  return out;
}
const env = (i, n, a, curve) => { const t = i / SR, an = a || 0.003; return t < an ? t / an : Math.pow(Math.max(0, 1 - (i - an * SR) / (n - an * SR)), curve || 2.5); };

function Fx(secs, seed) {
  const m = new Mix(secs, 1.6), R = A.rng(seed), F = { m, R };
  const put = (d, t, g, pan, send, width) => { const s = stereo(d.length); s.L.set(d); s.R.set(d); if (width) { const k = Math.round(width * SR); s.R.fill(0); for (let i = k; i < d.length; i++) s.R[i] = d[i - k]; } m.put(s, t, g, pan || 0, send == null ? 0.15 : send); };
  // filtered noise: {type,f,f1,q,a,curve,pan,send,am:[rate,depth],grain}
  F.noise = (t, dur, g, o) => { o = o || {}; const n = Math.round(dur * SR), x = new Float32Array(n); let held = 0;
    for (let i = 0; i < n; i++) { let v = R() * 2 - 1; if (o.brown) { held = (held + v * 0.06) / 1.02; v = held * 3.5; } x[i] = v; }
    const y = filt(filt(x, o.type || 'bp', o.f || 1000, o.f1, o.q), o.type === 'lp' ? 'lp' : o.type || 'bp', o.f || 1000, o.f1, o.q);
    let am = 1, target = 1; for (let i = 0; i < n; i++) { if (o.am) { if (R() < o.am[0] / SR) target = 1 - R() * o.am[1]; am += (target - am) * 0.02; } y[i] *= env(i, n, o.a, o.curve) * am * (o.type === 'bp' || !o.type ? 2.6 : 1.4); }
    put(y, t, g, o.pan, o.send, o.width == null ? 0.0007 : o.width); };
  // sine / fm sweep: {f1,a,curve,fm:[ratio,index],pan,send,sweep}
  F.tone = (t, dur, f, g, o) => { o = o || {}; const n = Math.round(dur * SR), y = new Float32Array(n); let p = 0, pm = 0;
    for (let i = 0; i < n; i++) { const fr = o.f1 ? f * Math.pow(o.f1 / f, Math.min(1, i / (n * (o.sweep || 1)))) : f, e = env(i, n, o.a, o.curve);
      p += 2 * Math.PI * fr / SR; let ph = p; if (o.fm) { pm += 2 * Math.PI * fr * o.fm[0] / SR; ph += Math.sin(pm) * o.fm[1] * e; } y[i] = Math.sin(ph) * e; }
    put(y, t, g, o.pan, o.send); };
  F.s = (inst, p, t, dur, vel, o) => m.note(inst, p, t, dur, vel, o);
  // building blocks
  F.paper = (t, g, f) => { F.noise(t, 0.035, g, { f: f || 3400, q: 1.2, curve: 2 }); F.noise(t + 0.004, 0.07, g * 0.4, { type: 'hp', f: 1800, am: [220, 0.9] }); };
  F.slide = (t, dur, g, f0, f1) => { F.noise(t, dur, g, { f: f0, f1, q: 0.7, a: dur * 0.45, curve: 1.3, am: [160, 0.7] }); F.noise(t, dur, g * 0.5, { type: 'lp', f: 700, brown: true, a: dur * 0.3 }); };
  F.felt = (t, g, f) => { F.tone(t, 0.13, (f || 150) * 1.6, g, { f1: f || 150, sweep: 0.4, curve: 3 }); F.noise(t, 0.05, g * 0.8, { type: 'lp', f: 1000, brown: true, curve: 3 }); };
  F.thud = (t, g, f, dur) => { dur = dur || 0.5; F.tone(t, dur, (f || 100) * 2, g, { f1: (f || 100) * 0.42, sweep: 0.5, curve: 3, send: 0.2 }); F.noise(t, dur * 0.7, g * 0.9, { type: 'lp', f: 600, f1: 90, brown: true, curve: 2.5 }); F.noise(t, 0.03, g * 0.35, { f: 1900, q: 0.8 }); };
  F.shimmer = (t, notes, g, step, inst) => notes.forEach((p, i) => F.s(inst || 'glock', p, t + i * (step == null ? 0.05 : step), 0.8, 0.7, { gain: g, pan: (i % 2 ? 1 : -1) * 0.4 }));
  F.whoosh = (t, dur, g, f0, f1) => F.noise(t, dur, g, { f: f0 || 350, f1: f1 || 3200, q: 1.1, a: dur * 0.65, curve: 1.6, send: 0.25, width: 0.004 });
  return F;
}

// domain colours
const DOMS = ['fury', 'calm', 'mind', 'body', 'chaos', 'order'];
const SHIM = {
  fury(F) { F.whoosh(0, 0.45, 0.3, 500, 3000); for (let i = 0; i < 14; i++) F.noise(0.08 + F.R() * 0.6, 0.012, 0.25 * F.R(), { type: 'hp', f: 2500, pan: F.R() - 0.5 }); F.shimmer(0.05, ['D6', 'A6'], 0.35); },
  calm(F) { F.shimmer(0, ['F#6', 'A6', 'D7', 'F#7'], 0.55, 0.07); F.noise(0.02, 0.7, 0.05, { type: 'hp', f: 6500, a: 0.15 }); F.s('harp', 'D5', 0, 1, 0.6); F.s('harp', 'A5', 0.09, 1, 0.55); },
  mind(F) { ['D5', 'E5', 'A5', 'B5', 'E6'].forEach((p, i) => F.tone(i * 0.06, 0.7, mf(note(p)), 0.11, { fm: [2.01, 1.4], pan: (i % 2 ? 0.5 : -0.5), send: 0.5 })); F.whoosh(0, 0.6, 0.07, 1500, 7000); },
  body(F) { F.thud(0, 0.45, 75, 0.45); F.s('taiko', 'A2', 0, 0.3, 0.55); F.noise(0.03, 0.4, 0.2, { type: 'lp', f: 2500, f1: 300, am: [60, 0.9] }); },
  chaos(F) { F.tone(0, 0.45, 900, 0.16, { f1: 90, fm: [1.41, 5], send: 0.3 }); F.noise(0, 0.5, 0.2, { f: 3000, f1: 400, q: 2.5, am: [45, 1] }); F.s('tri', 'muted1', 0.1, 0.2, 0.6, { rate: 1.3 }); },
  order(F) { [587, 880, 1175].forEach((f, i) => F.tone(i * 0.015, 1.4 - i * 0.3, f, 0.1 - i * 0.02, { fm: [2.76, 0.5], send: 0.5 })); F.s('tri', 'hit1', 0, 1, 0.7); F.s('choir', 'D5', 0, 0.35, 0.45, { att: 0.08, rel: 0.6 }); }
};
const SPELL = {
  fury(F) { F.whoosh(0, 0.55, 0.45, 250, 4000); F.noise(0.45, 0.8, 0.55, { type: 'lp', f: 1800, f1: 120, brown: true, curve: 2 }); F.s('taiko', 'A2', 0.48, 0.5, 0.9); F.s('cymbal', 'crash1', 0.48, 0.3, 0.5, { rel: 0.7 }); F.s('trombone', 'D3', 0.45, 0.5, 0.8); for (let i = 0; i < 20; i++) F.noise(0.5 + F.R() * 0.7, 0.012, 0.3 * F.R(), { type: 'hp', f: 2500, pan: F.R() * 1.4 - 0.7 }); },
  calm(F) { ['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6'].forEach((p, i) => F.s('harp', p, i * 0.055, 1.2, 0.75)); F.s('choir', 'A4', 0.15, 0.6, 0.55, { att: 0.3, rel: 0.7 }); F.s('flute', 'D6', 0.3, 0.5, 0.5, { att: 0.2 }); F.shimmer(0.35, ['F#6', 'A6', 'D7'], 0.45, 0.09); },
  mind(F) { for (let i = 0; i < 9; i++) F.tone(i * 0.055, 0.6, mf(74 + [0, 3, 5, 7, 10, 12, 15, 17, 19][i]), 0.1, { fm: [2.01, 1.6], pan: (i % 2 ? 0.6 : -0.6), send: 0.55 }); F.whoosh(0, 0.8, 0.12, 900, 8000); F.s('violins', 'E6', 0.1, 0.4, 0.5, { att: 0.35, rel: 0.5 }); F.s('glock', 'B6', 0.55, 0.6, 0.6); },
  body(F) { F.s('taiko', 'A2', 0, 0.6, 1); F.thud(0, 0.7, 65, 0.8); F.s('timp', 'D3', 0.02, 0.6, 0.8); F.s('horn', 'D3', 0.05, 0.45, 0.85, { att: 0.03 }); F.s('horn', 'A3', 0.05, 0.45, 0.8, { att: 0.03 }); F.noise(0.05, 0.7, 0.25, { type: 'lp', f: 2000, f1: 200, am: [50, 0.9] }); },
  chaos(F) { F.tone(0, 0.7, 1200, 0.2, { f1: 55, fm: [1.414, 6], send: 0.35 }); F.noise(0, 0.8, 0.28, { f: 300, f1: 3500, q: 3, a: 0.6, am: [30, 1] }); ['D3', 'G#3'].forEach(p => F.s('trombone', p, 0.1, 0.5, 0.75)); F.s('cymbal', 'swell2', 0, 0.55, 0.45, { rel: 0.35 }); F.thud(0.6, 0.5, 70); },
  order(F) { ['D4', 'A4', 'D5', 'F#5'].forEach(p => F.s('choir', p, 0, 0.7, 0.7, { att: 0.08, rel: 0.8 })); [294, 587, 880, 1175].forEach((f, i) => F.tone(0.02, 1.8 - i * 0.3, f, 0.09 - i * 0.015, { fm: [2.76, 0.45], send: 0.5 })); F.s('tri', 'hit2', 0, 1.2, 0.8); F.s('horn', 'D4', 0, 0.6, 0.6); }
};

const brassHit = (F, t, notes, vel, len) => notes.forEach((p, i) => F.s(note(p) >= 62 ? 'trumpet' : note(p) >= 50 ? 'horn' : 'trombone', p, t + i * 0.006, len || 0.4, vel, { att: 0.015 }));

// name -> [variants, seconds, level dBFS peak, fn(F, variant), {stereo, kbps}]
const S = {
  click: [2, 0.12, -9, (F, v) => { F.tone(0, 0.05, 340 + v * 40, 0.4, { f1: 170, curve: 3, send: 0 }); F.noise(0, 0.018, 0.35, { f: 2100 + v * 300, q: 1.6, send: 0.05 }); F.s('wood', 'hit1', 0, 0.05, 0.3, { rate: 1.6 + v * 0.1, send: 0.05, gain: 0.6 }); }],
  hover: [2, 0.09, -19, (F, v) => F.noise(0, 0.05, 0.3, { f: 4200 + v * 700, q: 0.9, a: 0.012, send: 0 })],
  error: [1, 0.45, -8, F => { F.felt(0, 0.5, 98); F.felt(0.09, 0.45, 82); F.s('cpizz', 'D2', 0, 0.2, 0.8); F.s('cpizz', 'C#2', 0.09, 0.2, 0.75); }],
  draw: [3, 0.4, -6, (F, v) => { F.slide(0, 0.2 + v * 0.015, 0.42, 1100 + v * 120, 3800 + v * 200); F.paper(0.17 + v * 0.012, 0.3, 2800 + v * 250); F.felt(0.19, 0.1, 190); }],
  hand: [2, 0.25, -9, (F, v) => { F.slide(0, 0.1, 0.35, 1500 + v * 200, 3300); F.paper(0.085, 0.3, 3300 + v * 300); }],
  place: [3, 0.45, -6, (F, v) => { F.paper(0, 0.4, 2500 + v * 200); F.felt(0.003, 0.55, 130 + v * 12); F.noise(0.01, 0.13, 0.12, { type: 'lp', f: 2200, f1: 400 }); }],
  flick: [2, 0.25, -6, (F, v) => { F.noise(0, 0.09, 0.5, { f: 1800, f1: 6500 + v * 500, q: 1.2, a: 0.02 }); F.paper(0.012, 0.35, 3900); }],
  slide: [2, 0.5, -8, (F, v) => { F.slide(0, 0.34, 0.45, 700 + v * 100, 2300); F.felt(0.33, 0.12, 170); }],
  shuffle: [2, 1.3, -7, (F, v) => { for (let i = 0; i < 24; i++) F.paper(i * (0.026 - i * 0.00035) + F.R() * 0.006, 0.16 + F.R() * 0.08, 2000 + F.R() * 2800); F.slide(0.62, 0.22, 0.3, 900, 2800); [0, 0.1, 0.2].forEach((d, i) => { F.paper(0.87 + d, 0.28 - i * 0.05, 2400 + i * 300 + v * 200); F.felt(0.87 + d, 0.15, 150); }); }],
  play: [3, 1.0, -5, (F, v) => { F.whoosh(0, 0.24, 0.22, 500 + v * 60, 2600); F.paper(0.19, 0.4); F.felt(0.195, 0.55, 120 + v * 8); F.thud(0.195, 0.35, 95, 0.35); F.shimmer(0.22, [['A6', 'D7'], ['F6', 'A6'], ['D6', 'A6']][v], 0.2, 0.06); }, { stereo: 1 }],
  unit: [3, 1.2, -3, (F, v) => { F.thud(0, 0.8, 90 + v * 7, 0.65); F.tone(0, 0.45, 55, 0.45, { f1: 30, curve: 2 }); F.s('bassdrum', 'hit1', 0, 0.3, 0.55, { rate: 1 + v * 0.07 }); F.noise(0.005, 0.05, 0.3, { f: 1600 + v * 200 }); [1900, 2850, 4200].forEach((f, i) => F.tone(0.012 + i * 0.012, 0.13, f + v * 90, 0.035, { fm: [1.41, 1], send: 0.3 })); F.noise(0.03, 0.55, 0.09, { type: 'hp', f: 2600, f1: 900, a: 0.03, am: [90, 0.8] }); }, { stereo: 1 }],
  projectile: [2, 0.7, -7, (F, v) => { F.whoosh(0, 0.45, 0.45, 450 + v * 100, 3200); F.tone(0, 0.42, 420, 0.07, { f1: 1100, a: 0.2, curve: 1, send: 0.2 }); }, { stereo: 1 }],
  impact: [2, 0.9, -4, (F, v) => { F.thud(0, 0.7, 130 + v * 20, 0.4); F.s('taiko', 'C3', 0, 0.2, 0.6, { rate: 1 + v * 0.1 }); F.noise(0, 0.14, 0.45, { f: 1700, f1: 500, q: 0.8 }); F.noise(0.02, 0.35, 0.08, { type: 'hp', f: 3000, am: [120, 0.9] }); }, { stereo: 1 }],
  clash: [3, 0.8, -5, (F, v) => { const b = 950 + v * 230; F.noise(0, 0.025, 0.6, { type: 'hp', f: 3500 }); [[1, 0.6], [1.51, 0.45], [2.07, 0.4], [2.98, 0.3], [4.12, 0.2], [5.3, 0.12]].forEach((p, i) => F.tone(0, p[1], b * p[0] * (1 + F.R() * 0.02), 0.11 - i * 0.012, { fm: [1.414, 0.6], send: 0.35 })); F.noise(0.004, 0.3, 0.12, { f: 3000, f1: 8000, q: 1.5 }); F.thud(0, 0.3, 190, 0.18); }, { stereo: 1 }],
  block: [2, 0.7, -5, (F, v) => { F.thud(0, 0.6, 180 + v * 25, 0.3); F.noise(0, 0.1, 0.45, { f: 900 + v * 150, q: 0.9 }); [[640, 0.4], [1536, 0.3], [2500, 0.2]].forEach((p, i) => F.tone(0, p[1], p[0] * (1 + v * 0.05), 0.09 - i * 0.02, { fm: [1.41, 0.5], send: 0.3 })); F.s('wood', 'hit2', 0, 0.1, 0.8, { rate: 0.6 }); }],
  hit_light: [2, 0.5, -7, (F, v) => { F.noise(0, 0.1, 0.5, { f: 2100 + v * 200, f1: 600, q: 0.7 }); F.thud(0, 0.45, 150 + v * 15, 0.22); }],
  hit_med: [2, 0.8, -4.5, (F, v) => { F.noise(0, 0.13, 0.55, { f: 1900, f1: 420, q: 0.6 }); F.thud(0, 0.75, 125 + v * 12, 0.4); F.noise(0.02, 0.24, 0.3, { type: 'lp', f: 900, brown: true }); F.s('taiko', 'F3', 0, 0.2, 0.55, { rate: 0.9 + v * 0.1 }); }],
  hit_heavy: [2, 1.5, -2.5, (F, v) => { F.noise(0, 0.16, 0.6, { f: 1700, f1: 350, q: 0.6 }); F.thud(0, 1, 100 + v * 8, 0.6); F.tone(0, 0.8, 62, 0.6, { f1: 28, curve: 1.8 }); F.s('taiko', 'A2', 0, 0.6, 1); F.s('bassdrum', 'hit2', 0, 0.5, 0.8); F.s('cymbal', 'crash2', 0, 0.15, 0.3, { rel: 0.7 }); }, { stereo: 1 }],
  death: [2, 1.6, -6, (F, v) => { F.thud(0, 0.45, 80, 0.4); F.noise(0, 1.1, 0.25, { f: 2600 - v * 300, f1: 250, q: 1.2, a: 0.03, am: [70, 0.9], send: 0.4 }); F.s('celli', 'D3', 0.02, 0.45, 0.65, { swell: [1, 0.4] }); F.s('celli', v ? 'G#2' : 'A2', 0.3, 0.5, 0.55); F.shimmer(0.12, ['A5', 'F5', 'D5'], 0.3, 0.11); }, { stereo: 1 }],
  heal: [2, 1.4, -8, (F, v) => { (v ? ['F4', 'A4', 'C5', 'F5'] : ['D4', 'F#4', 'A4', 'D5']).forEach((p, i) => F.s('harp', p, i * 0.07, 1, 0.7)); F.s('flute', v ? 'A5' : 'F#5', 0.15, 0.4, 0.45, { att: 0.2, rel: 0.5 }); F.shimmer(0.28, ['A6', 'D7'], 0.3, 0.08); }, { stereo: 1 }],
  buff: [2, 1.1, -8, (F, v) => { ['D5', 'E5', 'A5', 'D6'].forEach((p, i) => F.s('vpizz', note(p) + v * 2, i * 0.05, 0.3, 0.6 + i * 0.1)); F.s('horn', note('D4') + v * 2, 0.05, 0.3, 0.6, { swell: [0.4, 1], att: 0.1 }); F.shimmer(0.22, [note('A6') + v * 2, note('D7') + v * 2], 0.4, 0.06); F.whoosh(0, 0.35, 0.09, 900, 5000); }, { stereo: 1 }],
  trigger: [2, 0.9, -11, (F, v) => { F.shimmer(0, v ? ['E6', 'B6'] : ['D6', 'A6'], 0.6, 0.07); F.s('harp', v ? 'E5' : 'D5', 0, 0.6, 0.55); F.whoosh(0, 0.2, 0.05, 1500, 4500); }],
  chain_add: [2, 0.8, -8, (F, v) => { F.felt(0, 0.4, 170); F.paper(0, 0.25, 3000); F.s('harp', v ? 'A4' : 'F4', 0.01, 0.6, 0.75); F.s('glock', v ? 'E6' : 'D6', 0.03, 0.5, 0.6); F.whoosh(0, 0.18, 0.08, 500, 2200); }],
  chain_resolve: [1, 1.4, -8, F => { F.whoosh(0, 0.4, 0.2, 600, 5000); F.s('harp', 'D5', 0.22, 0.8, 0.7); F.s('harp', 'A5', 0.3, 0.8, 0.65); F.s('glock', 'D7', 0.32, 0.8, 0.5); F.felt(0.05, 0.2, 120); }, { stereo: 1 }],
  whoosh: [2, 0.9, -8, (F, v) => { F.whoosh(0, 0.6, 0.45, 300 + v * 80, 3200); F.noise(0.1, 0.5, 0.05, { type: 'hp', f: 4500, a: 0.25 }); }, { stereo: 1 }],
  move: [2, 0.5, -10, (F, v) => { F.slide(0, 0.24, 0.35, 450 + v * 60, 1600); F.felt(0.2, 0.3, 120 + v * 10); F.s('taiko', 'F3', 0.2, 0.1, 0.3, { rate: 1.1 }); }],
  hide: [1, 0.8, -10, F => { F.slide(0, 0.18, 0.35, 2800, 700); F.felt(0.15, 0.25, 140); F.noise(0.05, 0.5, 0.1, { type: 'lp', f: 1500, f1: 200, a: 0.08, send: 0.45 }); F.s('clarinet', 'D3', 0.05, 0.3, 0.45, { att: 0.15, rel: 0.3 }); }, { stereo: 1 }],
  equip: [2, 0.7, -8, (F, v) => { F.noise(0, 0.02, 0.35, { type: 'hp', f: 3500 }); [2100, 3300, 4700].forEach((f, i) => F.tone(0, 0.22 - i * 0.04, f + v * 120, 0.07, { fm: [1.41, 0.8] })); F.felt(0.01, 0.4, 190); F.noise(0.09, 0.03, 0.3, { f: 2600, q: 2 }); F.felt(0.1, 0.2, 170); }],
  coin: [2, 0.8, -10, (F, v) => { for (let i = 0; i < 3; i++) { const t = i * (0.05 + F.R() * 0.02), f = 3100 + F.R() * 1400 + v * 200; [[1, 0.45], [2.32, 0.25], [4.1, 0.12]].forEach((p, j) => F.tone(t, p[1], f * p[0], 0.13 / (j + 1) / (1 + i * 0.4), { send: 0.25 })); F.noise(t, 0.012, 0.2, { type: 'hp', f: 5500 }); } }],
  dice: [2, 1.2, -7, (F, v) => { let t = 0, d = 0.11; for (let i = 0; i < 11; i++) { F.s('wood', i % 2 ? 'claves1' : 'claves2', t, 0.05, 0.4 + F.R() * 0.4, { rate: 0.8 + F.R() * 0.5 + v * 0.05, pan: F.R() * 0.8 - 0.4 }); F.felt(t, 0.1, 200 + F.R() * 120); t += d; d *= 0.88; } F.felt(t + 0.08, 0.3, 160); }, { stereo: 1 }],
  rune_channel: [3, 1.5, -9, (F, v) => { F.felt(0, 0.25, 190); F.s('wood', 'hit1', 0, 0.05, 0.5, { rate: 0.8 }); F.s('glock', ['D6', 'F6', 'A6'][v], 0.02, 1, 0.75); F.s('harp', ['D4', 'F4', 'A4'][v], 0.02, 1, 0.6); F.noise(0.03, 0.55, 0.03, { f: 4200, f1: 7500, q: 2, a: 0.14 }); }, { stereo: 1 }],
  rune_exhaust: [2, 0.7, -12, (F, v) => { F.felt(0.02, 0.3, 130 + v * 15); F.s('glock', v ? 'G5' : 'A5', 0, 0.2, 0.55, { rel: 0.25 }); F.noise(0, 0.28, 0.14, { type: 'lp', f: 3500, f1: 300 }); }],
  rune_recycle: [1, 1.3, -11, F => { F.noise(0, 0.5, 0.18, { f: 700, f1: 4200, q: 1.8, a: 0.15 }); F.s('glock', 'D6', 0.22, 0.6, 0.6); F.s('glock', 'A5', 0.34, 0.6, 0.6); }, { stereo: 1 }],
  battlefield: [1, 2.4, -5, F => { F.s('timp', 'D3', 0, 0.8, 0.8); F.s('horn', 'D3', 0, 1.0, 0.7, { att: 0.2 }); F.s('horn', 'A3', 0.25, 0.9, 0.7, { att: 0.15 }); F.s('celli', 'D2', 0, 1.1, 0.7, { att: 0.2 }); F.shimmer(0.55, ['D6', 'A6'], 0.3, 0.1); }, { stereo: 1 }],
  turn: [1, 2.4, -6, F => { F.s('cymbal', 'soft1', 0, 0.2, 0.4, { rel: 0.9 }); F.s('harp', 'A3', 0, 1, 0.7); F.s('harp', 'D4', 0.09, 1, 0.75); F.s('harp', 'A4', 0.18, 1.2, 0.85); F.s('horn', 'D4', 0.18, 0.25, 0.75, { att: 0.04 }); F.s('horn', 'A4', 0.45, 0.8, 0.85, { att: 0.05 }); F.s('horn', 'D4', 0.45, 0.8, 0.6); F.s('timp', 'D3', 0.45, 0.8, 0.65); F.shimmer(0.5, ['D6', 'A6'], 0.35, 0.09); }, { stereo: 1, kbps: 72 }],
  showdown: [1, 3.2, -4, F => { F.s('timproll', 'D3', 0, 0.6, 0.85, { swell: [0.2, 1], att: 0.1, rel: 0.1 }); F.s('cymbal', 'swell2', 0, 0.65, 0.5, { rel: 0.2 }); ['D3', 'A3'].forEach(p => F.s('trombone', p, 0, 0.6, 0.7, { swell: [0.2, 1], att: 0.2 })); F.s('taiko', 'A2', 0.66, 0.8, 1); F.s('bassdrum', 'hit2', 0.66, 0.6, 0.9); brassHit(F, 0.66, ['D2', 'A2', 'D3', 'F3', 'A3', 'D4'], 0.95, 0.8); F.s('cymbal', 'crash1', 0.66, 0.5, 0.6, { rel: 1.2 }); ['D4', 'A4'].forEach(p => F.s('choir', p, 0.66, 0.9, 0.8, { att: 0.05, rel: 0.7 })); }, { stereo: 1, kbps: 80 }],
  score: [1, 3.0, -4, F => { brassHit(F, 0, ['D3', 'A3', 'D4'], 0.8, 0.16); brassHit(F, 0.2, ['D3', 'A3', 'D4', 'F#4', 'A4'], 0.95, 0.9); ['D4', 'F#4', 'A4', 'D5'].forEach(p => F.s('choir', p, 0.2, 1.0, 0.85, { att: 0.06, rel: 0.9 })); F.s('timp', 'D3', 0, 0.3, 0.65); F.s('timp', 'D3', 0.2, 1, 0.95); F.s('bassdrum', 'hit1', 0.2, 0.6, 0.6); F.s('cymbal', 'crash1', 0.2, 0.5, 0.55, { rel: 1.1 }); F.shimmer(0.35, ['D6', 'F#6', 'A6', 'D7'], 0.5, 0.075); }, { stereo: 1, kbps: 80 }],
  conquer: [1, 3.2, -4, F => { F.s('taiko', 'A2', 0, 0.3, 0.9); F.s('taiko', 'A2', 0.18, 0.3, 0.6); F.s('taiko', 'C3', 0.36, 0.8, 1); brassHit(F, 0, ['A2', 'E3', 'A3'], 0.85, 0.2); brassHit(F, 0.36, ['D3', 'A3', 'D4', 'F4', 'D5'], 0.95, 1.0); ['A3', 'D4', 'F4', 'A4'].forEach(p => F.s('choir', p, 0.36, 1.1, 0.85, { att: 0.08, rel: 0.9 })); F.s('cymbal', 'crash2', 0.36, 0.5, 0.6, { rel: 1.2 }); F.s('timp', 'D3', 0.36, 1, 0.8); }, { stereo: 1, kbps: 80 }],
  hold: [1, 2.6, -6, F => { ['D4', 'A4', 'D5'].forEach(p => F.s('choir', p, 0, 0.9, 0.7, { att: 0.2, rel: 0.9 })); F.s('horn', 'A3', 0, 0.3, 0.75); F.s('horn', 'D4', 0.3, 0.9, 0.85); F.s('timp', 'D3', 0.3, 1, 0.7); F.s('tri', 'hit1', 0.3, 1.2, 0.7); F.shimmer(0.35, ['A6', 'D7'], 0.45, 0.1); }, { stereo: 1, kbps: 72 }]
};
DOMS.forEach(d => { S['shim_' + d] = [1, 1.6, -10, SHIM[d], { stereo: 1 }]; S['spell_' + d] = [1, 2.4, -5, SPELL[d], { stereo: 1, kbps: 72 }]; });

function renderSfx(name, v) {
  const [, secs, level, fn, o = {}] = S[name];
  const F = Fx(secs, 100 + name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, v)); fn(F, v);
  let s = F.m.render({ rt: 1.5, wet: 0.4 });
  // trim silent tail, short fade
  const pk = A.peakOf(s); let e = s.n - 1; while (e > 0 && Math.abs(s.L[e]) < pk * 0.006 && Math.abs(s.R[e]) < pk * 0.006) e--;
  const n = Math.max(Math.round(0.05 * SR), e); const t = stereo(n); t.L.set(s.L.subarray(0, n)); t.R.set(s.R.subarray(0, n));
  const fade = Math.min(n, Math.round((n > SR ? 0.25 : 0.015) * SR)); for (let i = 0; i < fade; i++) { const g = i / fade; t.L[n - 1 - i] *= g; t.R[n - 1 - i] *= g; }
  // loudness balance: peak target, but dense sounds are also capped by their 50 ms RMS
  let best = 1e-9; const W = SR / 20 | 0; for (let i = 0; i < n; i += W) { let q = 0; for (let j = i; j < Math.min(n, i + W); j++) q += (t.L[j] * t.L[j] + t.R[j] * t.R[j]) / 2; best = Math.max(best, q / W); }
  const gPk = A.db(level) / A.peakOf(t), gRms = A.db(level - 9) / Math.sqrt(best); A.gain(t, Math.min(gPk * 1.6, gRms));
  A.limit(t, A.db(Math.min(-2, level + 1)));
  return t;
}
module.exports = { S, renderSfx };
if (require.main === module) {
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S);
  const metaFile = path.join(OUT, 'sfx.json'), meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile)) : {};
  let total = 0;
  for (const name of names) {
    const o = S[name][4] || {}, list = [];
    for (let v = 0; v < S[name][0]; v++) {
      const s = renderSfx(name, v), f = path.join(OUT, 'sfx_' + name + '_' + v + '.ogg');
      if (!o.stereo) for (let i = 0; i < s.n; i++) s.L[i] = s.R[i] = (s.L[i] + s.R[i]) / 2;
      A.encode(s, f, o.kbps || (o.stereo ? 64 : 48), !o.stereo); total += fs.statSync(f).size;
      list.push({ len: +(s.n / SR).toFixed(3), peak: +(20 * Math.log10(A.peakOf(s))).toFixed(1) });
    }
    meta[name] = list;
  }
  fs.writeFileSync(metaFile, JSON.stringify(meta));
  console.log(names.length, 'sounds', (total / 1024).toFixed(0), 'KB; peaks', names.map(n => n + ' ' + meta[n][0].peak + '/' + meta[n][0].len + 's').join(', '));
}
