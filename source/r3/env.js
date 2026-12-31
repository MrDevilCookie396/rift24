// The living landscape around the arena: sky, terrain, water, vegetation, ruins, floating rocks, aurora, birds, motes, light shafts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, fbm, vnoise, smooth, clamp, dotTexture } from './util.js';
import { HALF_W, HALF_D } from './arena.js';
// distance from the arena floor rectangle (0 inside)
const rimDist = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - HALF_W - .2), Math.max(0, Math.abs(z) - HALF_D - .2));

const C = (h) => new THREE.Color(h);
const NOISE_GLSL = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.3;a*=.5;}return s;}
`;

/* terrain height per biome. The arena occupies |x|<10, |z|<7: kept flat at -1.1 there. */
export function heightAt(biome, x, z) {
  // the ground comes up to the arena floor and blends out into the landscape
  const d = rimDist(x, z), h = landHeight(biome, x, z), k = smooth(.5, 4.5, d);
  return (-.09 + (vnoise(x * 1.3, z * 1.3) - .5) * .1) * (1 - k) + h * k;
}
function landHeight(biome, x, z) {
  const e = Math.hypot(x / 1.45, z), away = smooth(8.6, 17, e), far = smooth(20, 70, e);
  const n = fbm(x * .075 + 3, z * .075 + 9, 4), n2 = fbm(x * .021 + 17, z * .021 + 2, 3), r = 1 - Math.abs(2 * fbm(x * .045, z * .045, 4) - 1);
  let h = -1.15 + (vnoise(x * .5, z * .5) - .5) * .12;
  if (biome === 'valley') h += away * ((n - .42) * 3.2) + far * (r * r * 20 + n2 * 12 - 5) + smooth(11, 15, e) * -smooth(2.5, 0, Math.abs(x + 15 + 4 * Math.sin(z * .13))) * 2.4;
  else if (biome === 'highland') { const rim = smooth(14 + n * 7, 20.5 + n * 7, e); h += away * ((n - .4) * 2.6) * (1 - rim) - rim * 16 + smooth(48, 80, e) * (r * r * r * 11 + n2 * 4 - 3.5) * smooth(30, -20, z + Math.abs(x) * -.4); }
  else { // cliffs: plateau, sharp drop to the sea on the left/back
    const coast = x * .62 + z * .86 + (n - .5) * 9 + Math.sin(x * .19) * 2.2; const sea = smooth(-9.6, -13.5, coast);
    h += away * ((n - .45) * 2.4) * (1 - sea) - sea * (7.4 + n * 1.4);
    h += smooth(22, 55, e) * (1 - sea) * (r * r * 13);
    const stack = smooth(.72, .86, fbm(x * .11 + 40, z * .11 + 8, 3)) * sea * smooth(-16, -23, coast); h += stack * (6 + n * 6);
  }
  return h;
}

function skyMaterial(B, uni) {
  const s = B.sky;
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: uni.uTime, top: { value: C(s.top) }, mid: { value: C(s.mid) }, hor: { value: C(s.hor) }, sunC: { value: C(s.sun) }, sunDir: { value: new THREE.Vector3(...(B.skySun || B.sunDir)).normalize() }, sunSize: { value: s.sunSize }, cl: { value: s.clouds }, stars: { value: s.stars } },
    vertexShader: 'varying vec3 vd; void main(){ vd=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `uniform float uTime,sunSize,cl,stars; uniform vec3 top,mid,hor,sunC,sunDir; varying vec3 vd; ${NOISE_GLSL}
    void main(){ vec3 d=normalize(vd); float y=max(d.y,0.);
      vec3 c=mix(hor,mid,smoothstep(0.,.22,y)); c=mix(c,top,smoothstep(.18,.7,y));
      float s=max(dot(d,sunDir),0.); c+=sunC*(smoothstep(sunSize,sunSize+.0004,s)*3.+pow(s,60.)*.5+pow(s,7.)*.22);
      vec2 uv=d.xz/(d.y*1.6+.28);
      float f=fbm(uv*1.7+vec2(uTime*.006,0.)); float k=smoothstep(.52,.82,f)*cl*smoothstep(-.02,.12,d.y);
      vec3 cc=mix(mix(hor,vec3(1.),.45),top,.15)+sunC*pow(s,4.)*.6; c=mix(c,cc*(.8+.35*smoothstep(.6,.9,f)),k*.85);
      { float az=atan(d.x,-d.z); float band=fbm(vec2(az*7.+uTime*.004,d.y*55.)); float kb=smoothstep(.42,.75,band)*smoothstep(.0,.012,d.y)*(1.-smoothstep(.03,.1,d.y))*cl; vec3 bc=mix(mid,hor,.35)*.82+sunC*pow(s,9.)*.55; c=mix(c,bc,kb*.8); }
      if(stars>0.){ vec2 g=floor(uv*190.); float h=h21(g); float st=step(.9925,h)*smoothstep(.45,.0,length(fract(uv*190.)-.5)); c+=vec3(st*(.6+.4*sin(uTime*2.+h*90.)))*smoothstep(.02,.25,d.y)*1.6*stars; }
      gl_FragColor=vec4(c,1.); }` });
}

function terrainMaterial(B, noise) {
  const g = B.ground, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tN: { value: noise }, cGrass: { value: C(g.grass) }, cGrass2: { value: C(g.grass2) }, cRock: { value: C(g.rock) }, cSand: { value: C(g.sand) }, cSnow: { value: C(g.snow) }, snowLine: { value: g.snowLine }, wl: { value: B.water ? B.water.level : -99 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wPos; varying vec3 wN;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nwPos=(modelMatrix*vec4(transformed,1.)).xyz; wN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 wPos; varying vec3 wN; uniform sampler2D tN; uniform vec3 cGrass,cGrass2,cRock,cSand,cSnow; uniform float snowLine,wl;
      vec4 tri(vec3 p,vec3 n,float s){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture2D(tN,p.zy*s)*w.x+texture2D(tN,p.xz*s)*w.y+texture2D(tN,p.xy*s)*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 n=normalize(wN); vec4 a=tri(wPos,n,.028), b=tri(wPos,n,.17), d=tri(wPos,n,.61);
        float slope=1.-clamp(n.y,0.,1.);
        vec3 grass=mix(cGrass,cGrass2,smoothstep(.34,.66,a.r)); grass*=.78+.5*b.g*(.6+.8*d.b*.7);
        float strata=texture2D(tN,vec2(wPos.y*.11+a.g*.25,.37)).r;
        vec3 rock=cRock*(.55+.95*strata*(.5+b.r))*(.8+.4*d.r);
        float rk=smoothstep(.16,.34,slope+(b.g-.5)*.22+(a.g-.5)*.18);
        vec3 col=mix(grass,rock,rk);
        float dirt=smoothstep(.57,.72,a.g+(b.r-.5)*.3)*(1.-rk); col=mix(col,cSand*(.55+.4*d.b),dirt*.6);
        float sh=1.-smoothstep(wl+.25,wl+1.5,wPos.y+(b.r-.5)*.8); col=mix(col,cSand*(.75+.4*d.b),sh*(1.-rk*.6)); col*=mix(1.,.55,1.-smoothstep(wl-.1,wl+.35,wPos.y));
        float sn=smoothstep(snowLine-1.5,snowLine+1.5,wPos.y+(b.r-.5)*3.)*(1.-smoothstep(.3,.6,slope)); col=mix(col,cSnow,sn);
        float rd=length(max(abs(wPos.xz)-vec2(9.15,4.88),0.)); float edge=1.-smoothstep(.0,1.6,rd+(b.g-.5)*1.1); col=mix(col,cRock*.55*(.7+.6*d.r),edge*.45); col*=mix(.7,1.,smoothstep(0.,.7,rd));
        diffuseColor.rgb=col; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float hh=tri(wPos,normalize(wN),.23).r*.9+tri(wPos,normalize(wN),.8).b*.25; vec3 dp1=dFdx(-vViewPosition), dp2=dFdy(-vViewPosition); float dh1=dFdx(hh), dh2=dFdy(hh);
        vec3 r1=cross(dp2,normal), r2=cross(normal,dp1); float det=dot(dp1,r1); vec3 gr=sign(det)*(dh1*r1+dh2*r2); normal=normalize(abs(det)*normal-gr*.55); }`);
  };
  return m;
}

