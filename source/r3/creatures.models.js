// Original creature designs built at load time: smooth bodies from signed distance fields (surface nets), soft fur with
// shell layers on High, glossy eyes. No downloaded assets. Model space: facing +z, feet at y = 0, roughly 1 unit tall.
import * as THREE from 'three';

const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => t <= 0 ? a : t >= 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/* ---------- signed distance primitives ---------- */
const ell = (cx, cy, cz, rx, ry, rz) => { const m = Math.min(rx, ry, rz); const f = (x, y, z) => { const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz; const k0 = Math.sqrt(a * a + b * b + c * c), k1 = Math.sqrt(a * a / (rx * rx) + b * b / (ry * ry) + c * c / (rz * rz)); return k1 < 1e-6 ? -m : k0 * (k0 - 1) / k1; }; f.box = [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz]; return f; };
// tapered capsule from a to b with radii ra, rb
const cone = (a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-6; const f = (x, y, z) => { const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2, 0, 1); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t); }; f.box = [Math.min(a[0] - ra, b[0] - rb), Math.min(a[1] - ra, b[1] - rb), Math.min(a[2] - ra, b[2] - rb), Math.max(a[0] + ra, b[0] + rb), Math.max(a[1] + ra, b[1] + rb), Math.max(a[2] + ra, b[2] + rb)]; return f; };
const chain = (pts, radii) => pts.slice(1).map((p, i) => cone(pts[i], p, radii[i], radii[i + 1]));
// smooth union
function blend(parts, k) {
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of parts) for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], p.box[i]); box[i + 3] = Math.max(box[i + 3], p.box[i + 3]); }
  const f = (x, y, z) => { let d = parts[0](x, y, z); for (let i = 1; i < parts.length; i++) { const e = parts[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * .25; } return d; };
  f.box = box; return f;
}

