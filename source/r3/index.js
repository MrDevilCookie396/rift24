// RB.R3 - "Graphics engine: New (Preview)". Read-only renderer over the DOM board that ui.js builds from Engine.viewFor;
// picks are forwarded as DOM events to the very same card / zone elements, so game behaviour is identical to Classic.
import * as THREE from 'three';
import { noiseTexture, canvas, canvasTex, rrect, clamp } from './util.js';
import { BIOMES, biomeFor } from './biomes.js';
import { buildWorld } from './env.js';
import { makeArena, HALF_W, HALF_D } from './arena.js';
import { makeCards } from './cards.js';
import { makePost } from './post.js';
import { collect } from './layout.js';
import { makeFx } from './fx.js';
import { makeStory } from './story.js';
import { makeCreatures } from './creatures.js';
import { bridgeCritters } from './creatures.bridge.js';
import { makeCardFaces, BADGE_LAYER } from './cardfaces.js';

const RB = window.RB = window.RB || {};
let clockOv = null; const now = () => clockOv != null ? clockOv : performance.now();
const calm = matchMedia('(prefers-reduced-motion: reduce)'), P = { x: 0, y: 0 };
const hash = k => { const m = new RegExp('[#&]' + k + '=([\\w.-]+)').exec(location.hash); return m ? m[1] : null; };
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
const supported = (() => { try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); if (!gl) return false; const x = gl.getExtension('WEBGL_lose_context'); x && x.loseContext(); return true; } catch (e) { return false; } })();

let story = null, ctx = null, raf = 0, dirty = true, failed = false, fpsCap = +hash('r3fps') || 0, biomeForce = hash('r3biome'), lastErr = '', forceTier = null;
const S = () => RB.UI && RB.UI._S;
const wanted = () => { if (!supported || failed) return false; const h = hash('r3'); if (h === '1') return ls.get('rb.r3') !== '0'; return ls.get('rb.r3') === '1' && h !== '0'; };
const tierNow = () => { const q = forceTier ?? hash('r3q'); if (q != null) return +q; const fx = (S() && S().fx) || 'voll'; const t = fx === 'aus' ? 0 : fx === 'reduziert' ? 1 : 2; return Math.min(t, matchMedia('(pointer: coarse)').matches ? 1 : 2); };
const viewMode = () => { const m = ls.get('rb.r3cam') || (RB.TiltView && RB.TiltView.get()) || 'top'; return CAMS[m] ? m : 'top'; };
const STATE = { ok: [[.05, .26, .13], .55, 3], hover: [[.15, .42, .22], .65, 0], hide: [[.24, .16, .5], .65, 0], bad: [[.38, .07, .05], .65, 0] };
// pitch / fov per view, band = share of the free height kept for landscape beyond the far edge; m* = small landscape screens
// lean = how far board cards are raised towards the camera: the same gentle angle for every card.
const CAMS = { top: { pitch: 56, fov: 32, band: .12, mp: 64, mb: .09, lean: .05 }, tilted: { pitch: 48, fov: 28, band: .1, mp: 57, mb: .03, lean: .09 }, seated: { pitch: 41, fov: 29, band: .15, mp: 50, mb: .05, lean: .13 } };

