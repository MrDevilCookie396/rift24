// The central stone/rune arena: platform, inlaid zone frames (painted from the layout), battlefield slabs, glow frames.
import * as THREE from 'three';
import { rng, fbm, canvas, canvasTex, rrect } from './util.js';

export const HALF_W = 8.95, HALF_D = 4.68;
function shapeRR(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
export { shapeRR };
function flatRR(w, h, r) { const g = new THREE.ShapeGeometry(shapeRR(w, h, r), 8), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); g.rotateX(-Math.PI / 2); return g; }

const PX = 112; // canvas pixels per world unit
let stoneCache = null;
function stoneBase(W, H) {
  if (stoneCache) return stoneCache;
  const c = canvas(W, H), g = c.getContext('2d'), R = rng(3);
  g.fillStyle = '#23242c'; g.fillRect(0, 0, W, H);
  const th = 118;
  for (let row = 0, y = 0; y < H; row++, y += th) for (let x = -R() * 150; x < W;) { const w = 120 + R() * 150, l = 66 + R() * 26, hue = 220 + R() * 30; g.fillStyle = `hsl(${hue},${7 + R() * 7}%,${l * .48}%)`; rrect(g, x + 3, y + 3, w - 6, th - 6, 9); g.fill(); g.strokeStyle = 'rgba(255,244,220,.16)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 8, y + th - 8); g.lineTo(x + 8, y + 7); g.lineTo(x + w - 8, y + 7); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(x + w - 6, y + 10); g.lineTo(x + w - 6, y + th - 6); g.lineTo(x + 12, y + th - 6); g.stroke(); x += w; }
  // grain, stains and moss
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if ((x & 1) || (y & 1)) continue; const n = fbm(x * .021, y * .021, 3), m = fbm(x * .006 + 31, y * .006, 3), k = (n - .47) * 46 + (R() - .5) * 14, ed = Math.min(x, W - x, y, H - y) / 190, moss = Math.max(0, m - .5 - ed * .22) * 3.2;
    for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) { const j = i + (yy * W + xx) * 4; d[j] = d[j] + k - moss * 34; d[j + 1] = d[j + 1] + k + moss * 16; d[j + 2] = d[j + 2] + k - moss * 30; } }
  g.putImageData(img, 0, 0); stoneCache = c; return c;
}
function runeGlyph(g, x, y, s, R) { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x, y + s); const n = 2 + (R() * 2 | 0); for (let i = 0; i < n; i++) { const a = y - s + R() * s * 2, d = R() < .5 ? -1 : 1; g.moveTo(x, a); g.lineTo(x + d * s * .65, a + (R() - .5) * s); } g.stroke(); }

