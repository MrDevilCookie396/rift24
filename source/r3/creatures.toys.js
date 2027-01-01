// R3 toys: coin, chip, die, ball, bell, feather. Same roles and the same presence entries / intents as src/toys.js, so Classic
// and R3 clients can play together. Small physics (gravity, bounce, friction, stacking); a toy may fly over the board and
// land on the arena floor, but it never comes to rest on a card: it hops off towards the nearest free ground.
import * as THREE from 'three';
import { canvas, canvasTex, clamp } from './util.js';

export const TY = ['coin', 'chip', 'die', 'ball', 'bell', 'feather'];
const EVN = ['toy_coin', 'toy_chip', 'toy_die', 'toy_bell', 'toy_ball', 'toy_coinring', 'toy_feather', 'toy_pop'];
// r = footprint radius, th = thickness / height, e = bounciness, fr = floor friction, st = stackable, g = gravity
export const DEF = { coin: { r: .27, th: .07, cap: 8, e: .38, fr: 2.4, st: 1, g: 11 }, chip: { r: .3, th: .11, cap: 14, e: .24, fr: 3.4, st: 1, g: 11 }, die: { r: .27, th: .44, cap: 2, e: .45, fr: 2.2, g: 11 }, ball: { r: .32, th: .64, cap: 1, e: .74, fr: .6, g: 10 }, bell: { r: .36, th: .62, cap: 1, e: .18, fr: 3.2, g: 11 }, feather: { r: .42, th: .04, cap: 1, e: 0, fr: 3.6, g: 2.8 } };
const TOTAL_CAP = 26, CHIPC = ['#d82f3a', '#3572e0', '#33a857', '#33333f', '#e9ddc0'];
const rnd = (a, b) => a + Math.random() * (b - a), now = () => Date.now();
const UP = new THREE.Vector3(0, 1, 0), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), V = new THREE.Vector3(), AX = new THREE.Vector3();
// die value -> BoxGeometry face normal (+x, -x, +y, -y, +z, -z); opposite faces sum to 7
const FACE_VAL = [3, 4, 1, 6, 2, 5];
const NORM = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };

const tex = (w, h, draw) => { const cv = canvas(w, h), g = cv.getContext('2d'); g.lineJoin = g.lineCap = 'round'; draw(g, cv); const t = canvasTex(cv); t.anisotropy = 4; return t; };
const disc = (g, x, y, r, col) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = col; g.fill(); };
function starPath(g, x, y, R, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r : R; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
const coinFace = (g, x, y, r, heads) => { disc(g, x, y, r, '#e2a82a'); disc(g, x, y, r * .86, '#ffd45a'); disc(g, x, y, r * .74, '#f4bc3a'); if (heads) { starPath(g, x, y, r * .58, r * .25); g.fillStyle = '#fff3a8'; g.fill(); g.strokeStyle = '#b7801c'; g.lineWidth = r * .06; g.stroke(); } else { disc(g, x, y, r * .5, '#fff0a0'); disc(g, x, y, r * .36, '#e9ac2e'); disc(g, x, y, r * .16, '#fff3a8'); } };
const chipFace = (g, x, y, r, col) => { disc(g, x, y, r, col); g.fillStyle = '#f7f4ec'; for (let i = 0; i < 8; i++) { g.save(); g.translate(x, y); g.rotate(i * Math.PI / 4); g.fillRect(r * .72, -r * .13, r * .28, r * .26); g.restore(); } disc(g, x, y, r * .56, '#f7f4ec'); disc(g, x, y, r * .48, col); };
const pips = (g, x, y, s, v) => { g.fillStyle = '#fbf5e6'; g.fillRect(x, y, s, s); g.strokeStyle = '#dccfae'; g.lineWidth = s * .05; g.strokeRect(x, y, s, s); for (const p of PIPS[v]) disc(g, x + s / 2 + p[0] * s * .25, y + s / 2 + p[1] * s * .25, s * (v === 1 ? .15 : .095), '#b3202a'); };
function featherPath(g, w, h) { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#ff9cc4'); gr.addColorStop(.55, '#c9a4ff'); gr.addColorStop(1, '#6fe4f4'); g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, h * .92); g.bezierCurveTo(-w * .08, h * .72, w * .06, h * .22, w / 2, 2); g.bezierCurveTo(w * .96, h * .18, w * 1.08, h * .66, w / 2, h * .92); g.fill();
  g.globalCompositeOperation = 'destination-out'; g.lineWidth = w * .03; for (const [x, y, dx] of [[0, .42, 1], [1, .58, -1], [0, .68, 1]]) { g.beginPath(); g.moveTo(x * w, h * y); g.lineTo(x * w + dx * w * .34, h * (y + .09)); g.stroke(); } g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, h * (.14 + i * .064)); g.lineTo(w / 2 + s * w * .34, h * (.1 + i * .064) - 6); g.stroke(); }
  g.strokeStyle = '#fff6e8'; g.lineWidth = w * .06; g.beginPath(); g.moveTo(w / 2, h - 3); g.quadraticCurveTo(w * .47, h * .5, w / 2, h * .08); g.stroke(); }

