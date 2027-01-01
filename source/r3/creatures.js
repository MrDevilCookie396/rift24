// R3 creatures: original animals living in the landscape around the arena. Behaviour, path finding that keeps clear of
// every card slot, reactions to the game, petting / pick up & throw / snacks / toys (creatures.toys.js), and the same presence sync format as src/critters.js +
// src/toys.js, so Classic and R3 clients can play together. The renderer stays read-only: nothing here touches game state.
import * as THREE from 'three';
import { HALF_W, HALF_D } from './arena.js';
import { heightAt } from './env.js';
import { canvas, canvasTex, clamp, rng } from './util.js';
import { buildCreature, BIOME_KINDS, NAMES } from './creatures.models.js';
import { animate, makePose } from './creatures.anim.js';
import { makeAmbient } from './creatures.ambient.js';
import { makeToys, TY, icon } from './creatures.toys.js';

// message vocabulary shared with src/toys.js
const ST = ['idle', 'walk', 'sleep', 'hop', 'cheer', 'happy', 'giggle', 'shy', 'stare', 'notice', 'sad', 'pet', 'held', 'fly', 'dizzy', 'eatgo', 'eat', 'hidego', 'hide', 'tocuddle', 'cuddle', 'sniffo', 'follow', 'play', 'fleeplay', 'orbit', 'shoo', 'pop', 'toygo', 'toyplay', 'toysit', 'tumble', 'curs'];
const SK = ['cookie', 'berry', 'star'];
// world rectangle used for the normalised 0..1 table coordinates (symmetric: the guest sees it point-mirrored)
export const BND = { x0: -12.6, x1: 12.6, z0: -7.6, z1: 7.6 };
const CELL = .35, NX = Math.ceil((BND.x1 - BND.x0) / CELL), NZ = Math.ceil((BND.z1 - BND.z0) / CELL), NC = NX * NZ;
// perches just outside the rim: the player's side and the visible corners first
const ANCHORS = [[-10, 3.6], [10, 3.2], [-10, -.6], [10.1, -2.4], [-8, -5.6], [8, -5.6]];
const NICK = { glimfox: ['Nia', 'Pip', 'Juno', 'Miso'], wisp: ['Lumi', 'Glim', 'Soot', 'Flick'], puffkin: ['Otto', 'Bibi', 'Wafer', 'Kiko'], crab: ['Pinch', 'Coral', 'Dash', 'Nori'], mosshop: ['Tuft', 'Clover', 'Hazel', 'Mochi'], frog: ['Bubu', 'Pebble', 'Fizz', 'Lily'] };
const MOOD = { sleep: ['\ud83d\ude34', 'sleepy'], sad: ['\ud83d\ude22', 'sad'], shy: ['\ud83d\ude33', 'startled'], cheer: ['\ud83e\udd29', 'cheering'], happy: ['\ud83d\ude0a', 'happy'], pet: ['\ud83e\udd70', 'loved'], giggle: ['\ud83d\ude06', 'ticklish'], eat: ['\ud83d\ude0b', 'yummy'], eatgo: ['\ud83d\ude0b', 'hungry'], notice: ['\ud83d\ude2e', 'curious'], stare: ['\ud83e\udd14', 'curious'], held: ['\ud83d\ude2f', 'wheee'], fly: ['\ud83d\ude2f', 'wheee'], dizzy: ['\ud83d\ude35', 'dizzy'], walk: ['\ud83d\ude42', 'exploring'], hop: ['\ud83d\ude2e', 'startled'] };
const HUD = 'header, button, .btn, .hand-me .card, .actionbox, .prompt, .chainbox, .evbar, .toast, .r3-lab, .r3-hint, .popover, .sd-banner';
const coarse = () => matchMedia('(pointer: coarse)').matches;
const onArena = (x, z) => Math.abs(x) < HALF_W + .25 && Math.abs(z) < HALF_D + .25;
const now = () => Date.now();
const rand = (a, b) => a + Math.random() * (b - a);
const angle = d => Math.atan2(Math.sin(d), Math.cos(d));

