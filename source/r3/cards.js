// Cards as real 3D meshes: rounded slab + face texture (official image via CORS, else a generated face), badges as sprites, glow + soft shadow.
import * as THREE from 'three';
import { canvas, canvasTex, rrect, rng, hstr } from './util.js';
import { shapeRR } from './arena.js';
import { easeIO, easeOut } from './fx.js';

const DC = { Fury: '#e0452c', Calm: '#3fb67a', Mind: '#4a90e2', Body: '#e8902e', Chaos: '#9a58d8', Order: '#e4c74a' };
export const domColor = d => DC[d] || '#8c96aa';
const info = id => { try { return window.RB.Engine.cardInfo(id); } catch (e) { return null; } };
const clean = t => String(t || '').replace(/\[([^\]]+)\]/g, (m, k) => /^\d+$/.test(k) ? '(' + k + ')' : k.length === 1 ? ({ S: '⚔', A: '◆', T: '↻', E: '⚡', '>': '▸' }[k] || k) : k).replace(/\s*\([^()]{40,}\)/g, '');
function wrap(g, text, maxW, maxL) { const out = []; String(text).split('\n').forEach(par => { let line = ''; par.split(/\s+/).filter(Boolean).forEach(w => { const t = line ? line + ' ' + w : w; if (line && g.measureText(t).width > maxW) { out.push(line); line = w; } else line = t; }); if (line) out.push(line); }); if (out.length > maxL) { out.length = maxL; out[maxL - 1] += ' …'; } return out; }
const SERIF = '"Cinzel", "Palatino Linotype", Georgia, serif', SANS = 'system-ui, "Segoe UI", Roboto, sans-serif';

