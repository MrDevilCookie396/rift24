// Offline audio toolkit (Node, no dependencies; ffmpeg for decode/encode): sampler, mixer, convolution reverb, limiter.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const SR = 48000, SF = process.env.SAMPLES || '/tmp/sf';
const FF = 'ffmpeg';
const db = x => Math.pow(10, x / 20);
const mf = m => 440 * Math.pow(2, (m - 69) / 12);
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const stereo = n => ({ L: new Float32Array(n), R: new Float32Array(n), n });

function decode(file, buf) {
  const r = cp.spawnSync(FF, ['-v', 'error', '-i', buf ? 'pipe:0' : file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), 'pipe:1'], { input: buf, maxBuffer: 1 << 28 });
  if (r.status) throw new Error('decode ' + file + ' ' + r.stderr);
  const f = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.length)), n = f.length >> 1, s = stereo(n);
  for (let i = 0; i < n; i++) { s.L[i] = f[2 * i]; s.R[i] = f[2 * i + 1]; }
  return s;
}
// trim leading silence, normalise the loudest 100 ms window to a fixed RMS
function prep(s, rmsTarget) {
  let pk = 0; for (let i = 0; i < s.n; i++) pk = Math.max(pk, Math.abs(s.L[i]), Math.abs(s.R[i]));
  let a = 0; while (a < s.n && Math.abs(s.L[a]) < pk * 0.03 && Math.abs(s.R[a]) < pk * 0.03) a++;
  a = Math.max(0, a - 240);
  const L = s.L.subarray(a), R = s.R.subarray(a), n = L.length, W = 4800; let best = 1e-9;
  for (let i = 0; i < n; i += W) { let e = 0, c = 0; for (let j = i; j < Math.min(n, i + W); j++) { e += L[j] * L[j] + R[j] * R[j]; c += 2; } best = Math.max(best, e / Math.max(c, W)); }
  const g = Math.min((rmsTarget || 0.14) / Math.sqrt(best), 0.98 / Math.max(pk, 1e-6) * 1.6);
  const o = stereo(n); for (let i = 0; i < n; i++) { o.L[i] = L[i] * g; o.R[i] = R[i] * g; }
  return o;
}
// bake a crossfaded sustain loop into samples that have none
function makeLoop(s) {
  if (s.n < SR * 1.6) return s;
  const x = Math.floor(SR * 0.35), a = Math.floor(Math.min(1.0, s.n / SR * 0.3) * SR), b = Math.floor(Math.min(s.n - SR * 0.5, s.n * 0.8));
  if (b - a < x * 2) return s;
  for (let i = 0; i < x; i++) { const k = i / x, g1 = Math.cos(k * Math.PI / 2), g2 = Math.sin(k * Math.PI / 2), p = b - x + i, q = a - x + i;
    if (q < 0) continue; s.L[p] = s.L[p] * g1 + s.L[q] * g2; s.R[p] = s.R[p] * g1 + s.R[q] * g2; }
  s.ls = a; s.le = b; return s;
}