/* surface nets over the field, normals from the gradient; paint(x,y,z,n) -> [r,g,b,fur] */
function mesh(f, cell, paint) {
  const pad = cell * 2, b = f.box, ox = b[0] - pad, oy = b[1] - pad, oz = b[2] - pad;
  const nx = Math.ceil((b[3] - b[0] + pad * 2) / cell) + 1, ny = Math.ceil((b[4] - b[1] + pad * 2) / cell) + 1, nz = Math.ceil((b[5] - b[2] + pad * 2) / cell) + 1;
  const val = new Float32Array(nx * ny * nz), idx = new Int32Array(nx * ny * nz).fill(-1), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[id(i, j, k)] = f(ox + i * cell, oy + j * cell, oz + k * cell) || 1e-6;
  const pos = [], nor = [], col = [], fur = [], ind = [], E = cell * .35;
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Array(8);
  const grad = (x, y, z) => { const gx = f(x + E, y, z) - f(x - E, y, z), gy = f(x, y + E, z) - f(x, y - E, z), gz = f(x, y, z + E) - f(x, y, z - E), l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0; for (let c = 0; c < 8; c++) { v[c] = val[id(i + CO[c][0], j + CO[c][1], k + CO[c][2])]; if (v[c] < 0) mask |= 1 << c; }
    if (!mask || mask === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, c] of ED) { if ((v[a] < 0) === (v[c] < 0)) continue; const t = v[a] / (v[a] - v[c]); x += CO[a][0] + (CO[c][0] - CO[a][0]) * t; y += CO[a][1] + (CO[c][1] - CO[a][1]) * t; z += CO[a][2] + (CO[c][2] - CO[a][2]) * t; n++; }
    x = ox + (i + x / n) * cell; y = oy + (j + y / n) * cell; z = oz + (k + z / n) * cell;
    let g = grad(x, y, z); const d = f(x, y, z); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; g = grad(x, y, z);
    idx[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(g[0], g[1], g[2]);
    const p = paint(x, y, z, g); col.push(p[0], p[1], p[2]); fur.push(p.length > 3 ? p[3] : 1);
  }
  const quad = (a, b2, c, d, flip) => { if (a < 0 || b2 < 0 || c < 0 || d < 0) return; if (flip) ind.push(a, c, b2, b2, c, d); else ind.push(a, b2, c, b2, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[id(i, j, k)] < 0;
    if (i < nx - 1 && s !== (val[id(i + 1, j, k)] < 0)) quad(idx[id(i, j - 1, k - 1)], idx[id(i, j, k - 1)], idx[id(i, j - 1, k)], idx[id(i, j, k)], !s);
    if (s !== (val[id(i, j + 1, k)] < 0)) quad(idx[id(i - 1, j, k - 1)], idx[id(i - 1, j, k)], idx[id(i, j, k - 1)], idx[id(i, j, k)], !s);
    if (s !== (val[id(i, j, k + 1)] < 0)) quad(idx[id(i - 1, j - 1, k)], idx[id(i, j - 1, k)], idx[id(i - 1, j, k)], idx[id(i, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aFur', new THREE.Float32BufferAttribute(fur, 1)); g.setIndex(ind);
  return g;
}

/* ---------- materials ---------- */
const NOISE = `float cH(vec3 p){p=fract(p*.3183099+vec3(.1,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float cN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(cH(i),cH(i+vec3(1,0,0)),f.x),mix(cH(i+vec3(0,1,0)),cH(i+vec3(1,1,0)),f.x),f.y),mix(mix(cH(i+vec3(0,0,1)),cH(i+vec3(1,0,1)),f.x),mix(cH(i+vec3(0,1,1)),cH(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
export function skinMaterial(look, o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? .82, metalness: 0, transparent: !!o.alpha, opacity: o.alpha || 1 });
  const shell = o.shell || 0, len = o.len || .04, grain = o.grain ?? .22, self = o.self ?? .16;
  m.onBeforeCompile = sh => {
    sh.uniforms.uRim = look.rim; sh.uniforms.uSelf = look.self; sh.uniforms.uPop = look.pop; sh.uniforms.uShells = m.userData.shells;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFur; varying vec3 vObj; varying float vH; uniform float uShells;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;' + (shell ? `\n{ float h=float(gl_InstanceID+1)/uShells; vH=h; transformed+=normal*(h*${len.toFixed(4)}*aFur); transformed.y-=h*h*${(len * .45).toFixed(4)}*aFur; }` : ' vH=0.;'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uRim; uniform float uSelf, uPop; varying vec3 vObj; varying float vH;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float g=cN(vObj*vec3(46.,30.,46.)); float g2=cN(vObj*11.);
        ${shell ? `float s=cN(vObj*70.); if(s<.28+vH*.5) discard; diffuseColor.rgb*=.86+vH*.34;` : `diffuseColor.rgb*=1.-${grain.toFixed(3)}*.5+${grain.toFixed(3)}*g;`}
        diffuseColor.rgb*=.93+.14*g2; }`)
      .replace('#include <opaque_fragment>', `{ float fr=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.4);
        outgoingLight+=diffuseColor.rgb*(uSelf+${self.toFixed(3)}); outgoingLight+=(diffuseColor.rgb*.55+uRim*.35)*fr*uPop*${(o.rim ?? .75).toFixed(3)}; }\n#include <opaque_fragment>`);
  };
  m.userData.shells = { value: shell || 1 };
  m.customProgramCacheKey = () => 'crit|' + [shell, len, grain, self, o.rim ?? .75].join();
  return m;
}
function eyeMaterial(iris) {
  return new THREE.ShaderMaterial({ uniforms: { iris: { value: new THREE.Color(iris) } },
    vertexShader: 'varying vec3 n; void main(){ n=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 iris; varying vec3 n;
      void main(){ vec3 d=normalize(n); vec3 col=vec3(.018,.012,.03); float r=length(d.xy);
        col=mix(col,iris*(.35+1.1*smoothstep(.35,-.7,d.y)),smoothstep(.8,.6,r)*smoothstep(.25,.75,r+(-d.y)*.35)*step(0.,d.z)*smoothstep(.35,-.5,d.y));
        col+=vec3(1.4)*smoothstep(.93,.955,dot(d,normalize(vec3(-.42,.52,.74))));
        col+=vec3(1.1)*smoothstep(.975,.987,dot(d,normalize(vec3(.46,-.3,.83))));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }` });
}
const glowMat = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

/* ---------- rig helpers ---------- */
function kit(tier, look) {
  const rig = { root: new THREE.Group(), body: new THREE.Group(), head: null, eyes: [], lids: [], ears: [], legs: [], wings: [], tail: [], parts: {}, geos: [], mats: new Set(), height: 1, radius: .42, shells: [], walk: 'walk', voice: 'critter_squeak', speed: 1.1, extra: null };
  rig.root.add(rig.body);
  const q = tier === 2 ? 1 : tier === 1 ? 1.3 : 1.75, mats = {};
  const mat = o => { const key = JSON.stringify(o); return mats[key] || (mats[key] = skinMaterial(look, o)); };
  rig.group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  rig.add = (parent, geo, material) => { const m = new THREE.Mesh(geo, material); parent.add(m); rig.geos.push(geo); rig.mats.add(material); return m; };
  // an SDF part; fur = { len } adds the shell layers on High
  rig.sdf = (parent, f, cell, paint, o = {}) => {
    const geo = mesh(f, cell * q, paint), m = rig.add(parent, geo, mat({ rough: o.rough, grain: o.grain, self: o.self, rim: o.rim, alpha: o.alpha }));
    if (o.fur && tier === 2) { const N = 8, sm2 = mat({ shell: N, len: o.fur, rough: o.rough, self: o.self, rim: o.rim }), low = mesh(f, cell * q * 1.6, paint), s = new THREE.InstancedMesh(low, sm2, N); rig.geos.push(low); rig.shells.push({ mesh: s, fine: geo, coarse: low, uniform: sm2.userData.shells }); const I = new THREE.Matrix4(); for (let i = 0; i < N; i++) s.setMatrixAt(i, I); s.frustumCulled = false; parent.add(s); rig.mats.add(sm2); }
    return m;
  };
  rig.eye = (parent, x, y, z, r, iris, yaw = 0, pitch = 0) => { const g = rig.group(parent, x, y, z); g.rotation.set(-pitch, yaw, 0, 'YXZ'); const inner = rig.group(g); const geo = new THREE.SphereGeometry(r, tier ? 24 : 14, tier ? 18 : 10); rig.add(inner, geo, mats['eye' + iris] || (mats['eye' + iris] = eyeMaterial(iris))); rig.eyes.push(inner); return g; };
  // a smile drawn on the surface of field f at height y
  rig.smile = (parent, f, y, half, hex) => { const pts = []; for (let i = 0; i <= 8; i++) { const x = (i / 4 - 1) * half, yy = y + x * x / (half * half) * half * .38; let z = .7; while (z > 0 && f(x, yy, z) > 0) z -= .004; pts.push(new THREE.Vector3(x, yy, z + .004)); } rig.add(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .0085, 6), mats['s' + hex] || (mats['s' + hex] = new THREE.MeshBasicMaterial({ color: hex }))); };
  // closed-eye arc shown while blinking / happy / asleep
  rig.lid = (eyeGroup, r, hex = '#241625') => { const geo = new THREE.TorusGeometry(r * .78, r * .14, 6, 14, Math.PI); const m = rig.add(eyeGroup, geo, mats['lid' + hex] || (mats['lid' + hex] = new THREE.MeshBasicMaterial({ color: hex }))); m.position.z = r * .93; m.visible = false; rig.lids.push(m); return m; };
  return rig;
}
const blush = (col, x, y, z, cx, cy, cz, r = .065) => { const d = Math.hypot(Math.abs(x) - cx, y - cy, z - cz); return mix(col, [col[0] * .3 + .65, col[1] * .25 + .18, col[2] * .3 + .22], (1 - sm(r * .4, r, d)) * .85); };

/* ================= species ================= */
// Glimmfox: a moth-fox spirit of the highlands - feather antennae, tall ears, soft glowing wings and tail.
function glimfox(tier, look, alt) {
  const r = kit(tier, look), fur = C(alt ? '#e9a7c9' : '#9d8ae6'), cream = C(alt ? '#fff1f6' : '#f1ecff'), dark = C(alt ? '#7b3d6a' : '#43306f'), glow = alt ? '#ffb0d8' : '#6fe8ff';
  const body = blend([ell(0, .33, -.08, .2, .2, .27), ell(0, .37, .1, .19, .2, .18)], .1);
  r.sdf(r.body, body, .028, (x, y, z) => mix(mix(fur, cream, sm(.33, .24, y) + sm(.1, .22, z) * sm(.46, .36, y)), dark, sm(-.2, -.34, z) * .5), { fur: 0.036 });
  const head = r.head = r.group(r.body, 0, .52, .17);
  r.sdf(head, blend([ell(0, .11, .02, .25, .22, .22), ell(-.15, .045, .02, .12, .085, .11), ell(.15, .045, .02, .12, .085, .11), ell(0, .045, .2, .1, .075, .095)], .08), .022, (x, y, z) => {
    let c = mix(fur, cream, Math.max(sm(.11, .03, y), sm(.1, .045, Math.hypot(x * .9, y - .04, z - .25))));
    c = mix(c, cream, (1 - sm(.025, .05, Math.hypot(Math.abs(x) - .085, y - .255, z - .19))));       // brow dots
    c = blush(c, x, y, z, .17, .065, .17);
    return [c[0], c[1], c[2], z > .14 && y > .02 && y < .24 && Math.abs(x) < .18 ? .25 : 1];
  }, { fur: 0.032 });
  r.add(head, new THREE.SphereGeometry(.028, 12, 8), r.mats.nose || new THREE.MeshStandardMaterial({ color: '#2b1c3c', roughness: .3 })).position.set(0, .07, .292);
  for (const s of [-1, 1]) {
    const e = r.eye(head, s * .105, .125, .19, .066, alt ? '#d0508a' : '#3aa8e0', s * .28, .03); r.lid(e, .066);
    const ear = r.group(head, s * .14, .25, -.02); ear.rotation.z = -s * .38;
    const f = blend(chain([[0, -.03, 0], [s * .02, .14, -.005], [s * .05, .3, -.02]], [.085, .075, .01]), .05), flat = (x, y, z) => f(x, y, z * 1.9) * .75; flat.box = f.box;
    r.sdf(ear, flat, .018, (x, y, z) => { const inner = sm(.005, .025, z) * sm(.055, .025, Math.abs(x - s * .012)) * sm(.2, .14, y); return mix(mix(fur, dark, sm(.17, .27, y)), cream, inner); }, { fur: 0.018 });
    r.ears.push({ g: ear, x: 0, z: -s * .38, k: 1 });
    // feathery antennae
    const an = r.group(head, s * .055, .31, .08), curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * .02, .2, .08), new THREE.Vector3(s * .16, .24, .14));
    r.add(an, new THREE.TubeGeometry(curve, 10, .008, 5), new THREE.MeshStandardMaterial({ color: dark.length ? new THREE.Color(...dark) : '#403', roughness: .7 }));
    const tip = r.add(an, new THREE.SphereGeometry(.027, 10, 8), glowMat(glow, 1.9)); tip.position.copy(curve.getPoint(1));
    const barb = new THREE.SphereGeometry(1, 6, 4), bm = glowMat(glow, .85);
    for (let i = 2; i <= 7; i++) for (const t of [-1, 1]) { const p = curve.getPoint(i / 8), m = r.add(an, barb, bm); m.position.set(p.x + t * .018, p.y - .008, p.z); m.scale.set(.026, .006, .008); m.rotation.z = t * .6; }
    r.ears.push({ g: an, x: 0, z: 0, k: 1.8 });
    // wings
    const w = r.group(r.body, s * .07, .5, -.08), sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(.08, .3, .4, .52, .54, .38); sh.bezierCurveTo(.62, .24, .46, .08, .24, .03); sh.bezierCurveTo(.44, -.02, .42, -.24, .27, -.24); sh.bezierCurveTo(.13, -.22, .04, -.1, 0, 0);
    const wg = new THREE.ShapeGeometry(sh, 14); if (s < 0) wg.scale(-1, 1, 1);
    const wm = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(glow) }, b: { value: new THREE.Color(alt ? '#b03a8a' : '#6a48d8') } },
      vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 a,b; varying vec2 p; void main(){ vec2 q=vec2(abs(p.x),p.y); float d=length(q); vec3 c=mix(b,a,smoothstep(.1,.55,d)); float spot=length(q-vec2(.38,.27)); c=mix(c,vec3(1.,.92,.6),smoothstep(.085,.065,spot)); c=mix(c,vec3(.12,.05,.25),smoothstep(.052,.035,spot)); c+=vec3(1.)*smoothstep(.016,.006,length(q-vec2(.395,.29))); float vein=smoothstep(.93,1.,abs(sin(atan(q.y,q.x+.001)*13.))); c+=a*vein*.35; c=mix(c,vec3(1.),smoothstep(.022,.0,abs(length(q-vec2(.25,-.13))-.05))*.7); gl_FragColor=vec4(c*1.15,.72+.2*vein);
        #include <colorspace_fragment>
      }` });
    r.add(w, wg, wm); w.rotation.y = s * .5; r.wings.push({ g: w, s, base: s * .55, amp: .32, rate: 2.6 });
  }
  for (const [x, z] of [[-.115, .14], [.115, .14], [-.125, -.2], [.125, -.2]]) {
    const leg = r.group(r.body, x, .22, z);
    r.sdf(leg, blend([cone([0, .03, 0], [0, -.16, .005], .07, .045), ell(0, -.18, .03, .06, .042, .075)], .04), .018, (px, py) => mix(fur, dark, sm(-.08, -.14, py)), { fur: 0.014 });
    r.legs.push({ g: leg, y: .22, x, z, ph: (x > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI) });
  }
  // bushy tail in three springy segments
  let prev = r.group(r.body, 0, .38, -.3);
  const segs = [[.08, .11, .14], [.115, .135, .17], [.11, .03, .2]];
  segs.forEach(([ra, rb, l], i) => {
    const g = i ? r.group(prev, 0, segs[i - 1][2] * .62, -segs[i - 1][2] * .6) : prev;
    r.sdf(g, cone([0, 0, 0], [0, l * .7, -l * .68], ra, rb), .024, (x, y) => i === 2 ? mix(cream, C(glow), sm(.05, .13, y)) : i === 1 ? mix(fur, cream, sm(.06, .13, y)) : fur, { fur: .055, self: i === 2 ? .55 : undefined });
    r.tail.push({ g, x: i ? .16 : -.35, z: 0, k: 1 }); prev = g;
  });
  r.height = 1.05; r.speed = 1.25; r.voice = 'critter_mew'; r.glow = glow; r.radius = .46;
  return r;
}

// Wisplet: a floating jelly spirit with a glowing heart.
function wisp(tier, look, alt) {
  const r = kit(tier, look), a = C(alt ? '#ffc4f0' : '#9ceeff'), b = C(alt ? '#c46ae0' : '#6c7cf0'), glow = alt ? '#ff9ae0' : '#7ff4ff';
  const dome = ell(0, 0, 0, .33, .31, .31), f = (x, y, z) => { const an = Math.atan2(z, x), cut = -.085 + .035 * Math.cos(an * 9) - y; return Math.max(dome(x, y, z), cut * .9); }; f.box = [-.33, -.14, -.31, .33, .31, .31];
  const bell = r.group(r.body, 0, .72, 0); r.head = bell;
  r.sdf(bell, f, .024, (x, y, z) => { let c = mix(b, a, sm(-.08, .22, y)); c = mix(c, [1, 1, 1], (1 - sm(.02, .055, Math.hypot(x + .13, y - .2, z - .13))) * .8); c = mix(c, [1, 1, 1], (1 - sm(.012, .03, Math.hypot(Math.abs(x) - .19, y - .16, z - .08) )) * .6); return blush(c, x, y, z, .19, .005, .24, .06); }, { alpha: .9, rough: .25, self: .42, rim: 1.5, grain: .05 });
  r.add(bell, new THREE.SphereGeometry(.1, 16, 12), glowMat(glow, 1.5)).position.set(0, .07, -.06);
  for (const s of [-1, 1]) { const e = r.eye(bell, s * .11, .055, .268, .062, alt ? '#a040c0' : '#2a70e0', s * .36, -.02); r.lid(e, .062, '#2a1850'); }
  const mouth = r.add(bell, new THREE.TorusGeometry(.03, .008, 5, 10, Math.PI), new THREE.MeshBasicMaterial({ color: '#2a1850' })); mouth.position.set(0, -.005, .308); mouth.rotation.z = Math.PI;
  const time = { value: 0 };
  const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: time, a: { value: new THREE.Color(glow) }, b: { value: new THREE.Color(alt ? '#b050d0' : '#6a6cf0') }, uSway: { value: 1 } },
    vertexShader: 'uniform float uTime,uSway; varying float k; void main(){ k=uv.x; vec3 p=position; float ph=atan(p.z,p.x)*3.; p.x+=sin(uTime*2.4+k*5.+ph)*.06*k*uSway; p.z+=cos(uTime*2.+k*4.+ph)*.05*k*uSway; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform vec3 a,b; varying float k; void main(){ gl_FragColor=vec4(mix(b,a,k)*1.5,1.-k*.75);\n#include <colorspace_fragment>\n }' });
  for (let i = 0; i < 9; i++) { const an = i / 9 * Math.PI * 2 + .2, rad = i % 3 ? .2 : .1, len = .34 + (i % 3) * .08, cx = Math.cos(an) * rad, cz = Math.sin(an) * rad;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(cx, -.06, cz), new THREE.Vector3(cx * 1.25, -.06 - len * .4, cz * 1.25), new THREE.Vector3(cx * 1.05, -.06 - len * .75, cz * 1.05), new THREE.Vector3(cx * 1.35, -.06 - len, cz * 1.35)]);
    const g = new THREE.TubeGeometry(curve, 14, i % 3 ? .016 : .028, 6), p = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) { const u = uv.getX(k), c = curve.getPoint(u); v.fromBufferAttribute(p, k).sub(c).multiplyScalar(1 - u * .8).add(c); p.setXYZ(k, v.x, v.y, v.z); }
    r.add(bell, g, tm); }
  r.extra = (t, a2) => { time.value = t; const puff = Math.sin(t * 2.6) * .055 * (a2.sleep ? .4 : 1); bell.scale.set(1 + puff, 1 - puff * 1.2, 1 + puff); };
  r.height = 1.05; r.walk = 'float'; r.speed = .9; r.voice = 'critter_chirp'; r.glow = glow; r.radius = .4;
  return r;
}

