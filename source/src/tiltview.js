/* RB.TiltView - Kameramodus des Tisches: Top (wie bisher) / Tilted / Seated (fast wie am Tisch sitzen).
   Reine CSS-Klassen auf <html> (view-top|view-tilted|view-seated, Werte in zz-3d.css); die World3D-Kamera liest die berechnete
   Perspektive/Neigung des DOM-Bretts, hier wird sie waehrend des Uebergangs nur laufend neu angestossen. Wirkt nur bei Effects = Full.
   Speicher: localStorage rb.view, URL-Hash #view=top|tilted|seated. */
(function (root) {
  'use strict';
  const MODES = ['top', 'tilted', 'seated'], LBL = { top: 'Top', tilted: 'Tilted', seated: 'Seated' };
  const TIP = { top: 'Classic view from above', tilted: 'Moderately tilted table', seated: 'Strongly tilted: almost like sitting at the table (Full effects only)' };
  let cur = 'top', ticking = 0;
  const ls = { get(k, d) { try { const v = root.localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
  function follow() {   // World3D-Layout (Kamera) fuer die Dauer der CSS-Transition jeden Frame neu lesen
    const W = root.RB && root.RB.World3D, t0 = performance.now(); if (ticking) { ticking = t0; return; } ticking = t0;
    const step = () => { const now = performance.now(); if (W && W.state) W.state.dirty = true; if (now - ticking < 1000) root.requestAnimationFrame(step); else ticking = 0; };
    root.requestAnimationFrame(step);
  }
  function apply(m, quiet) {
    if (!quiet && !(CAM.z === 1 && CAM.pit === 0 && CAM.yaw === 0 && CAM.tx === 0 && CAM.ty === 0)) reset(true);
    const h = document.documentElement; MODES.forEach(k => h.classList.toggle('view-' + k, k === m));
    document.querySelectorAll('[data-viewmode]').forEach(b => b.classList.toggle('on', b.getAttribute('data-viewmode') === m));
    if (!quiet) { h.classList.add('view-anim'); clearTimeout(apply.t); apply.t = setTimeout(() => h.classList.remove('view-anim'), 1100); follow(); }
  }
  function set(m, persist) { if (MODES.indexOf(m) < 0) m = 'top'; cur = m; if (persist !== false) ls.set('rb.view', m); apply(m); }
  function init() {
    let m = ls.get('rb.view', 'top'); const hm = /view=(top|tilted|seated)/i.exec(String(root.location && root.location.hash || '')); if (hm) m = hm[1].toLowerCase();
    if (MODES.indexOf(m) < 0) m = 'top'; cur = m; apply(m, true);
  }

  /* ------------------------------------------------------------------ Kamerasteuerung (nur Desktop/Maus): Mausrad = Zoom zum Zeiger, Rechts-/Mittel-Ziehen = Neigen/Drehen, Shift+Ziehen = Verschieben,
     Doppelklick auf freien Tisch oder "⟲" = zuruecksetzen. Bewegt NUR .bd3d (inline transform, CSS-Variablen von tiltview bleiben die Basis); World3D liest die berechnete Matrix im selben Frame
     (W.state.camStep, vor dem Layout) => DOM und GL-Kamera bleiben deckungsgleich. Nichts wird gespeichert ausser dem Schalter "Camera controls". */
  const CAM = { z: 1, pit: 0, yaw: 0, tx: 0, ty: 0, T: { z: 1, pit: 0, yaw: 0, tx: 0, ty: 0 }, anchor: null, drag: null, moved: false, btn: null, endAt: 0, ctxHold: null, tilt: 22, lastDirty: 0, rmv: false };
  const Zmax = 2.4, YAW = 18;
  const camOn = () => ls.get('rb.camctl', '1') !== '0';
  const SKIP = '.hand-me, .ohand, .modal, .overlay, [role=dialog], .xp-panel, .xp-fab, .chat, .logp, .drawer, select, textarea, input, .cam-reset, .toys, [data-critter-toy], [data-critter-snack]';
  const INTER = '.cw, .card, button, a, input, .hand-me, .ohand, .pile, .rune, .bs, .bfwrap, [data-critter-toy], [data-critter-snack], .cam-reset';
  function W3() { return root.RB && root.RB.World3D; }
  function can() {
    const W = W3(), h = document.documentElement; if (!camOn() || !W || !W.active() || !h.classList.contains('w3d')) return false;
    if (h.classList.contains('is-mobile') || h.classList.contains('view-anim')) return false; const st = W.state; if (st.mobile || (W.cam && W.cam.flat)) return false;
    return !!document.querySelector('.fx-voll .bd3d');
  }
  const ident = () => CAM.z === 1 && CAM.pit === 0 && CAM.yaw === 0 && CAM.tx === 0 && CAM.ty === 0;
  const tgtIdent = () => { const T = CAM.T; return T.z === 1 && T.pit === 0 && T.yaw === 0 && T.tx === 0 && T.ty === 0; };
  function limits() { const bd = document.querySelector('.bd3d'), bw = bd ? bd.offsetWidth : 1200, bh = bd ? bd.offsetHeight : 600, z = CAM.z; return [bw * (z - 1) * .55 + (z > 1.001 ? 70 : 0), bh * (z - 1) * .7 + (z > 1.001 ? 70 : 0)]; }
  function clampT() {
    const T = CAM.T, bd = document.querySelector('.bd3d'), bw = bd ? bd.offsetWidth : 1200, bh = bd ? bd.offsetHeight : 600;
    T.z = Math.min(Zmax, Math.max(1, T.z)); T.yaw = Math.max(-YAW, Math.min(YAW, T.yaw));
    T.pit = Math.max(Math.max(-12, 12 - CAM.tilt), Math.min(Math.min(16, 62 - CAM.tilt), T.pit));
    const mx = bw * (T.z - 1) * .55 + 70 * (T.z > 1 ? 1 : 0), my = bh * (T.z - 1) * .7 + 70 * (T.z > 1 ? 1 : 0); T.tx = Math.max(-mx, Math.min(mx, T.tx)); T.ty = Math.max(-my, Math.min(my, T.ty));
  }
  function camApply(bd) {
    if (ident()) { if (bd.style.transform) bd.style.transform = ''; return; }
    const bh = bd.offsetHeight;
    bd.style.transform = 'translate3d(' + CAM.tx.toFixed(2) + 'px,' + CAM.ty.toFixed(2) + 'px,0) scale3d(' + CAM.z.toFixed(4) + ',' + CAM.z.toFixed(4) + ',' + CAM.z.toFixed(4) + ') rotateX(calc(var(--tilt) + ' + CAM.pit.toFixed(3) + 'deg)) translateY(' + (-bh / 2) + 'px) rotateZ(' + CAM.yaw.toFixed(3) + 'deg) translateY(' + (bh / 2) + 'px)';
  }
  function reset(instant) {
    const T = CAM.T; T.z = 1; T.pit = 0; T.yaw = 0; T.tx = 0; T.ty = 0; CAM.anchor = null;
    if (instant) { CAM.z = 1; CAM.pit = 0; CAM.yaw = 0; CAM.tx = 0; CAM.ty = 0; const bd = document.querySelector('.bd3d'); if (bd) bd.style.transform = ''; syncBtn(); const W = W3(); if (W && W.state) W.state.dirty = true; }
  }
  function syncBtn() { const b = CAM.btn; if (b) { const on = !ident() || !tgtIdent(); if (b.classList.contains('on') !== on) b.classList.toggle('on', on); } }
  // pro Frame (aus World3D.frame, VOR dem Layout): sanft nachfuehren, Transform schreiben, Kamera sofort neu lesen
  function step(dt) {
    const W = W3(); if (!W) return false;
    if (!can()) { if (!ident() || !tgtIdent()) reset(true); return false; }
    const T = CAM.T; if (ident() && tgtIdent() && !CAM.drag) return false;
    const bd = document.querySelector('.bd3d'); if (!bd) return false;
    CAM.tilt = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tilt')) || CAM.tilt;
    const k = 1 - Math.exp(-dt * (CAM.rmv ? 40 : 11)), kz = 1 - Math.exp(-dt * (CAM.rmv ? 40 : 9));
    CAM.z += (T.z - CAM.z) * kz; CAM.pit += (T.pit - CAM.pit) * k; CAM.yaw += (T.yaw - CAM.yaw) * k;
    if (!CAM.anchor) { CAM.tx += (T.tx - CAM.tx) * k; CAM.ty += (T.ty - CAM.ty) * k; }
    const snap = (a, b, e) => Math.abs(a - b) < e ? b : a; CAM.z = snap(CAM.z, T.z, 1e-3); CAM.pit = snap(CAM.pit, T.pit, .01); CAM.yaw = snap(CAM.yaw, T.yaw, .01); if (!CAM.anchor) { CAM.tx = snap(CAM.tx, T.tx, .1); CAM.ty = snap(CAM.ty, T.ty, .1); }
    camApply(bd); const a = CAM.anchor;
    if (!ident() && W.camRefresh()) {
      if (a) { const lim = limits(); for (let it = 0; it < 2; it++) { const m = W.cam.vp, p = W.project(a.x, 0, a.z, a.o), w = m[3] * a.x + m[11] * a.z + m[15]; const dx = a.sx - p.x, dy = a.sy - p.y; if (Math.abs(dx) < .25 && Math.abs(dy) < .25) break; const f = w / W.cam.d; CAM.tx = Math.max(-lim[0], Math.min(lim[0], CAM.tx + dx * f)); CAM.ty = Math.max(-lim[1], Math.min(lim[1], CAM.ty + dy * f)); camApply(bd); W.camRefresh(); } T.tx = CAM.tx; T.ty = CAM.ty; }
    } else if (ident()) W.camRefresh();
    if (a && Math.abs(CAM.z - T.z) < 2e-3 && !CAM.wheelAt) CAM.anchor = null;
    if (CAM.wheelAt && performance.now() - CAM.wheelAt > 250 && Math.abs(CAM.z - T.z) < 2e-3) { CAM.wheelAt = 0; CAM.anchor = null; }
    const st = W.state; st.camMoving = true; const now = performance.now(); if (now - CAM.lastDirty > 120) { CAM.lastDirty = now; st.dirty = true; }
    const done = ident() && tgtIdent(); if (done) { bd.style.transform = ''; st.dirty = true; st.camMoving = false; }
    syncBtn(); return true;
  }
  function inBoard(e) { const t = e.target; if (!t || !t.closest) return false; return !!t.closest('.table') && !t.closest(SKIP); }
  function onWheel(e) {
    if (!can() || !inBoard(e)) return; const W = W3(); let dy = e.deltaY; if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= 400; if (!dy) return;
    e.preventDefault(); const T = CAM.T, before = T.z; T.z *= Math.exp(-Math.max(-300, Math.min(300, dy)) * (e.ctrlKey ? .01 : .0017)); clampT(); if (T.z === before && T.z === 1) return;
    const g = W.pickGround(e.clientX, e.clientY, {}, 0); CAM.anchor = { x: g.x, z: g.z, sx: e.clientX, sy: e.clientY, o: { x: 0, y: 0 } }; CAM.wheelAt = performance.now(); if (T.z <= 1.0005) { T.tx = 0; T.ty = 0; CAM.anchor = null; }
    kick();
  }
  function kick() { const W = W3(); if (W && W.state) { W.state.camKick = true; } }
  function onDown(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen' || !can()) return; const t = e.target;
    const free = t && t.closest && t.closest('.table') && !t.closest(SKIP);
    if (e.button === 1 && free) { CAM.drag = { id: e.pointerId, btn: 1, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, on: false, pan: e.shiftKey }; e.preventDefault(); return; }
    if (e.button === 2 && free) { CAM.drag = { id: e.pointerId, btn: 2, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, on: false, pan: e.shiftKey }; return; }
    if (e.button === 0 && e.shiftKey && free && !t.closest(INTER)) { CAM.drag = { id: e.pointerId, btn: 0, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, on: false, pan: true }; }
  }
  function onMove(e) {
    const d = CAM.drag; if (!d || e.pointerId !== d.id) return;
    if (!d.on) { if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.btn === 0 ? 3 : 6)) return; d.on = true; CAM.moved = true; document.documentElement.classList.add('cam-drag'); CAM.tilt = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tilt')) || CAM.tilt; }
    const dx = e.clientX - d.lx, dy = e.clientY - d.ly; d.lx = e.clientX; d.ly = e.clientY; const T = CAM.T; CAM.anchor = null;
    if (d.pan || e.shiftKey) { T.tx += dx; T.ty += dy; } else { T.yaw += dx * .09; T.pit += dy * .09; }
    clampT(); kick(); if (e.cancelable) e.preventDefault();
  }
  function onUp(e) {
    const d = CAM.drag; if (!d || e.pointerId !== d.id) return; CAM.drag = null; document.documentElement.classList.remove('cam-drag');
    if (d.on) { CAM.endAt = performance.now(); CAM.ctxHold = null; return; }
    if (d.btn === 2 && CAM.ctxHold) { const h = CAM.ctxHold; CAM.ctxHold = null; const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: h.x, clientY: h.y, button: 2, view: root }); ev.__camRe = true; (h.t && h.t.isConnected ? h.t : document.body).dispatchEvent(ev); }
  }
  // Rechtsklick: bei eingeschalteter Kamera erst beim Loslassen (kein Ziehen) an die normalen Handler weiterreichen (Emote-Rad etc.); nach einem Zieh-Vorgang unterdruecken
  function onCtx(e) {
    if (e.__camRe || !camOn()) return; if (performance.now() - CAM.endAt < 600) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    const d = CAM.drag; if (d && d.btn === 2) { CAM.ctxHold = { x: e.clientX, y: e.clientY, t: e.target }; e.preventDefault(); e.stopImmediatePropagation(); }
  }
  function onDbl(e) { if (!can() || ident() && tgtIdent()) return; const t = e.target; if (!t || !t.closest || !t.closest('.table') || t.closest(SKIP) || t.closest(INTER)) return; reset(false); kick(); }
  function initCam() {
    if (initCam.done || typeof document === 'undefined') return; initCam.done = true;
    CAM.rmv = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    root.addEventListener('wheel', onWheel, { passive: false, capture: true });
    root.addEventListener('pointerdown', onDown, { capture: true }); root.addEventListener('pointermove', onMove, { capture: true }); root.addEventListener('pointerup', onUp, { capture: true }); root.addEventListener('pointercancel', onUp, { capture: true });
    root.addEventListener('contextmenu', onCtx, true); root.addEventListener('dblclick', onDbl, true);
    root.addEventListener('keydown', e => { if (e.key === 'Escape' && !(ident() && tgtIdent()) && !document.querySelector('.modal, [role=dialog]')) reset(false); }, true);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cam-reset'; b.title = 'Reset camera (double-click empty table)'; b.setAttribute('aria-label', 'Reset camera'); b.textContent = '⟲'; b.addEventListener('click', ev => { ev.stopPropagation(); reset(false); kick(); }); ['pointerdown', 'dblclick', 'contextmenu'].forEach(t => b.addEventListener(t, ev => ev.stopPropagation()));
    CAM.btn = b; document.body.appendChild(b);
    const hook = () => { const W = W3(); if (W && W.state) W.state.camStep = step; else root.setTimeout(hook, 400); }; hook();
  }
  function setCam(on) { ls.set('rb.camctl', on ? '1' : '0'); if (!on) reset(true); }
  if (typeof document !== "undefined") { init(); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCam); else initCam(); }
  root.RB = root.RB || {}; root.RB.TiltView = { set: set, get: () => cur, modes: MODES, setCam: setCam, cam: { state: CAM, reset: reset, step: step, on: camOn, init: initCam } };
})(typeof window !== 'undefined' ? window : globalThis);