/* ---------------------------------------------------------------- instruments */
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const note = s => { if (typeof s === 'number') return s; const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(s); if (!m) throw new Error('note ' + s); return 12 * (+m[2] + 1) + PC[m[1]]; };
const xdir = p => path.join(SF, 'x', p);
const TINY = xdir('tiny-orchestra-0.2.0/package/samples');
const VS1 = xdir('minicut-music-samples-1-1.0.0/package/VSCO-2-CE'), VS2 = xdir('minicut-music-samples-2-1.0.0/package/VSCO-2-CE');
let MAN; const man = () => MAN || (MAN = JSON.parse(fs.readFileSync(path.join(TINY, 'manifest.json'))).instruments);
const cache = new Map();
function walk(d, out) { if (!fs.existsSync(d)) return out; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/\.wav$/.test(e.name)) out.push(p); } return out; }
// VSCO stereo section recordings: file names use middle C = C3
function vsco(dirPart, re, sustain) {
  const files = walk(VS1, []).concat(walk(VS2, [])).filter(f => f.includes(dirPart) && re.test(path.basename(f)));
  const z = files.map(f => { const m = /_([A-G]#?)(-?\d)_v(\d)/.exec(path.basename(f)); return m && { midi: 12 * (+m[2] + 2) + PC[m[1]], vel: +m[3], file: f }; }).filter(Boolean);
  if (!z.length) throw new Error('no samples for ' + dirPart);
  const maxV = Math.max(...z.map(q => q.vel)); z.forEach(q => { q.vel = q.vel / maxV; });
  return { zones: z, sustain };
}
function tiny(name) { const d = man()[name]; return { sustain: d.sustain, zones: d.samples.map(s => ({ midi: s.midi, vel: s.vel || 1, file: path.join(TINY, s.file), name: s.file, ls: s.loopStart, le: s.loopEnd })), named: true }; }
function fluid(name) {
  const src = fs.readFileSync(path.join(SF, 'fluid', name + '.js'), 'utf8'), z = [];
  const re = /"([A-G]b?\d)":\s*"data:audio\/mp3;base64,([^"]+)"/g; let m;
  while ((m = re.exec(src))) { const midi = note(m[1]); if (midi % 3 === 0) z.push({ midi, vel: 1, b64: m[2], file: name + m[1] }); }
  return { zones: z, sustain: name === 'choir_aahs' };
}
// inst(name) -> {zones, sustain, gain, pan, send, att, rel}
const DEFS = {
  violins: () => Object.assign(vsco('Violin Section/susVib', /\.wav$/, true), { gain: 0.85, pan: -0.45, att: 0.14, rel: 0.45, send: 0.34 }),
  violas: () => Object.assign(tiny('violas'), { gain: 0.6, pan: 0.2, att: 0.16, rel: 0.45, send: 0.36 }),
  celli: () => Object.assign(vsco('Cello Section/susvib', /\.wav$/, true), { gain: 0.8, pan: 0.38, att: 0.12, rel: 0.45, send: 0.3 }),
  spic: () => Object.assign(vsco('Cello Section/spic', /RR1|_1\.wav$/, false), { gain: 0.85, pan: 0.3, att: 0.002, rel: 0.12, send: 0.22 }),
  basses: () => Object.assign(tiny('basses'), { gain: 0.75, pan: 0.45, att: 0.12, rel: 0.4, send: 0.2 }),
  vpizz: () => Object.assign(tiny('violinsPizz'), { gain: 0.6, pan: -0.4, att: 0.002, rel: 0.2, send: 0.35 }),
  cpizz: () => Object.assign(tiny('celliPizz'), { gain: 0.8, pan: 0.3, att: 0.002, rel: 0.25, send: 0.28 }),
  harp: () => Object.assign(tiny('harp'), { gain: 0.65, pan: -0.25, att: 0.002, rel: 0.9, send: 0.45 }),
  flute: () => Object.assign(tiny('flute'), { gain: 0.55, pan: -0.1, att: 0.07, rel: 0.25, send: 0.42 }),
  oboe: () => Object.assign(tiny('oboe'), { gain: 0.42, pan: 0.1, att: 0.05, rel: 0.22, send: 0.42 }),
  clarinet: () => Object.assign(tiny('clarinet'), { gain: 0.5, pan: 0.12, att: 0.07, rel: 0.25, send: 0.4 }),
  horn: () => Object.assign(vsco('F Horn/sus', /\.wav$/, true), { gain: 0.72, pan: -0.22, att: 0.09, rel: 0.35, send: 0.46 }),
  trombone: () => Object.assign(vsco('Tenor Trombone/sus', /\.wav$/, true), { gain: 0.65, pan: 0.25, att: 0.06, rel: 0.3, send: 0.38 }),
  trumpet: () => Object.assign(tiny('trumpet'), { gain: 0.5, pan: 0.05, att: 0.035, rel: 0.25, send: 0.4 }),
  tuba: () => Object.assign(tiny('tuba'), { gain: 0.6, pan: 0.35, att: 0.07, rel: 0.3, send: 0.25 }),
  choir: () => Object.assign(fluid('choir_aahs'), { gain: 0.62, pan: 0, att: 0.45, rel: 0.9, send: 0.6, wide: true }),
  taiko: () => Object.assign(fluid('taiko_drum'), { gain: 1.0, pan: -0.1, att: 0.001, rel: 1.2, send: 0.3 }),
  timp: () => Object.assign(tiny('timpani'), { gain: 0.85, pan: 0.15, att: 0.001, rel: 1.4, send: 0.34 }),
  timproll: () => Object.assign(tiny('timpaniRoll'), { gain: 0.7, pan: 0.15, att: 0.3, rel: 0.5, send: 0.34 }),
  glock: () => Object.assign(tiny('glockenspiel'), { gain: 0.25, pan: 0.3, att: 0.001, rel: 1.5, send: 0.55 }),
  // unpitched: midi = sample index
  cymbal: () => Object.assign(tiny('cymbal'), { gain: 0.4, pan: 0.2, att: 0.001, rel: 2.0, send: 0.3, hit: true }),
  bassdrum: () => Object.assign(tiny('bassdrum'), { gain: 0.9, pan: 0, att: 0.001, rel: 1.0, send: 0.25, hit: true }),
  snare: () => Object.assign(tiny('snare'), { gain: 0.35, pan: -0.15, att: 0.001, rel: 0.3, send: 0.3, hit: true }),
  snareroll: () => Object.assign(tiny('snareRoll'), { gain: 0.3, pan: -0.15, att: 0.3, rel: 0.2, send: 0.3, hit: true }),
  tri: () => Object.assign(tiny('triangle'), { gain: 0.2, pan: 0.35, att: 0.001, rel: 1.5, send: 0.45, hit: true }),
  wood: () => Object.assign(tiny('woodblock'), { gain: 0.4, pan: -0.2, att: 0.001, rel: 0.2, send: 0.25, hit: true })
};
const insts = {};
const inst = n => insts[n] || (insts[n] = DEFS[n]());
function sample(I, z) {
  let s = cache.get(z.file); if (s) return s;
  const raw = z.b64 ? decode(z.file, Buffer.from(z.b64, 'base64')) : decode(z.file);
  if (z.ls != null) { s = prep(raw); const cut = raw.n - s.n; s.ls = Math.max(0, Math.floor(z.ls * SR) - cut); s.le = Math.min(s.n - 2, Math.floor(z.le * SR) - cut); }
  else { s = prep(raw); if (I.sustain) makeLoop(s); }
  cache.set(z.file, s); return s;
}

/* ---------------------------------------------------------------- mix */
function Mix(secs, tail) { this.len = Math.round(secs * SR); this.n = this.len + Math.round((tail == null ? 4 : tail) * SR); this.dry = stereo(this.n); this.wet = stereo(this.n); this.R = rng(7); }
// add(dryBuffer source) helpers
Mix.prototype.put = function (buf, t, gain, pan, send) {
  const a = Math.round(t * SR), gl = gain * Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = gain * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  for (let i = 0; i < buf.n; i++) { const j = a + i; if (j < 0 || j >= this.n) continue; const l = buf.L[i] * gl, r = buf.R[i] * gr; this.dry.L[j] += l; this.dry.R[j] += r; this.wet.L[j] += l * send; this.wet.R[j] += r * send; }
};
// note(inst, midi|name, t seconds, dur seconds, velocity 0..1, {pan, gain, att, rel, lp, swell:[from,to], send, rate})
Mix.prototype.note = function (name, midi, t, dur, vel, o) {
  o = o || {}; const I = inst(name); vel = vel == null ? 0.8 : vel;
  let z, rate = o.rate || 1;
  if (I.hit) { z = I.zones.find(q => q.name && q.name.includes('/' + midi + '.')) || I.zones[typeof midi === 'number' ? midi % I.zones.length : 0]; }
  else {
    const m = note(midi); let best = 1e9;
    for (const q of I.zones) { const s = Math.abs(q.midi - m) * 10 + Math.abs(q.vel - vel) * 8; if (s < best) { best = s; z = q; } }
    rate *= Math.pow(2, (m - z.midi) / 12);
  }
  const s = sample(I, z), att = o.att != null ? o.att : I.att, rel = o.rel != null ? o.rel : I.rel;
  const looped = I.sustain && s.le > s.ls + 100;
  let N = Math.round((dur + rel) * SR); if (!looped) N = Math.min(N, Math.floor((s.n - 2) / rate));
  if (N <= 0) return;
  const out = stereo(N), na = Math.max(1, att * SR), nd = dur * SR, nr = Math.max(1, rel * SR), sw = o.swell;
  let p = 0; const lpk = o.lp ? 1 - Math.exp(-2 * Math.PI * o.lp / SR) : (vel < 0.7 && I.sustain ? 1 - Math.exp(-2 * Math.PI * (2500 + vel * 9000) / SR) : 1);
  let yl = 0, yr = 0;
  for (let i = 0; i < N; i++) {
    if (looped && p >= s.le) p -= (s.le - s.ls);
    const k = p | 0, f = p - k; if (k + 1 >= s.n) break;
    let e = i < na ? i / na : 1;
    if (i > nd) { const x = (i - nd) / nr; e *= x >= 1 ? 0 : (1 - x) * (1 - x); }
    if (sw) e *= sw[0] + (sw[1] - sw[0]) * Math.min(1, i / nd);
    const l = (s.L[k] + (s.L[k + 1] - s.L[k]) * f) * e, r = (s.R[k] + (s.R[k + 1] - s.R[k]) * f) * e;
    yl += (l - yl) * lpk; yr += (r - yr) * lpk; out.L[i] = yl; out.R[i] = yr;
    p += rate;
  }
  const g = (o.gain != null ? o.gain : 1) * I.gain * Math.pow(vel, 1.3), pan = o.pan != null ? o.pan : I.pan, send = o.send != null ? o.send : I.send;
  if (I.wide) { this.put(out, t, g * 0.75, -0.55, send); this.put(out, t + 0.017, g * 0.75, 0.55, send); }
  else this.put(out, t, g, pan, send);
};

/* ---------------------------------------------------------------- reverb (FFT convolution with a generated hall IR) */
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let l = 2; l <= n; l <<= 1) { const a = (inv ? 2 : -2) * Math.PI / l, wr = Math.cos(a), wi = Math.sin(a), h = l >> 1;
    for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, vr = re[q] * cr - im[q] * ci, vi = re[q] * ci + im[q] * cr; re[q] = re[p] - vr; im[q] = im[p] - vi; re[p] += vr; im[p] += vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function makeIR(rt60, seed) {
  const n = Math.round(rt60 * SR), ir = stereo(n);
  [ir.L, ir.R].forEach((d, ch) => {
    const r = rng(seed + ch * 101), pre = Math.round(0.022 * SR); let lp = 0;
    for (let i = pre; i < n; i++) { const k = (i - pre) / SR, a = Math.max(0.08, 0.8 - k / rt60 * 0.75); lp += ((r() * 2 - 1) - lp) * a; d[i] = lp * Math.exp(-6.9 * k / rt60) * Math.min(1, k / 0.03); }
    [0.013, 0.019, 0.026, 0.033, 0.041, 0.055, 0.068].forEach((tm, j) => { d[Math.round((tm + ch * 0.0029) * SR)] += (j % 2 ? -1 : 1) * 0.6 / (1 + j * 0.5); });
    let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g;
  });
  return ir;
}
function convolve(x, h, out, gain) { // overlap-add
  let N = 1; while (N < h.length * 2) N <<= 1; const B = N - h.length + 1;
  const hr = new Float64Array(N), hi = new Float64Array(N); hr.set(h); fft(hr, hi);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let a = 0; a < x.length; a += B) {
    re.fill(0); im.fill(0); const m = Math.min(B, x.length - a); let any = false; for (let i = 0; i < m; i++) { re[i] = x[a + i]; if (x[a + i]) any = true; }
    if (!any) continue;
    fft(re, im); for (let i = 0; i < N; i++) { const r = re[i] * hr[i] - im[i] * hi[i]; im[i] = re[i] * hi[i] + im[i] * hr[i]; re[i] = r; } fft(re, im, true);
    for (let i = 0; i < N && a + i < out.length; i++) out[a + i] += re[i] * gain;
  }
}
const irs = {};
// finish: reverb return, gentle high-pass, optional loop wrap. Returns stereo of length len (loop) or n
Mix.prototype.render = function (o) {
  o = o || {}; const rt = o.rt || 2.3, ir = irs[rt] || (irs[rt] = makeIR(rt, 4242));
  const out = stereo(this.n); out.L.set(this.dry.L); out.R.set(this.dry.R);
  convolve(this.wet.L, ir.L, out.L, o.wet != null ? o.wet : 0.55); convolve(this.wet.R, ir.R, out.R, o.wet != null ? o.wet : 0.55);
  [out.L, out.R].forEach(d => { let px = 0, py = 0; const a = Math.exp(-2 * Math.PI * 32 / SR); for (let i = 0; i < d.length; i++) { const y = a * (py + d[i] - px); px = d[i]; py = y; d[i] = y; } });
  if (!o.loop) return out;
  const w = stereo(this.len); for (let i = 0; i < this.n; i++) { w.L[i % this.len] += out.L[i]; w.R[i % this.len] += out.R[i]; }
  return w;
};