function init() {
  const cv = document.createElement('canvas'); cv.className = 'r3-canvas';
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!hash('r3test') });
  renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoft is gone: three swaps it on the first shadow pass and would recompile every program then renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); failed = true; stop(); });
  const hud = document.createElement('div'); hud.className = 'r3-hud';
  const camBtn = document.createElement('button'); camBtn.className = 'r3-cam btn sm'; camBtn.type = 'button'; camBtn.setAttribute('data-act', 'r3-cam');
  camBtn.onclick = e => { e.stopPropagation(); const order = ['top', 'tilted', 'seated'], next = order[(order.indexOf(viewMode()) + 1) % 3]; ls.set('rb.r3cam', next); api.setView(next); };
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .5, 900);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.shadow.camera.left = -26; sun.shadow.camera.right = 26; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26; sun.shadow.camera.far = 140; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1); world.add(sun, hemi);
  const arena = makeArena(); world.add(arena.group);
  const parts = makeFx(world);
  const cards = makeCards(renderer, { getImageUrl, onTexture: () => { dirty = true; }, fx: parts, now, origin: it => story.origin(it), motion: () => story.motion() }); world.add(cards.fx);
  const glowZones = new THREE.Group(); world.add(glowZones);
  ctx = { parts, shake: { t0: 0, amp: 0 }, safeBottom: 1e9, cv, renderer, hud, camBtn, world, camera, sun, hemi, arena, cards, glowZones, zonePool: [], zoneTex: zoneTexture(), noise: noiseTexture(), env: null, envKey: '', post: null, tier: -1, w: 0, h: 0, safe: '', labels: new Map(), layout: null,
    cam: { pitch: 63, fov: 32, dist: 24, ox: 0, oy: 0, tz: 0 }, camT: null, hover: null, hoverT: 0, pointer: null, pickT: 0, t: 0, last: 0, frames: 0, ms: 0, fps: 0, ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), v3: new THREE.Vector3(), patched: new Set() };
  story = makeStory(ctx, { now, S, calm, THREE });
  ctx.creatures = makeCreatures(ctx, { now, host: true, pick: (x, y) => pickAt(x, y) }); world.add(ctx.creatures.group);   // creatures hook `pick`: cards win over creatures / toys
  wireInput(cv);
}
function getImageUrl(defId) { const s = S(); if (s && !s.useImages) return null; let u = RB.Images && RB.Images.get(defId); if (!u) { try { u = RB.Engine.cardInfo(defId).imageUrl; } catch (e) { u = null; } } return u ? (RB.CardImg ? RB.CardImg.url(u) : u) : null; }
// Plain browser: card art is laid over the 3D cards as DOM images (cardfaces.js). Only if that layer cannot be built, say so.
let hint = null;
function imageHint() {
  if (hint || ls.get('rb.r3hint') || !ctx || !ctx.on) return;
  hint = document.createElement('div'); hint.className = 'r3-hint'; hint.textContent = 'Card art on the 3D board is not available in this browser';
  const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Dismiss');
  x.onclick = e => { e.stopPropagation(); ls.set('rb.r3hint', '1'); hint.remove(); };
  hint.appendChild(x); document.body.appendChild(hint);
}
function dropFaces() { if (ctx && ctx.dom) { ctx.dom.dispose(); ctx.dom = null; ctx.warmed = ''; } }
function domLayer() {
  const c = ctx; if (c.dom || c.domFailed || !c.cards.domArt) return c.dom;
  const fail = () => { c.domFailed = true; dropFaces(); imageHint(); };
  try {
    if (!(window.CSS && CSS.supports('transform-style', 'preserve-3d'))) throw new Error('no css 3d');
    c.dom = makeCardFaces({ preserve: !!hash('r3test'), onLost: fail }); c.cv.after(...c.dom.els); c.dom.setSize(c.w, c.h, c.renderer.getPixelRatio());
  } catch (e) { console.warn('[r3] card art layer: ' + e.message); fail(); }
  return c.dom;
}
function zoneTexture() { const c = canvas(256, 256), g = c.getContext('2d'); g.shadowColor = '#fff'; g.shadowBlur = 20; g.strokeStyle = '#fff'; g.lineWidth = 8; rrect(g, 24, 24, 208, 208, 18); g.stroke(); g.stroke(); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.03)'; g.fill(); return canvasTex(c); }