// Puffkin: a round little cliff seabird with a striped beak.
function puffkin(tier, look, alt) {
  const r = kit(tier, look), black = C(alt ? '#35465e' : '#242b45'), white = C('#f7f3ea'), orange = C('#ff8a1e'), yellow = C('#ffd23a'), slate = C('#4b5a78');
  r.sdf(r.body, blend([ell(0, .36, -.01, .25, .27, .24), ell(0, .3, .02, .24, .2, .23), cone([0, .25, -.18], [0, .2, -.36], .09, .02)], .1), .026, (x, y, z) => { const belly = sm(.02, .09, z + (.4 - y) * .15 - Math.abs(x) * .35) * sm(.6, .52, y); return mix(black, white, belly); }, { fur: .022, rim: .55 });
  const head = r.head = r.group(r.body, 0, .55, .02);
  r.sdf(head, ell(0, .14, .01, .22, .21, .205), .02, (x, y, z) => {
    const face = sm(.035, .01, Math.hypot((Math.abs(x) - .105) * .95, (y - .125) * .9, z - .17) - .1) ;
    let c = mix(black, white, Math.max(face, sm(.07, .0, y) * sm(-.02, .06, z)));
    c = mix(c, black, sm(.025, .012, Math.abs(y - .138 - (Math.abs(x) - .1) * -.25)) * sm(.15, .19, Math.abs(x)) * sm(.14, .1, z));   // eye stripe
    return blush(c, x, y, z, .14, .055, .17, .05);
  }, { fur: .018, rim: .55 });
  const beak = blend(chain([[0, .095, .17], [0, .08, .27], [0, .035, .33]], [.085, .058, .012]), .03), bf = (x, y, z) => beak(x * 1.5, y, z) * .8; bf.box = [-.07, .02, .08, .07, .19, .35];
  r.sdf(head, bf, .012, (x, y, z) => { let c = z < .215 ? slate : z < .238 ? yellow : orange; c = mix(c, C('#c8480e'), sm(.007, .003, Math.abs(y - .07 + (z - .22) * .25))); c = mix(c, yellow, sm(.006, .002, Math.abs(z - .278)) * sm(.07, .09, y)); return [c[0], c[1], c[2], 0]; }, { rough: .3, grain: .06 });
  for (const s of [-1, 1]) {
    const e = r.eye(head, s * .098, .152, .179, .047, '#8a4a1a', s * .4, .05); r.lid(e, .047, '#1a1424');
    const ring = r.add(e, new THREE.TorusGeometry(.047, .006, 6, 20), new THREE.MeshStandardMaterial({ color: '#ff7a20', roughness: .5 })); ring.position.z = .022;
    const w = r.group(r.body, s * .225, .47, -.02);
    r.sdf(w, blend([ell(s * .035, -.1, 0, .06, .15, .12), cone([s * .03, -.16, -.03], [s * .02, -.3, -.15], .05, .012)], .05), .018, () => black, { fur: .014, rim: .55 });
    w.rotation.z = s * .12; r.wings.push({ g: w, s, base: s * .12, amp: .12, rate: 1.4, flap: 'bird' });
    const leg = r.group(r.body, s * .1, .13, .02);
    r.sdf(leg, blend([cone([0, 0, 0], [0, -.1, 0], .035, .028), cone([0, -.11, 0], [s * .06, -.118, .13], .026, .018), cone([0, -.11, 0], [0, -.118, .15], .026, .018), cone([0, -.11, 0], [-s * .045, -.118, .12], .026, .018), ell(0, -.118, .06, .06, .012, .07)], .03), .012, () => orange, { rough: .4 });
    r.legs.push({ g: leg, y: .13, x: s * .1, z: .02, ph: s > 0 ? 0 : Math.PI });
  }
  // a little tuft
  const tuft = r.group(head, 0, .33, .02); r.sdf(tuft, blend([cone([0, 0, 0], [.02, .08, -.02], .03, .008), cone([0, 0, 0], [-.035, .055, -.04], .025, .006)], .02), .01, () => black, {}); r.ears.push({ g: tuft, x: 0, z: 0, k: 2 });
  r.height = .92; r.speed = .95; r.voice = 'critter_squeak'; r.waddle = .14; r.radius = .38;
  return r;
}

