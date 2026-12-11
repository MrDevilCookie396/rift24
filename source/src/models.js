/* =====================================================================================
   RB.Models - minimaler glTF-2.0-Lader (skinned meshes + Animationen), ohne GL (Node-testbar).
   Daten: RB.ModelData = {atlas:'data:image/png;base64,..', models:{Name:<glTF-JSON, Buffer als data:-URI>}} (src/models.data.js, per build.js befuellt).
   Quaternius "Ultimate Monsters" (CC0). Je Modell: 1 Skin (<= MAXJ Gelenke), 1..n Meshes, Clips Idle/Walk/Jump/...
   API: RB.Models.get(name) -> {name, vtx(Float32Array, 16 Floats/Vertex: pos3 nrm3 uv2 joints4 weights4), idx, nj, ibm, nodes, anims, size:[x,y,z], norm}
        RB.Models.pose(model) -> Pose { play(clip,{loop,speed,blend,onDone}), update(dt), mats (nj*16 Floats, fertig fuer u_jm), clip, t, done }
   Die Gelenkmatrizen enthalten die Normalisierung (Hoehe/Breite max = 1, Fuesse auf y=0, Mitte x/z = 0): Actor-Skalierung = Zielgroesse in Weltpunkten.
   ===================================================================================== */
(function (root) {
  'use strict';
  const RB = root.RB = root.RB || {};
  const M = Math, MAXJ = 24;
  const cache = {};
  function b64(uri) {
    const s = uri.slice(uri.indexOf(',') + 1);
    if (typeof atob === 'function') { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
    return new Uint8Array(Buffer.from(s, 'base64')).buffer;
  }
  const CT = { 5126: [Float32Array, 4], 5123: [Uint16Array, 2], 5121: [Uint8Array, 1], 5125: [Uint32Array, 4], 5122: [Int16Array, 2], 5120: [Int8Array, 1] };
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  function acc(g, bufs, i) {
    const a = g.accessors[i], bv = g.bufferViews[a.bufferView], T = CT[a.componentType], n = a.count * NC[a.type], off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    return new T[0](bufs[bv.buffer].slice(off, off + n * T[1]));
  }
  // ---- mat4 (spaltenweise) / TRS
  function compose(o, m, t, r, s) { // t,r,s: Arrays + Offset
    const x = r[0], y = r[1], z = r[2], w = r[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    m[o] = (1 - (yy + zz)) * s[0]; m[o + 1] = (xy + wz) * s[0]; m[o + 2] = (xz - wy) * s[0]; m[o + 3] = 0;
    m[o + 4] = (xy - wz) * s[1]; m[o + 5] = (1 - (xx + zz)) * s[1]; m[o + 6] = (yz + wx) * s[1]; m[o + 7] = 0;
    m[o + 8] = (xz + wy) * s[2]; m[o + 9] = (yz - wx) * s[2]; m[o + 10] = (1 - (xx + yy)) * s[2]; m[o + 11] = 0;
    m[o + 12] = t[0]; m[o + 13] = t[1]; m[o + 14] = t[2]; m[o + 15] = 1;
  }
  function mul(out, oo, a, ao, b, bo) {
    for (let c = 0; c < 4; c++) { const b0 = b[bo + c * 4], b1 = b[bo + c * 4 + 1], b2 = b[bo + c * 4 + 2], b3 = b[bo + c * 4 + 3];
      out[oo + c * 4] = a[ao] * b0 + a[ao + 4] * b1 + a[ao + 8] * b2 + a[ao + 12] * b3; out[oo + c * 4 + 1] = a[ao + 1] * b0 + a[ao + 5] * b1 + a[ao + 9] * b2 + a[ao + 13] * b3;
      out[oo + c * 4 + 2] = a[ao + 2] * b0 + a[ao + 6] * b1 + a[ao + 10] * b2 + a[ao + 14] * b3; out[oo + c * 4 + 3] = a[ao + 3] * b0 + a[ao + 7] * b1 + a[ao + 11] * b2 + a[ao + 15] * b3; }
  }
  function parse(name, g) {
    const bufs = g.buffers.map(b => b64(b.uri)), N = g.nodes.length;
    const mod = { name, nn: N, parent: new Int16Array(N).fill(-1), rest: new Float32Array(N * 10), order: [], anims: {}, clips: [] };
    g.nodes.forEach((nd, i) => {
      const t = nd.translation || [0, 0, 0], r = nd.rotation || [0, 0, 0, 1], s = nd.scale || [1, 1, 1], o = i * 10;
      mod.rest.set(t, o); mod.rest.set(r, o + 3); mod.rest.set(s, o + 7); (nd.children || []).forEach(c => { mod.parent[c] = i; });
    });
    const isMesh = i => g.nodes[i].mesh != null;
    const walk = i => { if (isMesh(i)) return; mod.order.push(i); (g.nodes[i].children || []).forEach(walk); };
    for (let i = 0; i < N; i++) if (mod.parent[i] < 0) walk(i);
    const sk = g.skins[0], nj = sk.joints.length; if (nj > MAXJ) throw new Error(name + ': too many joints ' + nj);
    mod.nj = nj; mod.joints = Int16Array.from(sk.joints); mod.ibm = sk.inverseBindMatrices != null ? acc(g, bufs, sk.inverseBindMatrices) : (() => { const a = new Float32Array(nj * 16); for (let j = 0; j < nj; j++) a[j * 16] = a[j * 16 + 5] = a[j * 16 + 10] = a[j * 16 + 15] = 1; return a; })();
    // Geometrie: alle Primitive der Mesh-Knoten, die den Skin nutzen, zusammenfassen
    const vs = [], is = []; let base = 0, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    g.nodes.forEach(nd => { if (nd.mesh == null) return; g.meshes[nd.mesh].primitives.forEach(p => {
      const A = p.attributes, pos = acc(g, bufs, A.POSITION), nrm = A.NORMAL != null ? acc(g, bufs, A.NORMAL) : null, uv = A.TEXCOORD_0 != null ? acc(g, bufs, A.TEXCOORD_0) : null, jn = A.JOINTS_0 != null ? acc(g, bufs, A.JOINTS_0) : null, wt = A.WEIGHTS_0 != null ? acc(g, bufs, A.WEIGHTS_0) : null, n = pos.length / 3, v = new Float32Array(n * 16);
      for (let i = 0; i < n; i++) { const o = i * 16; v[o] = pos[i * 3]; v[o + 1] = pos[i * 3 + 1]; v[o + 2] = pos[i * 3 + 2]; if (nrm) { v[o + 3] = nrm[i * 3]; v[o + 4] = nrm[i * 3 + 1]; v[o + 5] = nrm[i * 3 + 2]; } else v[o + 4] = 1; if (uv) { v[o + 6] = uv[i * 2]; v[o + 7] = uv[i * 2 + 1]; }
        if (jn && wt) { for (let k = 0; k < 4; k++) { v[o + 8 + k] = jn[i * 4 + k]; v[o + 12 + k] = wt[i * 4 + k]; } } else { v[o + 12] = 1; }
        for (let k = 0; k < 3; k++) { const q = v[o + k]; if (q < mn[k]) mn[k] = q; if (q > mx[k]) mx[k] = q; } }
      vs.push(v); const ix = p.indices != null ? acc(g, bufs, p.indices) : Uint32Array.from({ length: n }, (_, i) => i); for (let i = 0; i < ix.length; i++) is.push(ix[i] + base); base += n; }); });
    mod.vtx = new Float32Array(base * 16); { let o = 0; vs.forEach(v => { mod.vtx.set(v, o); o += v.length; }); }
    mod.nv = base; mod.idx = base < 65536 ? Uint16Array.from(is) : Uint32Array.from(is);
    mod.size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]]; const dim = M.max(mod.size[0], mod.size[1], mod.size[2], 1e-4); mod.norm = 1 / dim;
    // Wurzelmatrix: Mitte x/z -> 0, Fuesse -> y 0, Normierung
    mod.root = new Float32Array(16); { const k = mod.norm; mod.root.set([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -(mn[0] + mx[0]) / 2 * k, -mn[1] * k, -(mn[2] + mx[2]) / 2 * k, 1]); }
    mod.h = mod.size[1] * mod.norm; mod.w = M.max(mod.size[0], mod.size[2]) * mod.norm;
    try { findEyes(mod); } catch (e) { mod.eyes = []; }
    (g.animations || []).forEach(an => {
      const ch = []; let dur = 0;
      an.channels.forEach(c => { const sm = an.samplers[c.sampler], p = c.target.path === 'translation' ? 0 : c.target.path === 'rotation' ? 1 : c.target.path === 'scale' ? 2 : -1; if (p < 0 || c.target.node == null) return;
        const t = acc(g, bufs, sm.input), v = acc(g, bufs, sm.output); if (t.length && t[t.length - 1] > dur) dur = t[t.length - 1]; ch.push({ n: c.target.node, p, t, v, step: sm.interpolation === 'STEP', w: p === 1 ? 4 : 3 }); });
      mod.anims[an.name] = { name: an.name, dur: dur || .001, ch }; mod.clips.push(an.name);
    });
    return mod;
  }
  // ---- Augen: jedes Modell hat die Augen als eigene Kugel-Komponente (~181 Vertices, kubisch) + Lid-Schlitz (21 Vertices). Beides wird aus dem Mesh entfernt und durch dynamische Augen (Face) ersetzt.
  function findEyes(mod) {
    const v = mod.vtx, nv = mod.nv, ix = mod.idx, par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
    const fd = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let t = 0; t < ix.length; t += 3) { const ra = fd(ix[t]), rb = fd(ix[t + 1]); if (ra !== rb) par[rb] = ra; const rc = fd(ix[t + 2]); if (rc !== ra) par[rc] = ra; }
    const G = new Map(); for (let i = 0; i < nv; i++) { const k = fd(i); let g = G.get(k); if (!g) G.set(k, g = { k, n: 0, mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], s: [0, 0, 0], L: [] }); g.n++; g.L.push(i); for (let q = 0; q < 3; q++) { const x = v[i * 16 + q]; if (x < g.mn[q]) g.mn[q] = x; if (x > g.mx[q]) g.mx[q] = x; g.s[q] += x; } }
    const sph = [], slit = []; G.forEach(g => { const e = g.mx.map((q, i) => q - g.mn[i]); g.e = e; g.c = g.mn.map((q, i) => (q + g.mx[i]) / 2); g.cm = g.s.map(q => q / g.n);
      if (g.n >= 170 && g.n <= 205 && M.max(e[0], e[1], e[2]) / M.min(e[0], e[1], e[2]) < 1.025) sph.push(g); else if (g.n >= 15 && g.n <= 30) slit.push(g); });
    const drop = new Set(), eyes = [];
    sph.forEach(g => { const r = (g.e[0] + g.e[1] + g.e[2]) / 6; let best = null, bd = 1e9; slit.forEach(s => { const d = M.hypot(s.cm[0] - g.c[0], s.cm[1] - g.c[1], s.cm[2] - g.c[2]); if (d < r * 2.4 && d < bd) { bd = d; best = s; } });
      let f = best ? [best.cm[0] - g.c[0], best.cm[1] - g.c[1], best.cm[2] - g.c[2]] : [0, 0, 1]; const fl = M.hypot(f[0], f[1], f[2]) || 1; f = f.map(x => x / fl); if (f[2] < .3) f = [0, 0, 1];
      drop.add(g.k); if (best) drop.add(best.k);
      let bi = g.L[0], bdd = 1e9; g.L.forEach(i => { const d = (v[i * 16] - g.c[0]) ** 2 + (v[i * 16 + 1] - g.c[1]) ** 2 + (v[i * 16 + 2] - g.c[2]) ** 2; if (d < bdd) { bdd = d; bi = i; } });
      eyes.push({ c: g.c.slice(), r, f, j: [v[bi * 16 + 8], v[bi * 16 + 9], v[bi * 16 + 10], v[bi * 16 + 11]], w: [v[bi * 16 + 12], v[bi * 16 + 13], v[bi * 16 + 14], v[bi * 16 + 15]], sg: g.c[0] > .05 ? 1 : g.c[0] < -.05 ? -1 : 0, uv: [0, 0] }); });
    if (!eyes.length) { mod.eyes = []; return; }
    const keep = []; for (let t = 0; t < ix.length; t += 3) { if (!drop.has(fd(ix[t]))) keep.push(ix[t], ix[t + 1], ix[t + 2]); }
    eyes.forEach(E => { let bi = -1, bd = 1e9; for (let i = 0; i < nv; i++) { if (drop.has(fd(i))) continue; const d = (v[i * 16] - E.c[0]) ** 2 + (v[i * 16 + 1] - E.c[1]) ** 2 + (v[i * 16 + 2] - E.c[2]) ** 2; if (d < bd) { bd = d; bi = i; } } E.uv = [v[bi * 16 + 6], v[bi * 16 + 7]]; });
    eyes.sort((a, b) => b.c[0] - a.c[0]); mod.eyes = eyes; mod.idx = nv < 65536 ? Uint16Array.from(keep) : Uint32Array.from(keep);
  }
  function get(name) {
    if (cache[name] !== undefined) return cache[name];
    const D = RB.ModelData; let m = null;
    try { if (D && D.models && D.models[name]) m = parse(name, D.models[name]); } catch (e) { m = null; if (root.console) console.warn('[Models] ' + name + ': ' + e.message); }
    return (cache[name] = m);
  }
  function has(name) { return !!get(name); }

  /* ---- Pose: Clip-Wiedergabe mit Ueberblendung -> Gelenkmatrizen */
  const _a = new Float32Array(64 * 10), _b = new Float32Array(64 * 10);
  function sample(mod, buf, an, t) {
    buf.set(mod.rest.subarray(0, mod.nn * 10));
    for (let c = 0; c < an.ch.length; c++) { const ch = an.ch[c], T = ch.t, V = ch.v, w = ch.w, o = ch.n * 10 + (ch.p === 0 ? 0 : ch.p === 1 ? 3 : 7), n = T.length;
      let i = 0; if (t >= T[n - 1]) i = n - 1; else if (t > T[0]) { let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; } i = lo; }
      if (i >= n - 1 || ch.step || t <= T[0]) { for (let k = 0; k < w; k++) buf[o + k] = V[i * w + k]; continue; }
      const f = (t - T[i]) / (T[i + 1] - T[i] || 1), a = i * w, b = a + w;
      if (ch.p !== 1) { for (let k = 0; k < 3; k++) buf[o + k] = V[a + k] + (V[b + k] - V[a + k]) * f; }
      else { let dot = V[a] * V[b] + V[a + 1] * V[b + 1] + V[a + 2] * V[b + 2] + V[a + 3] * V[b + 3], sg = 1; if (dot < 0) { dot = -dot; sg = -1; } let k0 = 1 - f, k1 = f; if (dot < .9995) { const th = M.acos(dot), sn = M.sin(th); k0 = M.sin((1 - f) * th) / sn; k1 = M.sin(f * th) / sn; } k1 *= sg;
        for (let k = 0; k < 4; k++) buf[o + k] = V[a + k] * k0 + V[b + k] * k1; } }
  }
  function Pose(mod) {
    this.m = mod; this.loc = new Float32Array(mod.nn * 10); this.world = new Float32Array(mod.nn * 16); this.mats = new Float32Array(MAXJ * 16);
    this.ex = null; this.lx = 0; this.lz = 0; this.rootM = new Float32Array(16); this.rootM.set(mod.root); this.cur = null; this.prev = null; this.bl = 0; this.blD = 0; this.clip = ''; this.done = false; this.speed = 1; this.onDone = null; this.tmp = new Float32Array(16);
    for (let j = 0; j < MAXJ; j++) { const o = j * 16; this.mats[o] = this.mats[o + 5] = this.mats[o + 10] = this.mats[o + 15] = 1; }
  }
  Pose.prototype.has = function (n) { return !!this.m.anims[n]; };
  Pose.prototype.play = function (name, o) {
    o = o || {}; const an = this.m.anims[name]; if (!an) return false; const loop = o.loop !== false, sp = o.speed == null ? 1 : o.speed;
    if (this.cur && this.cur.an === an && loop && this.cur.loop && !o.restart) { this.cur.sp = sp; return true; }
    if (this.cur) { this.prev = { an: this.cur.an, t: this.cur.t, sp: this.cur.sp, loop: this.cur.loop }; this.blD = o.blend == null ? .2 : o.blend; this.bl = 0; if (this.blD <= 0) this.prev = null; }
    this.cur = { an, t: o.t || 0, sp, loop }; this.clip = name; this.done = false; this.onDone = o.onDone || null; this.dirty = true; return true;
  };
  // Additive Rotation (lokal, nach der Animation) auf einem Knoten: Kopf-/Oberkoerper-Blick. q = [x,y,z,w]; null/identity loescht.
  Pose.prototype.setExtra = function (node, x, y, z, w) { if (!this.ex) this.ex = {}; if (x === 0 && y === 0 && z === 0) delete this.ex[node]; else this.ex[node] = [x, y, z, w]; this.dirty = true; };
  // Gesamt-Neigung um die Fuesse: (lx, lz) = Richtung, in die sich die Oberseite neigt (Modell-lokal), Betrag = Winkel in rad.
  Pose.prototype.setLean = function (lx, lz) { this.lx = lx; this.lz = lz; this.dirty = true; };
  Pose.prototype.setSpeed = function (s) { if (this.cur) this.cur.sp = s; };
  Pose.prototype.update = function (dt) {
    const mod = this.m, c = this.cur; if (!c) { if (mod.anims.Idle) this.play('Idle', { blend: 0 }); else return; }
    const adv = (s) => { s.t += dt * s.sp; const d = s.an.dur; if (s.loop) { if (s.t >= d) s.t %= d; } else if (s.t >= d) { s.t = d; return true; } return false; };
    const cu = this.cur; if (adv(cu) && !this.done) { this.done = true; const f = this.onDone; this.onDone = null; if (f) { try { f(this); } catch (e) { /* ignore */ } } }
    if (this.prev) { adv(this.prev); this.bl += dt; if (this.bl >= this.blD) this.prev = null; }
    sample(mod, _a, cu.an, cu.t); let L = _a;
    if (this.prev) { sample(mod, _b, this.prev.an, this.prev.t); const k0 = this.bl / this.blD, k = k0 * k0 * (3 - 2 * k0), N = mod.nn;
      for (let i = 0; i < N; i++) { const o = i * 10; for (let q = 0; q < 3; q++) { _b[o + q] += (_a[o + q] - _b[o + q]) * k; _b[o + 7 + q] += (_a[o + 7 + q] - _b[o + 7 + q]) * k; }
        let d = _b[o + 3] * _a[o + 3] + _b[o + 4] * _a[o + 4] + _b[o + 5] * _a[o + 5] + _b[o + 6] * _a[o + 6], sg = d < 0 ? -1 : 1, l = 0; for (let q = 0; q < 4; q++) { _b[o + 3 + q] += (_a[o + 3 + q] * sg - _b[o + 3 + q]) * k; l += _b[o + 3 + q] * _b[o + 3 + q]; } l = 1 / M.sqrt(l || 1); for (let q = 0; q < 4; q++) _b[o + 3 + q] *= l; }
      L = _b; }
    if (this.ex) for (const k in this.ex) { const o = k * 10 + 3, q = this.ex[k], x = L[o], y = L[o + 1], z = L[o + 2], w = L[o + 3]; // L * q
      L[o] = w * q[0] + x * q[3] + y * q[2] - z * q[1]; L[o + 1] = w * q[1] - x * q[2] + y * q[3] + z * q[0]; L[o + 2] = w * q[2] + x * q[1] - y * q[0] + z * q[3]; L[o + 3] = w * q[3] - x * q[0] - y * q[1] - z * q[2]; }
    { const R = this.rootM, th = M.hypot(this.lx, this.lz); if (th < 1e-4) R.set(mod.root); else { const ax = this.lz / th, az = -this.lx / th, c = M.cos(th), s = M.sin(th), t = 1 - c, Rt = this.tmp2 || (this.tmp2 = new Float32Array(16));
      Rt.set([t * ax * ax + c, t * ax * 0 + s * az, t * ax * az - 0, 0, t * ax * 0 - s * az, c + 0, t * 0 * az + s * ax, 0, t * ax * az + 0, t * 0 * az - s * ax, t * az * az + c, 0, 0, 0, 0, 1]); mul(R, 0, Rt, 0, mod.root, 0); } }
    // Weltmatrizen
    const W = this.world, ord = mod.order, tmp = this.tmp;
    for (let k = 0; k < ord.length; k++) { const i = ord[k], o = i * 10, p = mod.parent[i];
      compose(0, tmp, [L[o], L[o + 1], L[o + 2]], [L[o + 3], L[o + 4], L[o + 5], L[o + 6]], [L[o + 7], L[o + 8], L[o + 9]]);
      if (p >= 0) mul(W, i * 16, W, p * 16, tmp, 0); else mul(W, i * 16, this.rootM, 0, tmp, 0); }
    for (let j = 0; j < mod.nj; j++) mul(this.mats, j * 16, W, mod.joints[j] * 16, mod.ibm, j * 16);
  };

  /* ---- Face: dynamische Augen (Kugel + Iris/Pupille/Glanzlichter + Lider + Formen: Herz, Stern, Spirale, Boegen, Traene), ans Kopfgelenk geskinnt.
     Geometrie im Rest-Raum des Modells (gleiche Gelenkgewichte wie das entfernte Original-Auge) -> bewegt sich mit Kopf/Neigung. Farben = Palette-Zellen unten rechts im Atlas (world3d malt sie). */
  const PAL = [['sclera', 232, 234, 246], ['pupil', 16, 16, 24], ['hi', 255, 255, 255], ['lash', 52, 30, 40], ['heart', 218, 56, 96], ['blush', 224, 108, 128], ['star', 238, 190, 58], ['tear', 84, 156, 232],
    ['irisA', 132, 72, 30], ['irisB', 28, 126, 138], ['irisC', 70, 140, 48], ['irisD', 104, 70, 160], ['heartHi', 255, 160, 182], ['spiral', 70, 58, 110], ['tearHi', 210, 236, 255], ['irisE', 214, 120, 30]];
  const PN = {}; PAL.forEach((p, i) => { PN[p[0]] = i; }); const palUV = i => [(1016 + (i & 7) + .5) / 1024, (1016 + (i >> 3) + .5) / 1024];
  const IRIS = { Cat: 'irisC', Dog: 'irisA', PinkBlob: 'irisD', GreenBlob: 'irisB', Mushnub: 'irisA', Chicken: 'irisE', Birb: 'irisB', Pigeon: 'irisE' };
  const TAU = M.PI * 2, SEG = 14;
  function Face(mod) {
    this.m = mod; this.E = mod.eyes || []; const NV = 1400 * M.max(1, this.E.length); this.vtx = new Float32Array(NV * 16); this.idx = new Uint16Array(NV * 5); this.nv = 0; this.ni = 0; this.ver = 0; this.NV = NV;
    this.K = ({ Birb: 1.36, Dog: 1.24, Cat: 1.14, Pigeon: 1.14, Chicken: 1.1, PinkBlob: 1.1, Mushnub: 1.1, GreenBlob: 1.05 })[mod.name] || 1.12; this.uv = {}; for (const k in PN) this.uv[k] = palUV(PN[k]); this.iris = this.uv[IRIS[mod.name] || 'irisA']; this.rt = [1, 0, 0]; this.up = [0, 1, 0]; this.e = null;
  }
  // Punkt: Richtung (a,b,c) im Augen-Rahmen (a vorwaerts, b rechts, c oben), Radius-Faktor R, Atlas-UV
  Face.prototype.v = function (a, b, c, R, uv) {
    const e = this.e, f = e.f, rt = this.rt, up = this.up; let x = f[0] * a + rt[0] * b + up[0] * c, y = f[1] * a + rt[1] * b + up[1] * c, z = f[2] * a + rt[2] * b + up[2] * c; const l = 1 / (M.hypot(x, y, z) || 1); x *= l; y *= l; z *= l;
    const V = this.vtx, o = this.nv * 16; const er = e.r * this.K; V[o] = e.c[0] + x * er * R; V[o + 1] = e.c[1] + y * er * R; V[o + 2] = e.c[2] + z * er * R; V[o + 3] = x; V[o + 4] = y; V[o + 5] = z; V[o + 6] = uv[0]; V[o + 7] = uv[1];
    for (let k = 0; k < 4; k++) { V[o + 8 + k] = e.j[k]; V[o + 12 + k] = e.w[k]; } return this.nv++;
  };
  Face.prototype.tri = function (a, b, c) { if (this.ni + 3 > this.idx.length || this.nv > 65000) return; this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; };
  // Kappe/Ring um Richtung d (im Augen-Rahmen) von Winkel th0..th1; sy = vertikale Streckung
  Face.prototype.patch = function (d, th0, th1, nr, R, uv, sy, segs) {
    segs = segs || SEG; sy = sy || 1; let l = M.hypot(d[0], d[1], d[2]) || 1; const dd = [d[0] / l, d[1] / l, d[2] / l], ref = M.abs(dd[2]) < .9 ? [0, 0, 1] : [0, 1, 0];
    let e1 = [dd[1] * ref[2] - dd[2] * ref[1], dd[2] * ref[0] - dd[0] * ref[2], dd[0] * ref[1] - dd[1] * ref[0]]; l = M.hypot(e1[0], e1[1], e1[2]) || 1; e1 = e1.map(x => x / l);
    const e2 = [dd[1] * e1[2] - dd[2] * e1[1], dd[2] * e1[0] - dd[0] * e1[2], dd[0] * e1[1] - dd[1] * e1[0]]; let prev = null;
    for (let r = 0; r <= nr; r++) { const th = th0 + (th1 - th0) * r / nr, st = M.sin(th), ct = M.cos(th); let ring;
      if (th < 1e-4 && r === 0) ring = [this.v(dd[0], dd[1], dd[2], R, uv)]; else if (th > M.PI - 1e-4) ring = [this.v(-dd[0], -dd[1], -dd[2], R, uv)];
      else { ring = []; for (let k = 0; k < segs; k++) { const ph = k / segs * TAU, cp = M.cos(ph), sp = M.sin(ph) * sy; ring.push(this.v(dd[0] * ct + (e1[0] * cp + e2[0] * sp) * st, dd[1] * ct + (e1[1] * cp + e2[1] * sp) * st, dd[2] * ct + (e1[2] * cp + e2[2] * sp) * st, R, uv)); } }
      if (prev) { const A = prev, B = ring; if (A.length === 1) { for (let k = 0; k < segs; k++) this.tri(A[0], B[k], B[(k + 1) % segs]); } else if (B.length === 1) { for (let k = 0; k < segs; k++) this.tri(B[0], A[(k + 1) % segs], A[k]); }
        else for (let k = 0; k < segs; k++) { const k1 = (k + 1) % segs; this.tri(A[k], B[k], B[k1]); this.tri(A[k], B[k1], A[k1]); } }
      prev = ring; }
  };
  // Band entlang einer Kurve in der Tangentialebene: pts = [[x,y],...] (Einheiten: Tangenten am Auge), Breite w (mit Verjuengung)
  Face.prototype.ribbon = function (pts, w, R, uv, taper) {
    const n = pts.length; let pl = null, pr = null;
    for (let i = 0; i < n; i++) { const a = pts[M.max(0, i - 1)], b = pts[M.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1]; const l = M.hypot(tx, ty) || 1; tx /= l; ty /= l; const t = i / (n - 1), hw = w * (taper === false ? 1 : .3 + .7 * M.pow(M.sin(M.PI * t), .6)) / 2;
      const L = this.v(1, pts[i][0] - ty * hw, pts[i][1] + tx * hw, R, uv), Rr = this.v(1, pts[i][0] + ty * hw, pts[i][1] - tx * hw, R, uv); if (pl != null) { this.tri(pl, pr, L); this.tri(pr, Rr, L); } pl = L; pr = Rr; }
  };
  Face.prototype.poly = function (pts, cx, cy, R, uv) { // Faecher um (cx,cy)
    const c = this.v(1, cx, cy, R + .01, uv), ids = pts.map(p => this.v(1, p[0], p[1], R, uv)); for (let i = 0; i < ids.length; i++) this.tri(c, ids[i], ids[(i + 1) % ids.length]);
  };
  const HEART = (() => { const o = []; for (let i = 0; i < 28; i++) { const t = i / 28 * TAU; o.push([16 * M.pow(M.sin(t), 3) / 17, (13 * M.cos(t) - 5 * M.cos(2 * t) - 2 * M.cos(3 * t) - M.cos(4 * t)) / 17]); } return o; })();
  // P: {look:[ax,ay] (Tangenten), ps, lu, ll, tilt, shape, t, tear, ia (Iris-Winkel), wink (Augenindex 0/1 oder -1)}
  // shape: 0 normal, 1 Herz, 2 Stern, 3 Spirale, 4 Bogen ^ (froehlich zu), 5 Bogen u (schlafend), 6 X
  Face.prototype.build = function (P) {
    P = P || {}; this.nv = 0; this.ni = 0; const U = this.uv, E = this.E;
    for (let ei = 0; ei < E.length; ei++) {
      const e = this.e = E[ei], f = e.f; let rx = f[2], ry = 0, rz = -f[0]; const rl = M.hypot(rx, rz) || 1; this.rt = [rx / rl, 0, rz / rl]; this.up = [f[1] * this.rt[2] - f[2] * this.rt[1], f[2] * this.rt[0] - f[0] * this.rt[2], f[0] * this.rt[1] - f[1] * this.rt[0]];
      const wk = P.wink === ei, sh = wk ? 4 : P.shape | 0, t = P.t || 0, ps = P.ps == null ? 1 : P.ps, ia = (P.ia == null ? .8 : P.ia), look = P.look || [0, 0]; const yw = look[0], pt = look[1], D0 = [M.sin(yw) * M.cos(pt), M.sin(pt), M.cos(yw) * M.cos(pt)];
      const dA = D0[2] * f[2] + D0[0] * f[0] + D0[1] * f[1], dB = D0[0] * this.rt[0] + D0[1] * this.rt[1] + D0[2] * this.rt[2], dC = D0[0] * this.up[0] + D0[1] * this.up[1] + D0[2] * this.up[2], lk = [clamp1(dB / M.max(.35, dA) * 1) * (P.raw ? 0 : 1) + (P.raw ? look[0] : 0), clamp1(dC / M.max(.35, dA)) * (P.raw ? 0 : 1) + (P.raw ? look[1] : 0)];
      const closed = sh === 4 || sh === 5, lu = closed ? .52 : P.lu == null ? .06 : P.lu, ll = closed ? .52 : P.ll || 0, sg = e.sg || 0, tilt = (P.tilt || 0), so = sg || 1;
      // Augapfel (Pol nach oben)
      this.patch([0, 0, 1], 0, M.PI, 8, 1, U.sclera, 1, 16);
      if (!closed) {
        const d = [1, lk[0], lk[1]];
        // Iris + Pupille + Glanzlichter (nur wenn keine Formaugen)
        if (sh === 0 || sh === 1 || sh === 2 || sh === 3) {
          const irisUV = sh === 1 ? U.heart : sh === 2 ? U.star : this.iris;
          if (sh === 0) { this.patch(d, 0, ia, 3, 1.014, this.iris, 1.12); this.patch(d, 0, ia * .58 * ps, 3, 1.03, U.pupil, 1.12); }
          else if (sh === 1) { const k = 1 + .08 * M.sin(t * 9); this.poly(HEART.map(p => [p[0] * .95 * k + lk[0] * .8, p[1] * .95 * k + .08 + lk[1] * .8]), 0, 0, 1.08, U.heart); this.poly(HEART.map(p => [p[0] * .2 - .38 + lk[0] * .8, p[1] * .2 + .45 + lk[1] * .8]), -.38 + lk[0] * .8, .45 + lk[1] * .8, 1.12, U.heartHi); }
          else if (sh === 2) { const star = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + M.PI / 2, r = i % 2 ? .22 : .95 * (1 + .1 * M.sin(t * 7)); star.push([M.cos(a) * r + lk[0] * .6, M.sin(a) * r + lk[1] * .6]); } this.poly(star, 0, 0, 1.08, U.star); }
          else { const pts = []; const ph = t * 5; for (let i = 0; i < 34; i++) { const a = i / 33 * 3.2 * TAU + ph, r = .06 + i / 33 * .62; pts.push([M.cos(a) * r, M.sin(a) * r]); } this.ribbon(pts, .14, 1.08, U.spiral, false); }
          if (sh === 0) { this.patch([1, lk[0] - .3, lk[1] + .3], 0, .3 + .04 * ps, 2, 1.045, U.hi, 1, 12); this.patch([1, lk[0] + .26, lk[1] - .24], 0, .13, 1, 1.045, U.hi, 1, 8); }
        } else if (sh === 6) { this.ribbon([[-.5, .5], [.5, -.5]], .22, 1.1, U.lash, false); this.ribbon([[-.5, -.5], [.5, .5]], .22, 1.1, U.lash, false); }
      }
      // Lider (Haut-Farbe, dunkle Kante)
      const bw = .13, edge = U.lash, skin = e.uv, ts = M.sin(tilt) * so, tc = M.cos(tilt);
      const lid = (pole, u, R) => { if (u < .02) return; const th = M.acos(clamp1(1 - 2 * u)); if (th > M.PI - .02) { this.patch(pole, 0, M.PI, 8, R, skin, 1, 18); return; } const b = M.min(bw, th * .5); this.patch(pole, 0, th - b, 5, R, skin, 1, 18); this.patch(pole, th - b, th, 1, R + .004, edge, 1, 18); };
      lid([0, ts, tc], lu, 1.1); lid([0, ts * .5, -tc], ll, 1.1);
      if (sh === 4 || sh === 5) { const pts = []; for (let i = 0; i < 12; i++) { const x = -.62 + 1.24 * i / 11, y = (sh === 4 ? 1 : -1) * (.26 * (1 - (x / .62) * (x / .62))) - (sh === 4 ? .1 : -.05); pts.push([x, y]); } this.ribbon(pts, .2, 1.12, edge); }
      if (P.tear > 0) { const k = P.tear, y = -.55 - k * .3, tx = so * .22; const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([tx + M.cos(a) * .16, y + M.sin(a) * .2 - .05]); } pts.push([tx, y + .42]); this.poly(pts.slice(0, 12).concat([[tx, y + .38]]).sort((p, q) => M.atan2(p[1] - y, p[0] - tx) - M.atan2(q[1] - y, q[0] - tx)), tx, y, 1.42, U.tear); this.poly([[tx - .05, y + .08], [tx - .02, y + .18], [tx - .09, y + .14]], tx, y, 1.44, U.tearHi); }
      if (P.blush > 0) { const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([so * .55 + M.cos(a) * .55 * P.blush, -1.15 + M.sin(a) * .24 * P.blush]); } this.poly(pts, so * .55, -1.15, 1.3, U.blush); }
    }
    this.ver++; return this;
  };
  function clamp1(x) { return x < -1 ? -1 : x > 1 ? 1 : x; }
  RB.Models = { PAL, palUV, Face, face: mod => new Face(mod), MAXJ, get, has, parse, pose: m => new Pose(m), names: () => (RB.ModelData && RB.ModelData.models) ? Object.keys(RB.ModelData.models) : [], _acc: acc };
})(typeof window !== 'undefined' ? window : globalThis);