function setTier(t) {
  const c = ctx; c.tier = t; if (c.post) { c.post.dispose(); c.post = null; }
  c.post = makePost(c.renderer, c.world, c.camera, t);
  c.renderer.shadowMap.enabled = t > 0; c.sun.castShadow = t > 0; c.sun.shadow.mapSize.set(t === 2 ? 2048 : 1024, t === 2 ? 2048 : 1024); if (c.sun.shadow.map) { c.sun.shadow.map.dispose(); c.sun.shadow.map = null; }
  c.renderer.toneMapping = c.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  c.envKey = ''; c.w = 0;
}
function chooseBiome(v) {
  const bfs = v.battlefields || []; const inf = b => { try { return RB.Engine.cardInfo(b.card.defId); } catch (e) { return null; } };
  // the battlefield that I brought decides the landscape, the other one adds its accents
  const mine = bfs.find(b => b.card && b.card.owner === v.me) || bfs[0], other = bfs.find(b => b !== mine);
  return { biome: BIOMES[biomeForce] ? biomeForce : biomeFor(mine && inf(mine)), accent: other ? biomeFor(inf(other)) : null };
}
const musicBiome = b => { try { if (RB.Audio && RB.Audio.setBiome) RB.Audio.setBiome(b); } catch (e) { /* sound is optional */ } };
function ensureEnv(v) {
  const c = ctx, { biome, accent } = chooseBiome(v), key = biome + '|' + accent + '|' + c.tier;
  musicBiome(biome);
  if (key === c.envKey) return; c.envKey = key; c.biome = biome; c.accent = accent;
  if (c.env) { c.world.remove(c.env.group); c.env.dispose(); }
  const B = BIOMES[biome];
  c.env = buildWorld({ biome, accent, B, tier: c.tier, noise: c.noise }); c.world.add(c.env.group);
  c.world.fog = new THREE.FogExp2(B.fog[0], B.fog[1]);
  c.sun.color.set(B.sunCol); c.sun.intensity = B.sunI; const d = new THREE.Vector3(...B.sunDir).normalize(); c.sun.position.copy(d).multiplyScalar(60);
  c.hemi.color.set(B.hemi[0]); c.hemi.groundColor.set(B.hemi[1]); c.hemi.intensity = B.hemi[2];
  if (c.post) c.post.setLook(B); else c.renderer.toneMappingExposure = B.exposure;
  c.renderer.shadowMap.needsUpdate = true;
}

/* ---- nothing is built for the first time in the middle of an action ---- */
function warm() {
  const c = ctx, r = c.renderer, t0 = performance.now();
  const rt = c.post ? c.post.composer.readBuffer : null;   // the world is drawn into the HDR buffer: compile for that target
  c.parts.warm(() => {
    c.cards.warm(() => { r.setRenderTarget(null); r.compile(c.cards.scene, c.camera); r.compile(c.parts.scene, c.camera); if (c.dom) { c.dom.warm(c.cards.scene, c.parts.scene, c.camera); } },
      () => { const z = c.zonePool[0] || zoneMesh(0), was = z.visible; z.visible = true; r.setRenderTarget(rt); r.compile(c.world, c.camera); r.setRenderTarget(null); z.visible = was; });
  });
  c.warmMs = performance.now() - t0;
}
// the cards this player may see next: own hand, legend, champion, top of the trash
function prefetch(v) {
  const p = v.players[v.me]; if (!p) return; const ids = [];
  for (const z of ['hand', 'championZone', 'trash']) { const l = p[z]; for (const x of Array.isArray(l) ? l.slice(-10) : l ? [l] : []) if (x && x.defId) ids.push(x.defId); }
  ctx.cards.prefetch(ids);
}

