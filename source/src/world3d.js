/* =====================================================================================
   Riftbound Arena - RB.World3D: kleiner, eigenstaendiger WebGL2-Renderer (kein three.js) fuer die 3D-Welt unter dem DOM-Brett.
   - Vollbild-Canvas hinter dem DOM (pointer-events: none), Kamera = exakt die CSS-Perspektive des gekippten Tisches (.bd3d rotateX).
   - Weltkoordinaten: x nach rechts, y nach oben, z zum Spieler; 1 Einheit = 100 CSS-px; Ursprung = Mitte der Vorderkante des Bretts.
   - Dioramen (Themen) stehen in world3d.themes.js; Doku: docs/WORLD3D.md.  Kein WebGL2 / Effekte "Aus" => RB.Scenes (2D) bleibt aktiv.
   ===================================================================================== */
(function (root) {
  'use strict';
  const RB = root.RB = root.RB || {};
  const M = Math, K = 100, PI = M.PI;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  function rng(seed) { let a = (seed >>> 0) || 1; const f = function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = M.imul(t ^ (t >>> 15), t | 1); t ^= t + M.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (lo, hi) => lo + (hi - lo) * f(); f.i = (lo, hi) => M.floor(lo + (hi - lo + 1) * f()); f.pick = a2 => a2[M.floor(f() * a2.length) % a2.length]; return f; }
  function hstr(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = M.imul(h, 16777619); } return h >>> 0; }
  const hash2 = (x, y) => { let h = M.imul(x | 0, 374761393) + M.imul(y | 0, 668265263); h = M.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function vnoise(x, z) { const ix = M.floor(x), iz = M.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1); return lerp(lerp(a, b, ux), lerp(c, d, ux), uz); }
  function fbm(x, z, o) { let s = 0, a = .5, f = 1; for (let i = 0; i < (o || 4); i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= .5; } return s; }

  /* ================================================================ Mesh-Builder (Low-Poly, Vertexfarben, flach oder glatt schattiert)
     Vertex: pos3 nrm3 col4 aux3(sway, kind, emissive) = 13 floats.  kind: 0 normal, 1 Wasser, 2 Fahnenstoff, 3 Tischflaeche, 4 Besitzerkante. */
  function Builder(seed) {
    this.sol = []; this.tra = []; this.fsol = []; this.ftra = []; this.cur = this.sol; this.r = rng(seed || 1); this.T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.st = [];
    this.c = [.7, .7, .7, 1]; this.jit = .05; this.sw = 0; this.sy0 = 0; this.sh = 1; this.kind = 0; this.em = 0; this.ctr = [0, 0, 0]; this.fo = 0;
    this.pa = []; this.groups = []; this.lights = []; this.mn = [1e9, 1e9, 1e9]; this.mx = [-1e9, -1e9, -1e9];
  }
  const BP = Builder.prototype;
  BP.push = function () { this.st.push(this.T.slice()); return this; };
  BP.pop = function () { this.T = this.st.pop(); return this; };
  BP.reset = function () { this.T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.st.length = 0; return this; };
  BP.translate = function (x, y, z) { const T = this.T; T[3] += T[0] * x + T[1] * y + T[2] * z; T[7] += T[4] * x + T[5] * y + T[6] * z; T[11] += T[8] * x + T[9] * y + T[10] * z; return this; };
  BP.scale = function (x, y, z) { const T = this.T; if (y === undefined) { y = z = x; } for (let i = 0; i < 12; i += 4) { T[i] *= x; T[i + 1] *= y; T[i + 2] *= z; } return this; };
  BP.rotY = function (a) { const T = this.T, c = M.cos(a), s = M.sin(a); for (let i = 0; i < 12; i += 4) { const p = T[i], q = T[i + 2]; T[i] = p * c - q * s; T[i + 2] = p * s + q * c; } return this; };
  BP.rotX = function (a) { const T = this.T, c = M.cos(a), s = M.sin(a); for (let i = 0; i < 12; i += 4) { const p = T[i + 1], q = T[i + 2]; T[i + 1] = p * c + q * s; T[i + 2] = -p * s + q * c; } return this; };
  BP.rotZ = function (a) { const T = this.T, c = M.cos(a), s = M.sin(a); for (let i = 0; i < 12; i += 4) { const p = T[i], q = T[i + 1]; T[i] = p * c + q * s; T[i + 1] = -p * s + q * c; } return this; };
  BP.tp = function (x, y, z, o) { const T = this.T; o = o || [0, 0, 0]; o[0] = T[0] * x + T[1] * y + T[2] * z + T[3]; o[1] = T[4] * x + T[5] * y + T[6] * z + T[7]; o[2] = T[8] * x + T[9] * y + T[10] * z + T[11]; return o; };
  BP.color = function (r, g, b, a) { if (r.length) { this.c = [r[0], r[1], r[2], r[3] == null ? 1 : r[3]]; } else this.c = [r, g, b, a == null ? 1 : a]; return this; };
  BP.sink = function (n) { this.cur = n === 'trans' ? this.tra : n === 'fg' ? this.fsol : n === 'ftrans' ? this.ftra : this.sol; return this; };
  // Vordergrund-Schicht: alles, was fn() zeichnet (feste Flaechen), landet im FG-Mesh (oberhalb der DOM-Karten); on=false => normal (Hintergrund)
  // Jeder aeusserste fgRun(true) = eine "Prop-Gruppe": Vertexbereiche in fsol/ftra + lokale Bounding-Box. Zur Laufzeit (propsStep) wird die Gruppe je Layout skaliert/verschoben, damit sie keine Karten ueberdeckt.
  BP.fgRun = function (on, fn) { const c = this.cur;
    if (on && !this._g) { const g = { s0: this.fsol.length, t0: this.ftra.length, p0: this.pa.length, l0: this.lights.length }; this._g = g; this.cur = this.fsol; try { fn(); } finally { this.cur = c; this._g = null; }
      g.s1 = this.fsol.length; g.t1 = this.ftra.length; g.p1 = this.pa.length; g.l1 = this.lights.length; if (g.s1 > g.s0) { const a = this.fsol; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = g.s0; i < g.s1; i += 13) { const x = a[i], y = a[i + 1], z = a[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        g.bb = [x0, y0, z0, x1, y1, z1]; g.bx = (x0 + x1) / 2; g.bz = (z0 + z1) / 2; g.by = y0; this.groups.push(g); } return this; }
    if (on) this.cur = this.fsol; try { fn(); } finally { this.cur = c; } return this; };
  BP.setSway = function (amt, y0, h) { this.sw = amt || 0; this.sy0 = y0 || 0; this.sh = h || 1; return this; };
  BP.center = function (x, y, z) { this.ctr = this.tp(x, y, z); return this; };
  // Dreieck in lokalen Koordinaten; flache Normale, nach aussen (weg von ctr) bzw. nach oben (fo=1) ausgerichtet
  BP.tri = function (a, b, c, ca, cb, cc) {
    const p0 = this.tp(a[0], a[1], a[2]), p1 = this.tp(b[0], b[1], b[2]), p2 = this.tp(c[0], c[1], c[2]);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = M.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
    if (this.fo === 1) { if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } } else { const cx = (p0[0] + p1[0] + p2[0]) / 3 - this.ctr[0], cy = (p0[1] + p1[1] + p2[1]) / 3 - this.ctr[1], cz = (p0[2] + p1[2] + p2[2]) / 3 - this.ctr[2]; if (nx * cx + ny * cy + nz * cz < 0) { nx = -nx; ny = -ny; nz = -nz; } }
    const j = 1 + (this.r() - .5) * 2 * this.jit, c0 = this.c, A = this.cur, cs = [ca, cb, cc], ps = [p0, p1, p2];
    for (let i = 0; i < 3; i++) {
      const cl = cs[i] || c0, p = ps[i], k = cs[i] ? 1 : j;
      let sw = 0; if (this.sw) sw = this.sw * M.pow(clamp((p[1] - this.sy0) / this.sh, 0, 1), 1.4);
      A.push(p[0], p[1], p[2], nx, ny, nz, cl[0] * k, cl[1] * k, cl[2] * k, cl[3] == null ? c0[3] : cl[3], sw, this.kind, this.em);
      if (p[0] < this.mn[0]) this.mn[0] = p[0]; if (p[1] < this.mn[1]) this.mn[1] = p[1]; if (p[2] < this.mn[2]) this.mn[2] = p[2];
      if (p[0] > this.mx[0]) this.mx[0] = p[0]; if (p[1] > this.mx[1]) this.mx[1] = p[1]; if (p[2] > this.mx[2]) this.mx[2] = p[2];
    }
    return this;
  };
  BP.quad = function (a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); return this; };
  // Quader, Basis auf y=0, zentriert in x/z
  BP.box = function (w, h, d) { const x = w / 2, z = d / 2; this.center(0, h / 2, 0);
    const p = [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [-x, h, -z], [x, h, -z], [x, h, z], [-x, h, z]];
    [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach(f => this.quad(p[f[0]], p[f[1]], p[f[2]], p[f[3]])); return this; };
  // Zylinder / Kegelstumpf (r0 unten, r1 oben), Basis y=0
  BP.cyl = function (r0, r1, h, seg, caps) { seg = seg || 8; this.center(0, h / 2, 0);
    for (let i = 0; i < seg; i++) { const a0 = i / seg * PI * 2, a1 = (i + 1) / seg * PI * 2, c0 = M.cos(a0), s0 = M.sin(a0), c1 = M.cos(a1), s1 = M.sin(a1);
      const b0 = [c0 * r0, 0, s0 * r0], b1 = [c1 * r0, 0, s1 * r0], t0 = [c0 * r1, h, s0 * r1], t1 = [c1 * r1, h, s1 * r1];
      this.tri(b0, b1, t1); if (r1 > 1e-4) this.tri(b0, t1, t0);
      if (caps !== false) { if (r1 > 1e-4) this.tri([0, h, 0], t0, t1); if (r0 > 1e-4) this.tri([0, 0, 0], b1, b0); } }
    return this; };
  BP.cone = function (r, h, seg) { return this.cyl(r, 0, h, seg || 7); };
  // Doppelpyramide (Kristall): Mitte bei y = h*bot
  BP.dipyr = function (r, h, seg, bot) { seg = seg || 5; bot = bot == null ? .3 : bot; this.center(0, h * bot, 0); const yb = h * bot;
    for (let i = 0; i < seg; i++) { const a0 = i / seg * PI * 2, a1 = (i + 1) / seg * PI * 2, p0 = [M.cos(a0) * r, yb, M.sin(a0) * r], p1 = [M.cos(a1) * r, yb, M.sin(a1) * r]; this.tri([0, h, 0], p0, p1); this.tri([0, 0, 0], p1, p0); }
    return this; };
  // Ikosphaere (Cache der Basisgeometrie), jitter = Radiusstoerung, Mittelpunkt bei y = ry
  let ICO = null;
  function icoBase(sub) {
    if (ICO && ICO[sub]) return ICO[sub]; ICO = ICO || {};
    const t = (1 + M.sqrt(5)) / 2; let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => { const l = M.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; });
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let s = 0; s < sub; s++) { const mp = {}, nf = []; const mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mp[k] != null) return mp[k]; const p = [(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2], l = M.hypot(p[0], p[1], p[2]); v.push([p[0] / l, p[1] / l, p[2] / l]); return mp[k] = v.length - 1; };
      f.forEach(q => { const a = mid(q[0], q[1]), b = mid(q[1], q[2]), c = mid(q[2], q[0]); nf.push([q[0], a, c], [q[1], b, a], [q[2], c, b], [a, b, c]); }); f = nf; }
    return ICO[sub] = { v: v, f: f };
  }
  BP.ico = function (rx, ry, rz, sub, jit) { const g = icoBase(sub == null ? 1 : sub); jit = jit == null ? .15 : jit; ry = ry == null ? rx : ry; rz = rz == null ? rx : rz; this.center(0, ry, 0);
    const pv = g.v.map(p => { const k = 1 + (hash2(M.round(p[0] * 997), M.round(p[1] * 991) + M.round(p[2] * 983)) - .5) * 2 * jit; return [p[0] * rx * k, ry + p[1] * ry * k, p[2] * rz * k]; });
    g.f.forEach(q => this.tri(pv[q[0]], pv[q[1]], pv[q[2]])); return this; };
  BP.rock = function (r, sq) { return this.ico(r, r * (sq || .65), r * .9, 1, .28); };
  // Gelaende: x in [-w,w], z in [-d,d]; hf(x,z)->hoehe, cf(x,z,h)->[r,g,b]; opt.skirt: Sockelwand bis y = -skirt (Farbe opt.skirtCol)
  BP.terrain = function (w, d, nx, nz, hf, cf, opt) {
    opt = opt || {}; const H = [], P = (i, j) => [-w + 2 * w * i / nx, 0, -d + 2 * d * j / nz]; this.fo = 1;
    for (let j = 0; j <= nz; j++) { H[j] = []; for (let i = 0; i <= nx; i++) { const p = P(i, j); H[j][i] = hf(p[0], p[2]); } }
    const sm = opt.smooth, e = .02;
    const nrm = (x, z) => { const dx = hf(x + e, z) - hf(x - e, z), dz = hf(x, z + e) - hf(x, z - e), l = M.hypot(dx, 2 * e, dz); return [-dx / l, 2 * e / l, -dz / l]; };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), dd = P(i, j + 1); a[1] = H[j][i]; b[1] = H[j][i + 1]; c[1] = H[j + 1][i + 1]; dd[1] = H[j + 1][i];
      const mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, cl = cf(mx, mz, (a[1] + b[1] + c[1] + dd[1]) / 4);
      if (sm) { const cs = [a, b, c, dd].map(p => cf(p[0], p[2], p[1])); this.tri(a, b, c, cs[0], cs[1], cs[2]); this.tri(a, c, dd, cs[0], cs[2], cs[3]); this.smoothLast(nrm, [a, b, c, a, c, dd]); }
      else { this.c = [cl[0], cl[1], cl[2], 1]; const f = (i + j) & 1; if (f) { this.tri(a, b, c); this.tri(a, c, dd); } else { this.tri(a, b, dd); this.tri(b, c, dd); } }
    }
    if (opt.skirt) { const y0 = -opt.skirt, sc = opt.skirtCol || [.3, .3, .34]; this.c = [sc[0], sc[1], sc[2], 1]; this.fo = 0; this.ctr = this.tp(0, y0 - 1, 0);
      for (let i = 0; i < nx; i++) { let a = P(i, 0), b = P(i + 1, 0); this.quad([a[0], H[0][i], a[2]], [b[0], H[0][i + 1], b[2]], [b[0], y0, b[2]], [a[0], y0, a[2]]); a = P(i, nz); b = P(i + 1, nz); this.quad([a[0], H[nz][i], a[2]], [b[0], H[nz][i + 1], b[2]], [b[0], y0, b[2]], [a[0], y0, a[2]]); }
      for (let j = 0; j < nz; j++) { let a = P(0, j), b = P(0, j + 1); this.quad([a[0], H[j][0], a[2]], [b[0], H[j + 1][0], b[2]], [b[0], y0, b[2]], [a[0], y0, a[2]]); a = P(nx, j); b = P(nx, j + 1); this.quad([a[0], H[j][nx], a[2]], [b[0], H[j + 1][nx], b[2]], [b[0], y0, b[2]], [a[0], y0, a[2]]); }
    }
    this.fo = 0; return this; };
  BP.smoothLast = function (nrm, ps) { const A = this.cur, n = A.length; for (let i = 0; i < 6; i++) { const q = nrm(ps[i][0], ps[i][2]), o = n - (6 - i) * 13; A[o + 3] = q[0]; A[o + 4] = q[1]; A[o + 5] = q[2]; } };
  // Wasserflaeche (Wellen im Vertexshader), in die transparente Senke
  BP.water = function (x0, z0, x1, z1, y, nx, nz, col) { const cur = this.cur, k = this.kind, fo = this.fo; this.cur = this.tra; this.kind = 1; this.fo = 1; this.c = col;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = [lerp(x0, x1, i / nx), y, lerp(z0, z1, j / nz)], b = [lerp(x0, x1, (i + 1) / nx), y, a[2]], c = [b[0], y, lerp(z0, z1, (j + 1) / nz)], d = [a[0], y, c[2]]; this.tri(a, b, c); this.tri(a, c, d); }
    this.cur = cur; this.kind = k; this.fo = fo; return this; };
  // weicher Blob-Schatten (Ellipse) auf dem Boden
  BP.blob = function (x, y, z, rx, rz, a) { const cur = this.cur, c = this.c, fo = this.fo, k = this.kind, sw = this.sw, jit = this.jit; this.cur = cur === this.fsol ? this.ftra : this.tra; this.fo = 1; this.kind = 0; this.sw = 0; this.jit = 0; this.c = [0, 0, 0, a == null ? .35 : a]; const n = 10;
    for (let i = 0; i < n; i++) { const a0 = i / n * PI * 2, a1 = (i + 1) / n * PI * 2; this.tri([x, y, z], [x + M.cos(a0) * rx, y, z + M.sin(a0) * rz], [x + M.cos(a1) * rx, y, z + M.sin(a1) * rz], [0, 0, 0, a == null ? .35 : a], [0, 0, 0, 0], [0, 0, 0, 0]); }
    this.cur = cur; this.c = c; this.fo = fo; this.kind = k; this.sw = sw; this.jit = jit; return this; };
  // gerichteter weicher Schlagschatten (Sonne von links/vorn => Schatten nach rechts hinten); landet im FG-Transparent-Mesh wenn innerhalb fgRun => faellt auch auf die Karten
  BP.cast = function (x, z, h, r, a, ang) { const cur = this.cur, c = this.c, fo = this.fo, k = this.kind, sw = this.sw, jit = this.jit; this.cur = cur === this.fsol ? this.ftra : this.tra; this.fo = 1; this.kind = 0; this.sw = 0; this.jit = 0; a = a == null ? .42 : a;
    const dx = M.cos(ang == null ? -.62 : ang), dz = M.sin(ang == null ? -.62 : ang), L = h * .55 + r, ry = r * 1.15, n = 14, cx = x + dx * L * .42, cz = z + dz * L * .42, rx = L * .62 + r * .5;
    const pt = (t, q) => { const u = M.cos(t) * rx * q, v = M.sin(t) * ry * q; return [cx + dx * u - dz * v, .012, cz + dz * u + dx * v]; };
    for (let i = 0; i < n; i++) { const a0 = i / n * PI * 2, a1 = (i + 1) / n * PI * 2; const A0 = [0, 0, 0, a * .9], O = [0, 0, 0, 0];
      this.tri([cx, .012, cz], pt(a0, .5), pt(a1, .5), A0, A0, A0); this.tri(pt(a0, .5), pt(a0, 1), pt(a1, 1), A0, O, O); this.tri(pt(a0, .5), pt(a1, 1), pt(a1, .5), A0, O, A0); }
    this.cur = cur; this.c = c; this.fo = fo; this.kind = k; this.sw = sw; this.jit = jit; return this; };
  // Lichtpunkt (lokal) + sichtbarer Glow-Sprite
  BP.light = function (x, y, z, col, inten, rad, flick) { this.lights.push([x, y, z, col[0], col[1], col[2], inten, rad, flick || 0]); return this; };
  BP.glow = function (x, y, z, size, col, a, flick) { const p = this.tp(x, y, z); this.pa.push(p[0], p[1], p[2], 0, 0, 0, 1, this.r(), col[0], col[1], col[2], a == null ? .8 : a, size, flick === false ? 8 : 6); return this; };
  // Partikel: kind 0 Funke, 1 Glueh, 2 Staub, 3 Schnee, 4 Mote, 5 Rauch, 8 Nebel; box = [x0,y0,z0,x1,y1,z1] (lokal, durch Transform), vel = [vx,vy,vz]
  BP.emit = function (kind, n, box, vel, life, size, col, alpha) { const R = this.r; vel = vel || [0, 0, 0]; life = life || [2, 4]; size = size || [.02, .04]; alpha = alpha == null ? .8 : alpha;
    for (let i = 0; i < n; i++) { const p = this.tp(lerp(box[0], box[3], R()), lerp(box[1], box[4], R()), lerp(box[2], box[5], R())); const c = col.length && col[0].length ? col[R() * col.length | 0] : col;
      this.pa.push(p[0], p[1], p[2], vel[0] * (.6 + R() * .8), vel[1] * (.6 + R() * .8), vel[2] * (.6 + R() * .8), life[0] + R() * (life[1] - life[0]), R(), c[0], c[1], c[2], alpha * (.6 + R() * .4), size[0] + R() * (size[1] - size[0]), kind); }
    return this; };
  RB.World3D = RB.World3D || {}; const W = RB.World3D;
  W.Builder = Builder; W.util = { rng: rng, hstr: hstr, vnoise: vnoise, fbm: fbm, hash2: hash2, clamp: clamp, lerp: lerp };
  W._themes = W._themes || {}; W._reg = (k, f) => { W._themes[k] = f; };

  /* ================================================================ GL-Kern */
  let gl = null, cv = null, oc = null, bgR = null, fgR = null, fgCv = null, GLok = true, lost = false;   // cv = Hintergrund-Canvas (DOM), oc = OffscreenCanvas mit dem GL-Kontext, fgCv = Vordergrund-Canvas (im .table, ueber den Karten)
  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec4 a_col; layout(location=3) in vec3 a_aux; layout(location=4) in vec4 a_jj; layout(location=5) in vec4 a_ww;