function windMaterial(uni, opts, sway) {
  const m = new THREE.MeshLambertMaterial(opts);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
    { vec3 ip=instanceMatrix[3].xyz; float w=sin(uTime*1.6+ip.x*.35+ip.z*.27)+.45*sin(uTime*3.7+ip.x*1.3); float k=max(position.y,0.); transformed.x+=w*k*k*${sway.toFixed(3)}; transformed.z+=w*k*k*${(sway * .5).toFixed(3)}; }
    #endif`);
  };
  return m;
}
function paint(geo, color, jitter = 0, R = null) { const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = C(color); for (let i = 0; i < n; i++) { const j = jitter ? 1 + (R() - .5) * jitter : 1; a[i * 3] = c.r * j; a[i * 3 + 1] = c.g * j; a[i * 3 + 2] = c.b * j; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
function rockGeo(r, seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = .72 + fbm(v.x * 2.1 / r + seed, (v.y + v.z) * 2.1 / r, 3) * .62; v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
function tuftGeo(a, b) {
  const pos = [], col = [], nor = [], ca = C(a), cb = C(b), R = rng(5);
  for (let i = 0; i < 7; i++) { const an = R() * 6.28, rad = R() * .22, x = Math.cos(an) * rad, z = Math.sin(an) * rad, h = .22 + R() * .3, w = .035, lx = (R() - .5) * .22, lz = (R() - .5) * .22, ax = Math.cos(an + 1.57) * w, az = Math.sin(an + 1.57) * w;
    pos.push(x - ax, 0, z - az, x + ax, 0, z + az, x + lx, h, z + lz); col.push(ca.r * .7, ca.g * .7, ca.b * .7, ca.r * .7, ca.g * .7, ca.b * .7, cb.r, cb.g, cb.b); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
function pineGeo(leaf) {
  const R = rng(7), parts = [paint(new THREE.CylinderGeometry(.1, .17, .9, 6).translate(0, .45, 0).toNonIndexed(), '#4a3526')];
  for (let i = 0; i < 4; i++) { const g = new THREE.ConeGeometry(.95 - i * .19, 1.0, 9, 1).toNonIndexed(); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { if (p.getY(k) < 0) { const f = .82 + vnoise(p.getX(k) * 7 + i, p.getZ(k) * 7) * .42; p.setXYZ(k, p.getX(k) * f, p.getY(k) + (f - 1) * .35, p.getZ(k) * f); } } g.computeVertexNormals(); g.translate(0, 1.05 + i * .52, 0); parts.push(paint(g, leaf, .25, R)); }
  return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g; }));
}
function broadGeo(leaf) {
  const R = rng(9), parts = [paint(new THREE.CylinderGeometry(.12, .2, 1.3, 6).translate(0, .65, 0).toNonIndexed(), '#5a4230')];
  [[0, 1.85, 0, .82], [.55, 1.55, .2, .55], [-.5, 1.65, -.2, .6], [.1, 2.4, -.1, .55]].forEach((b, i) => parts.push(paint(rockGeo(b[3], i + 3, 1).translate(b[0], b[1], b[2]).toNonIndexed(), leaf, .28, R)));
  return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g; }));
}
const dummy = new THREE.Object3D();
function scatter(mesh, n, R, pick) {
  let k = 0; for (let t = 0; t < n * 12 && k < n; t++) { const s = pick(R); if (!s) continue; dummy.position.set(s.x, s.y, s.z); dummy.rotation.set(s.rx || 0, s.ry ?? R() * 6.28, s.rz || 0); dummy.scale.set(s.s, s.sy ?? s.s, s.s); dummy.updateMatrix(); mesh.setMatrixAt(k, dummy.matrix); if (s.c) mesh.setColorAt(k, s.c); k++; }
  mesh.count = k; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); return mesh;
}