/* ---- camera: fit the arena into the free area between header and hand ---- */
function safeArea(table) {
  const W = innerWidth, H = innerHeight, tr = table.getBoundingClientRect();
  let bottom = Math.min(H, tr.bottom);
  table.querySelectorAll('.hand-me .handrow .card').forEach(c => { if (c.closest('.peek')) return; const r = c.getBoundingClientRect(); if (r.height > 4) bottom = Math.min(bottom, r.top); });   // a raised (peeked) card must not shrink the board
  const compact = H < 520;
  bottom = Math.max(bottom, H * (compact ? .84 : .66));
  return { x: compact ? 2 : 6, y: Math.max(0, tr.top), w: W - (compact ? 4 : 12), bottom: bottom - (compact ? 2 : 30) };   // desktop: 30 px for the hint line above the hand
}
const FIT = [[-HALF_W - .12, 0, -HALF_D], [HALF_W + .12, 0, -HALF_D], [-HALF_W - .12, 0, HALF_D], [HALF_W + .12, 0, HALF_D], [-HALF_W, .5, -HALF_D], [HALF_W, .5, -HALF_D]];
function fitCamera(safe) {
  const c = ctx, mode = viewMode(), W = innerWidth, H = innerHeight, compact = H < 520, M = CAMS[mode];
  const pitch = compact ? M.mp : M.pitch, fov = M.fov, sh = safe.bottom - safe.y, avail = sh * (1 - (compact ? M.mb : M.band));
  const pts = FIT;
  const cam = new THREE.PerspectiveCamera(fov, W / H, .5, 900), p = pitch * Math.PI / 180, v = new THREE.Vector3();
  let lo = 6, hi = 120, box = null;
  for (let i = 0; i < 26; i++) {
    const d = (lo + hi) / 2; cam.position.set(0, Math.sin(p) * d, Math.cos(p) * d); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of pts) { v.set(...q).project(cam); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 - x0 > safe.w || y1 - y0 > avail) lo = d; else { hi = d; box = [x0, x1, y0, y1]; }
  }
  const cx = (box[0] + box[1]) / 2, by = safe.bottom;
  c.safeBottom = safe.bottom;
  c.camT = { pitch, fov, dist: hi, ox: cx - (safe.x + safe.w / 2), oy: box[3] - by };
  c.camBtn.textContent = '🎥 ' + mode[0].toUpperCase() + mode.slice(1);
}
function applyCamera(dt) {
  const c = ctx, a = c.cam, b = c.camT; if (!b) return false; const k = dt > .5 ? 1 : 1 - Math.exp(-dt * 5);
  const diff = Math.abs(a.pitch - b.pitch) + Math.abs(a.fov - b.fov) + Math.abs(a.dist - b.dist) + Math.abs(a.ox - b.ox) * .1 + Math.abs(a.oy - b.oy) * .1;
  for (const n of ['pitch', 'fov', 'dist', 'ox', 'oy']) a[n] += (b[n] - a[n]) * k;
  const p = a.pitch * Math.PI / 180, sway = calm.matches ? 0 : Math.sin(c.t * .11) * .06;
  let nx = 0, ny = 0; const sh = c.shake; if (sh.amp) { const q = (now() - sh.t0) / 380; if (q >= 1) sh.amp = 0; else if (q > 0) { const e = sh.amp * (1 - q) * (1 - q); nx = Math.sin(q * 41) * e; ny = Math.sin(q * 29 + 1) * e * .7; } }
  c.camera.fov = a.fov; c.camera.aspect = c.w / c.h; c.camera.position.set(sway + nx, Math.sin(p) * a.dist + ny, Math.cos(p) * a.dist); c.camera.lookAt(nx, 0, 0);
  c.camera.setViewOffset(c.w, c.h, a.ox, a.oy, c.w, c.h); c.camera.updateMatrixWorld();
  return diff > .05;
}

/* ---- DOM bridge ---- */
function project(x, y, z, out) { const v = ctx.v3.set(x, y, z).project(ctx.camera); out.x = (v.x + 1) / 2 * ctx.w; out.y = (1 - v.y) / 2 * ctx.h; return out; }
function rectFor(pts) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const o = {}; for (const q of pts) { project(q[0], q[1], q[2], o); x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); y0 = Math.min(y0, o.y); y1 = Math.max(y1, o.y); } return new DOMRect(x0, y0, x1 - x0, y1 - y0); }
const boxPts = (x, y, z, w, d, rot) => { const c = Math.cos(rot || 0), s = Math.sin(rot || 0); return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => { const u = a * w / 2, v = b * d / 2; return [x + u * c + v * s, y, z - u * s + v * c]; }); };
// make a hidden DOM element report the screen rect of its 3D counterpart (popovers, aim arrows, ability panel, flights follow it)
function patch(el, fn) { if (!el) return; el.__r3rect = fn; if (!ctx.patched.has(el)) { ctx.patched.add(el); el.getBoundingClientRect = function () { return this.__r3rect ? this.__r3rect() : Element.prototype.getBoundingClientRect.call(this); }; } }
function unpatchAll() { if (!ctx) return; for (const el of ctx.patched) { delete el.getBoundingClientRect; delete el.__r3rect; } ctx.patched.clear(); }

