// 3D effects: pooled particles, shards, floor rings, banner beams, floating text sprites and curved targeting arrows.
// Nothing is allocated per frame; every effect runs on the renderer clock (ms), so it can be stepped frame by frame.
import * as THREE from 'three';
import { canvas, canvasTex, rrect, rng } from './util.js';

const NP = 900, NS = 140;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
export const easeIO = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
export const easeOut = p => 1 - Math.pow(1 - p, 3);

function ringTex() {
  const c = canvas(256, 256), g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 60, 128, 128, 126);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.72, 'rgba(255,255,255,.16)'); gr.addColorStop(.9, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return canvasTex(c);
}
function beamTex() {
  const c = canvas(64, 256), g = c.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(255,255,255,0)'); v.addColorStop(.75, 'rgba(255,255,255,.55)'); v.addColorStop(1, 'rgba(255,255,255,.9)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 256); const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, 64, 256); return canvasTex(c);
}
// look of the floating chips / numbers, by the css class the classic effect used
function styleFor(cls) {
  if (/dmgtally/.test(cls)) return { bg: 'rgba(120,20,18,.92)', ring: '#ffb08a', fg: '#fff', size: 1.5, big: true };
  if (/fxs-total/.test(cls)) return { bg: /opp/.test(cls) ? 'rgba(128,34,30,.94)' : 'rgba(26,62,128,.94)', ring: /win/.test(cls) ? '#ffe28a' : '#e8d29a', fg: '#fff', size: 1.7, big: true };
  if (/fxs-badge/.test(cls)) return { bg: 'rgba(92,62,18,.95)', ring: /up/.test(cls) ? '#8dffb0' : /down/.test(cls) ? '#ff9a8a' : '#f4e0a8', fg: '#fff', size: 1.1, round: true };
  if (/\bdmg\b|dmgnum/.test(cls)) return { bare: true, fg: '#ff5a4d', edge: '#3a0402', size: 2.3 };
  if (/death/.test(cls)) return { bare: true, fg: '#d7dbe8', edge: '#11131c', size: 1.5 };
  if (/score/.test(cls)) return { bg: 'rgba(96,68,6,.92)', ring: '#ffd95a', fg: '#fff3c4', size: 1.3 };
  if (/heal|good|buff|\bup\b|might/.test(cls)) return { bg: 'rgba(14,82,48,.92)', ring: '#8dffb0', fg: '#eafff0', size: 1.05 };
  if (/down|stun/.test(cls)) return { bg: 'rgba(70,40,110,.92)', ring: '#c9a6ff', fg: '#f4ecff', size: 1.05 };
  if (/rune|draw/.test(cls)) return { bg: 'rgba(16,50,92,.92)', ring: '#8fd0ff', fg: '#eaf6ff', size: 1.05 };
  return { bg: 'rgba(12,16,30,.92)', ring: '#e8d29a', fg: '#fff', size: 1.05 };
}