function waterMesh(B, noise, uni, biome) {
  const W = B.water, N = 192, S = 160, d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = heightAt(biome, (i / (N - 1) - .5) * S, (j / (N - 1) - .5) * S), depth = clamp((W.level - h) / 4, 0, 1); const k = (j * N + i) * 4; d[k] = depth * 255; d[k + 3] = 255; }
  const hm = new THREE.DataTexture(d, N, N); hm.magFilter = hm.minFilter = THREE.LinearFilter; hm.needsUpdate = true;
  const sky = B.sky;
  const m = new THREE.ShaderMaterial({ transparent: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `varying vec3 wp; #include <fog_pars_vertex>
      void main(){ vec4 w=modelMatrix*vec4(position,1.); wp=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex>
      }`.replace(/; #include <(\w+)>/g, ';\n#include <$1>\n'),
    fragmentShader: `uniform sampler2D tN,tH; uniform float uTime; uniform vec3 deep,shallow,skyC,horC,sunC,sunDir; varying vec3 wp;
#include <fog_pars_fragment>
      void main(){ vec2 p=wp.xz; vec3 n=vec3(0.,1.,0.);
        vec2 a=texture2D(tN,p*.045+vec2(uTime*.012,uTime*.009)).rg-.5, b=texture2D(tN,p*.13-vec2(uTime*.022,-uTime*.014)).rg-.5, c=texture2D(tN,p*.41+vec2(-uTime*.04,uTime*.03)).rg-.5;
        n=normalize(vec3(a.x*.55+b.x*.4+c.x*.22,1.,a.y*.55+b.y*.4+c.y*.22));
        float depth=texture2D(tH,p/160.+.5).r; vec3 V=normalize(cameraPosition-wp);
        float fr=.04+.96*pow(1.-max(dot(n,V),0.),4.); vec3 R=reflect(-V,n);
        vec3 refl=mix(horC,skyC,clamp(R.y*1.8,0.,1.));
        vec3 col=mix(shallow,deep,smoothstep(0.,.6,depth)); col=mix(col,refl,clamp(fr*.9+.08,0.,1.));
        float sp=max(dot(R,sunDir),0.); col+=sunC*(pow(sp,420.)*2.2+pow(sp,48.)*.08);
        float fn=texture2D(tN,p*.19+vec2(uTime*.02,0.)).g; float band=sin(depth*38.-uTime*2.1+fn*9.)*.5+.5;
        float foam=(1.-smoothstep(.02,.34,depth))*smoothstep(.45,.8,band*.62+fn*.6) + (1.-smoothstep(.0,.07,depth));
        foam+=smoothstep(.78,.92,texture2D(tN,p*.09+vec2(uTime*.01,uTime*.016)).r)*.18;
        col=mix(col,vec3(.93,.96,.97),clamp(foam,0.,1.)*.9);
        gl_FragColor=vec4(col,mix(.86,1.,smoothstep(0.,.2,depth)));
        float far=smoothstep(60.,200.,length(wp.xz)); vec3 hz=horC+sunC*pow(max(dot(-V,sunDir),0.),10.)*.35;
#include <fog_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,far*.85);
      }` });
  Object.assign(m.uniforms, { tN: { value: noise }, tH: { value: hm }, uTime: uni.uTime, deep: { value: C(W.deep) }, shallow: { value: C(W.shallow) }, skyC: { value: C(sky.mid) }, horC: { value: C(sky.hor) }, sunC: { value: C(sky.sun) }, sunDir: { value: new THREE.Vector3(...(B.skySun || B.sunDir)).normalize() } });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), m); mesh.position.y = W.level; mesh.userData.tex = hm; return mesh;
}