function zoneMesh(n) { const c = ctx, m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: c.zoneTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; c.zonePool[n] = m; c.glowZones.add(m); return m; }
function refresh() {
  const c = ctx, s = S(), table = s.el.table;
  const lay = collect(table, s); c.layout = lay;
  ensureEnv(s.view);
  c.arena.build(lay);
  story.beginApply(lay);
  c.creatures.sync(lay, s.view, c.env.group, c.biome, c.accent, c.tier);
  c.cards.apply(lay.items);
  for (const el of c.patched) if (!el.isConnected) { delete el.getBoundingClientRect; c.patched.delete(el); }
  for (const it of lay.items) {
    if (!it.el || it.el.classList.contains('ohand') || (it.el.classList.contains('pile') && !it.key.startsWith('ban'))) continue;
    const e = c.cards.entries.get(it.key); const fn = () => { const L = e.land ? [1.4, 1] : [1, 1.4]; return rectFor(boxPts(it.x, (it.y || 0) + .07, it.z, L[0] * it.s, L[1] * it.s, it.rot)); };
    if (it.el.classList.contains('card')) { patch(it.el, fn); patch(it.cw, fn); } else patch(it.el, fn);
  }
  for (const { el, zn } of lay.zoneEls) patch(el, () => rectFor(boxPts(zn.x, .05, zn.z, zn.w, zn.d)));
  // highlight frames for legal destinations / control / contested
  prefetch(s.view);
  let n = 0;
  const frame = (zn, col, pulse, op) => { const m = c.zonePool[n] || zoneMesh(n); n++; m.visible = true; m.position.set(zn.x, .05 + n * .001, zn.z); m.scale.set(zn.w * 1.21, 1, zn.d * 1.21); m.material.color.setRGB(col[0], col[1], col[2]); m.userData.pulse = pulse; m.userData.op = op; m.material.opacity = op; };
  for (const zn of lay.zones) {
    if (zn.kind === 'bf' && (zn.ctl || zn.contested)) frame(zn, zn.contested ? [.62, .34, .06] : zn.ctl === 'me' ? [.05, .2, .5] : [.48, .09, .06], zn.contested ? 3 : 0, .5);
    // calm, below the bloom threshold: where you may drop, where the pointer is, where you may not
    if (zn.state) { const [col, op, pulse] = STATE[zn.state]; frame(zn, col, pulse, op); }
  }
  for (; n < c.zonePool.length; n++) c.zonePool[n].visible = false;
  // labels
  const seen = new Set();
  for (const l of lay.labels) { let d = c.labels.get(l.key); if (!d) { d = { el: document.createElement('div') }; c.hud.appendChild(d.el); c.labels.set(l.key, d); } d.l = l; const cls = 'r3-lab ' + l.cls; if (d.cls !== cls) d.el.className = d.cls = cls; if (d.html !== l.html) d.el.innerHTML = d.html = l.html; seen.add(l.key); }
  for (const [k, d] of c.labels) if (!seen.has(k)) { d.el.remove(); c.labels.delete(k); }
  const safe = safeArea(table), sk = [innerWidth, innerHeight, viewMode(), Math.round(safe.y / 8), Math.round(safe.bottom / 14)].join();
  if (sk !== c.safe) { c.safe = sk; fitCamera(safe); }
}
function placeLabels() { for (const d of ctx.labels.values()) { project(d.l.x, d.l.y, d.l.z, P); const x = Math.round(P.x * 2), y = Math.round(P.y * 2); if (d.px !== x || d.py !== y) { d.px = x; d.py = y; d.el.style.transform = 'translate3d(' + x / 2 + 'px,' + y / 2 + 'px,0) translate(-50%,-50%)'; } } }

