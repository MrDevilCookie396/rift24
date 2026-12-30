// Cards as real 3D meshes: rounded slab + face texture (official image via CORS, else a generated face), badges as sprites, glow + soft shadow.
import * as THREE from 'three';
import { canvas, canvasTex, rrect, rng, hstr } from './util.js';
import { shapeRR } from './arena.js';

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
function shadowTex() {
  const c = canvas(128, 160), g = c.getContext('2d'); g.shadowColor = 'rgba(0,0,0,1)'; g.shadowBlur = 22; g.shadowOffsetX = 200; g.fillStyle = '#000'; rrect(g, -200 + 22, 22, 84, 116, 14); g.fill(); return canvasTex(c);
}
export const GLOW = { playable: [0.25, 1.25, .5], movable: [.3, .75, 1.5], cand: [.25, 1.3, 1.7], picked: [2.2, 1.7, .5], selected: [2.2, 1.7, .5], targeted: [2, .35, .25], act: [.9, .55, 1.6], hover: [1.3, 1.2, .9], hidMine: [.5, .65, 1.8], hidFoe: [1.8, .4, .3] };

export function makeCards(renderer, { getImageUrl, onTexture }) {
  const scene = new THREE.Scene(), fx = new THREE.Group(); // fx (glows, shadows) lives in the world scene so it blooms
  const texCache = new Map(), badgeCache = new Map(), entries = new Map(), faces = [];
  const stats = { imgOk: 0, imgFail: 0 };
  const geo = {};
  for (const [k, w, h] of [['p', 1, 1.4], ['l', 1.4, 1]]) {
    const body = new THREE.ExtrudeGeometry(shapeRR(w - .016, h - .016, .06), { depth: .026, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 2, curveSegments: 5 }); body.rotateX(-Math.PI / 2);
    const face = new THREE.ShapeGeometry(shapeRR(w - .012, h - .012, .062), 6), p = face.attributes.position, uv = face.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (w - .012) + .5, p.getY(i) / (h - .012) + .5); face.rotateX(-Math.PI / 2);
    geo[k] = { body, face, w, h };
  }
  const edge = new THREE.MeshBasicMaterial({ color: '#8d7440', toneMapped: false }), edgeSide = new THREE.MeshBasicMaterial({ color: '#4c3f24', toneMapped: false });
  const gTex = glowTex(), sTex = shadowTex(), glowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const backT = canvasTex(back());

  function faceTex(defId) {
    let t = texCache.get(defId); if (t) return t;
    const f = faceCanvas(defId); t = { tex: canvasTex(f.c), land: f.land, img: false }; texCache.set(defId, t);
    const url = getImageUrl(defId);
    if (url) { const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
      im.onload = () => { try {   // keep the card's orientation: a picture with the other orientation is turned by 90 degrees
          const c = canvas(t.land ? 744 : 512, t.land ? 533 : 715), g = c.getContext('2d');
          if ((im.width > im.height) !== t.land) { g.translate(c.width / 2, c.height / 2); g.rotate(t.land ? -Math.PI / 2 : Math.PI / 2); g.drawImage(im, -c.height / 2, -c.width / 2, c.height, c.width); } else g.drawImage(im, 0, 0, c.width, c.height);
          g.getImageData(0, 0, 1, 1);   // throws if the picture is not CORS-clean: keep the generated face then
          t.tex.dispose(); t.tex.image = c; t.tex.needsUpdate = true; t.img = true; stats.imgOk++; onTexture && onTexture();
        } catch (e) { stats.imgFail++; } };
      im.onerror = () => { stats.imgFail++; }; im.src = url; }
    return t;
  }
  function badge(text, bg, ring) {
    const k = text + '|' + bg + '|' + (ring || ''); let m = badgeCache.get(k); if (m) return m;
    const c = canvas(128, 128), g = c.getContext('2d'); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.beginPath(); g.arc(64, 62, 54, 0, 7); g.fillStyle = bg; g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 7; g.strokeStyle = ring || '#f4e0a8'; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${text.length > 2 ? 52 : text.length > 1 ? 66 : 80}px ${SANS}`; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(text, 64, 66); g.fillText(text, 64, 66);
    m = new THREE.SpriteMaterial({ map: canvasTex(c), toneMapped: false, depthTest: false }); badgeCache.set(k, m); return m;
  }
  function create(it) {
    const faceM = new THREE.MeshBasicMaterial({ toneMapped: false });
    const root = new THREE.Group(), body = new THREE.Mesh(geo.p.body, [edge, edgeSide]), face = new THREE.Mesh(geo.p.face, faceM), badges = new THREE.Group();
    face.position.y = .038; root.add(body, face, badges);
    const glow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const shadow = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: .6 }));
    glow.visible = false; glow.renderOrder = 3; shadow.renderOrder = 2; fx.add(shadow, glow); scene.add(root);
    const e = { key: it.key, root, body, face, badges, glow, shadow, faceM, sig: '', it, fresh: true, lift: 0, hover: false, land: false };
    face.userData.e = e; root.position.set(it.sx ?? it.x, .9, it.sz ?? it.z); root.scale.setScalar(it.s); root.rotation.y = it.rot || 0; return e;
  }
  function style(e) {
    const it = e.it; let tex = backT, land = false;
    if (!it.back && it.defId) { const t = faceTex(it.defId); tex = t.tex; land = t.land; }
    if (e.faceM.map !== tex) { e.faceM.map = tex; e.faceM.needsUpdate = true; }
    e.land = land; const G = geo[land ? 'l' : 'p']; e.body.geometry = G.body; e.face.geometry = G.face;
    e.faceM.color.setScalar(it.dim ? .74 : 1); if (it.dim) e.faceM.color.b = .84;
    const bs = it.badges || []; const turned = Math.abs(it.rot || 0) > 1; const sig = bs.map(b => b.join(',')).join(';') + land + turned;
    if (sig !== e.sig) { e.sig = sig; e.badges.clear(); for (const [pos, text, bg, ring] of bs) { const s = new THREE.Sprite(badge(text, bg, ring)); const hw = (turned ? G.h : G.w) / 2 - .17, hh = (turned ? G.w : G.h) / 2 - .18; const p = { tl: [-hw, -hh], tr: [hw, -hh], bl: [-hw, hh], br: [hw, hh], c: [0, 0] }[pos]; s.position.set(p[0], .12, p[1]); s.scale.setScalar(pos === 'c' ? .55 : .43); s.renderOrder = 10; e.badges.add(s); } }
    const g = it.glow && GLOW[it.glow]; e.glow.visible = !!g; if (g) e.glow.material.color.setRGB(g[0], g[1], g[2]);
  }
  return {
    scene, fx, entries, stats, faces,
    apply(items) {
      const seen = new Set();
      for (const it of items) { let e = entries.get(it.key); if (!e) { e = create(it); entries.set(it.key, e); } e.it = it; style(e); seen.add(it.key); }
      for (const [k, e] of entries) if (!seen.has(k)) { scene.remove(e.root); fx.remove(e.glow, e.shadow); e.faceM.dispose(); e.glow.material.dispose(); e.shadow.material.dispose(); entries.delete(k); }
      faces.length = 0; for (const e of entries.values()) faces.push(e.face);
    },
    update(dt, t, hoverKey, lean = 0) {
      const k = 1 - Math.exp(-dt * 11);
      for (const e of entries.values()) {
        const it = e.it, p = e.root.position, hov = e.key === hoverKey;
        const ty = (it.y || 0) + (hov ? .42 : it.glow === 'picked' || it.glow === 'selected' ? .2 : 0), s = it.s * (hov ? 1.1 : 1);
        p.x += (it.x - p.x) * k; p.z += (it.z - p.z) * k; p.y += (ty + .06 + lean * .7 * it.s * (e.land ? .5 : .7) - p.y) * k;
        e.root.rotation.y += ((it.rot || 0) - e.root.rotation.y) * k; const tl = it.tilt != null ? it.tilt : lean; e.root.rotation.x += (tl - e.root.rotation.x) * k;
        const sc = e.root.scale.x + (s - e.root.scale.x) * k; e.root.scale.setScalar(sc);
        e.badges.rotation.y = -e.root.rotation.y;
        const G = geo[e.land ? 'l' : 'p'], h = Math.max(0, p.y - (it.y || 0) - .06 - lean * .7 * it.s * (e.land ? .5 : .7));
        e.shadow.position.set(p.x + .07 + h * .25, (it.floor ?? .045), p.z + .09 + h * .2); e.shadow.rotation.y = e.root.rotation.y; e.shadow.scale.set(G.w * sc * (1.3 + h * .4), 1, G.h * sc * (1.25 + h * .35)); e.shadow.material.opacity = .65 - h * .5; e.shadow.visible = !it.noShadow;
        if (e.glow.visible || hov) { const g = it.glow ? GLOW[it.glow] : GLOW.hover; if (hov && !it.glow) e.glow.material.color.setRGB(g[0], g[1], g[2]); e.glow.visible = !!(it.glow || hov); const pul = 1 + Math.sin(t * 3.4) * .012; e.glow.position.set(p.x, (it.floor ?? .045) + .012, p.z); e.glow.rotation.y = e.root.rotation.y; e.glow.scale.set(G.w * sc * 1.55 * pul, 1, G.h * sc * 1.37 * pul); }
      }
    },
    dispose() { this.apply([]); },
  };
}