uniform float u_skin; uniform mat4 u_jm[24]; uniform sampler2D u_atlas; uniform float u_emis;
uniform mat4 u_vp; uniform vec3 u_pos; uniform vec3 u_scl; uniform float u_yaw; uniform float u_time; uniform float u_wind; uniform float u_raise; uniform float u_lean;
out vec3 v_wp; out vec3 v_n; out vec4 v_col; out vec3 v_aux; out vec3 v_lp; out float v_w;
void main(){
  vec3 p=a_pos; vec3 n=a_nrm; vec3 ax=a_aux; vec4 cl=a_col;
  if(u_skin>0.5){ mat4 sm=u_jm[int(a_jj.x+0.5)]*a_ww.x+u_jm[int(a_jj.y+0.5)]*a_ww.y+u_jm[int(a_jj.z+0.5)]*a_ww.z+u_jm[int(a_jj.w+0.5)]*a_ww.w; p=(sm*vec4(a_pos,1.0)).xyz; n=normalize(mat3(sm)*a_nrm); ax=vec3(0.0,0.0,u_emis); cl=vec4(textureLod(u_atlas,a_col.xy,0.0).rgb,1.0); }
  float k=ax.y;
  if(ax.x>0.0 && k<0.5){ float ph=u_time*1.6+p.x*2.1+p.z*1.7; p.x+=sin(ph)*0.03*ax.x*u_wind; p.z+=sin(ph*0.83+1.7)*0.021*ax.x*u_wind; p.y-=abs(sin(ph))*0.004*ax.x; }
  if(k>1.5 && k<2.5){ p.y-=(1.0-u_raise)*0.34; p.z+=sin(u_time*3.4+p.x*13.0)*0.028*ax.x; }
  if(k>0.5 && k<1.5){ p.y+=sin(p.x*2.6+u_time*1.25)*0.014+sin(p.z*3.4-u_time*1.6+p.x)*0.011; }
  v_lp=p; float c=cos(u_yaw), s=sin(u_yaw);
  p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  vec3 wp=p*u_scl+u_pos; wp.z-=wp.y*u_lean; v_wp=wp; v_n=n/u_scl; v_col=cl; v_aux=ax;
  gl_Position=u_vp*vec4(wp,1.0); v_w=gl_Position.w;
}`;
  const FS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_n; in vec4 v_col; in vec3 v_aux; in vec3 v_lp; in float v_w; out vec4 o;
uniform vec3 u_sunDir; uniform vec3 u_sunCol; uniform vec3 u_skyCol; uniform vec3 u_gndCol; uniform vec3 u_fogCol; uniform vec2 u_fog; uniform float u_time; uniform vec3 u_eye;
uniform vec4 u_pl[8]; uniform vec3 u_plc[8]; uniform int u_nl;
uniform float u_fg; uniform float u_fade; uniform vec4 u_cr[40]; uniform float u_cw[40]; uniform float u_cz[40]; uniform int u_ncr; uniform vec3 u_ptr; uniform vec3 u_scr;
uniform vec3 u_tint; uniform float u_tintAmt; uniform float u_ring; uniform float u_ringAmt; uniform float u_pulse; uniform float u_glow; uniform vec3 u_turn; uniform vec2 u_tb;
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
uniform float u_cloud;
void main(){
  vec3 n=normalize(v_n); vec3 base=v_col.rgb; float emis=v_aux.z; float k=v_aux.y; float alpha=v_col.a; vec3 V=normalize(u_eye-v_wp);
  float dist=length(v_lp.xz*vec2(0.5,1.0));
  if(k>1.5 && k<2.5){ base=mix(base,u_tint*vec3(1.1),0.85*step(0.01,u_tintAmt)); if(dot(n,V)<0.0) n=-n; emis+=0.15; }
  if(k>3.5 && k<4.5){ base=mix(vec3(0.5,0.4,0.26),u_tint,u_tintAmt); emis=0.2+0.7*u_tintAmt+u_pulse*0.8*(0.5+0.5*sin(u_time*7.0))+u_glow*0.9; }
  if(k>2.5 && k<3.5){
    vec2 g=v_wp.xz; float t=h21(floor(g*2.0)); base*=0.78+0.4*t; vec2 f=abs(fract(g*2.0)-0.5); float ln=step(0.465,max(f.x,f.y)); base*=1.0-0.45*ln;
    float de=min(u_tb.x-abs(v_wp.x),min(v_wp.z+u_tb.y,-v_wp.z)); emis+=exp(-max(de,0.0)*4.0)*0.55*dot(u_turn,vec3(0.33));
    base+=u_turn*exp(-max(de,0.0)*5.0)*0.12;
  }
  if(u_ringAmt>0.001 && k<2.5 && k>-0.5){ float rb=exp(-pow((dist-u_ring)*7.0,2.0)); base=mix(base,u_tint*1.2,rb*u_ringAmt*0.7); emis+=rb*u_ringAmt*0.9; }
  float ndl=max(dot(n,u_sunDir),0.0); vec3 hemi=mix(u_gndCol,u_skyCol,n.y*0.5+0.5);
  vec3 lit=hemi+u_sunCol*vec3(1.1,1.02,0.86)*ndl*1.1; vec3 sp=vec3(0.0);
  { float back=max(dot(n,-normalize(vec3(u_sunDir.x,0.0,u_sunDir.z)+vec3(0.001))),0.0); lit+=vec3(0.06,0.12,0.3)*back*(0.5+0.5*(1.0-n.y))*step(k,2.5);
    float fr0=pow(1.0-max(dot(n,V),0.0),2.6); lit+=(u_sunCol*vec3(1.0,0.74,0.42)*(0.25+0.75*ndl)+vec3(0.05,0.1,0.22))*fr0*0.62*step(k,0.5); }
  vec3 nw=n;
  if(k>0.5 && k<1.5){
    float t=u_time; float a1=cos(v_lp.x*2.6+t*1.25)*0.014*2.6+cos(v_lp.z*3.4-t*1.6+v_lp.x)*0.011; float a2=cos(v_lp.z*3.4-t*1.6+v_lp.x)*0.011*3.4;
    float r1=sin(v_lp.x*19.0+v_lp.z*7.0+t*2.3)*sin(v_lp.z*14.0-v_lp.x*5.0-t*1.9)*0.02+sin(v_lp.x*31.0-v_lp.z*11.0+t*3.1)*0.012;
    nw=normalize(vec3(-(a1)*5.0-r1,1.0,-(a2)*5.0+r1)); vec3 R=reflect(-u_sunDir,nw); float spc=pow(max(dot(R,V),0.0),48.0); float fr=pow(1.0-max(dot(nw,V),0.0),3.0);
    sp=u_sunCol*spc*1.6; base=mix(base,u_skyCol*1.3+vec3(0.06),fr*0.55); alpha=clamp(alpha+fr*0.2+spc*0.3,0.0,1.0); lit=hemi+u_sunCol*max(dot(nw,u_sunDir),0.0)*0.6;
  }
  for(int i=0;i<8;i++){ if(i>=u_nl) break; vec3 d=u_pl[i].xyz-v_wp; float L=length(d)+0.001; float at=clamp(1.0-L/u_pl[i].w,0.0,1.0); at*=at; float nd=max(dot(nw,d/L),0.0)*0.8+0.2; lit+=u_plc[i]*at*nd; }
  lit+=vec3(0.7,0.05,0.02)*u_pulse*(0.35+0.35*sin(u_time*7.0))*step(k,0.5);
  vec3 col=base*lit+base*emis*1.4+sp+vec3(1.0,0.8,0.3)*u_glow*0.18*step(k,0.5)*(1.0-smoothstep(0.0,1.0,dist));
  if(k<0.5 && n.y<0.72){ col*=mix(0.66,1.0,smoothstep(0.0,0.32,v_wp.y+n.y*0.1)); }   // contact darkening (AO-ish) where props meet the ground
  if(u_cloud>0.0 && (k<0.5 || (k>2.5 && k<3.5)) && n.y>0.35){ float cs=smoothstep(0.5,0.78,vn2(v_wp.xz*0.24+vec2(u_time*0.045,u_time*0.018))); col*=1.0-u_cloud*0.3*cs; }   // drifting cloud shadows
  float f=clamp((v_w/100.0-u_fog.x)/(u_fog.y-u_fog.x),0.0,1.0); col=mix(col,u_fogCol,f*f*0.7);
  col=1.0-exp(-col*1.7);
  if(u_fg>0.5){ float ff=1.0;
    if(u_fade>0.0){ vec2 sp=vec2(gl_FragCoord.x/u_scr.x,u_scr.y-gl_FragCoord.y/u_scr.x);
      for(int i=0;i<40;i++){ if(i>=u_ncr) break; vec4 r=u_cr[i]; vec2 d=max(r.xy-sp,sp-r.zw); float ds=max(d.x,d.y);
        if(u_cz[i]>-50.0){ float behind=step(v_wp.z,u_cz[i]-0.02); float ins=1.0-smoothstep(0.0,2.5,ds); ff=min(ff,1.0-behind*ins*u_cw[i]*0.98); }
        else ff=min(ff,mix(1.0,mix(u_scr.z,1.0,smoothstep(0.0,24.0,ds)),u_cw[i])); }
      if(u_ptr.z>0.0){ float dp=length(sp-u_ptr.xy); ff=min(ff,mix(0.6,1.0,smoothstep(u_ptr.z*0.4,u_ptr.z,dp))); }
      ff=mix(1.0,ff,u_fade); }
    float aa=alpha*ff; o=vec4(col*aa,aa); } else o=vec4(col,alpha);
}`;
  const SKVS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.9999,1.0); }`;
  const SKFS = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 u_res; uniform float u_time; uniform vec3 u_c1; uniform vec3 u_c2; uniform vec3 u_cc; uniform float u_clouds; uniform float u_stars; uniform vec3 u_neb; uniform vec2 u_cam; uniform float u_oct;
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ if(float(i)>=u_oct) break; s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec2 uv=gl_FragCoord.xy/u_res; float asp=u_res.x/u_res.y; vec2 p=vec2(uv.x*asp,uv.y)+u_cam*0.0004;
  vec3 col=mix(u_c2,u_c1,smoothstep(0.0,1.0,uv.y));
  float cl=fbm(p*2.4+vec2(u_time*0.012,u_time*0.004)); float cm=smoothstep(0.42,0.82,cl)*u_clouds; float cl2=fbm(p*5.0-vec2(u_time*0.02,0.0)+7.0);
  col=mix(col,u_cc*(0.8+0.35*cl2),cm*0.75);
  vec2 g=gl_FragCoord.xy/22.0; vec2 id=floor(g); float hs=h21(id); float st=step(0.965,hs)*smoothstep(0.3,0.0,length(fract(g)-0.5))*(0.5+0.5*sin(u_time*(1.0+hs*2.0)+hs*60.0));
  col+=vec3(0.85,0.9,1.0)*st*u_stars;
  float nb=fbm(p*1.6+vec2(3.0,u_time*0.006)); col+=u_neb*pow(nb,2.6)*1.8;
  col*=1.0-0.5*dot(uv-0.5,uv-0.5)*2.0;
  o=vec4(col,1.0);
}`;
  const PVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_p0; layout(location=1) in vec3 a_v; layout(location=2) in vec2 a_lp; layout(location=3) in vec4 a_col; layout(location=4) in vec2 a_sk;