/* ---- picking ---- */
function pickAt(x, y) {
  const c = ctx; if (!c || !c.layout) return null;
  c.ndc.set(x / c.w * 2 - 1, 1 - y / c.h * 2); c.ray.setFromCamera(c.ndc, c.camera); c.cards.scene.updateMatrixWorld();
  const hit = c.ray.intersectObjects(c.cards.faces, false);
  if (hit.length) { let best = hit[0]; const e = best.object.userData.e; if (e.it.el) return { el: e.it.el, key: e.key, card: e.it }; }
  const r = c.ray.ray, t = -r.origin.y / r.direction.y; if (t > 0) { const px = r.origin.x + r.direction.x * t, pz = r.origin.z + r.direction.z * t;
    for (const { el, zn } of c.layout.zoneEls) if (Math.abs(px - zn.x) <= zn.w / 2 && Math.abs(pz - zn.z) <= zn.d / 2) return { el, zone: zn }; }
  return null;
}
function wireInput(cv) {
  const fwd = (Type, e, el, extra) => el.dispatchEvent(new Type(e.type, Object.assign({ bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, metaKey: e.metaKey }, extra)));
  cv.addEventListener('click', e => { e.stopPropagation(); const h = pickAt(e.clientX, e.clientY); ctx.creatures.activity();
    if (!h || !h.card && !(h.zone && h.zone.state)) { const cr = ctx.creatures.hit(e.clientX, e.clientY); if (cr) { ctx.creatures.pet(cr); return; } }   // cards and legal targets come first
    fwd(MouseEvent, e, h ? h.el : (S().el.table || document.body)); });
  // a double click on open ground calls the creatures over
  cv.addEventListener('dblclick', e => { const h = pickAt(e.clientX, e.clientY); if (h && (h.card || h.zone && h.zone.state) || ctx.creatures.hit(e.clientX, e.clientY)) return; const p = ctx.creatures.groundAt(e.clientX, e.clientY, { x: 0, z: 0 }); if (p) ctx.creatures.call(p.x, p.z); });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); const h = pickAt(e.clientX, e.clientY); if (h && h.card) fwd(MouseEvent, e, h.el); });
  cv.addEventListener('pointerdown', e => { const h = pickAt(e.clientX, e.clientY); if (!h || !h.card) return; e.stopPropagation(); fwd(PointerEvent, e, h.el, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary }); if (e.pointerType === 'mouse') e.preventDefault(); });
  cv.addEventListener('pointermove', e => { ctx.pointer = e.pointerType === 'mouse' ? [e.clientX, e.clientY] : null; });
  cv.addEventListener('pointerleave', () => { ctx.pointer = null; setHover(null); });
}
function setHover(h) {
  const c = ctx, key = h && h.card ? h.card.key : null; c.cv.style.cursor = h && (h.card || (h.zone && h.zone.state)) || c.pointer && c.creatures.hit(c.pointer[0], c.pointer[1]) ? 'pointer' : '';
  if (key === c.hover) return; c.hover = key; clearTimeout(c.hoverT);
  const X = RB.UI._X, s = S();
  if (!s.pinned && s.hoverEl && s.hoverEl.__r3rect) { s.hoverEl = null; X.hidePreview(); }
  if (key && h.card.id && !h.card.back) c.hoverT = setTimeout(() => { if (ctx.hover === key && !s.drag && !s.popover && !s.ap && h.el.isConnected) { s.hoverEl = h.el; s.pinned = false; X.showPreview(h.el); } }, 320);
}

