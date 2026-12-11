/* RB.World3D Table3D - Brettkarten als echte 3D-Koerper in der GL-Szene (abgerundete Boxen mit Dicke, Kartentextur, Szenenlicht, weiche Schatten).
   Das DOM-Brett bleibt Layout- UND Hit-Test-Quelle: jede `.tboard .cw` wird je Frame gelesen (Layout-Mitte + berechnete Transform von .cw/.card) und als GL-Karte exakt an dieselbe Stelle gezeichnet.
   Die DOM-Kartenflaeche wird per CSS (html.t3d) unsichtbar (Abzeichen/Status/Glows/Hit-Test bleiben). Faellt das Echtbild nicht CORS-sicher in die Textur, bleibt das DOM-Bild sichtbar (html.t3d-dom).
   Schalter: localStorage rb.t3d ('1' an / '0' aus; Standard: an auf Desktop mit WebGL2, ausser unter Automation/Android-WebView/Reduziert), Hash #t3d=1|0. API: RB.World3D.table3d(true|false|'auto'), RB.World3D._t3.stats() */
(function (root) {
  'use strict';
  const RB = root.RB = root.RB || {}; if (!root.document || !root.document.documentElement) return; const W = RB.World3D; if (!W || !W._core) return;
  const CO = W._core, C = CO.C, ST = CO.ST, ENV = CO.ENV, K = CO.K, M = Math, PI = M.PI;
  const T3 = W._t3 = { on: false, cards: new Map(), ghosts: [], N: 0, texN: 0, why: '', pref: 'auto', pile: [], mats: [] };
  const ls = { get(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
  const doc = root.document, html = doc.documentElement;
  const CT = () => RB.CardTex;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const TH0 = .03;          // Kartendicke (Welteinheiten, 1 = 100 px)
  const BASE = .012;        // Karte liegt knapp ueber der Tischebene

  /* ------------------------------------------------------------------ Shader */
  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_uv; layout(location=3) in float a_kind;
uniform mat4 u_vp; uniform vec3 u_pos; uniform float u_yaw; uniform float u_pitch; uniform float u_roll; uniform float u_s; uniform float u_th;
out vec3 v_wp; out vec3 v_n; out vec2 v_uv; out float v_kind; out float v_y;
void main(){
  vec3 p=vec3(a_pos.x*u_s, a_pos.y*u_th - 0.5*u_th, a_pos.z*u_s); vec3 n=a_nrm;
  float c=cos(u_yaw), s=sin(u_yaw); p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  float cp=cos(u_pitch), sp=sin(u_pitch); p=vec3(p.x,cp*p.y-sp*p.z,sp*p.y+cp*p.z); n=vec3(n.x,cp*n.y-sp*n.z,sp*n.y+cp*n.z);
  float cr=cos(u_roll), sr=sin(u_roll); p=vec3(cr*p.x-sr*p.y,sr*p.x+cr*p.y,p.z); n=vec3(cr*n.x-sr*n.y,sr*n.x+cr*n.y,n.z);
  vec3 wp=p+u_pos+vec3(0.0,0.5*u_th,0.0); v_wp=wp; v_n=n; v_uv=a_uv; v_kind=a_kind; v_y=a_pos.y;
  gl_Position=u_vp*vec4(wp,1.0);
}`;
  const FS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_n; in vec2 v_uv; in float v_kind; in float v_y; out vec4 o;
uniform sampler2D u_tex; uniform sampler2D u_back;
uniform vec3 u_sunDir; uniform vec3 u_sunCol; uniform vec3 u_skyCol; uniform vec3 u_gndCol; uniform vec3 u_fogCol; uniform vec2 u_fog; uniform vec3 u_eye; uniform float u_time; uniform mat4 u_vp;
uniform vec4 u_pl[8]; uniform vec3 u_plc[8]; uniform int u_nl;
uniform float u_isBack; uniform float u_diss; uniform float u_alpha; uniform float u_dim; uniform vec4 u_hl; uniform float u_layers; uniform float u_foil; uniform float u_exp; uniform float u_flash;
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec3 n=normalize(v_n); vec3 V=normalize(u_eye-v_wp); vec3 base; float emis=0.0; float gloss=0.0;
  if(v_kind<0.5){
    vec4 t=u_isBack>0.5?texture(u_back,v_uv):texture(u_tex,v_uv); base=t.rgb; gloss=0.55;
    base=mix(base,vec3(dot(base,vec3(0.3,0.5,0.2))),u_dim*0.55)*(1.0-u_dim*0.38);
    // Glanz-Streifen (Kartenfolie), wandert mit dem Blickwinkel
    float sweep=dot(normalize(vec2(1.0,0.6)),v_uv-0.5)*2.4+dot(V.xz,vec2(0.9,0.5))*1.2; float st=exp(-pow(sweep,2.0)*7.0)*0.07; base+=vec3(1.0,0.96,0.85)*st*(0.5+u_foil*1.4);
    if(u_foil>0.0){ float f=sin((v_uv.x+v_uv.y)*9.0+V.x*6.0+u_time*0.4)*0.5+0.5; base+=u_foil*0.08*vec3(f,1.0-f,0.7+0.3*f); }
  } else { float ln=1.0; if(u_layers>1.5){ float q=fract(v_y*u_layers); ln=0.62+0.38*smoothstep(0.0,0.35,q)*smoothstep(1.0,0.75,q); } base=vec3(0.86,0.82,0.7)*0.62*ln; if(u_isBack>0.5) base=vec3(0.16,0.2,0.34)*ln*1.3; gloss=0.1; }
  float alpha=u_alpha;
  if(u_diss>0.001){ float nz=vn(v_uv*vec2(14.0,18.0))*0.7+vn(v_uv*40.0)*0.3; float d=u_diss*1.25-nz; if(d<0.0) discard; float e=1.0-smoothstep(0.0,0.11,d); emis+=e*1.6; base=mix(base,vec3(1.0,0.55,0.16),e*0.85); }
  float ndl=max(dot(n,u_sunDir),0.0); vec3 hemi=mix(u_gndCol,u_skyCol,n.y*0.5+0.5);
  vec3 lit=vec3(0.56)+hemi*0.55+u_sunCol*vec3(1.1,1.02,0.86)*ndl*0.62; vec3 sp=vec3(0.0);
  for(int i=0;i<8;i++){ if(i>=u_nl) break; vec3 d=u_pl[i].xyz-v_wp; float L=length(d)+0.001; float at=clamp(1.0-L/u_pl[i].w,0.0,1.0); at*=at; float nd=max(dot(n,d/L),0.0)*0.8+0.2; lit+=u_plc[i]*at*nd; vec3 R=reflect(-d/L,n); sp+=u_plc[i]*at*pow(max(dot(R,V),0.0),36.0)*gloss*0.5; }
  vec3 R2=reflect(-u_sunDir,n); sp+=u_sunCol*pow(max(dot(R2,V),0.0),46.0)*gloss*0.5;
  if(v_kind<0.5){ // Ecken-/Randabdunklung (AO) + Fresnel-Glanz
    vec2 e=min(v_uv,1.0-v_uv); float ed=min(e.x,e.y); base*=0.9+0.1*smoothstep(0.0,0.03,ed); }
  vec3 col=base*lit*u_exp+base*emis+sp;
  // Zustands-Rand (spielbar/Ziel/ausgewaehlt): leuchtet knapp innerhalb des Kartenrands
  if(u_hl.a>0.001 && v_kind<0.5){ vec2 e=min(v_uv,1.0-v_uv); float ed=min(e.x*1.0,e.y*0.72); float rim=1.0-smoothstep(0.0,0.045,ed); float pul=0.78+0.22*sin(u_time*4.0); col+=u_hl.rgb*rim*u_hl.a*pul*1.15; col+=u_hl.rgb*u_hl.a*0.05; }
  col+=vec3(1.0,0.9,0.6)*u_flash;
  float f=clamp(((gl_FragCoord.w>0.0?1.0/gl_FragCoord.w:0.0)/100.0-u_fog.x)/(u_fog.y-u_fog.x),0.0,1.0); col=mix(col,u_fogCol,f*f*0.7);
  col=1.0-exp(-col*1.7);
  o=vec4(col,alpha);
}`;
  // weiche Schatten (Kontakt + gerichteter Wurf) als Quad auf der Tischebene, Rechteck-SDF
  const SVS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_q;
uniform mat4 u_vp; uniform vec4 u_a; uniform vec4 u_b; uniform vec2 u_off; uniform float u_yaw;
out vec2 v_p;
void main(){ vec2 half_=u_a.zw; float ext=u_b.x+u_b.y+length(u_off)+0.02; vec2 lp=a_q*(half_+vec2(ext)); v_p=lp;
  float c=cos(u_yaw), s=sin(u_yaw); vec2 w=vec2(c*lp.x+s*lp.y,-s*lp.x+c*lp.y); vec3 wp=vec3(u_a.x+w.x, 0.003, u_a.y+w.y);
  gl_Position=u_vp*vec4(wp,1.0); }`;
  const SFS = `#version 300 es
precision highp float; in vec2 v_p; out vec4 o;
uniform vec4 u_a; uniform vec4 u_b; uniform vec2 u_off; uniform float u_yaw; uniform vec3 u_tint;
float sdb(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+vec2(r); return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }
void main(){
  vec2 hs=u_a.zw; float r=min(hs.x,hs.y)*0.12;
  // Kontakt: eng, dunkel; Wurf: um u_off verschoben (in Kartenkoordinaten), weich
  float dC=sdb(v_p,hs,r); float a1=(1.0-smoothstep(-u_b.x*0.4,u_b.x,dC))*u_b.z;
  float c=cos(u_yaw), s=sin(u_yaw); vec2 offL=vec2(c*u_off.x-s*u_off.y,s*u_off.x+c*u_off.y); float dW=sdb(v_p-offL,hs,r); float a2=(1.0-smoothstep(-u_b.y*0.5,u_b.y,dW))*u_b.w;
  float a=1.0-(1.0-a1)*(1.0-a2); o=vec4(u_tint*a,a);
}`;
  // Matte / Intarsien (Tischflaeche unter Basen, Runen, Schlachtfeld-Rahmen): weich gekantetes Rechteck mit Stoff-/Leder-Struktur
  const MVS = `#version 300 es
precision highp float; layout(location=0) in vec2 a_q; uniform mat4 u_vp; uniform vec4 u_r; uniform float u_y; out vec2 v_p; out vec3 v_w;
void main(){ vec2 lp=a_q*u_r.zw; v_p=lp; vec3 wp=vec3(u_r.x+lp.x,u_y,u_r.y+lp.y); v_w=wp; gl_Position=u_vp*vec4(wp,1.0); }`;
  const MFS = `#version 300 es
precision highp float; in vec2 v_p; in vec3 v_w; out vec4 o;
uniform vec4 u_r; uniform vec3 u_c; uniform vec3 u_sunCol; uniform vec3 u_skyCol; uniform float u_a; uniform float u_rim; uniform float u_time; uniform vec3 u_gl;
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float sdb(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+vec2(r); return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }
void main(){
  vec2 hs=u_r.zw; float d=sdb(v_p,hs,0.09); if(d>0.0) discard;
  float cloth=vn(v_w.xz*95.0)*0.5+vn(v_w.xz*310.0)*0.5; vec3 base=u_c*(0.8+0.34*cloth);
  float edge=smoothstep(0.0,0.075,-d); vec3 col=base*(0.62+0.38*edge)*(vec3(0.55)+u_skyCol*0.9+u_sunCol*0.5);
  float st=smoothstep(0.012,0.0,abs(d+0.038)); col=mix(col,u_gl,st*0.55*u_rim); col+=u_gl*exp(d*22.0)*0.1*u_rim;
  float f=smoothstep(0.03,0.0,abs(d+0.004)); col=mix(col,vec3(0.02),f*0.7);
  o=vec4(1.0-exp(-col*1.7),u_a);
}`;

  /* ------------------------------------------------------------------ GL-Ressourcen */
  let gl = null, PC = null, PS = null, PM = null, meshes = null, quadVao = null, quadVb = null, aniso = null, backTex = null; const TEX = new Map();
  function rrPoly(hw, hh, r, seg) { const pts = []; const cx = [hw - r, -hw + r, -hw + r, hw - r], cz = [hh - r, hh - r, -hh + r, -hh + r]; const a0 = [0, PI / 2, PI, PI * 1.5]; for (let k = 0; k < 4; k++) for (let i = 0; i <= seg; i++) { const a = a0[k] + i / seg * PI / 2; pts.push([cx[k] + M.cos(a) * r, cz[k] + M.sin(a) * r, M.cos(a), M.sin(a)]); } return pts; }
  function buildMesh(aw, ah) {
    const hw = aw / 2, hh = ah / 2, r = .06, seg = 5; const P = rrPoly(hw, hh, r, seg), n = P.length; const V = [], I = [];
    const uv = (x, z) => [(x + hw) / aw, (z + hh) / ah];
    V.push(0, 1, 0, 0, 1, 0, .5, .5, 0); for (let i = 0; i < n; i++) { const p = P[i], u = uv(p[0], p[1]); V.push(p[0], 1, p[1], 0, 1, 0, u[0], u[1], 0); }
    for (let i = 0; i < n; i++) I.push(0, 1 + i, 1 + (i + 1) % n);
    const sb = V.length / 9;   // Seitenwand: pro Perimeterpunkt 2 Vertices (oben/unten) mit glatter Aussen-Normale
    for (let i = 0; i < n; i++) { const p = P[i]; V.push(p[0], 1, p[1], p[2], 0, p[3], .5, .5, 1, p[0], 0, p[1], p[2], 0, p[3], .5, .5, 1); }
    for (let i = 0; i < n; i++) { const a = sb + i * 2, b = sb + ((i + 1) % n) * 2; I.push(a, a + 1, b, b, a + 1, b + 1); }
    const vb = gl.createBuffer(), ib = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 36, 32);
    gl.bindVertexArray(null); return { vao: vao, n: I.length, vb: vb, ib: ib };
  }
  function glInit() {
    gl = CO.gl; if (!gl) return false;
    PC = CO.compile(VS, FS, 't3card'); PS = CO.compile(SVS, SFS, 't3shadow'); PM = CO.compile(MVS, MFS, 't3mat');
    meshes = { p: buildMesh(1, 1.398), l: buildMesh(1.398, 1) };
    quadVao = gl.createVertexArray(); quadVb = gl.createBuffer(); gl.bindVertexArray(quadVao); gl.bindBuffer(gl.ARRAY_BUFFER, quadVb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    aniso = gl.getExtension('EXT_texture_filter_anisotropic'); TEX.clear(); backTex = null; return true;
  }
  function upload(canvas) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, M.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    gl.activeTexture(gl.TEXTURE0); return t;
  }
  let paintBudget = 3;
  function texOf(defId, land) {
    const key = defId + (land ? '|L' : ''); let r = TEX.get(key);
    if (r) { r.last = T3.frame; return r; }
    if (paintBudget <= 0) return null; paintBudget--;
    const f = CT().face(defId, land); r = { tex: upload(f.canvas), land: f.land, last: T3.frame, art: false, defId: defId }; TEX.set(key, r); T3.texN = TEX.size;
    if (!CT().noArt && !T3.noArt) CT().art(defId, c => { if (!c || !gl || !T3.on) { if (!c && CT().corsBlocked && !T3.domImg) { T3.domImg = true; html.classList.add('t3d-dom'); } return; } const old = r.tex; try { r.tex = upload(c); r.art = true; if (old) gl.deleteTexture(old); } catch (e) { /* ignore */ } });
    if (TEX.size > 150) { let worst = null, wk = null; TEX.forEach((v, k) => { if (v.last < T3.frame - 30 && (!worst || v.last < worst.last)) { worst = v; wk = k; } }); if (worst) { gl.deleteTexture(worst.tex); TEX.delete(wk); } }
    return r;
  }
  function getBack() { if (!backTex) backTex = upload(CT().back()); return backTex; }

  /* ------------------------------------------------------------------ DOM -> Pose */
  const tmpP = { x: 0, y: 0 };
  function offs(el, tb, o) { let x = 0, y = 0, e = el; while (e && e !== tb) { x += e.offsetLeft; y += e.offsetTop; const p = e.offsetParent; if (p && p !== tb) { x += p.clientLeft; y += p.clientTop; } e = p; } if (e !== tb) return false; o.x = x; o.y = y; return true; }
  const _o = { x: 0, y: 0 }, _o2 = { x: 0, y: 0 };
  const XF = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, tz: 0, ox: 0, oy: 0, id: true };
  function readXf(el) {
    const cs = root.getComputedStyle(el), t = cs.transform; XF.id = true; XF.tz = 0; XF.a = 1; XF.b = 0; XF.c = 0; XF.d = 1; XF.e = 0; XF.f = 0;
    if (t && t !== 'none') { const i = t.indexOf('('), v = t.slice(i + 1, -1).split(','); if (t.charCodeAt(7) === 51 || t.indexOf('matrix3d') === 0) { if (v.length === 16) { XF.a = +v[0]; XF.b = +v[1]; XF.c = +v[4]; XF.d = +v[5]; XF.e = +v[12]; XF.f = +v[13]; XF.tz = +v[14]; XF.id = false; } } else if (v.length === 6) { XF.a = +v[0]; XF.b = +v[1]; XF.c = +v[2]; XF.d = +v[3]; XF.e = +v[4]; XF.f = +v[5]; XF.id = false; } }
    const sc = cs.scale; if (sc && sc !== 'none') { const s = parseFloat(sc); if (s && s !== 1) { XF.a *= s; XF.b *= s; XF.c *= s; XF.d *= s; XF.id = false; } }
    const to = cs.transformOrigin; if (to) { const q = to.split(' '); XF.ox = parseFloat(q[0]) || 0; XF.oy = parseFloat(q[1]) || 0; } else { XF.ox = el.offsetWidth / 2; XF.oy = el.offsetHeight / 2; }
    return !XF.id;
  }
  // transformiert den Punkt P (tboard-px) um den Ursprung (bx+ox, by+oy); liefert Winkel und Skalierung
  function applyXf(P, bx, by, acc) { const px = bx + XF.ox, py = by + XF.oy, dx = P.x - px, dy = P.y - py; P.x = px + XF.a * dx + XF.c * dy + XF.e; P.y = py + XF.b * dx + XF.d * dy + XF.f; acc.ang += M.atan2(XF.b, XF.a); acc.sc *= M.hypot(XF.a, XF.b); acc.tz += XF.tz; }
  const ACC = { ang: 0, sc: 1, tz: 0 };
  const PT = { x: 0, y: 0 };
  function poseOf(cw, card, tb) {
    if (!card || !offs(card, tb, _o)) return false; const w = card.offsetWidth, h = card.offsetHeight; if (w < 6 || h < 6) return false;
    PT.x = _o.x + w / 2; PT.y = _o.y + h / 2; ACC.ang = 0; ACC.sc = 1; ACC.tz = 0;
    if (readXf(card)) applyXf(PT, _o.x, _o.y, ACC);
    if (offs(cw, tb, _o2) && readXf(cw)) applyXf(PT, _o2.x, _o2.y, ACC);
    const bw = cw.closest && cw.closest('.bfwrap'); if (bw && cw.classList.contains('bfc') && offs(bw, tb, _o2) && readXf(bw)) applyXf(PT, _o2.x, _o2.y, ACC);
    if (C.flat) {   // flaches DOM (Reduziert/Mobil): Bildschirmmitte -> Tischebene, Breite ueber die Bodenprojektion
      const r = card.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; W.pickGround(cx, cy, G0); W.pickGround(cx - 40, cy, G1); W.pickGround(cx + 40, cy, G2); const kx = M.abs(G2.x - G1.x) / 80;
      POSE.x = G0.x; POSE.z = G0.z; POSE.w = w * ACC.sc * kx; POSE.h = h * ACC.sc * kx;
    } else { POSE.x = (PT.x - C.bw / 2) / K; POSE.z = (PT.y - C.bh) / K; POSE.w = w * ACC.sc / K; POSE.h = h * ACC.sc / K; } POSE.ang = ACC.ang; POSE.tz = ACC.tz / K; POSE.pw = w; POSE.ph = h; return true;
  }
  const G0 = { x: 0, y: 0, z: 0 }, G1 = { x: 0, y: 0, z: 0 }, G2 = { x: 0, y: 0, z: 0 };
  const POSE = { x: 0, z: 0, w: 1, h: 1, ang: 0, tz: 0, pw: 0, ph: 0 };

  /* ------------------------------------------------------------------ Entitaeten */
  const PTR = { x: -1, y: -1 }; doc.addEventListener('pointermove', e => { PTR.x = e.clientX; PTR.y = e.clientY; }, { passive: true });
  let ORD = [], GH = T3.ghosts, frameNo = 0; T3.frame = 0;
  const _pj = { x: 0, y: 0 };
  function spring(e, k, tg, dt) { if (ST.rm) { e[k] = tg; e[k + 'v'] = 0; return; } const a = (tg - e[k]) * 240 - e[k + 'v'] * 24; e[k + 'v'] += a * dt; e[k] += e[k + 'v'] * dt; }
  function newEnt(key) { return { key: key, el: null, f: -1, x: 0, z: 0, y: BASE, yaw: 0, s: 1, w: 1, h: 1, land: false, back: false, defId: null, th: TH0, layers: 0, lift: 0, liftv: 0, pitch: 0, pitchv: 0, roll: 0, rollv: 0, spawn: 1, alpha: 1, dim: 0, hl: [0, 0, 0, 0], dis: 0, kind: 'card', fresh: true, rank: 0, ex: 0, exv: 0, lastSeen: 0, hov: false, flash: 0, tz: 0 }; }
  const HLC = { playable: [1, .78, .25], movable: [.4, .72, 1], cand: [.35, 1, .5], targeted: [1, .45, .35], picked: [.4, 1, .9], selected: [1, 1, 1], 'react-now': [.7, .5, 1] };
  function hlOf(card, out) { let a = 0, r = 0, g = 0, b = 0; const cl = card.classList; for (const k in HLC) if (cl.contains(k)) { const c = HLC[k]; r = c[0]; g = c[1]; b = c[2]; a = k === 'selected' || k === 'picked' ? 1 : .8; if (k === 'picked' || k === 'selected' || k === 'targeted') break; } out[0] = r; out[1] = g; out[2] = b; out[3] = a; }
  function keyOf(cw, card) {
    let id = card && card.getAttribute('data-card-id'); if (id) return 'c' + id; id = cw.getAttribute('data-fx'); if (id) return 'f' + id;
    if (!cw.__t3k) cw.__t3k = 'e' + (++keySeq); return cw.__t3k;
  }
  let keySeq = 0;
  function defOf(card) { const id = card.getAttribute('data-card-id'); if (id) { try { const S = RB.UI && RB.UI._S, r = S && S.idx && S.idx[id]; if (r && r.card && r.card.defId) return r.card.defId; } catch (e) { /* ignore */ } } return card.getAttribute('data-def-id'); }

  function collect(dt, t) {
    const tb = doc.querySelector('.table .tboard'); ORD.length = 0; if (!tb || !C.bw) return;
    frameNo = ++T3.frame; paintBudget = 3; const els = tb.querySelectorAll('.cw'); let newN = 0, rank = 0;
    for (let i = 0; i < els.length; i++) {
      const cw = els[i]; if (cw.classList.contains('empty')) continue; const par = cw.parentElement; if (par && par.closest && par.closest('.cw')) continue;   // verschachtelte Vorschau (Hidden-Peek)
      if (cw.classList.contains('flyhid') || cw.closest('.pstack')) continue;
      const card = cw.firstElementChild; if (!card || !card.classList.contains('card')) continue;
      if (!poseOf(cw, card, tb)) continue;
      const key = keyOf(cw, card); let e = T3.cards.get(key); let ghostRev = false;
      if (!e) { for (let g = GH.length - 1; g >= 0; g--) if (GH[g].key === key) { e = GH[g]; GH.splice(g, 1); ghostRev = true; break; } }
      if (!e) { e = newEnt(key); T3.cards.set(key, e); newN++; } else if (ghostRev) { T3.cards.set(key, e); e.dis = 0; }
      e.el = cw; e.f = frameNo; e.rank = rank++;
      const back = cw.classList.contains('back'); e.back = back; const def = back ? null : defOf(card); e.defId = def; e.kind = 'card';
      const cs = root.getComputedStyle(cw), op = parseFloat(cs.opacity); e.alpha = (op === op ? op : 1) * (cs.visibility === 'hidden' ? 0 : 1);
      e.x = POSE.x; e.z = POSE.z; e.w = POSE.w; e.h = POSE.h; e.pw = POSE.pw; e.ph = POSE.ph;
      const exh = cw.classList.contains('exh') || cw.classList.contains('exh-land'); const hov = !!(cw.matches && cw.matches(':hover')) && !back;
      e.hov = hov; e.dim = cw.classList.contains('rune') ? (exh ? 1 : 0) : (exh ? .7 : 0); if (cw.classList.contains('exh-land')) e.dim = .5;
      const land = POSE.pw > POSE.ph * 1.05; e.land = land;
      const tgEx = exh && !cw.classList.contains('land') && M.abs(POSE.ang) < .7 ? 1 : 0;   // erschoepft = auf dem Tisch quer gelegt
      spring(e, 'ex', tgEx, dt); if (M.abs(e.ex) > 1.4) e.ex = 1.4;
      e.yaw = -POSE.ang - e.ex * PI / 2 * (cw.classList.contains('rune') ? .86 : 1); e.s = e.w * (1 - .1 * e.ex);
      e.tz = POSE.tz; hlOf(card, e.hl); if (card.classList.contains('dragging')) e.alpha *= .35;
      e.y = BASE + M.min(e.rank, 80) * .0004 - e.ex * .0;
      let tr = 0, tp = hov ? .2 : 0; if (hov && PTR.x >= 0) { W.project(e.x, e.y, e.z, _pj); const nx = clamp((PTR.x - _pj.x) / M.max(8, e.pw * .5), -1.2, 1.2), ny = clamp((PTR.y - _pj.y) / M.max(8, e.ph * .5), -1.2, 1.2); tr = -nx * .09; tp += ny * .06; }
      spring(e, 'lift', hov ? .05 : 0, dt); e.lift = M.max(0, e.lift); spring(e, 'pitch', tp, dt); spring(e, 'roll', tr, dt);
      if (e.fresh) { e.fresh = false; e.spawn = ST.rm ? 1 : 0; e.born = t; }
      ORD.push(e);
    }
    // Matten unter Basis / Runenreihe (aus dem DOM-Layout)
    { let n = 0; const ms = tb.querySelectorAll('.brow > .base, .brow .rlane'); for (let i = 0; i < ms.length; i++) { const el = ms[i]; if (!offs(el, tb, _o) || el.offsetWidth < 20) continue; const m = T3.mats[n] || (T3.mats[n] = { x: 0, z: 0, w: 1, d: 1, kind: 0, me: false }); m.x = (_o.x + el.offsetWidth / 2 - C.bw / 2) / K; m.z = (_o.y + el.offsetHeight / 2 - C.bh) / K; m.w = el.offsetWidth / K; m.d = el.offsetHeight / K; m.kind = el.classList.contains('rlane') ? 1 : 0; const row = el.closest('.brow'); m.me = !!(row && row.classList.contains('me')); n++; } T3.mats.length = n; }
    // Stapel (Deck / Trash)
    const piles = tb.querySelectorAll('.pile.stackp'); T3.pile.length = 0;
    for (let i = 0; i < piles.length; i++) {
      const p = piles[i], st = p.querySelector('.pstack'); if (!st) continue; const cw = st.querySelector('.cw.pk:not(.empty)'); const cnt = parseInt((p.querySelector('.pile-n') || {}).textContent, 10) || 0; if (!cw || !cnt) continue;
      const card = cw.firstElementChild; if (!card || !poseOf(cw, card, tb)) continue;
      const key = 'p' + (p.getAttribute('data-pk') || i) + '-' + (p.getAttribute('data-owner') || ''); let e = T3.cards.get(key); if (!e) { e = newEnt(key); T3.cards.set(key, e); e.fresh = false; e.spawn = 1; e.kind = 'pile'; }
      e.el = cw; e.f = frameNo; e.x = POSE.x; e.z = POSE.z; e.w = POSE.w; e.h = POSE.h; e.pw = POSE.pw; e.ph = POSE.ph; e.s = e.w; e.yaw = -POSE.ang; e.back = cw.classList.contains('back'); e.defId = e.back ? null : defOf(card);
      e.land = false; e.alpha = 1; e.dim = 0; e.layers = M.min(cnt, 40); e.th = TH0 + M.min(cnt, 60) * .0042; e.y = BASE; e.hl[3] = 0; e.hov = false; e.lift = 0; e.pitch = 0; e.roll = 0; e.ex = 0; e.rank = 0;
      if (p.classList.contains('cand') || p.classList.contains('playable-pile')) { e.hl[0] = 1; e.hl[1] = .78; e.hl[2] = .25; e.hl[3] = .7; }
      ORD.push(e);
    }
    T3.bulk = newN > 8 || frameNo < 4 || performance.now() - T3.t0 < 900; if (T3.bulk) { for (let i = 0; i < ORD.length; i++) { if (ORD[i].born === t) ORD[i].spawn = 1; } }
    // nicht mehr vorhanden: Geist (Aufloesung) fuer Einheiten/Gear, sonst weg
    T3.cards.forEach((e, k) => { if (e.f !== frameNo) { if (e.kind === 'card' && !e.back && e.alpha > .5 && e.spawn >= 1 && !T3.bulk && GH.length < 24 && e.lastDraw === frameNo - 1) { e.gt = t; e.dis = 0; GH.push(e); } T3.cards.delete(k); } });
    T3.N = ORD.length;
  }

  /* ------------------------------------------------------------------ Zeichnen */
  const _eye = [0, 0, 0];
  function setScene(P, t) {
    const u = P.u; gl.uniformMatrix4fv(u.u_vp, false, C.vp);
    gl.uniform3f(u.u_sunDir, ENV.dirN[0], ENV.dirN[1], ENV.dirN[2]); gl.uniform3f(u.u_sunCol, ENV.sun[0] * .75, ENV.sun[1] * .75, ENV.sun[2] * .75); gl.uniform3f(u.u_skyCol, ENV.sky[0], ENV.sky[1], ENV.sky[2]); gl.uniform3f(u.u_gndCol, ENV.gnd[0], ENV.gnd[1], ENV.gnd[2]);
    gl.uniform3f(u.u_fogCol, ENV.fog[0], ENV.fog[1], ENV.fog[2]); gl.uniform2f(u.u_fog, 13, 34); gl.uniform3f(u.u_eye, C.ex, C.ey, C.ez); gl.uniform1f(u.u_time, t);
    gl.uniform1i(u.u_nl, CO.getNL()); gl.uniform4fv(u.u_pl, CO.PL); gl.uniform3fv(u.u_plc, CO.PLC); gl.uniform1f(u.u_exp, 1.32);
  }
  function drawCard(e, t, dis, depthOnly) {
    const u = PC.u; const tr = e.back ? null : texOf(e.defId, e.land);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tr ? tr.tex : getBack()); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, getBack());
    const land = tr ? tr.land : e.land; const m = land ? meshes.l : meshes.p; if (e.m !== m) { e.m = m; }
    gl.bindVertexArray(m.vao);
    const sp = e.spawn, se = sp >= 1 ? 1 : 1 - M.pow(1 - sp, 3), drop = (1 - se) * .42 * (sp >= 1 ? 0 : 1);
    const lift = e.lift + drop + (e.tz > 0 ? e.tz : 0);
    gl.uniform3f(u.u_pos, e.x, e.y + e.th * .0 + lift, e.z); gl.uniform1f(u.u_yaw, e.yaw + (1 - se) * .5); gl.uniform1f(u.u_pitch, e.pitch + (1 - se) * -.35); gl.uniform1f(u.u_roll, e.roll); gl.uniform1f(u.u_s, (land ? e.s / 1.398 : e.s) * (.9 + .1 * se)); gl.uniform1f(u.u_th, e.th);
    gl.uniform1f(u.u_isBack, e.back || !tr ? 1 : 0); gl.uniform1f(u.u_diss, dis || 0); gl.uniform1f(u.u_alpha, 1); gl.uniform1f(u.u_dim, e.dim); gl.uniform4f(u.u_hl, e.hl[0], e.hl[1], e.hl[2], e.hl[3]); gl.uniform1f(u.u_layers, e.layers);
    gl.uniform1f(u.u_foil, e.defId && T3.foil && T3.foil(e.defId) ? 1 : 0); gl.uniform1f(u.u_flash, e.flash > 0 ? e.flash : 0);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); ST.draws++; ST.tris += m.n / 3;
  }
  const SH = { a: new Float32Array(4), b: new Float32Array(4) };
  function drawShadows(t) {
    gl.useProgram(PS.p); const u = PS.u; gl.uniformMatrix4fv(u.u_vp, false, C.vp); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.depthFunc(gl.ALWAYS); gl.bindVertexArray(quadVao);
    const sd = ENV.dirN, k = 1 / M.max(.35, sd[1]), ox = -sd[0] * k, oz = -sd[2] * k, night = ENV.st; gl.uniform3f(u.u_tint, 0, 0, 0);
    const draw = (e, h, a) => { const ls_ = e.m === meshes.l, s = (ls_ ? e.s / 1.398 : e.s) * (e.spawn >= 1 ? 1 : .95); gl.uniform4f(u.u_a, e.x, e.z, ls_ ? .699 * s : .5 * s, ls_ ? .5 * s : .699 * s); gl.uniform4f(u.u_b, .012 + h * .08, .035 + h * .9, .62 * a, .4 * a * (1 - night * .5)); gl.uniform2f(u.u_off, ox * h, oz * h); gl.uniform1f(u.u_yaw, e.yaw); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ST.draws++; };
    for (let i = 0; i < ORD.length; i++) { const e = ORD[i]; if (e.alpha < .05) continue; const se = e.spawn >= 1 ? 1 : 1 - M.pow(1 - e.spawn, 3); draw(e, e.lift + (1 - se) * .42 + e.th + .02, e.alpha * (.4 + .6 * se)); }
    gl.bindVertexArray(null); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
  }
  function drawMats(t) {
    if (!PM || !T3.mats.length) return; gl.useProgram(PM.p); const mu = PM.u; gl.uniformMatrix4fv(mu.u_vp, false, C.vp); gl.uniform3f(mu.u_sunCol, ENV.sun[0], ENV.sun[1], ENV.sun[2]); gl.uniform3f(mu.u_skyCol, ENV.sky[0], ENV.sky[1], ENV.sky[2]); gl.uniform1f(mu.u_time, t); gl.uniform1f(mu.u_a, 1); gl.bindVertexArray(quadVao);
    for (let i = 0; i < T3.mats.length; i++) { const m = T3.mats[i]; gl.uniform4f(mu.u_r, m.x, m.z, m.w / 2, m.d / 2); gl.uniform1f(mu.u_y, .004 + m.kind * .001);
      if (m.kind === 1) { gl.uniform3f(mu.u_c, .2, .13, .09); gl.uniform3f(mu.u_gl, .85, .65, .35); } else if (m.me) { gl.uniform3f(mu.u_c, .11, .2, .42); gl.uniform3f(mu.u_gl, .45, .7, 1); } else { gl.uniform3f(mu.u_c, .42, .12, .14); gl.uniform3f(mu.u_gl, 1, .5, .45); }
      gl.uniform1f(mu.u_rim, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ST.draws++; }
    gl.bindVertexArray(null);
  }
  T3.solid = function (t) {
    if (!gl || !PC) return; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    drawMats(t); gl.depthFunc(gl.LESS);
  };
  T3.trans = function (t) {
    if (!gl || !PC) return; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    const p0 = performance.now(); if (!T3.noShadow) drawShadows(t);
    gl.useProgram(PC.p); setScene(PC, t); const u = PC.u; gl.uniform1i(u.u_tex, 2); gl.uniform1i(u.u_back, 3); gl.disable(gl.CULL_FACE);
    // Karten in DOM-Reihenfolge (Hover zuletzt). Pro Karte erst ein Tiefen-Reset unter der Silhouette (Karte liegt immer ueber Gelaende/Dioramen), dann die eigentliche Karte.
    const one = e => { if (e.alpha < .02) return; e.lastDraw = frameNo; gl.colorMask(false, false, false, false); gl.depthFunc(gl.ALWAYS); drawCard(e, t, 0, true); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); drawCard(e, t, 0, false); };
    for (let i = 0; i < ORD.length; i++) if (!ORD[i].hov) one(ORD[i]);
    for (let i = 0; i < ORD.length; i++) if (ORD[i].hov) one(ORD[i]);
    for (let i = GH.length - 1; i >= 0; i--) { const g = GH[i], a = (t - g.gt) / .55; if (a >= 1) { GH.splice(i, 1); continue; } g.f = frameNo; g.lastDraw = -9; drawCard(g, t, a); }
    gl.bindVertexArray(null); gl.depthFunc(gl.LESS); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); T3.msD = (T3.msD || 0) * .93 + (performance.now() - p0) * .07;
  };

  /* ------------------------------------------------------------------ Lebenszyklus */
  T3.update = function (dt, t) { const p0 = performance.now(); collect(dt, t); T3.msU = (T3.msU || 0) * .93 + (performance.now() - p0) * .07; const E = T3.cards; for (let i = 0; i < ORD.length; i++) { const e = ORD[i]; if (e.spawn < 1) { e.spawn = M.min(1, e.spawn + dt / .5); if (e.spawn >= 1 && !ST.rm && e.kind === 'card') { W.burst(e.x, .02, e.z, 6, [.8, .74, .62], .35, .06, .7, true); e.flash = .0; } } } void E; };
  T3.fail = function (e) { if (root.console) console.warn('[Table3D] disabled:', e && e.message || e); T3.why = 'error'; T3.stop(); T3.dead = true; };
  T3.reset = function () { if (!T3.on) return; try { glInit(); } catch (e) { T3.fail(e); } };
  T3.start = function () {
    if (T3.on || T3.dead) return false; if (!CO.gl) return false; try { if (!glInit()) return false; } catch (e) { T3.dead = true; T3.why = String(e && e.message || e).slice(0, 300); if (root.console) console.warn('[Table3D] init failed: ' + T3.why); return false; }
    T3.cards.clear(); GH.length = 0; T3.frame = 0; T3.bulk = true; T3.why = ''; T3.on = true; html.classList.add('t3d'); ST.dirty = true; T3.t0 = performance.now(); return true;
  };
  T3.stop = function () { if (!T3.on) return; T3.on = false; html.classList.remove('t3d'); html.classList.remove('t3d-dom'); T3.domImg = false; T3.cards.clear(); GH.length = 0; ORD.length = 0; if (gl) { TEX.forEach(v => { try { gl.deleteTexture(v.tex); } catch (e) { /* ignore */ } }); } TEX.clear(); T3.texN = 0; ST.dirty = true; };
  T3.stats = function () { return { on: T3.on, msUpdate: +(T3.msU || 0).toFixed(2), msDraw: +(T3.msD || 0).toFixed(2), noShadow: !!T3.noShadow, cards: ORD.length, ghosts: GH.length, tex: TEX.size, pile: T3.pile.length, why: T3.why, artBlocked: !!T3.domImg }; };
  T3.glCards = function () { const out = []; ORD.forEach(e => out.push({ key: e.key, x: e.x, z: e.z, y: e.y, w: e.s, back: e.back, defId: e.defId, el: e.el, alpha: e.alpha, yaw: e.yaw, land: e.land, kind: e.kind })); return out; };
  T3.texInfo = function () { const o = []; TEX.forEach((v, k) => o.push({ k: k, art: v.art })); return o; };

  /* Standardwert: an auf Desktop mit WebGL2 (nicht Android-WebView/Stabil, nicht Automation, nicht Effects != Full). Auto-Rueckfall bei dauerhaft schwacher Leistung. */
  function wanted() {
    const h = String(root.location && root.location.hash || ''); let v = T3.override != null ? T3.override : /t3d=1/.test(h) ? '1' : /t3d=0/.test(h) ? '0' : ls.get('rb.t3d');
    T3.pref = v === '1' ? 'on' : v === '0' ? 'off' : 'auto'; if (v === '0') return false; if (T3.perfOff && v !== '1') return false;
    // v25.1: Table3D ist vorerst AUS (Kartenbilder sind in WebGL wegen CORS nicht nutzbar) - nur per #t3d=1 zum Entwickeln
    return /t3d=1/.test(h) || T3.override === '1';
  }
  let slow = 0, tick = 0;
  function check() {
    const ok = ST.on && ST.layers && !ST.stable && !!CO.gl && !T3.dead && wanted();
    if (ok && !T3.on) T3.start(); else if (!ok && T3.on) T3.stop();
    if (T3.on) { if (!navigator.webdriver && ST.avg > 0) T3.noShadow = ST.avg > 26 && T3.pref !== 'on' ? true : (ST.avg < 20 ? false : T3.noShadow); }
    if (T3.on && !ST.mobile) { tick++; if (T3.pref !== 'on' && ST.avg > 0) { if (ST.avg > 38 && T3.on && performance.now() - T3.t0 > 6000) slow++; else slow = M.max(0, slow - 1); if (slow >= 5) { T3.perfOff = true; T3.why = 'perf'; T3.stop(); } } }
  }
  setInterval(check, 600);
  W.table3d = function (v) { T3.override = v === 'auto' ? 'auto' : v ? '1' : '0'; if (v === 'auto') { ls.set('rb.t3d', 'auto'); T3.perfOff = false; } else { ls.set('rb.t3d', v ? '1' : '0'); T3.perfOff = false; T3.dead = false; } check(); return T3.on; };
  W.table3dPref = function () { wanted(); return T3.pref; };
})(typeof window !== 'undefined' ? window : globalThis);
