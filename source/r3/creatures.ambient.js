// Small wildlife: butterflies / glow moths over the meadows, a boids flock beyond the board, fish leaping off the sea cliffs.
import * as THREE from 'three';
import { rng } from './util.js';

const PAL = { highland: ['#8ff0ff', '#d8a8ff', '#a8ffd8'], cliffs: ['#fff0d0', '#ff9a50', '#ffd45e'], valley: ['#ffd23a', '#ff7ab0', '#7ac8ff'] };

export function makeAmbient(parent) {
  const group = new THREE.Group(); parent.add(group);
  const dummy = new THREE.Object3D(), col = new THREE.Color(), uTime = { value: 0 };
  // two wings in the xz plane; the vertex shader flaps them around the body axis
  function wingGeo(points) { const pos = []; for (const s of [-1, 1]) for (let i = 1; i < points.length - 1; i++) { const a = points[0], b = points[i], c = points[i + 1]; pos.push(a[0] * s, 0, a[1], b[0] * s, 0, b[1], c[0] * s, 0, c[1]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g; }
  function flapMat(rate, glow) {
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: !glow });
    m.onBeforeCompile = sh => { sh.uniforms.uTime = uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float ph=float(gl_InstanceID)*1.73; float a=sin(uTime*${rate.toFixed(1)}+ph)*.95; transformed.y+=abs(position.x)*sin(a); transformed.x*=cos(a); }`); };
    m.customProgramCacheKey = () => 'flap' + rate + glow; return m;
  }
  const bfGeo = wingGeo([[0, .02], [.17, .13], [.2, .02], [.06, -.01], [.13, -.11], [0, -.04]]);
  const birdGeo = wingGeo([[0, .2], [.12, .04], [.55, -.07], [.1, -.05], [0, -.18]]);
  let flies = null, birds = null, fish = null, biome = '', ground = null;
  const B = [], F = [], J = [], R = rng(57);
  function clear() { for (const m of [flies, birds]) if (m) { group.remove(m); m.material.dispose(); m.dispose(); } if (fish) { group.remove(fish); fish.traverse(o => { if (o.geometry) o.geometry.dispose(); }); fish.userData.mat.dispose(); } flies = birds = fish = null; B.length = F.length = J.length = 0; }
  return {
    group,
    set(b, tier, groundFn) {
      clear(); biome = b; ground = groundFn;
      const nb = tier === 2 ? 14 : tier === 1 ? 7 : 0, nf = tier === 2 ? 22 : tier === 1 ? 12 : 0;
      if (nb) {
        flies = new THREE.InstancedMesh(bfGeo, flapMat(14, b === 'highland'), nb); flies.frustumCulled = false; group.add(flies);
        for (let i = 0; i < nb; i++) { const side = i % 2 ? 1 : -1, back = i % 3 === 0; const hx = back ? R.r(-9, 9) : side * R.r(9.6, 12.5), hz = back ? R.r(-7.6, -5.4) : R.r(-4.5, 6); B.push({ hx, hz, h: R.r(.5, 1.8), ph: R() * 6.28, sp: R.r(.35, .8), rx: R.r(.6, 1.6), px: hx, pz: hz, g: Math.max(0, ground(hx, hz)) }); flies.setColorAt(i, col.set(PAL[b][i % 3]).multiplyScalar(b === 'highland' ? 1.9 : 1)); }
        birds = new THREE.InstancedMesh(birdGeo, flapMat(9, false), nf); birds.frustumCulled = false; group.add(birds);
        const bc = b === 'highland' ? '#cfeaff' : b === 'cliffs' ? '#fff6ea' : '#33303a';
        for (let i = 0; i < nf; i++) { F.push({ p: new THREE.Vector3(R.r(-12, 12), R.r(2.5, 5), R.r(-16, -9)), v: new THREE.Vector3(R.r(-2, 2), 0, R.r(-1, 1)) }); birds.setColorAt(i, col.set(bc)); }
      }
      if (b === 'cliffs' && tier > 0) {
        fish = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: '#9fd8e8', roughness: .25, metalness: .4, emissive: '#16384a' }); fish.userData.mat = mat;
        const body = new THREE.SphereGeometry(.28, 14, 10); body.scale(.5, .75, 1.6); const tail = new THREE.ConeGeometry(.2, .3, 4); tail.rotateX(Math.PI / 2); tail.scale(.2, 1, 1); tail.translate(0, 0, -.55);
        for (let i = 0; i < 3; i++) { const f = new THREE.Group(); f.add(new THREE.Mesh(body, mat), new THREE.Mesh(tail, mat)); f.visible = false; fish.add(f); J.push({ o: f, t: -R.r(1, 7), x: 0, z: 0, d: 1 }); }
        group.add(fish);
      }
    },
    update(t, dt, clock, parts) {
      uTime.value = t;
      if (flies) { for (let i = 0; i < B.length; i++) { const b = B[i], a = t * b.sp + b.ph; const x = b.hx + Math.sin(a) * b.rx + Math.sin(a * 2.7) * .25, z = b.hz + Math.sin(a * 1.4 + 1) * b.rx * .7; dummy.position.set(x, b.g + b.h + Math.sin(a * 3.1) * .22, z); dummy.rotation.set(-.35, Math.atan2(x - b.px, z - b.pz), 0, 'YXZ'); dummy.scale.setScalar(.9); b.px = x; b.pz = z; dummy.updateMatrix(); flies.setMatrixAt(i, dummy.matrix); } flies.instanceMatrix.needsUpdate = true; }
      if (birds && dt > 0) {
        const h = Math.min(dt, .05);
        for (let i = 0; i < F.length; i++) {
          const a = F[i]; let cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0, sx = 0, sy = 0, sz = 0, n = 0;
          for (let j = 0; j < F.length; j++) { if (i === j) continue; const o = F[j], dx = o.p.x - a.p.x, dy = o.p.y - a.p.y, dz = o.p.z - a.p.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 16) continue; n++; cx += dx; cy += dy; cz += dz; vx += o.v.x; vy += o.v.y; vz += o.v.z; if (d2 < 1.2) { sx -= dx; sy -= dy; sz -= dz; } }
          if (n) { a.v.x += (cx / n * .5 + (vx / n - a.v.x) * .9 + sx * 2.5) * h; a.v.y += (cy / n * .5 + (vy / n - a.v.y) * .9 + sy * 2.5) * h; a.v.z += (cz / n * .5 + (vz / n - a.v.z) * .9 + sz * 2.5) * h; }
          // keep circling over the land behind the board
          const tx = Math.sin(t * .17) * 9, tz = -12 + Math.cos(t * .23) * 3; a.v.x += ((tx - a.p.x) * .11 - (a.p.z - tz) * .06) * h; a.v.y += (3.6 - a.p.y) * .6 * h; a.v.z += ((tz - a.p.z) * .2 + (a.p.x - tx) * .05) * h;
          const sp = a.v.length() || 1; if (sp > 3.6) a.v.multiplyScalar(3.6 / sp); else if (sp < 1.8) a.v.multiplyScalar(1.8 / sp);
          a.p.addScaledVector(a.v, h);
          dummy.position.copy(a.p); dummy.rotation.set(-Math.asin(Math.max(-1, Math.min(1, a.v.y / 3))), Math.atan2(a.v.x, a.v.z), 0, 'YXZ'); dummy.scale.setScalar(.65); dummy.updateMatrix(); birds.setMatrixAt(i, dummy.matrix);
        }
        birds.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < J.length; i++) {
        const j = J[i]; j.t += dt;
        if (j.t < 0) continue;
        if (!j.o.visible) { // find open water
          let found = false; for (let k = 0; k < 12 && !found; k++) { const x = -11 - R() * 13, z = -4 - R() * 16; if (ground(x, z) < -6) { j.x = x; j.z = z; found = true; } }
          if (!found) { j.t = -3; continue; }
          j.d = R() < .5 ? -1 : 1; j.o.visible = true; j.t = 0; parts.ring(clock(), j.x, -5.1, j.z, [220, 245, 255], 2, 2, { life: 900, grow: 1 });
        }
        const u = j.t / 1.5; if (u >= 1) { parts.burst(clock(), j.x + j.d * 2.4, -5, j.z, [225, 245, 255], 18, { speed: 2, size: .18 }); parts.ring(clock(), j.x + j.d * 2.4, -5.1, j.z, [220, 245, 255], 2.4, 2.4, { life: 900 }); j.o.visible = false; j.t = -R.r(3, 9); continue; }
        j.o.position.set(j.x + j.d * 2.4 * u, -5.4 + Math.sin(u * Math.PI) * 2.6, j.z); j.o.rotation.set(-Math.cos(u * Math.PI) * 1.1, j.d * Math.PI / 2, 0, 'YXZ');
      }
    },
    dispose: clear,
  };
}