function paintFloor(layout) {
  const W = Math.round(HALF_W * 2 * PX), H = Math.round(HALF_D * 2 * PX), c = canvas(W, H), g = c.getContext('2d'), e = canvas(W / 2, H / 2), eg = e.getContext('2d'), R = rng(8);
  g.drawImage(stoneBase(W, H), 0, 0); eg.fillStyle = '#000'; eg.fillRect(0, 0, W / 2, H / 2); eg.scale(.5, .5);
  const X = x => (x + HALF_W) * PX, Y = z => (z + HALF_D) * PX;
  // central rune circle
  g.save(); g.translate(W / 2, H / 2); eg.save(); eg.translate(W / 2, H / 2);
  [[g, 'rgba(214,190,128,.5)'], [eg, 'rgba(120,200,255,.5)']].forEach(([q, col]) => { q.strokeStyle = col; q.lineWidth = q === g ? 6 : 3; [2.55, 2.85, 1.2].forEach(r => { q.beginPath(); q.arc(0, 0, r * PX, 0, 7); q.stroke(); }); const RR = rng(5); q.lineWidth = q === g ? 5 : 3; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283; runeGlyph(q, Math.cos(a) * 2.7 * PX, Math.sin(a) * 2.7 * PX, 11, RR); } });
  g.restore(); eg.restore();
  // border inlay
  g.strokeStyle = 'rgba(201,168,92,.85)'; g.lineWidth = 9; rrect(g, 20, 20, W - 40, H - 40, 46); g.stroke(); g.lineWidth = 2.5; rrect(g, 38, 38, W - 76, H - 76, 34); g.stroke();
  eg.strokeStyle = 'rgba(96,180,255,.85)'; eg.lineWidth = 3; rrect(eg, 29, 29, W - 58, H - 58, 40); eg.stroke();
  // zone frames
  for (const z of layout.zones) {
    if (z.kind === 'bf') continue;
    const x = X(z.x - z.w / 2), y = Y(z.z - z.d / 2), w = z.w * PX, h = z.d * PX, mine = z.mine;
    g.fillStyle = 'rgba(8,10,18,.5)'; rrect(g, x, y, w, h, 18); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 8; rrect(g, x - 1, y - 1, w + 2, h + 2, 19); g.stroke();
    g.strokeStyle = mine ? 'rgba(143,190,235,.75)' : 'rgba(233,158,140,.7)'; g.lineWidth = 3.5; rrect(g, x + 4, y + 4, w - 8, h - 8, 14); g.stroke();
    g.strokeStyle = 'rgba(222,190,116,.95)'; g.lineWidth = 5; const k = 24;
    [[x + 4, y + 4, 1, 1], [x + w - 4, y + 4, -1, 1], [x + 4, y + h - 4, 1, -1], [x + w - 4, y + h - 4, -1, -1]].forEach(([px, py, sx, sy]) => { g.beginPath(); g.moveTo(px + sx * k, py); g.lineTo(px, py); g.lineTo(px, py + sy * k); g.stroke(); });
    if (z.label) { g.font = `600 ${Math.min(27, w / z.label.length * 1.35)}px "Cinzel", "Palatino Linotype", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(236,214,160,.66)'; g.fillText(z.label.toUpperCase(), x + w / 2, y + h / 2); }
  }
  return { map: canvasTex(c), emissive: canvasTex(e) };
}
function paintLane(w, d, color) {
  const W = Math.round(w * 96), H = Math.round(d * 96), c = canvas(W, H), g = c.getContext('2d'), R = rng(W + color.length);
  g.drawImage(stoneBase(Math.round(HALF_W * 2 * PX), Math.round(HALF_D * 2 * PX)), R() * 500, R() * 300, W * 1.1, H * 1.1, 0, 0, W, H);
  g.fillStyle = 'rgba(10,8,16,.34)'; g.fillRect(0, 0, W, H);
  const gr = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * .6); gr.addColorStop(0, color + '66'); gr.addColorStop(1, color + '08'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(222,190,116,.9)'; g.lineWidth = 8; rrect(g, 9, 9, W - 18, H - 18, 26); g.stroke(); g.lineWidth = 2; rrect(g, 24, 24, W - 48, H - 48, 18); g.stroke();
  g.strokeStyle = 'rgba(236,214,160,.3)'; g.lineWidth = 3; g.beginPath(); g.moveTo(34, H / 2); g.lineTo(W / 2 - 150, H / 2); g.moveTo(W / 2 + 150, H / 2); g.lineTo(W - 34, H / 2); g.stroke();
  g.lineWidth = 3; for (let i = 0; i < 12; i++) { const x = 60 + (W - 120) * i / 11; runeGlyph(g, x, 42, 7, R); runeGlyph(g, x, H - 42, 7, R); }
  return canvasTex(c);
}

export function makeArena() {
  const group = new THREE.Group();
  const side = new THREE.MeshStandardMaterial({ color: '#57545c', roughness: .9, flatShading: true });
  // only a low kerb: the terrain is raised to the floor, so the arena sits IN the landscape
  { const sh = shapeRR(HALF_W * 2 + .42, HALF_D * 2 + .42, .62); sh.holes.push(shapeRR(HALF_W * 2 - .02, HALF_D * 2 - .02, .45)); const g = new THREE.ExtrudeGeometry(sh, { depth: .2, bevelEnabled: true, bevelSize: .05, bevelThickness: .04, bevelSegments: 2, curveSegments: 6 }); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, side); m.position.y = -.2; m.receiveShadow = true; group.add(m); }
  const topMat = new THREE.MeshStandardMaterial({ roughness: .86, metalness: .04, emissive: '#ffffff', emissiveIntensity: .7 });
  const top = new THREE.Mesh(flatRR(HALF_W * 2, HALF_D * 2, .45), topMat); top.receiveShadow = true; top.position.y = .001; group.add(top);
  // corner braziers
  const bowl = new THREE.MeshStandardMaterial({ color: '#8a6d3a', roughness: .45, metalness: .7 });
  const flameM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, col: { value: new THREE.Color('#ff9a3c') } },
    vertexShader: 'uniform float uTime; varying float h; void main(){ vec3 p=position; h=p.y/.8+.5; float ph=modelMatrix[3].x*3.+modelMatrix[3].z; p.x+=sin(uTime*7.+p.y*9.+ph)*.06*h; p.z+=cos(uTime*6.+p.y*7.+ph)*.05*h; p.y*=1.+.18*sin(uTime*11.+ph); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform vec3 col; varying float h; void main(){ gl_FragColor=vec4(mix(vec3(1.,.9,.55),col,h)*2.2,(1.-h)*.85); }' });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const x = sx * (HALF_W + .5), z = sz * (HALF_D + .5);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(.3, .4, 1.3, 8), side); col.position.set(x, -.35, z); col.castShadow = true; const b = new THREE.Mesh(new THREE.CylinderGeometry(.42, .22, .3, 10), bowl); b.position.set(x, .42, z); b.castShadow = true;
    const f = new THREE.Mesh(new THREE.ConeGeometry(.26, .8, 9, 4, true), flameM); f.position.set(x, .95, z); group.add(col, b, f); });
  let tex = null, lanes = [], sig = '';
  const laneGeos = new Map();
  return {
    group,
    build(layout) {
      if (layout.sig === sig) return; sig = layout.sig;
      if (tex) { tex.map.dispose(); tex.emissive.dispose(); }
      tex = paintFloor(layout); topMat.map = tex.map; topMat.emissiveMap = tex.emissive; topMat.needsUpdate = true;
      lanes.forEach(m => { group.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }); lanes = [];
      for (const z of layout.zones) { if (z.kind !== 'bf') continue; const m = new THREE.Mesh(flatRR(z.w, z.d, .3), new THREE.MeshStandardMaterial({ map: paintLane(z.w, z.d, z.color), roughness: .82 })); m.position.set(z.x, .035, z.z); m.receiveShadow = true; group.add(m); lanes.push(m); }
      void laneGeos;
    },
    update(t) { flameM.uniforms.uTime.value = t; },
  };
}