// Snipsy: a coral crab with curious eye stalks.
function crab(tier, look, alt) {
  const r = kit(tier, look), red = C(alt ? '#f09a3c' : '#e85a44'), deep = C(alt ? '#b8561c' : '#a52c35'), pale = C('#ffd9b0');
  const shell = blend([ell(0, .27, -.02, .36, .19, .27), ell(0, .22, .04, .32, .14, .24)], .08);
  r.sdf(r.body, shell, .024, (x, y, z) => { let c = mix(pale, red, sm(.16, .25, y)); c = mix(c, deep, sm(.33, .46, y) * .7); const spot = h3(Math.floor(x * 14), 1, Math.floor(z * 14)); if (y > .34 && spot > .82) c = mix(c, pale, .55); return blush(c, x, y, z, .17, .24, .23, .06); }, { rough: .34, grain: .1, rim: .6 });
  r.smile(r.body, shell, .225, .075, '#5a1420');
  const head = r.head = r.group(r.body, 0, .36, .12);
  for (const s of [-1, 1]) {
    const st = r.group(head, s * .11, .02, .02); st.rotation.z = -s * .18;
    r.sdf(st, cone([0, -.02, 0], [0, .17, .03], .038, .032), .014, () => red, { rough: .35 });
    const e = r.eye(st, 0, .215, .04, .072, '#c07a20', s * .12, 0); r.lid(e, .072, '#3a0c14');
    r.ears.push({ g: st, x: 0, z: -s * .18, k: .8 });
    // claws
    const arm = r.group(r.body, s * .3, .24, .1);
    r.sdf(arm, cone([0, 0, 0], [s * .17, .02, .14], .055, .045), .018, () => red, { rough: .34 });
    const claw = r.group(arm, s * .19, .04, .16); claw.rotation.set(.12, s * .18, -s * .16);
    r.sdf(claw, blend([ell(0, .055, 0, .11, .1, .08), ...chain([[s * .045, .08, 0], [s * .085, .18, 0], [s * .035, .265, 0]], [.062, .042, .012])], .045), .015, (x, y) => mix(mix(red, deep, sm(-.01, -.07, y)), pale, sm(.21, .25, y)), { rough: .3, rim: .6 });
    const pinch = r.group(claw, -s * .04, .09, 0);
    r.sdf(pinch, blend(chain([[0, 0, 0], [-s * .03, .08, 0], [s * .012, .155, 0]], [.048, .032, .01]), .02), .013, (x, y) => mix(red, pale, sm(.1, .14, y)), { rough: .3 });
    r.parts['pinch' + s] = pinch; r.wings.push({ g: arm, s, base: 0, amp: .05, rate: 1.1, flap: 'claw' });
    for (let i = 0; i < 3; i++) {
      const leg = r.group(r.body, s * .27, .2, .03 - i * .11);
      r.sdf(leg, blend(chain([[0, 0, 0], [s * .15, .07, -.01 - i * .025], [s * .24, -.19, -.02 - i * .05]], [.042, .034, .012]), .02), .016, (x, y) => mix(red, deep, sm(-.05, -.16, y)), { rough: .38 });
      r.legs.push({ g: leg, y: .2, x: s * .45, z: -.1 * i, ph: i * 2.1 + (s > 0 ? Math.PI : 0), side: s });
    }
  }
  r.extra = (t, a) => { for (const s of [-1, 1]) { const p = r.parts['pinch' + s], snap = a.cheer ? Math.abs(Math.sin(t * 11 + s)) : Math.max(0, Math.sin(t * .9 + s * 1.7) - .86) * 7 * Math.abs(Math.sin(t * 14)); p.rotation.z = (.14 - snap * .3) * s; } };
  r.height = .7; r.walk = 'scuttle'; r.speed = 1.2; r.voice = 'critter_blub'; r.radius = .52;
  return r;
}