function pointsCloud(n, color, size, uni, box, mode, tex) {
  const R = rng(31 + n), pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = R.r(box[0], box[1]); pos[i * 3 + 1] = R.r(box[2], box[3]); pos[i * 3 + 2] = R.r(box[4], box[5]); seed[i] = R(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: mode === 'leaf' ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: { uTime: uni.uTime, uPx: uni.uPx, col: { value: C(color) }, size: { value: size }, t: { value: tex }, lo: { value: box[2] }, hi: { value: box[3] } },
    vertexShader: `attribute float seed; uniform float uTime,uPx,size,lo,hi; varying float a; varying float s;
      void main(){ vec3 p=position; float t=uTime*(.18+seed*.25); s=seed;
      ${mode === 'leaf' ? 'p.y=lo+mod(position.y-lo-uTime*(.35+seed*.4),hi-lo); p.x+=sin(t*3.+seed*40.)*1.2+mod(uTime*.3,4.); p.z+=cos(t*2.+seed*20.);' : 'p.x+=sin(t+seed*31.)*1.4; p.y+=sin(t*1.7+seed*17.)*.6; p.z+=cos(t*.8+seed*53.)*1.4;'}
      a=.45+.55*sin(uTime*(1.+seed*2.)+seed*60.); vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=size*uPx*(.6+seed*.8)/-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: mode === 'leaf' ? `uniform vec3 col; uniform float uTime; varying float a; varying float s; void main(){ vec2 q=gl_PointCoord-.5; float an=uTime*(1.+s*2.)+s*20.; q=mat2(cos(an),-sin(an),sin(an),cos(an))*q; if(length(q*vec2(1.,2.4))>.42) discard; gl_FragColor=vec4(col*(.6+s*.7),.95); }`
      : `uniform vec3 col; uniform sampler2D t; varying float a; varying float s; void main(){ gl_FragColor=vec4(col*1.6,texture2D(t,gl_PointCoord).a*a); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
function birds(n, uni, dark) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .22, -.62, 0, -.05, 0, 0, -.12, 0, 0, .22, 0, 0, -.12, .62, 0, -.05], 3));
  const seeds = new Float32Array(n * 4), R = rng(77); for (let i = 0; i < n * 4; i++) seeds[i] = R();
  const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', g.attributes.position); ig.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4)); ig.instanceCount = n;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: uni.uTime, col: { value: C(dark) } },
    vertexShader: `attribute vec4 seed; uniform float uTime; void main(){ float flock=step(.5,seed.w); float an=uTime*(.07+flock*.02)+seed.x*.9+flock*3.1; float r=19.+flock*9.+seed.y*4.; vec3 c=vec3(cos(an)*r*1.3, 3.2+seed.z*2.5+flock*2.+sin(uTime*.7+seed.x*9.)*.5, sin(an)*r*.45-24.);
      vec3 p=position*(.7+seed.y*.35); p.y+=sin(uTime*(7.+seed.z*3.)+seed.x*30.)*abs(p.x)*.75; float h=-an; p=vec3(cos(h)*p.x+sin(h)*p.z,p.y,-sin(h)*p.x+cos(h)*p.z); gl_Position=projectionMatrix*viewMatrix*vec4(c+p,1.); }`,
    fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.); }' });
  const mesh = new THREE.Mesh(ig, m); mesh.frustumCulled = false; return mesh;
}
function aurora(uni) {
  const group = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const g = new THREE.CylinderGeometry(150 - k * 12, 150 - k * 12, 46, 96, 1, true, Math.PI * .62, Math.PI * .76);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { uTime: uni.uTime, k: { value: k } },
      vertexShader: 'uniform float uTime,k; varying vec2 u; void main(){ u=uv; vec3 p=position; float w=sin(uv.x*19.+uTime*.25+k*2.)*5.+sin(uv.x*47.-uTime*.4)*2.; p.xz*=1.+w*.008; p.y+=sin(uv.x*11.+uTime*.15+k)*6.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: `uniform float uTime,k; varying vec2 u; ${NOISE_GLSL} void main(){ float curtain=fbm(vec2(u.x*70.+uTime*.3+k*9.,u.y*.8)); float band=smoothstep(.34,.75,curtain); float v=smoothstep(0.,.12,u.y)*pow(1.-u.y,1.5); float edge=smoothstep(0.,.15,u.x)*smoothstep(1.,.85,u.x); vec3 c=mix(vec3(.15,1.,.7),vec3(.55,.3,1.),smoothstep(.1,.8,u.y+k*.12)); gl_FragColor=vec4(c,band*v*edge*.85); }` });
    const mesh = new THREE.Mesh(g, m); mesh.position.set(0, 33 + k * 4, 0); group.add(mesh);
  }
  return group;
}
function shafts(B, uni, strength) {
  const group = new THREE.Group(), R = rng(12), dir = new THREE.Vector3(...B.sunDir).normalize(), up = new THREE.Vector3(0, 1, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: uni.uTime, col: { value: C(B.sunCol) }, k: { value: .075 * strength } },
    vertexShader: 'varying vec2 u; varying float ph; void main(){ u=uv; ph=modelMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uTime,k; uniform vec3 col; varying vec2 u; varying float ph; void main(){ float e=pow(sin(u.x*3.14159),2.); float v=smoothstep(0.,.35,u.y)*smoothstep(1.,.45,u.y); gl_FragColor=vec4(col,e*v*k*(.65+.35*sin(uTime*.4+ph))); }' });
  for (let i = 0; i < 7; i++) { const g = new THREE.PlaneGeometry(R.r(1.4, 4), 34); const mesh = new THREE.Mesh(g, m); mesh.quaternion.setFromUnitVectors(up, dir); const side = i % 2 ? 1 : -1; mesh.position.set(side * R.r(11, 24), 7, R.r(-22, -7)); group.add(mesh); }
  return group;
}