/* ---------------------------------------------------------------- loudness, limiter, files */
function pcm(s) { const f = new Float32Array(s.n * 2); for (let i = 0; i < s.n; i++) { f[2 * i] = s.L[i]; f[2 * i + 1] = s.R[i]; } return Buffer.from(f.buffer); }
const RAW = ['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', 'pipe:0'];
function loudness(input, isFile) {
  const r = cp.spawnSync(FF, ['-nostats', '-hide_banner'].concat(isFile ? ['-i', input] : RAW, ['-af', 'ebur128=peak=true', '-f', 'null', '-']), { input: isFile ? undefined : pcm(input), maxBuffer: 1 << 26, encoding: isFile ? 'utf8' : undefined });
  const t = String(r.stderr), sum = t.slice(t.lastIndexOf('Summary:'));
  return { I: +(/I:\s+(-?[\d.]+) LUFS/.exec(sum) || [0, -70])[1], peak: +(/Peak:\s+(-?[\d.]+) dBFS/.exec(sum) || [0, -99])[1] };
}
const peakOf = s => { let p = 0; for (let i = 0; i < s.n; i++) p = Math.max(p, Math.abs(s.L[i]), Math.abs(s.R[i])); return p; };
function gain(s, g) { for (let i = 0; i < s.n; i++) { s.L[i] *= g; s.R[i] *= g; } return s; }
// look-ahead peak limiter; `loop` makes the gain curve periodic
function limit(s, ceil, loop) {
  const n = s.n, la = Math.round(0.004 * SR), rel = Math.exp(-1 / (0.12 * SR)), need = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(s.L[i]), Math.abs(s.R[i])); need[i] = p > ceil ? ceil / p : 1; }
  const g = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) if (need[i] < 1) for (let k = -la; k <= 0; k++) { let j = i + k; if (j < 0) { if (!loop) continue; j += n; } const v = need[i] + (1 - need[i]) * (-k / la); if (v < g[j]) g[j] = v; }
  let c = 1; for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) { c = Math.min(g[i], 1 - (1 - c) * rel); if (pass) { s.L[i] *= c; s.R[i] *= c; } }
  return s;
}
function normalise(s, lufs, loop, ceilDb) { const l = loudness(s); gain(s, db(lufs - l.I)); return limit(s, db(ceilDb == null ? -2.2 : ceilDb), loop); }
function encode(s, file, kbps, mono) {
  const r = cp.spawnSync(FF, ['-v', 'error', '-y'].concat(RAW, ['-c:a', 'libopus', '-b:a', kbps + 'k', '-vbr', 'on', '-ac', mono ? '1' : '2', file]), { input: pcm(s), maxBuffer: 1 << 26 });
  if (r.status) throw new Error(String(r.stderr));
}
module.exports = { SR, db, mf, rng, stereo, decode, note, inst, Mix, makeIR, convolve, loudness, normalise, limit, gain, peakOf, encode };