/* ---- loop ---- */
function frame(now) {
  raf = requestAnimationFrame(frame);
  const c = ctx, s = S(); if (!c || !s) return;
  if (!s.inGame || !s.el.table || !s.el.table.isConnected || !s.view) { stop(); return; }
  if (document.hidden) return;
  const cap = fpsCap || (c.tier === 0 ? 30 : 0); if (cap && now - c.last < 1000 / cap - 2) return;
  const dt = c.last ? Math.min(.1, (now - c.last) / 1000) : 1; c.last = now;
  try { draw(dt); } catch (e) { lastErr = String(e && e.stack || e); console.error('[r3] ' + lastErr); failed = true; stop(); }
  c.frames++; if (!c.ms) { c.ms = now; c.f0 = c.frames; } else if (now - c.ms > 1500) { c.fps = (c.frames - c.f0) * 1000 / (now - c.ms); c.ms = now; c.f0 = c.frames; }
}
function draw(dt) {
  const c = ctx, t = tierNow(); if (t !== c.tier) { setTier(t); dirty = true; }
  c.t += dt;
  if (c.w !== innerWidth || c.h !== innerHeight) { c.w = innerWidth; c.h = innerHeight; const dpr = Math.min(devicePixelRatio || 1, [1, 1.5, 2][c.tier]); c.renderer.setPixelRatio(dpr); c.renderer.setSize(c.w, c.h, false); c.post && c.post.setSize(c.w, c.h, dpr); c.dom && c.dom.setSize(c.w, c.h, dpr); c.safe = ''; dirty = true; }
  if (dirty) { dirty = false; refresh(); if (dt >= 1) c.cam = Object.assign(c.cam, c.camT); }
  applyCamera(dt);
  if (c.pointer && !S().drag && c.t - c.pickT > .06) { c.pickT = c.t; setHover(pickAt(c.pointer[0], c.pointer[1])); }
  c.env.update(c.t); c.arena.update(c.t);
  c.env.uni.uPx.value = c.h * c.renderer.getPixelRatio() * .9;
  const lean = CAMS[viewMode()].lean, tms = now();
  c.cards.settle(story.trashOf);
  c.cards.update(dt, tms, c.hover, lean);
  c.parts.setPx(c.h * c.renderer.getPixelRatio() / (2 * Math.tan(c.camera.fov * Math.PI / 360)));
  story.update(tms);
  c.creatures.update(dt);
  c.parts.update(tms, dt, c.camera);
  for (let i = 0; i < c.zonePool.length; i++) { const m = c.zonePool[i]; if (m.visible && m.userData.pulse) m.material.opacity = m.userData.op * (.75 + .25 * Math.sin(c.t * m.userData.pulse)); }
  placeLabels();
  c.renderer.info.reset();
  c.renderer.autoClear = true;
  const dom = domLayer(); if (dom) c.camera.layers.set(0); else c.camera.layers.enable(BADGE_LAYER);
  const wk = c.tier + (dom ? 'd' : ''); if (c.warmed !== wk) { c.warmed = wk; warm(); }
  if (c.post) c.post.render(); else c.renderer.render(c.world, c.camera);
  c.renderer.autoClear = false; c.renderer.setRenderTarget(null); c.renderer.clearDepth(); c.renderer.render(c.cards.scene, c.camera); if (!dom) c.renderer.render(c.parts.scene, c.camera); c.renderer.autoClear = true;
  if (dom) dom.render(c.cards, c.camera, c.parts.scene, c.hover);   // card art over the faces, then badges and effects over that
}