export function makeFx(world) {
  const scene = new THREE.Scene(), floor = new THREE.Group(); world.add(floor);
  /* particles (billboard points, on top of the cards) */
  const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 4), pSize = new Float32Array(NP), P = [];
  for (let i = 0; i < NP; i++) P.push({ t0: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, r: 0, gg: 0, b: 0, s: 0 });
  const pg = new THREE.BufferGeometry(), aPos = new THREE.BufferAttribute(pPos, 3), aCol = new THREE.BufferAttribute(pCol, 4), aSize = new THREE.BufferAttribute(pSize, 1);
  for (const a of [aPos, aCol, aSize]) a.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('position', aPos); pg.setAttribute('col', aCol); pg.setAttribute('size', aSize);
  const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1000 } },
    vertexShader: 'attribute vec4 col; attribute float size; uniform float uPx; varying vec4 c; void main(){ c=col; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*uPx/-mv.z; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying vec4 c; void main(){ vec2 d=gl_PointCoord-.5; float r=length(d)*2.; float a=smoothstep(1.,.1,r); gl_FragColor=vec4(mix(c.rgb,vec3(1.),smoothstep(.4,0.,r)*.6), a*c.a); }' });
  const points = new THREE.Points(pg, pm); points.frustumCulled = false; points.renderOrder = 20; scene.add(points);
  let pi = 0, pLive = 0;
  function particle(t0, life, x, y, z, vx, vy, vz, g, col, size) { const p = P[pi]; pi = (pi + 1) % NP; p.t0 = t0; p.life = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.g = g; p.r = col[0] / 255; p.gg = col[1] / 255; p.b = col[2] / 255; p.s = size; }
  /* shards of a dissolving card */
  const shardGeo = new THREE.BufferGeometry(); shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, .4, .55, 0, .1, -.1, 0, -.55], 3));
  const shards = new THREE.InstancedMesh(shardGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), NS); shards.frustumCulled = false; shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shards.renderOrder = 15; scene.add(shards);
  const Sh = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), colT = new THREE.Color();
  m4.makeScale(0, 0, 0); for (let i = 0; i < NS; i++) { Sh.push({ t0: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, a: 0 }); shards.setMatrixAt(i, m4); shards.setColorAt(i, colT.setRGB(1, 1, 1)); }
  let si = 0, sLive = 0;
  const R = rng(99);
  /* floor rings (world scene: under the cards, bloomed) */
  const rTex = ringTex(), plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), rings = [];
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: rTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; m.renderOrder = 4; floor.add(m); rings.push({ m, t0: 0, life: 0, w: 1, d: 1, grow: 1, op: 1 }); }
  /* banner beams */
  const bTex = beamTex(), bGeo = new THREE.PlaneGeometry(1, 1); bGeo.translate(0, .5, 0); const beams = [];
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(bGeo, new THREE.MeshBasicMaterial({ map: bTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })); m.visible = false; m.renderOrder = 12; scene.add(m); beams.push({ m, t0: 0, life: 0, w: 1, h: 1 }); }
  /* floating text */
  const texCache = new Map();
  function textTex(text, cls) {
    const k = cls + '|' + text; let t = texCache.get(k); if (t) return t;
    const S = styleFor(cls), font = `900 72px system-ui, "Segoe UI", Roboto, sans-serif`, m = canvas(4, 4).getContext('2d'); m.font = font;
    const tw = Math.ceil(m.measureText(text).width), W = S.round ? Math.max(120, tw + 40) : tw + (S.bare ? 40 : 66), H = S.round ? 120 : 108, c = canvas(W, H), g = c.getContext('2d');
    if (!S.bare) { g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fillStyle = S.bg; rrect(g, 7, 8, W - 14, H - 20, (H - 20) / 2); g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 6; g.strokeStyle = S.ring; g.stroke(); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = S.bare ? 14 : 8; g.strokeStyle = S.edge || 'rgba(0,0,0,.6)'; g.strokeText(text, W / 2, H / 2 + 1); g.fillStyle = S.fg; g.fillText(text, W / 2, H / 2 + 1);
    t = { tex: canvasTex(c), aspect: W / H, size: S.size }; texCache.set(k, t);
    if (texCache.size > 160) { const first = texCache.keys().next().value; texCache.get(first).tex.dispose(); texCache.delete(first); }
    return t;
  }
  const sprites = [], free = [];
  function sprite() { let s = free.pop(); if (!s) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = 30; scene.add(m); s = { m }; } s.m.visible = false; return s; }
  /* arrows: a ribbon along a raised bezier with a travelling light, plus a head */
  const NA = 8, SEG = 28, arrows = [];
  const aTex = (() => { const c = canvas(128, 64), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.3, 'rgba(255,255,255,.35)'); gr.addColorStop(.5, 'rgba(255,255,255,1)'); gr.addColorStop(.7, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 64); const l = g.createLinearGradient(0, 0, 128, 0); l.addColorStop(0, 'rgba(0,0,0,.55)'); l.addColorStop(.6, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(0,0,0,.55)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = l; g.fillRect(0, 0, 128, 64); const t = canvasTex(c); t.wrapS = THREE.RepeatWrapping; return t; })();
  const headShape = new THREE.BufferGeometry(); headShape.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  for (let i = 0; i < NA; i++) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array((SEG + 1) * 6), uv = new Float32Array((SEG + 1) * 4), idx = [];
    for (let k = 0; k < SEG; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ map: aTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const ribbon = new THREE.Mesh(g, mat), head = new THREE.Mesh(headShape.clone(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
    ribbon.frustumCulled = head.frustumCulled = false; ribbon.renderOrder = 18; head.renderOrder = 19; ribbon.visible = head.visible = false; scene.add(ribbon, head); arrows.push({ ribbon, head, pos, uv });
  }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), M = new THREE.Vector3(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), side = new THREE.Vector3(), tan = new THREE.Vector3(), view = new THREE.Vector3();
  function bez(k, out) { const u = 1 - k; return out.set(u * u * A.x + 2 * u * k * M.x + k * k * B.x, u * u * A.y + 2 * u * k * M.y + k * k * B.y, u * u * A.z + 2 * u * k * M.z + k * k * B.z); }
  function setArrow(n, a, b, col, camera, t, op) {
    const ar = arrows[n]; A.copy(a); B.copy(b); M.addVectors(A, B).multiplyScalar(.5); M.y = Math.max(A.y, B.y) + .6 + A.distanceTo(B) * .22;
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG * .965; bez(u, p0); bez(Math.min(1, u + .02), p1); tan.subVectors(p1, p0); view.subVectors(camera.position, p0); side.crossVectors(tan, view).normalize().multiplyScalar(.07 + .07 * Math.sin(u * 3.14159));
      const o = k * 6; ar.pos[o] = p0.x + side.x; ar.pos[o + 1] = p0.y + side.y; ar.pos[o + 2] = p0.z + side.z; ar.pos[o + 3] = p0.x - side.x; ar.pos[o + 4] = p0.y - side.y; ar.pos[o + 5] = p0.z - side.z;
      const j = k * 4, x = u * 2.2 - t * .0013; ar.uv[j] = x; ar.uv[j + 1] = 0; ar.uv[j + 2] = x; ar.uv[j + 3] = 1;
    }
    ar.ribbon.geometry.attributes.position.needsUpdate = true; ar.ribbon.geometry.attributes.uv.needsUpdate = true;
    const hp = ar.head.geometry.attributes.position.array; bez(.9, p0); bez(1, p1); tan.subVectors(p1, p0).normalize(); view.subVectors(camera.position, p1); side.crossVectors(tan, view).normalize();
    hp[0] = p1.x + tan.x * .06; hp[1] = p1.y + tan.y * .06; hp[2] = p1.z + tan.z * .06; hp[3] = p1.x - tan.x * .42 + side.x * .24; hp[4] = p1.y - tan.y * .42 + side.y * .24; hp[5] = p1.z - tan.z * .42 + side.z * .24; hp[6] = p1.x - tan.x * .42 - side.x * .24; hp[7] = p1.y - tan.y * .42 - side.y * .24; hp[8] = p1.z - tan.z * .42 - side.z * .24; ar.head.geometry.attributes.position.needsUpdate = true;
    ar.ribbon.material.color.setRGB(col[0] / 255, col[1] / 255, col[2] / 255); ar.head.material.color.setRGB(Math.min(1, col[0] / 255 + .25), Math.min(1, col[1] / 255 + .25), Math.min(1, col[2] / 255 + .25));
    ar.ribbon.material.opacity = op; ar.head.material.opacity = op; ar.ribbon.visible = ar.head.visible = op > .02;
  }

  const api = {
    scene, floor,
    particle,
    // a burst of sparks around a point; rise > 0 sends them upwards instead of outwards
    burst(t0, x, y, z, col, n, o) {
      const sp = (o && o.speed) || 2.2, size = (o && o.size) || .13, life = (o && o.life) || 560, rise = o && o.rise;
      for (let i = 0; i < n; i++) { const a = R() * 6.283, r = R();
        if (rise) particle(t0 + R() * 260, life * (.7 + R() * .6), x + (R() - .5) * (o.w || 1), y + R() * .2, z + (R() - .5) * (o.d || 1), (R() - .5) * .2, .8 + R() * 1.1, -.1, -.2, col, size * (.6 + R()));
        else particle(t0, life * (.6 + R() * .7), x, y, z, Math.cos(a) * sp * (.3 + r), R() * sp * .7, Math.sin(a) * sp * (.3 + r) * .7, 3.2, col, size * (.6 + R() * .9)); }
    },
    shatter(t0, x, y, z, col, w, d, n) {
      for (let i = 0; i < n; i++) { const p = Sh[si]; const ox = (R() - .5) * w, oz = (R() - .5) * d; p.t0 = t0 + R() * 120; p.life = 560 + R() * 380; p.x = x + ox; p.y = y + .1; p.z = z + oz; p.vx = ox * 2.2 + (R() - .5); p.vy = 1.2 + R() * 2.2; p.vz = oz * 1.6 + (R() - .5); p.s = .1 + R() * .16; p.a = R() * 6.283;
        const k = .45 + R() * .75; shards.setColorAt(si, colT.setRGB(Math.min(1, col[0] / 255 * k + .12), Math.min(1, col[1] / 255 * k + .12), Math.min(1, col[2] / 255 * k + .12))); si = (si + 1) % NS; }
      shards.instanceColor.needsUpdate = true;
    },
    ring(t0, x, y, z, col, w, d, o) {
      let r = rings[0]; for (const c of rings) { if (!c.m.visible && c.life === 0) { r = c; break; } if (c.t0 < r.t0) r = c; }
      r.t0 = t0; r.life = (o && o.life) || 520; r.w = w; r.d = d; r.grow = o && o.grow != null ? o.grow : 1.1; r.op = (o && o.op) || .9; r.m.position.set(x, y, z); r.m.material.color.setRGB(col[0] / 255, col[1] / 255, col[2] / 255); r.m.visible = false;
    },
    beam(t0, x, z, col, w, h, life) { let b = beams[0]; for (const c of beams) { if (c.life === 0) { b = c; break; } if (c.t0 < b.t0) b = c; } b.t0 = t0; b.life = life || 1100; b.w = w; b.h = h; b.m.position.set(x, .06, z); b.m.material.color.setRGB(col[0] / 255, col[1] / 255, col[2] / 255); },
    // floating text that follows a path of keys [{k (0..1), x, y, z, sc, op}] ; unit = world size of one text line at the path
    text(t0, dur, text, cls, keys, unit) {
      const s = sprite(), h = { s, t0, dur, keys, unit, cls, text: String(text), dead: false, pop: 0 };
      const T = textTex(h.text, cls); s.m.material.map = T.tex; s.m.material.needsUpdate = true; h.T = T; sprites.push(h);
      return { set(value, now) { const n = textTex(String(value), h.cls); h.text = String(value); h.T = n; h.s.m.material.map = n.tex; h.pop = now; }, cls(c) { h.cls = c; this.set(h.text, h.pop); }, close(t) { h.dur = Math.max(1, t - h.t0); }, get sprite() { return h.s.m; } };
    },
    setArrow, arrowCount: NA,
    // compile every effect's shader now, not in the middle of the first card play (all pools shown once to `compile`)
    warm(compile) {
      const s = sprite(); s.m.material.map = textTex('0', 'dmg').tex; const all = [points, shards, s.m, ...rings.map(r => r.m), ...beams.map(b => b.m), ...arrows.flatMap(a => [a.ribbon, a.head])];
      for (const b of beams) b.m.material.map = bTex;
      const was = all.map(o => o.visible); all.forEach(o => { o.visible = true; }); compile(); all.forEach((o, i) => { o.visible = was[i]; }); free.push(s);
    },
    hideArrows(from) { for (let i = from; i < NA; i++) arrows[i].ribbon.visible = arrows[i].head.visible = false; },
    setPx(v) { pm.uniforms.uPx.value = v; },
    get busy() { return pLive + sLive + sprites.length; },
    clear() { for (const p of P) p.life = 0; for (const p of Sh) p.life = 0; for (const s of sprites) { s.s.m.visible = false; free.push(s.s); } sprites.length = 0; for (const r of rings) { r.life = 0; r.m.visible = false; } for (const b of beams) { b.life = 0; b.m.visible = false; } api.hideArrows(0); },
    update(now, dt, camera) {
      let live = 0;
      for (let i = 0; i < NP; i++) {
        const p = P[i]; if (!p.life) { pSize[i] = 0; continue; }
        const age = now - p.t0; if (age < 0) { pSize[i] = 0; live++; continue; }
        if (age >= p.life) { p.life = 0; pSize[i] = 0; continue; }
        const s = age / 1000, k = 1 - age / p.life; live++;
        pPos[i * 3] = p.x + p.vx * s * (1 - s * .35); pPos[i * 3 + 1] = Math.max(.05, p.y + p.vy * s - p.g * s * s * .5); pPos[i * 3 + 2] = p.z + p.vz * s * (1 - s * .35);
        pCol[i * 4] = p.r; pCol[i * 4 + 1] = p.gg; pCol[i * 4 + 2] = p.b; pCol[i * 4 + 3] = Math.min(1, k * 1.6); pSize[i] = p.s * (.45 + k * .8);
      }
      if (live || pLive) aPos.needsUpdate = aCol.needsUpdate = aSize.needsUpdate = true; pLive = live; points.visible = live > 0;
      let sl = 0;
      for (let i = 0; i < NS; i++) {
        const p = Sh[i]; if (!p.life) continue; const age = now - p.t0; let k = 0; if (age >= 0) k = 1 - age / p.life;
        if (k <= 0) { if (age >= 0) p.life = 0; else sl++; m4.makeScale(0, 0, 0); shards.setMatrixAt(i, m4); continue; }
        sl++; const s = age / 1000; v.set(p.x + p.vx * s, Math.max(.06, p.y + p.vy * s - 4.6 * s * s), p.z + p.vz * s); eu.set(p.a + s * 7, p.a * 2 + s * 5, s * 3); q.setFromEuler(eu); sc.setScalar(p.s * (.3 + k * .9)); m4.compose(v, q, sc); shards.setMatrixAt(i, m4);
      }
      if (sl || sLive) shards.instanceMatrix.needsUpdate = true; sLive = sl; shards.visible = sl > 0;
      for (const r of rings) { if (!r.life) continue; const age = now - r.t0; if (age < 0) continue; const k = age / r.life; if (k >= 1) { r.life = 0; r.m.visible = false; continue; } const g = .45 + easeOut(k) * r.grow; r.m.visible = true; r.m.scale.set(r.w * g, 1, r.d * g); r.m.material.opacity = r.op * (1 - k); }
      for (const b of beams) { if (!b.life) continue; const age = now - b.t0; if (age < 0) { b.m.visible = false; continue; } const k = age / b.life; if (k >= 1) { b.life = 0; b.m.visible = false; continue; } b.m.visible = true; b.m.scale.set(b.w * (.35 + easeOut(clamp01(k * 3)) * .65), b.h * easeOut(clamp01(k * 2.5)), 1); b.m.material.opacity = .75 * Math.sin(Math.PI * clamp01(k * .9 + .1)); }
      for (let i = sprites.length - 1; i >= 0; i--) {
        const h = sprites[i], age = now - h.t0, m = h.s.m;
        if (age >= h.dur) { m.visible = false; free.push(h.s); sprites.splice(i, 1); continue; }
        if (age < 0) { m.visible = false; continue; }
        const k = age / h.dur, K = h.keys; let j = 0; while (j < K.length - 2 && K[j + 1].k < k) j++;
        const a = K[j], b = K[j + 1] || a, u = b.k > a.k ? easeIO(clamp01((k - a.k) / (b.k - a.k))) : 1;
        m.position.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
        const pop = h.pop && now - h.pop < 180 ? 1 + .4 * (1 - (now - h.pop) / 180) : 1, sz = h.unit * h.T.size * (a.sc + (b.sc - a.sc) * u) * pop;
        m.scale.set(sz * h.T.aspect, sz, 1); m.material.opacity = (a.op + (b.op - a.op) * u) * Math.min(1, (h.dur - age) / 120); m.visible = true;
      }
    },
  };
  return api;
}
