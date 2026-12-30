(function (root) { const RB = root.RB = root.RB || {};
  // RB.Audio - rein synthetisches Sounddesign (Foley), komponierte adaptive Partitur und Ambiente (Web Audio, keine Audiodateien, kein Netz).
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
      [0.011, 0.019, 0.027, 0.036, 0.047, 0.061].forEach((tm, j) => { const p = Math.floor(sr * (tm + ch * 0.0023)); if (p < len) d[p] += (j % 2 ? -1 : 1) * 0.5 / (1 + j * 0.6); });   // fruehe Reflexionen (Raumgefuehl)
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
    if (ctx.createDynamicsCompressor) { const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.knee.value = 12; c.ratio.value = 4; c.attack.value = 0.005; c.release.value = 0.22; G.master.connect(c); tail = c; G.comp = c;
      const lm = ctx.createDynamicsCompressor(); lm.threshold.value = -5; lm.knee.value = 2; lm.ratio.value = 20; lm.attack.value = 0.002; lm.release.value = 0.09; tail.connect(lm); tail = lm; G.limit = lm; }
    if (!o.noClip) { const ws = ctx.createWaveShaper(); ws.curve = softClip(); tail.connect(ws); tail = ws; }
    tail.connect(ctx.destination);
    G.revIn = ctx.createGain();
    const cv = ctx.createConvolver(); cv.buffer = makeIR(ctx, mulberry(777), 3.0, 0.75);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160;
    const rv = ctx.createGain(); rv.gain.value = 0.75;
    G.revIn.connect(hp); hp.connect(cv); cv.connect(rv); rv.connect(G.master);
    G.cat = {}; G.duck = ctx.createGain(); G.duck.connect(G.master);   // Sidechain-artiges Ducken: Musik/Ambiente weichen kurz lauten Effekten
    const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 10500; soft.Q.value = 0.5; soft.connect(G.master);   // nimmt Effekten die Schaerfe
    ['sfx', 'music', 'ambience'].forEach(k => { const bus = ctx.createGain(), send = ctx.createGain(); bus.connect(k === 'sfx' ? soft : G.duck); send.connect(G.revIn); G.cat[k] = { bus, send }; });
    if (o.offline) { G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6); G.cat.sfx.bus.gain.value = G.cat.sfx.send.gain.value = 1; G.cat.music.bus.gain.value = G.cat.music.send.gain.value = Math.pow(DEF.music, 1.4); G.cat.ambience.bus.gain.value = G.cat.ambience.send.gain.value = Math.pow(DEF.ambience, 1.4); } else applyLevels(G);
    return G;
  }
  function applyLevels(G) {
    const t = G.ctx.currentTime || 0;
    const set = (p, v) => { try { p.setTargetAtTime(v, t, 0.03); } catch (e) { p.value = v; } };
    set(G.master.gain, muted ? 0 : Math.pow(lvl.master, 1.6) * 0.9);
    ['sfx', 'music', 'ambience'].forEach(k => { const v = Math.pow(lvl[k], 1.4); set(G.cat[k].bus.gain, v); set(G.cat[k].send.gain, v); });
  }

  /* ------------------------------------------------------------ Werkzeugkasten (Stimmen) */
  // out: { in: AudioNode, send: AudioNode|null, onIdle: fn }
  function kit(G, out, bg) {
    const c = G.ctx, rng = G.rng, AK = bg ? 'bact' : 'active', K = { G, c, live: 0 }; G.bact = G.bact || 0;
    function track(src) { K.live++; G[AK]++; src.onended = () => { G[AK]--; if (--K.live === 0 && out.onIdle) out.onIdle(); }; }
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
      if (K.pv && K.pv !== 1) o = Object.assign({}, o, { f: o.f * K.pv, f1: o.f1 && o.f1 * K.pv });   // Tonales nur wenige Cent (bleibt in der Tonart)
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
      if (K.nv && K.nv !== 1 && o.f) o = Object.assign({}, o, { f: o.f * K.nv, f1: o.f1 && o.f1 * K.nv });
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
      s.start(t, rng() * 3); G[AK] += ps.length;
      return () => { ps.forEach(p => { try { p.stop(); } catch (e) { /* ignore */ } }); G[AK] -= ps.length; nodes.forEach(n => { try { n.disconnect(); } catch (e) { /* ignore */ } }); };
    };
    // Dauerton (Ambiente): Sinus/Saege mit leichter Schwebung
    K.hum = function (t, o) {
      const s = c.createOscillator(); s.type = o.type || 'sine'; s.frequency.value = o.f; const g = c.createGain(); g.gain.value = o.gain; let n = s;
      if (o.lp) { const f = biq('lowpass', o.lp, 0.6, t); n.connect(f); n = f; }
      n.connect(g); g.connect(out.in); if (o.rv && out.send) { const sg = c.createGain(); sg.gain.value = o.rv; g.connect(sg); sg.connect(out.send); }
      const ps = [s]; if (o.lfoG) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = o.lfoG.r; d.gain.value = o.lfoG.d * o.gain; l.connect(d); d.connect(g.gain); l.start(t); ps.push(l); }
      s.start(t); G[AK] += ps.length; return () => { ps.forEach(p => { try { p.stop(); } catch (e) { /* ignore */ } }); G[AK] -= ps.length; try { g.disconnect(); } catch (e) { /* ignore */ } };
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
  const DOMF = { Fury: 523.3, Calm: 784, Mind: 659.3, Body: 440, Chaos: 587.3, Order: 698.5 };
  const PENT = [0, 3, 5, 7, 10];   // d-Moll-Pentatonik
  const spellFx = {
    Fury(K, t, I) { const k = 0.7 + I * 0.5;
      K.nz(t, 0.9, { ft: 'bandpass', f: 260, f1: 3400, fd: 0.7, q: 1.4, gain: 0.3 * k, a: 0.18, rv: 0.3 });
      K.nz(t, 1.0, { color: 'brown', ft: 'lowpass', f: 500, f1: 140, gain: 0.5 * k, a: 0.12 });
      K.osc(t, 0.8, { type: 'sawtooth', f: 70, f1: 180, gain: 0.14 * k, a: 0.2, lp: 500, dist: 0.8, rv: 0.2 });
      for (let i = 0; i < 9; i++) K.nz(t + 0.15 + K.rng() * 0.8, 0.025, { ft: 'highpass', f: 2200 + K.rng() * 3000, gain: 0.12, a: 0.001 }); },
    Calm(K, t, I) { const k = 0.7 + I * 0.4;
      for (let i = 0; i < 7; i++) { const tt = t + i * 0.035 + K.rng() * 0.03, f = mf([98, 101, 103, 105, 108][Math.floor(K.rng() * 5)]); K.bell(tt, f, 0.6, 0.045 * k, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5], [4.1, 0.2, 0.3]]); }
      K.nz(t, 0.14, { ft: 'highpass', f: 6500, gain: 0.16 * k, a: 0.002, rv: 0.4 }); K.nz(t + 0.05, 0.7, { ft: 'bandpass', f: 7000, q: 2, gain: 0.05, a: 0.15, rv: 0.5 });
      K.osc(t, 0.9, { f: 1175, f1: 1397, gain: 0.04, a: 0.1, rv: 0.6 }); K.osc(t, 0.7, { f: 294, gain: 0.07 * k, a: 0.02, lp: 600, rv: 0.3 }); },
    Mind(K, t, I) { const k = 0.7 + I * 0.4;
      for (let i = 0; i < 7; i++) { const m = 74 + PENT[i % 5] + 12 * Math.floor(i / 5); K.osc(t + i * 0.065, 0.8, { f: mf(m), gain: 0.06 * k, a: 0.003, fm: { r: 2.01, i: 1.2, i1: 0.1 }, rv: 0.6 }); }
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
      [392, 466, 587].forEach((f, i) => K.osc(t + 0.05 + i * 0.03, 1.6, { f, gain: 0.04, a: 0.2, r: 1.0, lp: 1500, rv: 0.6 }));
      K.nz(t, 0.05, { ft: 'bandpass', f: 3000, q: 1, gain: 0.1, a: 0.001 }); }
  };
  const dm = d => DOM.indexOf(d) >= 0 ? d : 'Mind';
  function tint(K, t, D, I) { // kurze Domaenen-Faerbung (fuer Einschlag/Spielen)
    switch (D) {
      case 'Fury': K.nz(t, 0.35, { ft: 'bandpass', f: 600, f1: 2800, q: 1.2, gain: 0.1, a: 0.05, rv: 0.25 }); for (let i = 0; i < 4; i++) K.nz(t + K.rng() * 0.3, 0.02, { ft: 'highpass', f: 3000, gain: 0.08, a: 0.001 }); break;
      case 'Calm': K.bell(t, 3136, 0.5, 0.05, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5]]); K.bell(t + 0.04, 4186, 0.4, 0.035, 0.5, [[1, 1, 1], [2.32, 0.4, 0.5]]); K.nz(t, 0.08, { ft: 'highpass', f: 6500, gain: 0.07, a: 0.001 }); break;
      case 'Mind': [0, 1, 2, 3].forEach(i => K.osc(t + i * 0.05, 0.6, { f: mf(74 + PENT[i]), gain: 0.04, a: 0.003, fm: { r: 2.01, i: 1, i1: 0.1 }, rv: 0.6 })); break;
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
    toy_chip(K, t, I) { K.nz(t, 0.035, { color: 'white', ft: 'bandpass', f: 2600 + K.rng() * 600, q: 2.2, gain: 0.1 + I * 0.08, a: 0.001 }); K.osc(t, 0.05, { f: 1500, f1: 800, gain: 0.04, a: 0.001, lp: 3500 }); K.osc(t + 0.01, 0.04, { f: 3100, f1: 2400, gain: 0.02, a: 0.001, lp: 5000 }); },
    toy_die(K, t, I) { for (let i = 0; i < 2; i++) { K.nz(t + i * 0.012, 0.025, { color: 'brown', ft: 'bandpass', f: 1100 + K.rng() * 900, q: 1.6, gain: 0.13 + I * 0.1, a: 0.001 }); } K.osc(t, 0.06, { f: 420 + K.rng() * 120, f1: 220, gain: 0.05, a: 0.001, lp: 1600 }); },
    toy_bell(K, t, I) { const f = 1568; K.bell(t, f, 1.7, 0.07 + I * 0.03, 0.6, [[1, 1, 1], [2.76, 0.5, 0.6], [5.4, 0.25, 0.4], [8.9, 0.1, 0.2]]); K.bell(t + 0.015, f * 1.335, 1.4, 0.04, 0.6, [[1, 1, 1], [2.76, 0.4, 0.5]]); },
    toy_ball(K, t, I) { K.osc(t, 0.11, { f: 340 + I * 80, f1: 130, gain: 0.08, a: 0.002, lp: 1000, rv: 0.1 }); K.nz(t, 0.02, { color: 'brown', ft: 'lowpass', f: 900, gain: 0.05, a: 0.001 }); },
    toy_feather(K, t) { K.nz(t, 0.18, { color: 'white', ft: 'bandpass', f: 3800, f1: 2200, q: 0.9, gain: 0.03, a: 0.05, r: 0.1 }); },
    toy_pop(K, t) { K.osc(t, 0.1, { f: 520, f1: 980, gain: 0.05, a: 0.004, lp: 3000, rv: 0.3 }); K.osc(t + 0.06, 0.12, { f: 880, f1: 1320, gain: 0.04, a: 0.004, lp: 3500, rv: 0.4 }); },
    critter_cheer(K, t) { [523, 659, 784, 1047].forEach((f, i) => K.osc(t + i * 0.07, 0.16, { f: f, f1: f * 1.02, gain: 0.04, a: 0.006, lp: 3600, rv: 0.4 })); },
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
      [0, 3, 7, 10, 14, 15].forEach((s, i) => { K.osc(t + i * 0.075, 0.9, { f: mf(74 + s - 12), gain: 0.07 * k, a: 0.01, rv: 0.55 }); K.osc(t + i * 0.075, 0.6, { f: mf(74 + s), gain: 0.02 * k, a: 0.005, rv: 0.6 }); });
      K.osc(t, 1.3, { type: 'triangle', f: 293.7, gain: 0.08, a: 0.25, r: 0.7, lp: 900, rv: 0.5 }); K.osc(t, 1.3, { type: 'triangle', f: 349.2, gain: 0.05, a: 0.3, r: 0.7, lp: 900, rv: 0.5 });
      K.nz(t + 0.1, 0.9, { ft: 'highpass', f: 6500, gain: 0.04, a: 0.4, rv: 0.5 }); },
    death(K, t, I) { const k = 0.8 + I * 0.4;
      K.nz(t, 0.95, { ft: 'bandpass', f: 4200, f1: 180, fd: 0.9, q: 1.8, gain: 0.35 * k, a: 0.02, am: { r: 16, d: 0.6 }, rv: 0.3 });
      K.osc(t, 0.9, { type: 'sawtooth', f: 330, f1: 48, gain: 0.12 * k, a: 0.03, lp: 700, lp1: 120, rv: 0.3 }); K.osc(t, 0.9, { f: 140, f1: 32, gain: 0.35 * k, a: 0.02, rv: 0.2 });
      for (let i = 0; i < 12; i++) { const tt = t + i * 0.05 + K.rng() * 0.03; K.osc(tt, 0.2, { f: 2600 - i * 150 + K.rng() * 300, f1: 400, gain: 0.04, a: 0.002, rv: 0.4 }); }
      K.nz(t, 0.06, { ft: 'bandpass', f: 1200, q: 1, gain: 0.3, a: 0.001 }); },
    trigger(K, t, I, D) { K.churchBell(t, 440, 2.4, 0.2, 0.6); K.thud(t, 110, 0.35, 0.3); K.nz(t, 0.04, { ft: 'bandpass', f: 2500, q: 1, gain: 0.15, a: 0.001 }); if (D) tint(K, t + 0.05, D, 0); },
    conquer(K, t, I) {
      K.horn(t, 1.5, 146.8, 0.12, 0.5, 0.12); K.horn(t + 0.5, 1.4, 196, 0.12, 0.5, 0.1); K.horn(t + 0.5, 1.4, 293.7, 0.06, 0.5, 0.1);
      K.timp(t, 0.5, 90, 0.4); K.timp(t + 0.5, 0.45, 100, 0.4); K.taiko(t + 0.5, 0.35); K.nz(t + 0.5, 0.9, { ft: 'bandpass', f: 800, f1: 3000, q: 1, gain: 0.06, a: 0.05, rv: 0.4 });
      K.nz(t + 0.5, 0.05, { ft: 'highpass', f: 3500, gain: 0.15, a: 0.001 }); },
    hold(K, t) { K.horn(t, 1.0, 146.8, 0.1, 0.5, 0.08); K.horn(t, 1.0, 220, 0.07, 0.5, 0.08); K.timp(t, 0.4, 85, 0.4); K.nz(t, 0.06, { ft: 'bandpass', f: 1200, q: 2, gain: 0.15, a: 0.001 }); K.bell(t + 0.05, 330, 1.4, 0.05, 0.5); },
    score(K, t, I) { // kurze Fanfare
      const seq = [[74, 0], [77, 0.09], [81, 0.18], [86, 0.28]];   // d-Moll, Kopf des Leitmotivs
      seq.forEach((s, i) => K.brass(t + s[1], i === 3 ? 0.9 : 0.14, mf(s[0] - 12), i === 3 ? 0.11 : 0.09, 0.4));
      seq.forEach((s, i) => K.bell(t + s[1], mf(s[0] + 12), 1.0, 0.04, 0.5, [[1, 1, 1], [2.76, 0.25, 0.5]]));
      K.timp(t, 0.45, 100, 0.4); K.timp(t + 0.28, 0.5, 110, 0.4); K.nz(t + 0.28, 0.5, { ft: 'highpass', f: 5000, gain: 0.05, a: 0.02, rv: 0.4 }); },
    dice(K, t) { // Wuerfel rollen ueber Holz
      let tt = t, sp = 0.085, g = 0.5; K.nz(t, 0.75, { color: 'brown', ft: 'bandpass', f: 380, q: 0.7, gain: 0.25, a: 0.03, am: { r: 24, d: 0.7 } });
      for (let i = 0; i < 15; i++) { const f = 700 + K.rng() * 1900; K.nz(tt, 0.04, { ft: 'bandpass', f, q: 3, gain: g * 0.4, a: 0.001, rv: 0.1 }); K.osc(tt, 0.06, { f: 200 + K.rng() * 350, f1: 120, gain: g * 0.28, a: 0.001, lp: 900 }); tt += sp * (0.7 + K.rng() * 0.6); sp *= 0.84; g *= 0.93; }
      K.nz(tt, 0.05, { ft: 'bandpass', f: 1100, q: 2, gain: 0.35, a: 0.001 }); K.thud(tt, 260, 0.1, 0.25, { type: 'triangle' }); },
    battlefield(K, t, I) {
      K.thud(t, 72, 1.0, 0.7, { dist: 0.5, rv: 0.5 }); K.osc(t, 1.0, { f: 38, f1: 26, gain: 0.5, a: 0.006 }); K.nz(t, 0.8, { color: 'brown', ft: 'lowpass', f: 400, f1: 70, gain: 0.55, a: 0.004, rv: 0.4 });
      K.nz(t + 0.04, 0.9, { color: 'pink', ft: 'bandpass', f: 220, q: 5, gain: 0.07, a: 0.1, rv: 0.3 }); K.nz(t + 0.06, 0.7, { ft: 'highpass', f: 3000, f1: 1000, gain: 0.05, a: 0.03, rv: 0.5 });
      for (let i = 0; i < 6; i++) K.click(t + 0.12 + K.rng() * 0.5, 600 + K.rng() * 1400, 0.1); },
    showdown(K, t) {
      K.osc(t, 0.95, { type: 'sawtooth', f: 73.4, gain: 0.09, a: 0.2, r: 0.4, lp: 250, lp1: 1000, rv: 0.4 }); K.osc(t, 0.95, { type: 'sawtooth', f: 110, det: 7, gain: 0.07, a: 0.22, r: 0.4, lp: 250, lp1: 1000, rv: 0.4 });
      K.nz(t, 0.9, { ft: 'bandpass', f: 300, f1: 2600, q: 1.2, gain: 0.12, a: 0.5, rv: 0.4 }); K.timp(t + 0.7, 0.55, 88, 0.45); K.nz(t + 0.7, 0.3, { ft: 'highpass', f: 4000, gain: 0.04, a: 0.01, rv: 0.4 }); },
    victory(K, t) {   // Leitmotiv in D-Dur, aufsteigend, Schlussakkord
      [50, 54, 57].forEach(m => K.pad(t, 3.8, mf(m), 0.05, 0.6));
      const mel = [[62, 0, 0.45], [66, 0.45, 0.15], [69, 0.6, 0.6], [71, 1.2, 0.3], [73, 1.5, 0.3], [74, 1.9, 1.8]];
      mel.forEach(m => { K.brass(t + 0.15 + m[1], m[2], mf(m[0]), 0.1, 0.45); K.brass(t + 0.15 + m[1], m[2], mf(m[0] + 12), 0.04, 0.45); K.bell(t + 0.15 + m[1], mf(m[0] + 24), 1.4, 0.03, 0.6, [[1, 1, 1], [2.76, 0.25, 0.5]]); });
      for (let i = 0; i < 8; i++) K.timp(t + i * 0.075, 0.2 + i * 0.03, 92 + i * 2, 0.3);
      K.timp(t + 2.05, 0.6, 73.4, 0.5); K.taiko(t + 2.05, 0.4); K.nz(t + 2.05, 1.8, { ft: 'highpass', f: 5000, gain: 0.05, a: 0.1, rv: 0.5 });
      [86, 90, 93, 98].forEach((m, i) => K.harp(t + 2.3 + i * 0.1, mf(m), 0.06, 0.6)); },
    defeat(K, t) {   // Leitmotiv gespiegelt, faellt nach d-Moll
      [38, 50, 53, 57].forEach((m, i) => K.pad(t + i * 0.08, 3.4, mf(m), 0.045, 0.6));
      [[69, 0], [65, 0.55], [64, 1.1], [62, 1.7]].forEach(n => { K.horn(t + n[1], 1.2, mf(n[0] - 12), 0.07, 0.6, 0.18); K.bell(t + n[1], mf(n[0]), 1.8, 0.03, 0.7, [[1, 1, 1], [2.4, 0.3, 0.6]]); });
      K.timp(t, 0.5, 73.4, 0.5); K.gong(t + 1.7, 110, 3, 0.12, 0.7); K.osc(t + 1.7, 1.8, { f: 73.4, f1: 36.7, gain: 0.3, a: 0.01 }); }
  };
  /* ------------------------------------------------------------ Foley (ueberschreibt/ergaenzt SFX): Papier, Filz, Kristall, Muenzen; nie Piepser */
  // Kartenrutschen ueber Filz: Rauschband mit Faser-Rauheit (schnelle AM), leichter Aufwaertsschwung
  function slide(K, t, dur, g, f0, f1, rough) { K.nz(t, dur, { color: 'pink', ft: 'bandpass', f: f0, f1, fd: dur, q: 0.8, gain: g, a: dur * 0.35, r: dur * 0.4, am: { r: 55 + K.rng() * 40, d: rough == null ? 0.55 : rough }, rv: 0.08 }); K.nz(t, dur, { color: 'brown', ft: 'lowpass', f: 700, gain: g * 0.6, a: dur * 0.3, r: dur * 0.5 }); }
  // Papier-Kontakt (Kante/Ecke): kurzer heller Klack + Papierraunen
  function paperTap(K, t, g, f) { f = f || 3200; K.nz(t, 0.03, { color: 'white', ft: 'bandpass', f, q: 1.1, gain: g, a: 0.0008 }); K.nz(t + 0.004, 0.06, { color: 'pink', ft: 'highpass', f: 1400, gain: g * 0.35, a: 0.003, am: { r: 120, d: 0.7 } }); }
  // Weicher Tisch-Aufschlag (Filz/Holz): Koerper + Dumpfheit
  function felt(K, t, g, f) { f = f || 150; K.osc(t, 0.14, { f: f * 1.5, f1: f, fd: 0.05, gain: g, a: 0.001, lp: f * 3 }); K.nz(t, 0.05, { color: 'brown', ft: 'lowpass', f: 1100, gain: g * 0.9, a: 0.001 }); }
  // Kristall-Chime (Glasglocke): Teiltoene nicht ganzzahlig, schnelles Anschlagsknacken
  function crystal(K, t, f, g, dur, rv) { dur = dur || 1.4; K.bell(t, f, dur, g, rv == null ? 0.6 : rv, [[1, 1, 1], [2.756, 0.34, 0.55], [5.404, 0.14, 0.32], [8.93, 0.05, 0.16]]); K.nz(t, 0.012, { ft: 'highpass', f: 5000, gain: g * 1.4, a: 0.0005 }); }
  const FOLEY = {
    click(K, t) { K.nz(t, 0.02, { color: 'white', ft: 'bandpass', f: 1900, q: 1.5, gain: 0.16, a: 0.001 }); K.osc(t, 0.05, { f: 250, f1: 150, gain: 0.1, a: 0.002, lp: 700 }); },
    hover(K, t) { K.nz(t, 0.045, { color: 'pink', ft: 'bandpass', f: 4300, q: 0.7, gain: 0.05, a: 0.012, r: 0.02 }); },
    error(K, t) { felt(K, t, 0.4, 96); felt(K, t + 0.085, 0.34, 82); K.nz(t, 0.2, { color: 'brown', ft: 'lowpass', f: 380, gain: 0.25, a: 0.004 }); },
    draw(K, t) { slide(K, t, 0.2, 0.42, 1100, 3600, 0.5); paperTap(K, t + 0.17, 0.2, 2800); felt(K, t + 0.19, 0.1, 190); },
    hand(K, t) { slide(K, t, 0.1, 0.32, 1500, 3200, 0.5); paperTap(K, t + 0.085, 0.16, 3400); },
    flick(K, t, I) { K.nz(t, 0.08, { color: 'white', ft: 'bandpass', f: 1800, f1: 6000, fd: 0.08, q: 1.2, gain: 0.3, a: 0.004, rv: 0.12 }); paperTap(K, t + 0.01, 0.22, 3800); },
    slide(K, t) { slide(K, t, 0.34, 0.4, 700, 2200, 0.6); felt(K, t + 0.33, 0.08, 170); },
    place(K, t, I) { const k = 0.8 + I * 0.3; paperTap(K, t, 0.3 * k, 2600); felt(K, t + 0.002, 0.4 * k, 135); K.nz(t + 0.01, 0.12, { color: 'pink', ft: 'lowpass', f: 2200, f1: 500, gain: 0.1 * k, a: 0.004, rv: 0.1 }); },
    shuffle(K, t) { // Riffle: schnelle Papierklicks, dann Bruecke und Aufstossen
      const n = 22; for (let i = 0; i < n; i++) { const tt = t + i * (0.026 - i * 0.0004) + K.rng() * 0.006; K.nz(tt, 0.022, { color: 'white', ft: 'bandpass', f: 2000 + K.rng() * 2800, q: 1.4, gain: 0.13 + K.rng() * 0.06, a: 0.0006 }); }
      K.nz(t, 0.58, { color: 'pink', ft: 'bandpass', f: 1500, f1: 3600, fd: 0.55, q: 0.7, gain: 0.16, a: 0.12, r: 0.12, am: { r: 70, d: 0.6 } });
      const b = t + 0.62; slide(K, b, 0.22, 0.28, 900, 2800, 0.6); [0, 0.1, 0.2].forEach((d, i) => { paperTap(K, b + 0.25 + d, 0.2 - i * 0.04, 2400 + i * 300); felt(K, b + 0.25 + d, 0.12, 150); }); },
    play(K, t, I, D) { const k = 0.8 + I * 0.4;
      FOLEY.place(K, t, I); K.thud(t, 110, 0.35, 0.28 * k, { rv: 0.2, lp: 400 }); K.nz(t + 0.01, 0.4, { color: 'pink', ft: 'bandpass', f: 600, f1: 2400, fd: 0.35, q: 0.9, gain: 0.07, a: 0.1, rv: 0.4 });
      if (D) tint(K, t + 0.05, D, I); },
    rune_channel(K, t, I, D) { const f = DOMF[D] || 880;
      K.nz(t, 0.02, { color: 'white', ft: 'bandpass', f: 1400, q: 2, gain: 0.12, a: 0.001 }); K.osc(t, 0.07, { f: 190, f1: 140, gain: 0.1, a: 0.002, lp: 600 });   // Steinchen klackt
      crystal(K, t + 0.015, f * 2, 0.085, 1.5, 0.65); crystal(K, t + 0.05, f * 3.01, 0.03, 1.0, 0.7);
      K.nz(t + 0.03, 0.5, { color: 'pink', ft: 'bandpass', f: 4200, f1: 7500, q: 2, gain: 0.025, a: 0.12, r: 0.25, rv: 0.6 }); },
    rune_exhaust(K, t, I, D) { const f = DOMF[D] || 880;
      crystal(K, t, f * 1.5, 0.05, 0.5, 0.35); K.nz(t, 0.28, { color: 'pink', ft: 'lowpass', f: 3500, f1: 300, fd: 0.25, gain: 0.1, a: 0.003 }); felt(K, t + 0.02, 0.18, 130); },
    rune_recycle(K, t, I, D) { const f = DOMF[D] || 880;
      K.nz(t, 0.5, { color: 'pink', ft: 'bandpass', f: 700, f1: 4200, fd: 0.3, q: 1.8, gain: 0.13, a: 0.1, r: 0.2, am: { r: 9, d: 0.35 }, rv: 0.4 });
      crystal(K, t + 0.22, f * 2, 0.05, 1.0, 0.65); crystal(K, t + 0.34, f * 1.5, 0.04, 1.0, 0.65); },
    chain_add(K, t, I) { const f = [587.3, 698.5, 784, 880, 1046.5, 1174.7][Math.round(clamp(I, 0, 1) * 5)];
      felt(K, t, 0.34, 170); paperTap(K, t, 0.2, 3000); crystal(K, t + 0.02, f, 0.05, 0.9, 0.5); K.nz(t, 0.2, { color: 'pink', ft: 'bandpass', f: 500, f1: 2200, q: 1, gain: 0.05, a: 0.05 }); },
    chain_resolve(K, t) { K.nz(t, 0.5, { color: 'pink', ft: 'bandpass', f: 600, f1: 5000, fd: 0.4, q: 1.1, gain: 0.16, a: 0.1, r: 0.2, rv: 0.4 }); crystal(K, t + 0.2, 880, 0.06, 1.2, 0.6); crystal(K, t + 0.32, 1174.7, 0.04, 1.2, 0.65); felt(K, t + 0.03, 0.14, 120); },
    whoosh(K, t, I) { const k = 0.7 + I * 0.5; K.nz(t, 0.7, { color: 'pink', ft: 'bandpass', f: 300, f1: 3200, fd: 0.55, q: 0.9, gain: 0.3 * k, a: 0.25, r: 0.3, rv: 0.35 }); K.nz(t + 0.1, 0.5, { color: 'white', ft: 'highpass', f: 3500, f1: 9000, gain: 0.04 * k, a: 0.2, r: 0.2, rv: 0.5 }); },
    coin(K, t, I) { const n = 2 + Math.round(I * 2); for (let i = 0; i < n; i++) { const tt = t + i * (0.045 + K.rng() * 0.03), f = 3100 + K.rng() * 1500;
      K.bell(tt, f, 0.5, 0.05 * (1 - i * 0.18), 0.35, [[1, 1, 1], [2.32, 0.5, 0.6], [4.1, 0.25, 0.4], [6.3, 0.1, 0.25]]); K.nz(tt, 0.012, { color: 'white', ft: 'highpass', f: 5500, gain: 0.12, a: 0.0005 }); } },
    toy_coin(K, t, I) { FOLEY.coin(K, t, I * 0.4); },
    toy_coinring(K, t, I) { K.bell(t, 2700 + I * 800, 0.7, 0.04, 0.4, [[1, 1, 1], [2.32, 0.45, 0.6], [4.1, 0.2, 0.4]]); },
    move(K, t) { slide(K, t, 0.24, 0.3, 450, 1500, 0.4); felt(K, t + 0.2, 0.2, 120); K.nz(t + 0.2, 0.05, { color: 'pink', ft: 'bandpass', f: 1100, q: 1, gain: 0.08, a: 0.002 }); },
    hide(K, t) { slide(K, t, 0.18, 0.3, 2800, 700, 0.5); felt(K, t + 0.15, 0.2, 140); K.nz(t + 0.05, 0.4, { color: 'pink', ft: 'lowpass', f: 1400, f1: 200, gain: 0.07, a: 0.05, rv: 0.4 }); },
    equip(K, t) { // Metall auf Leder: Klirren + Schnalle, dumpf
      K.nz(t, 0.02, { color: 'white', ft: 'highpass', f: 3500, gain: 0.25, a: 0.001 }); [[2100, 0.2], [3300, 0.28], [4700, 0.16]].forEach(p => K.bell(t, p[0], p[1], 0.03, 0.3, [[1, 1, 1], [2.3, 0.4, 0.5]]));
      felt(K, t + 0.01, 0.3, 190); K.nz(t + 0.09, 0.03, { color: 'white', ft: 'bandpass', f: 2600, q: 2, gain: 0.2, a: 0.001 }); felt(K, t + 0.1, 0.16, 170); },
    turn(K, t) { K.nz(t, 0.5, { color: 'pink', ft: 'bandpass', f: 250, f1: 2400, q: 0.9, gain: 0.1, a: 0.35, rv: 0.4 }); const g = t + 0.5;
      K.gong(g, 146.8, 3.2, 0.14, 0.7); K.osc(g, 1.6, { f: 70, f1: 45, gain: 0.3, a: 0.005 }); K.nz(g, 0.05, { ft: 'bandpass', f: 1800, q: 0.8, gain: 0.18, a: 0.001 }); crystal(K, g + 0.02, 880, 0.04, 2, 0.7); }
  };
  Object.assign(SFX, FOLEY);
  const ALIAS = { chain: 'chain_add', resolve: 'chain_resolve', rune: 'rune_channel', channel: 'rune_channel', exhaust: 'rune_exhaust', recycle: 'rune_recycle', land: 'unit', cast: 'spell', hit: 'damage', die: 'death', lose: 'defeat', win: 'victory', gong: 'turn', fanfare: 'score', ui_click: 'click', ui_hover: 'hover', cardplay: 'play', draw_card: 'draw', to_hand: 'hand', bf: 'battlefield', roll: 'dice', capture: 'conquer', shield: 'block', card_slide: 'slide', card_flick: 'flick', card_place: 'place', shuffle_deck: 'shuffle', coins: 'coin', magic: 'whoosh', sword: 'clash' };
  const GAP = { flick: 70, slide: 120, place: 60, shuffle: 600, coin: 80, whoosh: 120, toy_coin: 70, toy_coinring: 90, toy_chip: 50, toy_die: 60, toy_bell: 350, toy_ball: 90, toy_feather: 300, toy_pop: 150, critter_squeak: 180, critter_chirp: 200, critter_whirr: 400, critter_cheer: 900, critter_purr: 420, critter_mew: 260, critter_yip: 260, critter_notice: 300, critter_love: 500, critter_munch: 160, critter_yawn: 1200, critter_sad: 1500, critter_thud: 120, critter_boop: 140, critter_sniff: 500, critter_pad: 110, critter_blub: 300, click: 40, hover: 60, draw: 70, hand: 60, unit: 90, play: 90, spell: 100, projectile: 80, impact: 60, clash: 60, block: 60, damage: 60, death: 100, rune_channel: 50, rune_exhaust: 50, rune_recycle: 50, chain_add: 100, chain_resolve: 100, move: 90, showdown: 400, score: 250, turn: 700, victory: 2500, defeat: 2500, error: 200, hide: 120, battlefield: 300, dice: 400, conquer: 600, hold: 600, trigger: 120, heal: 120, equip: 90 };
  const TRIM = { click: 3.2, hover: 9, hand: 3, rune_channel: 1.5, rune_exhaust: 1.91, rune_recycle: 0.96, projectile: 2.2, chain_add: 2, chain_resolve: 0.77, dice: 0.99, clash: 2.19, spell: 2.14, move: 1.23, hide: 1.03, block: 1.92, equip: 1.3, error: 1, heal: 1.4, draw: 1.53, critter_squeak: 1.36, critter_chirp: 1.55, critter_whirr: 1.74, critter_purr: 0.84, critter_mew: 1.35, critter_notice: 1.64, critter_love: 0.58, critter_munch: 1.3, critter_yawn: 1.41, critter_sad: 1.62, critter_thud: 1.4, critter_blub: 1.3, critter_boop: 3.05, critter_sniff: 2.43, critter_pad: 5, toy_chip: 4.79, toy_die: 5, toy_ball: 4.03, toy_feather: 4.62, toy_pop: 2.45, critter_cheer: 1.62, impact: 1.38, damage: 1.26, conquer: 0.81, showdown: 0.81, victory: 0.81, flick: 3.02, slide: 1.36, place: 1.64, play: 1.43, whoosh: 1.6, coin: 1.4, toy_coin: 0.73, toy_coinring: 2.95 };
  const PRIO = { victory: 3, defeat: 3, turn: 3, score: 3, conquer: 3, hold: 3, battlefield: 3, spell: 2, unit: 2, damage: 2, death: 2, play: 2 };

  /* ------------------------------------------------------------ Musik: komponierte, adaptive Partitur (D-Moll / D-Dur), 6 Abschnitte, Ereignisschlange mit 25-ms-Taktgeber
     EIN Taktgeber, mehrere Schichten (Drohne, Pad, Chor, Streicher, Harfe, Melodie, Puls, Rahmentrommel, Kriegstrommeln, Horn, FX).
     Stimmung = Mischtabelle der Schichten (weiche Ueberblendung per Gain-Rampen); Kontext (Gegnerzug, Punktestand >= 6) faerbt die Mischung.
     Harmonik: i-VII-VI-v und Verwandte (Pool je Stimmung, pro 8-Takte-Phrase gewuerfelt), Leitmotiv (8 Takte) mit Variation je Phrase. */
  const KEY = 50;   // D
  const SC = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] };
  const deg = (root, sc, d) => root + 12 * Math.floor(d / 7) + SC[sc][((d % 7) + 7) % 7];
  const PR = { minor: [[0, 6, 5, 4], [0, 5, 2, 6], [0, 3, 6, 2], [0, 2, 5, 6], [0, 5, 0, 4], [5, 6, 0, 4]], major: [[0, 4, 5, 3], [0, 3, 4, 0], [0, 5, 3, 4]] };
  const LAYERS = ['drone', 'pad', 'choir', 'strings', 'harp', 'mel', 'pulse', 'perc', 'drums', 'horn', 'fx'];
  const MIX = {
    lobby:   { bpm: 58, sc: 'minor', pr: [0, 1], drone: 0.9, pad: 0.8, choir: 0.55, strings: 0.25, harp: 0.8, mel: 0.7, pulse: 0, perc: 0.25, drums: 0, horn: 0, fx: 0.25, fade: 3.5 },
    calm:    { bpm: 64, sc: 'minor', pr: [0, 1, 2], drone: 0.8, pad: 0.7, choir: 0.3, strings: 0.2, harp: 0.75, mel: 0.55, pulse: 0, perc: 0.35, drums: 0, horn: 0, fx: 0.15, fade: 3.5 },
    opp:     { bpm: 62, sc: 'minor', pr: [2, 4, 0], drone: 0.95, pad: 0.6, choir: 0, strings: 0.3, harp: 0.3, mel: 0.2, pulse: 0.35, perc: 0.12, drums: 0, horn: 0, fx: 0.2, fade: 3 },
    tension: { bpm: 84, sc: 'minor', pr: [4, 2, 1], drone: 0.9, pad: 0.5, choir: 0.2, strings: 0.7, harp: 0.25, mel: 0.15, pulse: 0.9, perc: 0.55, drums: 0.2, horn: 0, fx: 0.6, fade: 2.5 },
    combat:  { bpm: 116, sc: 'minor', pr: [2, 4, 0], drone: 0.6, pad: 0.4, choir: 0.45, strings: 0.8, harp: 0, mel: 0.7, pulse: 1, perc: 0.3, drums: 1, horn: 0.7, fx: 0.7, fade: 1.6 },
    climax:  { bpm: 96, sc: 'minor', pr: [1, 0, 3], drone: 0.8, pad: 0.8, choir: 0.7, strings: 0.85, harp: 0.6, mel: 0.8, pulse: 0.55, perc: 0.6, drums: 0.25, horn: 0.5, fx: 0.5, fade: 2.5 },
    victory: { bpm: 88, sc: 'major', pr: [0, 1], drone: 0.6, pad: 1, choir: 1, strings: 0.8, harp: 1, mel: 1, pulse: 0, perc: 0.4, drums: 0.3, horn: 0.8, fx: 0.4, fade: 0.9 },
    defeat:  { bpm: 50, sc: 'minor', pr: [5, 0], drone: 1, pad: 0.8, choir: 0.5, strings: 0.3, harp: 0.15, mel: 0.5, pulse: 0, perc: 0.15, drums: 0, horn: 0, fx: 0.2, fade: 1.6 }
  };
  const MOODS = MIX, MTRIM = 2.3, MLV = { lobby: 1, calm: 1.1, opp: 1.1, tension: 1, combat: 0.7, climax: 0.9, victory: 0.9, defeat: 1.1 };
  // Mischung fuer Stimmung + Kontext ({opp, hi}); 'hi' (Punktestand >= 6) zieht Richtung 'climax', Gegnerzug daempft Melodie/Chor
  function mixFor(mood, ctx) {
    const base = MIX[mood] || MIX.calm, m = Object.assign({}, base); ctx = ctx || {};
    if (ctx.opp && (mood === 'calm' || mood === 'lobby')) { const o = MIX.opp; LAYERS.forEach(k => { m[k] = o[k]; }); m.pr = o.pr; m.bpm = o.bpm; }
    if (ctx.hi && mood !== 'victory' && mood !== 'defeat') { const C = MIX.climax, w = (mood === 'combat') ? 0.25 : 0.6; LAYERS.forEach(k => { m[k] = clamp(m[k] + (C[k] - m[k]) * w, 0, 1); }); m.bpm = base.bpm * (mood === 'combat' ? 1.03 : 1.1); }
    return m;
  }
  // Leitmotiv: je Takt [Stufe, Startschlag, Dauer in Schlaegen]
  const THEME = [
    [[0, 0, 1.5], [2, 1.5, 0.5], [4, 2, 2]], [[3, 0, 1], [2, 1, 1], [0, 2, 2]],
    [[1, 0, 1.5], [3, 1.5, 0.5], [6, 2, 2]], [[5, 0, 1], [4, 1, 1], [3, 2, 2]],
    [[5, 0, 1.5], [7, 1.5, 0.5], [10, 2, 2]], [[9, 0, 1], [8, 1, 1], [7, 2, 2]],
    [[8, 0, 1.5], [6, 1.5, 0.5], [4, 2, 1], [6, 3, 1]], [[4, 0, 2], [5, 2, 1], [6, 3, 1]]
  ];
  // Faerbung eines Melodietons gegen den Akkord: Halbton-Reibung wird zum Akkordton aufgeloest
  function fitTone(m, ns) { const pc = ((m % 12) + 12) % 12; let best = null; for (let i = 0; i < ns.length; i++) { const cp = ((ns[i] % 12) + 12) % 12, d = (pc - cp + 12) % 12; if (d === 0) return m; if (d === 1) best = -1; else if (d === 11 && best == null) best = 1; } return best == null ? m : m + best; }
  // Phrase-Variationen des Leitmotivs: 0 Original, 1 Original + Glocken-Oktave, 2 Atempause (nur Echo), 3 gespiegelt, 4 Terz hoeher
  const VAR = ['orig', 'bells', 'rest', 'inv', 'third'];
  // Plucked string: Karplus-Strong (vorgerechnete Puffer, je Ton gecacht -> wenig CPU)
  function pluckBuf(G, midi) {
    const key = 'p' + midi; if (G.pl[key]) return G.pl[key];
    if (G.plN > 70) { G.pl = {}; G.plN = 0; }
    const c = G.ctx, sr = c.sampleRate, f = mf(midi), N = Math.max(4, Math.round(sr / f - 0.5)), len = Math.floor(sr * (f < 200 ? 3.2 : 2.4)), b = c.createBuffer(1, len, sr), d = b.getChannelData(0), r = mulberry(midi * 977);
    const ring = new Float32Array(N); let prev = 0; for (let i = 0; i < N; i++) { const x = r() * 2 - 1; prev = prev * 0.55 + x * 0.45; ring[i] = prev; }   // vorgefiltertes Anzupfen
    let p = 0, last = ring[N - 1], damp = 0.9972 - Math.min(0.004, f / 90000);
    for (let i = 0; i < len; i++) { const cur = ring[p], o = (cur + last) * 0.5 * damp; ring[p] = o; last = cur; d[i] = cur; p = p + 1 === N ? 0 : p + 1; }
    const fade = Math.floor(sr * 0.05); for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
    b.actualF = sr / (N + 0.5); G.pl[key] = b; G.plN++; return b;
  }
  const VOW = { ah: [[800, 1, 9], [1150, 0.5, 11], [2900, 0.12, 14]], oh: [[500, 1, 8], [800, 0.4, 10], [2800, 0.07, 14]], oo: [[330, 1, 8], [650, 0.22, 10], [2700, 0.04, 14]], eh: [[600, 1, 9], [1700, 0.35, 11], [2600, 0.1, 14]] };
  function scoreVoices(K) {
    const c = K.c, G = K.G, V = {};
    // Gezupfte Saite (Harfe/Laute) via Puffer
    V.pluck = (t, midi, g, o) => { o = o || {};
      const s = c.createBufferSource(), b = pluckBuf(G, midi); s.buffer = b; s.playbackRate.value = mf(midi) / b.actualF * (1 + (K.rng() - 0.5) * 0.002);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp || Math.min(9000, mf(midi) * 6); lp.Q.value = 0.4;
      const e = c.createGain(), dur = o.dur || (midi < 55 ? 2.6 : 1.9); e.gain.setValueAtTime(g, t); e.gain.setTargetAtTime(0.0001, t + dur * 0.35, dur * 0.28);
      s.connect(lp); lp.connect(e); e.connect(K.out.in); if (K.out.send) { const sg = c.createGain(); sg.gain.value = o.rv == null ? 0.7 : o.rv; e.connect(sg); sg.connect(K.out.send); }
      s.start(t); s.stop(t + dur + 0.3); K.trk(s); return s; };
    // Chor: Saege durch parallele Formantfilter (a/o/u/e), langsames Anschwellen, Vibrato
    V.choir = (t, d, m, g, vow) => { const f = mf(m), F = VOW[vow || 'ah'], a = Math.min(1.3, d * 0.42), r = Math.min(1.6, d * 0.45);
      const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.setValueAtTime(g, Math.max(t + a, t + d - r)); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
      const mix = c.createGain(); mix.gain.value = 1; F.forEach(p => { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = p[0]; bp.Q.value = p[2]; const pg = c.createGain(); pg.gain.value = p[1]; mix.connect(bp); bp.connect(pg); pg.connect(e); });
      const end = t + d + 0.1, oscs = [];
      [-8, 6].forEach(det => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(mix); oscs.push(o); });
      const lf = c.createOscillator(), ld = c.createGain(); lf.frequency.value = 4.6 + K.rng() * 0.8; ld.gain.setValueAtTime(0, t); ld.gain.linearRampToValueAtTime(14, t + a + 0.4); lf.connect(ld); oscs.forEach(o => ld.connect(o.detune)); oscs.push(lf);
      e.connect(K.out.in); if (K.out.send) { const sg = c.createGain(); sg.gain.value = 0.9; e.connect(sg); sg.connect(K.out.send); }
      oscs.forEach(o => { o.start(t); o.stop(end); K.trk(o); }); };
    // Streicher / Cello / Horn (gefilterte Saegen)
    V.strings = (t, d, m, g) => [-7, 7].forEach(x => K.osc(t, d, { type: 'sawtooth', f: mf(m), det: x, gain: g, a: Math.min(1.1, d * 0.4), r: Math.min(1.2, d * 0.4), lp: 1500, lq: 0.5, vib: { r: 5.2, d: 6 }, rv: 0.7 }));
    V.cello = (t, d, m, g) => K.osc(t, d, { type: 'sawtooth', f: mf(m), gain: g, a: 0.05, r: Math.min(0.2, d * 0.4), lp: mf(m) * 3.2, lp1: mf(m) * 1.6, lq: 0.7, vib: { r: 5, d: 5 }, rv: 0.35 });
    V.horn = (t, d, m, g) => [-5, 5].forEach(x => K.osc(t, d, { type: 'sawtooth', f: mf(m), det: x, gain: g, a: Math.min(0.25, d * 0.4), r: Math.min(0.5, d * 0.4), lp: mf(m) * 1.4, lp1: Math.min(mf(m) * 4.5, 2800), lq: 0.9, vib: { r: 5, d: 6 }, rv: 0.5 }));
    // Holzfloete (Leitstimme): Sinus + leise Oktave, verzoegertes Vibrato, etwas Atem
    V.flute = (t, d, m, g) => { const f = mf(m), a = Math.min(0.07, d * 0.3), r = Math.min(0.25, d * 0.45); K.osc(t, d, { type: 'triangle', f, gain: g, a, r, lp: Math.min(4200, f * 4), vib: { r: 5.1, d: 7 }, rv: 0.55 }); K.osc(t, d * 0.8, { f: f * 2, gain: g * 0.18, a: a * 1.5, r, rv: 0.5 }); K.nz(t, Math.min(0.18, d), { color: 'pink', ft: 'bandpass', f: f * 2, q: 3, gain: g * 0.45, a: 0.02, rv: 0.3 }); };
    V.tick = (t, g) => K.nz(t, 0.045, { color: 'pink', ft: 'bandpass', f: 1700, q: 3.5, gain: g, a: 0.001, rv: 0.25 });
    V.bell = (t, m, g) => K.bell(t, mf(m), 2.4, g, 0.7, [[1, 1, 1], [2.76, 0.2, 0.45], [5.4, 0.07, 0.25]]);
    V.drum = (t, g, f) => { f = f || 80; K.osc(t, 0.5, { f: f * 1.6, f1: f, fd: 0.09, gain: g, a: 0.003, lp: 420, rv: 0.35 }); K.nz(t, 0.05, { color: 'brown', ft: 'lowpass', f: 900, gain: g * 0.6, a: 0.002 }); };
    V.shaker = (t, g) => K.nz(t, 0.07, { ft: 'bandpass', f: 6200, q: 0.9, gain: g, a: 0.012, rv: 0.2 });
    V.roll = (t, d, g0, g1, n) => { for (let i = 0; i < n; i++) K.timp(t + d * i / n, g0 + (g1 - g0) * i / Math.max(1, n - 1), 82 + i, 0.3); };
    return V;
  }
  const HARP_PAT = [[0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 1, 3, 2, 1, 3, 2], [0, 1, 2, 1, 3, 2, 1, 2], [0, 2, 3, 2, 1, 2, 3, 1]];
  const KICKS = [[1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0]];
  const PUL = { tension: [1, 0, 1, 1, 0, 1, 0, 1], combat: [1, 0, 1, 1, 0, 1, 1, 0], opp: [1, 0, 0, 0, 1, 0, 0, 0], calm: [1, 0, 0, 0, 1, 0, 0, 0], climax: [1, 0, 1, 1, 0, 1, 1, 0] };
  // Zweites Thema (Bruecke)
  const BTHEME = [
    [[4, 0, 1], [5, 1, 1], [7, 2, 2]], [[6, 0, 1.5], [4, 1.5, 0.5], [2, 2, 2]],
    [[3, 0, 1], [4, 1, 1], [5, 2, 2]], [[4, 0, 3], [2, 3, 1]],
    [[7, 0, 1], [9, 1, 1], [11, 2, 2]], [[10, 0, 1.5], [9, 1.5, 0.5], [7, 2, 2]],
    [[8, 0, 1], [6, 1, 1], [5, 2, 2]], [[4, 0, 4]]
  ];
  // Form: sechs Abschnitte zu je 8 Takten (eigene Harmonik, Begleitfigur, Melodiebehandlung, Instrumentierung).
  // Nach dem ersten Durchlauf entfaellt die Einleitung. mask = Faktor auf die Stimmungs-Mischung (nur in ruhigen Stimmungen).
  const SECTIONS = [
    { name: 'dawn', pr: [0, 5, 2, 6], arp: 0, mel: 'call', mask: { choir: 0.5, strings: 0.4, harp: 0.75, perc: 0, fx: 1.3 } },
    { name: 'theme', pr: [0, 6, 5, 4], arp: 1, mel: 'theme', mask: { pad: 0.85, choir: 0.45, strings: 0.6, mel: 1.25, perc: 1.1 } },
    { name: 'journey', pr: [0, 3, 6, 2], arp: 2, mel: 'counter', mask: { pad: 0.75, choir: 0, strings: 1.8, perc: 1.3, harp: 1.1 } },
    { name: 'hall', pr: [5, 2, 3, 4], arp: 3, mel: 'augment', mask: { choir: 2, pad: 1.15, harp: 0.55, perc: 0, strings: 0.8, fx: 1.4 } },
    { name: 'reprise', pr: [0, 6, 5, 6], arp: 1, mel: 'harmony', mask: { choir: 1.2, strings: 1.5, harp: 0.9, mel: 1.2, perc: 1.1 }, add: { horn: 0.3 } },
    { name: 'wander', pr: [5, 6, 2, 4], arp: 2, mel: 'bridge', mask: { pad: 0.9, choir: 0.3, strings: 1.2, mel: 1.2, perc: 0.8 } }
  ];
  const sectionOf = ph => ph < SECTIONS.length ? ph : 1 + (ph - 1) % (SECTIONS.length - 1);
  const SOFT = { lobby: 1, calm: 1, opp: 1 };
  const RANK = { lobby: 0, calm: 0, opp: 0, defeat: 0, tension: 1, climax: 2, combat: 2, victory: 2 };
  // Ein Takt: reiht jede Note als Ereignis ein (S.at), damit Knoten erst kurz vor dem Erklingen entstehen
  function scoreBar(S, c) {
    const M = S.M, mix = S.eff, t0 = c.t0, spb = c.spb, ns = c.ns, r = c.r, pb = c.bar % 8, ph = c.ph, sec = c.sec, tone = M.mood, soft = !!SOFT[tone];
    const Vl = k => S.Vk[k] || (S.Vk[k] = scoreVoices(S.L[k].K)), on = k => mix[k] > 0.02, at = (t, f) => S.at(t, f);
    const chordStart = pb % 2 === 0 || c.restart, cdur = spb * (pb % 2 ? 4 : 8) + 1.8, lowM = ns[0] - 12, hum = () => (r() - 0.5) * 0.012;
    if (on('drone') && chordStart) { const K = S.L.drone.K; at(t0, t => { K.osc(t, cdur, { f: mf(lowM - 12), gain: 0.10, a: 1.4, r: 1.8, rv: 0.15 }); K.osc(t, cdur, { type: 'triangle', f: mf(lowM), gain: 0.05, a: 1.4, r: 1.8, lp: 400, rv: 0.2 }); K.osc(t + spb, cdur - spb, { f: mf(lowM + 7), gain: 0.03, a: 2, r: 2, vib: { r: 0.2, d: 8 }, rv: 0.3 }); }); }
    if (on('pad') && chordStart) { const K = S.L.pad.K, vo = [ns[0], ns[1], ns[2], sec.name === 'hall' ? ns[0] + 14 : ns[0] + 12]; vo.forEach((m, i) => at(t0 + i * 0.05, t => K.pad(t, cdur, mf(m), 0.034, 0.65))); }
    if (on('choir') && chordStart) { const V = Vl('choir'), vow = ['ah', 'oh', 'oo', 'ah'][ph % 4]; at(t0 + 0.1, t => V.choir(t, cdur - 0.4, ns[2] + 12, 0.05, vow)); at(t0 + 0.25, t => V.choir(t, cdur - 0.6, ns[0] + 12, 0.04, vow)); if (sec.name === 'hall' || sec.name === 'reprise') at(t0 + 0.4, t => V.choir(t, cdur - 0.8, ns[1] + 12, 0.03, 'oh')); }
    if (on('strings') && chordStart) { const V = Vl('strings'); [ns[1] + 12, ns[2] + 12, ns[0] + 24].forEach((m, i) => at(t0 + i * 0.08, t => V.strings(t, cdur - 0.2, m, 0.014))); }
    if (on('horn') && chordStart) { const V = Vl('horn'); at(t0, t => V.horn(t, spb * 3.6, ns[0], 0.034)); if (pb % 2 === 0) at(t0 + spb * 4, t => V.horn(t, spb * 3.6, ns[2], 0.03)); }
    if (on('harp')) { const V = Vl('harp'), vo = [ns[0] + 12, ns[1] + 12, ns[2] + 12, ns[0] + 24];
      const pl = (tt, m, g) => { const t1 = tt + hum(), gg = g * (0.85 + r() * 0.3); at(t1, t => V.pluck(t, m, gg)); };
      const pat = HARP_PAT[(ph + (pb >> 1)) % 4], arp = soft ? sec.arp : (sec.arp % 2) + 1;
      if (arp === 0) { [0, 3, 5, 6].forEach((i, n) => pl(t0 + i * spb * 0.5, vo[pat[n]], n ? 0.13 : 0.2)); }
      else if (arp === 3) { [0, 2].forEach(b => vo.forEach((m, i) => pl(t0 + b * spb + i * 0.07, m + (b ? 12 : 0), b ? 0.08 : 0.15))); }
      else if (arp === 2) { for (let i = 0; i < 12; i++) { if (i % 3 && r() < 0.15) continue; const k = [0, 1, 2, 3, 2, 1][i % 6]; pl(t0 + i * spb / 3, vo[k] + (i >= 6 ? 12 : 0) * (pb % 2), i % 3 === 0 ? 0.16 : 0.09); } }
      else { for (let i = 0; i < 8; i++) { if (i % 4 && r() < 0.1) continue; pl(t0 + i * spb * 0.5, vo[pat[i]] + (i > 3 && pat[i] < 2 ? 12 : 0), i % 4 === 0 ? 0.2 : 0.13); } } }
    if (on('mel')) melodyBar(S, c, Vl('mel'), hum);
    if (on('pulse')) { const V = Vl('pulse'), pat = PUL[tone] || PUL.tension, e = spb * 0.5;
      for (let i = 0; i < 8; i++) if (pat[i]) { const m = lowM + (i === 6 ? 7 : 0) + (tone === 'combat' && i % 4 === 3 ? 12 : 0), g = i % 4 === 0 ? 0.07 : 0.045; at(t0 + i * e, t => V.cello(t, e * 0.8, m, g)); }
      if (tone === 'combat' || tone === 'climax') { const vo = [ns[0] + 24, ns[2] + 12, ns[1] + 24, ns[2] + 12]; for (let i = 0; i < 16; i++) { const m = vo[(i + ph) % 4]; at(t0 + i * spb * 0.25, t => V.pluck(t, m, i % 4 === 0 ? 0.07 : 0.04, { dur: 0.35, rv: 0.35 })); } } }
    if (on('perc')) { const V = Vl('perc'), lively = mix.perc > 0.3;
      at(t0, t => V.drum(t, 0.26, 74)); if (lively) { at(t0 + spb * 2.5, t => V.drum(t, 0.13, 82)); at(t0 + spb, t => V.tick(t, 0.05)); at(t0 + spb * 3, t => V.tick(t, 0.06)); }
      if (mix.perc > 0.45) at(t0 + spb * 1.5, t => V.drum(t, 0.09, 88));
      if (mix.perc > 0.2) for (let i = 1; i < 8; i += 2) { const g = 0.02 * Math.min(1, mix.perc * 1.6) * (0.8 + r() * 0.4); at(t0 + i * spb * 0.5 + hum(), t => V.shaker(t, g)); }
      if (pb === 7 && lively) [3, 3.5].forEach((b, i) => at(t0 + b * spb, t => V.drum(t, 0.09 + i * 0.05, 96 - i * 8))); }
    if (on('drums')) { const K = S.L.drums.K, V = Vl('drums'), s16 = spb * 0.25, kick = KICKS[ph % 2];
      for (let i = 0; i < 16; i++) if (kick[i]) at(t0 + i * s16, t => K.taiko(t, i === 0 ? 0.5 : i === 12 ? 0.36 : 0.22));
      if (tone === 'combat') { at(t0 + spb, t => V.shaker(t, 0.06)); at(t0 + spb * 3, t => V.shaker(t, 0.07)); }
      if (pb === 3 || pb === 7) at(t0 + spb * 3, t => V.roll(t, spb, 0.1, 0.28, 5)); }
    if (on('fx')) { const K = S.L.fx.K, V = Vl('fx');
      if (pb === 7) at(t0 + spb * 0.5, t => K.nz(t, spb * 3.4, { ft: 'bandpass', f: 400, f1: 5200, fd: spb * 3.4, q: 1, gain: 0.05, a: spb * 3, rv: 0.5 }));
      if (pb === 0 && c.bar > 0) at(t0, t => { K.nz(t, 1.6, { ft: 'highpass', f: 4800, gain: 0.03, a: 0.04, rv: 0.6 }); V.bell(t, ns[2] + 24, 0.025); });
      if (pb === 4 && r() < 0.6) { const m = ns[Math.floor(r() * 3)] + 36; at(t0 + spb, t => V.bell(t, m, 0.018)); } }
  }
  // Melodie: Leitmotiv bzw. zweites Thema, je Abschnitt anders behandelt
  function melodyBar(S, c, V, hum) {
    const M = S.M, mix = S.eff, t0 = c.t0, spb = c.spb, ns = c.ns, pb = c.bar % 8, tone = M.mood, up = ns.map(x => x + 12), at = (t, f) => S.at(t, f);
    const tn = dd => fitTone(deg(M.root + 12, M.sc, dd), up), lv = 0.4 + 0.6 * mix.mel, big = tone === 'combat' || tone === 'climax' || tone === 'victory';
    const kind = big || tone === 'tension' || tone === 'defeat' ? 'theme' : c.sec.mel;
    const each = (bar, fn, stretch, off) => bar.forEach((n, ni) => { const b = n[1] * (stretch || 1) - (off || 0); if (b >= 0 && b < 4) fn(tn(n[0]), t0 + b * spb + hum(), n[2] * spb * (stretch || 1), n, ni); });
    const lead = (m, t, d, g) => at(t, tt => V.flute(tt, d * 0.96, m, g)), pl = (m, t, g) => at(t, tt => V.pluck(tt, m, g)), bell = (m, t, g) => at(t, tt => V.bell(tt, m, g));
    if (big) each(THEME[pb], (m, t, d) => { at(t, tt => V.horn(tt, d * 0.95, m - 12, 0.05)); pl(m, t, 0.15); if (tone !== 'combat') bell(m + 12, t, 0.025); });
    else if (tone === 'defeat') each(THEME[pb], (m, t, d) => { at(t, tt => V.cello(tt, d * 1.8, m - 12, 0.07)); bell(m + 12, t, 0.02); });
    else if (tone === 'tension') each(THEME[pb], (m, t, d) => at(t, tt => V.cello(tt, d * 0.9, m - 12, 0.04)));
    else if (kind === 'call') { if (pb % 4 === 0) each(THEME[0], (m, t) => pl(m, t, 0.2 * lv)); else if (pb % 4 === 2) each(THEME[0], (m, t) => bell(m + 12, t, 0.022 * lv)); }
    else if (kind === 'theme') each(THEME[pb], (m, t, d, n) => { lead(m, t, d, 0.075 * lv); if (n[2] >= 2) bell(m + 12, t, 0.02 * lv); });
    else if (kind === 'counter') { const low = ns[(pb >> 1) % 2 ? 2 : 1]; at(t0, t => V.cello(t, spb * 3.8, low, 0.055 * lv)); if (pb % 4 === 3) each(THEME[pb], (m, t, d) => lead(m, t, d, 0.055 * lv)); else if (pb % 2) each([[4, 2, 0.5], [6, 2.5, 0.5], [7, 3, 1]], (m, t) => pl(m + 12, t, 0.11 * lv)); }
    else if (kind === 'augment') each(THEME[pb >> 1], (m, t, d) => { bell(m + 12, t, 0.035 * lv); lead(m, t, d, 0.045 * lv); }, 2, (pb % 2) * 4);
    else if (kind === 'harmony') each(THEME[pb], (m, t, d, n) => { lead(m, t, d, 0.07 * lv); pl(tn(n[0] - 2), t + 0.012, 0.13 * lv); if (n[2] >= 2) bell(m + 12, t, 0.022 * lv); });
    else each(BTHEME[pb], (m, t, d) => { lead(m, t, d, 0.07 * lv); pl(m - 12, t, 0.1 * lv); });
  }
  // Partitur-Zustand: Schichtbusse, Mischung, Taktgeber, Ereignisschlange
  function scoreNew(G, out, seed, instant) {
    const S = { G, out, seed: seed == null ? 20260 : seed >>> 0, bar: 0, next: 0, mood: 'calm', ctx: {}, mix: null, eff: null, M: null, L: {}, Vk: {}, instant: !!instant, prog: null, progKey: '', q: [], sec: SECTIONS[0], info: null, restart: false, events: 0, errors: 0 };
    S.at = (t, f) => S.q.push({ t, f });
    if (!G.pl) { G.pl = {}; G.plN = 0; }
    LAYERS.forEach(k => { const g = G.ctx.createGain(), sg = G.ctx.createGain(); g.gain.value = sg.gain.value = 0.0001; g.connect(out.in); sg.connect(out.send);
      const o = { in: g, send: sg }, K = kit(G, o, true); K.out = o; K.trk = s => { K.live++; G.bact++; s.onended = () => { G.bact--; K.live--; }; }; S.L[k] = { g: 0, node: g, send: sg, K }; });
    return S;
  }
  // Schichtpegel = Stimmung x Abschnitts-Maske, als weiche Rampe ab Zeitpunkt t
  function applyMix(S, t, tc, sec) {
    const M = S.M, trim = MTRIM * (MLV[M.mood] || 1), soft = !!SOFT[M.mood], eff = {};
    LAYERS.forEach(k => { let v = M[k]; if (soft) { const f = sec.mask[k]; if (f != null) v *= f; if (sec.add && sec.add[k]) v += sec.add[k]; } v = eff[k] = clamp(v, 0, 1);
      const L = S.L[k], w = Math.max(0.0001, v * trim); L.g = Math.max(0.0001, v); [L.node.gain, L.send.gain].forEach(p => { try { p.cancelScheduledValues(t); if (S.instant && t <= 0.06) p.setValueAtTime(w, 0); else p.setTargetAtTime(w, t, tc); } catch (e) { p.value = w; } }); });
    return eff;
  }
  function scoreMood(S, mood, ctx, secs) {
    const M = Object.assign({ mood, root: KEY }, mixFor(mood, ctx)), prev = S.M; S.M = S.mix = M; S.mood = mood; S.ctx = ctx || {};
    const t = S.G.ctx.currentTime || 0, tc = (secs != null ? secs : M.fade) / 3;
    S.eff = applyMix(S, t, tc, S.sec); S.progKey = '';
    // Steigerung oder Spielende: nicht den Takt abwarten, sondern auf dem naechsten Schlag neu ansetzen
    const up = prev && (RANK[mood] > RANK[prev.mood] || mood === 'victory' || mood === 'defeat') && mood !== prev.mood, I = S.info;
    if (up && I && !S.instant) {
      const b = I.t0 + Math.ceil(Math.max(0, t + 0.12 - I.t0) / I.spb) * I.spb;
      if (b < S.next) { S.q = S.q.filter(e => e.t < b); S.next = b; S.restart = true; if (mood === 'victory' || mood === 'defeat') S.bar = Math.ceil(Math.max(1, S.bar) / 8) * 8; }
      if (RANK[mood] > 0 && mood !== 'victory') { const K = S.L.fx.K; S.at(b, tt => { K.taiko(tt, 0.4); K.nz(tt, 1.2, { ft: 'highpass', f: 4500, gain: 0.05, a: 0.01, rv: 0.6 }); }); }
    }
  }
  function scoreBarAt(S) {
    const M = S.M, spb = 60 / M.bpm, bar = S.bar, ph = Math.floor(bar / 8), pb = bar % 8, t0 = S.next;
    const sec = SECTIONS[sectionOf(ph)], key = ph + M.mood + M.sc;
    if (pb === 0 || sec !== S.sec) { S.sec = sec; S.eff = applyMix(S, t0, Math.min(1.2, spb * 1.2), sec); }
    if (S.progKey !== key) { const rr = mulberry(hash(S.seed, ph, M.sc)), pool = M.pr; S.prog = SOFT[M.mood] && M.sc === 'minor' ? sec.pr : PR[M.sc][pool[Math.floor(rr() * pool.length)]]; S.progKey = key; }
    const d = S.prog[pb >> 1], ns = [0, 2, 4].map(i => deg(KEY, M.sc, d + i)).map(m => m < KEY ? m + 12 : m);
    scoreBar(S, { bar, t0, spb, ns, r: mulberry(hash(S.seed, M.mood, bar)), ph, sec, restart: S.restart });
    S.info = { t0, spb }; S.restart = false; S.next = t0 + spb * 4; S.bar++;
  }
  // Takte bis `until` komponieren und faellige Ereignisse in Audioknoten verwandeln; `now` null = offline
  function scorePump(S, until, now) {
    if (!S.M) return;
    while (S.next < until) scoreBarAt(S);
    const keep = [];
    for (let i = 0; i < S.q.length; i++) { const e = S.q[i];
      if (e.t >= until) { keep.push(e); continue; }
      if (now != null && e.t < now - 0.3) continue;   // verspaetet (Tab war eingefroren): verwerfen statt gebuendelt nachholen
      try { e.f(now == null ? e.t : Math.max(e.t, now + 0.005)); S.events++; } catch (err) { S.errors++; S.lastError = String(err); } }
    S.q = keep;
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
      if (R.wantMood && !R.music) music.start(R.wantMood); if (R.wantAmb && !R.amb) ambience(R.wantAmb);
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
      if (name === 'victory' || name === 'defeat') duck(G, 0.3, 4.5); else if (pr >= 2) duck(G, pr >= 3 ? 0.55 : 0.75, pr >= 3 ? 0.9 : 0.45);
      return true;
    } catch (e) { return false; }
  }
  function cue(G, name, fn, o, t) {
    const c = G.ctx, cin = c.createGain(), send = c.createGain(); let P = null; cin.gain.value = (TRIM[name] || 1) * (PRIO[name] >= 3 ? 1 : 0.9 + G.rng() * 0.18);
    if (c.createStereoPanner) { P = c.createStereoPanner(); P.pan.value = clamp(+o.pan || 0, -1, 1); cin.connect(P); P.connect(G.cat.sfx.bus); } else cin.connect(G.cat.sfx.bus);
    send.connect(G.cat.sfx.send);
    const out = { in: cin, send, onIdle() { try { cin.disconnect(); send.disconnect(); if (P) P.disconnect(); } catch (e) { /* ignore */ } } };
    const K = kit(G, out); K.pv = 1 + (G.rng() - 0.5) * 0.008; K.nv = 1 + (G.rng() - 0.5) * 0.12; if (P && o.pan1 != null) { P.pan.setValueAtTime(clamp(+o.pan || 0, -1, 1), t); P.pan.linearRampToValueAtTime(clamp(+o.pan1, -1, 1), t + (o.panDur || 0.25)); } fn(K, t, clamp(o.intensity == null ? 0.5 : +o.intensity, 0, 1), o.domain, o, P);
    if (K.live === 0) out.onIdle();
  }
  /* Musik (Laufzeit): Stimmung = Mischung, Kontext (Gegnerzug / Punktestand >= 6) wird aus dem UI-Zustand gelesen */
  function adaptCtx(base) {
    const o = R.ctxOverride; if (o) return { opp: !!o.opp, hi: !!o.hi };
    let opp = false, hi = false;
    try {
      const S = root.RB && root.RB.UI && root.RB.UI._S, v = S && S.view;
      if (v && v.players && v.players.length >= 2 && v.phase !== 'gameover' && v.phase !== 'mulligan') {
        const goal = +v.winScore || (v.players.length > 2 ? 11 : 8);
        hi = v.players.some(p => (+p.points || 0) >= goal - 2);   // 6 von 8 bzw. 9 von 11
        const mate = v.players.length > 2 && typeof v.me === 'number' && v.active % 2 === v.me % 2;
        opp = typeof v.me === 'number' && typeof v.active === 'number' && v.active !== v.me && !mate;
      }
    } catch (e) { /* ignore */ }
    return { opp, hi };
  }
  const musicCtxKey = c => (c.opp ? 'o' : '-') + (c.hi ? 'h' : '-');
  const music = {
    start(mood, seed) {
      mood = MOODS[mood] ? mood : 'calm'; R.wantMood = mood; if (seed != null) R.seed = seed >>> 0;
      const G = R.G; if (!G) return; if (R.music) { music.setMood(mood); return; }
      const bus = mkBus(G, 'music'), S = scoreNew(G, bus, R.seed == null ? 20260 : R.seed), st = R.music = { S, bus, base: mood, key: '', chk: 0, timer: 0 };
      const cx = adaptCtx(mood); st.key = musicCtxKey(cx); scoreMood(S, mood, cx); S.next = G.ctx.currentTime + 0.15; fadeBus(G, bus, G.ctx.currentTime, MOODS[mood].fade, true);
      st.timer = setInterval(() => { try { tickMusic(G, st); } catch (e) { /* ignore */ } }, TICK); tickMusic(G, st);
    },
    setMood(mood) { if (!MOODS[mood]) return; R.wantMood = mood; const st = R.music; if (!st || st.base === mood) return; st.base = mood; const cx = adaptCtx(mood); st.key = musicCtxKey(cx); scoreMood(st.S, mood, cx); },
    setContext(c) { R.ctxOverride = c ? { opp: !!c.opp, hi: !!c.hi } : null; if (R.music) { const cx = adaptCtx(R.music.base); R.music.key = musicCtxKey(cx); scoreMood(R.music.S, R.music.base, cx, 1.5); } },
    stop() {
      R.wantMood = null; const st = R.music; if (!st) return; clearInterval(st.timer); R.music = null;
      const G = R.G, t = G.ctx.currentTime; fadeBus(G, st.bus, t, 1.2);
    },
    get mood() { return R.music ? R.music.base : null; },
    get layers() { const st = R.music; if (!st) return null; const o = {}; LAYERS.forEach(k => { o[k] = +st.S.L[k].g.toFixed(2); }); return o; },
    get section() { return R.music ? R.music.S.sec.name : null; }, get sections() { return SECTIONS.map(s => s.name); },
    get stats() { const S = R.music && R.music.S; return S ? { bar: S.bar, events: S.events, errors: S.errors, lastError: S.lastError || null, queued: S.q.length, ctx: Object.assign({}, S.ctx) } : null; },
    get source() { return 'procedural'; }, get log() { return []; }, get credits() { return []; }, get creditLine() { return ''; }
  };
  function mkBus(G, cat) { const c = G.ctx, b = { in: c.createGain(), send: c.createGain() }; b.in.gain.value = 0.0001; b.send.gain.value = 0.0001; b.in.connect(G.cat[cat].bus); b.send.connect(G.cat[cat].send); return b; }
  function fadeBus(G, b, t, secs, up) {
    [b.in.gain, b.send.gain].forEach(p => { try { p.cancelScheduledValues(t); p.setValueAtTime(Math.max(p.value, 0.0001), t); p.linearRampToValueAtTime(up ? 1 : 0.0001, t + secs); } catch (e) { /* ignore */ } });
    if (!up) { b.dead = true; setTimeout(() => { try { b.in.disconnect(); b.send.disconnect(); } catch (e) { /* ignore */ } }, (secs + 4) * 1000); }
    if (b.stops && !up) setTimeout(() => b.stops.forEach(f => { try { f(); } catch (e) { /* ignore */ } }), (secs + 0.3) * 1000);
  }
  const STAT = { ms: 0, ticks: 0 }, TICK = 25, AHEAD = 0.15;
  function tickMusic(G, st) { const t0 = (root.performance || Date).now(); try { tickMusic2(G, st); } finally { STAT.ms += (root.performance || Date).now() - t0; STAT.ticks++; } }
  function tickMusic2(G, st) {
    const c = G.ctx, S = st.S; if (muted || c.state !== 'running') { S.q.length = 0; S.info = null; S.next = c.currentTime + 0.1; S.restart = true; return; }   // nach Stumm/Pause sofort mit vollem Akkord weiter
    const now = Date.now(); if (now - st.chk > 600) { st.chk = now; const cx = adaptCtx(st.base), k = musicCtxKey(cx); if (k !== st.key) { st.key = k; scoreMood(S, st.base, cx, 3); } }
    if (S.next < c.currentTime) S.next = c.currentTime + 0.05;
    scorePump(S, c.currentTime + (document.hidden ? 1.6 : AHEAD), c.currentTime);
  }
  /* Ambiente */
  function ambience(theme) {
    theme = AMB[theme] ? theme : null; R.wantAmb = theme; const G = R.G; if (!G) return;
    if (R.amb && R.amb.theme === theme) return;
    if (R.amb) { const a = R.amb; clearInterval(a.timer); fadeBus(G, a.bus, G.ctx.currentTime, 2.5); R.amb = null; }
    if (!theme) return;
    const bus = mkBus(G, 'ambience'), K = kit(G, bus, true), t = G.ctx.currentTime, def = AMB[theme];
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
  async function renderMusic(mood, secs, seed, rawMode, ctx, bar) {
    const c = offCtx(secs), G = buildGraph(c, { offline: true, seed: 42, noClip: !!rawMode });
    const bus = mkBus(G, 'music'); bus.in.gain.value = 1; bus.send.gain.value = 1;
    const S = scoreNew(G, bus, seed, true); S.bar = bar || 0; S.sec = SECTIONS[sectionOf(Math.floor(S.bar / 8))]; scoreMood(S, mood, ctx || {}); S.next = 0.05; scorePump(S, secs); return out2(await c.startRendering());
  }
  async function renderAmb(theme, secs, rawMode) {
    const c = offCtx(secs), G = buildGraph(c, { offline: true, seed: 42, noClip: !!rawMode }), def = AMB[theme];
    G.master.gain.value = 0.9 * Math.pow(DEF.master, 1.6); G.cat.ambience.bus.gain.value = Math.pow(DEF.ambience, 1.4); G.cat.ambience.send.gain.value = Math.pow(DEF.ambience, 1.4);
    const bus = mkBus(G, 'ambience'); bus.in.gain.value = 1; bus.send.gain.value = 1; const K = kit(G, bus); def.bed(K);
    const r = mulberry(99); def.ev.forEach(e => { let t = 0; for (;;) { t += -Math.log(1 - r()) / e[0]; if (t > secs) break; e[1](K, t); } });
    return out2(await c.startRendering());
  }

  /* ------------------------------------------------------------ Dev-Vorschau: RB.Audio.demo({seg:ms, gap:ms}) spielt Schichten, Stinger und alle SFX nacheinander (Konsole/Geste noetig) */
  let demoTok = 0;
  async function demo(o) {
    o = o || {}; const tok = ++demoTok, sleep = ms => new Promise(r => setTimeout(r, ms)), seg = o.seg || 6000, gap = o.gap || 650, log = [];
    init(); await sleep(150); const started = !R.music; if (started) music.start('lobby'); const prev = R.music && R.music.base;
    const steps = [['lobby'], ['calm'], ['calm', { opp: true }], ['calm', { hi: true }], ['tension'], ['combat'], ['victory', null, 'victory'], ['defeat', null, 'defeat']];
    for (const s of steps) { if (tok !== demoTok) break; music.setContext(s[1] || null); music.setMood(s[0]); if (s[2]) play(s[2], { intensity: 0.7 }); log.push('music:' + s[0] + (s[1] ? JSON.stringify(s[1]) : '')); console.log('[audio.demo] music', s[0], s[1] || ''); await sleep(seg); }
    music.setContext(null); music.setMood('calm');
    const names = Object.keys(SFX); for (let i = 0; i < names.length && tok === demoTok; i++) { play(names[i], { intensity: 0.6, domain: DOM[i % 6], pan: ((i % 5) - 2) / 2.5 }); log.push('sfx:' + names[i]); console.log('[audio.demo] sfx', names[i]); await sleep(gap); }
    if (tok === demoTok) { await sleep(1200); if (started) music.stop(); else if (prev) music.setMood(prev); }
    return log;
  }
  demo.stop = () => { demoTok++; music.setContext(null); };

  RB.Audio = {
    init, ready, play, music, ambience, setVolume, mute, demo,
    get muted() { return muted; }, get volume() { return Object.assign({}, lvl); },
    names: Object.keys(SFX), aliases: ALIAS, moods: Object.keys(MOODS), themes: Object.keys(AMB), domains: DOM.slice(),
    _stats: STAT, _active: () => R.G ? { sfx: R.G.active, bg: R.G.bact } : null, _graph: () => R.G,
    _render: { sfx: renderSfx, music: renderMusic, amb: renderAmb }
  };
})(typeof window !== 'undefined' ? window : globalThis);