let observer = null, observed = null, inSync = false;
function sync() {
  if (!wanted()) { if (ctx && ctx.on) stop(); return false; }
  const s = S(); if (!s || !s.inGame || !s.view || !s.el.table) return false;
  try {
    if (!ctx) init();
    const c = ctx, host = s.el.table.parentNode; if (c.cv.parentNode !== host) { host.insertBefore(c.cv, host.firstChild); host.insertBefore(c.hud, c.cv.nextSibling); host.appendChild(c.camBtn); if (c.dom) c.cv.after(...c.dom.els); }
    if (!c.on) { c.on = true; document.documentElement.classList.add('r3on'); c.last = 0; c.w = 0; c.safe = ''; }
    // class changes made without a re-render (drag hover, peek, target picking) also refresh the 3D board
    if (observed !== s.el.table) { if (observer) observer.disconnect(); observed = s.el.table; observer = new MutationObserver(() => { dirty = true; }); observer.observe(observed, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); }
    dirty = false; const first = c.tier < 0 || !c.w;
    if (!first) refresh(); else dirty = true;    // immediately, so rects of the new elements are valid for popovers / animations
    if (!raf) raf = requestAnimationFrame(frame);
    return true;
  } catch (e) { lastErr = String(e && e.stack || e); console.error('[r3] ' + lastErr); failed = true; stop(); return false; }
}
function stop() {
  musicBiome(null);
  if (raf) cancelAnimationFrame(raf), raf = 0;
  if (observer) observer.disconnect(), observer = null, observed = null;
  document.documentElement.classList.remove('r3on');
  if (!ctx) return;
  ctx.on = false; unpatchAll(); dropFaces(); ctx.parts.clear(); ctx.creatures.hide(); ctx.cards.dispose(); ctx.layout = null; clearTimeout(ctx.hoverT); ctx.hover = null;
  ctx.cv.remove(); ctx.hud.remove(); ctx.camBtn.remove();
  if (hint) { hint.remove(); hint = null; }
}

bridgeCritters(() => ctx && ctx.on ? ctx.creatures : null);
const api = RB.R3 = {
  supported, sync, stop,
  // the story layer: ui.js / fxstory.js route every moving effect here while the 3D board is shown
  get fx() { return ctx && ctx.on && story ? story : null; },
  get on() { return wanted(); },
  get active() { return !!(ctx && ctx.on); },
  setEnabled(v) { ls.set('rb.r3', v ? '1' : '0'); if (!v) stop(); },
  setView() { if (ctx) { ctx.safe = ''; dirty = true; } },
  // DOM element of the 3D card / zone under a screen point (drag & drop, aim arrows)
  domAt(x, y) { const e = document.elementFromPoint(x, y); if (!ctx || !ctx.on || e !== ctx.cv) return e; const h = pickAt(x, y); return h ? h.el : e; },
  debug: {
    get ctx() { return ctx; }, get faces() { return ctx && ctx.dom; }, get error() { return lastErr; },
    get creatures() { return ctx && ctx.creatures; },
    setFpsCap(n) { fpsCap = n; }, setTier(n) { forceTier = n; dirty = true; }, setBiome(b) { biomeForce = b; if (ctx) { ctx.envKey = ''; dirty = true; } },
    clock(ms) { clockOv = ms; return now(); },
    now,
    renderOnce(dt = 1) { if (ctx && ctx.on) { dirty = true; ctx.pickT = -1; draw(dt); return true; } return false; },
    pickAt: (x, y) => pickAt(x, y),
    screenOf(key) { const e = ctx.cards.entries.get(key); const o = {}; project(e.it.x, (e.it.y || 0) + .07, e.it.z, o); return o; },
    actors() { const c = ctx.cards; return { busy: c.busy, fx: ctx.parts.busy, leaving: c.leaving.length }; },
    pose(id) { const e = ctx.cards.get(id); if (!e) return null; const p = e.root.position, o = {}; project(p.x, p.y, p.z, o); return { x: p.x, y: p.y, z: p.z, s: e.root.scale.x, ry: e.root.rotation.y, visible: e.root.visible, moving: !!(e.anim || e.out || e.lunge), sx: o.x, sy: o.y }; },
    stats() { const c = ctx; if (!c) return null; return { tier: c.tier, fps: +c.fps.toFixed(1), frames: c.frames, biome: c.biome, accent: c.accent, cards: c.cards.entries.size, zones: c.layout ? c.layout.zones.map(z => z.kind) : [], calls: c.renderer.info.render.calls, tris: c.renderer.info.render.triangles, textures: c.renderer.info.memory.textures, geometries: c.renderer.info.memory.geometries, img: c.cards.stats }; },
  },
};