uniform mat4 u_vp; uniform vec3 u_pos; uniform vec3 u_scl; uniform float u_time; uniform float u_pxk; uniform float u_dpr; uniform float u_flick;
out vec4 v_c;
void main(){
  float L=a_lp.x, ph=a_lp.y, k=a_sk.y, t=u_time; float age=fract((t+ph*L)/L); vec3 p=a_p0; float a=a_col.a; float sz=a_sk.x; float add=1.0;
  if(k<0.5){ p+=a_v*age*L; p.x+=sin(t*2.3+ph*40.0)*0.03*age; a*=sin(age*3.1416); sz*=(1.0-age*0.6); }
  else if(k<1.5){ p+=vec3(sin(t*0.7+ph*20.0),sin(t*1.1+ph*9.0)*0.5,cos(t*0.6+ph*13.0))*a_v.x; float q=0.5+0.5*sin(t*(1.5+a_v.y)+ph*40.0); a*=0.15+0.85*q*q; }
  else if(k<2.5){ p+=a_v*age*L; a*=sin(age*3.1416)*0.7; add=0.5; }
  else if(k<3.5){ p.y=a_p0.y-age*a_v.y; p.x+=sin(t*0.8+ph*30.0)*0.06+a_v.x*age*L; a*=smoothstep(0.0,0.08,age)*smoothstep(1.0,0.9,age); add=0.7; }
  else if(k<4.5){ float ang=t*a_v.x+ph*6.283; p+=vec3(cos(ang)*a_v.z,age*a_v.y*L,sin(ang)*a_v.z); a*=sin(age*3.1416); }
  else if(k<5.5){ p+=a_v*age*L; sz*=1.0+age*2.5; a*=sin(age*3.1416)*0.55; add=0.0; }
  else if(k<6.5){ a*=1.0-0.09*u_flick*(0.5+0.5*sin(t*1.6+ph*50.0)*sin(t*0.83+ph*17.0)); }
  else if(k<7.5){ float ag=(t-a_lp.y)/L; if(ag<0.0||ag>1.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); gl_PointSize=0.0; v_c=vec4(0.0); return; } p+=a_v*ag*(1.0-0.45*ag); a=abs(a_col.a)*(1.0-ag)*(1.0-ag); sz*=1.0+ag*2.2; add=a_col.a<0.0?0.0:0.7; }
  else if(k<8.5){ a*=0.6; add=1.0; }
  else { p+=vec3(sin(t*0.1+ph*30.0)*0.3,0.0,cos(t*0.08+ph*20.0)*0.15); a*=0.5; add=0.0; }
  vec3 wp=p*u_scl+u_pos; gl_Position=u_vp*vec4(wp,1.0); float w=gl_Position.w;
  gl_PointSize=clamp(sz*u_scl.y*u_pxk*u_dpr/w,1.0,110.0*u_dpr); v_c=vec4(a_col.rgb*a,a*(1.0-add));
}`;
  const PFS = `#version 300 es
