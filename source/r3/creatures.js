// R3 creatures: original animals living in the landscape around the arena. Behaviour, path finding that keeps clear of
// every card slot, reactions to the game, petting / snacks / ball, and the same presence sync format as src/critters.js +
// src/toys.js, so Classic and R3 clients can play together. The renderer stays read-only: nothing here touches game state.
import * as THREE from 'three';
import { HALF_W, HALF_D } from './arena.js';
import { heightAt } from './env.js';
import { canvas, canvasTex, clamp, rng } from './util.js';
import { buildCreature, BIOME_KINDS, NAMES } from './creatures.models.js';
import { animate, makePose } from './creatures.anim.js';
import { makeAmbient } from './creatures.ambient.js';

// message vocabulary shared with src/toys.js
const ST = ['idle', 'walk', 'sleep', 'hop', 'cheer', 'happy', 'giggle', 'shy', 'stare', 'notice', 'sad', 'pet', 'held', 'fly', 'dizzy', 'eatgo', 'eat', 'hidego', 'hide', 'tocuddle', 'cuddle', 'sniffo', 'follow', 'play', 'fleeplay', 'orbit', 'shoo', 'pop', 'toygo', 'toyplay', 'toysit', 'tumble', 'curs'];
const SK = ['cookie', 'berry', 'star'], BALL = 3;
// world rectangle used for the normalised 0..1 table coordinates (symmetric: the guest sees it point-mirrored)
export const BND = { x0: -12.6, x1: 12.6, z0: -7.6, z1: 7.6 };
const CELL = .35, NX = Math.ceil((BND.x1 - BND.x0) / CELL), NZ = Math.ceil((BND.z1 - BND.z0) / CELL), NC = NX * NZ;
const ANCHORS = [[-9.9, 4.6], [9.9, 4.4], [-10, -1.5], [10, -3], [-6.5, -5.8], [6.5, -5.8]];
const onArena = (x, z) => Math.abs(x) < HALF_W + .25 && Math.abs(z) < HALF_D + .25;
const now = () => Date.now();
const rand = (a, b) => a + Math.random() * (b - a);
const angle = d => Math.atan2(Math.sin(d), Math.cos(d));

