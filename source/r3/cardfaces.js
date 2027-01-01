// Browser fallback for card art: the image hosts send no CORS headers, so a plain browser may show the pictures but not use
// them as WebGL textures. Those card faces are DOM <img>s laid exactly over the 3D faces (CSS3DRenderer, same camera), and a
// second transparent canvas above them redraws what has to stay in front: badges, particles, damage numbers, arrows.
// Static face-down cards stay WebGL; cards in motion always get a DOM face, so the browser depth-sorts them among each other.
// Desktop / Android app never come here (cards.js only records DOM art outside the app).
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { backImage } from './cards.js';

const PPU = 300;   // css px per card unit; the css world is scaled by the same factor so the browser rasterises at this size
export const BADGE_LAYER = 1;

export function makeCardFaces({ preserve, onLost }) {
  const css = new CSS3DRenderer(), layer = css.domElement; layer.className = 'r3-faces';
  const cv = document.createElement('canvas'); cv.className = 'r3-over';
  const gl = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: preserve });
  gl.setClearColor(0, 0); gl.autoClear = false;
  let gone = false;
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!gone) onLost(); });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), used = new Map(), free = [], generated = new WeakMap();
  const turnX = new THREE.Matrix4().makeRotationX(-Math.PI / 2), turnBack = new THREE.Matrix4().makeRotationZ(Math.PI);
  const up = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
  // a generated face as a picture: encoded in the background (toDataURL in the middle of a flight stalls the frame)
  function encoded(c) {
    let g = generated.get(c); if (g) return g.src ? g : null;
    generated.set(c, g = { src: '', w: c.width, h: c.height }); c.toBlob(b => { if (b) g.src = URL.createObjectURL(b); }); return null;
  }

  function slot() {
    let s = free.pop(); if (s) return s;
    const el = document.createElement('div'), img = document.createElement('img'), tint = document.createElement('i'), shade = document.createElement('b');
    el.className = 'r3-face'; img.alt = ''; img.draggable = false; img.referrerPolicy = 'no-referrer'; el.append(img, tint, shade);
    const obj = new CSS3DObject(el); el.style.pointerEvents = 'none'; obj.matrixAutoUpdate = false; scene.add(obj);
    return { obj, el, img, tint, src: '', size: '', tintC: '', op: '' };
  }
  // the picture for what the card shows right now
  function picture(e, down, moving) {
    const t = down ? null : e.tx;
    if (t && t.dom) return t.dom;
    if (!moving) return null;
    if (!t) return { src: backImage(), w: 480, h: 672 };
    return encoded(t.tex.image);   // until it is ready the mesh underneath shows the very same face
  }
  function place(s, e, pic, down) {
    if (s.src !== pic.src) { s.img.src = s.src = pic.src; }
    const land = !down && e.land, w = (land ? 1.4 : 1) * PPU - .012 * PPU, h = (land ? 1 : 1.4) * PPU - .012 * PPU, turned = (pic.w > pic.h) !== land, size = w + 'x' + h + turned;
    if (size !== s.size) {
      s.size = size; s.el.style.width = w + 'px'; s.el.style.height = h + 'px';
      const iw = turned ? h : w, ih = turned ? w : h; Object.assign(s.img.style, { width: iw + 'px', height: ih + 'px', left: (w - iw) / 2 + 'px', top: (h - ih) / 2 + 'px', transform: turned ? 'rotate(' + (land ? -90 : 90) + 'deg)' : '' });
    }
    // the same tint / fade the WebGL face gets (exhausted, hit flash, leaving)
    const m = e.faceM, tint = col.copy(m.color).getStyle(), op = m.transparent ? m.opacity.toFixed(2) : '1';
    if (tint !== s.tintC) { s.tintC = tint; s.tint.style.background = tint; s.tint.style.display = tint === 'rgb(255,255,255)' ? 'none' : ''; }
    if (op !== s.op) { s.op = op; s.el.style.opacity = op; }
  }

  function sync(cards, camera, hoverKey) {
    const seen = new Set();
    for (const list of [cards.entries.values(), cards.leaving]) for (const e of list) {
      if (!e.root.visible) continue;
      const moving = !!(e.anim || e.out || e.lunge || e.shake || e.key === hoverKey || e.it.glow === 'picked' || e.it.glow === 'selected');
      const M = e.face.matrixWorld.elements; up.set(M[4], M[5], M[6]); pos.setFromMatrixPosition(e.face.matrixWorld);
      const down = up.dot(pos.sub(camera.position)) > 0;   // turned away from the camera: the card shows its back
      const pic = picture(e, down || !e.tx, moving); if (!pic) continue;
      let s = used.get(e); if (!s) used.set(e, s = slot());
      seen.add(e); place(s, e, pic, down || !e.tx);
      const o = s.obj; o.visible = true; o.matrix.copy(e.face.matrixWorld); if (down) o.matrix.multiply(turnBack); o.matrix.multiply(turnX);
      o.matrix.elements[12] *= PPU; o.matrix.elements[13] *= PPU; o.matrix.elements[14] *= PPU; o.matrixWorldNeedsUpdate = true;
    }
    for (const [e, s] of used) if (!seen.has(e)) { used.delete(e); s.obj.visible = false; free.push(s); }
  }

  return {
    els: [layer, cv], renderer: gl, slots: used,
    warm(cardScene, fxScene, camera) { backImage(); const mask = camera.layers.mask; camera.layers.set(BADGE_LAYER); gl.compile(cardScene, camera); camera.layers.mask = mask; gl.compile(fxScene, camera); },
    setSize(w, h, dpr) { css.setSize(w, h); gl.setPixelRatio(dpr); gl.setSize(w, h, false); },
    render(cards, camera, fxScene, hoverKey) {
      cards.scene.updateMatrixWorld(); sync(cards, camera, hoverKey);
      cam.copy(camera, false); cam.position.multiplyScalar(PPU); cam.near *= PPU; cam.far *= PPU; cam.updateMatrixWorld();
      css.render(scene, cam);
      const mask = camera.layers.mask;
      gl.clear(); camera.layers.set(BADGE_LAYER); gl.render(cards.scene, camera); camera.layers.mask = mask; gl.render(fxScene, camera);
    },
    dispose() { gone = true; layer.remove(); cv.remove(); used.clear(); free.length = 0; gl.dispose(); gl.forceContextLoss(); },
  };
}