precision highp float; in vec4 v_c; out vec4 o;
void main(){ vec2 c=gl_PointCoord-0.5; float r=dot(c,c)*4.0; float f=exp(-r*3.2)*(1.0-smoothstep(0.7,1.0,r)); o=vec4(v_c.rgb*f,v_c.a*f); }`;

  const P = {}; // programme
  function compile(vs, fs, name) {
    const mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) { throw new Error(name + ' shader: ' + gl.getShaderInfoLog(h)); } return h; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ' link: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i), nm = inf.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, inf.name); }
    return { p: p, u: u };
  }

  /* GPU-Mesh aus Builder */
  const MESHES = new Set();
  function Mesh(b) {
    this.fd = new Float32Array(b.fsol || []); this.ftd = new Float32Array(b.ftra || []); this.sd = new Float32Array(b.sol); this.td = new Float32Array(b.tra); this.pd = new Float32Array(b.pa); this.lights = b.lights; this.mn = b.mn; this.mx = b.mx;
    this.fn = this.fd.length / 13; this.ftn = this.ftd.length / 13; this.sn = this.sd.length / 13; this.tn = this.td.length / 13; this.pn = this.pd.length / 14; this.vis = true; this.dead = false; this.up(); MESHES.add(this);
    this.groups = (b.groups || []).map(g => Object.assign(g, { s: 1, tg: 1, dx: 0, tdx: 0, dz: 0, tdz: 0, ang: 0, vel: 0, ok: false, dirty: false })); if (this.groups.length) { this.fd0 = this.fd.slice(); this.ftd0 = this.ftd.slice(); this.pd0 = this.pd.slice(); this.lights0 = this.lights.map(a => a.slice()); }
  }
  Mesh.prototype.up = function () {
    if (!gl) return; const mkv = (data, n) => { if (!n) return null; const vao = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const S = 52; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, S, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, S, 40); return { vao: vao, vb: vb }; };
    this.s = mkv(this.sd, this.sn); this.t = mkv(this.td, this.tn); this.f = mkv(this.fd, this.fn); this.ft = mkv(this.ftd, this.ftn);
    if (this.pn) { const vao = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, this.pd, gl.STATIC_DRAW); const S = 56;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, S, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, S, 32); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, S, 48); this.p = { vao: vao, vb: vb }; } else this.p = null;
    gl.bindVertexArray(null);
  };
  Mesh.prototype.dispose = function () { this.dead = true; MESHES.delete(this); if (!gl) return; [this.s, this.t, this.p, this.f, this.ft].forEach(o => { if (o) { gl.deleteBuffer(o.vb); gl.deleteVertexArray(o.vao); } }); this.s = this.t = this.p = this.f = this.ft = null; };
  W.mesh = function (fn, seed) { const b = new Builder(seed); fn(b); return new Mesh(b); };

  /* ================================================================ Zustand */
  const Q = { high: { dprD: 1.5, dprM: 1.75, lights: 8, part: 1, oct: 4, fpsCap: 0, shadow: 1 }, low: { dprD: 1, dprM: 1.3, lights: 4, part: .45, oct: 2, fpsCap: 30, shadow: 1 } };
  const ST = { mode: 'voll', q: Q.high, qn: 'high', on: false, raf: 0, last: 0, t: 0, frames: 0, w: 0, h: 0, dpr: 1, dirty: true, lay: 0, layT: 0, auto: true, avg: 0, acc: 0, nacc: 0, slow: 0, skip: 0, draws: 0, tris: 0, pts: 0, ms: 0, mobile: false, noTable: 0, scale: 1, lean: 0 };
  W.state = ST; W._night = () => ENV.tod > 3.8 && ENV.tod < 5.8;
  const C = { pxb: 0, pyb: 0, ox: 0, oy: 0, px: 0, py: 0, d: 1300, s: .3746, c: .9272, W: 1, H: 1, shx: 0, shy: 0, vp: new Float32Array(16), ex: 0, ey: 0, ez: 0, tiltCss: 22, flat: false, bw: 0, bh: 0 };
  W.cam = C;
  /* Kamera = exakt die CSS-Projektion: F = berechnete transform-Matrix von .bd3d (mit transform-origin eingefaltet, Zeilen-major 3x4) => beliebige Neigung/Gier/Zoom/Verschiebung (Kamerasteuerung) bleiben deckungsgleich mit dem DOM. */
  const F = new Float64Array(12); C.F = F; C.L0 = 0; C.T0 = 0; const _eye = [0, 0, 0];
  function setFTilt(deg, bh) { const s = M.sin(deg * PI / 180), c = M.cos(deg * PI / 180); F.set([1, 0, 0, 0, 0, c, -s, bh * (1 - c), 0, s, c, -s * bh]); }
  function camBuild() {
    const d = C.d, px = C.px, py = C.py, hw = C.W / 2, hh = C.H / 2, m = C.vp, bw = C.bw, bh = C.bh, base = [C.L0 + C.shx, C.T0 + C.shy, 0];
    const X = [0, 0, 0, 0], Y = [0, 0, 0, 0], Zr = [0, 0, 0, 0], Wv = [0, 0, 0, 0], R = [X, Y, Zr];
    for (let r = 0; r < 3; r++) { const o = r * 4, q = R[r]; q[0] = K * F[o]; q[1] = K * F[o + 2]; q[2] = K * F[o + 1]; q[3] = base[r] + F[o] * bw / 2 + F[o + 1] * bh + F[o + 3]; }
    for (let i = 0; i < 4; i++) Wv[i] = (i === 3 ? d : 0) - Zr[i];
    const wn = 250, wf = 4200, be = 2 / (1 / wf - 1 / wn), al = 1 - be / wf;
    for (let i = 0; i < 4; i++) {
      m[i * 4] = (d * (X[i] - (i === 3 ? px : 0)) + (px - hw) * Wv[i]) / hw;
      m[i * 4 + 1] = -(d * (Y[i] - (i === 3 ? py : 0)) + (py - hh) * Wv[i]) / hh;
      m[i * 4 + 2] = al * Wv[i] + (i === 3 ? be : 0);
      m[i * 4 + 3] = Wv[i];
    }
    // Auge in Weltkoordinaten: Nullstelle der Projektion (Schnitt der Ebenen x_c = y_c = w = 0)
    const a0 = m[0], a1 = m[4], a2 = m[8], b0 = m[1], b1 = m[5], b2 = m[9], c0 = m[3], c1 = m[7], c2 = m[11], r0 = -m[12], r1 = -m[13], r2 = -m[15];
    const det = a0 * (b1 * c2 - b2 * c1) - a1 * (b0 * c2 - b2 * c0) + a2 * (b0 * c1 - b1 * c0) || 1e-9;
    C.ex = (r0 * (b1 * c2 - b2 * c1) - a1 * (r1 * c2 - b2 * r2) + a2 * (r1 * c1 - b1 * r2)) / det;
    C.ey = (a0 * (r1 * c2 - b2 * r2) - r0 * (b0 * c2 - b2 * c0) + a2 * (b0 * r2 - r1 * c0)) / det;
    C.ez = (a0 * (b1 * r2 - r1 * c1) - a1 * (b0 * r2 - r1 * c0) + r0 * (b0 * c1 - b1 * c0)) / det;
  }
  // Bildschirmpunkt -> Punkt auf der Ebene y = h (Gleichungssystem aus der Projektionsmatrix, deckt jede Kamera ab)
  function groundAt(sx, sy, h, out) {
    const m = C.vp, nx = sx / C.W * 2 - 1, ny = 1 - sy / C.H * 2;
    const a = m[0] - nx * m[3], b = m[8] - nx * m[11], c = -(m[4] - nx * m[7]) * h - (m[12] - nx * m[15]);
    const d = m[1] - ny * m[3], e = m[9] - ny * m[11], f = -(m[5] - ny * m[7]) * h - (m[13] - ny * m[15]);
    const det = a * e - b * d; if (M.abs(det) < 1e-12) { out.x = out.z = 0; out.y = h; return out; }
    out.x = (c * e - b * f) / det; out.z = (a * f - c * d) / det; out.y = h; return out;
  }
  // Bildschirmpunkt -> Strahl in Weltkoordinaten (Ursprung = Auge)
  const _ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }, _g0 = { x: 0, y: 0, z: 0 };
  function rayOf(sx, sy) {
    groundAt(sx, sy, 0, _g0); let dx = _g0.x - C.ex, dy = _g0.y - C.ey, dz = _g0.z - C.ez; const l = M.hypot(dx, dy, dz) || 1; _ray.ox = C.ex; _ray.oy = C.ey; _ray.oz = C.ez; _ray.dx = dx / l; _ray.dy = dy / l; _ray.dz = dz / l; return _ray;
  }
  const _pg = { x: 0, y: 0, z: 0 };
  W.pickGround = function (x, y, out, h) { return groundAt(x, y, h || 0, out || _pg); };
  W.project = function (wx, wy, wz, out) { out = out || { x: 0, y: 0 }; const m = C.vp, x = m[0] * wx + m[4] * wy + m[8] * wz + m[12], y = m[1] * wx + m[5] * wy + m[9] * wz + m[13], w = m[3] * wx + m[7] * wy + m[11] * wz + m[15]; out.x = (x / w * .5 + .5) * C.W; out.y = (.5 - y / w * .5) * C.H; return out; };  // CSS-px

  /* ================================================================ Umgebung (Tageszeit pro Zug) */
  // sunDir ist aus Sicht der Szene: Vektor ZUR Sonne
  const TOD = [
    { sun: [1.0, .66, .42], dir: [-.6, .35, .35], sky: [.34, .30, .38], gnd: [.16, .13, .16], fog: [.16, .13, .22], c1: [.32, .36, .58], c2: [.95, .62, .42], st: 0 },   // Daemmerung
    { sun: [1.0, .94, .8], dir: [-.35, .82, .3], sky: [.42, .46, .56], gnd: [.2, .19, .18], fog: [.16, .22, .34], c1: [.22, .42, .78], c2: [.62, .78, .95], st: 0 },    // Tag
    { sun: [1.0, .98, .86], dir: [.1, .92, .25], sky: [.44, .48, .58], gnd: [.2, .2, .2], fog: [.16, .24, .36], c1: [.2, .42, .8], c2: [.6, .78, .96], st: 0 },          // Mittag
    { sun: [1.0, .48, .3], dir: [.65, .3, .35], sky: [.32, .26, .36], gnd: [.15, .11, .14], fog: [.18, .1, .2], c1: [.2, .18, .4], c2: [.95, .42, .3], st: .3 },       // Abend
    { sun: [.42, .52, .92], dir: [.3, .65, .45], sky: [.16, .2, .38], gnd: [.07, .08, .14], fog: [.05, .07, .16], c1: [.02, .04, .14], c2: [.1, .14, .32], st: 1 },    // Nacht
    { sun: [.5, .55, .95], dir: [-.2, .7, .4], sky: [.18, .2, .36], gnd: [.08, .09, .15], fog: [.06, .07, .16], c1: [.03, .05, .16], c2: [.14, .16, .36], st: 1 }];
  const ENV = { sun: [1, 1, 1], dir: [0, 1, 0], sky: [.4, .4, .5], gnd: [.2, .2, .2], fog: [.1, .15, .25], c1: [.2, .3, .6], c2: [.5, .6, .8], st: 0, dirN: [0, 1, 0], todT: 1, tod: 1, themeSky: [0, 0, 0], themeSky2: [0, 0, 0], clouds: .5, stars: 0, neb: [0, 0, 0], nebT: [0, 0, 0], cc: [1, 1, 1] };
  function mix3(o, a, b, t) { o[0] = lerp(a[0], b[0], t); o[1] = lerp(a[1], b[1], t); o[2] = lerp(a[2], b[2], t); }
  function ease3(o, tg, k) { o[0] += (tg[0] - o[0]) * k; o[1] += (tg[1] - o[1]) * k; o[2] += (tg[2] - o[2]) * k; }
  const _k = [0, 0, 0], _tg = {};
  function envUpdate(dt) {
    const turn = ST.turn || 1, ph = ((turn - 1) % 6 + 6) % 6; ENV.todT = ph; let d = ENV.todT - ENV.tod; if (d > 3) d -= 6; if (d < -3) d += 6; ENV.tod += clamp(d, -1, 1) * clamp(dt * .9, 0, 1); ENV.tod = (ENV.tod + 6) % 6;
    const a = M.floor(ENV.tod) % 6, b = (a + 1) % 6, f = ENV.tod - M.floor(ENV.tod), A = TOD[a], B = TOD[b];
    const k = 1, sm = clamp(dt * 3, 0, 1);
    mix3(_k, A.sun, B.sun, f); ease3(ENV.sun, _k, sm); mix3(_k, A.dir, B.dir, f); ease3(ENV.dir, _k, sm); mix3(_k, A.sky, B.sky, f); ease3(ENV.sky, _k, sm); mix3(_k, A.gnd, B.gnd, f); ease3(ENV.gnd, _k, sm); mix3(_k, A.fog, B.fog, f); ease3(ENV.fog, _k, sm);
    const l = M.hypot(ENV.dir[0], ENV.dir[1], ENV.dir[2]) || 1; ENV.dirN[0] = ENV.dir[0] / l; ENV.dirN[1] = ENV.dir[1] / l; ENV.dirN[2] = ENV.dir[2] / l;
    // Hintergrund: Mischung aus Tageszeit und Themenfarbe der Dioramen
    const th = ENV.themeSky, th2 = ENV.themeSky2, tw = ENV.themeW || 0;
    mix3(_k, A.c1, B.c1, f); const c1 = [_k[0], _k[1], _k[2]]; mix3(_k, A.c2, B.c2, f); const c2 = [_k[0], _k[1], _k[2]];
    const tk = .38 * tw; ENV.c1[0] += (lerp(c1[0], th[0], tk) - ENV.c1[0]) * sm; ENV.c1[1] += (lerp(c1[1], th[1], tk) - ENV.c1[1]) * sm; ENV.c1[2] += (lerp(c1[2], th[2], tk) - ENV.c1[2]) * sm;
    ENV.c2[0] += (lerp(c2[0], th2[0], tk) - ENV.c2[0]) * sm; ENV.c2[1] += (lerp(c2[1], th2[1], tk) - ENV.c2[1]) * sm; ENV.c2[2] += (lerp(c2[2], th2[2], tk) - ENV.c2[2]) * sm;
    ENV.st += (lerp(A.st, B.st, f) - ENV.st) * sm;
    ENV.cc[0] = lerp(.6, 1, 1 - ENV.st) * .9 + .1 * ENV.c2[0]; ENV.cc[1] = lerp(.62, 1, 1 - ENV.st) * .9 + .1 * ENV.c2[1]; ENV.cc[2] = lerp(.75, 1, 1 - ENV.st) * .9 + .1 * ENV.c2[2];
  }

  /* ================================================================ Lanes, Tisch, Aktoren */
  const OWN = [[.29, .55, 1], [1, .35, .28]], NEUT = [.55, .58, .68];
  const LANES = {}, LL = []; const ACTORS = []; const EV = {}; let TABLE = null, LAYOUT = null, LANELIST = [];
  W.on = function (ev, fn) { (EV[ev] = EV[ev] || []).push(fn); return fn; };
  W.off = function (ev, fn) { const a = EV[ev]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } };
  function emit(ev, a, b, c) { const l = EV[ev]; if (l) for (let i = 0; i < l.length; i++) { try { l[i](a, b, c); } catch (e) { /* ignore */ } } }
  W.emit = emit;
  W.addActor = function (a) { a.pos = a.pos || [0, 0, 0]; a.scl = a.scl || [1, 1, 1]; if (typeof a.scl === 'number') a.scl = [a.scl, a.scl, a.scl]; a.yaw = a.yaw || 0; a.visible = a.visible !== false; a.layer = a.layer === 'fg' ? 'fg' : 'bg'; a.radius = a.radius || .3; a.remove = () => { const i = ACTORS.indexOf(a); if (i >= 0) ACTORS.splice(i, 1); }; ACTORS.push(a); return a; };
  W.pickActor = function (x, y) {
    const r = rayOf(x, y); let best = null, bt = 1e9;
    for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (!a.visible || !a.pick) continue; const sk = a.pose ? 1 : 0, cx = a.pos[0] - r.ox, cy = a.pos[1] + a.radius * (sk ? a.scl[1] : 1) - r.oy, cz = a.pos[2] - r.oz, tc = cx * r.dx + cy * r.dy + cz * r.dz; if (tc < 0) continue; const d2 = cx * cx + cy * cy + cz * cz - tc * tc, rr = a.radius * (sk ? M.max(a.scl[0], a.scl[1], a.scl[2]) : M.max(a.scl[0], a.scl[1])); if (d2 <= rr * rr && tc < bt) { bt = tc; best = a; } }
    if (best) { const hit = { x: r.ox + r.dx * bt, y: r.oy + r.dy * bt, z: r.oz + r.dz * bt, t: bt }; const res = best.pick(hit); if (res !== false) return best; }
    return null;
  };
  W.lanes = function () { return LANELIST; }; W._actors = () => ACTORS;
  W.active = () => ST.on;

  const BURST_N = 192; let burstBuf = null, burstVao = null, burstVb = null, burstHead = 0;
  function burstInit() { burstBuf = new Float32Array(BURST_N * 14); for (let i = 0; i < BURST_N; i++) burstBuf[i * 14 + 6] = 1e-3; burstVao = gl.createVertexArray(); burstVb = gl.createBuffer(); gl.bindVertexArray(burstVao); gl.bindBuffer(gl.ARRAY_BUFFER, burstVb); gl.bufferData(gl.ARRAY_BUFFER, burstBuf, gl.DYNAMIC_DRAW); const S = 56;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, S, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, S, 32); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, S, 48); gl.bindVertexArray(null); }
  // Partikelsalve (Welt-Koordinaten); soft = Staub/Rauch (alpha), sonst additive Funken
  let burstDirty = false;
  function burst(x, y, z, n, col, speed, size, life, soft) {
    if (!burstBuf) return; const R = Math.random; n = M.min(n, 64);
    for (let i = 0; i < n; i++) { const o = (burstHead++ % BURST_N) * 14, a = R() * PI * 2, sp = speed * (.3 + R() * .9), up = R() * speed * .9;
      burstBuf[o] = x; burstBuf[o + 1] = y; burstBuf[o + 2] = z; burstBuf[o + 3] = M.cos(a) * sp; burstBuf[o + 4] = up * (soft ? .5 : 1); burstBuf[o + 5] = M.sin(a) * sp; burstBuf[o + 6] = life * (.7 + R() * .6); burstBuf[o + 7] = ST.t;
      burstBuf[o + 8] = col[0]; burstBuf[o + 9] = col[1]; burstBuf[o + 10] = col[2]; burstBuf[o + 11] = soft ? -.8 : .9; burstBuf[o + 12] = size * (.6 + R() * .8); burstBuf[o + 13] = 7; }
    burstDirty = true;
  }


  /* --- Lane (ein Battlefield-Diorama) */
  function Lane(id) { this.id = id; this.defId = null; this.theme = 'rift'; this.mesh = null; this.el = null; this.pos = [0, 0, 0]; this.scl = [1, 1, 1]; this.owner = null; this.tint = [.55, .58, .68]; this.tintAmt = 0; this.raise = .25; this.raiseT = .25; this.ring = 0; this.ringAmt = 0; this.pulse = 0; this.pulseT = 0; this.glow = 0; this.contested = false; this.ready = false; this.wr = null; this.seed = 1; this.lightsOn = 1; }
  const AREF = 2.0; // Diorama-Halbbreite im lokalen Raum
  W.themeOf = function (def) { return RB.World3D._themeOf ? RB.World3D._themeOf(def) : 'rift'; };
  function laneBuild(L, def, force) {
    const th = force || W.themeOf(def); L.theme = th; L.seed = hstr(String(def.id || def.name || th)); if (L.mesh) { L.mesh.dispose(); L.mesh = null; }
    const f = W._themes[th] || W._themes.rift; const b = new Builder(L.seed); b.themeKey = th; b.def = def;
    try { f(b, { A: AREF, r: b.r, def: def, seed: L.seed, low: ST.qn === 'low' }); } catch (e) { if (root.console) console.warn('[World3D] theme ' + th, e); }
    L.mesh = new Mesh(b); L.meta = W._meta && W._meta[th] || null;
  }

  /* --- Tisch (Rahmen, Flaeche, Fackeln) wird aus dem Layout gebaut */
  function tableBuild() {
    if (TABLE) { TABLE.dispose(); TABLE = null; } const Ly = LAYOUT; if (!Ly || !W._buildTable) return;
    const b = new Builder(77); try { W._buildTable(b, Ly, ST.qn === 'low'); } catch (e) { if (root.console) console.warn('[World3D] table', e); } TABLE = new Mesh(b);
    Ly.torches = b.lights; if (W._ambient && !W._birdActs) { try { W._ambient(Ly); } catch (e) { if (root.console) console.warn('[World3D] ambient', e); } }
  }

  /* --- Layout aus dem DOM (jeden Bruchteil einer Sekunde oder bei Aenderungen) */
  const TILT_MIN = 18;
  function parseTilt(el) { const t = getComputedStyle(el).transform; if (!t || t === 'none') return 0; const m = /matrix3d\(([^)]+)\)/.exec(t); if (m) { const a = m[1].split(',').map(parseFloat); return M.atan2(a[6], a[5]) * 180 / PI; } const m2 = /matrix\(([^)]+)\)/.exec(t); return 0; }
  function offs(el, tb) { let x = 0, y = 0, e = el; while (e && e !== tb) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return e === tb ? [x, y, el.offsetWidth, el.offsetHeight] : null; }
  const _c4 = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  // Bildschirmrechteck (l,t,r,b) -> Weltrechteck {x,z,w,d} auf der Tischebene (nur flacher Fall / Fremdelemente)
  function worldRectFromScreen(l, t, r, b, out) {
    W.pickGround(l, t, _c4[0]); W.pickGround(r, t, _c4[1]); W.pickGround(l, b, _c4[2]); W.pickGround(r, b, _c4[3]);
    out.x = (_c4[0].x + _c4[1].x + _c4[2].x + _c4[3].x) / 4; out.z = (_c4[0].z + _c4[1].z + _c4[2].z + _c4[3].z) / 4;
    out.w = (M.abs(_c4[1].x - _c4[0].x) + M.abs(_c4[3].x - _c4[2].x)) / 2; out.d = (M.abs(_c4[2].z - _c4[0].z) + M.abs(_c4[3].z - _c4[1].z)) / 2; return out;
  }
  // liest die berechnete transform-Matrix von .bd3d (inkl. Kamerasteuerung) in F; flach (< 8 deg) => feste Welt-Neigung wie bisher
  function readF(bd, tr) {
    const cs = getComputedStyle(bd), t = cs.transform; let ok = false, tc = 0;
    const m3 = t && /matrix3d\(([^)]+)\)/.exec(t);
    if (m3) { const a = m3[1].split(',').map(parseFloat); tc = M.atan2(a[6], a[5]) * 180 / PI; ok = a.length === 16 && isFinite(a[0]) && tc >= 8;
      if (ok) { const og = (cs.transformOrigin || '').split(' ').map(parseFloat), ox = isFinite(og[0]) ? og[0] : bd.offsetWidth / 2, oy = isFinite(og[1]) ? og[1] : bd.offsetHeight;
        for (let r = 0; r < 3; r++) { const o = r * 4; F[o] = a[r]; F[o + 1] = a[4 + r]; F[o + 2] = a[8 + r]; F[o + 3] = a[12 + r] + (r === 0 ? ox : r === 1 ? oy : 0) - (a[r] * ox + a[4 + r] * oy); } } }
    C.tiltCss = tc; C.flat = !ok; if (!ok) setFTilt(TILT_MIN, bd.offsetHeight);
    C.L0 = tr.left + bd.offsetLeft; C.T0 = tr.top + bd.offsetTop;
  }
  // leichter Kamera-Refresh (Kamerasteuerung, jeden Frame): nur Matrix + Projektion
  W.camRefresh = function () { const table = document.querySelector('.table'), bd = table && table.querySelector('.bd3d'); if (!bd) return false; const tr = table.getBoundingClientRect(); const bw = bd.offsetWidth, bh = bd.offsetHeight; C.bw = bw; C.bh = bh; readF(bd, tr); if (C.flat) return false; C.pxb = C.px - (ST.cox || 0); C.pyb = C.py - (ST.coy || 0); camBuild(); return true; };
  function layoutRefresh() {
    const table = document.querySelector('.table'); if (!table) return false; const tr = table.getBoundingClientRect(); if (tr.width < 40) return false;
    const bd = table.querySelector('.bd3d'), tb = table.querySelector('.tboard'); if (!bd || !tb) return false;
    C.W = root.innerWidth; C.H = root.innerHeight;
    const css = getComputedStyle(table), pp = parseFloat(css.perspective); C.d = pp > 200 ? pp : 1300; C.px = tr.left + tr.width * .5; const po = (css.perspectiveOrigin || '').split(' ').map(parseFloat); C.px = tr.left + (isFinite(po[0]) ? po[0] : tr.width * .5); C.py = tr.top + (isFinite(po[1]) ? po[1] : tr.height * .14);
    C.pxb = C.px - (ST.cox || 0); C.pyb = C.py - (ST.coy || 0);
    const bw = bd.offsetWidth, bh = bd.offsetHeight; C.bw = bw; C.bh = bh; readF(bd, tr); if (C.flat) { C.px = tr.left + tr.width * .5; C.py = tr.top + tr.height * .2; C.pxb = C.px; C.pyb = C.py; }
    camBuild();
    const Ly = { W: bw / K, D: bh / K, bf: [], bases: [], hand: null, flat: C.flat, sx: bw, sy: bh };
    const place = (el, out) => { if (!C.flat) { const o = offs(el, tb); if (o) { out.x = (o[0] + o[2] / 2 - bw / 2) / K; out.z = (o[1] + o[3] / 2 - bh) / K; out.w = o[2] / K; out.d = o[3] / K; return true; } } const r = el.getBoundingClientRect(); worldRectFromScreen(r.left, r.top, r.right, r.bottom, out); return true; };
    LANELIST = [];
    for (const id in LANES) { const L = LANES[id]; L.el = tb.querySelector('.bf[data-bf="' + id + '"]'); if (!L.el) { L.ready = false; continue; } L.wr = L.wr || { x: 0, z: 0, w: 1, d: 1 }; place(L.el, L.wr); L.ready = L.wr.w > .3 && L.wr.d > .3; if (!L.ready) continue;
      const r = L.el.getBoundingClientRect(); const ar = clamp(L.wr.w / L.wr.d / (AREF), .45, 1.6); L.pos[0] = L.wr.x; L.pos[1] = 0; L.pos[2] = L.wr.z; L.scl[0] = L.wr.w / (2 * AREF); L.scl[2] = L.wr.d / 2; L.scl[1] = L.scl[2] * 1.9; void ar;
      Ly.bf.push({ id: id, x: L.wr.x, z: L.wr.z, w: L.wr.w, d: L.wr.d, owner: L.owner, theme: L.theme });
      LANELIST.push({ id: id, kind: 'bf', theme: L.theme, owner: L.owner, x: L.wr.x, z: L.wr.z, w: L.wr.w, d: L.wr.d, screen: { x: r.left, y: r.top, w: r.width, h: r.height } }); }
    tb.querySelectorAll('.brow').forEach((el, i) => { const o = { x: 0, z: 0, w: 1, d: 1 }; place(el, o); const me = el.classList.contains('me'); Ly.bases.push({ x: o.x, z: o.z, w: o.w, d: o.d, me: me }); const r = el.getBoundingClientRect(); LANELIST.push({ id: me ? 'base-me' : 'base-opp', kind: 'base', owner: me ? 0 : 1, x: o.x, z: o.z, w: o.w, d: o.d, screen: { x: r.left, y: r.top, w: r.width, h: r.height } }); });
    const hm = document.querySelector('.hand-me'); if (hm) { const r = hm.getBoundingClientRect(), o = { x: 0, z: 0, w: 1, d: 1 }; worldRectFromScreen(r.left, r.top, r.right, r.bottom, o); Ly.hand = o; LANELIST.push({ id: 'hand', kind: 'hand', owner: 0, x: o.x, z: o.z, w: o.w, d: o.d, screen: { x: r.left, y: r.top, w: r.width, h: r.height } }); }
    const key = [bw, bh, Ly.bf.map(b => b.id + ':' + b.x.toFixed(2) + ':' + b.z.toFixed(2) + ':' + b.w.toFixed(2) + ':' + b.d.toFixed(2)).join(), Ly.bases.map(b => b.x.toFixed(2) + b.z.toFixed(2) + b.w.toFixed(2)).join(), C.flat ? 'f' : 't'].join('|');
    const changed = !LAYOUT || LAYOUT.key !== key; Ly.key = key; LAYOUT = Ly; if (changed) tableBuild(); else Ly.torches = TABLEL.torches; TABLEL.torches = Ly.torches; return true;
  }
  const TABLEL = { torches: [] };
  W._layout = () => LAYOUT;

  /* ================================================================ Aufbau / Abbau */
  function resize() {
    const vw = root.innerWidth, vh = root.innerHeight; ST.mobile = document.documentElement.classList.contains('is-mobile') || (root.matchMedia && root.matchMedia('(pointer: coarse)').matches && vw < 1100);
    const q = ST.q, dpr = M.min(root.devicePixelRatio || 1, ST.mobile || ST.stable ? q.dprM : q.dprD) * ST.scale * (ST.lite ? .5 : 1); ST.dpr = dpr; ST.w = M.max(2, M.floor(vw * dpr)); ST.h = M.max(2, M.floor(vh * dpr));
    if (oc && (oc.width !== ST.w || oc.height !== ST.h)) { oc.width = ST.w; oc.height = ST.h; } if (cv.width !== ST.w || cv.height !== ST.h) { cv.width = ST.w; cv.height = ST.h; } if (fgCv && (fgCv.width !== ST.w || fgCv.height !== ST.h)) { fgCv.width = ST.w; fgCv.height = ST.h; }
    C.W = vw; C.H = vh; ST.dirty = true; ST.layT = 0;
  }
  function stableMode() { try { const ua = String(navigator.userAgent || ''), h = String(location.hash); if (/w3d=nostable/.test(h)) return false; return /\bwv\b/.test(ua) || /w3d=stable/.test(h) || root.localStorage.getItem('rb.w3dstable') === '1'; } catch (e) { return false; } }
  function initGL() {
    if (gl) return true; if (!GLok) return false;
    cv = document.createElement('canvas'); cv.className = 'w3d-canvas'; cv.setAttribute('aria-hidden', 'true'); cv.tabIndex = -1;
    const aa = !/w3d=noaa/.test(String(location.hash)) && !(typeof navigator !== 'undefined' && navigator.webdriver && !/w3d=aa/.test(String(location.hash)));   // layered path + MSAA drew a pink X/ellipse artifact in headless SwiftShader: no MSAA under automation (or #w3d=noaa)
    // v22: EIN GL-Kontext auf einem losgeloesten Canvas (oc); nach jedem Durchgang kopiert drawImage das Bild SYNCHRON in die 2D-Canvases von Hintergrund (cv) und Vordergrund (fgCv)
    // => beide Schichten entstehen im selben rAF-Frame und koennen nicht auseinanderlaufen (kein transferToImageBitmap, keine zwei Kontexte).
    // "Stabiles Rendern" (Android-WebView "wv", #w3d=stable, localStorage rb.w3dstable=1): GL direkt auf cv, keine Vordergrundebene, kein Fade, kein Schuetteln/Parallax, DPR 1.
    ST.stable = stableMode();
    if (!ST.stable && !/w3d=single/.test(String(location.hash))) { try { oc = document.createElement('canvas'); oc.width = oc.height = 2; gl = oc.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: aa, powerPreference: 'high-performance' }); bgR = gl && cv.getContext('2d', { alpha: false }); if (!gl || !bgR) { gl = null; bgR = null; } } catch (e) { gl = null; bgR = null; } if (!gl) { oc = null; cv = document.createElement('canvas'); cv.className = 'w3d-canvas'; cv.setAttribute('aria-hidden', 'true'); cv.tabIndex = -1; } }
    if (!gl) { try { gl = cv.getContext('webgl2', { alpha: false, antialias: aa, powerPreference: 'high-performance', preserveDrawingBuffer: !!(root.__W3D_KEEP), desynchronized: false }); } catch (e) { gl = null; } }
    if (!gl) { GLok = false; cv = null; oc = null; return false; }
    ST.layers = !!oc; ST.bgFrames = 0; ST.fgFrames = 0;
    try { P.main = compile(VS, FS, 'main'); P.sky = compile(SKVS, SKFS, 'sky'); P.part = compile(PVS, PFS, 'part'); } catch (e) { if (root.console) console.warn('[World3D] ' + e.message); GLok = false; gl = null; cv = null; oc = null; return false; }
    const ev = oc || cv;
    ev.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; stop(); }, false);
    ev.addEventListener('webglcontextrestored', () => { lost = false; try { P.main = compile(VS, FS, 'main'); P.sky = compile(SKVS, SKFS, 'sky'); P.part = compile(PVS, PFS, 'part'); } catch (e) { GLok = false; return; } MESHES.forEach(m => m.up()); MODELS.forEach(m => { m.gpu = null; }); modelGL(); burstInit(); try { const T3 = W._t3; if (T3 && T3.reset) T3.reset(); } catch (e) { /* ignore */ } if (ST.on) start(); }, false);
    modelGL(); burstInit(); document.body.insertBefore(cv, document.body.firstChild); resize();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 1);
    return true;
  }
  function setOn(on) { if (ST.on === on) return; ST.on = on; document.documentElement.classList.toggle('w3d', on); if (cv) cv.style.display = on ? 'block' : 'none'; if (!on) { stop(); if (fgCv) { fgCv.style.display = 'none'; ST.fgOn = false; } } }
  function start() { if (ST.raf || !ST.on || lost || document.hidden) return; ST.last = performance.now(); ST.raf = requestAnimationFrame(frame); }
  function stop() { if (ST.raf) { cancelAnimationFrame(ST.raf); ST.raf = 0; } }
  if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); }); root.addEventListener('resize', () => { if (cv) resize(); }); }

  /* ================================================================ Frame */
  const _ro = [0, 0, 0]; const PL = new Float32Array(32), PLC = new Float32Array(24); let NL = 0;
  function addLight(x, y, z, r, g, b, inten, rad, fl, t, ph) { if (NL >= ST.q.lights) return; const f = fl ? 1 - fl * .3 * (.5 + .5 * (.6 * M.sin(t * 1.9 + ph) + .4 * M.sin(t * 3.1 + ph * 2.1))) : 1;   // Licht atmet sanft (niederfrequent, kleine Amplitude)
    const o = NL * 4; PL[o] = x; PL[o + 1] = y; PL[o + 2] = z; PL[o + 3] = rad; PLC[NL * 3] = r * inten * f; PLC[NL * 3 + 1] = g * inten * f; PLC[NL * 3 + 2] = b * inten * f; NL++; }
  function U(p) { return p.u; }
  function setCommon(p, t) { const u = p.u; gl.uniformMatrix4fv(u.u_vp, false, C.vp); gl.uniform1f(u.u_time, t); }

  /* ================================================================ Skinned glTF-Modelle (RB.Models): GPU-Skinning im Haupt-Shader (u_skin), Farbe = Atlas-Palette (Vertex-Textur, NEAREST) */
  const MODELS = new Set(), ATL = { tex: null, ready: false, img: null };
  function modelGL() {
    if (!gl) return; ACTORS.forEach(a => { a.fgpu = null; }); ATL.ready = false; gl.activeTexture(gl.TEXTURE1); const t = ATL.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 200, 200, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    const D = RB.ModelData; if (!D || !D.atlas || typeof Image === 'undefined') return;
    const im = ATL.img || (ATL.img = new Image()), up = () => { if (!gl || !ATL.tex || !im.naturalWidth) return; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ATL.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); let src = im; try { const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const g2 = cv.getContext('2d'); g2.drawImage(im, 0, 0); const P0 = RB.Models && RB.Models.PAL, k = cv.width / 1024; if (P0) { P0.forEach((p, i) => { g2.fillStyle = 'rgb(' + p[1] + ',' + p[2] + ',' + p[3] + ')'; g2.fillRect((1016 + (i & 7)) * k, (1016 + (i >> 3)) * k, k, k); }); src = cv; } } catch (e) { src = im; } gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.activeTexture(gl.TEXTURE0); ATL.ready = true; };
    if (im.complete && im.naturalWidth) up(); else { im.onload = up; if (!im.src) im.src = D.atlas; }
  }
  function modelUp(m) {
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.vtx, gl.STATIC_DRAW); const S = 64;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, S, 32); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, S, 48);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
    m.gpu = { vao: vao, n: m.idx.length, type: m.idx instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT }; MODELS.add(m);
  }
  function drawModel(a) {
    if (!ATL.ready || !gl) return; const m = a.model; if (!m.gpu) modelUp(m); const u = P.main.u, g = m.gpu;
    gl.uniform1f(u.u_skin, 1); gl.uniform1f(u.u_emis, a.emis || 0); gl.uniformMatrix4fv(u.u_jm, false, a.pose.mats); gl.uniform3f(u.u_pos, a.pos[0], a.pos[1], a.pos[2]); gl.uniform3f(u.u_scl, a.scl[0], a.scl[1], a.scl[2]); gl.uniform1f(u.u_yaw, a.yaw || 0);
    gl.uniform1f(u.u_wind, 0); gl.uniform1f(u.u_tintAmt, 0); gl.uniform1f(u.u_ringAmt, 0); gl.uniform1f(u.u_pulse, 0); gl.uniform1f(u.u_glow, 0); gl.uniform1f(u.u_raise, 1); gl.uniform1f(u.u_lean, 0);
    gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, g.type, 0); ST.draws++; ST.tris += g.n / 3;
    const fc = a.face; if (fc && fc.ni > 0 && !a.noFace) { // dynamische Augen (Face): eigener Vertexpuffer pro Actor, bei Aenderung neu hochgeladen
      let fg = a.fgpu; if (!fg || fg.ctx !== gl) { const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, fc.vtx.byteLength, gl.DYNAMIC_DRAW); const S = 64;
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, S, 24); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, S, 32); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, S, 48);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fc.idx.byteLength, gl.DYNAMIC_DRAW); fg = a.fgpu = { vao, vb, ib, ver: -1, ctx: gl }; }
      gl.bindVertexArray(fg.vao); if (fg.ver !== fc.ver) { gl.bindBuffer(gl.ARRAY_BUFFER, fg.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fc.vtx, 0, fc.nv * 16); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fg.ib); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, fc.idx, 0, fc.ni); fg.ver = fc.ver; }
      gl.drawElements(gl.TRIANGLES, fc.ni, gl.UNSIGNED_SHORT, 0); ST.draws++; ST.tris += fc.ni / 3; }
    gl.uniform1f(u.u_skin, 0);
  }
  function poseTick(a, dt) {
    if (!a.visible) { a._acc = 0; return; } a._acc = (a._acc || 0) + dt; const st = (ST.lite || ST.stable || ST.mobile) ? 1 / 30 : 0; if (a._acc < st) return; const d = M.min(a._acc, .1) * (a.speed == null ? 1 : a.speed); a._acc = 0; a.pose.update(d);
  }
  W.addModelActor = function (o) {
    const Mo = RB.Models, m = Mo && Mo.get(o.model); if (!m) return null; const a = { model: m, mname: o.model, pose: Mo.pose(m), pos: o.pos || [0, 0, 0], scl: o.scl == null ? [1, 1, 1] : o.scl, yaw: o.yaw || 0, visible: o.visible !== false, layer: o.layer === 'fg' ? 'fg' : 'bg', radius: o.radius || M.max(m.h, m.w) * .5, speed: 1, emis: o.emis || 0 };
    if (typeof a.scl === 'number') a.scl = [a.scl, a.scl, a.scl]; a.pick = o.pick || (() => true); a.fade = !!o.fade; if (o.light) a.light = o.light; if (o.update) a.update = o.update;
    a.face = Mo.face ? Mo.face(m).build({}) : null; a.play = (c, op) => a.pose.play(c, op); a.remove = () => { const i = ACTORS.indexOf(a); if (i >= 0) ACTORS.splice(i, 1); }; a.pose.play(o.clip || 'Idle', { blend: 0 }); a.pose.update(0); ACTORS.push(a); return a;
  };
  W.hasModel = n => !!(root.RB && RB.Models && RB.Models.has(n)) && !!gl;
  function drawMeshSolid(m, pos, scl, yaw, L, t, fgp) {
    const u = P.main.u; gl.uniform3f(u.u_pos, pos[0], pos[1], pos[2]); gl.uniform3f(u.u_scl, scl[0], scl[1], scl[2]); gl.uniform1f(u.u_yaw, yaw || 0);
    if (L) { gl.uniform1f(u.u_wind, ST.wind * (1 + (L.wob || 0) * 2.6)); gl.uniform3f(u.u_tint, L.tint[0], L.tint[1], L.tint[2]); gl.uniform1f(u.u_tintAmt, L.tintAmt); gl.uniform1f(u.u_ring, L.ring); gl.uniform1f(u.u_ringAmt, L.ringAmt); gl.uniform1f(u.u_pulse, L.pulse); gl.uniform1f(u.u_glow, L.glow); gl.uniform1f(u.u_raise, L.raise); }
    else { gl.uniform1f(u.u_wind, ST.wind); gl.uniform1f(u.u_tintAmt, 0); gl.uniform1f(u.u_ringAmt, 0); gl.uniform1f(u.u_pulse, 0); gl.uniform1f(u.u_glow, 0); gl.uniform1f(u.u_raise, 1); }
    gl.uniform1f(u.u_lean, fgp ? ST.lean : 0);
    const bb = fgp ? m.f : m.s, nn = fgp ? m.fn : m.sn; if (bb) { gl.bindVertexArray(bb.vao); gl.drawArrays(gl.TRIANGLES, 0, nn); ST.draws++; ST.tris += nn / 3; }
  }
  function drawTransFg(m, pos, scl, yaw, L) { if (!m.ft) return; const uu = P.main.u; gl.uniform3f(uu.u_pos, pos[0], pos[1], pos[2]); gl.uniform3f(uu.u_scl, scl[0], scl[1], scl[2]); gl.uniform1f(uu.u_yaw, yaw || 0); gl.uniform1f(uu.u_lean, ST.lean); gl.uniform1f(uu.u_tintAmt, 0); gl.uniform1f(uu.u_ringAmt, 0); gl.uniform1f(uu.u_pulse, 0); gl.uniform1f(uu.u_glow, 0); gl.bindVertexArray(m.ft.vao); gl.drawArrays(gl.TRIANGLES, 0, m.ftn); ST.draws++; ST.tris += m.ftn / 3; }
  function drawTrans(m, pos, scl, yaw, L) { if (!m.t) return; const uu = P.main.u; gl.uniform1f(uu.u_lean, 0); gl.uniform3f(uu.u_pos, pos[0], pos[1], pos[2]); gl.uniform3f(uu.u_scl, scl[0], scl[1], scl[2]); gl.uniform1f(uu.u_yaw, yaw || 0); if (L) gl.uniform3f(uu.u_tint, L.tint[0], L.tint[1], L.tint[2]); gl.bindVertexArray(m.t.vao); gl.drawArrays(gl.TRIANGLES, 0, m.tn); ST.draws++; ST.tris += m.tn / 3; }
  function drawPts(m, pos, scl) { if (!m.p) return; const pu = P.part.u; gl.uniform3f(pu.u_pos, pos[0], pos[1], pos[2]); gl.uniform3f(pu.u_scl, scl[0], scl[1], scl[2]); gl.bindVertexArray(m.p.vao); const n = M.max(1, (m.pn * ST.q.part) | 0); gl.drawArrays(gl.POINTS, 0, n); ST.draws++; ST.pts += n; }
  /* --- Vordergrund-Schicht: Karten-Rechtecke (Ausblenden der Strukturen ueber Karten, weich ein-/ausgeblendet) */
  const CRS = new Map(), CR = new Float32Array(160), CW = new Float32Array(40), CZ = new Float32Array(40); let NCR = 0, crT = 0;
  /* Kreaturen / Spielzeug / Effekte der Vordergrund-Ebene liegen optisch HINTER allem Spielrelevanten: die Rechtecke werden aus dem fertigen
     Vordergrund-Bild ausgeschnitten (gilt fuer jede Groesse und jeden Pfad, ohne 40er-Grenze des Shaders). */
  const PUNCH_SEL = '.cw, .card, .pile, .rl-info, .pool, .bs, .bf-name, .flag, .bf-mid > *, .bf-tags > *, .bf-hid, .bf-gear, .bf-repl, .sd-banner, .ntag, .zlabel, .pile-n, .bf .bfwrap, .hero-cap, .btn, button:not(.rb-tr-toggle), .pill, .decide, .chainbox, .hand-me, .ohand, .hint-txt';
  const PUNCH = [];
  let punchAt = 0;
  function punchRefresh(tb) { const now = performance.now(); if (now - punchAt < 250 && PUNCH.length) return; punchAt = now; PUNCH.length = 0; const els = tb.querySelectorAll(PUNCH_SEL); for (let i = 0; i < els.length; i++) { const r = els[i].getBoundingClientRect(); if (r.width > 4 && r.height > 4) PUNCH.push([r.left - 2, r.top - 2, r.width + 4, r.height + 4]); } }
  function punchOut() { const sx = fgCv.width / M.max(1, C.W), sy = fgCv.height / M.max(1, C.H); for (let i = 0; i < PUNCH.length; i++) { const r = PUNCH[i]; fgR.clearRect(r[0] * sx, r[1] * sy, r[2] * sx, r[3] * sy); } }
  W.punch = () => PUNCH.map(r => r.slice());
  function cardsRefresh() {
    const tb = document.querySelector('.table'); if (!tb) return; punchRefresh(tb); CRS.forEach(e => { e.seen = false; });
    const els = tb.querySelectorAll('.bf .cw, .brow .cw, .bf .bfwrap, .bf-name, .bf .bs, .bf-mid > *, .bf-sum, .brow .pile, .brow .rl-info, .brow .runes, .brow .hero-cap');
    const stand = false, tbd = tb.querySelector('.tboard');
    for (let i = 0; i < els.length; i++) { const el = els[i]; let r, cz = -99;
      if (stand && el.classList.contains('cw') && !el.classList.contains('bfc') && !el.classList.contains('rune') && !el.classList.contains('back') && el.firstElementChild && tbd) { r = el.firstElementChild.getBoundingClientRect(); const o = offs(el, tbd); if (o) cz = (o[1] + o[3] - C.bh) / K; } else r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue; let e = CRS.get(el); if (!e) { e = { x0: 0, y0: 0, x1: 0, y1: 0, tx0: 0, ty0: 0, tx1: 0, ty1: 0, w: 0, seen: true, cz: -99, fresh: true }; CRS.set(el, e); }
      const m = cz > -50 ? 1 : 8; e.seen = true; e.cz = cz; e.tx0 = r.left - m; e.ty0 = r.top - m; e.tx1 = r.right + m; e.ty1 = r.bottom + m; if (e.fresh) { if (ST.playT && ST.t - ST.playT < 1.6 && el.classList.contains('cw')) propsKick((r.left + r.right) / 2, (r.top + r.bottom) / 2); e.fresh = false; e.x0 = e.tx0; e.y0 = e.ty0; e.x1 = e.tx1; e.y1 = e.ty1; } }    keepoutRefresh(els);
  }
  function cardsStep(dt) {
    const k = clamp(dt * (ST.rm ? 40 : 9), 0, 1), kp = clamp(dt * 14, 0, 1); let n = 0;
    CRS.forEach((e, el) => { e.w += ((e.seen ? 1 : 0) - e.w) * k; e.x0 += (e.tx0 - e.x0) * kp; e.y0 += (e.ty0 - e.y0) * kp; e.x1 += (e.tx1 - e.x1) * kp; e.y1 += (e.ty1 - e.y1) * kp; if (!e.seen && e.w < .02) { CRS.delete(el); return; } if (n < 40) { CR[n * 4] = e.x0; CR[n * 4 + 1] = e.y0; CR[n * 4 + 2] = e.x1; CR[n * 4 + 3] = e.y1; CW[n] = e.w; CZ[n] = e.cz; n++; } });
    NCR = n;
  }

  /* --- Keep-out fuer hohe Props (FG): Karten, Labels, Basen und die Einheiten-Zonen (auch leer, damit nichts "aufpoppt") als Bildschirmrechtecke.
     Jede Prop-Gruppe (Baum, Saeule, Kristall, Turm ...) wird je Layout auf das groesste Mass skaliert / seitlich verschoben, bei dem ihre projizierte Bounding-Box kein Rechteck beruehrt; sonst schrumpft sie weich auf 0. */
  const KO = []; let koSig = '', koDirty = true, koKick = null, koInit = 0;
  const KO_M = 6;   // Rand um Karten (px)
  function keepoutRefresh(els) {
    KO.length = 0; const tb = document.querySelector('.table'); if (!tb) return; const push = (l, t, r, b, m) => { m = m == null ? KO_M : m; if (r - l > 2 && b - t > 2) KO.push([l - m, t - m, r + m, b + m]); };
    for (let i = 0; i < els.length; i++) { const r = els[i].getBoundingClientRect(); if (r.width >= 8 && r.height >= 8) push(r.left, r.top, r.right, r.bottom); }
    tb.querySelectorAll('.bf-tags > *, .bf-hid, .bf-gear, .bf-repl, .sd-banner, .ntag').forEach(el => { const r = el.getBoundingClientRect(); if (r.width >= 8 && r.height >= 8) push(r.left, r.top, r.right, r.bottom); });   // Schilder/Chips: nie verdecken
    tb.querySelectorAll('.brow, .rrow').forEach(el => { const r = el.getBoundingClientRect(); push(r.left, r.top, r.right, r.bottom, 2); });   // Spielerleisten sind HUD: keine hohen Props darueber
    tb.querySelectorAll('.bf').forEach(bf => { const R = bf.getBoundingClientRect(); if (R.width < 20) return; const mid = bf.querySelector('.bf-mid'), mr = mid && mid.getBoundingClientRect(); if (mr && mr.height > 2) push(mr.left, mr.top, mr.right, mr.bottom);
      const nomH = R.height * .43, cwN = nomH * .74;
      ['opp', 'me'].forEach(sd => { const se = bf.querySelector('.bf-side.' + sd); if (!se) return; const sr = se.getBoundingClientRect(), cs = getComputedStyle(se), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
        const un = se.querySelector('.units'), ur = un && un.getBoundingClientRect(), c0 = sr.left + pl, c1 = sr.right - pr, cx = (c0 + c1) / 2, hw = M.max(ur ? ur.width / 2 : 0, M.min((c1 - c0) / 2, 1.6 * cwN)), zh = M.max(sr.height, nomH);
        if (sd === 'opp') push(cx - hw, R.top, cx + hw, M.min(R.top + zh, mr ? mr.top : R.top + zh), 10); else push(cx - hw, M.max(R.bottom - zh, mr ? mr.bottom : R.bottom - zh), cx + hw, R.bottom, 10); }); });
    tb.querySelectorAll('.brow').forEach(el => { const cws = el.querySelectorAll('.units .cw, .cw.board'); if (!cws.length) return; let l = 1e9, r = -1e9, t = 1e9, b = -1e9, cwid = 0; cws.forEach(c => { const q = c.getBoundingClientRect(); if (q.width < 8) return; l = M.min(l, q.left); r = M.max(r, q.right); t = M.min(t, q.top); b = M.max(b, q.bottom); cwid = M.max(cwid, q.width); });
      if (r > l) push(l, t, r + cwid * 1.1, b, 4); });   // belegter Basis-Bereich + Platz fuer die naechste Karte
    const sg = KO.map(r => (r[0] | 0) + ',' + (r[1] | 0) + ',' + (r[2] | 0) + ',' + (r[3] | 0)).join(';'); if (sg !== koSig) { koSig = sg; koDirty = true; }
    if (ST.camMoving) koDirty = true;
  }
  const _pp = { x: 0, y: 0 }, _bb = [0, 0, 0, 0];
  // projizierte Bildschirm-Box einer Gruppe (Skalierung s um den Fusspunkt, Versatz dx/dz) in _bb
  function groupBox(g, pos, scl, s, dx, dz, ang) {
    const b = g.bb, bx = g.bx, bz = g.bz, by = g.by; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 8; i++) { const lx = bx + s * ((i & 1 ? b[3] : b[0]) - bx) + dx + (i & 4 ? ang * s * (b[4] - by) : 0), ly = by + s * ((i & 4 ? b[4] : b[1]) - by), lz = bz + s * ((i & 2 ? b[5] : b[2]) - bz) + dz;
      const wy = ly * scl[1], wx = pos[0] + lx * scl[0], wz = pos[2] + lz * scl[2] - wy * ST.lean; W.project(wx, wy, wz, _pp); if (_pp.x < x0) x0 = _pp.x; if (_pp.x > x1) x1 = _pp.x; if (_pp.y < y0) y0 = _pp.y; if (_pp.y > y1) y1 = _pp.y; }
    _bb[0] = x0; _bb[1] = y0; _bb[2] = x1; _bb[3] = y1; return _bb;
  }
  function hitsKO(b, pad) { for (let i = 0; i < KO.length; i++) { const r = KO[i]; if (b[0] < r[2] + pad && b[2] > r[0] - pad && b[1] < r[3] + pad && b[3] > r[1] - pad) return true; } return false; }
  const FITC = (() => { const a = [], S = [1, .86, .72, .58, .44, .32], X = [0, .3, -.3, .6, -.6, .9, -.9, 1.25, -1.25, 1.7, -1.7], Z = [0, -.3, .3]; S.forEach(s => X.forEach(x => Z.forEach(z => a.push({ s: s, dx: x, dz: z, c: (1 - s) * 3 + M.abs(x) * .9 + M.abs(z) * 1.2 })))); return a.sort((p, q) => p.c - q.c); })();
  function fitGroup(g, pos, scl, lane) {
    const pad = 3, hold = g.cs; let best = null;
    for (let i = 0; i < FITC.length; i++) { const c = FITC[i]; if (best && c.c > best.c) break; if (lane && (M.abs(g.bx + c.dx) > 2.05 || M.abs(g.bz + c.dz) > 1.02)) continue; if (!hitsKO(groupBox(g, pos, scl, c.s, c.dx, c.dz, .12), pad)) { best = c; break; } }
    if (hold && best && hold.c > best.c - .35 && !hitsKO(groupBox(g, pos, scl, hold.s, hold.dx, hold.dz, .12), pad)) best = hold;   // Hysterese: gueltige Wahl behalten
    g.cs = best; if (best) { g.tg = best.s; g.tdx = best.dx; g.tdz = best.dz; } else { g.tg = 0; g.tdx = g.tdx; g.tdz = g.tdz; }
  }
  function groupApply(m, g) {
    const s = M.max(g.s, .0005), o = m.fd0, a = m.fd, ot = m.ftd0, at = m.ftd, bx = g.bx, bz = g.bz, by = g.by, dx = g.dx, dz = g.dz, an = g.ang;
    for (let i = g.s0; i < g.s1; i += 13) { const ry = o[i + 1] - by; a[i] = bx + s * (o[i] - bx) + dx + an * s * ry; a[i + 1] = by + s * ry; a[i + 2] = bz + s * (o[i + 2] - bz) + dz; a[i + 10] = o[i + 10] * s; }
    for (let i = g.t0; i < g.t1; i += 13) { const ry = ot[i + 1] - by; at[i] = bx + s * (ot[i] - bx) + dx + an * s * ry; at[i + 1] = by + s * ry; at[i + 2] = bz + s * (ot[i + 2] - bz) + dz; at[i + 10] = ot[i + 10] * s; }
    const hs = clamp((g.s - .1) / .4, 0, 1), pd = m.pd, p0 = m.pd0;   // Partikel/Glows/Lichter der Gruppe folgen Skalierung + Versatz und verschwinden mit ihr
    for (let i = g.p0; i < g.p1; i += 14) { const ry = p0[i + 1] - by; pd[i] = bx + s * (p0[i] - bx) + dx + an * s * ry; pd[i + 1] = by + s * ry; pd[i + 2] = bz + s * (p0[i + 2] - bz) + dz; pd[i + 3] = p0[i + 3] * s; pd[i + 4] = p0[i + 4] * s; pd[i + 5] = p0[i + 5] * s; pd[i + 11] = p0[i + 11] * hs; pd[i + 12] = p0[i + 12] * s; }
    for (let i = g.l0; i < g.l1; i++) { const a = m.lights[i], o = m.lights0[i], ry = o[1] - by; a[0] = bx + s * (o[0] - bx) + dx + an * s * ry; a[1] = by + s * ry; a[2] = bz + s * (o[2] - bz) + dz; a[6] = o[6] * hs; a[7] = o[7] * (.4 + .6 * s); }
    if (g.p1 > g.p0) m.pUp = true; m.gUp = true;
  }
  function propsStep(dt, force) {
    const mm = [], pp = []; if (TABLE && TABLE.groups.length) { mm.push(TABLE); pp.push([_zero, _one]); } for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh && L.mesh.groups.length) { mm.push(L.mesh); pp.push([L.pos, L.scl]); } }
    const k = ST.rm ? 1 : clamp(dt * 6, 0, 1), now = ST.t;
    for (let q = 0; q < mm.length; q++) { const m = mm[q], pos = pp[q][0], scl = pp[q][1]; m.gUp = false;
      for (let i = 0; i < m.groups.length; i++) { const g = m.groups[i];
        if ((koDirty || !g.ok) && KO.length) { const first = !g.ok; fitGroup(g, pos, scl, m !== TABLE); if (first) { g.s = g.tg; g.dx = g.tdx; g.dz = g.tdz; g.ok = true; g.dirty = true; } }
        const ds = g.tg - g.s, ddx = g.tdx - g.dx, ddz = g.tdz - g.dz;
        if (M.abs(ds) > .002 || M.abs(ddx) > .002 || M.abs(ddz) > .002) { g.s += ds * k; g.dx += ddx * k; g.dz += ddz * k; g.dirty = true; } else if (ds || ddx || ddz) { g.s = g.tg; g.dx = g.tdx; g.dz = g.tdz; g.dirty = true; }
        if (g.vel || g.ang) { for (let n = M.ceil(dt / .02), h = dt / n; n > 0; n--) { g.vel += (-70 * g.ang - 5.5 * g.vel) * h; g.ang += g.vel * h; } g.ang = clamp(g.ang, -.35, .35); if (M.abs(g.ang) < .0008 && M.abs(g.vel) < .004) g.ang = g.vel = 0; g.dirty = true; }
        if (g.dirty) { groupApply(m, g); g.dirty = false; } }
      if (m.gUp && gl) { if (m.f) { gl.bindBuffer(gl.ARRAY_BUFFER, m.f.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.fd); } if (m.ft) { gl.bindBuffer(gl.ARRAY_BUFFER, m.ft.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.ftd); } if (m.pUp && m.p) { gl.bindBuffer(gl.ARRAY_BUFFER, m.p.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pd); m.pUp = false; } gl.bindBuffer(gl.ARRAY_BUFFER, null); } }
    koDirty = false; void now;
  }
  // Prop wippt leicht von einer frisch gespielten Karte weg (sx/sy = Bildschirmmitte der Karte)
  function propsKick(sx, sy) {
    const lst = []; if (TABLE) lst.push([TABLE, _zero, _one]); for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh) lst.push([L.mesh, L.pos, L.scl]); }
    for (let q = 0; q < lst.length; q++) { const m = lst[q][0], pos = lst[q][1], scl = lst[q][2]; for (let i = 0; i < m.groups.length; i++) { const g = m.groups[i]; if (g.s < .15) continue; W.project(pos[0] + g.bx * scl[0], 0, pos[2] + g.bz * scl[2], _pp); const d = M.hypot(_pp.x - sx, (_pp.y - sy) * 1.4), R = 260; if (d > R) continue; const dir = _pp.x >= sx ? 1 : -1; g.vel += dir * 1.5 * (1 - d / R) * (ST.rm ? 0 : 1); } }
  }
  W.props = function () { const out = []; const add = (m, pos, scl, id) => m.groups.forEach(g => { const b = groupBox(g, pos, scl, M.max(g.s, .0005), g.dx, g.dz, g.ang).slice(); out.push({ lane: id, s: g.s, tg: g.tg, box: b, h: (g.bb[4] - g.by) * scl[1] }); }); if (TABLE) add(TABLE, _zero, _one, 'table'); LL.forEach(L => { if (L.ready && L.mesh) add(L.mesh, L.pos, L.scl, L.id); }); return out; };
  W.keepout = () => KO.map(r => r.slice());
  function fgEnsure() {
    const tb = document.querySelector('.table'); if (!tb || !oc) return false;
    if (!fgCv) { fgCv = document.createElement('canvas'); fgCv.className = 'w3d-fg'; fgCv.setAttribute('aria-hidden', 'true'); fgCv.tabIndex = -1; fgR = fgCv.getContext('2d'); if (!fgR) { fgCv = null; return false; } fgR.globalCompositeOperation = 'copy'; fgCv.width = ST.w; fgCv.height = ST.h; }
    if (fgCv.parentNode !== tb) { const bd = tb.querySelector('.bd3d'); tb.insertBefore(fgCv, bd ? bd.nextSibling : null); }
    const tr = tb.getBoundingClientRect(), st = fgCv.style, l = (-tr.left - tb.clientLeft).toFixed(1) + 'px', t = (-tr.top - tb.clientTop).toFixed(1) + 'px', w = C.W + 'px', h = C.H + 'px';
    if (st.left !== l) st.left = l; if (st.top !== t) st.top = t; if (st.width !== w) st.width = w; if (st.height !== h) st.height = h; return true;
  }
  /* Kamera-Versatz (Maus-Parallax, Schuettler): wirkt auf perspective-origin des DOM-Tischs UND auf die GL-Kamera im selben Frame => nie gegeneinander verschoben. Aus bei Stabil/Reduziert/Lite/Mobil. */
  const PAR = { mx: 0, my: 0, ex: 0, ey: 0, on: false };
  if (typeof document !== 'undefined') document.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; PAR.mx = e.clientX / M.max(1, root.innerWidth) - .5; PAR.my = e.clientY / M.max(1, root.innerHeight) - .5; }, { passive: true });
  function camOffsets(dt, t) {
    const can = !ST.stable && !ST.lite && !ST.rm && !ST.mobile && !C.flat && ST.qn === 'high' && !document.documentElement.classList.contains('view-anim') && !/view-top/.test(document.documentElement.className);
    let tx = 0, ty = 0; if (can) { tx = PAR.mx * 16; ty = PAR.my * 6; }
    PAR.ex += (tx - PAR.ex) * clamp(dt * 3, 0, 1); PAR.ey += (ty - PAR.ey) * clamp(dt * 3, 0, 1);
    let ox = PAR.ex, oy = PAR.ey;
    if (ST.shake > .01 && can) { const k = ST.shake; ox += (M.sin(t * 61) + M.sin(t * 37)) * .5 * k * ST.shakeAmp; oy += (M.cos(t * 53) + M.sin(t * 29)) * .5 * k * ST.shakeAmp; ST.shake *= M.pow(.0008, dt); } else ST.shake = 0;
    ox = M.round(ox * 4) / 4; oy = M.round(oy * 4) / 4;
    if (ox === ST.cox && oy === ST.coy) return; ST.cox = ox; ST.coy = oy;
    const tb = document.querySelector('.table'); if (!tb) return;
    tb.style.perspectiveOrigin = (ox || oy) ? 'calc(50% + ' + ox + 'px) calc(var(--porg, 14%) + ' + oy + 'px)' : '';
    C.px = C.pxb + ox; C.py = C.pyb + oy; camBuild();
  }
  function frame(now) {
    ST.raf = 0; if (!ST.on || lost) return; const q = ST.q;
    let dt = (now - ST.last) / 1000; if (dt > .25) dt = .25; const cap = ST.lite ? 12 : q.fpsCap; if (cap && now - ST.last < 1000 / cap - 4) { ST.raf = requestAnimationFrame(frame); return; } ST.last = now; ST.t += dt; const t = ST.t; ST.frames++;
    const t0 = performance.now();
    // Kamerasteuerung (tiltview): Transform schreiben + Kamera neu lesen, vor dem Layout
    ST.camMoving = false; if (ST.camStep) { try { ST.camStep(dt); } catch (e) { ST.camStep = null; if (root.console) console.warn('[World3D] camStep', e); } }
    // Layout
    ST.layT -= dt; if (ST.dirty || ST.layT <= 0) { if (!layoutRefresh()) { if (++ST.noTable > 4) { setOn(false); return; } } else ST.noTable = 0; ST.dirty = false; ST.layT = .35; }
    if (ST.layers) { crT -= dt; if (crT <= 0 || ST.camMoving) { cardsRefresh(); crT = .1; } cardsStep(dt); propsStep(dt); }
    // Schuettel-Kamera
    camOffsets(dt, t);
    envUpdate(dt);
    const T3 = W._t3; if (T3 && T3.on) { try { T3.update(dt, t); } catch (e) { T3.fail(e); } }   // Table3D: DOM-Karten -> GL-Karten (table3d.js)
    // Lane-Animationen
    let tw = 0; ENV.themeSky[0] = ENV.themeSky[1] = ENV.themeSky[2] = ENV.themeSky2[0] = ENV.themeSky2[1] = ENV.themeSky2[2] = 0; let cl = 0, stz = 0, nb0 = 0, nb1 = 0, nb2 = 0;
    for (let i = 0; i < LL.length; i++) { const L = LL[i];
      const k = clamp(dt * 3, 0, 1); L.tintAmt += ((L.owner == null ? 0 : 1) - L.tintAmt) * k; L.raise += (L.raiseT - L.raise) * clamp(dt * 1.8, 0, 1); L.pulse += (L.pulseT - L.pulse) * clamp(dt * 4, 0, 1);
      if (L.ringAmt > 0) { L.ring += dt * .9; L.ringAmt = M.max(0, L.ringAmt - dt * .55); } if (L.glow > 0) L.glow = M.max(0, L.glow - dt * .45); if (L.wob > 0) L.wob = M.max(0, L.wob - dt * .7);
      const mt = L.meta; if (mt && L.ready) { tw++; ENV.themeSky[0] += mt.sky[0]; ENV.themeSky[1] += mt.sky[1]; ENV.themeSky[2] += mt.sky[2]; ENV.themeSky2[0] += mt.sky2[0]; ENV.themeSky2[1] += mt.sky2[1]; ENV.themeSky2[2] += mt.sky2[2]; cl += mt.clouds; stz += mt.stars; nb0 += mt.neb[0]; nb1 += mt.neb[1]; nb2 += mt.neb[2]; }
    }
    if (tw) { const n = 1 / tw; for (let i = 0; i < 3; i++) { ENV.themeSky[i] *= n; ENV.themeSky2[i] *= n; } ENV.themeW = 1; const sm = clamp(dt * 2, 0, 1); ENV.clouds += (cl * n - ENV.clouds) * sm; ENV.stars += ((stz * n) - ENV.stars) * sm; ENV.nebT[0] = nb0 * n; ENV.nebT[1] = nb1 * n; ENV.nebT[2] = nb2 * n; } else ENV.themeW = 0;
    ease3(ENV.neb, ENV.nebT, clamp(dt * 2, 0, 1));
    for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.pose) poseTick(a, dt); if (a.update) { try { a.update(dt, t); } catch (e) { a.update = null; } } }
    // ---- Zeichnen
    gl.viewport(0, 0, ST.w, ST.h); ST.draws = 0; ST.tris = 0; ST.pts = 0;
    // GL-Zustand pro Frame komplett zuruecksetzen (nichts darf aus dem Vordergrund-/Partikel-Durchgang oder von Actor-Aufbauten in den naechsten Frame lecken)
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.useProgram(null); gl.activeTexture(gl.TEXTURE0); gl.colorMask(true, true, true, true); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS); gl.depthRange(0, 1); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.BLEND); gl.depthMask(true);
    { const tr = (C.flat ? TILT_MIN : C.tiltCss) * PI / 180, sn = M.sin(tr), cs = M.cos(tr); const tg = ST.rm || ST.stable ? 0 : clamp((.55 - sn) / cs, 0, .3); ST.lean += (tg - ST.lean) * clamp(dt * 3, 0, 1); }
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(ENV.c2[0], ENV.c2[1], ENV.c2[2], 1); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    // Lichter einsammeln
    NL = 0;
    for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (!L.ready || !L.mesh) continue; const lg = L.mesh.lights; for (let j = 0; j < lg.length && j < 1 + (ST.qn === 'high' ? 1 : 0); j++) { const a = lg[j]; addLight(a[0] * L.scl[0] + L.pos[0], a[1] * L.scl[1], a[2] * L.scl[2] + L.pos[2], a[3], a[4], a[5], a[6] * (1 + L.glow * .8 + L.pulse * .2), a[7] * L.scl[2], a[8], t, i * 3.1 + j); } }
    for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (!L.ready || !L.mesh || !L.meta) continue; const wm = clamp(.5 + (L.meta.sky[0] - L.meta.sky[2]) * 2.2, 0, 1); L.warm = L.warm == null ? wm : L.warm + (wm - L.warm) * clamp(dt * 2, 0, 1); const w = L.warm; addLight(L.pos[0], 1.5 * L.scl[1], L.pos[2] + .2 * L.scl[2], lerp(.55, 1, w), lerp(.72, .78, w), lerp(1, .5, w), .5, 3.2 * L.scl[2] + 1.2, 0, t, i); }
    if (TABLE && LAYOUT) { const tl = LAYOUT.torches; for (let j = 0; j < tl.length; j++) { const a = tl[j]; addLight(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], t, j * 1.7); } }
    for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.light && a.visible) addLight(a.pos[0] + a.light[0], a.pos[1] + a.light[1], a.pos[2] + a.light[2], a.light[3], a.light[4], a.light[5], a.light[6], a.light[7], a.light[8] || 0, t, i); }
    const mp = P.main; gl.useProgram(mp.p); const u = mp.u; setCommon(mp, t);
    gl.uniform3f(u.u_sunDir, ENV.dirN[0], ENV.dirN[1], ENV.dirN[2]); gl.uniform3f(u.u_sunCol, ENV.sun[0] * .75, ENV.sun[1] * .75, ENV.sun[2] * .75); gl.uniform3f(u.u_skyCol, ENV.sky[0], ENV.sky[1], ENV.sky[2]); gl.uniform3f(u.u_gndCol, ENV.gnd[0], ENV.gnd[1], ENV.gnd[2]);
    gl.uniform3f(u.u_fogCol, ENV.fog[0], ENV.fog[1], ENV.fog[2]); gl.uniform2f(u.u_fog, 13, 34); gl.uniform3f(u.u_eye, C.ex, C.ey, C.ez); gl.uniform1f(u.u_wind, ST.q === Q.low ? .7 : 1); ST.wind = ST.q === Q.low ? .7 : 1; gl.uniform1f(u.u_cloud, ST.rm || ST.stable ? 0 : clamp(ENV.clouds * (1 - ENV.st) * 1.4, 0, 1));
    gl.uniform1i(u.u_nl, NL); gl.uniform4fv(u.u_pl, PL); gl.uniform3fv(u.u_plc, PLC);
    const myTurn = ST.active === ST.me; const tc = myTurn ? OWN[0] : OWN[1]; gl.uniform3f(u.u_turn, tc[0], tc[1], tc[2]); gl.uniform2f(u.u_tb, LAYOUT ? LAYOUT.W / 2 : 7, LAYOUT ? LAYOUT.D : 6);
    gl.uniform1i(u.u_atlas, 1); gl.uniform1f(u.u_skin, 0); gl.uniform3f(u.u_tint, .5, .5, .6); gl.uniform1f(u.u_fg, 0); gl.uniform1f(u.u_fade, 0); gl.uniform1i(u.u_ncr, 0); gl.uniform1f(u.u_lean, 0); gl.uniform3f(u.u_ptr, 0, 0, 0);
    const LY = ST.layers; if (TABLE) { drawMeshSolid(TABLE, _zero, _one, 0, null, t); if (!LY) drawMeshSolid(TABLE, _zero, _one, 0, null, t, true); }
    for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh) { drawMeshSolid(L.mesh, L.pos, L.scl, 0, L, t); if (!LY) drawMeshSolid(L.mesh, L.pos, L.scl, 0, L, t, true); } }
    for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && a.mesh && !(LY && a.layer === 'fg')) { drawMeshSolid(a.mesh, a.pos, a.scl, a.yaw, null, t); } else if (a.pose && a.visible && !(LY && a.layer === 'fg')) drawModel(a); }
    if (T3 && T3.on) { try { T3.solid(t); } catch (e) { T3.fail(e); } gl.useProgram(mp.p); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); }
    // Himmel zuletzt (Early-Z verwirft alle vom Tisch/Dioramen verdeckten Pixel)
    { const s = P.sky; gl.depthMask(false); gl.useProgram(s.p); const u = s.u; gl.uniform2f(u.u_res, ST.w, ST.h); gl.uniform1f(u.u_time, t); gl.uniform3f(u.u_c1, ENV.c1[0], ENV.c1[1], ENV.c1[2]); gl.uniform3f(u.u_c2, ENV.c2[0], ENV.c2[1], ENV.c2[2]); gl.uniform3f(u.u_cc, ENV.cc[0], ENV.cc[1], ENV.cc[2]);
      gl.uniform1f(u.u_clouds, ENV.clouds); gl.uniform1f(u.u_stars, M.max(ENV.stars, ENV.st * .8)); gl.uniform3f(u.u_neb, ENV.neb[0], ENV.neb[1], ENV.neb[2]); gl.uniform2f(u.u_cam, C.shx, C.shy); gl.uniform1f(u.u_oct, q.oct); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); ST.draws++; }
    gl.useProgram(mp.p);
    // transparent: Wasser + Blob-Schatten
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniform1f(u.u_tintAmt, 0); gl.uniform1f(u.u_ringAmt, 0); gl.uniform1f(u.u_pulse, 0); gl.uniform1f(u.u_glow, 0); gl.uniform1f(u.u_raise, 1);
    if (TABLE) drawTrans(TABLE, _zero, _one, 0, null); for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh) drawTrans(L.mesh, L.pos, L.scl, 0, L); } for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && a.mesh && !(LY && a.layer === 'fg')) drawTrans(a.mesh, a.pos, a.scl, a.yaw, null); }
    if (T3 && T3.on) { try { T3.trans(t); } catch (e) { T3.fail(e); } gl.useProgram(mp.p); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    // Partikel
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const pp = P.part, pu = pp.u; gl.useProgram(pp.p); gl.uniformMatrix4fv(pu.u_vp, false, C.vp); gl.uniform1f(pu.u_time, t); gl.uniform1f(pu.u_pxk, K * C.d); gl.uniform1f(pu.u_dpr, ST.dpr); gl.uniform1f(pu.u_flick, 1);
    if (TABLE) drawPts(TABLE, _zero, _one); for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh) drawPts(L.mesh, L.pos, L.scl); } for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && a.mesh && !(LY && a.layer === 'fg')) drawPts(a.mesh, a.pos, a.scl); }
    if (burstBuf) { if (burstDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, burstVb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, burstBuf); burstDirty = false; } gl.uniform3f(pu.u_pos, 0, 0, 0); gl.uniform3f(pu.u_scl, 1, 1, 1); gl.bindVertexArray(burstVao); gl.drawArrays(gl.POINTS, 0, BURST_N); ST.draws++; }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    if (oc) {
      bgR.clearRect(0, 0, cv.width, cv.height); bgR.drawImage(oc, 0, 0); ST.bgFrames++; if (ST.vig !== false) vignette(bgR, cv.width, cv.height);
      // ---- Vordergrund-Pass (gleiche Kamera): hohe Strukturen + layer:'fg'-Actors, ueber den DOM-Karten, Karten-Bereiche ausgeblendet
      let has = !!TABLE && (TABLE.fn > 0 || TABLE.ftn > 0); for (let i = 0; !has && i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh && (L.mesh.fn > 0 || L.mesh.ftn > 0)) has = true; } for (let i = 0; !has && i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && (a.mesh || a.pose) && a.layer === 'fg') has = true; }
      if (has && fgEnsure()) {
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(mp.p); gl.uniform1f(u.u_fg, 1); gl.uniform1f(u.u_fade, 1); gl.uniform1i(u.u_ncr, NCR); gl.uniform4fv(u.u_cr, CR); gl.uniform1fv(u.u_cw, CW); gl.uniform1fv(u.u_cz, CZ); gl.uniform3f(u.u_ptr, 0, 0, 0); gl.uniform3f(u.u_scr, ST.dpr, C.H, .5);
        if (TABLE && TABLE.fn) drawMeshSolid(TABLE, _zero, _one, 0, null, t, true);
        for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh && L.mesh.fn) drawMeshSolid(L.mesh, L.pos, L.scl, 0, L, t, true); }
        gl.uniform1f(u.u_fade, 0); gl.depthMask(false); if (TABLE && TABLE.ftn) drawTransFg(TABLE, _zero, _one, 0, null); for (let i = 0; i < LL.length; i++) { const L = LL[i]; if (L.ready && L.mesh && L.mesh.ftn) drawTransFg(L.mesh, L.pos, L.scl, 0, L); } gl.depthMask(true);
        for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && a.mesh && a.layer === 'fg') { gl.uniform1f(u.u_fade, a.fade ? 1 : 0); drawMeshSolid(a.mesh, a.pos, a.scl, a.yaw, null, t); drawTrans(a.mesh, a.pos, a.scl, a.yaw, null); } else if (a.pose && a.visible && a.layer === 'fg') { gl.uniform1f(u.u_fade, a.fade ? 1 : 0); drawModel(a); } }
        gl.uniform1f(u.u_fg, 0);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pp.p); gl.uniformMatrix4fv(pu.u_vp, false, C.vp); gl.uniform1f(pu.u_time, t); gl.uniform1f(pu.u_pxk, K * C.d); gl.uniform1f(pu.u_dpr, ST.dpr); gl.uniform1f(pu.u_flick, 1);
        for (let i = 0; i < ACTORS.length; i++) { const a = ACTORS[i]; if (a.visible && a.mesh && a.layer === 'fg') drawPts(a.mesh, a.pos, a.scl); }
        gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
        fgR.clearRect(0, 0, fgCv.width, fgCv.height); fgR.drawImage(oc, 0, 0); punchOut(); if (!ST.fgOn) { ST.fgOn = true; fgCv.style.display = 'block'; }
      } else if (ST.fgOn && fgR) { fgR.clearRect(0, 0, fgCv.width, fgCv.height); ST.fgOn = false; fgCv.style.display = 'none'; }
      ST.fgFrames++;
      gl.clearColor(ENV.c2[0], ENV.c2[1], ENV.c2[2], 1);
    }
    // Zeitmessung / adaptive Qualitaet
    const cpu = performance.now() - t0; ST.ms = ST.ms * .95 + cpu * .05; ST.acc += 1000 * dt; ST.nacc++;
    if (ST.acc >= 1500 && ST.nacc >= 6) { const avg = ST.acc / ST.nacc; ST.avg = avg; ST.acc = 0; ST.nacc = 0; if (ST.auto && !navigator.webdriver && !/w3d=lock/.test(String(location.hash))) { ST.slow = avg > (ST.mobile ? 42 : 30) ? ST.slow + 1 : 0; if (ST.slow >= 2) { ST.slow = 0; degrade(); } } }
    ST.raf = requestAnimationFrame(frame);
  }
  let _vg = null, _vgW = 0, _vgH = 0;   // weiche Vignette (gecachter Verlauf, 1 fillRect je Frame)
  function vignette(g, w, h) { if (!_vg || _vgW !== w || _vgH !== h) { _vgW = w; _vgH = h; _vg = g.createRadialGradient(w / 2, h * .46, M.min(w, h) * .28, w / 2, h * .46, M.hypot(w, h) * .56); _vg.addColorStop(0, 'rgba(3,6,14,0)'); _vg.addColorStop(.6, 'rgba(3,6,14,.14)'); _vg.addColorStop(1, 'rgba(2,4,10,.5)'); } g.fillStyle = _vg; g.fillRect(0, 0, w, h); }
  const _zero = [0, 0, 0], _one = [1, 1, 1];
  function degrade() { ST.degraded = true; if (ST.qn === 'high') { setQuality('low', true); } else if (ST.scale > .7) { ST.scale = .75; resize(); } }
  function setQuality(n, auto) { if (ST.qn === n) return; ST.qn = n; ST.q = Q[n]; ST.auto = ST.auto; if (cv) { resize(); LAYOUT = null; ST.dirty = true; for (const id in LANES) { LANES[id].defId = null; } } void auto; }
  ST.shake = 0; ST.shakeAmp = 2.4; ST.rm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ================================================================ Oeffentliche Schnittstelle */
  // Aufruf aus ui.js nach jedem renderTable: view = S.view, opt = { fx: 'voll'|'reduziert'|'aus' }.  Rueckgabe true => 3D-Welt aktiv (2D-Szenen werden nicht gebraucht)
  W.sync = function (view, opt) {
    opt = opt || {}; const mode = opt.fx || ST.mode; ST.mode = mode;
    if (mode === 'aus' || !view || !GLok) { if (ST.on) { setOn(false); } return false; }
    if (!initGL()) return false;
    ST.lite = typeof navigator !== 'undefined' && !!navigator.webdriver && !ST.full && !/w3d=full/.test(String(location.hash)); const qn = ST.lite || mode !== 'voll' ? 'low' : 'high'; if (ST.userQ !== qn) { ST.userQ = qn; if (!(ST.qn === 'low' && qn === 'high' && ST.degraded)) setQuality(qn); }
    if (!ST.on) { setOn(true); resize(); }
    ST.me = view.me; ST.active = view.active; ST.turn = view.turn || 1;
    const seen = {};
    (view.battlefields || []).forEach(bf => {
      const id = bf.id; seen[id] = 1; let L = LANES[id]; const def = (bf.card && bf.card.defId && RB.Cards && RB.Cards.defs && RB.Cards.defs[bf.card.defId]) || { id: bf.card && bf.card.defId, name: bf.card && bf.card.defId };
      if (!L) { L = LANES[id] = new Lane(id); LL.push(L); }
      if (L.defId !== (bf.card && bf.card.defId)) { L.defId = bf.card && bf.card.defId; laneBuild(L, def); ST.dirty = true; }
      const o = bf.controller == null ? null : (bf.controller === view.me ? 0 : 1);
      if (o !== L.owner) { const was = L.owner; L.owner = o; if (o != null) { const c = OWN[o]; L.tint[0] = c[0]; L.tint[1] = c[1]; L.tint[2] = c[2]; if (L.ready || was !== undefined) { if (ST.synced) conquer(L, o); } } L.raiseT = o == null ? .2 : 1; if (!ST.synced) L.raise = L.raiseT; }
      const nu = (bf.units || []).length; if (ST.synced && L.nu != null && nu > L.nu) playFx(L, nu - L.nu); L.nu = nu; const cont = !!bf.contested; if (cont !== L.contested) { L.contested = cont; L.pulseT = cont ? 1 : 0; if (cont && ST.synced) emit('contested', id, L.owner); }
      const sd = view.showdown; const inSd = !!(sd && sd.bf === id); if (inSd !== L.inSd) { L.inSd = inSd; if (inSd && sd.combat && ST.synced) combat(L); }
    });
    for (const id in LANES) if (!seen[id]) { const L = LANES[id]; if (L.mesh) L.mesh.dispose(); delete LANES[id]; const i = LL.indexOf(L); if (i >= 0) LL.splice(i, 1); }
    ST.synced = true; ST.dirty = true; start(); return true;
  };
  function conquer(L, o) { L.ring = 0; L.ringAmt = 1; L.raise = M.min(L.raise, .25); const c = OWN[o]; ST.shake = M.max(ST.shake, .35); if (L.ready) burst(L.pos[0], L.scl[2] * .3, L.pos[2], 28, c, .9 * L.scl[2], .05, 1.3, false); emit('conquer', L.id, o); }
  // Einheit gespielt/eingetroffen: Staubring + Props wackeln (Wind-Boost) + kleiner Funkenkranz
  function playFx(L, n) { L.wob = 1; if (L.ready && !ST.rm) { burst(L.pos[0], .03, L.pos[2], 22, [.8, .72, .58], .55 * L.scl[2], .08, 1.0, true); burst(L.pos[0], .12, L.pos[2], 8, OWN[L.owner == null ? 0 : L.owner], .4 * L.scl[2], .035, .7, false); } void n; ST.playT = ST.t; emit('play', L.id); }
  function combat(L) { ST.shake = M.max(ST.shake, 1); if (L.ready) { burst(L.pos[0], .12, L.pos[2], 30, [.78, .7, .58], .8 * L.scl[2], .09, 1.1, true); burst(L.pos[0], .2, L.pos[2], 16, [1, .75, .4], .7 * L.scl[2], .04, .7, false); } emit('combat', L.id); }
  // Ereignis von ui.js (Kind: 'conquer' | 'hold' | 'combat'); id = Battlefield-Id
  W.pulse = function (id, kind, who) {
    const L = LANES[id]; if (!L) return; if (kind === 'hold') { L.glow = 1; if (L.ready) burst(L.pos[0], .3, L.pos[2], 12, [1, .85, .4], .5 * L.scl[2], .05, 1.4, false); emit('hold', id, L.owner); }
    else if (kind === 'combat') { if (ST.synced) { if (!L.inSd) combat(L); } }
    else if (kind === 'conquer') { if (L.ringAmt < .3) { L.ring = 0; L.ringAmt = 1; } }
  };
  W.setMode = function (m) { ST.mode = m; if (m === 'aus') setOn(false); else ST.dirty = true; };
  W.quality = function (n) { if (Q[n]) { ST.auto = false; ST.full = true; if (ST.lite) { ST.lite = false; if (cv) resize(); } setQuality(n); } return ST.qn; };
  W.setAuto = function (b) { ST.auto = !!b; };
  W.supported = function () { if (gl) return true; if (!GLok) return false; try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch (e) { return false; } };
  W.stats = function () { return { bgFrames: ST.bgFrames, fgFrames: ST.fgFrames, stable: !!ST.stable, layers: !!ST.layers, draws: ST.draws, tris: ST.tris | 0, points: ST.pts, frameMs: +ST.ms.toFixed(2), avgFrame: +ST.avg.toFixed(1), quality: ST.qn, dpr: ST.dpr, w: ST.w, h: ST.h, frames: ST.frames, lanes: LL.length, themes: LL.map(l => l.theme) }; };
  W.shake = function (k) { ST.shake = M.max(ST.shake, k || .5); };
  W.burst = burst;
  W.destroy = function () { stop(); setOn(false); };
  W.env = ENV;
  W._core = { get gl() { return gl; }, C: C, ST: ST, ENV: ENV, PL: PL, PLC: PLC, getNL: () => NL, compile: compile, K: K, isLost: () => lost, lanes: () => LL, onRestore: [] };
  W.debugTheme = function (i, key, nm) { const L = LL[i]; if (!L) return false; laneBuild(L, { name: nm || key, id: nm || key }, key); ST.dirty = true; return true; };
  W.test = { frames: () => ST.frames, layout: () => LAYOUT, lanesRaw: () => LL };
})(typeof window !== 'undefined' ? window : globalThis);