// Mosshop: a fawn-rabbit of the ruins with leafy little antlers.
function mosshop(tier, look, alt) {
  const r = kit(tier, look), tan = C(alt ? '#a8a49c' : '#c58a55'), cream = C('#fbefd8'), dark = C(alt ? '#5c5852' : '#7a4a2c'), pink = C('#f3a0a0');
  r.sdf(r.body, blend([ell(0, .31, -.09, .25, .24, .27), ell(0, .36, .07, .19, .2, .18), ell(-.17, .23, -.13, .12, .15, .17), ell(.17, .23, -.13, .12, .15, .17)], .09), .028, (x, y, z) => {
    let c = mix(tan, cream, Math.max(sm(.27, .17, y), sm(.1, .2, z) * sm(.48, .38, y)));
    if (y > .43 && z < .04) { const s = h3(Math.floor(x * 13 + 40), 3, Math.floor(z * 12 + 40)); if (s > .74) c = mix(c, cream, sm(.74, .9, s)); }     // fawn spots
    return c;
  }, { fur: 0.040 });
  const head = r.head = r.group(r.body, 0, .52, .14);
  r.sdf(head, blend([ell(0, .12, .02, .235, .215, .21), ell(-.13, .055, .04, .12, .095, .11), ell(.13, .055, .04, .12, .095, .11), ell(0, .055, .18, .11, .08, .085)], .07), .021, (x, y, z) => {
    let c = mix(tan, cream, Math.max(sm(.065, .03, Math.hypot(x * .8, y - .05, z - .25) - .04), sm(.035, -.03, y)));
    c = mix(c, cream, (1 - sm(.05, .095, Math.hypot(Math.abs(x) - .098, y - .14, z - .21))) * .85);
    c = blush(c, x, y, z, .165, .06, .19, .062);
    c = mix(c, dark, sm(.008, .003, Math.abs(x)) * sm(.06, .03, y) * sm(.22, .25, z));
    return [c[0], c[1], c[2], z > .15 && y < .24 && Math.abs(x) < .18 ? .22 : 1];
  }, { fur: 0.032 });
  const nose = r.add(head, new THREE.SphereGeometry(.03, 12, 8), new THREE.MeshStandardMaterial({ color: '#c4566a', roughness: .35 })); nose.position.set(0, .083, .264); nose.scale.set(1.2, .8, .7);
  for (const s of [-1, 1]) {
    const e = r.eye(head, s * .103, .142, .186, .063, alt ? '#4a8a50' : '#9a5a20', s * .3, .02); r.lid(e, .063);
    const ear = r.group(head, s * .11, .28, -.04); ear.rotation.set(-.15, 0, -s * .36);
    const f = blend(chain([[0, -.02, 0], [0, .19, 0], [s * .025, .36, -.01]], [.048, .082, .03]), .05), flat = (x, y, z) => f(x, y, z * 1.8) * .75; flat.box = f.box;
    r.sdf(ear, flat, .018, (x, y, z) => { const inner = sm(.002, .02, z) * sm(.05, .028, Math.abs(x - s * .008)) * sm(.04, .1, y) * sm(.33, .27, y); return mix(mix(tan, dark, sm(.3, .36, y)), pink, inner); }, { fur: 0.016 });
    r.ears.push({ g: ear, x: -.15, z: -s * .36, k: 1.3 });
    const an = r.group(head, s * .05, .31, .03);
    r.sdf(an, blend([...chain([[0, 0, 0], [s * .04, .09, .01], [s * .07, .17, -.01]], [.022, .018, .01]), cone([s * .035, .08, .01], [s * .005, .15, .04], .015, .008)], .02), .01, () => C('#8a6a48'), { rough: .6 });
    const leaf = new THREE.SphereGeometry(1, 8, 6), lm = new THREE.MeshStandardMaterial({ color: '#6fbf3a', roughness: .6, emissive: '#1e3a08' });
    for (const [px, py, pz, rz] of [[s * .075, .185, -.01, -s * .7], [s * .0, .165, .045, s * .5]]) { const m = r.add(an, leaf, lm); m.position.set(px, py, pz); m.scale.set(.032, .052, .01); m.rotation.z = rz; }
    const front = r.group(r.body, s * .09, .24, .17);
    r.sdf(front, blend([cone([0, .02, 0], [0, -.17, .03], .06, .042), ell(0, -.2, .055, .055, .04, .072)], .04), .017, (x, y) => mix(tan, cream, sm(-.1, -.17, y)), { fur: 0.014 });
    r.legs.push({ g: front, y: .24, x: s * .09, z: .17, ph: s > 0 ? 0 : .3, front: 1 });
    const back = r.group(r.body, s * .2, .12, -.1);
    r.sdf(back, blend([ell(0, -.075, .08, .07, .048, .15), ell(0, -.02, -.01, .065, .085, .085)], .05), .018, (x, y, z) => mix(tan, cream, sm(.06, .16, z)), { fur: 0.016 });
    r.legs.push({ g: back, y: .12, x: s * .2, z: -.1, ph: s > 0 ? 0 : .3, front: 0 });
  }
  const tail = r.group(r.body, 0, .36, -.36); r.sdf(tail, ell(0, .02, -.02, .11, .11, .1), .024, () => cream, { fur: 0.047 }); r.tail.push({ g: tail, x: 0, z: 0, k: 1.6 });
  r.height = 1.15; r.walk = 'hop'; r.speed = 1.35; r.voice = 'critter_squeak'; r.radius = .44;
  return r;
}