function ruins(B, amount, biome) {
  const R = rng(91), geos = [], stone = biome === 'cliffs' ? '#b79c86' : '#b8b09a', moss = '#6f8a48';
  const block = (w, h, d, x, y, z, ry = 0, col = stone, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (vnoise(p.getX(i) * 5 + x, p.getY(i) * 5 + p.getZ(i) * 3 + z) - .5) * .16; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); g.deleteAttribute('uv'); const ni = g.toNonIndexed(); ni.computeVertexNormals(); geos.push(paint(ni, col, .2, R)); };
  const pillar = (x, z, h, broken) => { const y = heightAt(biome, x, z); block(1.25, .35, 1.25, x, y + .15, z); let yy = y + .3; const n = Math.round(h / .7); for (let i = 0; i < n; i++) { const g = new THREE.CylinderGeometry(.4, .44, .68, 10).translate(x + (R() - .5) * .08, yy + .34, z + (R() - .5) * .08); g.deleteAttribute('uv'); const ni = g.toNonIndexed(); ni.computeVertexNormals(); geos.push(paint(ni, i === 0 && R() < .5 ? moss : stone, .18, R)); yy += .7; } if (!broken) block(1.15, .3, 1.15, x, yy + .12, z); else block(.7, .4, .6, x, yy, z, R() * 3, stone, .3); };
  const arch = (cx, cz, ry, span, h) => { const dx = Math.cos(ry) * span / 2, dz = -Math.sin(ry) * span / 2; pillar(cx - dx, cz - dz, h); pillar(cx + dx, cz + dz, h); const y = Math.max(heightAt(biome, cx - dx, cz - dz), heightAt(biome, cx + dx, cz + dz)) + h + .45; for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10, u = -Math.cos(a) * span / 2; if (i === 7 && amount < 1) continue; block(span * .19, .5, .85, cx + Math.cos(ry) * u, y + Math.sin(a) * span * .34, cz - Math.sin(ry) * u, ry, stone, Math.PI / 2 - a); } };
  if (amount >= 1) {
    arch(0, -11.5, 0, 6.2, 3.4); arch(-13.8, -4.2, 1.25, 4.4, 2.8); arch(13.8, -4.2, -1.25, 4.4, 2.8);
    [[-9.6, -9.6, 3.5], [9.6, -9.6, 3.5], [-6, -10.9, 2.1], [6, -10.9, 2.8], [-14.6, 1.8, 2.8], [14.6, 1.8, 1.4], [-13.2, 6.4, 1.4], [13.4, 6.8, 2.1]].forEach((p, i) => pillar(p[0], p[1], p[2], i % 2 === 1));
    for (let i = 0; i < 46; i++) { const a = R() * 6.28, r = R.r(11, 18), x = Math.cos(a) * r * 1.3, z = Math.sin(a) * r; if (z > 7 && Math.abs(x) < 10) continue; block(R.r(.3, 1.2), R.r(.2, .6), R.r(.3, .9), x, heightAt(biome, x, z) + .15, z, R() * 3, R() < .3 ? moss : stone, (R() - .5) * .4); }
  } else { pillar(-12.8, -6, 2.8, true); pillar(12.6, -7.4, 3.5); pillar(12.4, 3, 1.4, true); }
  const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: true })); m.castShadow = m.receiveShadow = true; return m;
}
function runeStones(B, uni, glow) {
  const group = new THREE.Group(), R = rng(17);
  const stone = new THREE.MeshStandardMaterial({ color: '#4a4666', roughness: .85, flatShading: true });
  const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(glow).multiplyScalar(2.4) });
  const spots = [[-11.2, -7.4], [11.2, -7.4], [-13, 1], [13, 1], [-11.6, 7.2], [11.6, 7.2], [0, -10]];
  spots.forEach((s, i) => { const y = heightAt('highland', s[0], s[1]); const m = new THREE.Mesh(rockGeo(.55, i + 20, 1), stone); m.scale.set(.9, 2.5, .7); m.position.set(s[0], y + 1, s[1]); m.rotation.y = R() * 3; m.castShadow = true; group.add(m);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.24, .032, 5, i % 2 ? 6 : 4), gm); ring.position.set(s[0], y + 1.5, s[1] + .5); group.add(ring); const bar = new THREE.Mesh(new THREE.BoxGeometry(.05, .62, .05), gm); bar.position.copy(ring.position); group.add(bar); });
  return group;
}
function floatingRocks(B, anim) {
  const group = new THREE.Group(), R = rng(23);
  const rock = new THREE.MeshStandardMaterial({ color: '#6a5f86', roughness: .9, flatShading: true }), top = new THREE.MeshStandardMaterial({ color: '#3f8c74', roughness: .9, flatShading: true });
  const crystal = new THREE.MeshBasicMaterial({ color: new THREE.Color('#62e6ff').multiplyScalar(2.2) });
  const spots = [[-14.5, 1.6, -10, 1.7], [15.5, 2.6, -12, 2.3], [-21, 3.5, -24, 3.8], [8, 2.6, -25, 2.2], [31, 1, -2, 3.4], [-9, 8, -42, 3.8], [-30, -1, 8, 2.4], [24, 9, -34, 2.2], [-17, 1.2, -18, 1.1], [17, .4, -20, .9], [2, 10, -50, 5]];
  spots.forEach((s, i) => { const r = new THREE.Group(); const under = new THREE.Mesh(rockGeo(s[3], i + 2, 2), rock); const p = under.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); if (y < 0) p.setXYZ(k, p.getX(k) * (1 + y / s[3] * .35), y * 1.7, p.getZ(k) * (1 + y / s[3] * .35)); else p.setY(k, y * .28); } under.geometry.computeVertexNormals(); r.add(under);
    const cap = new THREE.Mesh(rockGeo(s[3] * .9, i + 30, 2), top); cap.scale.y = .2; cap.position.y = s[3] * .2; r.add(cap);
    for (let c = 0; c < 3; c++) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(s[3] * R.r(.07, .14)), crystal); const a = R() * 6.28; cr.scale.y = 2.6; cr.position.set(Math.cos(a) * s[3] * .5, s[3] * .45 * (c === 2 ? -3.4 : 1), Math.sin(a) * s[3] * .5); if (c === 2) cr.position.x *= .3; r.add(cr); }
    r.position.set(s[0], s[1], s[2]); group.add(r); anim.push({ o: r, y: s[1], ph: R() * 6.28, amp: .25 + R() * .3, spin: (R() - .5) * .03 }); });
  return group;
}
function waterfall(uni, noise, x, z, top, bottom, w) {
  const h = top - bottom, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: uni.uTime, tN: { value: noise } },
    vertexShader: 'varying vec2 u; void main(){ u=uv; vec3 p=position; p.z+=pow(1.-uv.y,2.)*1.6; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: 'uniform float uTime; uniform sampler2D tN; varying vec2 u; void main(){ float a=texture2D(tN,vec2(u.x*1.4,u.y*.5+uTime*.55)).r; float b=texture2D(tN,vec2(u.x*3.1,u.y*.9+uTime*.9)).g; float f=smoothstep(.35,.75,a*.6+b*.5); float e=smoothstep(0.,.22,u.x)*smoothstep(1.,.78,u.x); gl_FragColor=vec4(mix(vec3(.55,.75,.82),vec3(1.),f),(.45+.5*f)*e*smoothstep(1.,.9,u.y)); }' });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 4, 12), m); mesh.position.set(x, bottom + h / 2, z); return mesh;
}
function cliffWall(x, z, w, h, seed) {
  const g = new THREE.BoxGeometry(w, h, 6, 18, 14, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), t = (Y / h + .5); const n = fbm(X * .35 + seed, Y * .5 + Z * .3, 4) - .5; p.setXYZ(i, X * (1.15 - .45 * t * t) + n * 3, Y + (Y > h * .45 ? n * 2.5 : n * .4), Z + n * 3.4 + (1 - t) * 2.5); }
  g.deleteAttribute('uv'); const ni = g.toNonIndexed(); ni.computeVertexNormals(); const m = new THREE.Mesh(ni, new THREE.MeshStandardMaterial({ color: '#6f6c5c', roughness: .95, flatShading: true })); m.position.set(x, h / 2 - 3, z); return m;
}