export function makeCreatures(ctx, hooks) {
  const group = new THREE.Group(), R = rng(41);
  const look = { rim: { value: new THREE.Color('#a8c0ff') }, self: { value: 0 }, pop: { value: 1.35 } };
  const cr = [], snacks = [], cache = new Map();
  const ambient = makeAmbient(group);
  let biome = '', accent = '', tier = -1, envGroup = null, simT = 0, lastAct = 0, hudT = 0, lodFull = false, seed = 1, role = 'solo', seq = 0, snId = 0, cidSeq = -1, spotT = 0, camKey = '', fitKey = '', obstacles = [], obstacleN = 0;
  const staticCost = new Uint8Array(NC), cardBlock = new Uint8Array(NC), spots = new Int32Array(NC);
  let nSpots = 0;
  const intentCbs = [], localCbs = [], snaps = [];
  const stats = { pets: 0, fed: 0, cheers: 0, flinches: 0, curious: 0, intents: 0, applied: 0, thrown: 0, tickles: 0, rings: 0, visits: 0 };
  const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  /* ---------- ground and grid ---------- */
  const ground = (x, z) => Math.abs(x) < HALF_W && Math.abs(z) < HALF_D ? .01 : onArena(x, z) ? .04 : heightAt(biome, x, z);
  const cellOf = (x, z) => clamp((x - BND.x0) / CELL | 0, 0, NX - 1) + NX * clamp((z - BND.z0) / CELL | 0, 0, NZ - 1);
  const cellX = i => BND.x0 + (i % NX + .5) * CELL, cellZ = i => BND.z0 + ((i / NX | 0) + .5) * CELL;
  const walkable = i => staticCost[i] < 255 && !cardBlock[i];
  const free = (x, z) => x > BND.x0 && x < BND.x1 && z > BND.z0 && z < BND.z1 && walkable(cellOf(x, z));
  const solid = (x, z) => staticCost[cellOf(x, z)] >= 255;   // rock, trunk, cliff (cards are handled separately)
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
  let hud = [], cardScr = [];
  // screen rects of the HUD (buttons, hand, labels) and of the cards on the board
  function readHud() {
    hud = []; const max = ctx.w * ctx.h * .4;
    for (const el of document.querySelectorAll(HUD)) { if (el.closest('.bd3d, .r3-tag')) continue; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.width * r.height > max || r.bottom < 0 || r.top > ctx.h || getComputedStyle(el).visibility === 'hidden') continue; hud.push([r.left, r.top, r.right, r.bottom]); }
    cardScr = cardRects.map(c => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { screen(c[0] + i * c[2], .05, c[1] + j * c[3], sa); x0 = Math.min(x0, sa.x); x1 = Math.max(x1, sa.x); y0 = Math.min(y0, sa.y); y1 = Math.max(y1, sa.y); } return [x0, y0, x1, y1]; });
  }
  // screen box of a creature of height h / radius r standing at (x, z)
  function bodyRect(x, z, h = 1.4, r = .55) { const g = ground(x, z); screen(x, g, z, sa); screen(x, g + h, z, sb); const foot = sa.y, cx = sa.x, top = sb.y; screen(x + r, g, z, sa); const w = Math.abs(sa.x - cx); return [cx - w, top, cx + w, foot]; }
  const overlap = (a, list, m = 0) => list.some(b => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m);
  const sizeOf = c => c ? [c.rig.height * c.scale * (c.rig.walk === 'float' ? 1.1 : 1), c.rig.radius * c.scale * 1.4] : [coarse() ? 1.8 : 1.55, coarse() ? .7 : .6];
  // deep: also clear of the HUD and the cards (for perches)
  function visible(x, z, deep, c) {
    const [h, r] = sizeOf(c), a = bodyRect(x, z, h, r);
    if (a[0] < 2 || a[2] > ctx.w - 2 || a[1] < 2 || a[3] > ctx.h - 4) return false;
    if (!deep) return true;
    if (a[3] > ctx.safeBottom - 4 && Math.abs((a[0] + a[2]) / 2 - ctx.w / 2) < ctx.w * .29) return false;   // the hand grows and shrinks
    return !overlap(a, hud, 4) && !overlap(a, cardScr, -6);
  }
  function buildSpots() {
    nSpots = 0; if (!ctx.w) return;
    readHud();
    // paths prefer ground that can be seen (not behind the hand or the header)
    for (let i = 0; i < NC; i++) if (staticCost[i] === 1 || staticCost[i] === 5) { const x = cellX(i), z = cellZ(i), g = ground(x, z); screen(x, g + .6, z, sa); staticCost[i] = sa.x < 30 || sa.x > ctx.w - 30 || sa.y < 70 || sa.y > ctx.h - 20 || (sa.y > ctx.safeBottom && Math.abs(sa.x - ctx.w / 2) < ctx.w * .3) ? 5 : 1; }
    for (let k = 1; k < NZ - 1; k += 2) for (let j = 1; j < NX - 1; j += 2) { const i = j + NX * k; if (staticCost[i] > 5 || cardBlock[i]) continue; const x = cellX(i), z = cellZ(i); if (visible(x, z, true)) spots[nSpots++] = i; }
    if (nSpots < 6) for (let k = 1; k < NZ - 1; k += 2) for (let j = 1; j < NX - 1; j += 2) { const i = j + NX * k; if (staticCost[i] <= 5 && !cardBlock[i] && visible(cellX(i), cellZ(i), false) && !overlap(bodyRect(cellX(i), cellZ(i)), hud)) spots[nSpots++] = i; }
    // homes: distinct perches, the player's side first
    const used = [];
    cr.forEach((c, n) => {
      const a = ANCHORS[(n + (c.flip || 0)) % ANCHORS.length]; let best = -1, bd = 1e9;
      for (let s = 0; s < nSpots; s++) { const i = spots[s], x = cellX(i), z = cellZ(i); let d = (x - a[0]) ** 2 + (z - a[1]) ** 2 * 1.5; for (const u of used) { const q = (x - u[0]) ** 2 + (z - u[1]) ** 2; if (q < 7) d += (7 - q) * 9; } if (d < bd) { bd = d; best = i; } }
      if (best < 0) best = nearestFree(a[0], a[1]);
      c.hx = cellX(best); c.hz = cellZ(best); used.push([c.hx, c.hz]);
      // a new creature (or a new landscape) starts on its perch; one stranded out of sight walks back
      if (c.fresh) { c.x = c.hx; c.z = c.hz; c.gy = ground(c.x, c.z); c.tx = c.x; c.tz = c.z; c.yaw = Math.atan2(-c.x, 8 - c.z); c.fresh = false; }
      else if (role !== 'guest' && c.st === 'idle' && !c.visit && !visible(c.x, c.z, true, c) && route(c, c.hx, c.hz)) setSt(c, 'walk', 12);
    });
  }
  // a resting creature must never sit on a button: walk home, or pop over there if no path leads out
  function clearHud() {
    readHud();
    for (const c of cr) {
      if (role === 'guest' || !(c.st === 'idle' || c.st === 'stare' || c.st === 'sleep' || c.st === 'sad')) continue;
      const a = bodyRect(c.x, c.z, ...sizeOf(c));
      if (!overlap(a, hud) && visible(c.x, c.z, false, c)) { c.covered = 0; continue; }
      c.visit = 0; if (++c.covered === 1 && visible(c.hx, c.hz, true, c) && route(c, c.hx, c.hz)) { setSt(c, 'walk', 8); c.hurry = 1.7; continue; }
      const i = nearSpot(c.x, c.z, c); if (i >= 0) { puff(c); c.x = cellX(i); c.z = cellZ(i); c.hx = c.x; c.hz = c.z; c.gy = ground(c.x, c.z); puff(c); c.covered = 0; setSt(c, 'idle', 2); }
    }
  }
  // nearest perch (visible, clear of buttons and cards)
  function nearSpot(x, z, me) { let best = -1, bd = 1e9; for (let s = 0; s < nSpots; s++) { const i = spots[s], d = (cellX(i) - x) ** 2 + (cellZ(i) - z) ** 2; if (d < bd && !cardBlock[i] && !(me && crowded(me, cellX(i), cellZ(i)))) { bd = d; best = i; } } return best; }
  // a toy off screen or under a button would be lost
  function lost(x, z, y = 0) { screen(x, ground(x, z) + y + .2, z, sa); return sa.x < 24 || sa.x > ctx.w - 24 || sa.y < 60 || sa.y > ctx.h - 16 || hud.some(b => sa.x > b[0] - 18 && sa.x < b[2] + 18 && sa.y > b[1] - 18 && sa.y < b[3] + 18); }
  const puff = c => ctx.parts.burst(hooks.now(), c.x, c.gy + .5, c.z, [200, 225, 255], 10, { speed: 1, size: .1 });
  // now and then a creature strolls onto an empty part of the arena (never onto cards)
  function visitSpot(c) {
    for (let t = 0; t < 60; t++) {
      const x = rand(-HALF_W + .8, HALF_W - .8), z = rand(-HALF_D + .8, HALF_D - .4), i = cellOf(x, z);
      if (!walkable(i) || cardRects.some(r => Math.abs(x - r[0]) < r[2] + .8 && Math.abs(z - r[1]) < r[3] + .8) || crowded(c, x, z) || !visible(x, z, true, c)) continue;
      return i;
    }
    return -1;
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
    for (const c of cr) { group.remove(c.holder); dropStars(c); } cr.length = 0; if (!want.length) toys.clear();
    want.forEach(([kind, alt], i) => {
      const ck = kind + '|' + (alt || 0) + '|' + tier; let rig = cache.get(ck); if (!rig) { rig = buildCreature(kind, tier, look, alt); rig.seedPos = rig.root.position.clone(); cache.set(ck, rig); }
      const holder = new THREE.Group(), shadow = new THREE.Mesh(shadowGeo, shadowMat); holder.add(rig.root); holder.add(shadow); shadow.renderOrder = 3; group.add(holder);
      const scale = (coarse() ? 1.8 : 1.5) * (alt ? .82 : 1);
      rig.root.scale.setScalar(scale); rig.root.rotation.order = 'YXZ';
      const a = ANCHORS[i % ANCHORS.length], at = nearestFree(a[0], a[1]), pose = makePose(); pose.seed = i * 2.17;
      cr.push({ i, kind, alt: alt || 0, rig, holder, shadow, scale, pose, id: classicId(i), name: NAMES[kind], x: cellX(at), z: cellZ(at), y: 0, gy: 0, vy: 0, yaw: Math.atan2(-cellX(at), -cellZ(at) + 6), st: 'idle', t: 1 + i * .7, tx: cellX(at), tz: cellZ(at), hx: a[0], hz: a[1], path: new Int32Array(64), pn: 0, pi: 0, lookX: 0, lookZ: 8, lkT: 0, vxz: 0, vzz: 0, stepT: 0, petUntil: 0, taps: 0, tapT: 0, snack: null, emT: 0, jx: 0, jz: 0, jt: 1, jx0: 0, jz0: 0, fresh: true, covered: 0, shells: 8 });
    });
    spotT = 0;
  }
  const shadowTex = (() => { const cv = canvas(64, 64), g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.78)'); gr.addColorStop(.5, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return canvasTex(cv); })();
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

  function setSt(c, st, t = 0) { if (c.st !== st) { c.pose.cT = 0; c.emT = 0; } c.st = st; c.t = t; if (st !== 'walk' && st !== 'eatgo') { c.pn = 0; } }
  const wake = c => { if (c.st === 'sleep') { setSt(c, 'idle', 1); c.pose.sqv += 1.5; } };
  const wakeAll = () => { for (const c of cr) wake(c); };
  const lookAt = (c, x, z, dur = 2) => { c.lookX = x; c.lookZ = z; c.lkT = dur; };
  const busy = c => c.st === 'eat' || c.st === 'eatgo' || c.st === 'notice' || c.st === 'pet' || c.st === 'hop' || c.st === 'held' || c.st === 'fly';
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
    if (c.st !== 'hop' && !airborne(c) && !free(c.x, c.z) && cardBlock[cellOf(c.x, c.z)]) flee(c);
    switch (c.st) {
      case 'idle': {
        c.t -= dt;
        if (idleFor > 45 + c.i * 4) { setSt(c, 'sleep'); break; }
        if (c.t <= 0) {
          if (c.visit) { c.visit = 0; if (route(c, c.hx, c.hz)) { setSt(c, 'walk', 12); break; } }
          const toy = Math.random() < .4 ? pickToy(c) : null; if (toy && route(c, toy.x, toy.z)) { setSt(c, 'walk', 8); c.toy = toy; break; }
          if (Math.random() < .14) { const v = visitSpot(c); if (v >= 0 && route(c, cellX(v), cellZ(v))) { setSt(c, 'walk', 14); c.visit = 1; stats.visits++; break; } }
          const i = wanderSpot(c); c.t = rand(2.5, 7);
          if (i >= 0 && Math.random() < .65 && route(c, cellX(i), cellZ(i))) setSt(c, 'walk', 9);
          else { if (Math.random() < .25) { lookAt(c, c.x + rand(-4, 4), c.z + rand(-1, 4), 1.6); } if (Math.random() < .07) sound(c.rig.voice, c, .2); }
        }
        break;
      }
      case 'walk': { c.t -= dt; const arrived = walk(c, dt, c.hurry || 1); if (c.toy && toys.list.includes(c.toy) && Math.hypot(c.toy.x - c.x, c.toy.z - c.z) < .6 + c.toy.d.r) { playWith(c, c.toy); c.toy = null; break; } if (arrived || c.t <= 0) { c.hurry = 0; c.toy = null; setSt(c, 'idle', c.visit ? rand(3, 6) : rand(1.5, 4)); } break; }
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
      case 'giggle': { c.t -= dt; c.emT -= dt; if (c.emT <= 0) { c.emT = .4; emote('note', c.x + rand(-.25, .25), head(c) - .15, c.z, .28, 1); } if (c.t <= 0) setSt(c, 'happy', 1); break; }
      case 'held': {
        if (c.remote) { if (now() - c.remote.t > 900) { c.remote = null; launch(c, 0, 0, .5); break; } c.x += (c.remote.x - c.x) * Math.min(1, dt * 14); c.z += (c.remote.z - c.z) * Math.min(1, dt * 14); }
        c.y += (1.15 - c.y) * Math.min(1, dt * 10); break;
      }
      case 'fly': flyStep(c, dt); break;
      case 'dizzy': { c.t -= dt; if (c.t <= 0) setSt(c, 'idle', 1.5); break; }
      default: setSt(c, 'idle', 1);
    }
  }

  /* ---------- pick up and throw ---------- */
  const airborne = c => c.st === 'held' || c.st === 'fly';
  function pickUp(c) { lastAct = simT; wake(c); setSt(c, 'held'); c.snack = null; c.toy = null; c.visit = 0; c.petUntil = 0; c.vy = 0; c.remote = null; c.pose.sqv -= 2; sound('critter_squeak', c, .6); emote('!', c.x, head(c), c.z, .32, .8); }
  function launch(c, vx, vz, vy) {
    const sp = Math.hypot(vx, vz), cap = 7; if (sp > cap) { vx *= cap / sp; vz *= cap / sp; }
    setSt(c, 'fly'); c.vx = vx; c.vz = vz; c.vy = vy != null ? vy : 2.4 + Math.min(cap, sp) * .22; c.thrown = Math.min(cap, sp); c.remote = null; c.bounced = 0; stats.thrown++; sound('critter_whirr', c, .5);
  }
  function flyStep(c, dt) {
    c.vy -= 10 * dt; c.y += c.vy * dt;
    const nx = clamp(c.x + c.vx * dt, BND.x0 + .4, BND.x1 - .4), nz = clamp(c.z + c.vz * dt, BND.z0 + .4, BND.z1 - .4);
    if (c.y < .6 && solid(nx, nz) && !solid(c.x, c.z)) { c.vx *= -.5; c.vz *= -.5; } else { c.x = nx; c.z = nz; }
    if (c.y > 0 || c.vy > 0) return;
    c.y = 0;
    // never land on a card or inside a rock: bounce on towards free ground
    if (!free(c.x, c.z) && c.bounced++ < 4) { const j = nearestFree(c.x, c.z), dx = cellX(j) - c.x, dz = cellZ(j) - c.z; c.vy = 3; const air = .6; c.vx = dx / air; c.vz = dz / air; c.pose.sqv -= 2.5; sound('critter_thud', c, .25); return; }
    if (!free(c.x, c.z)) { const j = nearestFree(c.x, c.z); c.x = cellX(j); c.z = cellZ(j); }
    c.gy = ground(c.x, c.z); c.pose.sqv -= 3.5; sound('critter_thud', c, .4); ctx.parts.burst(hooks.now(), c.x, c.gy + .12, c.z, [230, 220, 190], 12, { speed: 1.2, size: .1 });
    c.hx = visible(c.x, c.z, true, c) ? c.x : c.hx; if (c.hx === c.x) c.hz = c.z;
    if (c.thrown > 4 || Math.random() < .15) { setSt(c, 'dizzy', 2.6); sound(c.rig.voice, c, .3, .8); } else { setSt(c, 'idle', 1.6); c.shakeT = .7; }
  }

  /* ---------- playing with toys ---------- */
  function pickToy(c) { const l = toys.list.filter(t => !t.held && !t.mode && !t.on && t.y < .1 && Math.hypot(t.x - c.x, t.z - c.z) < 9); return l.length ? l[Math.random() * l.length | 0] : null; }
  function playWith(c, t) {
    const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz) || 1; c.pose.sqv += 2.5; sound(c.rig.voice, c, .35); setSt(c, 'happy', .8);
    if (role === 'guest') return;
    if (t.k === 'ball') toys.kick(t, dx / d * rand(3, 5), dz / d * rand(3, 5)); else if (t.k === 'coin') toys.flip(t); else if (t.k === 'die') toys.roll(t, 0, dx / d * 2.4, dz / d * 2.4);
    else if (t.k === 'bell') toys.ring(t, .7, false); else if (t.k === 'chip') toys.kick(t, dx / d * 1.6, dz / d * 1.6, 2.6); else { tickle(c); toys.act(t); }
  }
  function tickle(c) { if (busy(c) || c.st === 'giggle' || airborne(c) || c.st === 'dizzy') return; wake(c); setSt(c, 'giggle', 2); c.pose.sqv += 2.5; stats.tickles++; lastAct = simT; sound(c.rig.voice, c, .6, 1.25); sound('critter_love', c, .35); }
  // a held or drifting feather tickles whoever it touches
  function feathers() { for (const t of toys.list) { if (t.k !== 'feather' || !(t.held || Math.hypot(t.vx, t.vz) > .4 || t.y > .1)) continue; for (const c of cr) if (Math.hypot(c.x - t.x, c.z - t.z) < .45 + c.rig.radius * c.scale) tickle(c); } }
  function toyReact(kind, t) {
    lastAct = simT; if (role === 'guest') return; wakeAll();
    if (kind === 'ring') {
      stats.rings++; cr.forEach((c, i) => { if (busy(c) || airborne(c)) return; lookAt(c, t.x, t.z, 4); emote('!', c.x, head(c), c.z, .3, 1); const a = i / cr.length * 6.28 + .6; if (route(c, t.x + Math.cos(a) * 1.25, t.z + Math.sin(a) * 1.1)) { setSt(c, 'walk', 16); c.hurry = 2.4; } else setSt(c, 'stare', 2); });
      if (cr[0]) sound(cr[0].rig.voice, cr[0], .35);
    } else if (kind === 'rolled') cr.forEach((c, i) => { if (busy(c) || airborne(c) || Math.hypot(c.x - t.x, c.z - t.z) > 7) return; lookAt(c, t.x, t.z, 2); if (t.val === 6) cheer(c, i * .15); else if (t.val === 1) setSt(c, 'sad', 1.4); else setSt(c, 'stare', 1.2); });
    else for (const c of cr) { if (busy(c) || airborne(c) || Math.hypot(c.x - t.x, c.z - t.z) > 6) continue; lookAt(c, t.x, t.z, 2); if (c.st === 'idle') setSt(c, 'stare', 1.5); }
  }

  function place(c, dt) {
    const rig = c.rig, p = c.pose; p.st = c.st;
    // where to look: a point of interest, else the camera (the player)
    let lx = ctx.camera.position.x, lz = ctx.camera.position.z; if (c.lkT > 0) { c.lkT -= dt; lx = c.lookX; lz = c.lookZ; }
    const rel = angle(Math.atan2(lx - c.x, lz - c.z) - c.yaw);
    p.lookT = clamp(rel, -.9, .9); p.pitchT = c.lkT > 0 ? .05 : -.16;
    // resting creatures turn their body towards the player / point of interest
    if (c.st !== 'walk' && c.st !== 'eatgo' && c.st !== 'sleep' && c.st !== 'eat' && c.st !== 'hop' && c.st !== 'fly' && c.st !== 'dizzy' && role !== 'guest') { if (Math.abs(rel) > .55) { const s = clamp(rel, -dt * 2.6, dt * 2.6); c.yaw += s; p.turn = s * 20; } }
    if (c.y > 0 && !airborne(c) && role !== 'guest') c.y = Math.max(0, c.y - dt * 6);
    const lift = animate(rig, p, dt, simT) + (c.st === 'hop' ? Math.sin(c.jt * Math.PI) * .9 : 0);
    const gy = ground(c.x, c.z); c.gy += (gy - c.gy) * Math.min(1, dt * 14); if (dt >= .5) c.gy = gy;
    c.holder.position.set(c.x, c.gy, c.z); rig.root.position.y = lift * c.scale + c.y; rig.root.rotation.y = c.yaw;
    // dangling, tumbling through the air, shaking it off after the landing
    let tilt = 0; if (c.st === 'held') tilt = Math.sin(simT * 7.5 + c.i) * .2; else if (c.st === 'fly') tilt = clamp(-c.vx * .09, -.6, .6); else if (c.st === 'dizzy') tilt = Math.sin(simT * 5) * .13;
    if (c.shakeT > 0) { c.shakeT -= dt; tilt = Math.sin(c.shakeT * 48) * .22 * Math.min(1, c.shakeT * 2); }
    rig.root.rotation.z = tilt;
    dizzyStars(c);
    // plant the feet on sloped ground
    if (rig.walk !== 'float') { const s = Math.sin(c.yaw) * c.scale, co = Math.cos(c.yaw) * c.scale; for (let i = 0; i < rig.legs.length; i++) { const l = rig.legs[i], x = c.x + l.x * co + l.z * s, z = c.z - l.x * s + l.z * co; l.ground = clamp((ground(x, z) - gy) / c.scale, -.09, .09); } }
    const r = rig.radius * 2.6 * c.scale * (1 - Math.min(.5, lift * .6 + c.y * .3)); c.shadow.position.y = .045; c.shadow.scale.set(r, 1, r);
    if (c.st === 'walk' || c.st === 'eatgo') { c.stepT -= dt; if (c.stepT <= 0 && rig.walk !== 'float') { c.stepT = rig.walk === 'hop' ? .8 : .36; sound('critter_pad', c, .1); } }
  }

  /* ---------- dizzy stars and level of detail ---------- */
  const starTex = glyph(g => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 11 : 27; g[i ? 'lineTo' : 'moveTo'](32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.closePath(); g.fillStyle = '#ffe14a'; g.strokeStyle = '#7a4c00'; g.lineWidth = 5; g.stroke(); g.fill(); });
  const starMat = new THREE.SpriteMaterial({ map: starTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  function dizzyStars(c) {
    const on = c.st === 'dizzy';
    if (on && !c.stars) { c.stars = [0, 1, 2].map(() => { const s = new THREE.Sprite(starMat); s.renderOrder = 25; s.scale.setScalar(.3); ctx.parts.scene.add(s); return s; }); }
    if (!c.stars) return;
    c.stars.forEach((s, i) => { s.visible = on; const a = simT * 4.5 + i * 2.094; s.position.set(c.x + Math.cos(a) * .5, head(c) + .02 + Math.sin(a * 2) * .06, c.z + Math.sin(a) * .3); });
  }
  const dropStars = c => { if (c.stars) { for (const s of c.stars) ctx.parts.scene.remove(s); c.stars = null; } };
  // fur shells only as dense as the creature is big on screen (they are by far the most triangles)
  function lod(c) {
    if (!c.rig.shells.length) return;
    screen(c.x, c.gy, c.z, sa); screen(c.x, c.gy + c.rig.height * c.scale, c.z, sb); const px = Math.abs(sa.y - sb.y);
    const n = lodFull ? 8 : Math.min(coarse() ? 3 : 8, px > 260 ? 8 : px > 150 ? 5 : px > 60 ? 3 : 2);
    if (n === c.shells) return; c.shells = n;
    for (const s of c.rig.shells) { s.mesh.count = n; s.mesh.geometry = lodFull ? s.fine : s.coarse; s.uniform.value = n; }
  }

  /* ---------- snacks ---------- */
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
      cr.filter(c => c.st !== 'eat' && c.st !== 'eatgo' && c.st !== 'notice' && c.st !== 'hop' && c.st !== 'held' && c.st !== 'fly').sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).forEach((c, n) => {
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
  const toys = makeToys({ group, ctx, hooks, ground, solid, lost: (x, z, y) => lost(x, z, y), spot: (x, z) => { const i = nearSpot(x, z); return i < 0 ? null : [cellX(i), cellZ(i)]; }, nearestFree, cellX, cellZ, BND, shadowGeo, shadowMat, coarse, screen, role: () => role, cardRects: () => cardRects, sound: (n, o, I) => sound(n, o, I), react: toyReact, toCan: (x, z) => toCan(x, z), fromCan: (a, b) => fromCan(a, b), vel: (x, z) => vel(x, z) });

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
    cr.forEach((c, i) => { const p = toCan(c.x, c.z), v = vel(c.vxz, c.vzz), e = [i, q(p[0]), q(p[1]), Math.round((c.st === 'hop' ? Math.sin(c.jt * Math.PI) * .9 : c.y) * 100), Math.round(v[0] * 100), Math.round(v[1] * 100), Math.max(0, ST.indexOf(c.st)), 0]; if (c.lkT > 0) { const l = toCan(c.lookX, c.lookZ); e.push(q(l[0]), q(l[1])); } S.c.push(e); });
    for (const s of snacks) if (s.bites > 0) { const p = toCan(s.x, s.z); S.s.push([s.id, SK.indexOf(s.k), q(p[0]), q(p[1]), s.bites]); }
    toys.snapshot(S);
    return S;
  }
  function applySnapshot(s, tMs) { if (!s || s.v !== 2 || !Array.isArray(s.c)) return false; snaps.push({ t: tMs == null ? now() : +tMs, s, fresh: true }); while (snaps.length > 6) snaps.shift(); if (s.r) seed = s.r; return true; }
  function puppet(dt) {
    if (!snaps.length) return;
    const rt = now() - 130; let a = snaps[0], b = null; for (let i = 0; i < snaps.length; i++) { if (snaps[i].t <= rt) a = snaps[i]; else { b = snaps[i]; break; } }
    if (b === a) b = null; const k = b ? clamp((rt - a.t) / Math.max(1, b.t - a.t), 0, 1) : 0, A = a.s, B = b && b.s;
    for (const ea of A.c) { const c = cr[ea[0]]; if (!c || (drag && drag.c === c) || c.own > now()) continue; let eb = ea; if (B) for (const z of B.c) if (z[0] === ea[0]) eb = z;
      const w = fromCan((ea[1] + (eb[1] - ea[1]) * k) / 1000, (ea[2] + (eb[2] - ea[2]) * k) / 1000); let tx = w[0], tz = w[1];
      const air = ST[ea[6]] === 'held' || ST[ea[6]] === 'fly';
      if (!air && !free(tx, tz)) { const j = nearestFree(tx, tz); tx = cellX(j); tz = cellZ(j); }   // a Classic host walks on its table: stay beside the cards
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), far = d > 2.5, m = far ? 1 : Math.min(1, dt * 7);
      if (far && c.st !== 'hop') ctx.parts.burst(hooks.now(), c.x, c.gy + .4, c.z, [200, 225, 255], 10, { speed: 1, size: .1 });
      c.x += dx * m; c.z += dz * m; if (!air && !free(c.x, c.z)) { c.x = tx; c.z = tz; }
      const sp = dt > 0 ? d * m / dt : 0, cur = k > .5 ? eb : ea; c.pose.speed = !far && sp > .15 ? Math.min(sp, c.rig.speed * 1.6) : 0;
      if (c.pose.speed) { const face = Math.atan2(dx, dz) + (c.rig.walk === 'scuttle' ? 1.5708 : 0); c.yaw += angle(face - c.yaw) * Math.min(1, dt * 8); }
      let st = ST[cur[6]] || 'idle'; if (c.petUntil > now()) st = 'pet';
      if (st !== c.st) { if (st === 'cheer') sound(c.rig.voice, c, .4); else if (st === 'sad') sound('critter_sad', c, .3); else if (st === 'notice') emote('!', c.x, head(c), c.z); else if (st === 'eat') sound('critter_munch', c, .4); setSt(c, st); }
      if (st === 'pet' || st === 'cuddle') { c.emT -= dt; if (c.emT <= 0) { c.emT = .6; emote('heart', c.x, head(c) - .05, c.z, .26); } }
      if (st === 'sleep') { c.emT -= dt; if (c.emT <= 0) { c.emT = 1.4; emote('z', c.x + .25, head(c) - .2, c.z, .24, 2.2); } }
      c.y = (cur[3] || 0) / 100; if (cur.length > 8) { const l = fromCan(cur[8] / 1000, cur[9] / 1000); lookAt(c, l[0], l[1], .3); }
    }
    toys.puppet(A.y || [], B && B.y, k, dt);
    const last = snaps[snaps.length - 1]; if (!last.fresh) return; last.fresh = false; const S = last.s, seen = new Set();
    for (const e of S.s || []) { const w = fromCan(e[2] / 1000, e[3] / 1000); let s = snacks.find(z => z.id === e[0] && !z.pred) || snacks.find(z => z.pred && z.k === SK[e[1]] && Math.hypot(z.x - w[0], z.z - w[1]) < 2.5); if (!s) s = addSnack(w[0], w[1], SK[e[1]], .8, true); s.id = e[0]; s.pred = 0; s.life = 30; if (e[4] < s.bites) sound('critter_munch', s, .4); s.bites = e[4]; seen.add(s); }
    for (const s of snacks.slice()) if (!seen.has(s) && (!s.pred || now() - s.pred > 2600)) removeSnack(s);
    toys.latest(S);
  }
  function applyIntent(it, fromRemote) {
    if (!it || typeof it !== 'object' || !cr.length || (fromRemote && role === 'guest')) return false;
    const w = it.x != null ? fromCan(+it.x, +it.y) : null;
    let c = it.id && typeof it.id === 'string' ? cr.find(z => z.id === it.id) : null;
    if (!c && w && (it.t === 'pet' || it.t === 'tap')) c = cr.slice().sort((a, b) => Math.hypot(a.x - w[0], a.z - w[1]) - Math.hypot(b.x - w[0], b.z - w[1]))[0];
    let ok = false;
    switch (it.t) {
      case 'pet': case 'tap': if (c && !airborne(c)) { pet(c, true, it.t === 'pet'); ok = true; } break;
      case 'cdrag': if (c && w) { if (c.st !== 'held') pickUp(c); c.remote = { x: w[0], z: w[1], t: now() }; ok = true; } break;
      case 'throw': if (c) { launch(c, (+it.vx || 0) * (BND.x1 - BND.x0), (+it.vy || 0) * (BND.z1 - BND.z0)); ok = true; } break;
      case 'call': if (w) { call(w[0], w[1], true); ok = true; } break;
      case 'snack': if (w) { addSnack(w[0], w[1], it.k, 2, true); ok = true; } break;
      case 'tspawn': case 'tdrag': case 'tact': case 'tdel': case 'tclear': lastAct = simT; ok = toys.applyIntent(it, w); break;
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
    if (role !== 'guest') cr.forEach((c, i) => { if (busy(c) || airborne(c)) return; if (route(c, x + Math.cos(i * 2.1) * .9, z + Math.sin(i * 2.1) * .6)) { setSt(c, 'walk', 10); c.hurry = 1.6; } });
    if (!remote) say('call', x, z);
  }
  function feed(x, z, kind, fromY) { const s = addSnack(x, z, kind, fromY); say('snack', s.x, s.z, { k: s.k }); return s; }
  // a new toy from the tray (a guest shows it at once and asks the host)
  function spawnToy(k, x, z, o = {}) {
    if (solid(x, z) || toys.overCard(x, z, .1) || lost(x, z)) { const j = nearSpot(x, z); const i = j >= 0 ? j : nearestFree(x, z); x = cellX(i); z = cellZ(i); }
    const t = toys.create(k, x, z, { cid: role === 'guest' ? toys.cid() : 0, local: true, y: o.y }); if (!t) return null;
    t.born = now(); if (role === 'guest') t.pred = now() + 2200; lastAct = simT;
    if (k === 'ball') toys.kick(t, rand(-2, 2), rand(-.8, 2)); else if (k === 'feather') t.vy = .6;
    const v = vel(t.vx, t.vz); say('tspawn', t.x, t.z, { k, cid: t.cid, col: t.col, vx: r3(v[0]), vy: r3(v[1]) }); return t;
  }
  const throwBall = (x, z) => spawnToy('ball', x, z);
  const tid = t => t.id || t.cid;
  function useToy(t) { const r = t.k === 'coin' ? 1 + (Math.random() * 2 | 0) : t.k === 'die' ? 1 + (Math.random() * 6 | 0) : 0; toys.act(t, r); lastAct = simT; if (role === 'guest') { t.pred = now() + 2200; intent({ t: 'tact', id: tid(t), r }); } }
  function clearToys() { toys.clear(); if (role === 'guest') intent({ t: 'tclear' }); sound('toy_pop', null, .3); }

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

  /* ---------- tray: snacks and toys ---------- */
  let tray = null, drag = null, swallow = 0, tag = null, tagC = null, tagUntil = 0, hoverC = null;
  const LABEL = { cookie: 'Snack: cookie', berry: 'Snack: berry', star: 'Snack: star', coin: 'Coin: tap to flip, flick to spin', chip: 'Chip: stack them', die: 'Die: tap to roll', ball: 'Ball', bell: 'Bell: ring to call them', feather: 'Feather: tickle them', clear: 'Put all toys away' };
  const CSS = '.r3-tray{position:fixed;z-index:30;left:118px;top:var(--r3ty,48px);width:32px;height:32px;touch-action:none}.r3-tray button{width:34px;height:34px;padding:0;border-radius:50%;border:1px solid rgba(255,225,160,.45);background:rgba(28,22,40,.78);cursor:pointer;display:flex;align-items:center;justify-content:center;touch-action:none}.r3-tray button img{width:72%;height:72%;pointer-events:none}.r3-tray button:hover{background:rgba(80,60,30,.95);transform:scale(1.08)}.r3-tray .tg{width:32px;height:32px;font:16px/1 system-ui,sans-serif}.r3-tray .pop{display:none;position:absolute;left:0;top:38px;grid-template-columns:repeat(5,34px);gap:5px;padding:7px;border-radius:16px;background:rgba(24,18,36,.9);border:1px solid rgba(255,225,160,.4);box-shadow:0 8px 22px rgba(0,0,0,.45)}.r3-tray.open .pop{display:grid}.r3-tray-ghost{position:fixed;z-index:60;pointer-events:none;width:40px;height:40px;transform:translate(-50%,-70%);filter:drop-shadow(0 4px 5px rgba(0,0,0,.5))}'
    + '.r3-tag{position:fixed;left:0;top:0;z-index:29;pointer-events:none;opacity:0;transition:opacity .2s;display:flex;gap:6px;align-items:center;white-space:nowrap;padding:3px 10px 3px 8px;border-radius:12px;background:rgba(24,18,36,.88);border:1px solid rgba(255,225,160,.45);color:#fff;font:700 12px/16px system-ui,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.4)}.r3-tag i{font-style:normal;font-size:14px}.r3-tag small{color:#ffe3a8;font-weight:500;opacity:.85}';
  function styles() { if (!document.getElementById('r3-tray-css')) { const s = document.createElement('style'); s.id = 'r3-tray-css'; s.textContent = CSS; document.head.appendChild(s); } }
  function makeTray() {
    styles(); const el = document.createElement('div'); el.className = 'r3-tray';
    const btn = (into, cls, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.title = label; into.appendChild(b); return b; };
    const tg = btn(el, 'tg', 'Snacks and toys for the creatures'); tg.textContent = '\ud83d\udc3e'; tg.setAttribute('data-r3-tray', 'toggle'); tg.onclick = e => { e.stopPropagation(); el.classList.toggle('open'); };
    const pop = document.createElement('div'); pop.className = 'pop'; el.appendChild(pop);
    for (const k of SK.concat(TY, 'clear')) {
      const b = btn(pop, 'it', LABEL[k]); const im = document.createElement('img'); im.src = icon(k); im.alt = ''; b.appendChild(im);
      if (k === 'clear') { b.setAttribute('data-r3-toy', 'clear'); b.onclick = e => { e.stopPropagation(); clearToys(); }; continue; }
      b.setAttribute(SK.indexOf(k) >= 0 ? 'data-r3-snack' : 'data-r3-toy', k);
      b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); begin(e, { tray: k }); });
      b.addEventListener('click', e => { e.stopPropagation(); if (e.detail === 0) drop(k); });
    }
    return el;
  }
  function drop(k) {
    const c = cr.length ? cr[Math.random() * cr.length | 0] : null; let x = -9.8, z = 2;
    if (c) { let i = -1; for (let t = 0; t < 12; t++) { i = wanderSpot({ hx: c.x, hz: c.z }); if (i >= 0 && Math.hypot(cellX(i) - c.x, cellZ(i) - c.z) > .9) break; } if (i >= 0) { x = cellX(i); z = cellZ(i); } else { x = c.x + .8; z = c.z; } }
    if (TY.indexOf(k) >= 0) spawnToy(k, x, z); else feed(x, z, k, 2.2);
  }

  /* ---------- pointer: drag from the tray, drag toys, pick creatures up ---------- */
  function begin(e, what) {
    dragEnd();
    drag = Object.assign({ id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, ghost: null, sent: 0, lift: e.pointerType === 'touch' ? 34 : 0, hist: [] }, what);
    window.addEventListener('pointermove', dragMove, true); window.addEventListener('pointerup', dragUp, true); window.addEventListener('pointercancel', dragCancel, true);
  }
  const P = { x: 0, z: 0 };
  function dragMove(e) {
    const d = drag; if (!d || e.pointerId !== d.id) return;
    if (!d.moved) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return; d.moved = true; if (d.c) { pickUp(d.c); tagUntil = 0; } if (d.toy) toys.grab(d.toy); }
    if (e.cancelable) e.preventDefault();
    if (d.tray) { if (!d.ghost) { d.ghost = document.createElement('img'); d.ghost.className = 'r3-tray-ghost'; d.ghost.src = icon(d.tray); document.body.appendChild(d.ghost); } d.ghost.style.left = e.clientX + 'px'; d.ghost.style.top = e.clientY + 'px'; return; }
    // the ground point below the finger
    if (!groundAt(e.clientX, e.clientY - d.lift + (d.c ? 30 : 10), P)) return;
    d.hist.push({ x: P.x, z: P.z, t: performance.now() }); if (d.hist.length > 8) d.hist.shift();
    const o = d.c || d.toy; o.x = P.x; o.z = P.z; lastAct = simT;
    if (role === 'guest' && performance.now() - d.sent > 66) { d.sent = performance.now(); const p = toCan(o.x, o.z); intent(d.c ? { t: 'cdrag', id: d.c.id, x: r3(p[0]), y: r3(p[1]) } : { t: 'tdrag', id: tid(d.toy), x: r3(p[0]), y: r3(p[1]) }); }
  }
  function flick(d) { const h = d.hist, b = h[h.length - 1]; if (!b || performance.now() - b.t > 120) return [0, 0]; let a = h[0]; for (let i = h.length - 1; i >= 0; i--) { a = h[i]; if (b.t - h[i].t > 100) break; } const dt = Math.max(.03, (b.t - a.t) / 1000); let vx = (b.x - a.x) / dt * .6, vz = (b.z - a.z) / dt * .6; const sp = Math.hypot(vx, vz); if (sp > 8) { vx *= 8 / sp; vz *= 8 / sp; } return [vx, vz]; }
  function dragCancel(e) { const d = drag; if (!d || e.pointerId !== d.id) return; finish(d, [0, 0], e); }
  function dragUp(e) {
    const d = drag; if (!d || e.pointerId !== d.id) return;
    if (d.tray) { dragEnd(); e.stopPropagation(); if (!d.moved) { drop(d.tray); return; } const p = groundAt(e.clientX, e.clientY, { x: 0, z: 0 }); if (!p) return; if (TY.indexOf(d.tray) >= 0) spawnToy(d.tray, p.x, p.z, { y: 1.2 }); else feed(p.x, p.z, d.tray, 1.8); return; }
    finish(d, flick(d), e);
  }
  function finish(d, [vx, vz], e) {
    dragEnd();
    if (d.c) {
      if (!d.moved) { tagC = d.c; tagUntil = performance.now() + 2200; return; }     // a tap: the click pets it
      swallow = performance.now() + 400; if (d.c.st !== 'held') return;
      launch(d.c, vx, vz); if (role === 'guest') d.c.own = now() + 2000;
      const v = vel(vx, vz), it = { t: 'throw', id: d.c.id, vx: r3(v[0]), vy: r3(v[1]) }; intent(it); local(Object.assign({}, it));
    } else if (d.toy) {
      swallow = performance.now() + 400; const t = d.toy; if (toys.list.indexOf(t) < 0) return;
      if (!d.moved) { useToy(t); return; }
      // dropped on the tray button: put away
      if (tray && tray.isConnected) { const r = tray.getBoundingClientRect(); if (e.clientX > r.left - 6 && e.clientX < r.right + 6 && e.clientY > r.top - 6 && e.clientY < r.bottom + 6) { toys.remove(t); if (role === 'guest') intent({ t: 'tdel', id: tid(t) }); return; } }
      const res = toys.release(t, vx, vz);
      if (role === 'guest') { t.pred = now() + 2200; const p = toCan(t.x, t.z), v = vel(vx, vz); intent({ t: 'tdrag', id: tid(t), x: r3(p[0]), y: r3(p[1]), end: 1, vx: r3(v[0]), vy: r3(v[1]), r: res }); }
    }
  }
  function dragEnd() { if (drag && drag.ghost) drag.ghost.remove(); drag = null; window.removeEventListener('pointermove', dragMove, true); window.removeEventListener('pointerup', dragUp, true); window.removeEventListener('pointercancel', dragCancel, true); }
  // cards and legal targets always come first
  const claimed = (x, y) => { const h = hooks.pick && hooks.pick(x, y); return !!(h && (h.card || h.zone && h.zone.state)); };
  const eat = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  ctx.cv.addEventListener('pointerdown', e => {
    if (e.button > 0 || claimed(e.clientX, e.clientY)) return;
    const t = toys.hit(e.clientX, e.clientY); if (t) { eat(e); lastAct = simT; begin(e, { toy: t }); return; }
    const c = hit(e.clientX, e.clientY); if (c) { eat(e); lastAct = simT; begin(e, { c }); }
  }, true);
  ctx.cv.addEventListener('click', e => { if (performance.now() < swallow) { swallow = 0; eat(e); return; } const c = !claimed(e.clientX, e.clientY) && hit(e.clientX, e.clientY); if (c) { tagC = c; tagUntil = performance.now() + 2200; } }, true);
  ctx.cv.addEventListener('dblclick', e => { if (toys.hit(e.clientX, e.clientY)) eat(e); }, true);
  ctx.cv.addEventListener('touchmove', e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });
  ctx.cv.addEventListener('pointermove', e => { hoverC = e.pointerType === 'mouse' && !drag && !claimed(e.clientX, e.clientY) ? hit(e.clientX, e.clientY) : null; if (e.pointerType === 'mouse' && !drag && !hoverC && toys.hit(e.clientX, e.clientY)) requestAnimationFrame(() => { ctx.cv.style.cursor = 'grab'; }); });
  ctx.cv.addEventListener('pointerleave', () => { hoverC = null; });

  /* ---------- name and mood tag ---------- */
  function nameOf(c) { let h = seed >>> 0; for (let i = 0; i < c.id.length; i++) h = Math.imul(h ^ c.id.charCodeAt(i), 16777619) >>> 0; const L = NICK[c.kind]; return L[(h >>> 8) % L.length]; }
  function tagStep() {
    const s = window.RB && RB.UI && RB.UI._S, c = hoverC || (performance.now() < tagUntil ? tagC : null), show = !!(c && cr.indexOf(c) >= 0 && !(s && s.drag) && !drag);
    if (!tag) { if (!show) return; styles(); tag = document.createElement('div'); tag.className = 'r3-tag'; tag.innerHTML = '<i></i><b></b><small></small>'; }
    if (!show) { tag.style.opacity = '0'; return; }
    if (!tag.isConnected) document.body.appendChild(tag);
    const m = MOOD[c.st] || ['\ud83d\ude0c', 'content'], key = c.id + m[1] + seed;
    if (tag._k !== key) { tag._k = key; tag.children[0].textContent = m[0]; tag.children[1].textContent = nameOf(c); tag.children[2].textContent = NAMES[c.kind] + ' \u00b7 ' + m[1]; tag._w = 0; }
    screen(c.x, head(c) + (c.rig.walk === 'float' ? .25 : .2), c.z, sa); const w = tag._w || (tag._w = tag.offsetWidth), ht = tag.offsetHeight;
    tag.style.transform = 'translate(' + Math.round(clamp(sa.x - w / 2, 4, ctx.w - w - 4)) + 'px,' + Math.round(clamp(sa.y - ht, 4, ctx.h - ht - 4)) + 'px)'; tag.style.opacity = '1';
  }

  /* ---------- per frame ---------- */
  function update(dt) {
    if (!biome) return;
    dt = Math.min(dt, .1); simT += dt;
    spotT -= dt; const size = ctx.w + 'x' + ctx.h + Math.round(ctx.camera.position.y); if (size !== camKey) { camKey = size; spotT = Math.min(spotT, 0); } if (spotT <= 0) { spotT = 4; buildSpots(); }
    hudT -= dt; if (hudT <= 0 && ctx.w) { hudT = 1; clearHud(); }
    for (let i = 0; i < cr.length; i++) { const c = cr[i], x = c.x, z = c.z; if (role !== 'guest') { think(c, dt); c.vxz = dt > 0 ? (c.x - x) / dt : 0; c.vzz = dt > 0 ? (c.z - z) / dt : 0; } }
    if (role === 'guest') puppet(dt);
    else for (let i = 0; i < cr.length; i++) for (let j = i + 1; j < cr.length; j++) { const a = cr[i], b = cr[j]; if (airborne(a) || airborne(b)) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || .01, m = (a.rig.radius + b.rig.radius) * 1.05; if (d < m) { const k = (m - d) / d * Math.min(1, dt * 4) * .5; if (free(a.x - dx * k, a.z - dz * k)) { a.x -= dx * k; a.z -= dz * k; } if (free(b.x + dx * k, b.z + dz * k)) { b.x += dx * k; b.z += dz * k; } } }
    for (let i = 0; i < cr.length; i++) { place(cr[i], dt); lod(cr[i]); }
    stepSnacks(dt); toys.update(dt, simT); if (role !== 'guest') feathers(); tagStep();
    for (let i = 0; i < pool.length; i++) { const p = pool[i]; if (!p.s.visible) continue; p.t += dt; const u = p.t / p.life; if (u >= 1) { p.s.visible = false; continue; } p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt * (1 - u * .6); const k = p.size * (u < .15 ? u / .15 * 1.2 : 1.2 - Math.min(.2, (u - .15))); p.s.scale.set(k, k, 1); p.s.material.opacity = u > .65 ? (1 - u) / .35 : 1; }
    ambient.update(simT, dt, hooks.now, ctx.parts);
  }

  function sync(lay, view, env, b, a, t) {
    const changedEnv = env !== envGroup || b !== biome || t !== tier;
    if (changedEnv) {
      if (t !== tier) { for (const r of cache.values()) r.dispose(); cache.clear(); fitKey = ''; for (const c of cr) { group.remove(c.holder); dropStars(c); } cr.length = 0; }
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
  function hide() { if (tray && tray.isConnected) tray.remove(); if (tag) tag.remove(); hoverC = tagC = null; dragEnd(); mem = null; toys.clear(); for (const c of cr) dropStars(c); }

  return {
    group, sync, update, hide,
    hit, pet, call, groundAt, feed, throwBall, spawnToy, clearToys, toys,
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
      snacks: () => snacks.map(s => ({ id: s.id, k: s.k, bites: s.bites, x: s.x, z: s.z })), ball: () => { const b = toys.list.find(t => t.k === 'ball'); return b ? { x: b.x, z: b.z, id: b.id } : null; },
      toys: () => toys.list.map(t => ({ id: t.id, cid: t.cid, k: t.k, x: t.x, z: t.z, y: t.y, mode: t.mode, val: t.val, face: t.face, on: t.on, held: t.held })),
      onCard: () => toys.list.filter(t => !t.held && t.y < .05 && toys.overCard(t.x, t.z, 0)).length,
      toyScreen(id) { const t = toys.byId(id); return screen(t.x, ground(t.x, t.z) + t.y + t.d.th * .5, t.z, { x: 0, y: 0 }); },
      hud() { readHud(); return { rects: hud.length, covered: cr.filter(c => overlap(bodyRect(c.x, c.z, ...sizeOf(c)), hud)).map(c => c.kind), offscreen: cr.filter(c => !visible(c.x, c.z, false, c)).map(c => c.kind) }; },
      pickUp(i) { pickUp(cr[i]); }, launch(i, vx, vz) { launch(cr[i], vx, vz); }, visit(i) { const c = cr[i], v = visitSpot(c); if (v < 0 || !route(c, cellX(v), cellZ(v))) return null; setSt(c, 'walk', 14); c.visit = 1; return { x: cellX(v), z: cellZ(v) }; },
      // run the simulation without rendering
      step(sec, dt = 1 / 30) { for (let t = 0; t < sec; t += dt) update(dt); },
      idle(sec) { lastAct = simT - sec; },
      set(i, st, t = 3) { const c = cr[i]; if (c) setSt(c, st, t); },
      move(i, x, z) { const c = cr[i]; if (c) { c.x = x; c.z = z; c.gy = ground(x, z); setSt(c, 'idle', 3); } },
      screenOf(i) { const c = cr[i]; const o = screen(c.x, c.holder.position.y + c.rig.root.position.y + c.rig.height * c.scale * (c.rig.walk === 'float' ? .65 : .5), c.z, { x: 0, y: 0 }); return { x: o.x, y: o.y }; },
      entry: i => cr[i],
      // close-up of a spot of the world, straight into the canvas (screenshots)
      closeUp(x, z, dist = 3.4, up = .35) {
        const cam = new THREE.PerspectiveCamera(30, ctx.w / ctx.h, .1, 900), y = ground(x, z) + up, toC = Math.atan2(-x, 9 - z);
        cam.position.set(x + Math.sin(toC) * dist * .6, y + dist * .75, z + Math.cos(toC) * dist * .6); cam.lookAt(x, y, z); cam.updateMatrixWorld();
        const rd = ctx.renderer, tm = rd.toneMapping, ex = rd.toneMappingExposure; rd.toneMapping = THREE.ACESFilmicToneMapping; rd.toneMappingExposure = 1.05;
        rd.setRenderTarget(null); rd.render(ctx.world, cam); rd.autoClear = false; rd.render(ctx.parts.scene, cam); rd.autoClear = true; const url = ctx.cv.toDataURL('image/png'); rd.toneMapping = tm; rd.toneMappingExposure = ex; return url;
      },
      // close-up of one creature, straight into the canvas (screenshots)
      portrait(i, dist = 3.4) {
        const c = cr[i], cam = new THREE.PerspectiveCamera(30, ctx.w / ctx.h, .1, 900), h = c.rig.height * c.scale, y = c.holder.position.y + c.rig.root.position.y + h * (c.rig.walk === 'float' ? .6 : .48);
        const toC = Math.atan2(-c.x, 9 - c.z); c.yaw = toC - .35; c.rig.root.rotation.y = c.yaw; lodFull = true; c.shells = 0; lod(c);
        cam.position.set(c.x + Math.sin(toC) * dist, y + dist * .36, c.z + Math.cos(toC) * dist); cam.lookAt(c.x, y, c.z); cam.updateMatrixWorld();
        const rd = ctx.renderer, tm = rd.toneMapping; rd.toneMapping = THREE.ACESFilmicToneMapping; const ex = rd.toneMappingExposure; rd.toneMappingExposure = 1.05;
        rd.setRenderTarget(null); rd.render(ctx.world, cam); lodFull = false; c.shells = 0; const url = ctx.cv.toDataURL('image/png'); rd.toneMapping = tm; rd.toneMappingExposure = ex; return url;
      },
    },
  };
}