// Bloop: a pond frog with a puffing throat.
function frog(tier, look, alt) {
  const r = kit(tier, look), green = C(alt ? '#3fb59a' : '#6dbb38'), dk = C(alt ? '#1d6a68' : '#2f7426'), belly = C('#f3eb9c');
  const body = blend([ell(0, .24, -.04, .28, .2, .29), ell(0, .29, .1, .27, .17, .2), ell(-.135, .42, .12, .11, .11, .105), ell(.135, .42, .12, .11, .11, .105)], .075);
  const head = r.head = r.group(r.body, 0, 0, 0);
  r.sdf(head, body, .022, (x, y, z) => {
    let c = mix(belly, green, sm(.17, .245, y - sm(.05, .25, z) * .02 + Math.abs(x) * .04));
    const s = h3(Math.floor(x * 11 + 30), Math.floor(y * 8), Math.floor(z * 11 + 30)); if (y > .3 && z < .08 && s > .68) c = mix(c, dk, .8);
    c = mix(c, dk, sm(.05, .02, Math.abs(Math.abs(x) - .075)) * sm(.36, .41, y) * sm(.1, -.05, z) * .7);
    c = mix(c, dk, (1 - sm(.008, .016, Math.hypot(Math.abs(x) - .03, y - .345, z - .29))));
    return blush(c, x, y, z, .19, .27, .22, .055);
  }, { rough: .3, grain: .12, rim: .65 });
  r.smile(head, body, .25, .125, '#183a14');
  for (const s of [-1, 1]) {
    const e = r.eye(head, s * .14, .445, .185, .078, '#d8a020', s * .25, .08); r.lid(e, .078, '#163812');
    const back = r.group(r.body, s * .25, .17, -.12);
    r.sdf(back, blend([ell(s * .02, .01, 0, .09, .11, .17), cone([s * .05, -.06, -.1], [s * .1, -.14, .09], .05, .038), ell(s * .12, -.145, .14, .07, .022, .08), cone([s * .12, -.148, .15], [s * .18, -.15, .23], .022, .018), cone([s * .12, -.148, .15], [s * .11, -.15, .25], .022, .018)], .035), .018, (x, y) => mix(mix(belly, green, sm(-.1, -.04, y)), dk, sm(.04, .1, y) * .5), { rough: .3 });
    r.legs.push({ g: back, y: .17, x: s * .25, z: -.12, ph: 0, front: 0 });
    const fr = r.group(r.body, s * .15, .2, .18);
    r.sdf(fr, blend([cone([0, .01, 0], [s * .03, -.17, .06], .055, .036), ell(s * .035, -.18, .09, .06, .022, .055), cone([s * .035, -.182, .1], [s * .09, -.184, .16], .02, .017), cone([s * .035, -.182, .1], [s * .02, -.184, .18], .02, .017)], .025), .015, (x, y) => mix(green, belly, sm(-.14, -.18, y)), { rough: .3 });
    r.legs.push({ g: fr, y: .2, x: s * .15, z: .18, ph: .3, front: 1 });
  }
  const sac = r.group(head, 0, .18, .17); r.sdf(sac, ell(0, 0, 0, .15, .095, .09), .018, () => mix(belly, [1, 1, .85], .2), { rough: .25 });
  r.extra = (t, a) => { const p = a.sleep ? 0 : Math.max(0, Math.sin(t * 1.3)) * (.5 + .5 * Math.abs(Math.sin(t * 9))) + (a.cheer ? .5 : 0); sac.scale.set(1 + p * .25, 1 + p * .5, 1 + p * .7); };
  r.height = .75; r.walk = 'hop'; r.speed = 1.2; r.voice = 'critter_blub'; r.radius = .46;
  return r;
}

export const SPECIES = { glimfox, wisp, puffkin, crab, mosshop, frog };
export const NAMES = { glimfox: 'Glimfox', wisp: 'Wisplet', puffkin: 'Puffkin', crab: 'Snipsy', mosshop: 'Mosshop', frog: 'Bloop' };
export const BIOME_KINDS = { highland: ['glimfox', 'wisp'], cliffs: ['puffkin', 'crab'], valley: ['mosshop', 'frog'] };
export function buildCreature(kind, tier, look, alt) {
  const r = SPECIES[kind](tier, look, alt); r.kind = kind;
  r.dispose = () => { for (const g of r.geos) g.dispose(); for (const m of r.mats) m.dispose(); r.root.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); };
  return r;
}