/* Builds the whole environment for `biome` (+ a light touch of `accent`, the other battlefield). */
export function buildWorld({ biome, accent, B, tier, noise }) {
  const group = new THREE.Group(), anim = [], uni = { uTime: { value: 0 }, uPx: { value: 800 } };
  const Q = tier === 2 ? 1 : tier === 1 ? .55 : .25, R = rng(1234);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 18), skyMaterial(B, uni)); sky.renderOrder = -10; sky.frustumCulled = false; group.add(sky);
  // terrain: fine near the arena, coarse far away (non-uniform grid)
  const seg = tier === 2 ? 230 : tier === 1 ? 170 : 110, tg = new THREE.PlaneGeometry(2, 2, seg, seg).rotateX(-Math.PI / 2), tp = tg.attributes.position;
  const warp = v => Math.sign(v) * (Math.abs(v) * 46 + Math.pow(Math.abs(v), 3) * 104);
  for (let i = 0; i < tp.count; i++) { const x = warp(tp.getX(i)), z = warp(tp.getZ(i)); tp.setXYZ(i, x, heightAt(biome, x, z), z); }
  tg.computeVertexNormals(); const terrain = new THREE.Mesh(tg, terrainMaterial(B, noise)); terrain.receiveShadow = true; group.add(terrain);
  if (B.water) group.add(waterMesh(B, noise, uni, biome));
  const wl = B.water ? B.water.level : -99, slopeAt = (x, z, y) => Math.abs(heightAt(biome, x + .6, z) - y) + Math.abs(heightAt(biome, x, z + .6) - y);
  const spot = (r, rmin, rmax, fz) => { const a = r() * 6.283, d = Math.sqrt(r()) * (rmax - rmin) + rmin, x = Math.cos(a) * d * 1.35, z = Math.sin(a) * d + (fz || 0); if (rimDist(x, z) < .12) return null; const y = heightAt(biome, x, z); if (y < wl + .5 || y > B.ground.snowLine - 2 || y < -4 || slopeAt(x, z, y) > .75) return null; return { x, y, z }; };
  // grass tufts + flowers
  const gn = Math.round(5200 * B.grass.n * Q);
  const grass = new THREE.InstancedMesh(tuftGeo(B.grass.a, B.grass.b), windMaterial(uni, { vertexColors: true, side: THREE.DoubleSide }, .28), gn);
  scatter(grass, gn, R, r => { const s = spot(r, 6, 27); if (!s || vnoise(s.x * .22, s.z * .22) < .38) return null; s.s = r.r(.7, 1.35); s.y -= .03; return s; }); group.add(grass);
  const fn = Math.round(420 * Q), flower = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.07), new THREE.MeshBasicMaterial(), fn), pal = biome === 'highland' ? ['#7fe0ff', '#c79bff', '#7fffd0'] : biome === 'cliffs' ? ['#ffd45e', '#ff8a70', '#fff0d8'] : ['#ffffff', '#ffd45e', '#e58ad0'];
  const fc = pal.map(C).map(c => biome === 'highland' ? c.multiplyScalar(1.8) : c);
  scatter(flower, fn, R, r => { const s = spot(r, 7, 22); if (!s || vnoise(s.x * .3 + 9, s.z * .3) < .55) return null; s.y += .24; s.s = r.r(.7, 1.3); s.c = fc[(vnoise(s.x * .12, s.z * .12 + 3) * 8 | 0) % 3]; return s; }); group.add(flower);
  // a fringe of grass, pebbles and flowers overlapping the arena border
  { const edge = (r, out) => { const per = 4 * (HALF_W + HALF_D); let t = r() * per; const o = .2 + out * r() * r(); let x, z; if (t < 2 * HALF_W) { x = -HALF_W + t; z = -HALF_D - o; } else if ((t -= 2 * HALF_W) < 2 * HALF_W) { x = -HALF_W + t; z = HALF_D + o; } else if ((t -= 2 * HALF_W) < 2 * HALF_D) { x = -HALF_W - o; z = -HALF_D + t; } else { x = HALF_W + o; z = -HALF_D + t - 2 * HALF_D; } return { x, z, y: heightAt(biome, x, z) - .04 }; };
    const en = Math.round(900 * Math.max(.4, Q)), fringe = new THREE.InstancedMesh(tuftGeo(B.grass.a, B.grass.b), windMaterial(uni, { vertexColors: true, side: THREE.DoubleSide }, .28), en);
    scatter(fringe, en, R, r => { const s = edge(r, 1.5); if (vnoise(s.x * .7, s.z * .7) < .34) return null; s.s = r.r(.55, 1.05); return s; }); group.add(fringe);
    const pn = Math.round(150 * Math.max(.5, Q)), peb = new THREE.InstancedMesh(rockGeo(.3, 11, 1), new THREE.MeshStandardMaterial({ color: B.ground.rock, roughness: .9, flatShading: true }), pn);
    scatter(peb, pn, R, r => { const s = edge(r, 1.1); s.s = .25 + Math.pow(r(), 3) * 1.2; s.sy = s.s * .6; s.rx = r() * .6; return s; }); peb.receiveShadow = true; group.add(peb); }
  // trees
  const tn = Math.round(520 * B.trees.n * (tier === 2 ? 1 : .6));
  if (tn > 0) [pineGeo(B.trees.leaf), broadGeo(B.trees.leaf2)].forEach((geo, k) => { const n = Math.round(tn * (k ? .35 : .65)); const m = new THREE.InstancedMesh(geo, windMaterial(uni, { vertexColors: true }, .012), n); m.castShadow = tier === 2;
    scatter(m, n, R, r => { const s = spot(r, 12.5, 62); if (!s || vnoise(s.x * .09 + k * 5, s.z * .09) < .47) return null; if (s.z > 6 && Math.abs(s.x) < 15) return null; if (s.z < -10 && Math.abs(s.x) < (biome === 'highland' ? 14 : 4)) return null; if (Math.hypot(s.x, s.z + 11) < 5) return null; s.s = r.r(.8, 1.75); s.sy = s.s * r.r(.85, 1.25); s.y -= .15; return s; }); group.add(m); });
  // rocks
  const rn = Math.round(150 * Math.max(.5, Q)), rocks = new THREE.InstancedMesh(rockGeo(.6, 4, 1), new THREE.MeshStandardMaterial({ color: B.ground.rock, roughness: .9, flatShading: true }), rn);
  scatter(rocks, rn, R, r => { const s = spot(r, 8, 36); if (!s) return null; s.s = Math.pow(r(), 3) * 1.6 + .2; s.sy = s.s * r.r(.5, 1); s.rx = r() * .5; return s; }); rocks.castShadow = tier === 2; rocks.receiveShadow = true; group.add(rocks);
  if (biome === 'cliffs') { const im = new THREE.MeshStandardMaterial({ color: '#5d4652', roughness: 1, flatShading: true });
    [[-58, -92, 9, 1.0], [-44, -98, 5, 1.7], [-12, -120, 7, .6], [-21, -117, 3.4, 2.4], [34, -140, 16, .7], [-95, -60, 13, .8], [-33, -50, 2.6, 2.6], [-29, -47, 1.4, 2]].forEach((p, i) => { const m = new THREE.Mesh(rockGeo(p[2], i + 40, 2), im); m.scale.y = p[3]; m.position.set(p[0], B.water.level + p[2] * p[3] * .25, p[1]); group.add(m); }); }
  if (B.ruins) group.add(ruins(B, B.ruins, biome));
  if (B.floating || accent === 'highland') { const f = floatingRocks(B, anim); if (!B.floating) f.children.forEach((c, i) => { if (i % 3) c.visible = false; }); group.add(f); }
  if (biome === 'highland') group.add(runeStones(B, uni, '#6fd8ff'));
  if (B.aurora) group.add(aurora(uni));
  if (B.cloudSea != null) { const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: uni.uTime, tN: { value: noise }, a: { value: C('#3b356e') }, b: { value: C('#b7a5e8') } }, vertexShader: 'varying vec3 wp; void main(){ wp=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }',
      fragmentShader: 'uniform float uTime; uniform sampler2D tN; uniform vec3 a,b; varying vec3 wp; void main(){ float n=texture2D(tN,wp.xz*.008+vec2(uTime*.004,0.)).r*.65+texture2D(tN,wp.xz*.031-vec2(uTime*.009,uTime*.003)).g*.45; float d=length(wp.xz); gl_FragColor=vec4(mix(a,b,smoothstep(.35,.8,n)),smoothstep(.28,.62,n)*.92*(1.-smoothstep(150.,200.,d))); }' });
    [0, -3].forEach(o => { const p = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), cm); p.position.y = B.cloudSea + o; group.add(p); }); }
  if (B.falls) { group.add(cliffWall(-21, -27, 13, 14, 2)); group.add(cliffWall(25, -31, 11, 12, 8)); group.add(waterfall(uni, noise, -20, -20.6, 9.5, -2.2, 3.2)); group.add(waterfall(uni, noise, 24, -24.6, 7.5, -2.2, 2.2)); }
  const tex = dotTexture();
  group.add(pointsCloud(Math.round(260 * Math.max(.4, Q)), B.motes, biome === 'highland' ? .2 : .13, uni, [-22, 22, -.4, 5, -18, 12], 'mote', tex));
  if (B.leaves || accent === 'valley') group.add(pointsCloud(Math.round(120 * Math.max(.4, Q)), '#c8b23a', .2, uni, [-20, 20, -1, 8, -16, 6], 'leaf', tex));
  if (accent === 'cliffs' && biome !== 'cliffs') group.add(pointsCloud(60, '#ffb060', .16, uni, [-20, 20, 0, 7, -18, 6], 'mote', tex));
  group.add(birds(Math.max(4, Math.round(B.birds * Math.max(.5, Q))), uni, biome === 'highland' ? '#bfe8ff' : '#232228'));
  if (tier > 0 && B.rays) group.add(shafts(B, uni, B.rays));
  return {
    group, uni,
    update(t) { uni.uTime.value = t; for (let i = 0; i < anim.length; i++) { const a = anim[i]; a.o.position.y = a.y + Math.sin(t * .45 + a.ph) * a.amp; a.o.rotation.y = t * a.spin; } },
    dispose() { group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const m = o.material; if (m.uniforms && m.uniforms.tH) m.uniforms.tH.value.dispose(); if (m.uniforms && m.uniforms.t) m.uniforms.t.value.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); }); },
  };
}
