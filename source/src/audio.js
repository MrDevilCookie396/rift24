(function (root) { const RB = root.RB = root.RB || {};
  // RB.Audio - prozedurales Sounddesign + Ambiente (Web Audio); Musik: lizenzfreie Streams (docs/MUSIC.md) mit prozeduralem Fallback.
  // API: init(), play(name, {pan,intensity,domain}), music.start(mood)/setMood/stop, ambience(theme), setVolume({master,sfx,music,ambience}), mute(bool), names, moods, themes.
  const LSK = 'rb.audio.vol';
  const DEF = { master: 0.7, sfx: 1, music: 0.3, ambience: 0.35 };
  const lvl = {}; Object.assign(lvl, DEF);
  let muted = false;
  try { const s = JSON.parse(root.localStorage.getItem(LSK) || 'null'); if (s) { ['master', 'sfx', 'music', 'ambience'].forEach(k => { if (typeof s[k] === 'number' && s[k] >= 0 && s[k] <= 1) lvl[k] = s[k]; }); if (s.muted) muted = true; } } catch (e) { /* ignore */ }
  function saveLvl() { try { root.localStorage.setItem(LSK, JSON.stringify({ master: lvl.master, sfx: lvl.sfx, music: lvl.music, ambience: lvl.ambience, muted })); } catch (e) { /* ignore */ } }

  /* ------------------------------------------------------------ Hilfen */
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b, c) { let h = 2166136261; [a, b, c].forEach(v => { const s = String(v); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; h = Math.imul(h, 16777619); }); return h >>> 0; }
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const DOM = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];

  /* ------------------------------------------------------------ Graph (Kontext, Busse, Hall, Kompressor) */
  function noiseBufs(ctx, rng) {
    const sr = ctx.sampleRate, n = Math.floor(sr * 4), w = ctx.createBuffer(1, n, sr), p = ctx.createBuffer(1, n, sr), b = ctx.createBuffer(1, n, sr);
    const W = w.getChannelData(0), P = p.getChannelData(0), B = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
    for (let i = 0; i < n; i++) {
      const x = rng() * 2 - 1; W[i] = x;
      b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852; b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
      P[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
      br = (br + 0.02 * x) / 1.02; B[i] = br * 3.5;
    }
    // Naht glaetten (Loop)
    const f = Math.floor(sr * 0.05); [W, P, B].forEach(A => { for (let i = 0; i < f; i++) { const k = i / f; A[n - f + i] = A[n - f + i] * (1 - k) + A[i] * k; } });
    return { white: w, pink: p, brown: b };
  }
  function makeIR(ctx, rng, secs, damp) {
    const sr = ctx.sampleRate, len = Math.floor(sr * secs), ir = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0; const pre = Math.floor(sr * 0.012);
      for (let i = pre; i < len; i++) {
        const k = (i - pre) / (len - pre), a = clamp(0.92 - k * damp, 0.12, 0.92);   // Hoehen klingen schneller ab
        lp = lp * a + (rng() * 2 - 1) * (1 - a);
        d[i] = lp * Math.pow(1 - k, 2.2) * Math.min(1, (i - pre) / (sr * 0.006)) * 2.4;
      }
    }
    return ir;
  }
  const curves = {};
  function distCurve(k) { k = Math.round(k * 20) / 20; if (curves[k]) return curves[k]; const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k * 4) * x / (1 + k * 4 * Math.abs(x)); } return curves[k] = c; }
  function crushCurve(steps) { const key = 'c' + steps; if (curves[key]) return curves[key]; const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.round(x * steps) / steps; } return curves[key] = c; }
  function softClip() { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = 0.96 * Math.tanh(x * 1.1); } return c; }

  function buildGraph(ctx, o) {
    o = o || {};
    const G = { ctx, rng: o.seed != null ? mulberry(o.seed) : Math.random, active: 0, offline: !!o.offline };
    G.nb = noiseBufs(ctx, mulberry(1234));
    G.master = ctx.createGain();
    let tail = G.master;
    if (ctx.createDynamicsCompressor) { const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.knee.value = 12; c.ratio.value = 4; c.attack.value = 0.005; c.release.value = 0.22; G.master.connect(c); tail = c; G.comp = c; }
    if (!o.noClip) { const ws = ctx.createWaveShaper(); ws.curve = softClip(); tail.connect(ws); tail = ws; }
    tail.connect(ctx.destination);
    G.revIn = ctx.createGain();
    const cv = ctx.createConvolver(); cv.buffer = makeIR(ctx, mulberry(777), 2.6, 0.7);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
    const rv = ctx.createGain(); rv.gain.value = 0.75;
    G.revIn.connect(hp); hp.connect(cv); cv.connect(rv); rv.connect(G.master);
    G.cat = {}; G.duck = ctx.createGain(); G.duck.connect(G.master);   // Sidechain-artiges Ducken: Musik/Ambiente weichen kurz lauten Effekten
    ['sfx', 'music', 'ambience'].forEach(k => { const bus = ctx.createGain(), send = ctx.createGain(); bus.connect(k === 'sfx' ? G.master : G.duck); send.connect(G.revIn); G.cat[k] = { bus, send }; });
    if (o.offline) { G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6); G.cat.sfx.bus.gain.value = G.cat.sfx.send.gain.value = 1; G.cat.music.bus.gain.value = G.cat.music.send.gain.value = Math.pow(DEF.music, 1.4); G.cat.ambience.bus.gain.value = G.cat.ambience.send.gain.value = Math.pow(DEF.ambience, 1.4); } else applyLevels(G);
    return G;
  }
  function applyLevels(G) {
    const t = G.ctx.currentTime || 0;
    const set = (p, v) => { try { p.setTargetAtTime(v, t, 0.03); } catch (e) { p.value = v; } };
    set(G.master.gain, muted ? 0 : Math.pow(lvl.master, 1.6) * 0.9);
    ['sfx', 'music', 'ambience'].forEach(k => { const v = Math.pow(lvl[k], 1.4); set(G.cat[k].bus.gain, v); set(G.cat[k].send.gain, v); });
    try { streamApply(); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------ Werkzeugkasten (Stimmen) */
  // out: { in: AudioNode, send: AudioNode|null, onIdle: fn }
  function kit(G, out) {
    const c = G.ctx, rng = G.rng, K = { G, c, live: 0 };
    function track(src) { K.live++; G.active++; src.onended = () => { G.active--; if (--K.live === 0 && out.onIdle) out.onIdle(); }; }
    function biq(type, f, q, t, f1, dur) { const b = c.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + dur); b.Q.value = q == null ? 0.7 : q; return b; }
    function envG(t, dur, o) {
      const g = c.createGain(), p = g.gain, pk = o.gain == null ? 0.2 : o.gain, a = Math.max(0.002, o.a || 0.004);
      p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(pk, t + a);
      if (o.r != null) { const rs = Math.max(t + a, t + dur - o.r); p.setValueAtTime(pk, rs); p.exponentialRampToValueAtTime(0.0001, t + dur); }
      else p.exponentialRampToValueAtTime(0.0001, t + dur);
      return g;
    }
    function post(node, g, t, dur, o) {
      let n = node;
      if (o.hp) { const f = biq('highpass', o.hp, 0.7, t); n.connect(f); n = f; }
      if (o.ft) { const f = biq(o.ft, o.f || 1000, o.q, t, o.f1, o.fd || dur); n.connect(f); n = f; }
      if (o.lp) { const f = biq('lowpass', o.lp, o.lq || 0.6, t, o.lp1, dur); n.connect(f); n = f; }
      if (o.dist) { const w = c.createWaveShaper(); w.curve = distCurve(o.dist); n.connect(w); n = w; }
      if (o.crush) { const w = c.createWaveShaper(); w.curve = crushCurve(o.crush); n.connect(w); n = w; }
      n.connect(g); g.connect(out.in);
      if (o.rv && out.send) { const s = c.createGain(); s.gain.value = o.rv; g.connect(s); s.connect(out.send); }
    }
    function lfo(rate, depth, target, t, end) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = rate; d.gain.value = depth; l.connect(d); d.connect(target); l.start(t); l.stop(end); track(l); return l; }
    // Oszillator: o {type,f,f1,fd,det,gain,a,r,ft,f,q,lp,lp1,hp,dist,crush,rv,fm:{r,i,i1},vib:{r,d},am:{r,d}}
    K.osc = function (t, dur, o) {
      const s = c.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t);
      if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.fd || dur));
      if (o.det) s.detune.value = o.det;
      const end = t + dur + 0.05;
      if (o.fm) { const m = c.createOscillator(), mg = c.createGain(); m.frequency.value = o.f * o.fm.r; mg.gain.setValueAtTime(o.f * o.fm.i, t); if (o.fm.i1 != null) mg.gain.exponentialRampToValueAtTime(Math.max(0.01, o.f * o.fm.i1), t + dur); m.connect(mg); mg.connect(s.frequency); m.start(t); m.stop(end); track(m); }
      if (o.vib) lfo(o.vib.r, o.vib.d, s.detune, t, end);
      const g = envG(t, dur, o);
      if (o.am) { const ag = c.createGain(); ag.gain.value = 1 - o.am.d; lfo(o.am.r, o.am.d, ag.gain, t, end); s.connect(ag); post(ag, g, t, dur, o); } else post(s, g, t, dur, o);
      s.start(t); s.stop(end); track(s); return s;
    };
    // Rauschen: o {color,gain,a,r,ft,f,f1,q,lp,hp,dist,rv,am}
    K.nz = function (t, dur, o) {
      const s = c.createBufferSource(); s.buffer = G.nb[o.color || 'white']; s.loop = true;
      const end = t + dur + 0.05, g = envG(t, dur, o);
      if (o.am) { const ag = c.createGain(); ag.gain.value = 1 - o.am.d; lfo(o.am.r, o.am.d, ag.gain, t, end); s.connect(ag); post(ag, g, t, dur, o); } else post(s, g, t, dur, o);
      s.start(t, rng() * 3.5); s.stop(end); track(s); return s;
    };
    // Dauerhafte Schicht (Ambiente): Rauschbett mit LFOs; liefert Stop-Funktion
    K.bed = function (t, o) {
      const nodes = [], s = c.createBufferSource(); s.buffer = G.nb[o.color || 'pink']; s.loop = true; nodes.push(s);
      let n = s; const ps = [s]; let am = null;
      if (o.am) { am = c.createGain(); am.gain.value = 1 - o.am.d; n.connect(am); n = am; nodes.push(am); }
      if (o.hp) { const f = biq('highpass', o.hp, 0.7, t); n.connect(f); n = f; nodes.push(f); }
      let ff = null; if (o.ft) { ff = biq(o.ft, o.f, o.q, t); n.connect(ff); n = ff; nodes.push(ff); }
      if (o.lp) { const f = biq('lowpass', o.lp, 0.6, t); n.connect(f); n = f; nodes.push(f); }
      const g = c.createGain(); g.gain.value = o.gain; n.connect(g); g.connect(out.in); nodes.push(g);
      if (o.rv && out.send) { const sg = c.createGain(); sg.gain.value = o.rv; g.connect(sg); sg.connect(out.send); nodes.push(sg); }
      (o.lfoG || []).forEach(L => { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = L.r; d.gain.value = L.d * o.gain; l.connect(d); d.connect(g.gain); l.start(t); ps.push(l); nodes.push(l, d); });
      (o.lfoF || []).forEach(L => { if (!ff) return; const l = c.createOscillator(), d = c.createGain(); l.frequency.value = L.r; d.gain.value = L.d; l.connect(d); d.connect(ff.frequency); l.start(t); ps.push(l); nodes.push(l, d); });
      if (am) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = o.am.r; d.gain.value = o.am.d; l.connect(d); d.connect(am.gain); l.start(t); ps.push(l); nodes.push(l, d); }
      s.start(t, rng() * 3); G.active += ps.length;
      return () => { ps.forEach(p => { try { p.stop(); } catch (e) { /* ignore */ } }); G.active -= ps.length; nodes.forEach(n => { try { n.disconnect(); } catch (e) { /* ignore */ } }); };
    };
    // Dauerton (Ambiente): Sinus/Saege mit leichter Schwebung
    K.hum = function (t, o) {
      const s = c.createOscillator(); s.type = o.type || 'sine'; s.frequency.value = o.f; const g = c.createGain(); g.gain.value = o.gain; let n = s;
      if (o.lp) { const f = biq('lowpass', o.lp, 0.6, t); n.connect(f); n = f; }
      n.connect(g); g.connect(out.in); if (o.rv && out.send) { const sg = c.createGain(); sg.gain.value = o.rv; g.connect(sg); sg.connect(out.send); }
      const ps = [s]; if (o.lfoG) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = o.lfoG.r; d.gain.value = o.lfoG.d * o.gain; l.connect(d); d.connect(g.gain); l.start(t); ps.push(l); }
      s.start(t); G.active += ps.length; return () => { ps.forEach(p => { try { p.stop(); } catch (e) { /* ignore */ } }); G.active -= ps.length; try { g.disconnect(); } catch (e) { /* ignore */ } };
    };
    /* ---- zusammengesetzte Bausteine ---- */
    K.thud = (t, f, dur, gain, o) => K.osc(t, dur, Object.assign({ f, f1: f * 0.38, fd: dur * 0.7, gain, a: 0.003, lp: f * 3.5 }, o));
    K.bell = (t, f, dur, g, rv, ratios) => { (ratios || [[1, 1, 1], [2.76, 0.28, 0.55], [5.4, 0.1, 0.3], [8.9, 0.04, 0.15]]).forEach(p => K.osc(t, dur * p[2], { f: f * p[0], gain: g * p[1], a: 0.003, rv: rv == null ? 0.4 : rv })); };
    K.gong = (t, f, dur, g, rv) => K.bell(t, f, dur, g, rv, [[0.5, 0.5, 1], [1, 1, 1], [1.47, 0.6, 0.85], [2.09, 0.45, 0.7], [2.57, 0.35, 0.55], [3.37, 0.22, 0.4], [4.6, 0.12, 0.25]]);
    K.churchBell = (t, f, dur, g, rv) => K.bell(t, f, dur, g, rv, [[0.5, 0.7, 1], [1, 1, 0.9], [1.19, 0.65, 0.8], [1.56, 0.45, 0.6], [2, 0.5, 0.55], [2.51, 0.25, 0.4], [3, 0.2, 0.3], [4.2, 0.1, 0.2]]);
    K.click = (t, f, g) => { K.nz(t, 0.03, { ft: 'bandpass', f, q: 2.5, gain: g, a: 0.001 }); };
    K.timp = (t, g, f, rv) => { f = f || 96; K.osc(t, 0.75, { f: f * 1.7, f1: f, fd: 0.14, gain: g, a: 0.003, lp: 600, rv: rv == null ? 0.35 : rv }); K.osc(t, 0.5, { f: f * 0.5, gain: g * 0.6, a: 0.003 }); K.nz(t, 0.14, { color: 'brown', ft: 'lowpass', f: 500, gain: g * 0.9, a: 0.002, rv: 0.15 }); };
    K.taiko = (t, g) => { K.osc(t, 1.0, { f: 120, f1: 48, fd: 0.2, gain: g, a: 0.003, lp: 400, dist: 0.3, rv: 0.4 }); K.nz(t, 0.09, { ft: 'bandpass', f: 700, q: 1.2, gain: g * 0.5, a: 0.001 }); K.nz(t, 0.4, { color: 'brown', ft: 'lowpass', f: 260, gain: g * 0.8, a: 0.002 }); };
    K.pad = (t, dur, f, g, rv) => { const a = Math.min(1.4, dur * 0.4), r = Math.min(1.8, dur * 0.5); [-9, 9].forEach(d => K.osc(t, dur, { type: 'sawtooth', f, det: d, gain: g, a, r, lp: Math.min(2400, f * 4.5), lq: 0.5, rv: rv == null ? 0.5 : rv, vib: { r: 4.6, d: 5 } })); };
    K.horn = (t, dur, f, g, rv, a) => { a = a || 0.14; [-5, 5].forEach(d => K.osc(t, dur, { type: 'sawtooth', f, det: d, gain: g, a, r: Math.min(0.4, dur * 0.4), lp: f * 1.4, lp1: Math.min(f * 7, 3800), lq: 0.8, rv: rv == null ? 0.4 : rv, vib: { r: 5.2, d: 7 } })); };
    K.brass = (t, dur, f, g, rv) => { [-6, 6].forEach(d => K.osc(t, dur, { type: 'sawtooth', f, det: d, gain: g, a: 0.025, r: Math.min(0.25, dur * 0.4), ft: 'lowpass', f: f * 2, f1: Math.min(f * 8, 5000), fd: 0.06, q: 1.2, rv: rv == null ? 0.35 : rv })); };
    K.harp = (t, f, g, rv) => { K.osc(t, 1.6, { type: 'triangle', f, gain: g, a: 0.002, lp: 3000, rv: rv == null ? 0.5 : rv }); K.osc(t, 0.8, { f: f * 2, gain: g * 0.35, a: 0.002, rv: 0.4 }); K.nz(t, 0.02, { ft: 'highpass', f: 3000, gain: g * 0.4, a: 0.001 }); };
    K.trem = (t, dur, f, g, rv) => K.osc(t, dur, { type: 'sawtooth', f, gain: g, a: Math.min(1, dur * 0.4), r: Math.min(1, dur * 0.4), lp: 3200, rv: rv == null ? 0.4 : rv, am: { r: 8.5, d: 0.65 } });
    K.pluckLow = (t, dur, f, g) => K.osc(t, dur, { type: 'sawtooth', f, gain: g, a: 0.008, lp: 500, lp1: 160, rv: 0.2 });
    K.sparkle = (t, n, span, f0, f1, g, rv) => { for (let i = 0; i < n; i++) K.osc(t + rng() * span, 0.25 + rng() * 0.25, { f: f0 + rng() * (f1 - f0), gain: g * (0.5 + rng() * 0.5), a: 0.002, rv: rv == null ? 0.6 : rv }); };
    K.rng = rng;
    return K;
  }

  /* ------------------------------------------------------------ SFX-Rezepte  (K, t, I=Intensitaet 0..1, D=Domaene, o=opts) */
  const DOMF = { Fury: 523.3, Calm: 784, Mind: 659.3, Body: 392, Chaos: 587.3, Order: 698.5 };
  const PENT = [0, 2, 4, 7, 9];
  const spellFx = {
    Fury(K, t, I) { const k = 0.7 + I * 0.5;
      K.nz(t, 0.9, { ft: 'bandpass', f: 260, f1: 3400, fd: 0.7, q: 1.4, gain: 0.3 * k, a: 0.18, rv: 0.3 });
      K.nz(t, 1.0, { color: 'brown', ft: 'lowpass', f: 500, f1: 140, gain: 0.5 * k, a: 0.12 });
      K.osc(t, 0.8, { type: 'sawtooth', f: 70, f1: 180, gain: 0.14 * k, a: 0.2, lp: 500, dist: 0.8, rv: 0.2 });
      for (let i = 0; i < 9; i++) K.nz(t + 0.15 + K.rng() * 0.8, 0.025, { ft: 'highpass', f: 2200 + K.rng() * 3000, gain: 0.12, a: 0.001 }); },
    Calm(K, t, I) { const k = 0.7 + I * 0.4;
      for (let i = 0; i < 7; i++) { const tt = t + i * 0.035 + K.rng() * 0.03, f = 2200 + K.rng() * 4800; K.bell(tt, f, 0.6, 0.045 * k, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5], [4.1, 0.2, 0.3]]); }
      K.nz(t, 0.14, { ft: 'highpass', f: 6500, gain: 0.16 * k, a: 0.002, rv: 0.4 }); K.nz(t + 0.05, 0.7, { ft: 'bandpass', f: 7000, q: 2, gain: 0.05, a: 0.15, rv: 0.5 });
      K.osc(t, 0.9, { f: 1318, f1: 1568, gain: 0.04, a: 0.1, rv: 0.6 }); K.osc(t, 0.7, { f: 262, gain: 0.07 * k, a: 0.02, lp: 600, rv: 0.3 }); },
    Mind(K, t, I) { const k = 0.7 + I * 0.4;
      for (let i = 0; i < 7; i++) { const m = 72 + PENT[i % 5] + 12 * Math.floor(i / 5); K.osc(t + i * 0.065, 0.8, { f: mf(m), gain: 0.06 * k, a: 0.003, fm: { r: 2.01, i: 1.2, i1: 0.1 }, rv: 0.6 }); }
      K.nz(t, 1.0, { ft: 'bandpass', f: 1500, f1: 7000, q: 3, gain: 0.07 * k, a: 0.3, rv: 0.6 });
      K.osc(t, 1.0, { f: 330, gain: 0.05, a: 0.15, lp: 900, det: 6, rv: 0.5 }); K.osc(t, 1.0, { f: 495, gain: 0.04, a: 0.2, det: -6, rv: 0.5 }); },
    Body(K, t, I) { const k = 0.7 + I * 0.5;
      K.thud(t, 80, 0.7, 0.65 * k, { dist: 0.4, rv: 0.25 }); K.nz(t, 0.7, { color: 'brown', ft: 'lowpass', f: 700, f1: 90, gain: 0.55 * k, a: 0.004, rv: 0.2 });
      K.nz(t, 0.1, { ft: 'bandpass', f: 800, q: 4, gain: 0.35, a: 0.001 }); K.nz(t + 0.04, 0.5, { ft: 'lowpass', f: 3500, f1: 600, gain: 0.12, a: 0.01 });
      for (let i = 0; i < 6; i++) K.click(t + 0.08 + K.rng() * 0.4, 500 + K.rng() * 1500, 0.15); },
    Chaos(K, t, I) { const k = 0.7 + I * 0.4;
      K.osc(t, 0.8, { type: 'sawtooth', f: 900, f1: 70, gain: 0.2 * k, a: 0.005, crush: 5, lp: 4000, rv: 0.25 });
      K.osc(t, 0.7, { type: 'square', f: 110, f1: 330, gain: 0.1 * k, a: 0.01, fm: { r: 3.7, i: 6, i1: 0.5 }, dist: 0.9 });
      K.nz(t, 0.7, { ft: 'bandpass', f: 2500, f1: 500, q: 2, gain: 0.22 * k, a: 0.005, am: { r: 28, d: 0.9 }, crush: 6, rv: 0.2 });
      for (let i = 0; i < 5; i++) K.osc(t + K.rng() * 0.6, 0.12, { f: 200 + K.rng() * 2500, f1: 100 + K.rng() * 2500, type: 'square', gain: 0.07, a: 0.002, crush: 8 }); },
    Order(K, t, I) { const k = 0.7 + I * 0.4;
      K.churchBell(t, 392, 2.6, 0.2 * k, 0.65); K.bell(t + 0.01, 1568, 1.2, 0.04, 0.6);
      [392, 494, 587].forEach((f, i) => K.osc(t + 0.05 + i * 0.03, 1.6, { f, gain: 0.04, a: 0.2, r: 1.0, lp: 1500, rv: 0.6 }));
      K.nz(t, 0.05, { ft: 'bandpass', f: 3000, q: 1, gain: 0.1, a: 0.001 }); }
  };
  const dm = d => DOM.indexOf(d) >= 0 ? d : 'Mind';
  function tint(K, t, D, I) { // kurze Domaenen-Faerbung (fuer Einschlag/Spielen)
    switch (D) {
      case 'Fury': K.nz(t, 0.35, { ft: 'bandpass', f: 600, f1: 2800, q: 1.2, gain: 0.1, a: 0.05, rv: 0.25 }); for (let i = 0; i < 4; i++) K.nz(t + K.rng() * 0.3, 0.02, { ft: 'highpass', f: 3000, gain: 0.08, a: 0.001 }); break;
      case 'Calm': K.bell(t, 3136, 0.5, 0.05, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5]]); K.bell(t + 0.04, 4186, 0.4, 0.035, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5]]); K.nz(t, 0.08, { ft: 'highpass', f: 6500, gain: 0.07, a: 0.001 }); break;
      case 'Mind': [0, 1, 2, 3].forEach(i => K.osc(t + i * 0.05, 0.6, { f: mf(76 + PENT[i]), gain: 0.04, a: 0.003, fm: { r: 2.01, i: 1, i1: 0.1 }, rv: 0.6 })); break;
      case 'Body': K.thud(t, 70, 0.4, 0.3 + I * 0.2); K.nz(t, 0.2, { color: 'brown', ft: 'lowpass', f: 500, gain: 0.2, a: 0.004 }); break;
      case 'Chaos': K.osc(t, 0.3, { type: 'sawtooth', f: 800, f1: 90, gain: 0.08, a: 0.003, crush: 5, lp: 3000 }); K.nz(t, 0.25, { ft: 'bandpass', f: 2200, q: 2, gain: 0.1, a: 0.003, am: { r: 30, d: 0.9 }, crush: 6 }); break;
      case 'Order': K.churchBell(t, 523, 1.4, 0.09, 0.6); break;
      default: break;
    }
  }
  const SFX = {
    // Critters (src/critters.js): kleine, weiche Stimmen auf der Pentatonik der Musik (A-Moll), nie schrill (Gain klein, Tiefpass)
    critter_squeak(K, t, I) { const f = [440, 523, 587, 659, 784][Math.floor(K.rng() * 5)] * 2 * (0.9 + I * 0.2);
      K.osc(t, 0.09, { f: f, f1: f * 1.5, gain: 0.07, a: 0.006, lp: 3600, vib: { r: 40, d: 30 }, rv: 0.25 }); K.osc(t + 0.1, 0.12, { f: f * 1.5, f1: f * 1.05, gain: 0.05, a: 0.006, lp: 3200, rv: 0.3 }); },
    critter_chirp(K, t, I) { const f = [659, 784, 880, 988][Math.floor(K.rng() * 4)] * 2;
      for (let i = 0; i < 3; i++) K.osc(t + i * 0.075, 0.06, { f: f * (1 + i * 0.12), f1: f * (1.25 + i * 0.12), gain: 0.045, a: 0.004, lp: 4200, fm: { r: 2, i: 0.3, i1: 0.05 }, rv: 0.3 }); },
    critter_whirr(K, t) { K.osc(t, 0.3, { type: 'triangle', f: 180, f1: 420, gain: 0.04, a: 0.03, lp: 1500, am: { r: 38, d: 0.5 }, rv: 0.2 }); K.osc(t + 0.28, 0.1, { f: 880, f1: 1320, gain: 0.04, a: 0.004, lp: 3000, rv: 0.3 }); },
    critter_purr(K, t, I, D, o) { const p = (o && o.pitch) || 1; K.osc(t, 0.55, { type: 'triangle', f: 62 * p, gain: 0.07, a: 0.08, r: 0.2, lp: 420, am: { r: 24, d: 0.6 }, rv: 0.1 }); K.osc(t, 0.55, { f: 124 * p, gain: 0.025, a: 0.1, r: 0.2, lp: 500, am: { r: 24, d: 0.7 } }); },
    critter_mew(K, t, I) { const f = [660, 720, 784][Math.floor(K.rng() * 3)] * (0.95 + I * 0.15);
      K.osc(t, 0.16, { f: f, f1: f * 1.45, gain: 0.05, a: 0.02, lp: 3200, vib: { r: 7, d: 10 }, rv: 0.3 }); K.osc(t + 0.15, 0.22, { f: f * 1.45, f1: f * 0.85, gain: 0.045, a: 0.01, r: 0.1, lp: 2800, vib: { r: 6, d: 14 }, rv: 0.3 }); },
    critter_yip(K, t, I) { const f = [392, 440, 494][Math.floor(K.rng() * 3)] * (0.95 + I * 0.15);
      for (let i = 0; i < 2; i++) { K.osc(t + i * 0.13, 0.09, { type: 'triangle', f: f * 1.1, f1: f * 1.7, gain: 0.07, a: 0.006, lp: 2600, rv: 0.2 }); K.osc(t + i * 0.13 + 0.05, 0.06, { f: f * 3, f1: f * 2.2, gain: 0.02, a: 0.004, lp: 3600, rv: 0.2 }); } },
    critter_notice(K, t) { K.osc(t, 0.07, { f: 880, f1: 940, gain: 0.05, a: 0.004, lp: 4000, rv: 0.3 }); K.osc(t + 0.08, 0.14, { f: 1175, f1: 1210, gain: 0.05, a: 0.004, lp: 4200, rv: 0.4 }); },
    critter_love(K, t) { [1047, 1319, 1568, 2093].forEach((f, i) => K.osc(t + i * 0.06, 0.28, { f: f, f1: f * 1.01, gain: 0.03, a: 0.01, r: 0.18, lp: 5200, rv: 0.55 })); K.osc(t, 0.5, { type: 'triangle', f: 70, gain: 0.05, a: 0.1, r: 0.25, lp: 400, am: { r: 22, d: 0.5 } }); },
    critter_munch(K, t) { for (let i = 0; i < 2; i++) { K.nz(t + i * 0.11, 0.07, { color: 'brown', ft: 'bandpass', f: 900 + i * 300, q: 1.4, gain: 0.22, a: 0.004 }); K.osc(t + i * 0.11, 0.06, { f: 210, f1: 130, gain: 0.05, a: 0.003, lp: 700 }); } },
    critter_yawn(K, t) { K.osc(t, 0.7, { f: 300, f1: 170, gain: 0.04, a: 0.18, r: 0.3, lp: 1100, vib: { r: 5, d: 8 }, rv: 0.2 }); },
    critter_sad(K, t) { [520, 440].forEach((f, i) => K.osc(t + i * 0.22, 0.34, { f: f, f1: f * 0.93, gain: 0.04, a: 0.03, lp: 1800, vib: { r: 5, d: 6 }, rv: 0.3 })); },
    critter_thud(K, t, I) { K.thud(t, 90, 0.16, 0.14 + I * 0.1, { lp: 260 }); K.osc(t, 0.08, { f: 520, f1: 330, gain: 0.025, a: 0.003, lp: 1500 }); },
    critter_blub(K, t) { K.osc(t, 0.16, { f: 150, f1: 240, gain: 0.07, a: 0.01, lp: 900, rv: 0.2 }); K.osc(t + 0.12, 0.14, { f: 190, f1: 110, gain: 0.06, a: 0.01, lp: 800, rv: 0.2 }); },
    critter_boop(K, t, I) { const f = 300 + I * 90; K.osc(t, 0.09, { f: f, f1: f * 1.5, gain: 0.05, a: 0.004, lp: 1400, rv: 0.15 }); K.osc(t + 0.05, 0.1, { f: f * 1.25, f1: f * 0.8, gain: 0.03, a: 0.004, lp: 1600, rv: 0.2 }); },
    critter_sniff(K, t) { for (let i = 0; i < 3; i++) K.nz(t + i * 0.08, 0.05, { color: 'white', ft: 'bandpass', f: 2600 + i * 400, q: 1.2, gain: 0.05, a: 0.006 }); },
    critter_pad(K, t, I) { K.nz(t, 0.04, { color: 'brown', ft: 'lowpass', f: 700, q: 0.7, gain: 0.05 + I * 0.04, a: 0.004 }); },
    // Spielzeug (src/toys.js): Muenzen klirren / klingeln, Chips klacken, Wuerfel rasselt, Glocke, Ball, Feder
    toy_coin(K, t, I) { const f = 2300 + I * 1300 + K.rng() * 300; K.bell(t, f, 0.45, 0.05, 0.4, [[1, 1, 1], [2.32, 0.45, 0.5], [4.1, 0.2, 0.3]]); K.bell(t + 0.012, f * 1.5, 0.3, 0.03, 0.4, [[1, 1, 1], [2.76, 0.3, 0.4]]); K.nz(t, 0.02, { color: 'white', ft: 'highpass', f: 4000, gain: 0.05, a: 0.001 }); },
    toy_coinring(K, t, I) { const f = 1700 + I * 2600; K.bell(t, f, 0.22, 0.035, 0.4, [[1, 1, 1], [2.32, 0.35, 0.5]]); },
    toy_chip(K, t, I) { K.nz(t, 0.035, { color: 'white', ft: 'bandpass', f: 2600 + K.rng() * 600, q: 2.2, gain: 0.1 + I * 0.08, a: 0.001 }); K.osc(t, 0.05, { f: 1500, f1: 800, gain: 0.04, a: 0.001, lp: 3500 }); K.osc(t + 0.01, 0.04, { f: 3100, f1: 2400, gain: 0.02, a: 0.001, lp: 5000 }); },
    toy_die(K, t, I) { for (let i = 0; i < 2; i++) { K.nz(t + i * 0.012, 0.025, { color: 'brown', ft: 'bandpass', f: 1100 + K.rng() * 900, q: 1.6, gain: 0.13 + I * 0.1, a: 0.001 }); } K.osc(t, 0.06, { f: 420 + K.rng() * 120, f1: 220, gain: 0.05, a: 0.001, lp: 1600 }); },
    toy_bell(K, t, I) { const f = 1568; K.bell(t, f, 1.7, 0.07 + I * 0.03, 0.6, [[1, 1, 1], [2.76, 0.5, 0.6], [5.4, 0.25, 0.4], [8.9, 0.1, 0.2]]); K.bell(t + 0.015, f * 1.335, 1.4, 0.04, 0.6, [[1, 1, 1], [2.76, 0.4, 0.5]]); },
    toy_ball(K, t, I) { K.osc(t, 0.11, { f: 340 + I * 80, f1: 130, gain: 0.08, a: 0.002, lp: 1000, rv: 0.1 }); K.nz(t, 0.02, { color: 'brown', ft: 'lowpass', f: 900, gain: 0.05, a: 0.001 }); },
    toy_feather(K, t) { K.nz(t, 0.18, { color: 'white', ft: 'bandpass', f: 3800, f1: 2200, q: 0.9, gain: 0.03, a: 0.05, r: 0.1 }); },
    toy_pop(K, t) { K.osc(t, 0.1, { f: 520, f1: 980, gain: 0.05, a: 0.004, lp: 3000, rv: 0.3 }); K.osc(t + 0.06, 0.12, { f: 880, f1: 1320, gain: 0.04, a: 0.004, lp: 3500, rv: 0.4 }); },
    critter_cheer(K, t) { [523, 659, 784, 1047].forEach((f, i) => K.osc(t + i * 0.07, 0.16, { f: f, f1: f * 1.02, gain: 0.04, a: 0.006, lp: 3600, rv: 0.4 })); },
    click(K, t) { K.nz(t, 0.035, { ft: 'bandpass', f: 2600, q: 2.5, gain: 0.16, a: 0.001 }); K.osc(t, 0.04, { f: 900, f1: 560, gain: 0.07, a: 0.002, lp: 2000 }); },
    hover(K, t) { K.nz(t, 0.025, { ft: 'highpass', f: 5200, gain: 0.04, a: 0.002 }); K.osc(t, 0.03, { f: 1900, gain: 0.015, a: 0.002 }); },
    error(K, t) { K.osc(t, 0.28, { type: 'sawtooth', f: 118, gain: 0.16, a: 0.005, lp: 500, dist: 0.7, am: { r: 22, d: 0.4 } }); K.osc(t, 0.28, { type: 'sawtooth', f: 124, gain: 0.12, a: 0.005, lp: 500, dist: 0.7 }); K.thud(t + 0.12, 150, 0.2, 0.2, { type: 'triangle' }); },
    draw(K, t) { K.nz(t, 0.17, { color: 'pink', ft: 'bandpass', f: 1700, f1: 5200, fd: 0.16, q: 1.1, gain: 0.5, a: 0.035, am: { r: 70, d: 0.5 } }); K.nz(t + 0.05, 0.09, { ft: 'highpass', f: 5000, gain: 0.1, a: 0.01 }); K.osc(t + 0.12, 0.06, { f: 250, f1: 140, gain: 0.07, a: 0.003 }); },
    hand(K, t) { K.nz(t, 0.07, { color: 'pink', ft: 'bandpass', f: 3200, q: 1.5, gain: 0.35, a: 0.004 }); K.osc(t, 0.08, { f: 420, f1: 250, gain: 0.09, a: 0.002, lp: 1200 }); K.nz(t + 0.045, 0.04, { ft: 'highpass', f: 6000, gain: 0.06, a: 0.002 }); },
    play(K, t, I, D) { const k = 0.8 + I * 0.4;
      K.thud(t, 115, 0.5, 0.55 * k, { dist: 0.4, rv: 0.25 }); K.nz(t, 0.32, { color: 'brown', ft: 'lowpass', f: 900, f1: 120, gain: 0.35 * k, a: 0.003 }); K.nz(t, 0.05, { ft: 'bandpass', f: 2300, q: 1.2, gain: 0.3, a: 0.001 });
      tint(K, t + 0.05, D, I); },
    unit(K, t, I, D) { const k = 0.75 + I * 0.45;
      K.thud(t, 95, 0.7, 0.7 * k, { dist: 0.55, rv: 0.3 }); K.osc(t, 0.5, { f: 42, f1: 28, gain: 0.45 * k, a: 0.005 });
      K.nz(t, 0.5, { color: 'brown', ft: 'lowpass', f: 650, f1: 100, gain: 0.5 * k, a: 0.003, rv: 0.15 });
      K.nz(t, 0.05, { ft: 'bandpass', f: 1800, q: 1, gain: 0.35, a: 0.001 });
      [1800, 2900, 4300].forEach((f, i) => K.osc(t + 0.01 + i * 0.012, 0.16 + I * 0.1, { f, gain: 0.04, a: 0.001, rv: 0.2 }));   // Ruestungs-Klirren
      K.nz(t + 0.03, 0.4, { color: 'pink', ft: 'highpass', f: 2500, f1: 800, gain: 0.07, a: 0.02, rv: 0.3 });
      if (D) tint(K, t + 0.06, D, I * 0.5); },
    spell(K, t, I, D) { spellFx[dm(D)](K, t, I); },
    projectile(K, t, I, D, o, P) {
      const d = 0.42; K.nz(t, d, { ft: 'bandpass', f: 500, f1: 2800, fd: d, q: 1.6, gain: 0.28, a: 0.12, rv: 0.2 }); K.osc(t, d, { f: 700, f1: 1500, gain: 0.04, a: 0.1, rv: 0.2 });
      K.osc(t, d, { type: 'sawtooth', f: 120, f1: 260, gain: 0.07, a: 0.1, lp: 600 }); if (D) tint(K, t, D, 0);
      if (P && o.pan1 != null) { P.pan.setValueAtTime(clamp(o.pan || 0, -1, 1), t); P.pan.linearRampToValueAtTime(clamp(o.pan1, -1, 1), t + d); } },
    impact(K, t, I, D) { const k = 0.6 + I * 0.7;
      K.thud(t, 150, 0.4, 0.55 * k, { dist: 0.3, rv: 0.2 }); K.nz(t, 0.12, { ft: 'bandpass', f: 1600, f1: 500, q: 0.8, gain: 0.4 * k, a: 0.001 }); K.nz(t, 0.35, { color: 'brown', ft: 'lowpass', f: 700, f1: 120, gain: 0.3 * k, a: 0.003, rv: 0.2 });
      K.nz(t + 0.02, 0.3, { ft: 'highpass', f: 3000, gain: 0.07, a: 0.004, rv: 0.4 }); if (D) tint(K, t, D, I); },
    clash(K, t, I) { const k = 0.75 + I * 0.35, b = 1100 + K.rng() * 500;
      K.nz(t, 0.025, { ft: 'highpass', f: 3500, gain: 0.5 * k, a: 0.001 });
      [[1, 1, 0.55], [1.51, 0.6, 0.4], [2.07, 0.5, 0.35], [2.98, 0.35, 0.28], [4.12, 0.22, 0.2], [5.3, 0.14, 0.14]].forEach(p => K.osc(t, p[2], { f: b * p[0], gain: 0.1 * k * p[1], a: 0.001, rv: 0.3 }));
      K.nz(t, 0.28, { ft: 'bandpass', f: 2500, f1: 7800, q: 1.5, gain: 0.12 * k, a: 0.01, rv: 0.2 }); K.thud(t, 210, 0.12, 0.25 * k);
      K.nz(t + 0.002, 0.07, { ft: 'bandpass', f: 4500, q: 6, gain: 0.25 * k, a: 0.001, rv: 0.2 }); },
    block(K, t, I) { const k = 0.75 + I * 0.4;
      K.thud(t, 190, 0.3, 0.6 * k, { dist: 0.35, rv: 0.2 }); K.nz(t, 0.09, { ft: 'bandpass', f: 900, q: 0.9, gain: 0.45 * k, a: 0.001 });
      [[1, 1, 0.45], [2.4, 0.5, 0.35], [3.9, 0.3, 0.25]].forEach(p => K.osc(t, p[2], { f: 640 * p[0], gain: 0.1 * k * p[1], a: 0.001, rv: 0.3 }));
      K.nz(t, 0.03, { ft: 'highpass', f: 4000, gain: 0.2, a: 0.001 }); },
    damage(K, t, I) { const k = 0.6 + I * 0.7;
      K.thud(t, 130, 0.35, 0.6 * k, { dist: 0.45, rv: 0.15 }); K.nz(t, 0.12, { ft: 'bandpass', f: 1900, f1: 450, q: 0.6, gain: 0.45 * k, a: 0.001 }); K.nz(t + 0.02, 0.22, { ft: 'lowpass', f: 900, gain: 0.3 * k, a: 0.004, rv: 0.1 });
      if (I > 0.55) { K.osc(t, 0.7, { f: 60, f1: 32, gain: 0.5 * I, a: 0.004, rv: 0.3 }); K.nz(t, 0.03, { ft: 'highpass', f: 2500, gain: 0.35, a: 0.001 }); K.bell(t, 1700, 0.35, 0.04 * I, 0.3, [[1, 1, 1], [2.4, 0.4, 0.5]]); } },
    heal(K, t, I) { const k = 0.8 + I * 0.4;
      [0, 4, 7, 11, 14, 16].forEach((s, i) => { K.osc(t + i * 0.075, 0.9, { f: mf(72 + s), gain: 0.07 * k, a: 0.01, rv: 0.55 }); K.osc(t + i * 0.075, 0.6, { f: mf(84 + s), gain: 0.02 * k, a: 0.005, rv: 0.6 }); });
      K.osc(t, 1.3, { type: 'triangle', f: 261.6, gain: 0.08, a: 0.25, r: 0.7, lp: 900, rv: 0.5 }); K.osc(t, 1.3, { type: 'triangle', f: 329.6, gain: 0.05, a: 0.3, r: 0.7, lp: 900, rv: 0.5 });
      K.nz(t + 0.1, 0.9, { ft: 'highpass', f: 6500, gain: 0.04, a: 0.4, rv: 0.5 }); },
    death(K, t, I) { const k = 0.8 + I * 0.4;
      K.nz(t, 0.95, { ft: 'bandpass', f: 4200, f1: 180, fd: 0.9, q: 1.8, gain: 0.35 * k, a: 0.02, am: { r: 16, d: 0.6 }, rv: 0.3 });
      K.osc(t, 0.9, { type: 'sawtooth', f: 330, f1: 48, gain: 0.12 * k, a: 0.03, lp: 700, lp1: 120, rv: 0.3 }); K.osc(t, 0.9, { f: 140, f1: 32, gain: 0.35 * k, a: 0.02, rv: 0.2 });
      for (let i = 0; i < 12; i++) { const tt = t + i * 0.05 + K.rng() * 0.03; K.osc(tt, 0.2, { f: 2600 - i * 150 + K.rng() * 300, f1: 400, gain: 0.04, a: 0.002, rv: 0.4 }); }
      K.nz(t, 0.06, { ft: 'bandpass', f: 1200, q: 1, gain: 0.3, a: 0.001 }); },
    equip(K, t, I) {
      K.nz(t, 0.02, { ft: 'highpass', f: 3500, gain: 0.35, a: 0.001 }); [[2200, 0.3], [5500, 0.2], [3400, 0.25]].forEach((p, i) => K.osc(t, p[1] + 0.1, { f: p[0], gain: 0.07, a: 0.001, rv: 0.25 }));
      K.thud(t + 0.005, 320, 0.08, 0.3, { type: 'triangle' }); K.nz(t + 0.001, 0.05, { ft: 'bandpass', f: 1400, q: 3, gain: 0.3, a: 0.001 });
      K.nz(t + 0.1, 0.02, { ft: 'highpass', f: 4000, gain: 0.25, a: 0.001 }); K.osc(t + 0.1, 0.18, { f: 3100, gain: 0.05, a: 0.001, rv: 0.2 }); K.thud(t + 0.1, 280, 0.07, 0.15, { type: 'triangle' }); },
    rune_channel(K, t, I, D) { const f = DOMF[D] || 880;
      K.osc(t, 0.28, { f: f * 0.5, f1: f, gain: 0.06, a: 0.02, lp: 3000, rv: 0.4 }); K.bell(t + 0.12, f * 2, 0.9, 0.07, 0.55, [[1, 1, 1], [2.76, 0.3, 0.5], [4.2, 0.12, 0.3]]);
      K.nz(t, 0.35, { ft: 'bandpass', f: 1500, f1: 6000, q: 2.5, gain: 0.07, a: 0.1, rv: 0.4 }); K.osc(t, 0.45, { f: 110, f1: 220, gain: 0.12, a: 0.08, lp: 500 }); },
    rune_exhaust(K, t, I, D) { const f = DOMF[D] || 880;
      K.osc(t, 0.3, { f: f * 1.2, f1: f * 0.4, gain: 0.07, a: 0.004, lp: 2400, rv: 0.3 }); K.nz(t, 0.18, { ft: 'lowpass', f: 3000, f1: 400, gain: 0.07, a: 0.004 }); K.click(t, 1800, 0.15); K.osc(t, 0.1, { f: 160, f1: 90, gain: 0.1, a: 0.002 }); },
    rune_recycle(K, t, I, D) { const f = DOMF[D] || 880;
      K.osc(t, 0.22, { f: f * 0.5, f1: f, gain: 0.06, a: 0.01, rv: 0.4 }); K.osc(t + 0.2, 0.25, { f: f * 1.5, f1: f * 0.75, gain: 0.05, a: 0.01, rv: 0.4 });
      K.nz(t, 0.5, { ft: 'bandpass', f: 900, f1: 3400, fd: 0.25, q: 3, gain: 0.08, a: 0.06, am: { r: 14, d: 0.5 }, rv: 0.3 }); K.bell(t + 0.3, f * 2, 0.6, 0.05, 0.5, [[1, 1, 1], [2.76, 0.3, 0.5]]); },
    chain_add(K, t, I) { const sh = Math.round(clamp(I, 0, 1) * 7), f = 560 * Math.pow(2, sh / 12);
      K.thud(t, 200, 0.2, 0.32, { type: 'triangle', rv: 0.15 }); K.nz(t, 0.03, { ft: 'highpass', f: 3500, gain: 0.2, a: 0.001 }); K.bell(t + 0.02, f, 0.7, 0.09, 0.4, [[1, 1, 1], [2.4, 0.4, 0.5], [5.2, 0.14, 0.3]]);
      K.nz(t, 0.22, { ft: 'bandpass', f: 500, f1: 2400, q: 1.5, gain: 0.07, a: 0.06 }); },
    chain_resolve(K, t, I) {
      K.nz(t, 0.36, { ft: 'bandpass', f: 4000, f1: 500, q: 1.2, gain: 0.2, a: 0.04, rv: 0.3 }); K.bell(t + 0.07, 880, 0.9, 0.08, 0.5); K.bell(t + 0.2, 660, 1.0, 0.07, 0.5, [[1, 1, 1], [2.76, 0.28, 0.5]]); K.thud(t + 0.03, 150, 0.2, 0.25); },
    trigger(K, t, I, D) { K.churchBell(t, 440, 2.4, 0.2, 0.6); K.thud(t, 110, 0.35, 0.3); K.nz(t, 0.04, { ft: 'bandpass', f: 2500, q: 1, gain: 0.15, a: 0.001 }); if (D) tint(K, t + 0.05, D, 0); },
    conquer(K, t, I) {
      K.horn(t, 1.5, 146.8, 0.12, 0.5, 0.12); K.horn(t + 0.5, 1.4, 196, 0.12, 0.5, 0.1); K.horn(t + 0.5, 1.4, 293.7, 0.06, 0.5, 0.1);
      K.timp(t, 0.5, 90, 0.4); K.timp(t + 0.5, 0.45, 100, 0.4); K.taiko(t + 0.5, 0.35); K.nz(t + 0.5, 0.9, { ft: 'bandpass', f: 800, f1: 3000, q: 1, gain: 0.06, a: 0.05, rv: 0.4 });
      K.nz(t + 0.5, 0.05, { ft: 'highpass', f: 3500, gain: 0.15, a: 0.001 }); },
    hold(K, t) { K.horn(t, 1.0, 130.8, 0.1, 0.5, 0.08); K.horn(t, 1.0, 196, 0.07, 0.5, 0.08); K.timp(t, 0.4, 85, 0.4); K.nz(t, 0.06, { ft: 'bandpass', f: 1200, q: 2, gain: 0.15, a: 0.001 }); K.bell(t + 0.05, 330, 1.4, 0.05, 0.5); },
    score(K, t, I) { // kurze Fanfare
      const seq = [[72, 0], [76, 0.09], [79, 0.18], [84, 0.28]];
      seq.forEach((s, i) => K.brass(t + s[1], i === 3 ? 0.9 : 0.14, mf(s[0] - 12), i === 3 ? 0.11 : 0.09, 0.4));
      seq.forEach((s, i) => K.bell(t + s[1], mf(s[0] + 12), 1.0, 0.04, 0.5, [[1, 1, 1], [2.76, 0.25, 0.5]]));
      K.timp(t, 0.45, 100, 0.4); K.timp(t + 0.28, 0.5, 110, 0.4); K.nz(t + 0.28, 0.5, { ft: 'highpass', f: 5000, gain: 0.05, a: 0.02, rv: 0.4 }); },
    turn(K, t) {
      K.nz(t, 0.5, { ft: 'bandpass', f: 400, f1: 3500, q: 1, gain: 0.1, a: 0.35, rv: 0.3 });   // Aufschwung vor dem Schlag
      const g = t + 0.5; K.gong(g, 196, 3.2, 0.2, 0.6); K.osc(g, 1.6, { f: 70, f1: 45, gain: 0.35, a: 0.005 }); K.nz(g, 0.06, { ft: 'bandpass', f: 1800, q: 0.8, gain: 0.25, a: 0.001 }); K.nz(g, 1.4, { ft: 'bandpass', f: 2800, q: 3, gain: 0.04, a: 0.02, rv: 0.5 }); },
    dice(K, t) { // Wuerfel rollen ueber Holz
      let tt = t, sp = 0.085, g = 0.5; K.nz(t, 0.75, { color: 'brown', ft: 'bandpass', f: 380, q: 0.7, gain: 0.25, a: 0.03, am: { r: 24, d: 0.7 } });
      for (let i = 0; i < 15; i++) { const f = 700 + K.rng() * 1900; K.nz(tt, 0.04, { ft: 'bandpass', f, q: 3, gain: g * 0.4, a: 0.001, rv: 0.1 }); K.osc(tt, 0.06, { f: 200 + K.rng() * 350, f1: 120, gain: g * 0.28, a: 0.001, lp: 900 }); tt += sp * (0.7 + K.rng() * 0.6); sp *= 0.84; g *= 0.93; }
      K.nz(tt, 0.05, { ft: 'bandpass', f: 1100, q: 2, gain: 0.35, a: 0.001 }); K.thud(tt, 260, 0.1, 0.25, { type: 'triangle' }); },
    battlefield(K, t, I) {
      K.thud(t, 72, 1.0, 0.7, { dist: 0.5, rv: 0.5 }); K.osc(t, 1.0, { f: 38, f1: 26, gain: 0.5, a: 0.006 }); K.nz(t, 0.8, { color: 'brown', ft: 'lowpass', f: 400, f1: 70, gain: 0.55, a: 0.004, rv: 0.4 });
      K.nz(t + 0.04, 0.9, { color: 'pink', ft: 'bandpass', f: 220, q: 5, gain: 0.07, a: 0.1, rv: 0.3 }); K.nz(t + 0.06, 0.7, { ft: 'highpass', f: 3000, f1: 1000, gain: 0.05, a: 0.03, rv: 0.5 });
      for (let i = 0; i < 6; i++) K.click(t + 0.12 + K.rng() * 0.5, 600 + K.rng() * 1400, 0.1); },
    move(K, t) { K.nz(t, 0.22, { color: 'pink', ft: 'bandpass', f: 350, f1: 1400, q: 0.7, gain: 0.3, a: 0.06 }); K.thud(t + 0.15, 110, 0.12, 0.14); K.nz(t + 0.15, 0.05, { ft: 'bandpass', f: 1000, q: 1, gain: 0.1, a: 0.002 }); },
    showdown(K, t) {
      K.osc(t, 0.95, { type: 'sawtooth', f: 73.4, gain: 0.09, a: 0.2, r: 0.4, lp: 250, lp1: 1000, rv: 0.4 }); K.osc(t, 0.95, { type: 'sawtooth', f: 110, det: 7, gain: 0.07, a: 0.22, r: 0.4, lp: 250, lp1: 1000, rv: 0.4 });
      K.nz(t, 0.9, { ft: 'bandpass', f: 300, f1: 2600, q: 1.2, gain: 0.12, a: 0.5, rv: 0.4 }); K.timp(t + 0.7, 0.55, 88, 0.45); K.nz(t + 0.7, 0.3, { ft: 'highpass', f: 4000, gain: 0.04, a: 0.01, rv: 0.4 }); },
    hide(K, t) { K.nz(t, 0.3, { ft: 'lowpass', f: 2600, f1: 220, q: 0.8, gain: 0.25, a: 0.04, rv: 0.3 }); K.thud(t + 0.12, 140, 0.18, 0.2); K.osc(t + 0.05, 0.45, { f: 220, f1: 110, gain: 0.05, a: 0.05, lp: 500, rv: 0.4 }); },
    victory(K, t) {
      const ch = [[60, 0], [64, 0], [67, 0]]; ch.forEach(n => { K.pad(t, 3.8, mf(n[0] - 12), 0.05, 0.6); });
      const mel = [[67, 0, 0.3], [72, 0.3, 0.3], [76, 0.6, 0.3], [79, 0.9, 0.5], [76, 1.4, 0.25], [79, 1.65, 0.25], [84, 1.9, 1.8]];
      mel.forEach(m => { K.brass(t + 0.15 + m[1], m[2], mf(m[0] - 12), 0.1, 0.45); K.brass(t + 0.15 + m[1], m[2], mf(m[0]), 0.045, 0.45); K.bell(t + 0.15 + m[1], mf(m[0] + 12), 1.4, 0.035, 0.6, [[1, 1, 1], [2.76, 0.25, 0.5]]); });
      for (let i = 0; i < 8; i++) K.timp(t + i * 0.075, 0.2 + i * 0.03, 92 + i * 2, 0.3);
      K.timp(t + 1.9, 0.6, 96, 0.5); K.taiko(t + 1.9, 0.4); K.nz(t + 1.9, 1.8, { ft: 'highpass', f: 5000, gain: 0.05, a: 0.1, rv: 0.5 });
      [84, 88, 91, 96].forEach((m, i) => K.harp(t + 2.2 + i * 0.1, mf(m), 0.06, 0.6)); },
    defeat(K, t) {
      [45, 52, 57, 60].forEach((m, i) => K.pad(t + i * 0.08, 3.4, mf(m), 0.045, 0.6));
      [[69, 0], [67, 0.55], [64, 1.1], [60, 1.7]].forEach(n => { K.horn(t + n[1], 1.2, mf(n[0] - 12), 0.07, 0.6, 0.18); K.bell(t + n[1], mf(n[0]), 1.8, 0.03, 0.7, [[1, 1, 1], [2.4, 0.3, 0.6]]); });
      K.timp(t, 0.5, 72, 0.5); K.gong(t + 1.7, 110, 3, 0.12, 0.7); K.osc(t + 1.7, 1.8, { f: 55, f1: 36, gain: 0.3, a: 0.01 }); }
  };
  const ALIAS = { chain: 'chain_add', resolve: 'chain_resolve', rune: 'rune_channel', channel: 'rune_channel', exhaust: 'rune_exhaust', recycle: 'rune_recycle', land: 'unit', cast: 'spell', hit: 'damage', die: 'death', lose: 'defeat', win: 'victory', gong: 'turn', fanfare: 'score', ui_click: 'click', ui_hover: 'hover', cardplay: 'play', draw_card: 'draw', to_hand: 'hand', bf: 'battlefield', roll: 'dice', capture: 'conquer', shield: 'block', sword: 'clash' };
  const GAP = { toy_coin: 70, toy_coinring: 90, toy_chip: 50, toy_die: 60, toy_bell: 350, toy_ball: 90, toy_feather: 300, toy_pop: 150, critter_squeak: 180, critter_chirp: 200, critter_whirr: 400, critter_cheer: 900, critter_purr: 420, critter_mew: 260, critter_yip: 260, critter_notice: 300, critter_love: 500, critter_munch: 160, critter_yawn: 1200, critter_sad: 1500, critter_thud: 120, critter_boop: 140, critter_sniff: 500, critter_pad: 110, critter_blub: 300, click: 40, hover: 60, draw: 70, hand: 60, unit: 90, play: 90, spell: 100, projectile: 80, impact: 60, clash: 60, block: 60, damage: 60, death: 100, rune_channel: 50, rune_exhaust: 50, rune_recycle: 50, chain_add: 100, chain_resolve: 100, move: 90, showdown: 400, score: 250, turn: 700, victory: 2500, defeat: 2500, error: 200, hide: 120, battlefield: 300, dice: 400, conquer: 600, hold: 600, trigger: 120, heal: 120, equip: 90 };
  const TRIM = { click: 3.2, hover: 3.5, hand: 3, rune_channel: 2, rune_exhaust: 2.8, rune_recycle: 2.4, projectile: 2.2, chain_add: 2, chain_resolve: 1.6, dice: 1.7, clash: 1.7, spell: 1.5, move: 1.8, hide: 1.6, block: 1.3, equip: 1.3, error: 1.6, heal: 1.4, draw: 1.2 };
  const PRIO = { victory: 3, defeat: 3, turn: 3, score: 3, conquer: 3, hold: 3, battlefield: 3, spell: 2, unit: 2, damage: 2, death: 2, play: 2 };

  /* ------------------------------------------------------------ Musik (Seed, Moods, Scheduler) */
  // Prozedurale Fallback-Musik: EIN Leitmotiv (THEME, 8 Takte, Frage/Antwort) wird je Stimmung anders erzaehlt
  // (Floete/Harfe, Horn-Fragment, Blech + Chor, Fanfare, gedehnt und gespiegelt als Klage). Harmonik: dorisch/Moll/mixolydisch
  // ueber i - bVII - IV - v; Schlagwerk mit festem Groove; Schichten bauen sich ueber einen 16-Takte-Zyklus auf.
  const SC = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11], lyd: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10] };
  const deg = (root, sc, d) => root + 12 * Math.floor(d / 7) + SC[sc][((d % 7) + 7) % 7];
  const PROG = [0, 6, 3, 4];   // i - bVII - IV - v (je cpb Takte)
  const MOODS = {
    lobby: { bpm: 66, root: 50, sc: 'dorian', prog: PROG, cpb: 2, fade: 3, bars: 16 },
    calm: { bpm: 62, root: 50, sc: 'dorian', prog: PROG, cpb: 2, fade: 3.5, bars: 16 },
    tension: { bpm: 84, root: 45, sc: 'minor', prog: PROG, cpb: 2, fade: 2.5, bars: 16 },
    combat: { bpm: 132, root: 40, sc: 'minor', prog: PROG, cpb: 2, fade: 1.6, bars: 16 },
    victory: { bpm: 100, root: 55, sc: 'mixo', prog: [0, 6, 3, 0], cpb: 2, fade: 0.9, bars: 16 },
    defeat: { bpm: 54, root: 45, sc: 'minor', prog: PROG, cpb: 4, fade: 1.6, bars: 16 }
  };
  // Leitmotiv: je Takt [Stufe, Startschlag, Dauer in Schlaegen]; Stufen relativ zur Tonleiter der Stimmung
  const THEME = [
    [[0, 0, 1.5], [2, 1.5, 0.5], [4, 2, 2]], [[3, 0, 1], [2, 1, 1], [0, 2, 2]],
    [[1, 0, 1.5], [3, 1.5, 0.5], [6, 2, 2]], [[5, 0, 1], [4, 1, 1], [3, 2, 2]],
    [[5, 0, 1.5], [7, 1.5, 0.5], [10, 2, 2]], [[9, 0, 1], [8, 1, 1], [7, 2, 2]],
    [[8, 0, 1.5], [6, 1.5, 0.5], [4, 2, 1], [6, 3, 1]], [[4, 0, 2], [5, 2, 1], [6, 3, 1]]
  ];
  const chordAt = (M, bar) => M.prog[Math.floor(bar / M.cpb) % M.prog.length];
  const chordN = (M, d, oct) => [0, 2, 4].map(i => deg(M.root, M.sc, d + i) + 12 * (oct || 0));
  // Leitmotiv spielen: o {oct, inv, stretch, from, to}; voice(t, dauer, midi)
  function themeBar(M, bar, t0, spb, o, voice) {
    const sc = o.stretch || 1, bi = Math.floor(bar / sc) % 8, ph = (bar % sc) * 4;
    THEME[bi].forEach(n => {
      const s = n[1] * sc; if (s < ph || s >= ph + 4) return;
      const d = o.inv ? 8 - n[0] : n[0];
      voice(t0 + (s - ph) * spb, n[2] * sc * spb, deg(M.root + (o.oct || 0), M.sc, d));
    });
  }
  // Stimmen fuer die Musik (eigene Bausteine; lowpass-Huellkurve statt Tonhoehen-Glide)
  function voices(K) {
    const V = {};
    V.flute = (t, d, m, g) => { const f = mf(m); K.osc(t, d, { type: 'triangle', f, gain: g, a: 0.07, r: Math.min(0.3, d * 0.4), lp: 3600, vib: { r: 5.1, d: 9 }, rv: 0.55 }); K.nz(t, Math.min(d, 0.4), { ft: 'bandpass', f: f * 2, q: 4, gain: g * 0.12, a: 0.05, rv: 0.5 }); };
    V.harp = (t, d, m, g) => K.harp(t, mf(m), g, 0.6);
    V.bell = (t, d, m, g) => K.bell(t, mf(m + 12), 2.2, g * 0.5, 0.65, [[1, 1, 1], [2.76, 0.22, 0.5], [5.4, 0.08, 0.3]]);
    V.horn = (t, d, m, g) => [-5, 5].forEach(x => K.osc(t, d, { type: 'sawtooth', f: mf(m), det: x, gain: g, a: 0.12, r: Math.min(0.5, d * 0.4), lp: mf(m) * 1.5, lp1: Math.min(mf(m) * 5, 3200), lq: 0.9, vib: { r: 5, d: 7 }, rv: 0.5 }));
    V.brass = (t, d, m, g) => [-6, 6].forEach(x => K.osc(t, d, { type: 'sawtooth', f: mf(m), det: x, gain: g, a: 0.05, r: Math.min(0.3, d * 0.4), lp: mf(m) * 1.7, lp1: Math.min(mf(m) * 7, 4600), lq: 1.0, rv: 0.4 }));
    V.choir = (t, d, m, g) => [-9, 0, 9].forEach(x => K.osc(t, d, { type: 'sawtooth', f: mf(m), det: x, gain: g, a: Math.min(0.7, d * 0.4), r: Math.min(0.9, d * 0.4), hp: 260, lp: 1250, lq: 2.2, vib: { r: 4.8, d: 8 }, rv: 0.7 }));
    V.cello = (t, d, m, g) => K.osc(t, d, { type: 'sawtooth', f: mf(m), gain: g, a: 0.012, r: Math.min(0.12, d * 0.4), lp: mf(m) * 5, lp1: mf(m) * 1.8, lq: 0.8, rv: 0.2 });
    V.snare = (t, g) => { K.nz(t, 0.16, { ft: 'bandpass', f: 1900, q: 0.7, gain: g, a: 0.001, rv: 0.25 }); K.osc(t, 0.1, { f: 200, f1: 150, gain: g * 0.6, a: 0.001 }); };
    V.roll = (t, d, g0, g1, n) => { for (let i = 0; i < n; i++) K.timp(t + d * i / n, g0 + (g1 - g0) * i / (n - 1), 80 + i * 1.5, 0.3); };
    return V;
  }
  const vcache = new WeakMap();
  const VC = K => vcache.get(K) || (vcache.set(K, voices(K)), vcache.get(K));
  // Ein Takt (4/4) einer Stimmung; rng deterministisch je (Seed, Stimmung, Takt%16)
  const BAR = {
    calm(K, M, bar, t0, spb, r) {
      const V = VC(K), ch = chordAt(M, bar), ns = chordN(M, ch, 0), cyc = bar % 16, A = cyc < 8, lob = M === MOODS.lobby;
      if (bar % 2 === 0) { const dur = spb * 8.4; K.osc(t0, dur, { f: mf(ns[0] - 12), gain: 0.07, a: 1.5, r: 1.5, rv: 0.2 }); [0, 1, 2].forEach(i => K.pad(t0, dur, mf(ns[i] + (i ? 12 : 0)), 0.04)); }
      const arp = [0, 1, 2, 1, 0, 2, 1, 2];   // Harfen-Arpeggio (fest, nicht zufaellig)
      for (let i = 0; i < 8; i++) { if (A && cyc < 8 && i % 2) continue; K.harp(t0 + i * spb * 0.5, mf(ns[arp[i]] + 12 * (1 + (i > 3 ? 1 : 0))), (i % 4 === 0 ? 0.06 : 0.04) + r() * 0.01, 0.6); }
      themeBar(M, cyc, t0, spb, { oct: 12 }, A ? (t, d, m) => V.flute(t, d, m, 0.085) : (t, d, m) => { V.harp(t, d, m + 12, 0.07); V.bell(t, d, m + 12, 0.04); });
      if (cyc >= 4 && cyc < 8) themeBar(M, cyc, t0, spb, { oct: 0 }, (t, d, m) => V.horn(t, d, m, 0.035));
      if (cyc === 0 || cyc === 8) { K.timp(t0, 0.18, 82, 0.6); if (lob) V.choir(t0, spb * 8, ns[2] + 12, 0.025); }
      if (cyc % 4 === 0) K.bell(t0 + spb, mf(ns[2] + 36), 3, 0.025, 0.7, [[1, 1, 1], [2.76, 0.2, 0.5]]); },
    tension(K, M, bar, t0, spb, r) {
      const V = VC(K), ch = chordAt(M, bar), ns = chordN(M, ch, 0), cyc = bar % 16;
      if (bar % 2 === 0) { K.pad(t0, spb * 8.4, mf(ns[0]), 0.05); K.pad(t0, spb * 8.4, mf(ns[1]), 0.04); K.osc(t0, spb * 8.4, { f: mf(ns[0] - 12), gain: 0.08, a: 1, r: 1.2 }); }
      const g = [1, 0, 1, 1, 0, 1, 0, 1];   // Achtel-Ostinato mit Akzenten (Cello/Kontrabass)
      for (let i = 0; i < 8; i++) if (g[i]) V.cello(t0 + i * spb * 0.5, spb * 0.42, ns[0] + (i === 6 ? 7 : 0), i % 4 === 0 ? 0.075 : 0.045);
      K.timp(t0, 0.3, 80, 0.4); K.timp(t0 + spb * 0.5, 0.12, 84, 0.4); K.timp(t0 + spb * 2, 0.22, 80, 0.4); K.timp(t0 + spb * 2.5, 0.1, 84, 0.4);
      if (cyc < 4) themeBar(M, cyc, t0, spb, { oct: 12 }, (t, d, m) => V.horn(t, d * 1.1, m, 0.05));   // Leitmotiv nur als dunkles Horn-Fragment
      if (cyc >= 8 && cyc < 12) themeBar(M, cyc - 8, t0, spb, { oct: 24, inv: true }, (t, d, m) => V.bell(t, d, m, 0.05));
      if (cyc % 4 === 0) K.trem(t0, spb * 4, mf(ns[2] + 24), 0.025, 0.6); if (cyc % 4 === 2) K.trem(t0, spb * 4, mf(deg(M.root, M.sc, ch + 1) + 24), 0.02, 0.6);
      if (cyc % 4 === 3) K.nz(t0, spb * 4, { ft: 'bandpass', f: 300, f1: 3500, q: 1.5, gain: 0.05, a: spb * 3.5, rv: 0.4 });
      if (cyc === 15) { V.roll(t0 + spb * 2, spb * 2, 0.12, 0.34, 8); } },
    combat(K, M, bar, t0, spb, r) {
      const V = VC(K), ch = chordAt(M, bar), ns = chordN(M, ch, 0), cyc = bar % 16, e = spb * 0.5, s16 = spb * 0.25;
      const kick = [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1];
      for (let i = 0; i < 16; i++) { const tt = t0 + i * s16; if (kick[i]) K.taiko(tt, i === 0 ? 0.55 : i === 12 ? 0.4 : 0.26); if (i % 4 === 0 && i) K.timp(tt, 0.14, 78, 0.3); }
      V.snare(t0 + spb, 0.2); V.snare(t0 + spb * 3, 0.24); if (cyc % 2 === 1) V.snare(t0 + spb * 3.75, 0.1);
      for (let i = 0; i < 8; i++) { const rt = ns[0] + (i === 3 || i === 6 ? 7 : 0); K.pluckLow(t0 + i * e, e * 0.85, mf(rt), i % 4 === 0 ? 0.11 : 0.07); if (cyc >= 4) V.cello(t0 + i * e, e * 0.8, rt + 12, 0.05); }
      if (cyc < 8) themeBar(M, cyc, t0, spb, { oct: 12 }, (t, d, m) => { V.brass(t, d, m, 0.085); V.brass(t, d, m - 12, 0.05); });
      else { if (bar % 2 === 0) { V.choir(t0, spb * 8, ns[0] + 12, 0.03); V.choir(t0, spb * 8, ns[2] + 12, 0.025); } V.brass(t0, spb * 1.5, ns[0] + 12, 0.09); V.brass(t0 + spb * 2.5, spb * 1.2, ns[2] + 12, 0.075); if (cyc >= 12) themeBar(M, cyc - 8, t0, spb, { oct: 24 }, (t, d, m) => V.horn(t, d, m, 0.05)); }
      if (cyc % 4 === 3) V.roll(t0 + spb * 3, spb, 0.1, 0.3, 4);
      if (cyc === 15) { K.nz(t0, spb * 4, { ft: 'bandpass', f: 400, f1: 6000, q: 1, gain: 0.07, a: spb * 3.8, rv: 0.3 }); V.roll(t0 + spb * 2, spb * 2, 0.12, 0.4, 12); }
      if (cyc === 0) K.nz(t0, 0.9, { ft: 'highpass', f: 5000, gain: 0.06, a: 0.01, rv: 0.5 });
      for (let i = 0; i < 4; i++) if (r() < 0.4) K.bell(t0 + i * spb + e, mf(ns[Math.floor(r() * 3)] + 36), 1.2, 0.016, 0.6); },
    victory(K, M, bar, t0, spb, r) {
      const V = VC(K), ch = chordAt(M, bar), ns = chordN(M, ch, 0), cyc = bar % 16, A = cyc < 8;
      if (bar % 2 === 0) { [0, 1, 2].forEach(i => K.pad(t0, spb * 8.4, mf(ns[i] + (i ? 0 : 0)), 0.045)); K.osc(t0, spb * 8.4, { f: mf(ns[0] - 12), gain: 0.07, a: 0.8, r: 1.2 }); }
      themeBar(M, cyc, t0, spb, { oct: A ? 12 : 24 }, (t, d, m) => { V.brass(t, d, m, 0.09); V.brass(t, d, m - 12, 0.05); V.bell(t, d, m + 12, 0.03); if (!A) V.harp(t, d, m + 12, 0.05); });
      K.timp(t0, 0.3, 92, 0.4); K.timp(t0 + spb * 2, 0.2, 96, 0.4); if (cyc % 2 === 1) K.timp(t0 + spb * 3.5, 0.18, 100, 0.4);
      if (!A) for (let i = 0; i < 8; i++) K.harp(t0 + i * spb * 0.5, mf(ns[[0, 1, 2, 1, 2, 1, 0, 1][i]] + 12 * (1 + (i > 3 ? 1 : 0))), 0.045, 0.6);
      if (cyc === 8) V.choir(t0, spb * 8, ns[2] + 12, 0.03);
      if (cyc % 4 === 0) K.bell(t0, mf(ns[2] + 36), 2.5, 0.028, 0.6, [[1, 1, 1], [2.76, 0.25, 0.5]]);
      if (cyc === 7 || cyc === 15) V.roll(t0 + spb * 2, spb * 2, 0.1, 0.34, 8); },
    defeat(K, M, bar, t0, spb, r) {
      const V = VC(K), ch = chordAt(M, bar), ns = chordN(M, ch, 0), cyc = bar % 16;
      if (bar % 2 === 0) { K.pad(t0, spb * 8.6, mf(ns[0]), 0.05, 0.7); K.pad(t0, spb * 8.6, mf(ns[1]), 0.04, 0.7); K.osc(t0, spb * 8.6, { f: mf(ns[0] - 12), gain: 0.08, a: 1.5, r: 1.5 }); }
      themeBar(M, cyc, t0, spb, { oct: 12, inv: true, stretch: 2 }, (t, d, m) => { V.horn(t, d, m, 0.06); V.bell(t, d, m + 12, 0.035); });   // Leitmotiv gespiegelt und gedehnt
      if (bar % 4 === 0) K.timp(t0, 0.3, 70, 0.6); if (bar % 4 === 2) K.timp(t0 + spb, 0.14, 70, 0.6);
      if (r() < 0.35) K.harp(t0 + spb * (1 + Math.floor(r() * 3)), mf(ns[Math.floor(r() * 3)] + 24), 0.04, 0.7);
      if (cyc === 8) V.choir(t0, spb * 8, ns[2] + 12, 0.022); }
  };
  BAR.lobby = BAR.calm;
  // Schedule bis 'until' (Sekunden der Kontextzeit). st: {mood,M,K,seed,next,bar}
  function musicPump(st, until) {
    while (st.next < until) {
      const M = st.M, spb = 60 / M.bpm, r = mulberry(hash(st.seed, st.mood, st.bar % M.bars));
      BAR[st.mood](st.K, M, st.bar, st.next, spb, r);
      st.next += spb * 4; st.bar++;
    }
  }

  /* ------------------------------------------------------------ Ambiente */
  const PE = [74, 76, 79, 81, 83, 86, 88];
  const chirp = (K, t, f, n, g) => { for (let i = 0; i < n; i++) K.osc(t + i * 0.07, 0.07, { f: f * (1 + 0.2 * K.rng()), f1: f * (1.3 + 0.3 * K.rng()), gain: g, a: 0.004, fm: { r: 2, i: 0.4, i1: 0.1 }, rv: 0.4 }); };
  const AMB = {
    city: { bed: K => [K.bed(0, { ft: 'bandpass', f: 520, q: 0.8, gain: 0.12, lfoG: [{ r: 0.13, d: 0.4 }, { r: 0.07, d: 0.3 }] }), K.bed(0, { ft: 'bandpass', f: 1300, q: 1.2, gain: 0.04, lfoG: [{ r: 0.17, d: 0.5 }] }), K.bed(0, { ft: 'lowpass', f: 150, gain: 0.08, color: 'brown' })],
      ev: [[0.12, (K, t) => K.bell(t, [392, 330, 294][Math.floor(K.rng() * 3)] * 0.5, 3, 0.04, 0.7, [[1, 1, 1], [2.76, 0.28, 0.5], [5.4, 0.1, 0.3]])], [0.2, (K, t) => { K.thud(t, 180, 0.1, 0.05, { type: 'triangle' }); K.nz(t, 0.05, { ft: 'bandpass', f: 900, q: 3, gain: 0.04, a: 0.001, rv: 0.3 }); }], [0.4, (K, t) => { const f = 110 + K.rng() * 90; K.osc(t, 0.4, { type: 'sawtooth', f, f1: f * 1.1, gain: 0.014, a: 0.08, ft: 'bandpass', f: 700 + K.rng() * 500, q: 3, rv: 0.2 }); }]] },
    desert: { bed: K => [K.bed(0, { ft: 'bandpass', f: 500, q: 1.2, gain: 0.15, lfoF: [{ r: 0.05, d: 250 }], lfoG: [{ r: 0.09, d: 0.5 }] }), K.bed(0, { ft: 'highpass', f: 5000, color: 'white', gain: 0.02, lfoG: [{ r: 0.11, d: 0.6 }] })],
      ev: [[0.1, (K, t) => K.nz(t, 3.2, { color: 'pink', ft: 'bandpass', f: 300, f1: 900, q: 1.3, gain: 0.14, a: 1.2, rv: 0.2 })], [0.05, (K, t) => { K.osc(t, 5, { f: 98, gain: 0.02, a: 2, r: 2, rv: 0.6 }); K.osc(t, 5, { f: 147, gain: 0.015, a: 2.2, r: 2, rv: 0.6 }); }]] },
    ice: { bed: K => [K.bed(0, { ft: 'bandpass', f: 900, q: 2.5, gain: 0.11, lfoF: [{ r: 0.06, d: 350 }], lfoG: [{ r: 0.08, d: 0.5 }] }), K.bed(0, { ft: 'highpass', f: 4000, color: 'white', gain: 0.012 }), K.bed(0, { ft: 'lowpass', f: 120, gain: 0.05, color: 'brown' })],
      ev: [[0.3, (K, t) => K.bell(t, [2093, 2637, 3136, 3520][Math.floor(K.rng() * 4)], 1.4, 0.022, 0.7, [[1, 1, 1], [2.32, 0.4, 0.5]])], [0.08, (K, t) => { K.nz(t, 0.08, { ft: 'highpass', f: 2500, gain: 0.06, a: 0.001, rv: 0.4 }); K.osc(t, 0.14, { f: 1800, f1: 300, gain: 0.03, a: 0.001, rv: 0.4 }); }]] },
    ionia: { bed: K => [K.bed(0, { ft: 'bandpass', f: 600, q: 0.7, gain: 0.07, lfoG: [{ r: 0.1, d: 0.5 }] }), K.bed(0, { ft: 'bandpass', f: 2500, q: 1.5, color: 'white', gain: 0.018, lfoG: [{ r: 0.23, d: 0.7 }] })],
      ev: [[0.35, (K, t) => K.bell(t, mf(PE[Math.floor(K.rng() * 7)] + 12), 2.4, 0.03, 0.65, [[1, 1, 1], [2.76, 0.2, 0.5], [5.4, 0.08, 0.3]])], [0.3, (K, t) => chirp(K, t, 2400 + K.rng() * 1400, 2 + Math.floor(K.rng() * 3), 0.016)]] },
    mist: { bed: K => [K.hum(0, { f: 55, gain: 0.04, rv: 0.3 }), K.hum(0, { f: 55.7, gain: 0.04 }), K.bed(0, { ft: 'lowpass', f: 300, gain: 0.07, lfoG: [{ r: 0.07, d: 0.5 }] }), K.bed(0, { ft: 'bandpass', f: 2000, q: 4, gain: 0.01, lfoF: [{ r: 0.05, d: 600 }] })],
      ev: [[0.15, (K, t) => K.nz(t, 2.6, { ft: 'bandpass', f: 1500, f1: 700, q: 3, gain: 0.035, a: 1, rv: 0.7 })], [0.22, (K, t) => { const f = 900 + K.rng() * 500; K.osc(t, 0.12, { f, f1: f * 1.4, gain: 0.03, a: 0.002, rv: 0.75 }); }]] },
    void: { bed: K => [K.hum(0, { f: 41, gain: 0.08 }), K.hum(0, { f: 41.8, gain: 0.08 }), K.hum(0, { type: 'sawtooth', f: 82.4, lp: 160, gain: 0.02, lfoG: { r: 0.08, d: 0.6 } }), K.hum(0, { f: 3520, gain: 0.004, rv: 0.6, lfoG: { r: 0.12, d: 0.8 } }), K.hum(0, { f: 3530.5, gain: 0.004, rv: 0.6 })],
      ev: [[0.12, (K, t) => K.nz(t, 2.4, { ft: 'bandpass', f: 200, f1: 3000, q: 4, gain: 0.05, a: 2, rv: 0.6 })], [0.3, (K, t) => K.osc(t, 0.12, { type: 'square', f: 800 + K.rng() * 3000, gain: 0.015, a: 0.002, fm: { r: 3.1, i: 3, i1: 0.3 }, crush: 6, rv: 0.5 })], [0.05, (K, t) => K.osc(t, 2.2, { f: 120, f1: 30, gain: 0.07, a: 0.01, rv: 0.5 })]] },
    harbor: { bed: K => [K.bed(0, { ft: 'lowpass', f: 600, gain: 0.13, lfoG: [{ r: 0.11, d: 0.8 }, { r: 0.07, d: 0.3 }] }), K.bed(0, { ft: 'highpass', f: 3000, color: 'white', gain: 0.03, lfoG: [{ r: 0.11, d: 0.9 }] }), K.bed(0, { ft: 'bandpass', f: 450, q: 0.8, gain: 0.035, lfoG: [{ r: 0.05, d: 0.5 }] })],
      ev: [[0.12, (K, t) => K.osc(t, 0.9, { type: 'sawtooth', f: 90, f1: 70, gain: 0.025, a: 0.2, ft: 'bandpass', f: 400, q: 6, vib: { r: 9, d: 40 }, rv: 0.3 })], [0.1, (K, t) => { K.osc(t, 0.32, { f: 1600, f1: 1000, gain: 0.02, a: 0.05, fm: { r: 1.5, i: 0.5, i1: 0.1 }, rv: 0.4 }); K.osc(t + 0.35, 0.3, { f: 1500, f1: 900, gain: 0.018, a: 0.05, fm: { r: 1.5, i: 0.5, i1: 0.1 }, rv: 0.4 }); }], [0.08, (K, t) => K.bell(t, 300, 3, 0.035, 0.7, [[1, 1, 1], [2.1, 0.5, 0.7], [3.2, 0.2, 0.4]])]] },
    mountain: { bed: K => [K.bed(0, { ft: 'bandpass', f: 350, q: 1, gain: 0.16, lfoF: [{ r: 0.04, d: 200 }], lfoG: [{ r: 0.07, d: 0.6 }] }), K.bed(0, { ft: 'highpass', f: 2500, color: 'white', gain: 0.018, lfoG: [{ r: 0.09, d: 0.6 }] })],
      ev: [[0.07, (K, t) => K.osc(t, 0.8, { f: 2300, f1: 1700, gain: 0.02, a: 0.12, fm: { r: 1.5, i: 0.4, i1: 0.1 }, rv: 0.8 })], [0.1, (K, t) => { K.thud(t, 200, 0.08, 0.04); K.click(t, 1500, 0.04); }], [0.08, (K, t) => K.nz(t, 3, { color: 'pink', ft: 'bandpass', f: 250, f1: 700, q: 1.2, gain: 0.12, a: 1.2 })]] },
    arena: { bed: K => [K.bed(0, { ft: 'bandpass', f: 700, q: 0.6, gain: 0.12, lfoG: [{ r: 0.09, d: 0.6 }, { r: 0.05, d: 0.3 }] }), K.bed(0, { ft: 'bandpass', f: 3500, q: 0.8, color: 'white', gain: 0.025, lfoG: [{ r: 0.12, d: 0.5 }] }), K.bed(0, { ft: 'lowpass', f: 120, gain: 0.06, color: 'brown' })],
      ev: [[0.06, (K, t) => K.nz(t, 3.2, { color: 'pink', ft: 'bandpass', f: 1000, f1: 1800, q: 0.7, gain: 0.09, a: 1.2, am: { r: 9, d: 0.3 }, rv: 0.3 })], [0.1, (K, t) => K.timp(t, 0.05, 90, 0.6)], [0.03, (K, t) => K.horn(t, 1.5, 146.8, 0.02, 0.7, 0.3)]] },
    castle: { bed: K => [K.bed(0, { ft: 'lowpass', f: 250, gain: 0.08, lfoG: [{ r: 0.06, d: 0.4 }] }), K.bed(0, { ft: 'bandpass', f: 180, q: 1.5, color: 'brown', gain: 0.1, lfoG: [{ r: 0.3, d: 0.4 }, { r: 0.7, d: 0.2 }] })],
      ev: [[3, (K, t) => K.nz(t, 0.02, { ft: 'highpass', f: 2500 + K.rng() * 2000, gain: 0.04, a: 0.001, rv: 0.2 })], [0.12, (K, t) => K.osc(t, 0.12, { f: 1000, f1: 700, gain: 0.025, a: 0.002, rv: 0.8 })], [0.1, (K, t) => K.nz(t, 0.5, { ft: 'bandpass', f: 800, q: 1.5, gain: 0.025, a: 0.05, am: { r: 14, d: 0.6 }, rv: 0.4 })]] },
    jungle: { bed: K => [K.bed(0, { ft: 'bandpass', f: 1800, q: 0.6, gain: 0.06, lfoG: [{ r: 0.15, d: 0.5 }] }), K.bed(0, { ft: 'bandpass', f: 4800, q: 6, color: 'white', gain: 0.03, am: { r: 38, d: 0.8 }, lfoG: [{ r: 0.08, d: 0.5 }] }), K.bed(0, { ft: 'bandpass', f: 6200, q: 6, color: 'white', gain: 0.02, am: { r: 52, d: 0.8 }, lfoG: [{ r: 0.06, d: 0.5 }] }), K.bed(0, { ft: 'lowpass', f: 300, gain: 0.05 })],
      ev: [[0.5, (K, t) => chirp(K, t, 1800 + K.rng() * 2600, 2 + Math.floor(K.rng() * 4), 0.018)], [0.2, (K, t) => K.osc(t, 0.35, { f: 280, gain: 0.02, a: 0.02, am: { r: 18, d: 0.8 }, lp: 900, rv: 0.4 })]] },
    lava: { bed: K => [K.bed(0, { ft: 'lowpass', f: 90, color: 'brown', gain: 0.22, lfoG: [{ r: 0.1, d: 0.4 }] }), K.bed(0, { ft: 'bandpass', f: 3000, q: 0.8, color: 'white', gain: 0.015 })],
      ev: [[1.2, (K, t) => { const f = 110 + K.rng() * 150; K.osc(t, 0.1, { f, f1: f * 2.4, gain: 0.07, a: 0.003, lp: 700 }); }], [2.5, (K, t) => K.nz(t, 0.02, { ft: 'highpass', f: 2500, gain: 0.04, a: 0.001 })], [0.04, (K, t) => K.nz(t, 3.5, { color: 'brown', ft: 'lowpass', f: 220, gain: 0.16, a: 1.4 })]] },
    rift: { bed: K => [K.hum(0, { f: 110, gain: 0.035, rv: 0.3 }), K.hum(0, { f: 110.4, gain: 0.03 }), K.hum(0, { f: 165.2, gain: 0.025, rv: 0.4, lfoG: { r: 0.09, d: 0.5 } }), K.hum(0, { f: 220.8, gain: 0.015, rv: 0.5, lfoG: { r: 0.13, d: 0.6 } })],
      ev: [[0.5, (K, t) => K.osc(t, 1.2, { f: mf(PE[Math.floor(K.rng() * 7)] + 12), gain: 0.016, a: 0.003, fm: { r: 2.01, i: 1, i1: 0.1 }, rv: 0.8 })], [0.08, (K, t) => K.nz(t, 2, { ft: 'bandpass', f: 500, f1: 4000, q: 5, gain: 0.03, a: 1.5, rv: 0.6 })]] }
  };

  /* ------------------------------------------------------------ Laufzeit (Browser) */
  const R = { G: null, failed: false, wantMood: null, wantAmb: null, music: null, amb: null, timer: 0, last: {}, recent: [], vis: true };
  function ctxOf() {
    if (R.G || R.failed) return R.G;
    try { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) { R.failed = true; return null; } R.G = buildGraph(new AC({ latencyHint: 'interactive' })); }
    catch (e) { R.failed = true; R.G = null; }
    return R.G;
  }
  function init() {
    try {
      const G = ctxOf(); if (!G) return false;
      if (G.ctx.state === 'suspended' && G.ctx.resume) { const p = G.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      streamRetry(); if (R.wantMood && !R.music) music.start(R.wantMood); if (R.wantAmb && !R.amb) ambience(R.wantAmb);
      return true;
    } catch (e) { return false; }
  }
  function ready() { return !!(R.G && R.G.ctx.state === 'running'); }
  function duck(G, depth, secs) { try { const p = G.duck.gain, t = G.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, 0.025); p.setTargetAtTime(1, t + 0.12, secs / 3); } catch (e) { /* ignore */ } }
  function play(name, o) {
    try {
      o = o || {}; name = ALIAS[name] || name; const fn = SFX[name]; if (!fn || muted) return false;
      const G = R.G; if (!G || G.ctx.state !== 'running') { if (G && G.ctx.state === 'suspended') init(); return false; }
      const now = Date.now(), gap = GAP[name] || 50; if (now - (R.last[name] || 0) < gap) return false; R.last[name] = now;
      while (R.recent.length && now - R.recent[0] > 300) R.recent.shift();
      const pr = PRIO[name] || 1; if ((R.recent.length >= 7 && pr < 3) || (G.active > 140 && pr < 3) || G.active > 260) return false; R.recent.push(now);
      cue(G, name, fn, o, G.ctx.currentTime + 0.004);
      if (pr >= 2) duck(G, pr >= 3 ? 0.55 : 0.75, pr >= 3 ? 0.9 : 0.45);
      return true;
    } catch (e) { return false; }
  }
  function cue(G, name, fn, o, t) {
    const c = G.ctx, cin = c.createGain(), send = c.createGain(); let P = null; cin.gain.value = TRIM[name] || 1;
    if (c.createStereoPanner) { P = c.createStereoPanner(); P.pan.value = clamp(+o.pan || 0, -1, 1); cin.connect(P); P.connect(G.cat.sfx.bus); } else cin.connect(G.cat.sfx.bus);
    send.connect(G.cat.sfx.send);
    const out = { in: cin, send, onIdle() { try { cin.disconnect(); send.disconnect(); if (P) P.disconnect(); } catch (e) { /* ignore */ } } };
    const K = kit(G, out); fn(K, t, clamp(o.intensity == null ? 0.5 : +o.intensity, 0, 1), o.domain, o, P);
    if (K.live === 0) out.onIdle();
  }
  /* Musik */
  const music = {
    start(mood, seed) {
      mood = MOODS[mood] ? mood : 'calm'; R.wantMood = mood; if (seed != null) R.seed = seed >>> 0;
      const G = R.G; if (!G) return; if (R.music) { music.setMood(mood); return; }
      const st = R.music = { buses: {}, cur: null, seed: R.seed == null ? 20260 : R.seed };
      switchMood(G, st, mood); streamTo(mood);
      st.timer = setInterval(() => { try { tickMusic(G, st); } catch (e) { /* ignore */ } }, 120); tickMusic(G, st);
    },
    setMood(mood) { if (!MOODS[mood]) return; R.wantMood = mood; if (!R.music) return; if (R.music.cur && R.music.cur.mood === mood) return; switchMood(R.G, R.music, mood); streamTo(mood); },
    stop() {
      R.wantMood = null; streamStop(); const st = R.music; if (!st) return; clearInterval(st.timer); R.music = null;
      const G = R.G, t = G.ctx.currentTime; Object.keys(st.buses).forEach(k => fadeBus(G, st.buses[k], t, 1.2));
    },
    get mood() { return R.music && R.music.cur ? R.music.cur.mood : null; },
    get source() { return S2.cur && S2.cur.state === 'playing' ? 'stream:' + S2.cur.id : 'procedural'; },   // fuer Tests/Diagnose
    get log() { return S2.log.slice(); },
    get credits() { return CREDITS.slice(); }, get creditLine() { return CREDIT_LINE; }
  };
  function mkBus(G, cat) { const c = G.ctx, b = { in: c.createGain(), send: c.createGain() }; b.in.gain.value = 0.0001; b.send.gain.value = 0.0001; b.in.connect(G.cat[cat].bus); b.send.connect(G.cat[cat].send); return b; }
  function fadeBus(G, b, t, secs, up) {
    [b.in.gain, b.send.gain].forEach(p => { try { p.cancelScheduledValues(t); p.setValueAtTime(Math.max(p.value, 0.0001), t); p.linearRampToValueAtTime(up ? 1 : 0.0001, t + secs); } catch (e) { /* ignore */ } });
    if (!up) { b.dead = true; setTimeout(() => { try { b.in.disconnect(); b.send.disconnect(); } catch (e) { /* ignore */ } }, (secs + 4) * 1000); }
    if (b.stops && !up) setTimeout(() => b.stops.forEach(f => { try { f(); } catch (e) { /* ignore */ } }), (secs + 0.3) * 1000);
  }
  function switchMood(G, st, mood) {
    const t = G.ctx.currentTime, old = st.cur, M = MOODS[mood];
    if (old) fadeBus(G, st.buses[old.mood], t, M.fade);
    const bus = mkBus(G, 'music'); st.buses[mood] = bus; const K = kit(G, bus); const first = !old;
    const quiet = streamExpected(mood);   // laeuft der Stream bewaehrt, startet der Fallback gar nicht erst hoerbar
    if (!quiet) fadeBus(G, bus, t, M.fade, true);
    st.cur = { mood, M, K, seed: st.seed, next: t + (first ? 0.15 : 0.05), bar: 0, silent: quiet };
  }
  function tickMusic(G, st) {
    const c = G.ctx; if (muted || c.state !== 'running') { if (st.cur) st.cur.next = Math.max(st.cur.next, c.currentTime + 0.1); return; }
    const cur = st.cur; if (cur.next < c.currentTime) cur.next = c.currentTime + 0.05;
    if (cur.silent) { cur.next = c.currentTime + 0.1; return; }   // Stream traegt die Musik: Fallback nicht berechnen
    musicPump(cur, c.currentTime + (document.hidden ? 1.6 : 0.9));
  }
  // Fallback hoerbar/stumm schalten (Stream laeuft -> stumm; Stream faellt aus -> wieder hoerbar)
  function procSilent(on) {
    const st = R.music, G = R.G; if (!st || !st.cur || !G) return; const cur = st.cur, b = st.buses[cur.mood]; if (!b || b.dead || cur.silent === on) return;
    const t = G.ctx.currentTime, secs = on ? 2.2 : 1.4; cur.silent = on; if (!on) cur.next = t + 0.05;
    [b.in.gain, b.send.gain].forEach(p => { try { p.cancelScheduledValues(t); p.setValueAtTime(Math.max(p.value, 0.0001), t); p.linearRampToValueAtTime(on ? 0.0001 : 1, t + secs); } catch (e) { /* ignore */ } });
  }

  /* ------------------------------------------------------------ Streaming-Musik (lizenzfreie Stuecke, siehe docs/MUSIC.md)
     Reines <audio>-Element (kein CORS noetig, Lautstaerke ueber element.volume). Bei Offline/Fehler/Timeout bleibt die prozedurale Musik. */
  const SB = 'https://www.scottbuckley.com.au/';
  const TRK = {
    worldofmagic: { title: 'World of Magic', url: SB + 'wp-content/audio/sb_worldofmagic.mp3' },
    sanctum: { title: 'Sanctum', url: SB + 'wp-content/audio/sb_sanctum.mp3' },
    eor: { title: 'Edge of Remorse', url: SB + 'wp-content/audio/sbeor.mp3' },
    titan: { title: 'Titan', url: SB + 'library/wp-content/uploads/2018/06/sb_titan.mp3' },
    chronicle: { title: 'Chronicle', url: SB + 'library/wp-content/uploads/2018/04/chronicle.mp3' }
  };
  // victory: bewusst ohne Stream (kurze, passende Fanfare aus dem prozeduralen Leitmotiv)
  const PLAYLIST = { lobby: ['worldofmagic', 'titan'], calm: ['sanctum', 'worldofmagic'], tension: ['chronicle', 'titan'], combat: ['eor', 'sanctum'], defeat: ['chronicle'], victory: [] };
  const STREAM_GAIN = 2.2, STREAM_TIMEOUT = 9000, STREAM_XFADE = 4;
  const CREDITS = ['World of Magic', 'Sanctum', 'Edge of Remorse', 'Titan', 'Chronicle'].map(n => "'" + n + "' by Scott Buckley - CC-BY 4.0 (www.scottbuckley.com.au)");
  const CREDIT_LINE = 'Music: Scott Buckley - World of Magic, Sanctum, Edge of Remorse, Titan, Chronicle (CC-BY 4.0, scottbuckley.com.au)';
  const S2 = { cur: null, fading: [], cache: {}, rot: {}, fails: 0, until: 0, proven: false, log: [], timer: 0, off: false };
  const slog = m => { S2.log.push(m); if (S2.log.length > 60) S2.log.shift(); };
  const streamAllowed = () => !S2.off && typeof root.Audio === 'function' && Date.now() >= S2.until && (typeof navigator === 'undefined' || navigator.onLine !== false);
  const streamExpected = mood => S2.proven && streamAllowed() && PLAYLIST[mood] && PLAYLIST[mood].length > 0;
  function streamLevel() { return muted ? 0 : clamp(Math.pow(lvl.master, 1.6) * 0.9 * Math.pow(lvl.music, 1.4) * STREAM_GAIN, 0, 1); }
  function takeEl(id) {
    let el = S2.cache[id]; delete S2.cache[id];
    if (!el) { el = new root.Audio(); el.preload = 'auto'; el.src = TRK[id].url; }
    el.volume = 0; return el;
  }
  function preload(id) {
    if (!id || S2.cache[id] || !streamAllowed()) return;
    try { const el = new root.Audio(); el.preload = 'auto'; el.src = TRK[id].url; el.addEventListener('error', () => { delete S2.cache[id]; }, { once: true }); S2.cache[id] = el; slog('preload ' + id); } catch (e) { /* ignore */ }
  }
  function killEl(s) { try { clearTimeout(s.wd); s.el.onplaying = s.el.onerror = s.el.onended = null; s.el.pause(); s.el.removeAttribute('src'); s.el.load(); } catch (e) { /* ignore */ } }
  function streamFail(s, why) {
    slog('fail ' + s.id + ' (' + why + ')'); killEl(s); if (S2.cur === s) S2.cur = null;
    S2.fading = S2.fading.filter(x => x !== s);
    if (++S2.fails >= 2) { S2.until = Date.now() + 120000; S2.fails = 0; slog('Stream pausiert (2 Min) - prozedurale Musik'); }
    if (!S2.cur || S2.cur.state !== 'playing') procSilent(false);
  }
  function startTrack(mood, idx, xf) {
    const list = PLAYLIST[mood]; if (!list || !list.length) return;
    const id = list[idx % list.length], el = takeEl(id), s = { mood, idx: idx % list.length, id, el, state: 'loading', gain: 0, target: 1, secs: xf || MOODS[mood].fade, next: false };
    if (list.length === 1) el.loop = true;
    S2.cur = s; slog('load ' + id + ' (' + mood + ')');
    el.onplaying = () => { if (s.state === 'loading' || s.state === 'blocked') { s.state = 'playing'; clearTimeout(s.wd); S2.fails = 0; S2.proven = true; slog('play ' + id); if (S2.cur === s) procSilent(true); if (list.length > 1) preload(list[(s.idx + 1) % list.length]); } };
    el.onerror = () => { if (s.state !== 'dead') streamFail(s, 'error'); };
    s.wd = setTimeout(() => { if (s.state === 'loading') streamFail(s, 'timeout'); }, STREAM_TIMEOUT);
    playEl(s); ensureTick();
  }
  function playEl(s) {
    try { const p = s.el.play(); if (p && p.catch) p.catch(e => { if (e && e.name === 'NotAllowedError') { s.state = 'blocked'; clearTimeout(s.wd); slog('blocked ' + s.id); } else if (s.state !== 'dead') streamFail(s, (e && e.name) || 'play'); }); } catch (e) { streamFail(s, 'throw'); }
  }
  function streamTo(mood) {
    const prev = S2.cur;
    if (prev && prev.mood === mood) return;
    if (prev) { prev.target = 0; prev.secs = MOODS[mood].fade + 0.6; S2.fading.push(prev); S2.cur = null; }
    const list = PLAYLIST[mood];
    if (!list || !list.length || !streamAllowed()) { procSilent(false); return; }
    S2.rot[mood] = (S2.rot[mood] || 0); const idx = S2.rot[mood]++ % list.length;
    if (!S2.proven) procSilent(false);
    startTrack(mood, idx);
  }
  function streamStop() { if (S2.cur) { S2.cur.target = 0; S2.cur.secs = 1.2; S2.fading.push(S2.cur); S2.cur = null; } }
  function ensureTick() { if (!S2.timer) S2.timer = setInterval(() => { try { streamTick(); } catch (e) { /* ignore */ } }, 90); }
  function streamTick() {
    const dt = 0.09, lv = streamLevel(), all = S2.cur ? [S2.cur].concat(S2.fading) : S2.fading.slice();
    all.forEach(s => {
      if (s.state === 'dead') return; const el = s.el;
      if (s.state === 'playing' || s.state === 'loading') {
        const step = dt / Math.max(0.2, s.secs), tgt = s.state === 'playing' ? s.target : 0;
        s.gain = s.gain < tgt ? Math.min(tgt, s.gain + step) : Math.max(tgt, s.gain - step);
      }
      try { el.volume = clamp(s.gain * lv, 0, 1); } catch (e) { /* ignore */ }
      if (muted) { if (!el.paused) el.pause(); } else if (el.paused && s.state === 'playing' && s.target > 0 && !el.ended) playEl(s);
      if (s.target === 0 && s.gain <= 0.002) { s.state = 'dead'; killEl(s); }
      // weicher Uebergang zum naechsten Stueck der Playlist kurz vor Ende
      if (s === S2.cur && s.state === 'playing' && !s.next && PLAYLIST[s.mood].length > 1 && el.duration > 0 && isFinite(el.duration) && el.duration - el.currentTime < STREAM_XFADE + 0.3) {
        s.next = true; s.target = 0; s.secs = STREAM_XFADE; S2.fading.push(s); S2.cur = null; slog('crossfade ' + s.id);
        S2.rot[s.mood] = s.idx + 1; startTrack(s.mood, s.idx + 1, STREAM_XFADE);
      }
    });
    S2.fading = S2.fading.filter(s => s.state !== 'dead');
    if (!S2.cur && !S2.fading.length) { clearInterval(S2.timer); S2.timer = 0; }
  }
  function streamApply() { if (S2.timer) streamTick(); }
  function streamRetry() { const s = S2.cur; if (s && s.state === 'blocked') { s.state = 'loading'; s.wd = setTimeout(() => { if (s.state === 'loading') streamFail(s, 'timeout'); }, STREAM_TIMEOUT); playEl(s); } }
  try { if (root.addEventListener) root.addEventListener('online', () => { S2.until = 0; S2.fails = 0; if (R.music && R.music.cur && !S2.cur) streamTo(R.music.cur.mood); }); } catch (e) { /* ignore */ }
  /* Ambiente */
  function ambience(theme) {
    theme = AMB[theme] ? theme : null; R.wantAmb = theme; const G = R.G; if (!G) return;
    if (R.amb && R.amb.theme === theme) return;
    if (R.amb) { const a = R.amb; clearInterval(a.timer); fadeBus(G, a.bus, G.ctx.currentTime, 2.5); R.amb = null; }
    if (!theme) return;
    const bus = mkBus(G, 'ambience'), K = kit(G, bus), t = G.ctx.currentTime, def = AMB[theme];
    bus.stops = def.bed(K).filter(Boolean); fadeBus(G, bus, t, 3, true);
    const a = R.amb = { theme, bus, K, next: [] , timer: 0 }; a.next = def.ev.map(e => t + expo(e[0]));
    a.timer = setInterval(() => { try { tickAmb(G, a, def); } catch (e) { /* ignore */ } }, 250);
  }
  const expo = rate => -Math.log(1 - Math.random()) / rate;
  function tickAmb(G, a, def) {
    const c = G.ctx, now = c.currentTime; if (muted || c.state !== 'running') { a.next = a.next.map(n => Math.max(n, now)); return; }
    def.ev.forEach((e, i) => { while (a.next[i] < now + 0.5) { if (a.next[i] >= now) e[1](a.K, a.next[i]); a.next[i] += expo(e[0]); } });
  }
  function setVolume(v) {
    if (v) ['master', 'sfx', 'music', 'ambience'].forEach(k => { if (typeof v[k] === 'number' && isFinite(v[k])) lvl[k] = clamp(v[k], 0, 1); });
    saveLvl(); if (R.G) applyLevels(R.G); return Object.assign({}, lvl);
  }
  function mute(m) { muted = m == null ? !muted : !!m; saveLvl(); if (R.G) applyLevels(R.G); if (!muted) init(); return muted; }
  try { if (root.document) root.document.addEventListener('visibilitychange', () => { /* Scheduler laeuft weiter; Lookahead passt sich an */ }); } catch (e) { /* ignore */ }

  /* ------------------------------------------------------------ Offline-Rendering (Test) */
  function offCtx(secs, sr) { const OC = root.OfflineAudioContext || root.webkitOfflineAudioContext; return new OC(2, Math.ceil(secs * (sr || 44100)), sr || 44100); }
  function out2(buf) { return { L: buf.getChannelData(0), R: buf.getChannelData(1), sr: buf.sampleRate }; }
  async function renderSfx(name, o, secs, rawMode) {
    o = o || {}; name = ALIAS[name] || name; const c = offCtx(secs || 4), G = buildGraph(c, { offline: true, seed: 42, noClip: !!rawMode });
    G.cat.sfx.bus.gain.value = 1; G.cat.sfx.send.gain.value = 1; G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6);
    cue(G, name, SFX[name], o, 0.02); return out2(await c.startRendering());
  }
  async function renderMusic(mood, secs, seed, rawMode) {
    const c = offCtx(secs), G = buildGraph(c, { offline: true, seed: 42, noClip: !!rawMode }), M = MOODS[mood];
    G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6); G.cat.music.bus.gain.value = Math.pow(DEF.music, 1.4); G.cat.music.send.gain.value = Math.pow(DEF.music, 1.4);
    const bus = mkBus(G, 'music'); bus.in.gain.value = 1; bus.send.gain.value = 1;
    const st = { mood, M, K: kit(G, bus), seed: seed == null ? 20260 : seed, next: 0.05, bar: 0 }; musicPump(st, secs); return out2(await c.startRendering());
  }
  async function renderAmb(theme, secs, rawMode) {
    const c = offCtx(secs), G = buildGraph(c, { offline: true, seed: 42, noClip: !!rawMode }), def = AMB[theme];
    G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6); G.cat.ambience.bus.gain.value = Math.pow(DEF.ambience, 1.4); G.cat.ambience.send.gain.value = Math.pow(DEF.ambience, 1.4);
    const bus = mkBus(G, 'ambience'); bus.in.gain.value = 1; bus.send.gain.value = 1; const K = kit(G, bus); def.bed(K);
    const r = mulberry(99); def.ev.forEach(e => { let t = 0; for (;;) { t += -Math.log(1 - r()) / e[0]; if (t > secs) break; e[1](K, t); } });
    return out2(await c.startRendering());
  }

  RB.Audio = {
    init, ready, play, music, ambience, setVolume, mute,
    get muted() { return muted; }, get volume() { return Object.assign({}, lvl); },
    names: Object.keys(SFX), aliases: ALIAS, moods: Object.keys(MOODS), themes: Object.keys(AMB), domains: DOM.slice(),
    _render: { sfx: renderSfx, music: renderMusic, amb: renderAmb },
    _stream: { tracks: TRK, state: S2 }   // nur fuer Tests (URLs umbiegen, Zustand lesen)
  };
})(typeof window !== 'undefined' ? window : globalThis);