export function makeCreatures(ctx, hooks) {
  const group = new THREE.Group(), R = rng(41);
  const look = { rim: { value: new THREE.Color('#a8c0ff') }, self: { value: 0 } };
  const cr = [], snacks = [], cache = new Map();
  const ambient = makeAmbient(group);
  let biome = '', accent = '', tier = -1, envGroup = null, simT = 0, lastAct = 0, ballo = null, seed = 1, role = 'solo', seq = 0, snId = 0, cidSeq = -1, spotT = 0, camKey = '', fitKey = '', obstacles = [], obstacleN = 0;
  const staticCost = new Uint8Array(NC), cardBlock = new Uint8Array(NC), spots = new Int32Array(NC);
  let nSpots = 0;
  const intentCbs = [], localCbs = [], snaps = [];
  const stats = { pets: 0, fed: 0, cheers: 0, flinches: 0, curious: 0, intents: 0, applied: 0 };
  const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  /* ---------- ground and grid ---------- */
  const ground = (x, z) => Math.abs(x) < HALF_W && Math.abs(z) < HALF_D ? .01 : onArena(x, z) ? .04 : heightAt(biome, x, z);
  const cellOf = (x, z) => clamp((x - BND.x0) / CELL | 0, 0, NX - 1) + NX * clamp((z - BND.z0) / CELL | 0, 0, NZ - 1);
  const cellX = i => BND.x0 + (i % NX + .5) * CELL, cellZ = i => BND.z0 + ((i / NX | 0) + .5) * CELL;
  const walkable = i => staticCost[i] < 255 && !cardBlock[i];
  const free = (x, z) => x > BND.x0 && x < BND.x1 && z > BND.z0 && z < BND.z1 && walkable(cellOf(x, z));
  function buildStatic() {
    obstacles = [[-HALF_W - .6, -HALF_D - .6, 1.05], [HALF_W + .6, -HALF_D - .6, 1.05], [-HALF_W - .5, HALF_D + .5, .5], [HALF_W + .5, HALF_D + .5, .5]];
    // rocks and trees of the landscape (read from the instanced meshes), rune stones and ruin pillars
    if (envGroup) { const m4 = new THREE.Matrix4(); envGroup.traverse(o => { if (!o.isInstancedMesh || !o.geometry.boundingSphere && (o.geometry.computeBoundingSphere(), false)) return; const r = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 1; if (o.count > 700 || r < .25) return;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); const e = m4.elements, s = Math.hypot(e[0], e[1], e[2]), x = e[12], z = e[14]; if (Math.abs(x) > 14 || Math.abs(z) > 9) continue; const rr = r > 1.1 ? .35 * s : .55 * s; if (rr > .24) obstacles.push([x, z, rr]); } }); }
    if (biome === 'highland') obstacles.push([-11.2, -7.4, .7], [11.2, -7.4, .7], [-11.6, 7.2, .7], [11.6, 7.2, .7], [-13, 1, .7], [13, 1, .7], [0, -10, .7]);
    obstacleN = obstacles.length;
    for (let i = 0; i < NC; i++) {
      const x = cellX(i), z = cellZ(i); let c = 1;
      if (onArena(x, z)) c = 6;                                     // on the board only when there is something to fetch
      else { const h = heightAt(biome, x, z); if (h < -1.9 || h > 1.5) c = 255; else if (Math.abs(heightAt(biome, x + .35, z) - h) + Math.abs(heightAt(biome, x, z + .35) - h) > .55) c = 255;
        if (c < 255) for (const o of obstacles) if ((x - o[0]) ** 2 + (z - o[1]) ** 2 < (o[2] + .22) ** 2) { c = 255; break; } }
      staticCost[i] = c;
    }
  }
  // rectangles of everything that occupies a slot on the board
  let cardRects = [];
  function buildCards(lay) {
    cardRects = [];
    for (const it of lay.items) {
      const e = ctx.cards.entries.get(it.key), land = e && e.land; let w = (land ? 1.4 : 1) * it.s, h = (land ? 1 : 1.4) * it.s;
      if (Math.abs(it.rot || 0) > .5) { const q = w; w = h; h = q; }
      cardRects.push([it.x, it.z, w / 2, h / 2]);
    }
    cardBlock.fill(0); const pad = .34;
    for (const r of cardRects) { const a = cellOf(r[0] - r[2] - pad, r[1] - r[3] - pad), b = cellOf(r[0] + r[2] + pad, r[1] + r[3] + pad);
      for (let k = a / NX | 0; k <= (b / NX | 0); k++) for (let j = a % NX; j <= b % NX; j++) { const i = j + NX * k; if (Math.abs(cellX(i) - r[0]) < r[2] + pad && Math.abs(cellZ(i) - r[1]) < r[3] + pad) cardBlock[i] = 1; } }
  }
  function nearestFree(x, z, maxR = 40) {
    const c = cellOf(x, z), cx = c % NX, cz = c / NX | 0; if (walkable(c)) return c;
    for (let r = 1; r < maxR; r++) { let best = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { if (Math.max(Math.abs(j), Math.abs(k)) !== r) continue; const a = cx + j, b = cz + k; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const i = a + NX * b; if (!walkable(i)) continue; const d = j * j + k * k; if (d < bd) { bd = d; best = i; } } if (best >= 0) return best; }
    return c;
  }

  /* ---------- visible perches around the board ---------- */
  function screen(x, y, z, o) { V.set(x, y, z).project(ctx.camera); o.x = (V.x + 1) / 2 * ctx.w; o.y = (1 - V.y) / 2 * ctx.h; return o; }
  const sa = { x: 0, y: 0 }, sb = { x: 0, y: 0 };
  function visible(x, z, deep) {
    const g = ground(x, z); screen(x, g + .25, z, sa); screen(x, g + .95, z, sb);
    if (sa.x < 52 || sa.x > ctx.w - 52 || sb.y < 50 || sa.y > ctx.h - 8) return false;
    if (!deep) return true;
    // not covered by the hand (which grows and shrinks) or by buttons and panels
    if (sa.y > ctx.safeBottom - 4 && Math.abs(sa.x - ctx.w / 2) < ctx.w * .29) return false;
    const w = Math.min(46, ctx.w * .03);
    for (const p of [sa, sb]) for (const dx of [-w, 0, w]) { const el = document.elementFromPoint(p.x + dx, p.y); if (el && el.closest && el.closest('.hand-me, button, .action, .evbar, .r3-tray, header, .chainbox')) return false; }
    return true;
  }
  function buildSpots() {
    nSpots = 0; if (!ctx.w) return;
    for (let k = 1; k < NZ - 1; k += 2) for (let j = 1; j < NX - 1; j += 2) { const i = j + NX * k; if (staticCost[i] !== 1 || cardBlock[i]) continue; const x = cellX(i), z = cellZ(i); if (visible(x, z, true)) spots[nSpots++] = i; }
    if (!nSpots) for (let k = 1; k < NZ - 1; k += 2) for (let j = 1; j < NX - 1; j += 2) { const i = j + NX * k; if (staticCost[i] === 1 && !cardBlock[i] && visible(cellX(i), cellZ(i), false)) spots[nSpots++] = i; }
    // homes: distinct perches, the player's side first
    const used = [];
    cr.forEach((c, n) => {
      const a = ANCHORS[(n + (c.flip || 0)) % ANCHORS.length]; let best = -1, bd = 1e9;
      for (let s = 0; s < nSpots; s++) { const i = spots[s], x = cellX(i), z = cellZ(i); let d = (x - a[0]) ** 2 + (z - a[1]) ** 2 * 1.5; for (const u of used) { const q = (x - u[0]) ** 2 + (z - u[1]) ** 2; if (q < 7) d += (7 - q) * 9; } if (d < bd) { bd = d; best = i; } }
      if (best < 0) best = nearestFree(a[0], a[1]);
      c.hx = cellX(best); c.hz = cellZ(best); used.push([c.hx, c.hz]);
      // a new creature (or a new landscape) starts on its perch; one stranded out of sight walks back
      if (c.fresh) { c.x = c.hx; c.z = c.hz; c.gy = ground(c.x, c.z); c.tx = c.x; c.tz = c.z; c.yaw = Math.atan2(-c.x, 8 - c.z); c.fresh = false; }
      else if (role !== 'guest' && c.st === 'idle' && !visible(c.x, c.z, false) && route(c, c.hx, c.hz)) setSt(c, 'walk', 12);
    });
  }
  function wanderSpot(c) {
    for (let t = 0; t < 24 && nSpots; t++) { const i = spots[Math.random() * nSpots | 0], x = cellX(i), z = cellZ(i), d = (x - c.hx) ** 2 + (z - c.hz) ** 2; if (d < (t < 18 ? 7 : 40) && !cardBlock[i] && !crowded(c, x, z)) return i; }
    return -1;
  }
  const crowded = (me, x, z) => { for (const o of cr) if (o !== me && (o.tx - x) ** 2 + (o.tz - z) ** 2 < 1.4) return true; return false; };

  /* ---------- A* with string pulling ---------- */
  const gS = new Float32Array(NC), from = new Int32Array(NC), mark = new Uint32Array(NC), done = new Uint32Array(NC), heap = new Int32Array(NC * 8), pri = new Float32Array(NC * 8); let stamp = 0, hn = 0;
  function push(i, p) { let k = hn++; while (k > 0) { const m = (k - 1) >> 1; if (pri[m] <= p) break; heap[k] = heap[m]; pri[k] = pri[m]; k = m; } heap[k] = i; pri[k] = p; }
  function pop() { const r = heap[0], i = heap[--hn], p = pri[hn]; let k = 0; for (;;) { let a = 2 * k + 1; if (a >= hn) break; if (a + 1 < hn && pri[a + 1] < pri[a]) a++; if (pri[a] >= p) break; heap[k] = heap[a]; pri[k] = pri[a]; k = a; } heap[k] = i; pri[k] = p; return r; }
  const DIR = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];
  const tmpPath = new Int32Array(NC);
  function sight(a, b) { const ax = cellX(a), az = cellZ(a), bx = cellX(b), bz = cellZ(b), n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * .6)), lim = Math.max(staticCost[a], staticCost[b]); for (let s = 1; s < n; s++) { const i = cellOf(ax + (bx - ax) * s / n, az + (bz - az) * s / n); if (!walkable(i) || staticCost[i] > lim) return false; } return true; }
  function route(c, tx, tz) {
    const start = nearestFree(c.x, c.z), goal = nearestFree(tx, tz); stamp++; hn = 0; gS[start] = 0; mark[start] = stamp; from[start] = -1; push(start, 0);
    let found = start === goal, guard = 0;
    while (hn && !found && guard++ < NC * 2) { const i = pop(); if (done[i] === stamp) continue; done[i] = stamp; if (i === goal) { found = true; break; } const x = i % NX, z = i / NX | 0;
      for (let d = 0; d < 16; d += 2) { const a = x + DIR[d], b = z + DIR[d + 1]; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const j = a + NX * b; if (!walkable(j) || done[j] === stamp) continue; if (d >= 8 && (!walkable(a + NX * z) || !walkable(x + NX * b))) continue;
        const g = gS[i] + (d >= 8 ? 1.414 : 1) * staticCost[j]; if (mark[j] !== stamp || g < gS[j]) { mark[j] = stamp; gS[j] = g; from[j] = i; push(j, g + Math.hypot(a - goal % NX, b - (goal / NX | 0))); } } }
    c.pn = 0; c.pi = 0; if (!found) return false;
    let n = 0; for (let i = goal; i >= 0 && n < NC; i = from[i]) tmpPath[n++] = i;
    for (let k = n - 1; k > 0;) { let m = 0; while (m < k - 1 && !sight(tmpPath[k], tmpPath[m])) m += Math.max(1, (k - m) >> 3); if (m >= k) m = k - 1; if (c.pn < c.path.length - 1) c.path[c.pn++] = tmpPath[m]; k = m; }
    c.tx = cellX(goal); c.tz = cellZ(goal); return c.pn > 0;
  }

  /* ---------- effects ---------- */
  const glyph = (draw) => { const cv = canvas(64, 64), g = cv.getContext('2d'); g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g); return canvasTex(cv); };
  const letter = (ch, col, px = 46) => glyph(g => { g.font = `900 ${px}px system-ui,sans-serif`; g.lineWidth = 9; g.strokeStyle = 'rgba(20,10,30,.8)'; g.strokeText(ch, 32, 34); g.fillStyle = col; g.fillText(ch, 32, 34); });
  const heartTex = glyph(g => { g.beginPath(); g.moveTo(32, 54); g.bezierCurveTo(2, 34, 6, 8, 20, 9); g.bezierCurveTo(27, 9, 31, 15, 32, 19); g.bezierCurveTo(33, 15, 37, 9, 44, 9); g.bezierCurveTo(58, 8, 62, 34, 32, 54); g.fillStyle = '#ff5c8a'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.fill(); g.stroke(); });
  const FXT = { heart: heartTex, z: letter('z', '#cfe4ff'), '?': letter('?', '#ffe27a'), '!': letter('!', '#ffb35a'), note: letter('\u266a', '#a8ffd8') };
  const pool = []; for (let i = 0; i < 28; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); s.visible = false; s.renderOrder = 25; ctx.parts.scene.add(s); pool.push({ s, t: 0, life: 0, vx: 0, vy: 0, size: .3 }); }
  let pi = 0;
  function emote(kind, x, y, z, size = .32, life = 1.3) { const p = pool[pi]; pi = (pi + 1) % pool.length; p.s.material.map = FXT[kind]; p.s.material.needsUpdate = true; p.s.position.set(x + rand(-.2, .2), y, z); p.t = 0; p.life = life * rand(.85, 1.15); p.vx = rand(-.18, .18); p.vy = rand(.45, .75); p.size = size; p.s.visible = true; p.s.scale.setScalar(.01); }
  const head = c => c.gy + c.y + c.rig.height * c.scale;
  function hearts(c, n = 5) { for (let i = 0; i < n; i++) emote('heart', c.x, head(c) - .15 + rand(-.1, .25), c.z, rand(.24, .38)); ctx.parts.burst(hooks.now(), c.x, head(c) - .3, c.z, [255, 150, 190], 10, { speed: 1.1, size: .1 }); }
  function sound(name, c, intensity = .5, pitch) { try { const A = RB.Audio; if (A && A.play) A.play(name, { intensity, pan: c ? clamp(c.x / 14, -.8, .8) : 0, pitch }); } catch (e) { /* sound is optional */ } }

  /* ---------- creatures ---------- */
  const critApi = () => window.RB && RB.Critters;
  const classicId = i => { try { return critApi().roster(seed)[i % 3].kind + i; } catch (e) { return 'r3' + i; } };
  const enabled = () => { const a = critApi(); return !a || a.on !== false; };
  function wantKinds() {
    if (!enabled() || !biome) return [];
    const k = BIOME_KINDS[biome], extra = BIOME_KINDS[accent && accent !== biome ? accent : biome === 'valley' ? 'highland' : 'valley'];
    const small = matchMedia('(pointer: coarse)').matches;
    return (tier === 2 ? [[k[0]], [k[1]], [extra[0]], [k[0], 1]] : tier === 1 ? [[k[0]], [k[1]], [extra[1]]].slice(0, small ? 2 : 3) : [[k[0]], [k[1]]]);
  }
  function spawn() {
    const want = wantKinds(), key = tier + '|' + want.map(w => w[0] + (w[1] || '')).join();
    if (key === fitKey) return; fitKey = key;
    for (const c of cr) { group.remove(c.holder); } cr.length = 0;
    want.forEach(([kind, alt], i) => {
      const ck = kind + '|' + (alt || 0) + '|' + tier; let rig = cache.get(ck); if (!rig) { rig = buildCreature(kind, tier, look, alt); rig.seedPos = rig.root.position.clone(); cache.set(ck, rig); }
      const holder = new THREE.Group(), shadow = new THREE.Mesh(shadowGeo, shadowMat); holder.add(rig.root); holder.add(shadow); shadow.renderOrder = 3; group.add(holder);
      const scale = (matchMedia('(pointer: coarse)').matches ? 1.45 : 1.38) * (alt ? .82 : 1);
      rig.root.scale.setScalar(scale);
      const a = ANCHORS[i % ANCHORS.length], at = nearestFree(a[0], a[1]), pose = makePose(); pose.seed = i * 2.17;
      cr.push({ i, kind, alt: alt || 0, rig, holder, shadow, scale, pose, id: classicId(i), name: NAMES[kind], x: cellX(at), z: cellZ(at), y: 0, gy: 0, vy: 0, yaw: Math.atan2(-cellX(at), -cellZ(at) + 6), st: 'idle', t: 1 + i * .7, tx: cellX(at), tz: cellZ(at), hx: a[0], hz: a[1], path: new Int32Array(64), pn: 0, pi: 0, lookX: 0, lookZ: 8, lkT: 0, vxz: 0, vzz: 0, stepT: 0, petUntil: 0, taps: 0, tapT: 0, snack: null, emT: 0, jx: 0, jz: 0, jt: 1, jx0: 0, jz0: 0, fresh: true });
    });
    spotT = 0;
  }
  const shadowTex = (() => { const cv = canvas(64, 64), g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return canvasTex(cv); })();
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

  function setSt(c, st, t = 0) { if (c.st !== st) { c.pose.cT = 0; c.emT = 0; } c.st = st; c.t = t; if (st !== 'walk' && st !== 'eatgo') { c.pn = 0; } }
  const wake = c => { if (c.st === 'sleep') { setSt(c, 'idle', 1); c.pose.sqv += 1.5; } };
  const wakeAll = () => { for (const c of cr) wake(c); };
  const lookAt = (c, x, z, dur = 2) => { c.lookX = x; c.lookZ = z; c.lkT = dur; };
  const busy = c => c.st === 'eat' || c.st === 'eatgo' || c.st === 'notice' || c.st === 'pet' || c.st === 'hop';
  function cheer(c, delay) { if (busy(c)) return; setSt(c, 'cheer', 1.5 + delay); c.noSnd = delay; }
  // jump clear when a card is put where a creature stands
  function flee(c) { const i = nearestFree(c.x, c.z); c.jx0 = c.x; c.jz0 = c.z; c.jx = cellX(i); c.jz = cellZ(i); c.jt = 0; setSt(c, 'hop', .42); }

  function walk(c, dt, mul) {
    if (c.pi >= c.pn) return true;
    const w = c.path[c.pi]; if (cardBlock[w]) { route(c, c.tx, c.tz); return false; }
    const wx = cellX(w), wz = cellZ(w), dx = wx - c.x, dz = wz - c.z, d = Math.hypot(dx, dz);
    const hop = c.rig.walk === 'hop', u = (c.pose.ph % 6.283) / 6.283;
    const face = c.rig.walk === 'scuttle' ? Math.atan2(dx, dz) + (angle(Math.atan2(dx, dz) + 1.5708 - c.yaw) < angle(Math.atan2(dx, dz) - 1.5708 - c.yaw) ? 1.5708 : -1.5708) : Math.atan2(dx, dz);
    const turn = angle(face - c.yaw), step = clamp(turn, -dt * 7, dt * 7); c.yaw += step; c.pose.turn = turn;
    const spd = c.rig.speed * mul * (hop ? (u > .22 ? 1.35 : .1) : 1) * (Math.abs(turn) > 1.4 ? .35 : 1);
    const m = Math.min(d, spd * dt); if (d > 1e-4) { c.x += dx / d * m; c.z += dz / d * m; }
    c.pose.speed = c.rig.speed * mul;
    if (d - m < .06) c.pi++;
    return c.pi >= c.pn;
  }

  function think(c, dt) {
    const idleFor = simT - lastAct;
    c.pose.speed = 0; c.pose.turn = 0;
    if (c.st !== 'hop' && !free(c.x, c.z) && cardBlock[cellOf(c.x, c.z)]) flee(c);
    switch (c.st) {
      case 'idle': {
        c.t -= dt;
        if (idleFor > 45 + c.i * 4) { setSt(c, 'sleep'); break; }
        if (c.t <= 0) {
          if (ballo && !ballo.held && Math.hypot(ballo.vx, ballo.vz) < 2 && Math.random() < .45 && route(c, ballo.x, ballo.z)) { setSt(c, 'walk', 8); c.toy = 1; break; }
          const i = wanderSpot(c); c.t = rand(2.5, 7);
          if (i >= 0 && Math.random() < .65 && route(c, cellX(i), cellZ(i))) setSt(c, 'walk', 9);
          else { if (Math.random() < .25) { lookAt(c, c.x + rand(-4, 4), c.z + rand(-1, 4), 1.6); } if (Math.random() < .07) sound(c.rig.voice, c, .2); }
        }
        break;
      }
      case 'walk': { c.t -= dt; const arrived = walk(c, dt, c.hurry || 1); if (c.toy && ballo && Math.hypot(ballo.x - c.x, ballo.z - c.z) < .75) { kick(ballo.x - c.x, ballo.z - c.z, rand(2.5, 4)); c.toy = 0; c.pose.sqv += 2.5; sound(c.rig.voice, c, .35); setSt(c, 'happy', .8); break; } if (arrived || c.t <= 0) { c.hurry = 0; c.toy = 0; setSt(c, 'idle', rand(1.5, 4)); } break; }
      case 'cheer': { c.t -= dt; if (c.noSnd > 0) { c.noSnd -= dt; if (c.noSnd <= 0) { sound(c.rig.voice, c, .4); ctx.parts.burst(hooks.now(), c.x, head(c) - .2, c.z, [255, 216, 120], 14, { speed: 1.4, size: .11 }); } } if (c.t <= 0) setSt(c, 'idle', rand(1, 3)); break; }
      case 'stare': case 'notice': case 'sad': case 'happy': {
        c.t -= dt; if (c.t <= 0) { if (c.st === 'notice' && c.snack && c.snack.bites > 0 && route(c, c.snack.x, c.snack.z)) { setSt(c, 'eatgo', 9); } else setSt(c, 'idle', rand(1, 3)); } break;
      }
      case 'pet': { c.t -= dt; c.emT -= dt; if (c.emT <= 0) { c.emT = .45; emote('heart', c.x, head(c) - .05, c.z, .26); } if (c.t <= 0) setSt(c, 'idle', 2); break; }
      case 'eatgo': {
        const s = c.snack; c.t -= dt; if (!s || s.bites <= 0) { c.snack = null; setSt(c, 'idle', 1); break; }
        const arrived = walk(c, dt, 1.9), d = Math.hypot(s.x - c.x, s.z - c.z);
        if (d < .62 || (arrived && d < 1.4)) { setSt(c, 'eat'); c.bite = .35; } else if (arrived || c.t <= 0) { c.snack = null; setSt(c, 'stare', 1.5); }
        break;
      }
      case 'eat': {
        const s = c.snack; if (!s || s.bites <= 0) { c.snack = null; hearts(c, 3); sound('critter_love', c, .45); setSt(c, 'happy', 1.4); break; }
        lookAt(c, s.x, s.z, .3); c.yaw += angle(Math.atan2(s.x - c.x, s.z - c.z) - c.yaw) * Math.min(1, dt * 8); c.bite -= dt;
        if (c.bite <= 0) { c.bite = .55; s.bites--; stats.fed++; sound('critter_munch', c, .5); ctx.parts.burst(hooks.now(), s.x, s.y + .2, s.z, SNACK_COL[s.k], 9, { speed: 1, size: .09 }); if (s.bites <= 0) { c.pose.sqv += 2; } }
        break;
      }
      case 'sleep': { c.emT -= dt; if (c.emT <= 0) { c.emT = 1.3; emote('z', c.x + .25, head(c) - .2, c.z, .24, 2.2); } if (idleFor < 1) wake(c); break; }
      case 'hop': { c.jt = Math.min(1, c.jt + dt / .42); c.x = c.jx0 + (c.jx - c.jx0) * c.jt; c.z = c.jz0 + (c.jz - c.jz0) * c.jt; if (c.jt >= 1) setSt(c, 'stare', .8); break; }
      default: setSt(c, 'idle', 1);
    }
  }

  function place(c, dt) {
    const rig = c.rig, p = c.pose; p.st = c.st;
    // where to look: a point of interest, else the camera (the player)
    let lx = ctx.camera.position.x, lz = ctx.camera.position.z; if (c.lkT > 0) { c.lkT -= dt; lx = c.lookX; lz = c.lookZ; }
    const rel = angle(Math.atan2(lx - c.x, lz - c.z) - c.yaw);
    p.lookT = clamp(rel, -.9, .9); p.pitchT = c.lkT > 0 ? .05 : -.16;
    // resting creatures turn their body towards the player / point of interest
    if (c.st !== 'walk' && c.st !== 'eatgo' && c.st !== 'sleep' && c.st !== 'eat' && c.st !== 'hop' && role !== 'guest') { if (Math.abs(rel) > .55) { const s = clamp(rel, -dt * 2.6, dt * 2.6); c.yaw += s; p.turn = s * 20; } }
    const lift = animate(rig, p, dt, simT) + (c.st === 'hop' ? Math.sin(c.jt * Math.PI) * .9 : 0);
    const gy = ground(c.x, c.z); c.gy += (gy - c.gy) * Math.min(1, dt * 14); if (dt >= .5) c.gy = gy;
    c.holder.position.set(c.x, c.gy, c.z); rig.root.position.y = (lift + c.y) * c.scale; rig.root.rotation.y = c.yaw;
    // plant the feet on sloped ground
    if (rig.walk !== 'float') { const s = Math.sin(c.yaw) * c.scale, co = Math.cos(c.yaw) * c.scale; for (let i = 0; i < rig.legs.length; i++) { const l = rig.legs[i], x = c.x + l.x * co + l.z * s, z = c.z - l.x * s + l.z * co; l.ground = clamp((ground(x, z) - gy) / c.scale, -.09, .09); } }
    const r = rig.radius * 2.1 * c.scale * (1 - Math.min(.45, lift * .6)); c.shadow.position.y = .03; c.shadow.scale.set(r, 1, r);
    if (c.st === 'walk' || c.st === 'eatgo') { c.stepT -= dt; if (c.stepT <= 0 && rig.walk !== 'float') { c.stepT = rig.walk === 'hop' ? .8 : .36; sound('critter_pad', c, .1); } }
  }

  /* ---------- snacks and ball ---------- */
  const SNACK_COL = { cookie: [220, 160, 80], berry: [240, 70, 100], star: [255, 220, 90] };
  const std = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .6, emissive: color, emissiveIntensity: .18 }, o));
  const geoCookie = new THREE.CylinderGeometry(.27, .29, .11, 18), geoChip = new THREE.SphereGeometry(.05, 8, 6), geoBerry = new THREE.SphereGeometry(.15, 16, 12), geoLeaf = new THREE.SphereGeometry(.1, 8, 6);
  const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? .15 : .32; starShape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const geoStar = new THREE.ExtrudeGeometry(starShape, { depth: .08, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2 }); geoStar.translate(0, 0, -.04);
  const mCookie = std('#d99a4e'), mChip = std('#4a2a14'), mBerry = std('#e8335a', { roughness: .25 }), mLeaf = std('#4fae3a'), mStar = std('#ffd23a', { emissiveIntensity: .8, roughness: .3 });
  function snackMesh(k) {
    const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
    if (k === 'cookie') { add(geoCookie, mCookie, 0, .08); [[.1, .05], [-.12, .08], [.0, -.13], [-.05, -.01], [.15, -.08]].forEach(p => add(geoChip, mChip, p[0], .14, p[1])); }
    else if (k === 'berry') { add(geoBerry, mBerry, -.11, .15, .02); add(geoBerry, mBerry, .13, .14, -.03); add(geoBerry, mBerry, .01, .14, .15); add(geoLeaf, mLeaf, .02, .3, .03).scale.set(1.2, .25, .7); }
    else { const s = add(geoStar, mStar, 0, .3, 0); s.userData.spin = 1; }
    return g;
  }
  function addSnack(x, z, kind, fromY = 2.4, remote) {
    kind = SK.indexOf(kind) < 0 ? 'cookie' : kind;
    const i = nearestFree(x, z); if (cardBlock[cellOf(x, z)] || staticCost[cellOf(x, z)] >= 255) { x = cellX(i); z = cellZ(i); }
    while (snacks.length >= 4) removeSnack(snacks[0]);
    const s = { id: ++snId, x, z, k: kind, y: fromY, vy: 0, bites: 3, life: 40, mesh: snackMesh(kind), landed: false, pred: role === 'guest' && !remote ? now() : 0 }; group.add(s.mesh); s.mesh.position.set(x, ground(x, z) + fromY, z); snacks.push(s);
    lastAct = simT; wakeAll();
    if (role !== 'guest') {
      cr.filter(c => c.st !== 'eat' && c.st !== 'eatgo' && c.st !== 'notice' && c.st !== 'hop').sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).forEach((c, n) => {
        lookAt(c, x, z, 2.5); if (n < 2) { c.snack = s; setSt(c, 'notice', .45 + n * .35); emote('!', c.x, head(c), c.z, .34, 1); sound('critter_notice', c, .45); } else setSt(c, 'stare', 1.8);
      });
    }
    return s;
  }
  function removeSnack(s) { group.remove(s.mesh); const i = snacks.indexOf(s); if (i >= 0) snacks.splice(i, 1); for (const c of cr) if (c.snack === s) c.snack = null; }
  function stepSnacks(dt) {
    for (let n = snacks.length - 1; n >= 0; n--) { const s = snacks[n]; s.vy -= 9 * dt; s.y += s.vy * dt; if (s.y <= 0) { s.y = 0; if (s.vy < -2) { sound('critter_thud', s, .18); ctx.parts.burst(hooks.now(), s.x, ground(s.x, s.z) + .1, s.z, [230, 220, 190], 6, { speed: .7, size: .08 }); } s.vy *= -.3; if (Math.abs(s.vy) < .4) s.vy = 0; }
      if (role !== 'guest') s.life -= dt; const k = (.55 + s.bites * .15) * Math.min(1, Math.max(0, s.life) / 2); s.mesh.position.set(s.x, ground(s.x, s.z) + s.y, s.z); s.mesh.scale.setScalar(Math.max(.001, k)); const c = s.mesh.children[0]; if (c && c.userData.spin) c.rotation.y = simT * 2;
      if (s.bites <= 0 || s.life <= 0) removeSnack(s); }
  }
  const ballTex = (() => { const cv = canvas(128, 64), g = cv.getContext('2d'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff3df' : '#f0505c'; g.fillRect(i * 16, 0, 16, 64); } g.fillStyle = '#ffd23a'; g.fillRect(0, 0, 128, 10); g.fillRect(0, 54, 128, 10); return canvasTex(cv); })();
  const ballGeo = new THREE.SphereGeometry(.3, 28, 20), ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: .35 });
  function addBall(x, z, o = {}) {
    if (ballo) { ballo.x = x; ballo.z = z; return ballo; }
    const i = cellOf(x, z); if (!walkable(i)) { const j = nearestFree(x, z); x = cellX(j); z = cellZ(j); }
    const mesh = new THREE.Mesh(ballGeo, ballMat), shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.scale.set(.75, 1, .75); group.add(mesh, shadow);
    ballo = { id: o.id != null ? o.id : role === 'guest' ? 0 : ++snId, cid: o.cid || 0, x, z, y: 1.8, vx: o.vx || 0, vz: o.vz || 0, vy: 0, mesh, shadow, born: now(), held: false }; lastAct = simT; sound('toy_pop', ballo, .35); return ballo;
  }
  function removeBall() { if (!ballo) return; group.remove(ballo.mesh, ballo.shadow); ballo = null; }
  function kick(dx, dz, sp) { const b = ballo; if (!b) return; const d = Math.hypot(dx, dz) || 1; b.vx = dx / d * sp; b.vz = dz / d * sp; b.vy = 2.2; sound('toy_ball', b, .5); }
  function stepBall(dt) {
    const b = ballo; if (!b) return; const px = b.x, pz = b.z;
    if (role !== 'guest') {
      b.vy -= 9.5 * dt; b.y += b.vy * dt; if (b.y <= 0) { b.y = 0; if (b.vy < -1.2) { sound('toy_ball', b, .3); b.vy *= -.62; } else b.vy = 0; }
      const f = Math.exp(-dt * (b.y > 0 ? .2 : .9)); b.vx *= f; b.vz *= f;
      const nx = b.x + b.vx * dt; if (free(nx, b.z)) b.x = nx; else b.vx *= -.7;
      const nz = b.z + b.vz * dt; if (free(b.x, nz)) b.z = nz; else b.vz *= -.7;
      if (!free(b.x, b.z)) { const j = nearestFree(b.x, b.z); b.x = cellX(j); b.z = cellZ(j); }
    }
    b.mesh.position.set(b.x, ground(b.x, b.z) + .3 + b.y, b.z); b.mesh.rotation.x += (b.z - pz) / .3; b.mesh.rotation.z -= (b.x - px) / .3; b.shadow.position.set(b.x, ground(b.x, b.z) + .04, b.z);
  }

  /* ---------- sync (format of src/toys.js) ---------- */
  const toCan = (x, z) => { const a = (x - BND.x0) / (BND.x1 - BND.x0), b = (z - BND.z0) / (BND.z1 - BND.z0); return role === 'guest' ? [1 - a, 1 - b] : [a, b]; };
  const fromCan = (a, b) => { if (role === 'guest') { a = 1 - a; b = 1 - b; } return [BND.x0 + a * (BND.x1 - BND.x0), BND.z0 + b * (BND.z1 - BND.z0)]; };
  const vel = (vx, vz) => { const k = role === 'guest' ? -1 : 1; return [k * vx / (BND.x1 - BND.x0), k * vz / (BND.z1 - BND.z0)]; };
  const q = v => Math.round(v * 1000), r3 = v => +v.toFixed(3);
  function intent(it) { if (role !== 'guest') return; it.n = ++seq; stats.intents++; for (const cb of intentCbs) try { cb(it); } catch (e) { /* presence must never break the board */ } }
  function local(ev) { if (role !== 'solo') return; for (const cb of localCbs) try { cb(ev); } catch (e) { /* ignore */ } }
  const say = (t, x, z, extra) => { const p = toCan(x, z), it = Object.assign({ t, x: r3(p[0]), y: r3(p[1]) }, extra); intent(it); local(Object.assign({}, it)); };
  function snapshot() {
    const S = { v: 2, r: seed, t: Math.round(performance.now()), c: [], s: [], y: [] };
    cr.forEach((c, i) => { const p = toCan(c.x, c.z), v = vel(c.vxz, c.vzz), e = [i, q(p[0]), q(p[1]), Math.round((c.st === 'hop' ? Math.sin(c.jt * Math.PI) * .9 : 0) * 100), Math.round(v[0] * 100), Math.round(v[1] * 100), Math.max(0, ST.indexOf(c.st)), 0]; if (c.lkT > 0) { const l = toCan(c.lookX, c.lookZ); e.push(q(l[0]), q(l[1])); } S.c.push(e); });
    for (const s of snacks) if (s.bites > 0) { const p = toCan(s.x, s.z); S.s.push([s.id, SK.indexOf(s.k), q(p[0]), q(p[1]), s.bites]); }
    if (ballo) { const b = ballo, p = toCan(b.x, b.z), v = vel(b.vx, b.vz), e = [b.id, BALL, q(p[0]), q(p[1]), Math.round(b.y * 100), Math.round(v[0] * 100), Math.round(v[1] * 100)]; if (b.cid && now() - b.born < 3000) e.push(0, b.cid); S.y.push(e); }
    return S;
  }
  function applySnapshot(s, tMs) { if (!s || s.v !== 2 || !Array.isArray(s.c)) return false; snaps.push({ t: tMs == null ? now() : +tMs, s, fresh: true }); while (snaps.length > 6) snaps.shift(); if (s.r) seed = s.r; return true; }
  function puppet(dt) {
    if (!snaps.length) return;
    const rt = now() - 130; let a = snaps[0], b = null; for (let i = 0; i < snaps.length; i++) { if (snaps[i].t <= rt) a = snaps[i]; else { b = snaps[i]; break; } }
    if (b === a) b = null; const k = b ? clamp((rt - a.t) / Math.max(1, b.t - a.t), 0, 1) : 0, A = a.s, B = b && b.s;
    for (const ea of A.c) { const c = cr[ea[0]]; if (!c) continue; let eb = ea; if (B) for (const z of B.c) if (z[0] === ea[0]) eb = z;
      const w = fromCan((ea[1] + (eb[1] - ea[1]) * k) / 1000, (ea[2] + (eb[2] - ea[2]) * k) / 1000); let tx = w[0], tz = w[1];
      if (!free(tx, tz)) { const j = nearestFree(tx, tz); tx = cellX(j); tz = cellZ(j); }              // a Classic host walks on its table: stay beside the cards
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), far = d > 2.5, m = far ? 1 : Math.min(1, dt * 7);
      if (far && c.st !== 'hop') ctx.parts.burst(hooks.now(), c.x, c.gy + .4, c.z, [200, 225, 255], 10, { speed: 1, size: .1 });
      c.x += dx * m; c.z += dz * m; if (!free(c.x, c.z)) { c.x = tx; c.z = tz; }
      const sp = dt > 0 ? d * m / dt : 0, cur = k > .5 ? eb : ea; c.pose.speed = !far && sp > .15 ? Math.min(sp, c.rig.speed * 1.6) : 0;
      if (c.pose.speed) { const face = Math.atan2(dx, dz) + (c.rig.walk === 'scuttle' ? 1.5708 : 0); c.yaw += angle(face - c.yaw) * Math.min(1, dt * 8); }
      let st = ST[cur[6]] || 'idle'; if (c.petUntil > now()) st = 'pet';
      if (st !== c.st) { if (st === 'cheer') sound(c.rig.voice, c, .4); else if (st === 'sad') sound('critter_sad', c, .3); else if (st === 'notice') emote('!', c.x, head(c), c.z); else if (st === 'eat') sound('critter_munch', c, .4); setSt(c, st); }
      if (st === 'pet' || st === 'cuddle') { c.emT -= dt; if (c.emT <= 0) { c.emT = .6; emote('heart', c.x, head(c) - .05, c.z, .26); } }
      if (st === 'sleep') { c.emT -= dt; if (c.emT <= 0) { c.emT = 1.4; emote('z', c.x + .25, head(c) - .2, c.z, .24, 2.2); } }
      c.y = (cur[3] || 0) / 100; if (cur.length > 8) { const l = fromCan(cur[8] / 1000, cur[9] / 1000); lookAt(c, l[0], l[1], .3); }
    }
    const last = snaps[snaps.length - 1]; if (!last.fresh) return; last.fresh = false; const S = last.s, seen = new Set();
    for (const e of S.s || []) { const w = fromCan(e[2] / 1000, e[3] / 1000); let s = snacks.find(z => z.id === e[0] && !z.pred) || snacks.find(z => z.pred && z.k === SK[e[1]] && Math.hypot(z.x - w[0], z.z - w[1]) < 2.5); if (!s) s = addSnack(w[0], w[1], SK[e[1]], .8, true); s.id = e[0]; s.pred = 0; s.life = 30; if (e[4] < s.bites) sound('critter_munch', s, .4); s.bites = e[4]; seen.add(s); }
    for (const s of snacks.slice()) if (!seen.has(s) && (!s.pred || now() - s.pred > 2600)) removeSnack(s);
    const be = (S.y || []).find(e => (e[1] & 7) === BALL && e.length >= 4);
    if (be) { const w = fromCan(be[2] / 1000, be[3] / 1000); const ball = ballo || addBall(w[0], w[1], { id: be[0] }); ball.id = be[0]; if (!ball.held) { ball.x = w[0]; ball.z = w[1]; ball.y = (be[4] || 0) / 100; } }
    else if (ballo && now() - ballo.born > 2000) removeBall();
  }
  function applyIntent(it, fromRemote) {
    if (!it || typeof it !== 'object' || !cr.length || (fromRemote && role === 'guest')) return false;
    const w = it.x != null ? fromCan(+it.x, +it.y) : null;
    let c = it.id && typeof it.id === 'string' ? cr.find(z => z.id === it.id) : null;
    if (!c && w && (it.t === 'pet' || it.t === 'tap')) c = cr.slice().sort((a, b) => Math.hypot(a.x - w[0], a.z - w[1]) - Math.hypot(b.x - w[0], b.z - w[1]))[0];
    let ok = false;
    switch (it.t) {
      case 'pet': case 'tap': case 'throw': if (c) { pet(c, true, it.t === 'pet'); ok = true; } break;
      case 'cdrag': if (c) { wake(c); lookAt(c, w ? w[0] : 0, w ? w[1] : 0, 1); ok = true; } break;
      case 'call': if (w) { call(w[0], w[1], true); ok = true; } break;
      case 'snack': if (w) { addSnack(w[0], w[1], it.k, 2, true); ok = true; } break;
      case 'tspawn': if (w && it.k === 'ball') { const b = addBall(w[0], w[1], { cid: it.cid }); b.cid = it.cid || 0; b.born = now(); const s = BND.x1 - BND.x0; b.vx = (+it.vx || 0) * s; b.vz = (+it.vy || 0) * (BND.z1 - BND.z0); ok = true; } break;
      case 'tdrag': if (ballo && w && (it.id === ballo.id || it.id === ballo.cid)) { ballo.held = !it.end; ballo.x = w[0]; ballo.z = w[1]; if (it.end) { ballo.vx = (+it.vx || 0) * (BND.x1 - BND.x0); ballo.vz = (+it.vy || 0) * (BND.z1 - BND.z0); ballo.vy = 2; } ok = true; } break;
      case 'tact': if (ballo && (it.id === ballo.id || it.id === ballo.cid)) { kick(rand(-1, 1), rand(-1, 1), 3); ok = true; } break;
      case 'tdel': case 'tclear': removeBall(); ok = true; break;
      default: break;
    }
    if (ok) stats.applied++; return ok;
  }

  /* ---------- player interaction ---------- */
  function pet(c, remote, long) {
    const t = now(); lastAct = simT; wake(c); stats.pets++;
    c.taps = t - c.tapT < 2200 ? c.taps + 1 : 1; c.tapT = t; c.petUntil = t + 1900; c.pose.sqv += 2.6; c.snack = null;
    if (long || c.taps >= 2) { if (c.st !== 'pet') setSt(c, 'pet', 2.2); else c.t = 2.2; sound('critter_purr', c, .55); hearts(c, 4); }
    else { setSt(c, 'happy', 1.4); sound(c.rig.voice, c, .6); sound('critter_love', c, .5); hearts(c, 6); }
    if (!remote) say('pet', c.x, c.z, { id: c.id });
  }
  function call(x, z, remote) {
    lastAct = simT; wakeAll();
    if (role !== 'guest') cr.forEach((c, i) => { if (busy(c)) return; if (route(c, x + Math.cos(i * 2.1) * .9, z + Math.sin(i * 2.1) * .6)) { setSt(c, 'walk', 10); c.hurry = 1.6; } });
    if (!remote) say('call', x, z);
  }
  function feed(x, z, kind, fromY) { const s = addSnack(x, z, kind, fromY); say('snack', s.x, s.z, { k: s.k }); return s; }
  function throwBall(x, z) { const b = addBall(x, z, { cid: role === 'guest' ? cidSeq-- : 0 }); b.born = now(); kick(rand(-1, 1), rand(-.4, 1), 2.2); const v = vel(b.vx, b.vz); say('tspawn', b.x, b.z, { k: 'ball', cid: b.cid, vx: r3(v[0]), vy: r3(v[1]) }); }

  // creature under a screen point
  function hit(x, y) {
    ndc.set(x / ctx.w * 2 - 1, 1 - y / ctx.h * 2); Ray.setFromCamera(ndc, ctx.camera); let best = null, bd = 1e9;
    for (const c of cr) { const s = c.scale, h = c.rig.height * s; V2.set(c.x, c.holder.position.y + c.rig.root.position.y + h * (c.rig.walk === 'float' ? .65 : .5), c.z); const d = Ray.ray.distanceSqToPoint(V2), r = Math.max(.52, h * .55); if (d < r * r) { const t = Ray.ray.origin.distanceToSquared(V2); if (t < bd) { bd = t; best = c; } } }
    return best;
  }
  // point on the ground under a screen position
  function groundAt(x, y, out) {
    ndc.set(x / ctx.w * 2 - 1, 1 - y / ctx.h * 2); Ray.setFromCamera(ndc, ctx.camera); const o = Ray.ray.origin, d = Ray.ray.direction; if (d.y > -.04) return null;
    let h = 0; for (let i = 0; i < 6; i++) { const t = (h - o.y) / d.y; out.x = o.x + d.x * t; out.z = o.z + d.z * t; h += (ground(clamp(out.x, -20, 20), clamp(out.z, -14, 14)) - h) * .7; }
    out.x = clamp(out.x, BND.x0 + .3, BND.x1 - .3); out.z = clamp(out.z, BND.z0 + .3, BND.z1 - .3); return out;
  }

  /* ---------- reactions to the game (read from the engine view) ---------- */
  let mem = null;
  function react(view, lay) {
    const pl = view.players || [], me = view.me | 0;
    const mine = pl[me] ? +pl[me].points || 0 : 0; let theirs = 0; (view.opponents || [1 - me]).forEach(i => { theirs += pl[i] ? +pl[i].points || 0 : 0; });
    const ctl = (view.battlefields || []).map(b => b.controller == null ? '-' : b.controller === me || (view.allies && view.allies.indexOf(b.controller) >= 0) ? 'm' : 'o').join('');
    let dmg = 0, units = 0; const keys = new Set();
    for (const it of lay.items) { if (it.zone === 'base' || it.zone === 'bf') { if (it.id) { keys.add(it.id); units++; for (const b of it.badges) if (b[0] === 'tr') dmg += +b[1] || 0; } } }
    const chain = (view.chain && view.chain.length) || 0, ev = view.events && view.events.length ? view.events[view.events.length - 1].n : 0;
    const winner = view.winner != null ? (view.winner === me ? 'win' : 'loss') : '';
    const cur = { mine, theirs, ctl, dmg, units, keys, chain, ev, winner, active: view.active };
    const p = mem; mem = cur; if (!p) { lastAct = simT; return; }
    if (ev !== p.ev || chain !== p.chain || view.active !== p.active || keys.size !== p.keys.size) { lastAct = simT; }
    if (winner && winner !== p.winner) { wakeAll(); cr.forEach((c, i) => { if (winner === 'win') { setSt(c, 'cheer', 7 + i * .3); c.noSnd = i * .25; } else { setSt(c, 'sad', 8); } }); sound(winner === 'win' ? 'critter_cheer' : 'critter_sad', null, .5); return; }
    if (role === 'guest') return;
    let conquered = false, lost = false; for (let i = 0; i < ctl.length; i++) { if (ctl[i] === 'm' && p.ctl[i] !== 'm') conquered = true; if (ctl[i] === 'o' && p.ctl[i] === 'm') lost = true; }
    if (mine > p.mine || conquered) { wakeAll(); stats.cheers++; cr.forEach((c, i) => cheer(c, i * .18)); sound('critter_cheer', null, .45); }
    else if (theirs > p.theirs || lost) { wakeAll(); stats.flinches++; cr.forEach((c, i) => { if (!busy(c)) { setSt(c, 'sad', 2.4 + i * .3); } }); sound('critter_sad', null, .35); }
    else if (dmg - p.dmg >= 3 || p.units - units >= 1 && chain <= p.chain) { wakeAll(); stats.flinches++; cr.forEach((c, i) => { if (!busy(c) && c.st !== 'cheer') { setSt(c, 'shy', 1.2 + i * .1); c.pose.sqv -= 3; emote('!', c.x, head(c), c.z, .3, .9); } }); sound(cr[0] ? cr[0].rig.voice : 'critter_squeak', cr[0], .3); }
    // curious about what was just played
    let fresh = null; for (const it of lay.items) if (it.id && (it.zone === 'base' || it.zone === 'bf') && !p.keys.has(it.id)) { fresh = it; break; }
    if (fresh || chain > p.chain) { const x = fresh ? fresh.x : 0, z = fresh ? fresh.z : 0; let first = true;
      cr.slice().sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).forEach(c => { lookAt(c, x, z, 2.6); if (c.st === 'idle' || c.st === 'sleep' || c.st === 'walk') { setSt(c, 'stare', 2.2); if (first) { emote('?', c.x, head(c), c.z, .36, 1.4); stats.curious++; first = false; } } });
    }
  }

  /* ---------- tray: snacks and ball ---------- */
  let tray = null, drag = null;
  const ICON = { cookie: '\ud83c\udf6a', berry: '\ud83c\udf53', star: '\u2b50', ball: '\u26bd' };
  function makeTray() {
    const el = document.createElement('div'); el.className = 'r3-tray';
    const css = document.getElementById('r3-tray-css'); if (!css) { const s = document.createElement('style'); s.id = 'r3-tray-css'; s.textContent = '.r3-tray{position:fixed;z-index:30;display:flex;gap:4px;align-items:center;left:118px;top:var(--r3ty,48px);font:16px/1 system-ui,sans-serif;touch-action:none}.r3-tray button{width:32px;height:32px;padding:0;border-radius:50%;border:1px solid rgba(255,225,160,.45);background:rgba(28,22,40,.72);color:#fff;cursor:pointer;font:16px/1 system-ui,sans-serif}.r3-tray button:hover{background:rgba(80,60,30,.9);transform:scale(1.08)}.r3-tray .it{display:none}.r3-tray.open .it{display:inline-block}.r3-tray-ghost{position:fixed;z-index:60;pointer-events:none;font-size:30px;transform:translate(-50%,-70%)}@media (max-height:520px){.r3-tray{left:84px}.r3-tray button{width:26px;height:26px;font-size:13px}}'; document.head.appendChild(s); }
    const btn = (cls, ic, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = ic; b.setAttribute('aria-label', label); b.title = label; el.appendChild(b); return b; };
    const tg = btn('tg', '\ud83d\udc3e', 'Snacks and toys for the creatures'); tg.setAttribute('data-r3-tray', 'toggle'); tg.onclick = e => { e.stopPropagation(); el.classList.toggle('open'); };
    for (const k of SK.concat('ball')) { const b = btn('it', ICON[k], k === 'ball' ? 'Ball' : 'Snack: ' + k); b.setAttribute('data-r3-snack', k);
      b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); drag = { k, x0: e.clientX, y0: e.clientY, moved: false, ghost: null, id: e.pointerId }; window.addEventListener('pointermove', dragMove, true); window.addEventListener('pointerup', dragUp, true); window.addEventListener('pointercancel', dragEnd, true); });
      b.addEventListener('click', e => { e.stopPropagation(); if (e.detail === 0) drop(k); });
    }
    return el;
  }
  function drop(k) {
    const c = cr.length ? cr[Math.random() * cr.length | 0] : null; let x = -9.8, z = 2;
    if (c) { let i = -1; for (let t = 0; t < 12; t++) { i = wanderSpot({ hx: c.x, hz: c.z }); if (i >= 0 && Math.hypot(cellX(i) - c.x, cellZ(i) - c.z) > .9) break; } if (i >= 0) { x = cellX(i); z = cellZ(i); } else { x = c.x + .8; z = c.z; } }
    if (k === 'ball') throwBall(x, z); else feed(x, z, k, 2.2);
  }
  function dragMove(e) { if (!drag) return; if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return; drag.moved = true; if (!drag.ghost) { drag.ghost = document.createElement('div'); drag.ghost.className = 'r3-tray-ghost'; drag.ghost.textContent = ICON[drag.k]; document.body.appendChild(drag.ghost); } drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; }
  function dragUp(e) {
    const d = drag; if (!d) return; dragEnd(); e.stopPropagation();
    if (!d.moved) { drop(d.k); return; }
    const p = groundAt(e.clientX, e.clientY, { x: 0, z: 0 }); if (!p) return; if (d.k === 'ball') throwBall(p.x, p.z); else feed(p.x, p.z, d.k, 1.8);
  }
  function dragEnd() { if (drag && drag.ghost) drag.ghost.remove(); drag = null; window.removeEventListener('pointermove', dragMove, true); window.removeEventListener('pointerup', dragUp, true); window.removeEventListener('pointercancel', dragEnd, true); }

  /* ---------- per frame ---------- */
  function update(dt) {
    if (!biome) return;
    dt = Math.min(dt, .1); simT += dt;
    spotT -= dt; const size = ctx.w + 'x' + ctx.h + Math.round(ctx.camera.position.y); if (size !== camKey) { camKey = size; spotT = Math.min(spotT, 0); } if (spotT <= 0) { spotT = 4; buildSpots(); }
    for (let i = 0; i < cr.length; i++) { const c = cr[i], x = c.x, z = c.z; if (role !== 'guest') { think(c, dt); c.vxz = dt > 0 ? (c.x - x) / dt : 0; c.vzz = dt > 0 ? (c.z - z) / dt : 0; } }
    if (role === 'guest') puppet(dt);
    else for (let i = 0; i < cr.length; i++) for (let j = i + 1; j < cr.length; j++) { const a = cr[i], b = cr[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || .01, m = (a.rig.radius + b.rig.radius) * 1.05; if (d < m) { const k = (m - d) / d * Math.min(1, dt * 4) * .5; if (free(a.x - dx * k, a.z - dz * k)) { a.x -= dx * k; a.z -= dz * k; } if (free(b.x + dx * k, b.z + dz * k)) { b.x += dx * k; b.z += dz * k; } } }
    for (let i = 0; i < cr.length; i++) place(cr[i], dt);
    stepSnacks(dt); stepBall(dt);
    for (let i = 0; i < pool.length; i++) { const p = pool[i]; if (!p.s.visible) continue; p.t += dt; const u = p.t / p.life; if (u >= 1) { p.s.visible = false; continue; } p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt * (1 - u * .6); const k = p.size * (u < .15 ? u / .15 * 1.2 : 1.2 - Math.min(.2, (u - .15))); p.s.scale.set(k, k, 1); p.s.material.opacity = u > .65 ? (1 - u) / .35 : 1; }
    ambient.update(simT, dt, hooks.now, ctx.parts);
  }

  function sync(lay, view, env, b, a, t) {
    const changedEnv = env !== envGroup || b !== biome || t !== tier;
    if (changedEnv) {
      if (t !== tier) { for (const r of cache.values()) r.dispose(); cache.clear(); fitKey = ''; for (const c of cr) group.remove(c.holder); cr.length = 0; }
      biome = b; tier = t; envGroup = env; buildStatic(); ambient.set(biome, t, ground);
      const B = { highland: ['#a8c4ff', .22], cliffs: ['#ffc490', .02], valley: ['#d8f0ff', 0] }[biome] || ['#a8c0ff', 0]; look.rim.value.set(B[0]); look.self.value = B[1];
    }
    accent = a;
    buildCards(lay); spawn();
    if (changedEnv) { for (const c of cr) c.fresh = true; spotT = Math.min(spotT, 0); }
    react(view, lay);
    if (!tray && hooks.host) { tray = makeTray(); }
    if (tray) { const on = cr.length > 0; if (on && !tray.isConnected) document.body.appendChild(tray); else if (!on && tray.isConnected) tray.remove(); if (ctx.camBtn.isConnected) { const r = ctx.camBtn.getBoundingClientRect(); if (r.height) { tray.style.left = Math.round(r.right + 8) + 'px'; tray.style.setProperty('--r3ty', Math.round(r.top + (r.height - 32) / 2) + 'px'); } } }
    if (simT - lastAct < 1) spotT = Math.min(spotT, 1.2);
  }
  function hide() { if (tray && tray.isConnected) tray.remove(); dragEnd(); mem = null; }

  return {
    group, sync, update, hide,
    hit, pet, call, groundAt, feed, throwBall,
    activity() { lastAct = simT; },
    get count() { return cr.length; },
    // presence API (same shape as src/toys.js)
    net: {
      setRole(r) { r = r === 'host' || r === 'guest' ? r : 'solo'; if (r !== role) { role = r; snaps.length = 0; } return r; }, getRole: () => role,
      seed(n) { n = (parseInt(n, 10) || 0) >>> 0 || 1; seed = n; cr.forEach((c, i) => { c.id = classicId(i); }); return n; },
      snapshot, applySnapshot, applyIntent,
      onIntent(cb) { if (typeof cb === 'function' && intentCbs.indexOf(cb) < 0) intentCbs.push(cb); return () => { const i = intentCbs.indexOf(cb); if (i >= 0) intentCbs.splice(i, 1); }; },
      onLocalEvent(cb) { if (typeof cb === 'function' && localCbs.indexOf(cb) < 0) localCbs.push(cb); return () => { const i = localCbs.indexOf(cb); if (i >= 0) localCbs.splice(i, 1); }; },
    },
    debug: {
      stats, BND,
      list: () => cr.map(c => ({ i: c.i, kind: c.kind, id: c.id, st: c.st, x: c.x, z: c.z, y: c.gy, onArena: onArena(c.x, c.z), ground: ground(c.x, c.z), hx: c.hx, hz: c.hz, tris: 0 })),
      cardRects: () => cardRects, spots: () => nSpots,
      snacks: () => snacks.map(s => ({ id: s.id, k: s.k, bites: s.bites, x: s.x, z: s.z })), ball: () => ballo && { x: ballo.x, z: ballo.z, id: ballo.id },
      // run the simulation without rendering
      step(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) update(dt); },
      idle(sec) { lastAct = simT - sec; },
      set(i, st, t = 3) { const c = cr[i]; if (c) setSt(c, st, t); },
      move(i, x, z) { const c = cr[i]; if (c) { c.x = x; c.z = z; c.gy = ground(x, z); setSt(c, 'idle', 3); } },
      screenOf(i) { const c = cr[i]; const o = screen(c.x, c.holder.position.y + c.rig.root.position.y + c.rig.height * c.scale * (c.rig.walk === 'float' ? .65 : .5), c.z, { x: 0, y: 0 }); return { x: o.x, y: o.y }; },
      entry: i => cr[i],
      // close-up of one creature, straight into the canvas (screenshots)
      portrait(i, dist = 3.4) {
        const c = cr[i], cam = new THREE.PerspectiveCamera(30, ctx.w / ctx.h, .1, 900), h = c.rig.height * c.scale, y = c.holder.position.y + c.rig.root.position.y + h * (c.rig.walk === 'float' ? .6 : .48);
        const toC = Math.atan2(-c.x, 9 - c.z); c.yaw = toC - .35; c.rig.root.rotation.y = c.yaw;
        cam.position.set(c.x + Math.sin(toC) * dist, y + dist * .36, c.z + Math.cos(toC) * dist); cam.lookAt(c.x, y, c.z); cam.updateMatrixWorld();
        const rd = ctx.renderer, tm = rd.toneMapping; rd.toneMapping = THREE.ACESFilmicToneMapping; const ex = rd.toneMappingExposure; rd.toneMappingExposure = 1.05;
        rd.setRenderTarget(null); rd.render(ctx.world, cam); const url = ctx.cv.toDataURL('image/png'); rd.toneMapping = tm; rd.toneMappingExposure = ex; return url;
      },
    },
  };
}