function artwork(g, x, y, w, h, doms, seed) {
  const R = rng(seed), c1 = domColor(doms[0]), c2 = domColor(doms[1] || doms[0]);
  g.save(); rrect(g, x, y, w, h, 14); g.clip();
  const bg = g.createLinearGradient(x, y, x + w * .4, y + h); bg.addColorStop(0, c1); bg.addColorStop(.55, '#182038'); bg.addColorStop(1, '#090d1a'); g.fillStyle = bg; g.fillRect(x, y, w, h);
  const gl = g.createRadialGradient(x + w * (.3 + R() * .4), y + h * .35, 4, x + w * .5, y + h * .4, w * .7); gl.addColorStop(0, 'rgba(255,250,225,.75)'); gl.addColorStop(.25, c2 + '88'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(x, y, w, h);
  for (let k = 0; k < 4; k++) { const t = k / 4, base = y + h * (.52 + t * .48); g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, base); for (let px = x; px < x + w;) { px += 18 + R() * 46; g.lineTo(Math.min(px, x + w), base - (R() * .24 + (1 - t) * .1) * h); } g.lineTo(x + w, y + h); g.closePath(); g.fillStyle = 'rgba(' + (8 + k * 4) + ',' + (11 + k * 5) + ',' + (26 + k * 6) + ',' + (.4 + t * .62) + ')'; g.fill(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,' + R() * .7 + ')'; g.beginPath(); g.arc(x + R() * w, y + R() * h, R() * 2.2, 0, 7); g.fill(); }
  g.restore(); rrect(g, x, y, w, h, 14); g.lineWidth = 4; g.strokeStyle = 'rgba(240,214,150,.8)'; g.stroke();
}
function orb(g, x, y, r, fill, text, ring = '#f2dca0') { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = r * .14; g.strokeStyle = ring; g.stroke(); g.fillStyle = '#fff'; g.font = `800 ${r * 1.35}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = r * .14; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(text, x, y + r * .06); g.fillText(text, x, y + r * .06); }
function frame(g, W, H, doms) {
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, domColor(doms[0])); gr.addColorStop(1, domColor(doms[1] || doms[0]));
  g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = '#10131f'; rrect(g, 14, 14, W - 28, H - 28, 20); g.fill();
}

function faceCanvas(defId) {
  const i = info(defId) || { name: defId, type: '' }, type = String(i.type || '').toLowerCase(), doms = i.domains || [], seed = hstr(defId);
  if (type.indexOf('battlefield') >= 0) {
    const W = 672, H = 480, c = canvas(W, H), g = c.getContext('2d'); frame(g, W, H, doms.length ? doms : ['Order']);
    artwork(g, 26, 26, W - 52, H - 52, doms.length ? doms : ['Calm', 'Order'], seed);
    g.fillStyle = 'rgba(8,10,20,.86)'; rrect(g, 34, 34, W - 68, 120, 14); g.fill();
    let fs = 74; do { g.font = `800 ${fs}px ${SERIF}`; fs -= 2; } while (g.measureText(i.name).width > W - 100 && fs > 30);
    g.fillStyle = '#ffe6ad'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i.name, W / 2, 96);
    g.font = `600 40px ${SANS}`; const lines = wrap(g, clean(i.text), W - 110, 5); g.fillStyle = 'rgba(8,10,20,.88)'; rrect(g, 34, H - 62 - lines.length * 50, W - 68, lines.length * 50 + 28, 14); g.fill();
    g.fillStyle = '#f6f8ff'; lines.forEach((l, k) => g.fillText(l, W / 2, H - 58 - (lines.length - 1 - k) * 50)); return { c, land: true };
  }
  const W = 480, H = 672, c = canvas(W, H), g = c.getContext('2d'); frame(g, W, H, doms.length ? doms : ['']);
  if (type === 'rune') {
    const d = doms[0] || (/(fury|calm|mind|body|chaos|order)/i.exec(defId) || [])[1]; const col = domColor(d && d[0].toUpperCase() + d.slice(1)); artwork(g, 26, 26, W - 52, H - 52, [d && d[0].toUpperCase() + d.slice(1)], seed);
    g.save(); g.translate(W / 2, H * .45); g.shadowColor = col; g.shadowBlur = 50; orb(g, 0, 0, 120, col, '◆'); g.restore();
    g.font = `800 60px ${SERIF}`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText((i.name || 'Rune').replace(/ Rune$/i, ''), W / 2, H - 120); g.font = `600 36px ${SANS}`; g.fillText('RUNE', W / 2, H - 68); return { c, land: false };
  }
  artwork(g, 26, 26, W - 52, 360, doms.length ? doms : [''], seed);
  g.fillStyle = 'rgba(10,13,24,.92)'; rrect(g, 24, 300, W - 48, 100, 14); g.fill(); g.strokeStyle = 'rgba(240,214,150,.7)'; g.lineWidth = 3; g.stroke();
  let fs = 66; do { g.font = `800 ${fs}px ${SERIF}`; fs -= 2; } while (g.measureText(i.name).width > W - 70 && fs > 34);
  g.fillStyle = '#fff3d4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i.name, W / 2, 338);
  g.font = `600 26px ${SANS}`; g.fillStyle = domColor(doms[0]); g.fillText(String(i.type || '').toUpperCase() + (doms.length ? ' · ' + doms.join(' / ').toUpperCase() : ''), W / 2, 378);
  g.font = `500 31px ${SANS}`; g.fillStyle = '#dfe4f2'; wrap(g, clean(i.text), W - 80, 6).forEach((l, k) => g.fillText(l, W / 2, 430 + k * 37));
  if (i.energy != null) orb(g, 70, 72, 48, '#2a5bb8', String(i.energy));
  const pw = i.power; const n = typeof pw === 'number' ? pw : Array.isArray(pw) ? pw.length : 0; for (let k = 0; k < n; k++) orb(g, 70, 150 + k * 48, 19, domColor(doms[0]), '');
  if (i.might != null) orb(g, W - 74, H - 74, 52, '#8a5a18', String(i.might));
  return { c, land: false };
}
let backCanvas = null;
function back() {
  if (backCanvas) return backCanvas; const W = 480, H = 672, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#c9a75c'; g.fillRect(0, 0, W, H); const gr = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 420); gr.addColorStop(0, '#2b4a8c'); gr.addColorStop(1, '#0b1330'); g.fillStyle = gr; rrect(g, 16, 16, W - 32, H - 32, 22); g.fill();
  g.strokeStyle = 'rgba(232,200,120,.85)'; g.lineWidth = 6; rrect(g, 40, 40, W - 80, H - 80, 16); g.stroke();
  g.save(); g.translate(W / 2, H / 2); for (const [r, n] of [[150, 4], [104, 4], [56, 4]]) { g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * 6.283 - 1.571; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * .8, Math.sin(a) * r * 1.15); } g.lineWidth = 7; g.stroke(); } g.fillStyle = '#8fd8ff'; g.beginPath(); g.arc(0, 0, 18, 0, 7); g.fill(); g.restore();
  return (backCanvas = c);
}
function glowTex() {
  const c = canvas(192, 256), g = c.getContext('2d'); g.shadowColor = '#fff'; g.shadowBlur = 26; g.strokeStyle = '#fff'; g.lineWidth = 9; for (let i = 0; i < 3; i++) { rrect(g, 34, 34, 124, 188, 14); g.stroke(); } return canvasTex(c);
}
function rimTex() {   // hairline rim for the hover state: thin and soft, no halo
  const c = canvas(192, 256), g = c.getContext('2d'); g.shadowColor = '#fff'; g.shadowBlur = 8; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3.5; rrect(g, 34, 34, 124, 188, 14); g.stroke(); return canvasTex(c);
}
function shadowTex() {
  const c = canvas(128, 160), g = c.getContext('2d'); g.shadowColor = 'rgba(0,0,0,1)'; g.shadowBlur = 22; g.shadowOffsetX = 200; g.fillStyle = '#000'; rrect(g, -200 + 22, 22, 84, 116, 14); g.fill(); return canvasTex(c);
}
export const backImage = () => backImage.url || (backImage.url = back().toDataURL());
// kept below the bloom threshold: a glow says 'you can', it never blinds
export const GLOW = { playable: [.16, .7, .32], movable: [.18, .46, .9], cand: [.14, .68, .9], picked: [.92, .72, .24], selected: [.92, .72, .24], targeted: [.92, .22, .16], act: [.5, .32, .88], hover: [.34, .29, .17], hidMine: [.3, .38, .9], hidFoe: [.92, .26, .16] };

export function makeCards(renderer, { getImageUrl, onTexture, fx: FX, now, origin, motion }) {
  const scene = new THREE.Scene(), fx = new THREE.Group(); // fx (glows, shadows) lives in the world scene so it blooms
  const texCache = new Map(), badgeCache = new Map(), entries = new Map(), faces = [];
  const stats = { imgOk: 0, imgFail: 0, domArt: 0 };
  // hosts whose pictures load, but not CORS-clean (plain browser): their art is shown as DOM faces (cardfaces.js)
  const noCors = new Set(), inApp = () => !!(window.RB.CardImg && window.RB.CardImg.inApp);
  const hostOf = u => { try { return new URL(u, location.href).host; } catch (e) { return ''; } };
  function domFace(t, url) {
    const im = new Image(); im.referrerPolicy = 'no-referrer';
    im.onload = () => { t.dom = { src: im.src, w: im.naturalWidth, h: im.naturalHeight }; noCors.add(hostOf(url)); stats.domArt++; onTexture && onTexture(); };
    im.onerror = () => { stats.imgFail++; }; im.src = url;
  }
  const geo = {};
  for (const [k, w, h] of [['p', 1, 1.4], ['l', 1.4, 1]]) {
    const body = new THREE.ExtrudeGeometry(shapeRR(w - .016, h - .016, .06), { depth: .026, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 2, curveSegments: 5 }); body.rotateX(-Math.PI / 2);
    const face = new THREE.ShapeGeometry(shapeRR(w - .012, h - .012, .062), 6), p = face.attributes.position, uv = face.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (w - .012) + .5, p.getY(i) / (h - .012) + .5); face.rotateX(-Math.PI / 2);
    geo[k] = { body, face, w, h };
  }
  const edge = new THREE.MeshBasicMaterial({ color: '#8d7440', toneMapped: false }), edgeSide = new THREE.MeshBasicMaterial({ color: '#4c3f24', toneMapped: false });
  const gTex = glowTex(), rim = rimTex(), sTex = shadowTex(), glowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const backT = canvasTex(back()), backM = new THREE.MeshBasicMaterial({ map: backT, toneMapped: false });

  function faceTex(defId) {
    let t = texCache.get(defId); if (t) return t;
    const f = faceCanvas(defId); t = { tex: canvasTex(f.c), land: f.land, img: false }; texCache.set(defId, t);
    const url = getImageUrl(defId);
    if (url && !inApp() && noCors.has(hostOf(url))) domFace(t, url);
    else if (url) { const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
      const fail = () => { if (inApp()) stats.imgFail++; else domFace(t, url); };
      const paint = () => { try {   // keep the card's orientation: a picture with the other orientation is turned by 90 degrees
          const c = canvas(t.land ? 744 : 512, t.land ? 533 : 715), g = c.getContext('2d');
          if ((im.width > im.height) !== t.land) { g.translate(c.width / 2, c.height / 2); g.rotate(t.land ? -Math.PI / 2 : Math.PI / 2); g.drawImage(im, -c.height / 2, -c.width / 2, c.height, c.width); } else g.drawImage(im, 0, 0, c.width, c.height);
          t.tex.dispose(); t.tex.image = c; t.tex.needsUpdate = true; renderer.initTexture(t.tex); t.img = true; stats.imgOk++; onTexture && onTexture();
        } catch (e) { fail(); } };
      im.onload = () => { (im.decode ? im.decode() : Promise.resolve()).then(paint, paint); };   // decoded off the main thread; no read-back (a crossOrigin picture that loads is CORS-clean)
      im.onerror = fail; im.src = url; }
    return t;
  }
  function badge(text, bg, ring) {
    const k = text + '|' + bg + '|' + (ring || ''); let m = badgeCache.get(k); if (m) return m;
    const c = canvas(128, 128), g = c.getContext('2d'); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.beginPath(); g.arc(64, 62, 54, 0, 7); g.fillStyle = bg; g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 7; g.strokeStyle = ring || '#f4e0a8'; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${text.length > 2 ? 52 : text.length > 1 ? 66 : 80}px ${SANS}`; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(text, 64, 66); g.fillText(text, 64, 66);
    m = new THREE.SpriteMaterial({ map: canvasTex(c), toneMapped: false, depthTest: false }); badgeCache.set(k, m); return m;
  }
  const leaving = [];
  let built = false, warmRig = null;
  // one of every card material (kept alive, so the programs stay compiled)
  function rig() {
    if (warmRig) return warmRig;
    const solid = new THREE.MeshBasicMaterial({ toneMapped: false, map: backT }), faded = new THREE.MeshBasicMaterial({ toneMapped: false, map: backT, transparent: true });
    const a = new THREE.Group(), b = new THREE.Group();
    a.add(new THREE.Mesh(geo.p.face, solid), new THREE.Mesh(geo.p.face, faded), new THREE.Mesh(geo.p.body, [edge, edgeSide])); const s = new THREE.Sprite(badge('1', '#333')); s.layers.set(1); a.add(s);
    b.add(new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })), new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: .6 })));
    return (warmRig = { a, b });
  }
  // card art the player is about to see (hand, piles on top) is drawn and uploaded while nothing moves
  const wanted = [], asked = new Set(); let idle = 0;
  const later = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(f, 60);
  function pump() { idle = 0; const id = wanted.shift(); if (id) { const t = faceTex(id); renderer.initTexture(t.tex); } if (wanted.length) idle = later(pump); }
  function create(it) {
    const faceM = new THREE.MeshBasicMaterial({ toneMapped: false });
    const root = new THREE.Group(), body = new THREE.Mesh(geo.p.body, [edge, edgeSide]), face = new THREE.Mesh(geo.p.face, faceM), badges = new THREE.Group();
    const under = new THREE.Mesh(geo.p.face, backM); under.rotation.z = Math.PI; under.position.y = -.012; under.visible = false;   // the back, seen while a card flips
    face.position.y = .038; root.add(body, face, under, badges);
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const shadow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: .6 }));
    glow.visible = false; glow.renderOrder = 3; shadow.renderOrder = 2; fx.add(shadow, glow); scene.add(root);
    const e = { key: it.key, root, body, face, under, badges, glow, shadow, faceM, sig: '', it, anim: null, out: null, lunge: null, shake: 0, punch: 0, land: false };
    face.userData.e = e; e.born = false; root.position.set(it.x, (it.y || 0) + .06, it.z); root.scale.setScalar(it.s); root.rotation.y = it.rot || 0; return e;
  }
  function destroy(e) { scene.remove(e.root); fx.remove(e.glow, e.shadow); e.faceM.dispose(); e.glow.material.dispose(); e.shadow.material.dispose(); }
  function style(e) {
    const it = e.it; let tex = backT, land = false; e.tx = null;
    if (!it.back && it.defId) { const t = e.tx = faceTex(it.defId); tex = t.tex; land = t.land; }
    if (e.faceM.map !== tex) { e.faceM.map = tex; e.faceM.needsUpdate = true; }
    e.land = land; const G = geo[land ? 'l' : 'p']; e.body.geometry = G.body; e.face.geometry = G.face; e.under.geometry = G.face;
    e.faceM.color.setScalar(it.dim ? .74 : 1); if (it.dim) e.faceM.color.b = .84;
    if (!!it.ghost !== e.faceM.transparent && !e.out) { e.faceM.transparent = !!it.ghost; e.faceM.opacity = it.ghost ? .72 : 1; e.faceM.needsUpdate = true; e.body.visible = !it.ghost; }
    const bs = it.badges || []; const turned = Math.abs(it.rot || 0) > 1; const sig = bs.map(b => b.join(',')).join(';') + land + turned;
    if (sig !== e.sig) { if (e.sig && motion()) e.punch = now(); e.sig = sig; e.badges.clear(); for (const [pos, text, bg, ring] of bs) { const s = new THREE.Sprite(badge(text, bg, ring)); const hw = (turned ? G.h : G.w) / 2 - .17, hh = (turned ? G.w : G.h) / 2 - .18; const p = { tl: [-hw, -hh], tr: [hw, -hh], bl: [-hw, hh], br: [hw, hh], c: [0, 0] }[pos]; s.position.set(p[0], .12, p[1]); s.scale.setScalar(pos === 'c' ? .55 : .43); s.renderOrder = 10; s.layers.set(1); e.badges.add(s); } }
    const g = it.glow && GLOW[it.glow]; e.glow.visible = !!g; if (g) { e.glow.material.opacity = .85; e.glow.material.map = gTex; e.glow.material.color.setRGB(g[0], g[1], g[2]); }
  }
  const poseOf = e => ({ x: e.root.position.x, y: e.root.position.y, z: e.root.position.z, rx: e.root.rotation.x, ry: e.root.rotation.y, rz: e.root.rotation.z, s: e.root.scale.x });
  function setPose(e, P) { e.root.position.set(P.x, P.y, P.z); e.root.rotation.set(P.rx, P.ry, P.rz); e.root.scale.setScalar(P.s); }
  const mix = (a, b, k, out) => { out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k; out.rx = a.rx + (b.rx - a.rx) * k; out.ry = a.ry + (b.ry - a.ry) * k; out.rz = a.rz + (b.rz - a.rz) * k; out.s = a.s + (b.s - a.s) * k; return out; };
  const TP = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 }, AP = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 };
  const leanY = (e, lean) => lean * .7 * e.it.s * (e.land ? .5 : .7);
  function target(e, hov, lean, out) {
    const it = e.it, tl = it.tilt != null ? it.tilt + lean * .5 : lean;
    out.x = it.x; out.z = it.z; out.y = (it.y || 0) + (hov ? .28 : it.glow === 'picked' || it.glow === 'selected' ? .2 : 0) + .06 + leanY(e, tl); out.rx = tl; out.ry = it.rot || 0; out.rz = 0; out.s = it.s * (hov ? 1.07 : 1);
    return out;
  }
  // position along a tween: from -> (via, held) -> to, on an arc
  function tween(a, to, t, out) {
    const p = Math.min(1, Math.max(0, (t - a.t0) / a.dur));
    if (a.via) {
      if (p < a.p1) { const k = easeIO(p / a.p1); mix(a.from, a.via, k, out); out.y += Math.sin(Math.PI * k) * a.arc * .5; }
      else if (p < a.p2) { mix(a.via, a.via, 0, out); const k = (p - a.p1) / (a.p2 - a.p1); out.s *= 1 + Math.sin(Math.PI * k) * .03; }
      else { const k = easeIO((p - a.p2) / (1 - a.p2)); mix(a.via, to, k, out); out.y += Math.sin(Math.PI * k) * a.arc; }
    } else { const k = a.snappy ? easeOut(p) : easeIO(p); mix(a.from, to, k, out); out.y += Math.sin(Math.PI * k) * a.arc; }
    const spin = a.spin || 0;
    if (spin && p > .55) { const k = (p - .55) / .45; out.ry += Math.sin(k * Math.PI * 2.5) * spin * (1 - k); }   // lands with a little twist that settles
    if (a.flip) out.rz += Math.PI * (1 - easeIO(Math.min(1, p / .7)));
    return p;
  }
  function start(e, from, delay, dur, o) {
    o = o || {}; const t = now();
    const a = e.anim = { t0: t + (delay || 0), dur: Math.max(1, dur), from, arc: o.arc != null ? o.arc : 1.1, spin: o.spin || 0, flip: !!o.flip, via: o.via || null, p1: o.p1 || 0, p2: o.p2 || 0, onLand: o.onLand || null, hideBefore: !!o.hideBefore, snappy: !!o.snappy, auto: !!o.auto };
    setPose(e, from); if (a.flip) e.root.rotation.z = Math.PI; e.under.visible = a.flip; return a;
  }
  // a card that left the board (or never was on it): it stays visible until its exit has played
  function leave(e, o) {
    const t = now();
    e.out = { kind: o.kind, t0: t + (o.delay || 0), dur: Math.max(60, o.dur || 620), to: o.to || null, from: poseOf(e), fired: false, done: o.done || null, auto: !!o.auto, arc: o.arc != null ? o.arc : 1.2, color: o.color || [190, 196, 214], via: o.via || null, face: o.face || null };
    e.anim = null; if (o.kind !== 'die' && o.kind !== 'auto') e.lunge = null;
    if (o.kind === 'deck' || o.face) e.under.visible = true;
  }
  function runExit(e, t) {
    const o = e.out, p = (t - o.t0) / o.dur, P = e.root.position;
    if (p < 0) return false;
    const w = (e.land ? 1.4 : 1) * e.root.scale.x, d = (e.land ? 1 : 1.4) * e.root.scale.x;
    if (o.kind === 'die') {
      if (p < .45) { const k = p / .45; P.x = o.from.x + Math.sin(k * 40) * .05 * (1 - k * .4); e.root.rotation.z = Math.sin(k * 26) * .07; e.faceM.color.setRGB(1, 1 - k * .75, 1 - k * .8); }
      else if (!o.fired) { o.fired = true; e.root.visible = e.shadow.visible = e.glow.visible = false; FX.shatter(t, o.from.x, o.from.y, o.from.z, o.color, w, d, 46); FX.burst(t, o.from.x, o.from.y + .2, o.from.z, [255, 120, 90], 22, { speed: 2.6 }); FX.ring(t, o.from.x, .08, o.from.z, [255, 120, 90], w * 1.8, d * 1.8);
        if (o.to) for (let i = 0; i < 18; i++) { const tx = o.to.x - o.from.x, tz = o.to.z - o.from.z; FX.particle(t + 260 + i * 14, 520, o.from.x, .3, o.from.z, tx * 2.6, 2.4, tz * 2.6, 6, [170, 176, 200], .14); } }
    } else if (o.kind === 'banish') {
      const k = Math.min(1, p); e.root.rotation.y = o.from.ry + k * k * 9; e.root.scale.setScalar(o.from.s * (1 - easeIO(k) * .97)); P.y = o.from.y + k * 1.1; e.faceM.color.setRGB(1 - k * .3, 1 - k * .65, 1);
      for (let i = 0; i < 2; i++) { const an = k * 17 + i * 3.14, r = (1 - k) * w + .15; FX.particle(t, 380, o.from.x + Math.cos(an) * r, P.y, o.from.z + Math.sin(an) * r, -Math.cos(an) * r, .5, -Math.sin(an) * r, 0, [184, 107, 255], .2); }
    } else {
      const k = Math.min(1, p), to = o.to || o.from;
      if (o.via) { if (k < .34) { mix(o.from, o.via, easeIO(k / .34), AP); AP.y += Math.sin(Math.PI * k / .34) * .5; } else if (k < .72) { mix(o.via, o.via, 0, AP); AP.s *= 1 + Math.sin((k - .34) / .38 * Math.PI) * .05; if (!o.fired) { o.fired = true; FX.burst(t, o.via.x, o.via.y, o.via.z, o.color, 30, { speed: 1.8, size: .1 }); } } else { const q = (k - .72) / .28; mix(o.via, to, easeIO(q), AP); AP.s *= 1 - q * .25; if (e.faceM.transparent === false) { e.faceM.transparent = true; e.faceM.needsUpdate = true; } e.faceM.opacity = 1 - q * q; e.body.visible = q < .35; if (Math.random() < .9) FX.particle(t, 420, AP.x + (Math.random() - .5) * AP.s, AP.y, AP.z + (Math.random() - .5) * AP.s, 0, .7, 0, 0, o.color, .16); } }
      else {
        // face: 'arrive' = travels face-down and turns up only once it is in the hand; 'up' / 'down' = turns over on the way
        const q = easeIO(o.face === 'arrive' ? Math.min(1, k / .68) : k); mix(o.from, to, q, AP); AP.y += Math.sin(Math.PI * q) * o.arc; if (o.kind === 'deck') AP.rz = Math.PI * Math.min(1, k * 1.6);
        if (o.face === 'arrive') { const f = Math.min(1, Math.max(0, (k - .72) / .28)); AP.rz = Math.PI * (1 - easeIO(f)); AP.y += Math.sin(Math.PI * f) * .25 * to.s; }
        else if (o.face === 'up') AP.rz = Math.PI * (1 - easeIO(Math.min(1, Math.max(0, (k - .45) / .4))));
        else if (o.face === 'down') AP.rz = Math.PI * easeIO(Math.min(1, Math.max(0, (k - .15) / .4)));
      }
      setPose(e, AP);
    }
    return p >= 1;
  }
  function step(e, t, dt, k, hoverKey, lean) {
    const it = e.it, p = e.root.position, hov = e.key === hoverKey && !e.anim, G = geo[e.land ? 'l' : 'p'];
    if (e.out) {
      const o = e.out, L = e.lunge; e.glow.visible = false;
      if (t < o.t0) { p.set(o.from.x, o.from.y, o.from.z); if (L && t >= L.t0) { const q = Math.min(1, (t - L.t0) / L.dur), env = q < .3 ? easeOut(q / .3) : .8; p.x += L.dx * env; p.z += L.dz * env; p.y += env * .3; L.env = env; } }
      else if (L) { o.from.x += L.dx * (L.env || 0); o.from.z += L.dz * (L.env || 0); e.lunge = null; }
      if (e.root.visible) { e.shadow.position.set(p.x + .1, .045, p.z + .14); e.shadow.material.opacity = .35; } else e.shadow.visible = false;
      return runExit(e, t); }
    target(e, hov, lean, TP);
    if (e.hideUntil) { if (t < e.hideUntil) { e.root.visible = e.shadow.visible = e.glow.visible = false; return false; } e.hideUntil = 0; e.root.visible = true; }
    const a = e.anim;
    if (a) {
      if (t < a.t0) { setPose(e, a.from); if (a.flip) e.root.rotation.z = Math.PI; e.root.visible = !a.hideBefore; }
      else {
        e.root.visible = true; const q = tween(a, TP, t, AP); setPose(e, AP);
        if (q >= 1) { e.anim = null; e.under.visible = false; e.root.rotation.z = 0; if (a.onLand) a.onLand(e); }
      }
    } else {
      p.x += (TP.x - p.x) * k; p.z += (TP.z - p.z) * k; p.y += (TP.y - p.y) * k;
      e.root.rotation.y += (TP.ry - e.root.rotation.y) * k; e.root.rotation.x += (TP.rx - e.root.rotation.x) * k; e.root.rotation.z += (0 - e.root.rotation.z) * k;
      e.root.scale.setScalar(e.root.scale.x + (TP.s - e.root.scale.x) * k);
    }
    const L = e.lunge; let ox = 0, oz = 0;
    if (L && t >= L.t0) { const q = (t - L.t0) / L.dur; if (q >= 1) e.lunge = null; else { const env = q < .28 ? easeOut(q / .28) : q < .72 ? 1 - .25 * Math.min(1, (q - .28) / .1) : .75 * (1 - easeIO((q - .72) / .28)); ox = L.dx * env; oz = L.dz * env; p.x += ox; p.z += oz; p.y += env * .35; } }
    if (e.shake) { const q = (t - e.shake) / 320; if (q >= 0) { if (q >= 1) { e.shake = 0; e.faceM.color.setScalar(it.dim ? .74 : 1); } else { const sx = Math.sin(q * 34) * .09 * (1 - q); p.x += sx; ox += sx; e.faceM.color.setRGB(1, .45 + .55 * q, .42 + .58 * q); } } }
    const sc = e.root.scale.x;
    e.badges.rotation.y = -e.root.rotation.y;
    if (e.punch) { const q = (t - e.punch) / 420; e.badges.scale.setScalar(1); const s = q >= 1 ? 1 : 1 + .55 * Math.sin(Math.PI * Math.max(0, q)); for (const b of e.badges.children) { const base = b.userData.s || (b.userData.s = b.scale.x); b.scale.setScalar(base * s); } if (q >= 1) e.punch = 0; }
    const h = Math.max(0, p.y - (it.y || 0) - .06 - leanY(e, e.root.rotation.x)), vis = e.root.visible;
    e.shadow.position.set(p.x + .07 + h * .2, (it.floor ?? .045), p.z + .09 + h * .15); e.shadow.rotation.y = e.root.rotation.y; e.shadow.scale.set(G.w * sc * (1.3 + Math.min(2, h) * .3), 1, G.h * sc * (1.25 + Math.min(2, h) * .25)); e.shadow.material.opacity = Math.max(0, .65 - h * .3); e.shadow.visible = vis && !it.noShadow;
    const lit = vis && !!(it.glow || hov); e.glow.visible = lit;
    if (lit) {
      const m = e.glow.material;
      if (!it.glow) { if (m.map !== rim) m.map = rim; const g = GLOW.hover; m.color.setRGB(g[0], g[1], g[2]); }
      const pul = 1 + Math.sin(t * .0034) * .012; e.glow.position.set(p.x, a ? p.y - .02 : (it.floor ?? .045) + .012, p.z); e.glow.rotation.y = e.root.rotation.y; e.glow.scale.set(G.w * sc * 1.55 * pul, 1, G.h * sc * 1.37 * pul);
    }
    return false;
  }
  const temps = new Map();   // cards that only exist for one flight (spell shown, card back drawn ...)
  return {
    scene, fx, entries, stats, faces, leaving, temps, poseOf,
    get domArt() { return noCors.size > 0; },
    warm(compileCards, compileWorld) { const r = rig(); scene.add(r.a); fx.add(r.b); compileCards(); compileWorld(); scene.remove(r.a); fx.remove(r.b); },
    prefetch(ids) { for (const id of ids) if (id && !asked.has(id)) { asked.add(id); wanted.push(id); } if (wanted.length && !idle) idle = later(pump); },
    apply(items) {
      const seen = new Set();
      for (const it of items) {
        let e = entries.get(it.key), isNew = !e;
        if (!e) {
          const i = leaving.findIndex(l => l.key === it.key); if (i >= 0) { e = leaving.splice(i, 1)[0]; e.out = null; e.root.visible = true; e.faceM.opacity = 1; e.body.visible = true; entries.set(it.key, e); }
          else { e = create(it); e.born = built; entries.set(it.key, e); }
        }
        e.it = it; style(e); seen.add(it.key);
        // never pop into place: a card that is new on the board flies in from where such a card comes from
        if (isNew && built && motion()) { const o = origin(it); if (o) { target(e, false, 0, TP); start(e, o.pose, o.delay || 0, o.dur || 420, { arc: o.arc != null ? o.arc : .9, flip: o.flip, hideBefore: true, auto: true, spin: o.spin, onLand: o.onLand }); e.root.visible = false; } }
      }
      for (const [k, e] of entries) if (!seen.has(k)) {
        entries.delete(k);
        if (e.it.key && /^(deck|oh|trash|ban|bf:|rdeck|hideghost)/.test(e.it.key) || !motion() || !built) destroy(e);
        else { leaving.push(e); leave(e, { kind: 'auto', auto: true }); }
      }
      built = true;
      faces.length = 0; for (const e of entries.values()) faces.push(e.face);
    },
    update(dt, t, hoverKey, lean = 0) {
      const k = 1 - Math.exp(-dt * 11); this.lean = lean;
      for (const e of entries.values()) { step(e, t, dt, k, hoverKey, lean); e.born = false; }
      for (let i = leaving.length - 1; i >= 0; i--) { const e = leaving[i]; if (step(e, t, dt, k, null, lean)) { const d = e.out.done; leaving.splice(i, 1); destroy(e); if (d) d(); } }
    },
    /* ---- actions, called by the story layer (index.js) right after the board was refreshed ---- */
    move(id, from, delay, dur, o) {
      const e = entries.get(id); if (!e) return false;
      const f = (e.born || (e.anim && e.anim.auto) || (o && o.force)) ? (from || (e.anim && e.anim.from) || poseOf(e)) : e.anim ? e.anim.from : poseOf(e);
      if (e.anim && e.anim.auto) o = Object.assign({}, o, { flip: (o && o.flip) || e.anim.flip });
      if (e.anim && e.anim.onLand && !(o && o.onLand)) o = Object.assign({}, o, { onLand: e.anim.onLand });
      start(e, f, delay, dur, o); return true;
    },
    exit(id, o) { const e = leaving.find(l => l.key === id); if (!e) return false; const from = e.out.from; leave(e, o); e.out.from = from; return true; },
    has(id) { return entries.has(id); },
    get(id) { return entries.get(id) || leaving.find(l => l.key === id) || null; },
    // stay where you are until `ms` from now (survivors wait for the fallen), then glide to the new slot
    hold(id, ms, dur) { const e = entries.get(id); if (!e || e.anim || ms <= 0) return false; start(e, poseOf(e), ms, dur || 460, { arc: .15 }); return true; },
    hideFor(key, ms) { const e = entries.get(key); if (e && ms > 0) e.hideUntil = now() + ms; },
    lunge(id, dx, dz, delay, dur) { const e = this.get(id); if (!e) return false; e.lunge = { t0: now() + delay, dur, dx, dz }; return true; },
    hit(id, delay) { const e = entries.get(id); if (e) e.shake = now() + delay; },
    temp(key, defId, from, o) {
      let e = temps.get(key); if (e) { const i = leaving.indexOf(e); if (i >= 0) leaving.splice(i, 1); destroy(e); }
      const it = { key, defId, back: !defId, x: from.x, y: 0, z: from.z, s: from.s, rot: 0, badges: [], noShadow: false };
      e = create(it); style(e); setPose(e, from); temps.set(key, e); leaving.push(e);
      if (o.face === 'arrive' || o.face === 'up') e.root.rotation.z = Math.PI;
      leave(e, o); e.out.from = from; e.out.done = () => { temps.delete(key); if (o.done) o.done(); };
      return e;
    },
    // make sure an entry that waits for a default exit gets one (called once per frame before update)
    settle(trashOf) { for (const e of leaving) if (e.out.kind === 'auto') { const to = trashOf(e.it); e.out.kind = to ? 'trash' : 'fade'; if (to) { e.out.to = to; e.out.dur = 520; } else { e.out.kind = 'die'; e.out.dur = 500; } } },
    finish(soft) {   // a click skips ahead: running flights end quickly, waiting ones start now
      const t = now();
      for (const e of entries.values()) { const a = e.anim; if (!a) { e.lunge = null; continue; } if (soft) { if (a.t0 > t) a.t0 = t; const left = a.t0 + a.dur - t; if (left > 120) { const p = (t - a.t0) / a.dur; a.dur = 120 / Math.max(.05, 1 - p); a.t0 = t - p * a.dur; } } else { e.anim = null; e.under.visible = false; e.root.visible = true; } }
      for (const e of leaving) { const o = e.out; if (o.t0 > t) o.t0 = t; const left = o.t0 + o.dur - t; if (left > (soft ? 150 : 0)) { const p = (t - o.t0) / o.dur; o.dur = (soft ? 150 : 1) / Math.max(.05, 1 - p); o.t0 = t - p * o.dur; } }
    },
    get busy() { let n = leaving.length; for (const e of entries.values()) if (e.anim || e.lunge || e.shake) n++; return n; },
    dispose() { built = false; for (const e of entries.values()) destroy(e); entries.clear(); for (const e of leaving) destroy(e); leaving.length = 0; temps.clear(); faces.length = 0; },
  };
}
