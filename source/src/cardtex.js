/* RB.CardTex - Kartentexturen fuer Table3D (table3d.js).
   face(defId)   -> {canvas, land}  prozedural mit Canvas2D gezeichnete Kartenflaeche (Rahmen nach Domaene, Kunstflaeche mit Sigil, Name, Typzeile, Regeltext, Schluesselwort-Chips)
   back()        -> canvas          Kartenrueckseite
   art(defId, cb)-> versucht das echte Kartenbild (RB.Images) mit crossOrigin='anonymous' zu laden; cb(canvas|null). null = Bild nicht ladbar ODER Canvas "tainted" -> Aufrufer bleibt bei der prozeduralen Karte.
   Kosten-/Might-/Status-Abzeichen werden NICHT in die Textur gemalt (dynamisch: sie bleiben als DOM-Overlays ueber der GL-Karte). */
(function (root) {
  'use strict';
  const RB = root.RB = root.RB || {}; const M = Math;
  const TW = 256, TH = 358;                                  // Hochformat; Querformat (Battlefield) = 358 x 256
  const DC = { Fury: '#e0452c', Calm: '#3fb6a8', Mind: '#4a90e2', Body: '#e8902e', Chaos: '#9a58d8', Order: '#e4c74a' };
  const DD = { Fury: '#5a1710', Calm: '#0f4640', Mind: '#12356a', Body: '#6a3c0a', Chaos: '#3c1a62', Order: '#5c4a0c' };
  function hstr(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = M.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = M.imul(t ^ (t >>> 15), t | 1); t ^= t + M.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function info(defId) { try { return RB.Engine && RB.Engine.cardInfo ? RB.Engine.cardInfo(defId) : null; } catch (e) { return null; } }
  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function hex2rgb(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return 'rgb(' + ((A[0] + (B[0] - A[0]) * t) | 0) + ',' + ((A[1] + (B[1] - A[1]) * t) | 0) + ',' + ((A[2] + (B[2] - A[2]) * t) | 0) + ')'; }
  function wrap(g, text, maxW) {
    const out = []; String(text).split('\n').forEach(par => { const words = par.split(/\s+/).filter(Boolean); let line = ''; words.forEach(w => { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }); out.push(line); }); return out;
  }
  const SYM = { S: '⚔', A: '◆', T: '↻', '>': '▸', E: '⚡' };
  function clean(t) { return String(t || '').replace(/\[([A-Za-z0-9>]+)\]/g, (m, k) => SYM[k] || (/^\d+$/.test(k) ? '(' + k + ')' : k)).replace(/\s*\([^()]*\)/g, m => m.length > 46 ? '' : m); }
  // Sigil je Domaene (Form wie in der UI)
  function sigil(g, d, cx, cy, r) {
    g.beginPath();
    if (d === 'Fury') { g.moveTo(cx, cy - r); g.lineTo(cx + r * .95, cy + r * .7); g.lineTo(cx - r * .95, cy + r * .7); g.closePath(); }
    else if (d === 'Calm') g.arc(cx, cy, r * .85, 0, M.PI * 2);
    else if (d === 'Mind') { g.moveTo(cx, cy - r); g.lineTo(cx + r * .8, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r * .8, cy); g.closePath(); }
    else if (d === 'Body') g.rect(cx - r * .75, cy - r * .75, r * 1.5, r * 1.5);
    else if (d === 'Chaos') { for (let i = 0; i < 10; i++) { const a = -M.PI / 2 + i * M.PI / 5, rr_ = i & 1 ? r * .42 : r; g[i ? 'lineTo' : 'moveTo'](cx + M.cos(a) * rr_, cy + M.sin(a) * rr_); } g.closePath(); }
    else if (d === 'Order') { for (let i = 0; i < 6; i++) { const a = i * M.PI / 3 + M.PI / 6; g[i ? 'lineTo' : 'moveTo'](cx + M.cos(a) * r, cy + M.sin(a) * r); } g.closePath(); }
    else { g.arc(cx, cy, r * .7, 0, M.PI * 2); }
  }
  function metalFrame(g, w, h, c1, c2) {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d9c486'); gr.addColorStop(.35, c1); gr.addColorStop(.7, '#3a3320'); gr.addColorStop(1, c2);
    rr(g, 0, 0, w, h, w * .055); g.fillStyle = gr; g.fill();
    g.save(); rr(g, 0, 0, w, h, w * .055); g.clip(); g.strokeStyle = 'rgba(255,240,200,.55)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); g.restore();
  }
  function art(g, x, y, w, h, doms, seed, kind) {
    const R = rng(seed), c1 = DC[doms[0]] || '#8a93a3', c2 = DC[doms[doms.length > 1 ? 1 : 0]] || c1, d1 = DD[doms[0]] || '#262a34';
    g.save(); rr(g, x, y, w, h, 7); g.clip();
    const bg = g.createLinearGradient(x, y, x + w * .4, y + h); bg.addColorStop(0, mix(c1, '#0a0f1c', .62)); bg.addColorStop(.6, mix(c2, '#05080f', .72)); bg.addColorStop(1, '#05080f'); g.fillStyle = bg; g.fillRect(x, y, w, h);
    // Lichtkegel + Berge/Klingen: seed-abhaengige Silhouetten
    const gl = g.createRadialGradient(x + w * (.3 + R() * .4), y + h * .3, 4, x + w * .5, y + h * .4, w * .8); gl.addColorStop(0, 'rgba(255,255,255,.34)'); gl.addColorStop(.3, mix(c1, '#ffffff', .15).replace('rgb', 'rgba').replace(')', ',.22)')); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(x, y, w, h);
    const n = 3 + (R() * 3 | 0);
    for (let k = 0; k < n; k++) { const t = k / n, base = y + h * (.55 + t * .45); g.beginPath(); g.moveTo(x, y + h); let px = x; g.lineTo(x, base); while (px < x + w) { px += 10 + R() * 26; g.lineTo(M.min(px, x + w), base - (R() * .22 + (1 - t) * .12) * h); } g.lineTo(x + w, y + h); g.closePath(); g.fillStyle = 'rgba(' + (6 + k * 6) + ',' + (10 + k * 7) + ',' + (22 + k * 8) + ',' + (.45 + t * .5) + ')'; g.fill(); }
    if (kind === 'spell') { for (let i = 0; i < 7; i++) { g.strokeStyle = 'rgba(255,255,255,' + (.1 + R() * .25) + ')'; g.lineWidth = 1 + R() * 2; g.beginPath(); const sx = x + R() * w, sy = y + R() * h; g.moveTo(sx, sy); g.bezierCurveTo(sx + 30 * R(), sy - 40, sx - 30, sy - 70 * R(), sx + (R() - .5) * 90, sy - 100 * R()); g.stroke(); } }
    g.globalAlpha = .26; g.fillStyle = c1; sigil(g, doms[0], x + w / 2, y + h * .46, h * .34); g.fill(); g.globalAlpha = .55; g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1;
    if (doms.length > 1) { g.globalAlpha = .5; g.fillStyle = c2; sigil(g, doms[1], x + w * .78, y + h * .2, h * .13); g.fill(); g.globalAlpha = 1; }
    for (let i = 0; i < 24; i++) { g.fillStyle = 'rgba(255,255,255,' + (R() * .5) + ')'; g.fillRect(x + R() * w, y + R() * h, 1.4, 1.4); }
    const vg = g.createLinearGradient(x, y, x, y + h); vg.addColorStop(0, 'rgba(0,0,0,.25)'); vg.addColorStop(.25, 'rgba(0,0,0,0)'); vg.addColorStop(.8, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = vg; g.fillRect(x, y, w, h);
    g.restore(); rr(g, x, y, w, h, 7); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke(); rr(g, x + 1.5, y + 1.5, w - 3, h - 3, 6); g.lineWidth = 1; g.strokeStyle = 'rgba(255,230,170,.35)'; g.stroke();
  }
  // --- Token-Embleme (prozedural; fuer Tokens ohne offizielles Bild). TOKEN_IDS: Gold/Bomb sind Gear, tragen aber das Token-Label.
  const TOKEN_IDS = { mech: 1, sand_soldier: 1, tentacle: 1, shadow_clone: 1, bomb: 1, gold: 1, recruit: 1, sprite: 1, bird: 1, reflection: 1 };
  function tokenEmblem(g, id, cx, cy, s) {
    const P = (c, f, st) => { if (f) { g.fillStyle = f; g.fill(); } g.lineWidth = s * .035; g.strokeStyle = st || '#0b1220'; g.stroke(); };
    const PS = (fn, f) => { g.save(); g.translate(cx, cy); g.scale(s, s); g.beginPath(); fn(); g.fillStyle = f; g.fill(); g.lineWidth = .035; g.strokeStyle = '#0b1220'; g.stroke(); g.restore(); };
    const rect = (x, y, w, h, f) => { rr(g, cx + x * s, cy + y * s, w * s, h * s, s * .05); P(0, f); };
    const circ = (x, y, r, f) => { g.beginPath(); g.arc(cx + x * s, cy + y * s, r * s, 0, M.PI * 2); P(0, f); };
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    if (id === 'mech') { rect(-.2, -.5, .4, .26, '#8aa4c8'); rect(-.12, -.42, .24, .08, '#ffd35a'); rect(-.3, -.2, .6, .36, '#6f8bb5'); rect(-.46, -.18, .14, .3, '#8aa4c8'); rect(.32, -.18, .14, .3, '#8aa4c8'); rect(-.24, .18, .18, .28, '#5a7399'); rect(.06, .18, .18, .28, '#5a7399'); circ(0, -.02, .07, '#ffd35a'); }
    else if (id === 'sand_soldier') { PS(() => { g.moveTo(-.3, -.05); g.bezierCurveTo(-.3, -.35, -.16, -.5, 0, -.5); g.bezierCurveTo(.16, -.5, .3, -.35, .3, -.05); g.closePath(); }, '#d9b66a'); rect(-.3, -.08, .6, .15, '#a9824a'); rect(-.2, -.03, .4, .06, '#1b1405'); PS(() => { g.moveTo(-.42, .5); g.bezierCurveTo(-.42, .22, -.22, .12, 0, .12); g.bezierCurveTo(.22, .12, .42, .22, .42, .5); g.closePath(); }, '#c29a55'); }
    else if (id === 'gold') { circ(0, 0, .42, '#f0c63e'); circ(0, 0, .3, '#f8dd78'); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -M.PI / 2 + i * M.PI / 5, r = i % 2 ? .1 : .22; g[i ? 'lineTo' : 'moveTo'](cx + M.cos(a) * r * s, cy + M.sin(a) * r * s); } g.closePath(); P(0, '#d9a21b'); }
    else if (id === 'bomb') { circ(-.03, .08, .34, '#2c3340'); circ(-.14, -.04, .08, '#5b6679'); rect(-.1, -.36, .2, .12, '#8a8f99'); g.beginPath(); g.moveTo(.1, -.32); g.quadraticCurveTo(.3, -.36, .36, -.52); g.lineWidth = s * .05; g.strokeStyle = '#c9a05a'; g.stroke(); circ(.38, -.54, .07, '#ff8a2a'); }
    else if (id === 'shadow_clone') { PS(() => { g.moveTo(0, -.5); g.bezierCurveTo(.2, -.5, .26, -.3, .26, -.2); g.bezierCurveTo(.26, -.1, .2, -.05, .16, -.02); g.bezierCurveTo(.4, .05, .46, .22, .46, .5); g.lineTo(-.46, .5); g.bezierCurveTo(-.46, .22, -.4, .05, -.16, -.02); g.bezierCurveTo(-.2, -.05, -.26, -.1, -.26, -.2); g.bezierCurveTo(-.26, -.3, -.2, -.5, 0, -.5); g.closePath(); }, '#3a2f66'); g.beginPath(); g.ellipse(cx, cy - s * .24, s * .15, s * .17, 0, 0, M.PI * 2); P(0, '#1c1636'); g.strokeStyle = '#b79cff'; g.lineWidth = s * .04; g.beginPath(); g.moveTo(cx - s * .1, cy - s * .26); g.lineTo(cx - s * .03, cy - s * .26); g.moveTo(cx + s * .03, cy - s * .26); g.lineTo(cx + s * .1, cy - s * .26); g.stroke(); }
    else if (id === 'tentacle') { g.beginPath(); g.moveTo(cx - s * .3, cy + s * .5); g.bezierCurveTo(cx - s * .4, cy + s * .1, cx - s * .1, cy, cx - s * .1, cy - s * .2); g.bezierCurveTo(cx - s * .1, cy - s * .45, cx + s * .2, cy - s * .55, cx + s * .25, cy - s * .35); g.bezierCurveTo(cx + s * .3, cy - s * .15, cx + s * .1, cy - s * .1, cx + s * .15, cy + s * .1); g.bezierCurveTo(cx + s * .2, cy + s * .3, cx + s * .3, cy + s * .35, cx + s * .3, cy + s * .5); g.lineWidth = s * .2; g.strokeStyle = '#2f8f86'; g.stroke(); g.lineWidth = s * .12; g.strokeStyle = '#4fc3b6'; g.stroke(); }
    else if (id === 'bird') { g.beginPath(); g.moveTo(cx - s * .46, cy - s * .05); g.bezierCurveTo(cx - s * .2, cy - s * .1, cx - s * .05, cy + s * .05, cx, cy + s * .15); g.bezierCurveTo(cx + s * .1, cy - s * .15, cx + s * .25, cy - s * .28, cx + s * .45, cy - s * .25); g.bezierCurveTo(cx + s * .3, cy - s * .15, cx + s * .22, cy - s * .05, cx + s * .2, cy + s * .08); g.bezierCurveTo(cx + s * .1, cy + s * .2, cx + s * .05, cy + s * .3, cx, cy + s * .4); g.bezierCurveTo(cx - s * .15, cy + s * .25, cx - s * .3, cy + s * .1, cx - s * .46, cy - s * .05); P(0, '#e8d6a0'); circ(.2, -.18, .05, '#f0a63a'); }
    else if (id === 'sprite') { g.beginPath(); g.ellipse(cx - s * .22, cy - s * .12, s * .26, s * .14, -.5, 0, M.PI * 2); P(0, 'rgba(157,230,255,.85)'); g.beginPath(); g.ellipse(cx + s * .22, cy - s * .12, s * .26, s * .14, .5, 0, M.PI * 2); P(0, 'rgba(157,230,255,.85)'); g.beginPath(); g.ellipse(cx, cy + s * .12, s * .09, s * .26, 0, 0, M.PI * 2); P(0, '#ffe27a'); circ(0, -.14, .1, '#fff0b8'); }
    else if (id === 'reflection') { g.beginPath(); g.ellipse(cx, cy - s * .22, s * .2, s * .24, 0, 0, M.PI * 2); P(0, 'rgba(191,230,255,.85)'); g.beginPath(); g.moveTo(cx - s * .42, cy + s * .5); g.bezierCurveTo(cx - s * .42, cy + s * .2, cx - s * .2, cy + s * .08, cx, cy + s * .08); g.bezierCurveTo(cx + s * .2, cy + s * .08, cx + s * .42, cy + s * .2, cx + s * .42, cy + s * .5); g.closePath(); P(0, 'rgba(156,207,240,.85)'); }
    else if (id === 'recruit') { g.beginPath(); g.moveTo(cx, cy - s * .5); g.lineTo(cx + s * .34, cy - s * .36); g.lineTo(cx + s * .3, cy + s * .1); g.quadraticCurveTo(cx + s * .2, cy + s * .35, cx, cy + s * .5); g.quadraticCurveTo(cx - s * .2, cy + s * .35, cx - s * .3, cy + s * .1); g.lineTo(cx - s * .34, cy - s * .36); g.closePath(); P(0, '#9fb1c8'); g.beginPath(); g.moveTo(cx, cy - s * .36); g.lineTo(cx, cy + s * .36); g.moveTo(cx - s * .22, cy - s * .05); g.lineTo(cx + s * .22, cy - s * .05); g.lineWidth = s * .05; g.strokeStyle = '#0b1220'; g.stroke(); }
    else { circ(0, 0, .4, '#6f8bb5'); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -M.PI / 2 + i * M.PI / 5, r = i % 2 ? .12 : .28; g[i ? 'lineTo' : 'moveTo'](cx + M.cos(a) * r * s, cy + M.sin(a) * r * s); } g.closePath(); P(0, '#ffd35a'); }
    g.restore();
  }
  function isTokenInf(inf, defId) { return String(inf.type || '').toLowerCase() === 'token' || !!TOKEN_IDS[defId] || (inf.supertypes || []).indexOf('Token') >= 0; }
  function paintCard(inf, defId, forceLand) {
    const type = String(inf.type || '').toLowerCase(), doms = inf.domains || [], land = type === 'battlefield' || (!!forceLand && type !== 'rune');
    const w = land ? TH : TW, h = land ? TW : TH, cv = mk(w, h), g = cv.getContext('2d'); const d0 = doms[0], c1 = DC[d0] || '#7d8798', c2 = DC[doms[doms.length > 1 ? 1 : 0]] || c1;
    metalFrame(g, w, h, mix(c1, '#3a3320', .55), '#14120c');
    // Innenflaeche
    const ix = 9, iy = 9, iw = w - 18, ih = h - 18; rr(g, ix, iy, iw, ih, w * .04); const pg = g.createLinearGradient(0, iy, 0, iy + ih); pg.addColorStop(0, mix(c1, '#0b1226', .72)); pg.addColorStop(.35, '#0b1226'); pg.addColorStop(1, mix(c2, '#080c18', .8)); g.fillStyle = pg; g.fill();
    if (type === 'rune') {
      const rg = g.createRadialGradient(w / 2, h * .42, 6, w / 2, h * .42, w * .6); rg.addColorStop(0, mix(c1, '#ffffff', .25)); rg.addColorStop(.45, mix(c1, '#0b1226', .35)); rg.addColorStop(1, '#0b1226'); g.fillStyle = rg; rr(g, ix, iy, iw, ih, 12); g.fill();
      g.fillStyle = 'rgba(255,255,255,.88)'; sigil(g, d0, w / 2, h * .44, w * .27); g.fill(); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke();
      g.strokeStyle = 'rgba(255,240,200,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h * .44, w * .38, 0, M.PI * 2); g.stroke();
      g.font = 'bold 20px Georgia,serif'; g.textAlign = 'center'; g.fillStyle = '#f3ead0'; g.fillText(inf.name || (d0 + ' Rune'), w / 2, h * .86); return { canvas: cv, land: false };
    }
    if (land) {
      art(g, 15, 15, w - 30, h * .5, doms.length ? doms : ['Order'], hstr(defId), 'bf');
      g.fillStyle = 'rgba(8,12,24,.82)'; rr(g, 15, h * .56, w - 30, h * .4, 8); g.fill();
      g.font = 'bold 24px Georgia,serif'; g.textAlign = 'center'; g.fillStyle = '#f6e9c4'; g.shadowColor = '#000'; g.shadowBlur = 4; g.fillText(inf.name || '', w / 2, h * .54 + 3); g.shadowBlur = 0;
      g.font = '14px system-ui,sans-serif'; g.textAlign = 'left'; g.fillStyle = '#dfe4ee'; const L = wrap(g, clean(inf.text), w - 56); L.slice(0, 5).forEach((l, i) => g.fillText(l, 28, h * .62 + 22 + i * 18)); return { canvas: cv, land: true };
    }
    const isUnit = type === 'unit' || type === 'token' || type === 'legend';
    // Kopf: Namensband
    const nb = g.createLinearGradient(0, 0, w, 0); nb.addColorStop(0, 'rgba(0,0,0,.55)'); nb.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = nb; rr(g, ix + 4, iy + 4, iw - 8, 46, 8); g.fill();
    g.fillStyle = mix(c1, '#000000', .1); g.fillRect(ix + 4, iy + 47, iw - 8, 3);
    g.textAlign = 'center'; g.fillStyle = '#f7ecd0'; g.shadowColor = '#000'; g.shadowBlur = 3; let fs = 25; g.font = 'bold ' + fs + 'px Georgia,serif'; const nm = inf.name || defId; while (g.measureText(nm).width > iw - 74 && fs > 13) { fs -= 1; g.font = 'bold ' + fs + 'px Georgia,serif'; } g.fillText(nm, w / 2 + 12, iy + 33); g.shadowBlur = 0;
    // Kostenfassung (Platz fuer das DOM-Abzeichen) + Domaenen-Pips
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(ix + 22, iy + 27, 20, 0, M.PI * 2); g.fill(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(230,205,140,.75)'; g.stroke();
    art(g, ix + 6, iy + 56, iw - 12, ih * .43, doms.length ? doms : ['Chaos'], hstr(defId), type === 'spell' ? 'spell' : 'unit');
    if (isTokenInf(inf, defId)) {   // TOKEN: Emblem + Label in der Kunstflaeche (nur wenn kein offizielles Bild; art() ueberlagert sonst)
      const ax = ix + 6, ay = iy + 56, aw = iw - 12, ah = ih * .43; tokenEmblem(g, defId, ax + aw / 2, ay + ah * .5, ah * .78);
      g.save(); g.font = 'bold 11px system-ui,sans-serif'; g.textAlign = 'center'; const tw = g.measureText('TOKEN').width + 16; g.fillStyle = 'rgba(8,12,24,.78)'; rr(g, ax + aw / 2 - tw / 2, ay + ah - 21, tw, 16, 8); g.fill(); g.strokeStyle = 'rgba(236,206,130,.7)'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#f3dfa0'; g.fillText('TOKEN', ax + aw / 2, ay + ah - 9); g.restore();
    }
    // Typzeile
    const ty = iy + 56 + ih * .43 + 5; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(ix + 6, ty, iw - 12, 20);
    const sup = (inf.supertypes || []).filter(x => x !== 'Basic' && x !== 'Token').join(' '); const tl = (sup ? sup + ' ' : '') + (type ? type[0].toUpperCase() + type.slice(1) : '') + (inf.tags && inf.tags.length ? ' · ' + inf.tags.slice(0, 2).join(', ') : '');
    g.font = 'italic 12.5px Georgia,serif'; g.fillStyle = '#d8d2bd'; g.textAlign = 'center'; g.fillText(tl, w / 2, ty + 14);
    // Regeltext
    const bx = ix + 6, by = ty + 24, bw = iw - 12, bh = iy + ih - 6 - by; const tg = g.createLinearGradient(0, by, 0, by + bh); tg.addColorStop(0, 'rgba(232,222,190,.94)'); tg.addColorStop(1, 'rgba(205,194,160,.94)'); g.fillStyle = tg; rr(g, bx, by, bw, bh, 6); g.fill();
    g.textAlign = 'left'; g.fillStyle = '#1b1a16'; const txt = clean(inf.text || ''); let f = 14; let L;
    for (; f >= 8; f -= .5) { g.font = f + 'px system-ui,sans-serif'; L = wrap(g, txt, bw - 14); if (L.length * f * 1.2 <= bh - 14) break; }
    L.forEach((l, i) => { g.fillText(l, bx + 7, by + 8 + f + i * f * 1.2); });
    if (isUnit) { /* Platz fuer Might-Abzeichen unten rechts */ g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.arc(ix + iw - 26, iy + ih - 24, 20, 0, M.PI * 2); g.fill(); }
    // Glanz-/Kratzer-Schleier: leichte diagonale Spiegelung
    const sh = g.createLinearGradient(0, 0, w, h); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(.35, 'rgba(255,255,255,0)'); sh.addColorStop(.7, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(255,255,255,.05)'); g.fillStyle = sh; rr(g, 0, 0, w, h, w * .055); g.fill();
    return { canvas: cv, land: false };
  }
  function paintBack() {
    const w = TW, h = TH, cv = mk(w, h), g = cv.getContext('2d'); metalFrame(g, w, h, '#6b5a2e', '#14120c');
    rr(g, 9, 9, w - 18, h - 18, 12); const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#16284e'); bg.addColorStop(.5, '#0c1630'); bg.addColorStop(1, '#101c3a'); g.fillStyle = bg; g.fill();
    g.save(); rr(g, 9, 9, w - 18, h - 18, 12); g.clip(); g.strokeStyle = 'rgba(120,150,210,.18)'; g.lineWidth = 1;
    for (let i = -h; i < w + h; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } g.restore();
    const cx = w / 2, cy = h / 2; for (let k = 0; k < 3; k++) { const r = 74 - k * 18; g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r * .8, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r * .8, cy); g.closePath(); g.lineWidth = k === 0 ? 4 : 2.5; g.strokeStyle = k === 0 ? 'rgba(236,206,130,.9)' : 'rgba(150,180,240,.65)'; g.stroke(); }
    const rg = g.createRadialGradient(cx, cy, 2, cx, cy, 44); rg.addColorStop(0, 'rgba(255,240,200,.75)'); rg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = rg; g.fillRect(cx - 50, cy - 50, 100, 100);
    g.strokeStyle = 'rgba(236,206,130,.6)'; g.lineWidth = 2; rr(g, 20, 20, w - 40, h - 40, 8); g.stroke();
    return cv;
  }
  const CT = RB.CardTex = { TW: TW, TH: TH, DC: DC };
  const cache = new Map(); let backC = null;
  CT.face = function (defId, forceLand) { const ck = forceLand ? defId + '|L' : defId; let e = cache.get(ck); if (e) return e; const inf = info(defId) || { name: String(defId), type: 'unit', domains: [], text: '' }; try { e = paintCard(inf, defId, forceLand); } catch (ex) { const c = mk(TW, TH), g = c.getContext('2d'); g.fillStyle = '#1b2438'; g.fillRect(0, 0, TW, TH); g.fillStyle = '#eee'; g.font = '20px sans-serif'; g.fillText(String(defId).slice(0, 18), 14, 40); e = { canvas: c, land: false }; } cache.set(ck, e); if (cache.size > 220) { const k = cache.keys().next().value; cache.delete(k); } return e; };
  CT.back = function () { return backC || (backC = paintBack()); };
  CT.isLand = function (defId) { const i = info(defId); return !!i && String(i.type || '').toLowerCase() === 'battlefield'; };
  CT.domainsOf = function (defId) { const i = info(defId); return i && i.domains || []; };
  // echtes Bild: nur wenn es per CORS in ein Canvas darf (sonst null -> prozedural). Ergebnis je defId gecacht.
  const artState = new Map();
  CT.art = function (defId, cb) {
    const st = artState.get(defId); if (st) { if (st.done) cb(st.canvas); else st.q.push(cb); return; }
    const I = RB.Images; let u = null; try { u = I && (I.get ? I.get(defId) : I.byDef && I.byDef[defId]); } catch (e) { u = null; }
    if (!u) { const inf = info(defId); u = inf && inf.imageUrl || null; }   // Fallback wie die DOM-Karten (cardInfo.imageUrl)
    if (!u || CT.noArt) { artState.set(defId, { done: true, canvas: null }); cb(null); return; }
    if (RB.CardImg) u = RB.CardImg.url(u);
    const e = { done: false, canvas: null, q: [cb] }; artState.set(defId, e);
    const fin = c => { e.done = true; e.canvas = c; const q = e.q; e.q = null; q.forEach(f => { try { f(c); } catch (x) { /* ignore */ } }); };
    try {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.decoding = 'async';
      im.onload = () => { try { const land = im.naturalWidth > im.naturalHeight, w = land ? TH : TW, h = land ? TW : TH, c = mk(w, h), g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h); g.getImageData(0, 0, 1, 1); fin(c); } catch (ex) { CT.corsBlocked = true; fin(null); } };
      im.onerror = () => fin(null); im.src = u;
      setTimeout(() => { if (!e.done) fin(null); }, 15000);
    } catch (ex) { fin(null); }
  };
  CT._cache = cache;
})(typeof window !== 'undefined' ? window : globalThis);