// small round icons for the tray and the drag ghost (drawn, so no emoji font is needed)
const icons = {};
export function icon(k) {
  if (icons[k]) return icons[k];
  const cv = canvas(64, 64), g = cv.getContext('2d');
  if (k === 'coin') coinFace(g, 32, 32, 28, true);
  else if (k === 'chip') chipFace(g, 32, 32, 28, CHIPC[0]);
  else if (k === 'die') { g.translate(32, 32); g.rotate(-.18); pips(g, -22, -22, 44, 5); }
  else if (k === 'ball') { g.save(); g.beginPath(); g.arc(32, 32, 27, 0, 7); g.clip(); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#fff3df' : '#f0505c'; g.beginPath(); g.moveTo(32, 32); g.arc(32, 32, 40, i * 1.047, (i + 1) * 1.047); g.fill(); } g.restore(); disc(g, 32, 32, 7, '#ffd23a'); }
  else if (k === 'bell') { const gr = g.createLinearGradient(8, 0, 56, 0); gr.addColorStop(0, '#c98a1b'); gr.addColorStop(.45, '#ffe07a'); gr.addColorStop(1, '#c98a1b'); g.fillStyle = gr; g.beginPath(); g.moveTo(8, 48); g.quadraticCurveTo(16, 42, 17, 30); g.quadraticCurveTo(19, 10, 32, 10); g.quadraticCurveTo(45, 10, 47, 30); g.quadraticCurveTo(48, 42, 56, 48); g.closePath(); g.fill(); disc(g, 32, 53, 6, '#a26c10'); disc(g, 32, 9, 5, '#e0443c'); }
  else if (k === 'feather') { g.translate(32, 32); g.rotate(.7); g.translate(-15, -30); featherPath(g, 30, 60); }
  else if (k === 'cookie') { disc(g, 32, 32, 26, '#d99a4e'); for (const [x, y] of [[24, 22], [40, 26], [30, 36], [20, 38], [40, 42]]) disc(g, x, y, 4.5, '#4a2a14'); }
  else if (k === 'berry') { disc(g, 23, 38, 14, '#e8335a'); disc(g, 42, 38, 14, '#d92b4a'); disc(g, 32, 26, 14, '#f04a6c'); disc(g, 36, 12, 6, '#4fae3a'); }
  else if (k === 'star') { starPath(g, 32, 34, 30, 14); g.fillStyle = '#ffd23a'; g.fill(); }
  else { g.strokeStyle = '#ffd7d0'; g.lineWidth = 7; g.beginPath(); g.moveTo(18, 18); g.lineTo(46, 46); g.moveTo(46, 18); g.lineTo(18, 46); g.stroke(); }
  return (icons[k] = cv.toDataURL());
}

export function makeToys(api) {
  const { group, ctx, hooks, ground, solid, nearestFree, cellX, cellZ, BND } = api;
  const list = [], ev = [], labels = [];
  let nextId = 1, nextCid = -1, simT = 0;
  const G = () => api.role() === 'guest';
  const byId = id => list.find(t => t.id === id || (t.cid && t.cid === id)) || null;
  const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: .4 }, o));
  const glowy = (map, o) => std(Object.assign({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .24 }, o));

  /* ---------- meshes (shared geometry and materials, built on first use) ---------- */
  const shared = {};
  const once = (k, f) => shared[k] || (shared[k] = f());
  const diskMats = (face0, face1, edge) => [edge, glowy(face0), glowy(face1)];
  function build(k, col) {
    const D = DEF[k], g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const add = (geo, m, y = 0) => { const q = new THREE.Mesh(geo, m); q.position.y = y; inner.add(q); return q; };
    if (k === 'coin') add(once('coinG', () => new THREE.CylinderGeometry(D.r, D.r, D.th, 32)), once('coinM', () => diskMats(tex(128, 128, c => coinFace(c, 64, 64, 64, true)), tex(128, 128, c => coinFace(c, 64, 64, 64, false)), std({ color: '#e0a628', emissive: '#6a4708', metalness: .3, roughness: .3 }))));
    else if (k === 'chip') add(once('chipG', () => new THREE.CylinderGeometry(D.r, D.r, D.th, 28)), once('chipM' + col, () => { const t = tex(128, 128, c => chipFace(c, 64, 64, 64, CHIPC[col])); return diskMats(t, t, std({ color: CHIPC[col], emissive: CHIPC[col], emissiveIntensity: .2 })); }));
    else if (k === 'die') add(once('dieG', () => { const geo = new THREE.BoxGeometry(D.th, D.th, D.th), uv = geo.attributes.uv; for (let f = 0; f < 6; f++) { const v = FACE_VAL[f] - 1; for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (v % 3 + uv.getX(i)) / 3, ((1 - (v / 3 | 0)) + uv.getY(i)) / 2); } geo.clearGroups(); return geo; }), once('dieM', () => glowy(tex(384, 256, c => { for (let v = 1; v <= 6; v++) pips(c, (v - 1) % 3 * 128, ((v - 1) / 3 | 0) * 128, 128, v); }), { roughness: .3 })));
    else if (k === 'ball') add(once('ballG', () => new THREE.SphereGeometry(D.r, 28, 20)), once('ballM', () => glowy(tex(128, 64, c => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#fff3df' : '#f0505c'; c.fillRect(i * 16, 0, 16, 64); } c.fillStyle = '#ffd23a'; c.fillRect(0, 0, 128, 10); c.fillRect(0, 54, 128, 10); }))));
    else if (k === 'bell') {
      const gold = once('bellM', () => std({ color: '#ffc94a', emissive: '#7a5208', emissiveIntensity: .7, metalness: .45, roughness: .22, side: THREE.DoubleSide }));
      add(once('bellG', () => new THREE.LatheGeometry([[.36, .06], [.33, .09], [.27, .16], [.235, .28], [.215, .4], [.17, .49], [.09, .545], [0, .555]].map(p => new THREE.Vector2(p[0], p[1])), 28)), gold);
      add(once('bellR', () => new THREE.TorusGeometry(.35, .028, 8, 28).rotateX(Math.PI / 2)), gold, .065);
      add(once('bellK', () => new THREE.SphereGeometry(.075, 14, 10)), once('bellKm', () => std({ color: '#e0443c', emissive: '#6a1410' })), .6);
      add(once('bellC', () => new THREE.SphereGeometry(.08, 12, 10)), gold, .06);
    } else {
      const geo = once('featG', () => { const p = new THREE.PlaneGeometry(.42, 1.1, 2, 10), pos = p.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, x * x * .9 + y * y * .22); } p.computeVertexNormals(); p.rotateX(-Math.PI / 2); return p; });
      add(geo, once('featM', () => { const t = tex(96, 256, c => featherPath(c, 96, 256)); return std({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .35, alphaTest: .4, side: THREE.DoubleSide, roughness: .8 }); }), .05);
    }
    return { g, inner };
  }

  /* ---------- result label above a die ---------- */
  const numTex = v => once('num' + v, () => tex(64, 64, c => { disc(c, 32, 32, 28, 'rgba(26,18,40,.86)'); c.strokeStyle = '#ffe3a8'; c.lineWidth = 4; c.stroke(); c.fillStyle = '#fff'; c.font = '900 36px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v, 32, 35); }));
  function showNumber(t) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: numTex(t.val), transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); s.renderOrder = 26; ctx.parts.scene.add(s); labels.push({ s, t, age: 0 });
  }

  /* ---------- life cycle ---------- */
  const emitEv = (name, t, I) => { if (api.role() === 'host' && ev.length < 14) ev.push([EVN.indexOf(name), t ? t.id : 0, Math.round((I == null ? .5 : I) * 9)]); };
  const snd = (name, t, I = .5, silent) => { api.sound(name, t, I); if (!silent) emitEv(name, t, I); };
  const count = k => list.reduce((n, t) => n + (!k || t.k === k ? 1 : 0), 0);
  function create(k, x, z, o = {}) {
    const D = DEF[k]; if (!D) return null;
    if (k === 'ball' && count('ball')) { const b = list.find(t => t.k === 'ball'); b.x = x; b.z = z; b.cid = o.cid || b.cid; b.born = now(); return b; }
    if (count(k) >= D.cap) { if (o.local) remove(list.find(t => t.k === k && !t.held)); if (count(k) >= D.cap) return null; }
    if (list.length >= TOTAL_CAP) return null;
    const col = o.col != null ? ((o.col % 5) + 5) % 5 : Math.random() * 5 | 0, M = build(k, col);
    const shadow = new THREE.Mesh(api.shadowGeo, api.shadowMat); shadow.renderOrder = 3; group.add(M.g, shadow);
    const t = { id: o.id != null ? o.id : G() ? 0 : nextId++, cid: o.cid || 0, k, d: D, x: clamp(x, BND.x0 + .3, BND.x1 - .3), z: clamp(z, BND.z0 + .3, BND.z1 - .3), y: o.y == null ? 1.8 : o.y, vx: o.vx || 0, vz: o.vz || 0, vy: o.vy || 0, ang: rnd(0, 6.28), av: 0, held: null, rh: null, on: null, mode: '', face: o.face || 0, val: o.val || 1 + (Math.random() * 6 | 0), col, rk: 0, fa: 0, fr: 0, sp: 0, sq: 0, sqv: 0, hit: 0, born: now(), pred: 0, age: 0, lostT: 0, mesh: M.g, inner: M.inner, shadow, quat: new THREE.Quaternion() };
    if (k === 'die') setDieRest(t, t.quat);
    list.push(t); visual(t, 0); if (!o.silent) { snd('toy_pop', t, .4, true); puff(t, [255, 228, 150], 8); }
    return t;
  }
  const puff = (t, col, n) => ctx.parts.burst(hooks.now(), t.x, ground(t.x, t.z) + t.y + .2, t.z, col, n, { speed: 1.1, size: .09 });
  function remove(t) {
    if (!t) return; const i = list.indexOf(t); if (i < 0) return; list.splice(i, 1); group.remove(t.mesh, t.shadow);
    for (const o of list) if (o.on === t.id) o.on = null;
    for (let n = labels.length - 1; n >= 0; n--) if (labels[n].t === t) dropLabel(n);
    puff(t, [220, 220, 240], 6);
  }
  function dropLabel(n) { const l = labels[n]; ctx.parts.scene.remove(l.s); l.s.material.dispose(); labels.splice(n, 1); }
  function clear() { while (list.length) remove(list[list.length - 1]); }

  /* ---------- actions (host, solo, guest prediction and remote intents) ---------- */
  function flip(t, face) { t.face = face == null ? Math.random() * 2 | 0 : face; t.mode = 'flip'; t.on = null; t.vy = 5.2; t.y = Math.max(t.y, .01); const T = 2 * t.vy / t.d.g, n = 2 * (2 + (Math.random() * 2 | 0)) + t.face; t.fr = n * Math.PI / T; t.fa = 0; t.vx += rnd(-.5, .5); t.vz += rnd(-.5, .5); snd('toy_coin', t, .4); api.react('flip', t); }
  function spin(t, sp) { t.mode = 'spin'; t.sp = sp || 30; t.on = null; t.vy = 0; t.y = 0; t.ringT = 0; snd('toy_coin', t, .6); api.react('flip', t); }
  function roll(t, val, vx, vz) { t.val = val || 1 + (Math.random() * 6 | 0); t.mode = 'roll'; t.on = null; t.vy = 3.6 + Math.random() * 1.4; const a = rnd(0, 6.28), sp = Math.hypot(vx || 0, vz || 0); if (sp < 1) { t.vx = Math.cos(a) * rnd(1.4, 2.6); t.vz = Math.sin(a) * rnd(1, 2); } else { t.vx = vx; t.vz = vz; } t.av = rnd(10, 17); t.rollT = 0; for (let n = labels.length - 1; n >= 0; n--) if (labels[n].t === t) dropLabel(n); snd('toy_die', t, .5); api.react('roll', t); }
  function ring(t, k = 1, call = true) { t.rk = Math.min(1.4, t.rk + k); snd('toy_bell', t, Math.min(1, .45 + k * .4)); t.vy = Math.max(t.vy, 1.2); ctx.parts.ring(hooks.now(), t.x, ground(t.x, t.z) + .08, t.z, [255, 220, 120], 3.2, 3.2, { life: 900, grow: 1 }); if (call) api.react('ring', t); }
  function kick(t, vx, vz, vy = 2.4) { t.vx = vx; t.vz = vz; t.vy = Math.max(t.vy, vy); t.on = null; snd(t.k === 'ball' ? 'toy_ball' : t.k === 'chip' ? 'toy_chip' : 'toy_coin', t, .5); }
  function act(t, r = 0) {
    if (!t) return false; const a = rnd(0, 6.28);
    if (t.k === 'coin') flip(t, r ? (r - 1) & 1 : null); else if (t.k === 'die') roll(t, r || 0); else if (t.k === 'bell') ring(t, 1);
    else if (t.k === 'ball') kick(t, Math.cos(a) * 4, Math.sin(a) * 3.2, 3); else if (t.k === 'chip') kick(t, rnd(-.3, .3), rnd(-.3, .3), 2.6);
    else { t.vy = 2.6; t.av = rnd(-5, 5); t.vx += rnd(-.8, .8); t.vz += rnd(-.8, .8); t.on = null; snd('toy_feather', t, .5); }
    return true;
  }
  // release after a drag: flicks spin coins and roll dice
  function release(t, vx, vz, r = 0) {
    const sp = Math.hypot(vx, vz); t.held = null; t.vx = vx; t.vz = vz; t.vy = 1.4 + sp * .14; t.av = rnd(-4, 4) * Math.min(1, sp / 3);
    if (t.k === 'coin' && sp > 4.5) { r = r || 1 + (Math.random() * 2 | 0); t.face = r - 1; spin(t, 22 + sp * 1.5); t.vx *= .2; t.vz *= .2; }
    else if (t.k === 'die' && (sp > 1.5 || r)) { r = r || 1 + (Math.random() * 6 | 0); roll(t, r, vx, vz); }
    else if (t.k === 'ball') snd('toy_ball', t, .4); else if (t.k === 'bell' && sp > 2.5) ring(t, .9); else if (t.k === 'feather') t.vy = .8;
    return r;
  }

  /* ---------- physics ---------- */
  const overCard = (x, z, m) => { for (const r of api.cardRects()) if (Math.abs(x - r[0]) < r[2] + m && Math.abs(z - r[1]) < r[3] + m) return true; return false; };
  const blocked = t => overCard(t.x, t.z, t.d.r * .7) || solid(t.x, t.z);
  function floorAt(t) {
    let y = 0, on = null; if (t.d.st) for (const o of list) { if (o === t || !o.d.st || o.held || o.mode === 'spin' || o.mode === 'flip' || o.y > t.y + .05 || o.on === t.id) continue; if (Math.hypot(o.x - t.x, o.z - t.z) < .6 * Math.min(o.d.r, t.d.r) + .06) { const top = o.y + o.d.th; if (top > y && top <= t.y + .12) { y = top; on = o; } } }
    return { y, on };
  }
  // hop off a card / rock towards the nearest free spot
  function nudge(t) { const j = nearestFree(t.x, t.z); hopTo(t, cellX(j), cellZ(j)); }
  function hopTo(t, x, z) { const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz) || 1, vy = 2.2, air = 2 * vy / t.d.g, sp = Math.min(6, (d + .25) / air); t.vx = dx / d * sp; t.vz = dz / d * sp; t.vy = vy; t.y = Math.max(t.y, .03); t.on = null; if (t.mode === 'spin') t.mode = ''; }
  function step1(t, dt) {
    const D = t.d; t.age += dt; t.sq += t.sqv * dt; t.sqv += (-160 * t.sq - 9 * t.sqv) * dt; t.rk = Math.max(0, t.rk - dt * .6); t.hit -= dt;
    if (t.on) { const b = byId(t.on); if (b && !b.held && !b.vy && Math.hypot(b.vx, b.vz) < .2) { t.y = b.y + b.d.th; t.vx = t.vz = t.vy = 0; return; } t.on = null; }
    if (t.held) { if (t.held === 'remote' && t.rh) { if (now() - t.rh.t > 900) { t.held = null; t.rh = null; } else { t.x += (t.rh.x - t.x) * Math.min(1, dt * 16); t.z += (t.rh.z - t.z) * Math.min(1, dt * 16); } } t.y += (.8 - t.y) * Math.min(1, dt * 12); t.vy = 0; return; }
    if (t.mode === 'spin') { t.sp *= Math.exp(-dt * (t.sp > 9 ? .45 : .9)); t.ang += t.sp * dt; t.ringT -= dt; if (t.ringT <= 0 && t.sp > 7) { t.ringT = Math.max(.08, .85 / t.sp); snd('toy_coinring', t, clamp(1 - t.sp / 34, .05, .95)); } if (t.sp < 7) { t.mode = ''; t.sqv -= 3; snd('toy_coin', t, .5); } }
    const fl = floorAt(t); t.vy -= D.g * dt; t.y += t.vy * dt;
    if (t.k === 'feather') { t.vy = Math.max(t.vy, -.9); const k = Math.exp(-dt * 1.3); t.vx *= k; t.vz *= k; t.ang += t.av * dt; t.av *= Math.exp(-dt * 1.2); }
    if (t.mode === 'flip') t.fa += t.fr * dt;
    let grounded = false;
    if (t.y <= fl.y) {
      t.y = fl.y; const sp = Math.hypot(t.vx, t.vz);
      if (t.vy < -1.1 && D.e > .1) {
        const impact = -t.vy; t.vy = impact * D.e; t.vx *= .8; t.vz *= .8; t.sqv -= impact * (t.k === 'ball' ? 1.2 : .6);
        if (t.mode === 'flip') t.mode = '';
        if (t.mode === 'roll') { t.av *= .7; t.vx += rnd(-.5, .5); t.vz += rnd(-.4, .4); }
        if (t.hit <= 0) { t.hit = .07; snd(t.k === 'chip' ? 'toy_chip' : t.k === 'ball' ? 'toy_ball' : t.k === 'die' ? 'toy_die' : t.k === 'bell' ? 'toy_bell' : 'toy_coin', t, clamp(impact / 7, .1, .9)); ctx.parts.burst(hooks.now(), t.x, ground(t.x, t.z) + fl.y + .06, t.z, [230, 220, 195], 4, { speed: .7, size: .07 }); }
      } else {
        t.vy = 0; grounded = true; if (t.mode === 'flip') t.mode = '';
        if (fl.on) { t.on = fl.on.id; t.x += clamp(fl.on.x - t.x, -.5, .5) * .8; t.z += clamp(fl.on.z - t.z, -.5, .5) * .8; t.vx = t.vz = 0; snd('toy_chip', t, .35); return; }
        if (t.mode === 'roll' && sp < .5) { t.mode = ''; snd('toy_die', t, .25); showNumber(t); api.react('rolled', t); }
      }
    }
    if (grounded || t.y <= .002) { const f = Math.exp(-dt * D.fr * (t.mode === 'roll' ? .6 : 1)); t.vx *= f; t.vz *= f; t.av *= Math.exp(-dt * 3); if (Math.abs(t.vx) + Math.abs(t.vz) < .05) t.vx = t.vz = 0; }
    const px = t.x, pz = t.z; t.x += t.vx * dt; t.z += t.vz * dt;
    // rocks, trunks and the sea are walls
    if (solid(t.x, t.z) && !solid(px, pz)) { if (!solid(px, t.z)) { t.x = px; t.vx *= -.6; } else if (!solid(t.x, pz)) { t.z = pz; t.vz *= -.6; } else { t.x = px; t.z = pz; t.vx *= -.6; t.vz *= -.6; } }
    if (t.x < BND.x0 + .3 || t.x > BND.x1 - .3) { t.x = clamp(t.x, BND.x0 + .3, BND.x1 - .3); t.vx *= -.6; }
    if (t.z < BND.z0 + .3 || t.z > BND.z1 - .3) { t.z = clamp(t.z, BND.z0 + .3, BND.z1 - .3); t.vz *= -.6; }
    if (t.y < .25 && t.vy <= 0 && t.mode !== 'flip' && blocked(t)) nudge(t);
    // the edge of the screen is a wall too; a toy that ends up out of sight hops back to where it can be reached
    if (api.lost(t.x, t.z, t.y) && !api.lost(px, pz, t.y)) { t.x = px; t.z = pz; t.vx *= -.6; t.vz *= -.6; }
    else if (grounded && !t.mode && t.age > 1 && Math.abs(t.vx) + Math.abs(t.vz) < .3 && (t.lostT -= dt) <= 0) { t.lostT = 1; if (api.lost(t.x, t.z)) { const s = api.spot(t.x, t.z); if (s) hopTo(t, s[0], s[1]); } }
  }
  function collide() {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j]; if (a.on || b.on || (a.held && b.held) || Math.abs(a.y - b.y) > Math.min(a.d.th, b.d.th) * .7 + .03) continue;
      let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); const mn = (a.d.r + b.d.r) * (a.d.st && b.d.st ? .55 : .85); if (d >= mn) continue; if (d < 1e-4) { dx = 1; dz = 0; d = 1; }
      const nx = dx / d, nz = dz / d, ov = mn - d, ma = a.held ? 99 : a.k === 'bell' ? 3 : 1, mb = b.held ? 99 : b.k === 'bell' ? 3 : 1, wa = mb / (ma + mb), wb = ma / (ma + mb);
      if (!a.held) { a.x -= nx * ov * wa; a.z -= nz * ov * wa; } if (!b.held) { b.x += nx * ov * wb; b.z += nz * ov * wb; }
      const rv = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (rv > 0) { const jn = rv * (a.k === 'ball' || b.k === 'ball' ? 1.8 : 1.45); if (!a.held) { a.vx -= nx * jn * wa; a.vz -= nz * jn * wa; } if (!b.held) { b.vx += nx * jn * wb; b.vz += nz * jn * wb; } if (rv > .8 && a.hit <= 0 && b.hit <= 0) { a.hit = b.hit = .1; snd(a.k === 'ball' || b.k === 'ball' ? 'toy_ball' : 'toy_chip', a, clamp(rv / 5, .1, .8)); } }
    }
  }

  /* ---------- drawing ---------- */
  function setDieRest(t, q) { const f = FACE_VAL.indexOf(t.val); QA.setFromUnitVectors(V.set(...NORM[f]), UP); QB.setFromAxisAngle(UP, Math.sin(t.ang) * .6); return q.copy(QB).multiply(QA); }
  function visual(t, dt) {
    const g = t.mesh, n = t.inner, D = t.d, sq = clamp(t.sq, -.35, .35), h = t.y; let half = D.th / 2, cy = 0;
    g.position.set(t.x, ground(t.x, t.z) + h, t.z); n.scale.set(1 + sq * .4, 1 - sq * .6, 1 + sq * .4); n.position.set(0, half, 0); n.rotation.set(0, 0, 0);
    if (t.k === 'coin') {
      if (t.mode === 'spin') { const tilt = t.sp < 16 ? (16 - t.sp) * .06 : 0; n.rotation.set(0, t.ang, Math.PI / 2 - tilt, 'YZX'); n.position.y = D.r * Math.cos(tilt) + .02; }
      else if (t.mode === 'flip') { n.rotation.set(t.fa, t.ang * .2, 0, 'YXZ'); n.position.y = half + D.r * Math.abs(Math.sin(t.fa)); }
      else n.rotation.set(t.face ? Math.PI : 0, t.ang, 0, 'YXZ');
    } else if (t.k === 'chip') n.rotation.y = t.ang;
    else if (t.k === 'die') {
      if (t.mode === 'roll' && (h > .05 || Math.hypot(t.vx, t.vz) > 1)) { AX.set(t.vz || .01, 0, -t.vx).normalize(); QA.setFromAxisAngle(AX, t.av * dt); t.quat.premultiply(QA); }
      else t.quat.slerp(setDieRest(t, new THREE.Quaternion()), Math.min(1, dt * 12 || 1));
      n.quaternion.copy(t.quat); n.scale.setScalar(1);
    } else if (t.k === 'ball') { n.position.y = D.r; const s = Math.hypot(t.vx, t.vz); if (s > .05 && dt) { AX.set(t.vz, 0, -t.vx).normalize(); QA.setFromAxisAngle(AX, s * dt / D.r); t.quat.premultiply(QA); } g.children[0].children[0].quaternion.copy(t.quat); }
    else if (t.k === 'bell') { n.position.y = 0; const w = Math.sin(simT * 22) * t.rk; n.rotation.set(0, t.ang, w * .32); }
    else { n.position.y = Math.sin(simT * 2.2 + t.ang) * .02 + (t.held ? .1 : .02); const s = Math.hypot(t.vx, t.vz); n.rotation.set(Math.sin(simT * 3 + t.ang) * (h > .1 || t.held ? .25 : .04), t.ang + (t.held ? Math.sin(simT * 7) * .35 : 0), Math.sin(simT * 4.3) * Math.min(.3, s * .1 + h * .1), 'YXZ'); n.scale.setScalar(1); }
    if (t.held) n.rotation.z += Math.sin(simT * 9) * .07;
    const k = 1 - Math.min(.5, h * .3), r = D.r * 2.6 * k; t.shadow.position.set(t.x, ground(t.x, t.z) + .035 + (t.on ? h : 0), t.z); t.shadow.scale.set(r, 1, t.k === 'feather' ? r * 1.3 : r); t.shadow.visible = !t.on;
  }

  function update(dt, t) {
    simT = t; const guest = G();
    for (const o of list) if (!guest || o.pred > now() || o.held === 'local') step1(o, dt); else { o.sq += o.sqv * dt; o.sqv += (-160 * o.sq - 9 * o.sqv) * dt; o.rk = Math.max(0, o.rk - dt * .6); }
    if (!guest) collide();
    for (const o of list) visual(o, dt);
    for (let n = labels.length - 1; n >= 0; n--) { const l = labels[n]; l.age += dt; if (l.age > 3.2) { dropLabel(n); continue; } l.s.position.set(l.t.x, ground(l.t.x, l.t.z) + l.t.y + .95 + Math.min(.25, l.age * .5), l.t.z); const k = .68 * Math.min(1, l.age * 7) * (l.age > 2.7 ? (3.2 - l.age) * 2 : 1); l.s.scale.set(k, k, 1); }
  }

  /* ---------- sync (entries of src/toys.js) ---------- */
  const aux = t => TY.indexOf(t.k) + 8 * (t.k === 'coin' ? t.face | (t.mode === 'spin' ? 2 : 0) | (t.mode === 'flip' ? 4 : 0) : t.k === 'die' ? t.val | (t.mode === 'roll' ? 8 : 0) : t.k === 'chip' ? t.col : t.k === 'bell' ? Math.min(7, Math.round(t.rk * 6)) : 0);
  const q = v => Math.round(v * 1000);
  function snapshot(S) {
    for (const t of list) { const a = aux(t); if (t.on) { S.y.push([t.id, a, -t.on]); continue; } const p = api.toCan(t.x, t.z), moving = t.vy || Math.hypot(t.vx, t.vz) > .02 || t.mode || t.y > .003 || t.held, e = [t.id, a, q(p[0]), q(p[1])];
      if (moving) { const v = api.vel(t.vx, t.vz); e.push(Math.round(t.y * 100), Math.round(v[0] * 100), Math.round(v[1] * 100)); if (t.held) e.push(Math.round(t.vy * 100)); }
      if (t.cid && now() - t.born < 3000) { while (e.length < 8) e.push(0); e.push(t.cid); } S.y.push(e); }
    if (ev.length) S.e = ev.splice(0, 14);
  }
  function applyAux(t, a) {
    if (t.k === 'coin') { t.face = a & 1; const m = a & 2 ? 'spin' : a & 4 ? 'flip' : ''; if (m !== t.mode) { if (m === 'spin') t.sp = 18; if (m === 'flip') { t.fa = 0; t.fr = 18; } t.mode = m; } }
    else if (t.k === 'die') { t.val = a & 7 || 1; const m = a & 8 ? 'roll' : ''; if (m !== t.mode) { if (m === 'roll') t.av = 13; else if (t.mode === 'roll') showNumber(t); t.mode = m; } }
    else if (t.k === 'bell') t.rk = Math.max(t.rk, a / 6);
  }
  // guest: interpolate between the snapshot entries A and B
  function puppet(A, B, k, dt) {
    for (const ea of A) {
      const id = ea[0], type = TY[ea[1] & 7], a = ea[1] >> 3; if (!type) continue;
      const eb = B && B.find(z => z[0] === id) || ea, cid = ea[8] || eb[8] || 0;
      let t = byId(id) || (cid ? list.find(z => z.cid === cid && !z.id) : null);
      if (!t) { const w = ea.length > 3 ? api.fromCan(ea[2] / 1000, ea[3] / 1000) : [0, 0]; t = create(type, w[0], w[1], { id, cid, y: (ea[4] || 0) / 100, col: type === 'chip' ? a : null, silent: true }); if (!t) continue; }
      t.id = id; if (t.held === 'local' || t.pred > now()) continue; t.pred = 0; t.held = null;
      if (ea.length === 3) { t.on = -ea[2]; const b = byId(t.on); if (b) { t.x = b.x; t.z = b.z; t.y = b.y + b.d.th; } else t.on = null; applyAux(t, a); continue; }
      t.on = null; const u = eb.length > 3 ? eb : ea, w = api.fromCan((ea[2] + (u[2] - ea[2]) * k) / 1000, (ea[3] + (u[3] - ea[3]) * k) / 1000), m = Math.min(1, dt * 14 || 1);
      const px = t.x, pz = t.z; t.x += (w[0] - t.x) * m; t.z += (w[1] - t.z) * m; t.y = ((ea[4] || 0) + ((u[4] || 0) - (ea[4] || 0)) * k) / 100; t.vx = dt > 0 ? (t.x - px) / dt : 0; t.vz = dt > 0 ? (t.z - pz) / dt : 0; t.vy = 0; applyAux(t, a); if (t.mode === 'flip') t.fa += t.fr * dt; if (t.mode === 'spin') t.ang += t.sp * dt;
    }
  }
  // newest snapshot: sounds of the host, and toys it no longer has
  function latest(S) {
    for (const e of S.e || []) { const t = byId(e[1]); if (t && (t.pred > now() || t.held === 'local')) continue; const nm = EVN[e[0]]; if (nm) api.sound(nm, t, (e[2] || 5) / 9); }
    const seen = new Set((S.y || []).map(e => e[0]));
    for (const t of list.slice()) if (t.held !== 'local' && !(t.pred > now()) && !(t.id && seen.has(t.id)) && now() - t.born > (t.id ? 900 : 3200)) remove(t);
  }
  function applyIntent(it, w) {
    const W = BND.x1 - BND.x0, H = BND.z1 - BND.z0;
    switch (it.t) {
      case 'tspawn': { if (!w || !DEF[it.k]) return false; const t = create(it.k, w[0], w[1], { cid: it.cid || 0, col: it.col }); if (!t) return false; t.vx = (+it.vx || 0) * W; t.vz = (+it.vy || 0) * H; return true; }
      case 'tdrag': { const t = byId(it.id); if (!t || !w) return false;
        if (!it.end) { if (t.held !== 'remote') { t.held = 'remote'; t.on = null; t.mode = ''; for (const o of list) if (o.on === t.id) o.on = null; } t.rh = { x: w[0], z: w[1], t: now() }; }
        else { t.held = null; t.rh = null; t.x = w[0]; t.z = w[1]; release(t, (+it.vx || 0) * W, (+it.vy || 0) * H, it.r | 0); }
        return true; }
      case 'tact': return act(byId(it.id), +it.r || 0);
      case 'tdel': { const t = byId(it.id); if (t) remove(t); return !!t; }
      case 'tclear': clear(); return true;
      default: return false;
    }
  }

  // toy under a screen point
  function hit(x, y) {
    let best = null, bd = 1e9;
    for (const t of list) { const c = api.screen(t.x, ground(t.x, t.z) + t.y + (t.k === 'feather' ? .05 : t.d.th * .5), t.z, {}), e = api.screen(t.x + t.d.r, ground(t.x, t.z) + t.y, t.z, {}), R = Math.max(api.coarse() ? 24 : 15, Math.abs(e.x - c.x) * 1.2), d = Math.hypot(x - c.x, y - c.y); if (d < R && d < bd) { bd = d; best = t; } }
    return best;
  }

  return {
    list, byId, create, remove, clear, act, release, kick, ring, flip, roll, update, snapshot, puppet, latest, applyIntent, hit, count,
    grab(t) { t.held = 'local'; t.on = null; t.mode = ''; t.vx = t.vz = t.vy = 0; t.pred = 0; for (const o of list) if (o.on === t.id) o.on = null; snd('toy_feather', t, .15, true); },
    cid: () => nextCid--,
    overCard, dispose() { clear(); },
  };
}
