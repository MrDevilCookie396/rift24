(function (root) { const RB = root.RB = root.RB || {};
  // RB.Critters - kleine, selbst erfundene Tischbewohner. Mit RB.World3D: 3D-Actors (Fluffkin, Glimmoth, Pebblop; Abschnitt '3D-Kreaturen').
  // Ohne WebGL / World3D / bei Effekte Aus: 2D-Fallback (Mossle, Pipwing, Whirrbit), gezeichnet in EINEM Canvas ueber dem Brett.
  // Regeln: Canvas und Kreaturen haben pointer-events:none -> nie Klickfaenger fuer das Spiel; Klicks werden per Dokument-Listener
  // (capture, nur lesend) auf kleine Trefferkreise geprueft und NUR gewertet, wenn darunter kein Spiel-Element (Karte/Button/...) liegt.
  // Sie meiden Karten/Buttons (Rechtecke werden alle 350 ms gelesen), verstecken sich im Kampf/bei Overlays, sind bei Effekte "Aus" weg.
  // Performance: rAF nur wenn sichtbar + aktiv; Reduziert/Handy 30 fps und 1-2 Kreaturen; nur der zuletzt bemalte Bereich wird geloescht.
  if (typeof document === 'undefined') return;
  const M = Math, TAU = M.PI * 2, nowMs = () => performance.now(), clamp = (v, a, b) => v < a ? a : v > b ? b : v, rnd = (a, b) => a + (b - a) * M.random();
  const ls = { get(k, d) { try { const v = root.localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { root.localStorage.setItem(k, v); } catch (e) { /* ignore */ } } };
  const CFG = { on: ls.get('rb.critters', '1') !== '0', foil: ls.get('rb.foil', '1') !== '0' };
  const AVOID = '.rbar > *, .actionbox, .prompt, .sd-banner, .bf-tags, .toast, .cw, .pile, .rl-info, .pool, .bs, .bf-name, .flag, .btn, button, .hand-me, .ohand, .chain, .pill, input, select, textarea, .settings-pop, .zones .card, .decide, .decide-host > *, .stage-host > *, .chainbox, .ap-host > *, .ghead';
  const BLOCK = '.cw, .card, button, .btn, input, select, textarea, a, [role=button], .hand-me, .ohand, .settings-pop, .modal-back, .overlay, .chain, .popover';
  const OVER = '.modal-back, .overlay, .settings-pop, .popover';
  const KINDS = ['mossle', 'pipwing', 'whirrbit'];
  let cv = null, g = null, tbl = null, W = 0, H = 0, dpr = 1, raf = 0, tmo = 0, last = 0, rects = [], rectAt = 0, tRect = { left: 0, top: 0 };
  let list = [], parts = [], hideUntil = 0, mood = '', moodAt = 0, overlay = false, mouse = { x: -999, y: -999, t: 0 }, bb = null, curHot = false, run = false, u = 1, lowP = false, frames = 0;
  const stats = { frames: 0, ms: 0, max: 0 };

  // ---------------------------------------------------------------- Zustand / Umgebung
  const fxMode = () => { if (RB.R3 && RB.R3.active) return 'aus'; const r = document.querySelector('.screen.game, .game') || document.documentElement; const c = (document.querySelector('[class*="fx-"]') || r).className || ''; return /fx-aus/.test(c) ? 'aus' : /fx-reduziert/.test(c) ? 'reduziert' : 'voll'; };
  const coarse = () => { try { return matchMedia('(pointer: coarse)').matches || innerWidth < 760; } catch (e) { return false; } };
  const S_ = () => (RB.UI && RB.UI._S) || null;
  function wantCount(fx) { if (!CFG.on || fx === 'aus') return 0; const m = coarse(); return fx === 'reduziert' ? (m ? 1 : 2) : (m ? 2 : 3); }

  function ensureCanvas() {
    const t = document.querySelector('.table'); if (!t || !(t.offsetWidth > 200)) return false;
    if (t !== tbl || !cv || !cv.isConnected) {
      if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
      tbl = t; cv = document.createElement('canvas'); cv.className = 'rb-critters'; cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6;'; if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
      t.appendChild(cv); g = cv.getContext('2d'); W = 0; H = 0;
    }
    const w = t.clientWidth, h = t.clientHeight; if (w !== W || h !== H) { W = w; H = h; dpr = M.min(root.devicePixelRatio || 1, lowP ? 1 : 1.5); cv.width = M.round(W * dpr); cv.height = M.round(H * dpr); bb = null; }
    u = clamp(M.min(W / 1440, H / 860) * 1.15, .75, 1.35) * (coarse() ? .9 : 1);
    return true;
  }

  // ---------------------------------------------------------------- Hindernisse (nur lesen, gebuendelt)
  function readRects() {
    const tr = tbl.getBoundingClientRect(); tRect = tr; const out = []; const els = document.querySelectorAll(AVOID);
    for (let i = 0; i < els.length; i++) { const r = els[i].getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue; const l = r.left - tr.left - 5, t = r.top - tr.top - 5, rr = r.right - tr.left + 5, b = r.bottom - tr.top + 5; if (rr < 0 || b < 0 || l > W || t > H) continue; out.push([l, t, rr, b]); }
    rects = out; overlay = !!document.querySelector(OVER);
  }
  function free(x, y, r) { if (x < r + 4 || y < r + 30 || x > W - r - 4 || y > H - r - 4) return false; for (let i = 0; i < rects.length; i++) { const q = rects[i]; if (x + r > q[0] && x - r < q[2] && y + r > q[1] && y - r < q[3]) return false; } return true; }
  function pathFree(x0, y0, x1, y1, r) { const n = M.max(2, M.ceil(M.hypot(x1 - x0, y1 - y0) / 18)); for (let i = 1; i <= n; i++) { const k = i / n; if (!free(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, r)) return false; } return true; }
  function pickSpot(c, far) { const r = 16 * u; for (let i = 0; i < 18; i++) { const a = rnd(0, TAU), d = far ? rnd(220, 520) * u : rnd(60, 260) * u, x = c.x + M.cos(a) * d * 1.4, y = c.y + M.sin(a) * d * .7; if (free(x, y, r) && pathFree(c.x, c.y, x, y, r * .8)) return [x, y]; } return null; }
  function anySpot() { const r = 16 * u; for (let i = 0; i < 40; i++) { const x = rnd(40, W - 40), y = rnd(60, H - 40); if (free(x, y, r)) return [x, y]; } return null; }

  // ---------------------------------------------------------------- Kreaturen
  function mk(kind) { return { k: kind, x: -99, y: -99, z: 0, vz: 0, f: 1, st: 'gone', t: 0, tx: 0, ty: 0, ph: rnd(0, 6), sq: 0, al: 0, pop: 0, blink: rnd(1, 4), clicks: [], jump: 0, joy: 0, spin: 0, look: 0 }; }
  function place(c) { const p = anySpot(); if (!p) return false; c.x = p[0]; c.y = p[1]; c.st = 'idle'; c.t = rnd(.4, 2); c.pop = 0; c.al = 0; return true; }
  function sound(n, c) { try { const A = RB.Audio; if (A && A.play) A.play(n, { intensity: rnd(.2, .9), pan: c ? clamp((c.x / W - .5) * 1.4, -.8, .8) : 0 }); } catch (e) { /* ignore */ } }
  function spark(x, y, n, heart) { for (let i = 0; i < n; i++) parts.push({ x: x + rnd(-8, 8), y: y, vx: rnd(-40, 40) * u, vy: rnd(-90, -40) * u, life: rnd(.7, 1.2), age: 0, h: heart && i < 2, c: ['#ffd36e', '#ff9ec0', '#8fe6ff', '#b6f58a'][i & 3] }); if (parts.length > 40) parts.splice(0, parts.length - 40); }
  function hop(c, v) { c.vz = (v || 190) * u; c.sq = 1; }
  function react(c) {
    const t = nowMs(); c.clicks = c.clicks.filter(q => t - q < 2200); c.clicks.push(t); hop(c, c.k === 'whirrbit' ? 150 : 210); spark(c.x, c.y - 34 * u, 4, true);
    sound(c.k === 'pipwing' ? 'critter_chirp' : c.k === 'whirrbit' ? 'critter_whirr' : 'critter_squeak', c);
    if (c.k === 'whirrbit') c.spin = 1;
    if (c.clicks.length >= 3) { c.clicks = []; const p = pickSpot(c, true); if (p) { c.tx = p[0]; c.ty = p[1]; c.st = 'flee'; c.t = 2.2; c.f = p[0] >= c.x ? 1 : -1; } } else { c.st = 'hop'; c.t = .5; }
  }
  function cheer(c, delay) { c.st = 'cheer'; c.t = 1.5 + (delay || 0); c.joy = delay || 0; }

  function step(c, dt, hide) {
    const want = hide ? 0 : 1; c.al += (want - c.al) * M.min(1, dt * (hide ? 5 : 2.6)); if (hide && c.al < .02) { c.al = 0; return; } if (c.st === 'gone') { if (!hide && !place(c)) return; }
    if (!hide) c.pop = M.min(1, c.pop + dt * 2.2);
    c.ph += dt * (c.st === 'flee' ? 15 : c.st === 'walk' ? 9 : 2); c.sq *= M.exp(-dt * 7); c.blink -= dt; if (c.blink < -.12) c.blink = rnd(2, 5); c.spin = M.max(0, c.spin - dt * 1.6);
    const fly = c.k === 'whirrbit', g0 = fly ? 0 : 640 * u; const hov = fly ? (22 + M.sin(c.ph * .7 + 1) * 3) * u : 0;
    // vertikal
    if (fly) { const target = hov + c.vz * .0; c.z += (target + (c.jump || 0) - c.z) * M.min(1, dt * 6); if (c.vz > 0) { c.jump = c.vz * .22; c.vz = 0; } c.jump *= M.exp(-dt * 4); }
    else { c.vz -= g0 * dt; c.z += c.vz * dt; if (c.z <= 0) { c.z = 0; if (c.vz < -60) c.sq = .6; c.vz = 0; } }
    let sp = 0;
    if (c.st === 'idle') { c.t -= dt; if (c.t <= 0) { const r = M.random(); if (r < .72) { const p = pickSpot(c, false); if (p) { c.tx = p[0]; c.ty = p[1]; c.st = 'walk'; c.f = p[0] >= c.x ? 1 : -1; c.t = 8; } else c.t = 1; } else { c.t = rnd(1.2, 3); if (r > .9 && c.z < 1) hop(c, 130); } } }
    else if (c.st === 'walk' || c.st === 'flee') { sp = (c.st === 'flee' ? 190 : c.k === 'whirrbit' ? 62 : c.k === 'pipwing' ? 54 : 40) * u; c.t -= dt; if (c.k === 'pipwing' && c.z < 1 && c.st === 'walk' && M.sin(c.ph) > .9) hop(c, 120); if (c.st === 'flee' && c.k !== 'whirrbit' && c.z < 1 && M.sin(c.ph) > .9) hop(c, 90); }
    else if (c.st === 'hop') { c.t -= dt; if (c.t <= 0) { c.st = 'idle'; c.t = rnd(.5, 1.5); } }
    else if (c.st === 'cheer') { c.t -= dt; c.joy -= dt; if (c.joy <= 0 && c.z < 1 && c.t > .2) { hop(c, 200); c.joy = .38; } if (c.t <= 0) { c.st = 'idle'; c.t = 1; } }
    else if (c.st === 'down') { c.t -= dt; if (c.t <= 0) { c.st = 'idle'; c.t = 2; } }
    if (sp) { const dx = c.tx - c.x, dy = c.ty - c.y, d = M.hypot(dx, dy); if (d < 4 || c.t <= 0) { c.st = 'idle'; c.t = rnd(1, 3.5); } else { const nx = c.x + dx / d * sp * dt, ny = c.y + dy / d * sp * dt; if (free(nx, ny, 12 * u)) { c.x = nx; c.y = ny; if (M.abs(dx) > 6) c.f = dx > 0 ? 1 : -1; } else { c.st = 'idle'; c.t = .25; } } }
    // steht eine Karte ploetzlich auf der Kreatur: weghuepfen
    if (c.st !== 'gone' && !free(c.x, c.y, 8 * u)) { const p = pickSpot(c, true) || anySpot(); if (p) { c.tx = p[0]; c.ty = p[1]; c.st = 'flee'; c.t = 2.5; c.f = p[0] >= c.x ? 1 : -1; } }
  }

  // ---------------------------------------------------------------- Zeichnen
  function eyes(x, y, c, rx, ry, happy) {
    const bl = c.blink < 0 ? .12 : 1; g.fillStyle = '#fff';
    [-1, 1].forEach(s => { const ex = x + s * rx * 1.75; if (happy) { g.beginPath(); g.arc(ex, y + 1, rx * .9, M.PI * 1.1, M.PI * 1.9); g.lineWidth = 1.8; g.strokeStyle = '#1b2a3a'; g.stroke(); return; }
      g.beginPath(); g.ellipse(ex, y, rx, ry * bl, 0, 0, TAU); g.fill(); g.fillStyle = '#16212e'; const lx = clamp(c.look, -1.4, 1.4); g.beginPath(); g.ellipse(ex + lx, y + .6, rx * .55, ry * .62 * bl, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(ex + lx - 1.3, y - ry * .35, 1.5, 1.5); g.fillStyle = '#fff'; });
  }
  function drawMossle(c, T, happy) {
    const walk = c.st === 'walk' || c.st === 'flee', sx = 1 + c.sq * .16, sy = 1 - c.sq * .16, st = M.sin(c.ph) * (walk ? 3.5 : 0), bob = walk ? M.abs(M.sin(c.ph)) * 2 : M.sin(T * 2) * .5, droop = c.st === 'down' ? 3 : 0;
    g.fillStyle = '#3d6b3a'; g.beginPath(); g.ellipse(-6 + st, -2.5, 4.6, 3.2, 0, 0, TAU); g.ellipse(6 - st, -2.5, 4.6, 3.2, 0, 0, TAU); g.fill();
    g.save(); g.translate(0, -14 + droop); g.scale(sx, sy); g.translate(0, bob * -.5);
    const gr = g.createRadialGradient(-4, -6, 2, 0, 0, 16); gr.addColorStop(0, '#a5e27c'); gr.addColorStop(.6, '#6fb55a'); gr.addColorStop(1, '#4b8a47'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 14.5, 12.5, 0, 0, TAU); g.fill();
    g.fillStyle = '#8fd072'; for (let i = 0; i < 9; i++) { const a = M.PI * (1.05 + i * .113); g.beginPath(); g.arc(M.cos(a) * 13.2, M.sin(a) * 11.4, 3.1, 0, TAU); g.fill(); }
    // Spross mit Blaettern
    const w = M.sin(T * 3 + c.ph * .4) * 2 + (walk ? M.sin(c.ph * 2) * 2 : 0); g.strokeStyle = '#3f7a3c'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(1, -11.5); g.quadraticCurveTo(2 + w * .4, -17, 3 + w, -20); g.stroke();
    g.fillStyle = '#b8f08c'; g.beginPath(); g.ellipse(6 + w, -21, 4.2, 2, -.5 + w * .05, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0 + w, -20.5, 3.6, 1.8, .6, 0, TAU); g.fill();
    eyes(0, -1, c, 3.1, 3.9, happy); g.fillStyle = 'rgba(255,140,160,.45)'; g.beginPath(); g.ellipse(-9.5, 4, 2.6, 1.6, 0, 0, TAU); g.ellipse(9.5, 4, 2.6, 1.6, 0, 0, TAU); g.fill();
    g.strokeStyle = '#2a4a2c'; g.lineWidth = 1.3; g.beginPath(); if (happy || c.sq > .3) g.arc(0, 4, 2.4, .1, M.PI - .1); else g.arc(0, 3.4, 1.8, .3, M.PI - .3); g.stroke(); g.restore();
  }
  function drawPipwing(c, T, happy) {
    const air = c.z > 3, flap = air ? M.sin(T * 38) : M.sin(T * 2) * .1, sx = 1 + c.sq * .14, sy = 1 - c.sq * .14, droop = c.st === 'down' ? 2 : 0;
    if (!air) { g.strokeStyle = '#d98a3a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-3, -5); g.lineTo(-3, -.5); g.moveTo(3, -5); g.lineTo(3, -.5); g.stroke(); g.fillStyle = '#d98a3a'; g.fillRect(-5.2, -1.2, 4, 1.6); g.fillRect(.8, -1.2, 4, 1.6); }
    g.save(); g.translate(0, -15 + droop); g.scale(sx, sy);
    g.fillStyle = '#2f6aa8'; g.beginPath(); g.moveTo(-9, 1); g.lineTo(-17, -3 + flap * 2); g.lineTo(-9, 5); g.fill(); g.beginPath(); g.moveTo(-9, 3); g.lineTo(-16, 5 + flap * 2); g.lineTo(-8, 7); g.fill();
    const gr = g.createRadialGradient(-3, -5, 1, 0, 0, 14); gr.addColorStop(0, '#7cc4f2'); gr.addColorStop(1, '#3f86c8'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 11.5, 10, 0, 0, TAU); g.fill();
    g.fillStyle = '#f6efd8'; g.beginPath(); g.ellipse(2.5, 3.2, 7, 5.5, .1, 0, TAU); g.fill();
    g.fillStyle = '#2f6aa8'; g.beginPath(); g.moveTo(-3, -9); g.lineTo(-1, -15); g.lineTo(1, -9.5); g.lineTo(3.5, -14); g.lineTo(5, -8); g.fill();
    g.fillStyle = '#e9992f'; g.beginPath(); g.moveTo(10, -3.5); g.lineTo(17, -1.5 + (c.sq > .3 ? 1.5 : 0)); g.lineTo(10, .5); g.fill();
    const lx = clamp(c.look, -1, 1); if (happy) { g.strokeStyle = '#13202e'; g.lineWidth = 1.6; g.beginPath(); g.arc(5, -3, 2.2, M.PI * 1.1, M.PI * 1.9); g.stroke(); } else { g.fillStyle = '#13202e'; g.beginPath(); g.ellipse(5 + lx * .5, -3.5, 1.9, 2.3 * (c.blink < 0 ? .15 : 1), 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.fillRect(5.3 + lx * .5, -4.8, 1.1, 1.1); }
    g.fillStyle = 'rgba(255,130,140,.4)'; g.beginPath(); g.ellipse(2, 0, 2.2, 1.4, 0, 0, TAU); g.fill();
    g.save(); g.translate(-2, 1); g.rotate(-.5 - flap * (air ? .9 : .1)); g.fillStyle = '#2b5f9c'; g.beginPath(); g.ellipse(-3, 0, 8, 4.4, 0, 0, TAU); g.fill(); g.restore(); g.restore();
  }
  function drawWhirrbit(c, T, happy) {
    const tilt = clamp(((c.tx - c.x) / 220) * (c.st === 'walk' || c.st === 'flee' ? 1 : 0), -.35, .35) * c.f * .6, spin = c.spin ? c.spin * TAU : 0, y0 = -c.z - 18;
    g.save(); g.translate(0, y0); g.rotate(tilt + spin * -1);
    const flick = .5 + .5 * M.abs(M.sin(T * 50 + c.ph)); g.fillStyle = 'rgba(255,255,255,' + (.16 + .18 * flick) + ')'; [-1, 1].forEach(s => { g.beginPath(); g.ellipse(s * 10.5, -10, 9.5, 1.7, 0, 0, TAU); g.fill(); }); g.strokeStyle = '#6e5a3a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-10.5, -7); g.lineTo(-10.5, -10); g.moveTo(10.5, -7); g.lineTo(10.5, -10); g.stroke();
    const gr = g.createLinearGradient(0, -8, 0, 9); gr.addColorStop(0, '#f1d18a'); gr.addColorStop(.55, '#c99a4a'); gr.addColorStop(1, '#8e6a2e'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 14, 9, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,240,200,.55)'; g.lineWidth = 1; g.beginPath(); g.ellipse(0, -1, 12.5, 7, 0, M.PI * 1.15, M.PI * 1.75); g.stroke();
    g.fillStyle = '#3a2d17'; g.beginPath(); g.ellipse(1, 1, 8.5, 5.6, 0, 0, TAU); g.fill(); const lamp = c.st === 'down' ? .25 : .75 + .25 * M.sin(T * 5); const lg2 = g.createRadialGradient(2, 0, 0, 1, 1, 7); lg2.addColorStop(0, 'rgba(210,255,255,' + lamp + ')'); lg2.addColorStop(.5, 'rgba(70,200,230,' + lamp * .9 + ')'); lg2.addColorStop(1, 'rgba(20,90,120,.9)'); g.fillStyle = lg2; g.beginPath(); g.ellipse(1, 1, 7, c.blink < 0 ? 1 : 4.6, 0, 0, TAU); g.fill();
    if (happy) { g.strokeStyle = '#e8ffff'; g.lineWidth = 1.4; g.beginPath(); g.arc(1, 1, 3, M.PI * 1.1, M.PI * 1.9); g.stroke(); }
    g.strokeStyle = '#6e5a3a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-8, -7); g.quadraticCurveTo(-12, -15, -9, -18); g.stroke(); const on = M.sin(T * 4 + c.ph) > 0; g.fillStyle = on ? '#ffb347' : '#8a5a22'; g.beginPath(); g.arc(-9, -18.5, 1.8, 0, TAU); g.fill(); if (on) { g.fillStyle = 'rgba(255,180,70,.3)'; g.beginPath(); g.arc(-9, -18.5, 4.5, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(120,220,255,' + (.18 + .1 * flick) + ')'; g.beginPath(); g.ellipse(0, 11, 6, 2.6, 0, 0, TAU); g.fill(); g.restore();
  }
  function drawOne(c, T) {
    const dep = .72 + .42 * clamp(c.y / H, 0, 1), s = u * dep * (.6 + .4 * c.pop) * (1 + (c.k === 'whirrbit' ? 0 : 0)), a = c.al * c.pop; if (a < .02) return;
    const lift = M.max(0, c.z) / (110 * u); g.globalAlpha = a * .32 * (1 - clamp(lift, 0, .7)); g.fillStyle = '#000'; g.beginPath(); g.ellipse(c.x, c.y + 1, 14 * s * (1 - lift * .3), 4.2 * s, 0, 0, TAU); g.fill();
    g.globalAlpha = a; g.save(); g.translate(c.x, c.y - (c.k === 'whirrbit' ? 0 : c.z)); g.scale(s * c.f, s);
    const happy = c.st === 'cheer' || c.st === 'hop'; const T2 = T; (c.k === 'mossle' ? drawMossle : c.k === 'pipwing' ? drawPipwing : drawWhirrbit)(c, T2, happy); g.restore(); g.globalAlpha = 1;
    const r = 44 * s; extend(c.x - r, c.y - r * 1.9 - c.z * s, c.x + r, c.y + r * .4);
  }
  function extend(x0, y0, x1, y1) { if (!bb) bb = [x0, y0, x1, y1]; else { if (x0 < bb[0]) bb[0] = x0; if (y0 < bb[1]) bb[1] = y0; if (x1 > bb[2]) bb[2] = x1; if (y1 > bb[3]) bb[3] = y1; } }
  function drawParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * u * dt; const k = 1 - p.age / p.life; g.globalAlpha = clamp(k * 1.6, 0, 1); g.fillStyle = p.c; const r = (p.h ? 4 : 2.6) * u;
      g.beginPath(); if (p.h) { g.moveTo(p.x, p.y + r * .8); g.bezierCurveTo(p.x - r * 1.8, p.y - r * .4, p.x - r * .6, p.y - r * 1.6, p.x, p.y - r * .6); g.bezierCurveTo(p.x + r * .6, p.y - r * 1.6, p.x + r * 1.8, p.y - r * .4, p.x, p.y + r * .8); } else { g.moveTo(p.x, p.y - r * 1.6); g.lineTo(p.x + r * .5, p.y - r * .5); g.lineTo(p.x + r * 1.6, p.y); g.lineTo(p.x + r * .5, p.y + r * .5); g.lineTo(p.x, p.y + r * 1.6); g.lineTo(p.x - r * .5, p.y + r * .5); g.lineTo(p.x - r * 1.6, p.y); g.lineTo(p.x - r * .5, p.y - r * .5); }
      g.fill(); extend(p.x - 12, p.y - 12, p.x + 12, p.y + 12); } g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- Schleife
  function status() { // Stimmung der Musik lesen (leichtgewichtig)
    const t = nowMs(); if (t - moodAt < 400) return; moodAt = t; let m = ''; try { m = (RB.Audio && RB.Audio.music && RB.Audio.music.mood) || ''; } catch (e) { /* ignore */ }
    if (m !== mood) { const old = mood; mood = m; if (m === 'victory') { list.forEach((c, i) => cheer(c, i * .25)); } else if (m === 'defeat') list.forEach(c => { c.st = 'down'; c.t = 4; }); void old; }
  }
  function tick(ts) {
    raf = 0; if (!run) return; if (document.hidden) { run = false; return; }
    const fx = fxMode(); if (!CFG.on || fx === 'aus' || w3ok() || !ensureCanvas()) { stopDraw(); return; }
    lowP = fx === 'reduziert' || coarse(); const gap = lowP ? 31 : 15; if (ts - last < gap) { raf = requestAnimationFrame(tick); return; }
    const dt = M.min(.05, (ts - last) / 1000 || .016); last = ts; const t0 = performance.now();
    if (ts - rectAt > 350) { rectAt = ts; readRects(); }
    const n = wantCount(fx); while (list.length < n) list.push(mk(KINDS[list.length % 3])); if (list.length > n) list.length = n;
    status(); const hide = overlay || nowMs() < hideUntil || mood === 'combat' || document.body.classList.contains('dragging');
    if (bb) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(bb[0] - 2, bb[1] - 2, bb[2] - bb[0] + 4, bb[3] - bb[1] + 4); bb = null; } else g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); const T = ts / 1000; let vis = 0;
    for (let i = 0; i < list.length; i++) { const c = list[i]; if (mouse.t && ts - mouse.t < 4000) { const dx = mouse.x - c.x; c.look = clamp(dx / 60, -1.4, 1.4) * c.f; } else c.look = 0; step(c, dt, hide); }
    list.slice().sort((a, b) => a.y - b.y).forEach(c => { if (c.al > .02) { vis++; drawOne(c, T); } }); drawParts(dt);
    for (let i = 0; i < rects.length; i++) { const q = rects[i]; g.clearRect(q[0] + 5, q[1] + 5, q[2] - q[0] - 10, q[3] - q[1] - 10); }   // never paint over a game element, even mid-path
    const ms = performance.now() - t0; stats.frames++; stats.ms += ms; if (ms > stats.max) stats.max = ms;
    if (!vis && hide && !parts.length) { stopDraw(); schedule(500); return; }
    raf = requestAnimationFrame(tick);
  }
  function stopDraw() { run = false; if (raf) cancelAnimationFrame(raf), raf = 0; if (g && bb) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); bb = null; } if (!CFG.on || fxMode() === 'aus') { list.forEach(c => { c.st = 'gone'; c.al = 0; }); if (cv && cv.parentNode) { cv.parentNode.removeChild(cv); cv = null; } } schedule(900); }
  function schedule(ms) { clearTimeout(tmo); tmo = setTimeout(boot, ms); }
  function boot() {
    clearTimeout(tmo); tmo = 0; if (run || document.hidden) { if (document.hidden) schedule(1500); return; }
    const gameOn = !!document.querySelector('.screen.game .table, .table'); if (!gameOn || !CFG.on || fxMode() === 'aus' || w3ok()) { schedule(1200); return; }
    if (!ensureCanvas()) { schedule(1200); return; } readRects(); if (overlay || nowMs() < hideUntil) { schedule(500); return; }
    run = true; last = 0; raf = requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- Eingabe (nur lesend; Spiel-Klicks gehen immer durch)
  function hitTest(e) {
    if (!run || !tbl || !list.length) return null; const r = tbl.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; let best = null, bd = 1e9;
    for (let i = 0; i < list.length; i++) { const c = list[i]; if (c.al < .6) continue; const s = u * (.72 + .42 * clamp(c.y / H, 0, 1)), cy = c.y - (c.k === 'whirrbit' ? 0 : c.z) - 16 * s, d = M.hypot(px - c.x, py - cy), rad = (coarse() ? 26 : 19) * s; if (d < rad && d < bd) { bd = d; best = c; } }
    return best;
  }
  function onDown(e) {
    if (e.button > 0 || !run) return; const S = S_(); if (S && (S.drag || (S.pd && S.pd.started))) return; const c = hitTest(e); if (!c) return;
    const el = document.elementFromPoint(e.clientX, e.clientY); if (el && el.closest && el.closest(BLOCK)) return; react(c);
  }
  function onMove(e) {
    if (e.pointerType === 'touch') return; const r = tbl ? tbl.getBoundingClientRect() : tRect; mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.t = nowMs();
    if (!run) return; const c = hitTest(e); let hot = !!c; if (hot) { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && el.closest && el.closest(BLOCK)) hot = false; } if (hot !== curHot) { curHot = hot; if (tbl) tbl.style.cursor = hot ? 'pointer' : ''; }
  }
  document.addEventListener('pointerdown', onDown, true); document.addEventListener('pointermove', onMove, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { run = false; if (raf) cancelAnimationFrame(raf), raf = 0; } else schedule(200); });

  // ================================================================ 3D-Kreaturen (RB.World3D-Actors)
  // Fluffkin (runder Fellball), Glimmoth (leuchtender Falter), Pebblop (Kieselschildkroete): komplett selbst erfunden, prozedurale Meshes.
  // Jedes Wesen = wenige Actors (Koerper, Augen, Schnauze, Schopf, Fuesse, Schatten) mit Feder-Animation; Verhalten = kleine Zustandsmaschine.
  // Eingabe: Dokument-Listener (capture, nur lesend). Treffer nur, wenn pickActor() ein Wesen trifft UND darueber kein Spiel-Element liegt.
  const C3 = { on: false, cr: [], snacks: [], hearts: [], zs: [], meshes: {}, bnd: null, rects: [], rectAt: 0, ptr: null, ptrAt: 0, lastAct: 0, combatUntil: 0, combatBf: null, mood: '', chainN: 0, drv: null, swallow: 0, snackAt: 0, btn: null, press: null, pq: { x: -1, y: -1 }, hover: '', tapAt: 0, tapX: 0, tapY: 0, over: false, bound: false, hoverAt: 0 };
  const W3 = () => root.RB && RB.World3D;
  const AVOID3 = AVOID + ', .card, .bf-card, .unit, .score, .topbar, header';
  const SOFT = '.cw, .card, .bf-card, .unit', HARDANC = '.hand-me, .ohand, .chain, .decide, .decide-host, .stage-host, .chainbox, .ap-host, .settings-pop, .modal-back, .overlay, .popover, .score, .topbar, header, .ghead, .hand, .hrz, .pill';
  const HARDBLOCK = '.btn, button, input, select, textarea, a, [role=button], .hand-me, .ohand, .settings-pop, .modal-back, .overlay, .chain, .popover, .decide, .decide-host, .stage-host, .chainbox, .ap-host, .hand, .hrz';
  const PAL = [[1, .78, .66], [.64, .9, .78], [.78, .7, .96], [.98, .9, .56], [.62, .8, 1], [1, .7, .8]];
  const trustStore = { get() { try { return JSON.parse(ls.get('rb.critters.trust', '{}')) || {}; } catch (e) { return {}; } }, set(o) { ls.set('rb.critters.trust', JSON.stringify(o)); } };
  const lerp = (a, b, k) => a + (b - a) * k;
  const wrapA = a => { while (a > M.PI) a -= TAU; while (a < -M.PI) a += TAU; return a; };
  function w3ok() { const w = W3(); return !!(CFG.on && fxMode() !== 'aus' && w && w.active && w.active() && w.lanes && w.lanes().length >= 2 && w.mesh); }
  function wantN3() { const fx = fxMode(), m = coarse(); if (!CFG.on || fx === 'aus') return 0; return m ? (fx === 'reduziert' ? 1 : 2) : (fx === 'reduziert' ? 2 : 3); }

  // ---- Meshes
  function orient(b, px, py, pz, n, fn) { // lokale Achse y -> n (Fell-Spitzen); T = T * [t n u]
    b.push(); b.translate(px, py, pz); let tx = n[2], tz = -n[0], l = M.hypot(tx, tz); if (l < 1e-3) { tx = 1; tz = 0; l = 1; } tx /= l; tz /= l;
    const ux = n[1] * tz, uy = n[2] * tx - n[0] * tz, uz = -n[1] * tx; const T = b.T, B = [[tx, n[0], ux], [0, n[1], uy], [tz, n[2], uz]];
    for (let i = 0; i < 3; i++) { const a = T[i * 4], c = T[i * 4 + 1], d = T[i * 4 + 2]; for (let j = 0; j < 3; j++) T[i * 4 + j] = a * B[0][j] + c * B[1][j] + d * B[2][j]; }
    fn(); b.pop();
  }
  const sh = (c, k) => [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)];
  const FT = 1.0; // Gesicht zur Kamera geneigt (Kamera schaut steil von oben, ~68 Grad)
  const GEO = { R: .23, fh: .05 }; GEO.ry = GEO.R * .92; GEO.yc = GEO.fh + GEO.ry; GEO.top = GEO.fh + GEO.ry * 2;
  // ---- Mesh-Helfer: Ellipsoid mit Mittelpunkt (x,y,z), Gesichts-Rahmen, Augen
  const EL = (b, x, y, z, rx, ry, rz, sub, jit) => { b.push(); b.translate(x, y - ry, z); b.ico(rx, ry, rz, sub == null ? 1 : sub, jit == null ? .03 : jit); b.pop(); };
  const FACE = (b, fn) => { b.push(); b.rotX(-FT); fn(); b.pop(); };
  function eyeAt(b, x, y, z, s, iris) { // grosses, glaenzendes Auge: dunkler Rand, farbige Iris, Pupille, 2 Glanzlichter
    b.em = 0; b.color(.06, .05, .1); EL(b, x, y, z, .062 * s, .075 * s, .04 * s, 2, .01);
    b.color(iris[0], iris[1], iris[2]); b.em = .14; EL(b, x, y - .004 * s, z + .016 * s, .048 * s, .06 * s, .024 * s, 1, .01);
    b.color(.025, .02, .05); b.em = 0; EL(b, x, y - .005 * s, z + .03 * s, .031 * s, .042 * s, .014 * s, 1, .01);
    b.color(1, 1, 1); b.em = 1.6; EL(b, x + .02 * s, y + .026 * s, z + .043 * s, .02 * s, .02 * s, .011 * s, 0, .02); EL(b, x - .017 * s, y - .026 * s, z + .04 * s, .009 * s, .009 * s, .007 * s, 0, .02); b.em = 0;
  }
  function happyEyeAt(b, x, y, z, s) { b.color(.1, .07, .14); b.em = 0; for (let k = -3; k <= 3; k++) EL(b, x + k * .0105 * s, y + (1 - k * k / 9) * .02 * s - .006, z, .0105 * s, .0085 * s, .01 * s, 1, .02); }
  // Farben vor dem Tonemapping (1-exp(-1.7 x)) vorkompensieren, damit Fell nicht ausbleicht
  const dcf = v => M.min(1, -M.log(1 - M.min(v, .96)) / 1.7 / 1.4);
  const cm = (w, fn, seed) => w.mesh(b => { const oc = b.color; b.color = function (r, g, bb, a) { return r && r.length ? oc.call(this, dcf(r[0]), dcf(r[1]), dcf(r[2]), r[3]) : oc.call(this, dcf(r), dcf(g), dcf(bb), a); }; fn(b); }, seed);
  // ======== v4: weiche Meshes (UV-Ellipsoide mit Vertexfarben + analytischen Normalen), Fell-Locken, Augen-Baukasten
  let LODK = 1; // Detailstufe der Meshes: 1 = voll (GPU), .62 = Reduziert, .38 = Headless-Tests (Software-GL)
  function lodInit() { try { const w = W3(), q = w && w.stats && w.stats().quality; LODK = (navigator.webdriver && !/w3d=full/.test(location.hash)) ? .38 : q === 'low' ? .62 : 1; } catch (e) { LODK = 1; } }
  const VN = (x, y, z) => W3().util.vnoise(x * 1.0 + y * 7.31, z * 1.0 + y * 3.17);
  const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const FCS = M.cos(FT), FSN = M.sin(FT);
  function setN(A, vi, T, nx, ny, nz) { // Normale (lokal) mit dem Lineartransform von T drehen und in Vertex vi (0 = vorletzter... Index vom Ende) schreiben
    const X = T[0] * nx + T[1] * ny + T[2] * nz, Y = T[4] * nx + T[5] * ny + T[6] * nz, Z = T[8] * nx + T[9] * ny + T[10] * nz, l = M.hypot(X, Y, Z) || 1, o = A.length - vi * 13 + 3; A[o] = X / l; A[o + 1] = Y / l; A[o + 2] = Z / l;
  }
  // Ellipsoid (Mitte cx,cy,cz). cf(dx,dy,dz,u,v,edge) -> [r,g,b(,a)]; o: v0/v1 (Polwinkel 0..1), cutY(x) -> Mindesthoehe (Lid), band, taper(dy), em
  function sph(b, cx, cy, cz, rx, ry, rz, nu, nv, cf, o) {
    o = o || {}; const A = b.cur, T = b.T, v0 = o.v0 || 0, v1 = o.v1 == null ? 1 : o.v1, G = []; if (o.em != null) b.em = o.em; nu = M.max(M.min(nu, 6), M.round(nu * LODK)); nv = M.max(M.min(nv, 4), M.round(nv * LODK));
    for (let j = 0; j <= nv; j++) { const th = (v0 + (v1 - v0) * j / nv) * M.PI, st = M.sin(th), ct = M.cos(th), row = [];
      for (let i = 0; i <= nu; i++) { const ph = i / nu * TAU, dx = st * M.cos(ph), dy = ct, dz = st * M.sin(ph), tp = o.taper ? o.taper(dy, dx, dz) : 1; let px = cx + rx * dx * tp, py = cy + ry * dy, pz = cz + rz * dz * tp, edge = 0;
        if (o.cutY) { const cy0 = o.cutY(px - cx); if (py < cy0) { py = cy0; edge = 1; } else if (py - cy0 < (o.band || 0)) edge = 1 - (py - cy0) / o.band; }
        const c = cf ? cf(dx, dy, dz, i / nu, j / nv, edge, px, py, pz) : b.c; row.push({ p: [px, py, pz], n: [dx / rx, dy / ry, dz / rz], c: [dcf(c[0]), dcf(c[1]), dcf(c[2]), c[3] == null ? b.c[3] : c[3]] }); } G.push(row); }
    const emit = (a, c2, d) => { b.tri(a.p, c2.p, d.p, a.c, c2.c, d.c); setN(A, 3, T, a.n[0], a.n[1], a.n[2]); setN(A, 2, T, c2.n[0], c2.n[1], c2.n[2]); setN(A, 1, T, d.n[0], d.n[1], d.n[2]); };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = G[j][i], bb = G[j][i + 1], c = G[j + 1][i + 1], d = G[j + 1][i]; if (!(j === 0 && v0 === 0)) emit(a, bb, c); if (!(j === nv - 1 && v1 === 1)) emit(a, c, d); }
  }
  // Fell-Locke: schlanke 3-seitige Spitze (Wurzel dunkler, Spitze heller/waermer), Normale = Oberflaechennormale (weicher Uebergang)
  function lock(b, P, n, len, w, c0, c1, bend) {
    const A = b.cur, T = b.T; let tx = n[2], tz = -n[0], l = M.hypot(tx, tz); if (l < 1e-3) { tx = 1; tz = 0; l = 1; } tx /= l; tz /= l; const ux = n[1] * tz, uy = n[2] * tx - n[0] * tz, uz = -n[1] * tx, bd = bend || [0, 0, 0];
    const a0 = [P[0] + tx * w, P[1], P[2] + tz * w], a1 = [P[0] - tx * w * .5 + ux * w * .87, P[1] + uy * w * .87, P[2] - tz * w * .5 + uz * w * .87], a2 = [P[0] - tx * w * .5 - ux * w * .87, P[1] - uy * w * .87, P[2] - tz * w * .5 - uz * w * .87], tp = [P[0] + n[0] * len + bd[0], P[1] + n[1] * len + bd[1], P[2] + n[2] * len + bd[2]];
    const k0 = [dcf(c0[0]), dcf(c0[1]), dcf(c0[2]), 1], k1 = [dcf(c1[0]), dcf(c1[1]), dcf(c1[2]), 1];
    [[a0, a1, tp, k0, k0, k1], [a1, a2, tp, k0, k0, k1], [a2, a0, tp, k0, k0, k1]].forEach(q => { b.tri(q[0], q[1], q[2], q[3], q[4], q[5]); for (let i = 1; i <= 3; i++) setN(A, i, T, n[0], n[1], n[2]); });
  }
  // Fellmantel auf einem Ellipsoid: cnt Locken, skip(n) spart Gesicht aus, colf(n) = Basisfarbe an dieser Stelle
  function coat(b, cx, cy, cz, rx, ry, rz, cnt, len, colf, skip, o) {
    o = o || {}; cnt = M.round(cnt * LODK); const r = b.r, warm = [1, .86, .76]; b.jit = 0; b.em = o.em == null ? .06 : o.em; if (o.sway !== 0) b.setSway(o.sway == null ? .4 : o.sway, cy - ry, ry * 2);
    for (let i = 0; i < cnt; i++) { const a = r() * TAU, c = r() * 1.9 - .95, s = M.sqrt(1 - c * c), n = [s * M.cos(a), c, s * M.sin(a)]; if (skip && skip(n)) continue;
      const base = colf(n), rim = 1 - M.abs(n[2]) * .5, k = .1 + .2 * rim, tip = sh(mixc(base, warm, k), 1.08 + r() * .08), root = sh(base, .82), L = len * (.7 + r() * .6) * (o.lf ? o.lf(n) : 1);
      lock(b, [cx + n[0] * rx * .985, cy + n[1] * ry * .985, cz + n[2] * rz * .985], n, L, L * .6, root, tip, [0, -L * .12 * (1 - n[1]) * .5, 0]); }
    b.setSway(0); b.em = 0;
  }
  // Flaechenpunkt im Gesichts-Rahmen: t so, dass Punkt (x, y, t) im geneigten Rahmen auf dem Ellipsoid (rx,ry,rz) liegt
  function surfT(rx, ry, rz, x, y) { const a = (FSN / ry) ** 2 + (FCS / rz) ** 2, bq = 2 * ((y * FCS * FSN) / (ry * ry) - (y * FSN * FCS) / (rz * rz)), c = (x / rx) ** 2 + (y * FCS / ry) ** 2 + (y * FSN / rz) ** 2 - 1, d = bq * bq - 4 * a * c; return d < 0 ? 0 : (-bq + M.sqrt(d)) / (2 * a); }
  const softW = (r, k) => Math.max(0, 1 - r * k);
  // Augen-Baukasten (Gesichts-Rahmen, Mitte des Kopfes). S: {hr:[rx,ry,rz], ex, ey, es, iris, fur, lash, brow}
  function eyeParts(w, S, seedBase) {
    const E = { hr: S.hr, ex: S.ex, ey: S.ey, es: S.es }, sf = (x, y) => surfT(S.hr[0], S.hr[1], S.hr[2], x, y), rx = .064 * S.es, ry = .077 * S.es, rz = .036 * S.es;
    const FACEF = (b, fn) => { b.push(); b.rotX(-FT); fn(); b.pop(); };
    E.base = cm(w, b => { b.jit = 0; FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z = sf(x, S.ey) - .006;
      b.em = 0; sph(b, x, S.ey, z, rx, ry, rz, 26, 18, (dx, dy) => mixc([.035, .03, .07], [.12, .11, .2], clamp(.5 - dy * .5, 0, 1) * .6));
      b.em = 1.8; b.color(1, 1, 1); sph(b, x + .024 * S.es, S.ey + .03 * S.es, z + rz * .98, .019 * S.es, .021 * S.es, .01, 14, 10, () => [1, 1, 1]); sph(b, x - .02 * S.es, S.ey - .03 * S.es, z + rz * .92, .0085 * S.es, .0085 * S.es, .007, 10, 8, () => [1, 1, 1]); sph(b, x + .036 * S.es, S.ey - .008 * S.es, z + rz * .9, .005 * S.es, .005 * S.es, .005, 8, 6, () => [1, 1, 1]); b.em = 0; } }); }, seedBase + 1);
    E.iris = cm(w, b => { b.jit = 0; FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z = sf(x, S.ey) - .006, ic = S.iris;
      sph(b, x, S.ey - .002 * S.es, z + rz * .45, rx * .84, ry * .86, rz * .6, 26, 18, (dx, dy) => { const rr = M.hypot(dx, dy * .9), low = clamp(-dy * .5 + .5, 0, 1); return mixc(sh(ic, .45 + .25 * low), sh(ic, 1.15 + .35 * low), clamp(1 - rr * 1.1, 0, 1)); }, { em: .22 });
      b.em = 0; sph(b, x, S.ey - .002 * S.es, z + rz * .75, rx * .46, ry * .52, rz * .4, 20, 14, (dx, dy) => [.02, .015, .04]); b.em = .5; sph(b, x - .004 * S.es, S.ey - .03 * S.es, z + rz * .86, rx * .28, ry * .12, rz * .2, 12, 8, () => sh(ic, 1.5)); b.em = 0; } }); }, seedBase + 2);
    E.irisL = cm(w, b => { b.jit = 0; FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z = sf(x, S.ey) - .006;
      sph(b, x, S.ey - .002 * S.es, z + rz * .45, rx * .86, ry * .88, rz * .6, 20, 14, (dx, dy) => mixc([.3, .06, .16], [.7, .14, .34], clamp(1 - M.hypot(dx, dy), 0, 1)), { em: .3 }); b.em = 1.2;
      for (let h = -1; h <= 1; h += 2) { b.push(); b.translate(x + h * .014 * S.es, S.ey + .01 * S.es, z + rz * .9); b.rotZ(h * .6); sph(b, 0, 0, 0, .017 * S.es, .028 * S.es, .01, 12, 8, () => [1, .55, .75]); b.pop(); }
      b.push(); b.translate(x, S.ey - .018 * S.es, z + rz * .9); b.rotZ(M.PI / 4); b.push(); b.scale(1, 1, .4); b.box(.03 * S.es, .03 * S.es, .02); b.pop(); b.pop(); b.em = 0; } }); }, seedBase + 3);
    E.arcs = cm(w, b => { b.jit = 0; b.color(S.lash); FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z = sf(x, S.ey) + .002; for (let k = -4; k <= 4; k++) { const f = k / 4; sph(b, x + f * .052 * S.es, S.ey + (1 - f * f) * .036 * S.es - .014 * S.es, z - .002, .0115 * S.es, .0095 * S.es, .01, 8, 6, () => S.lash); } } }); }, seedBase + 4);
    const lidMesh = (L, seed) => cm(w, b => { b.jit = 0; FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z = sf(x, S.ey) - .004, top = S.ey + ry * 1.02, h = ry * 2.04, curve = L > .85 ? .03 * S.es : 0, drop = .02 * S.es * L * (L < .9 ? 1 : .3);
      sph(b, x, S.ey, z, rx * 1.1, ry * 1.1, rz * 1.35, 26, 18, (dx, dy, dz, u, v, edge) => edge > .55 ? S.lash : sh(S.fur, .93 + .1 * (dy * .5 + .5)), { cutY: lx => top - L * h * 1.04 - curve * (1 - (lx / rx) ** 2) - drop * (M.abs(lx) / rx) * (L < .9 ? 1 : 0), band: .006 * S.es }); } }); }, seed);
    E.lids = k => (E['lid' + k] || (E['lid' + k] = lidMesh([.0, .16, .32, .48, .64, .82, 1.04][k], seedBase + 10 + k)));
    const brow = (v, seed) => cm(w, b => { b.jit = 0; FACEF(b, () => { for (let sx = -1; sx <= 1; sx += 2) { const x = sx * S.ex, z0 = sf(x, S.ey + .13 * S.es); const L = v === 'curious' ? (sx > 0 ? 'up' : 'n') : v;
      const dy = L === 'up' ? .028 : L === 'happy' ? .02 : L === 'worry' ? .006 : 0, tilt = L === 'worry' ? -sx * .45 : L === 'sad' ? -sx * .3 : L === 'up' ? sx * .12 : 0, arch = L === 'up' || L === 'happy' ? .012 : .004; b.color(S.brow); b.em = 0;
      for (let k = -2; k <= 2; k++) { const f = k / 2, yy = S.ey + .122 * S.es + dy * S.es + f * tilt * .03 + (1 - f * f) * arch * S.es; sph(b, x + f * .036 * S.es, yy, sf(x + f * .036 * S.es, yy) + .001, .0125 * S.es, .0072 * S.es, .008, 8, 6, () => S.brow); } } }); }, seed);
    E.brows = v => (E['br_' + v] || (E['br_' + v] = brow(v, seedBase + 30 + 'n up worry happy curious sad'.split(' ').indexOf(v))));
    E.surf = sf; return E;
  }
  function earMesh(w, col, inner, sx, seed, o) { // Ohr (Ursprung = Ansatz), weich: Ellipsoid mit Spitze (Katze) / haengend (Hund) / rund (Fluff)
    return cm(w, b => { b.jit = 0; const fc = (k, dy) => (dx, dy2, dz) => sh(col, k + .1 * (dy2 * .5 + .5));
      if (o.floppy) { b.push(); b.rotZ(sx * .3); sph(b, 0, -.085, 0, .066, .115, .032, 22, 16, (dx, dy) => sh(col, .92 + .12 * (dy * .5 + .5)), { taper: dy => 1 - .22 * M.max(0, -dy) }); sph(b, 0, -.02, .004, .058, .05, .03, 14, 10, () => sh(col, 1.1)); b.pop(); }
      else if (o.round) { b.push(); b.rotZ(-sx * .3); sph(b, 0, .04, 0, .06, .078, .038, 20, 14, (dx, dy) => sh(col, .95 + .1 * (dy * .5 + .5))); sph(b, 0, .034, .02, .036, .05, .014, 14, 10, (dx, dy) => mixc(inner, [1, .8, .86], clamp(dy * .5 + .5, 0, 1) * .5), { em: .16 }); b.pop(); }
      else { b.push(); b.rotZ(-sx * .3); sph(b, 0, .075, 0, .074, .105, .03, 22, 18, (dx, dy) => sh(col, .94 + .12 * (dy * .5 + .5)), { taper: dy => 1 - .8 * M.pow(M.max(0, dy), 1.5) }); sph(b, 0, .068, .014, .047, .078, .018, 18, 14, (dx, dy) => mixc(inner, [1, .82, .88], clamp(dy * .5 + .5, 0, 1) * .6), { em: .18, taper: dy => 1 - .78 * M.pow(M.max(0, dy), 1.5) }); b.em = .1; b.color(sh(col, 1.1)); for (let i = 0; i < 4; i++) { const sy = .04 + i * .016; b.push(); b.translate(sx * -.01, sy, .028); b.rotZ(sx * .2); sph(b, 0, 0, 0, .005, .018, .004, 6, 4, () => sh(col, 1.25)); b.pop(); } b.em = 0; b.pop(); }
    }, seed); }
  const FPAL = [[.95, .66, .54], [.54, .82, .68], [.7, .6, .92], [.95, .8, .38], [.5, .7, .96], [.96, .56, .72]];
  const CAT_PAL = [{ c: [.93, .56, .26], b: [1, .9, .78], i: [.42, .78, .42], t: 1 }, { c: [.6, .62, .72], b: [.95, .95, 1], i: [.92, .74, .24], t: 1 }, { c: [.97, .93, .86], b: [1, 1, 1], i: [.36, .64, .95], t: 0 }, { c: [.38, .3, .32], b: [.9, .82, .78], i: [.95, .7, .2], t: 0 }];
  const DOG_PAL = [{ c: [.9, .66, .34], b: [1, .94, .84], p: [.62, .38, .18], i: [.3, .18, .1], sp: 0 }, { c: [.97, .95, .92], b: [1, 1, 1], p: [.58, .38, .22], i: [.28, .17, .1], sp: 1 }, { c: [.66, .48, .32], b: [.95, .88, .78], p: [.4, .26, .16], i: [.22, .38, .58], sp: 0 }, { c: [.32, .26, .25], b: [.88, .7, .46], p: [.2, .15, .14], i: [.35, .22, .1], sp: 0 }];
  const HR = { x: .185, y: .15, z: .165 };
  const smoothc = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const PAWC = (b, col, rim) => { sph(b, 0, .03, 0, .046, .034, .056, 18, 12, (dx, dy, dz) => mixc(sh(col, .98), rim, smoothc(.2, .9, dz) * .5), { em: .06 }); b.em = .1; for (let k = -1; k <= 1; k++) sph(b, k * .022, .028, .05, .017, .014, .016, 8, 6, () => sh(rim, 1.04)); b.em = 0; for (let k = -1; k <= 1; k++) sph(b, k * .018, .014, .06, .004, .003, .004, 5, 4, () => [.5, .3, .34]); };
  function pawMesh(w, col, rim, seed) { return cm(w, b => { b.jit = 0; PAWC(b, col, rim); }, seed); }
  function fluffMeshes(pi) {
    const key = 'f' + pi; if (C3.meshes[key]) return C3.meshes[key]; const w = W3(), col = FPAL[pi % FPAL.length], R = GEO.R, ry = GEO.ry, yc = GEO.yc, fh = GEO.fh, out = {}, bellyc = sh(mixc(col, [1, .94, .9], .5), 1.04);
    const ez = [0, FSN, FCS], inFace = n => n[1] * ez[1] + n[2] * ez[2] > .56 && M.abs(n[0]) < .88;
    const S = { hr: [R, ry, R * .97], ex: .092, ey: -.012, es: 1.34, iris: [(1 - col[0]) * .7 + .08, (1 - col[1]) * .55 + .28, (1 - col[2]) * .5 + .32], fur: col, lash: [.14, .09, .16], brow: sh(col, .72) };
    const E = out.E = eyeParts(w, S, 100 + pi * 40), FACEF = (b, fn) => { b.push(); b.rotX(-FT); fn(); b.pop(); };
    const bodyCol = (dx, dy, dz) => { const g = .8 + .24 * smoothc(-1, .6, dy), bl = smoothc(.1, .75, -dy * .6 + dz) * smoothc(-.4, .5, dz) * .8, n = .93 + .14 * VN(dx * 6, dy * 6, dz * 6); return sh(mixc(col, bellyc, bl), g * n); };
    out.body = cm(w, b => { b.jit = 0; b.em = .06; sph(b, 0, yc, 0, R, ry, R * .97, 48, 34, (dx, dy, dz) => bodyCol(dx, dy, dz)); b.em = 0;
      coat(b, 0, yc, 0, R, ry, R * .97, 520, .05, n => bodyCol(n[0], n[1], n[2]), n => inFace(n) || n[1] < -.82, { lf: n => inFace(n) ? .4 : 1 }); }, 11 + pi);
    // Gesicht (statisch): Naesschen, Mund, Rouge, Lippen-Schatten
    out.face = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, nz = sf(0, -.05) - .004;
      sph(b, 0, -.055, nz, .018, .0135, .014, 16, 10, (dx, dy) => mixc([.62, .3, .4], [.9, .5, .6], clamp(dy * .5 + .5, 0, 1) * .6), { em: .12 }); b.em = 1.2; sph(b, -.004, -.051, nz + .01, .005, .003, .003, 6, 4, () => [1, 1, 1]); b.em = 0;
      b.color(.45, .2, .26); for (let sx = -1; sx <= 1; sx += 2) for (let k = 0; k <= 5; k++) { const f = k / 5, x = sx * (.004 + f * .03), y = -.075 - M.sin(f * M.PI * .8) * .014 + f * .0; sph(b, x, y, sf(x, y) + .001, .005, .0042, .005, 6, 4, () => [.45, .2, .26]); }
      b.sink('trans'); for (let sx = -1; sx <= 1; sx += 2) { const x = sx * .152, y = -.058; b.color(1, .45, .6, .5); sph(b, x, y, sf(x, y) - .001, .05, .029, .014, 20, 10, (dx, dy, dz) => [1, .5, .64, .5 * clamp(dz * 1.4, 0, 1) ** 1.5], { em: .25 }); } b.sink('sol'); }); }, 12 + pi);
    out.mouth = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, y = -.082, z = sf(0, y) - .003; out.mpos = [0, y * FCS + z * FSN, -y * FSN + z * FCS]; sph(b, 0, 0, 0, .03, .036, .016, 18, 12, (dx, dy) => mixc([.3, .06, .12], [.55, .14, .2], clamp(dy * .5 + .5, 0, 1))); sph(b, 0, -.017, .009, .017, .014, .008, 12, 8, () => [1, .5, .6], { em: .15 }); b.em = 0; }); }, 13 + pi);
    out.crest = cm(w, b => { const ac = sh([col[0] * .8 + .2, col[1] * .8 + .1, col[2] * .8 + .2], 1); b.jit = 0; b.push(); b.translate(0, yc, 0); b.rotX(-.55); b.translate(0, ry * .98, 0); b.setSway(.7, yc, .3);
      for (let i = -2; i <= 2; i++) { const L = .1 - M.abs(i) * .02; b.push(); b.translate(i * .02, -.02, 0); b.rotZ(-i * .42); lock(b, [0, 0, 0], [0, 1, 0], L, L * .16, sh(ac, .85), sh(ac, 1.2), [i * .012, 0, 0]); b.pop(); }
      b.em = .5; sph(b, 0, .1, 0, .017, .017, .017, 10, 8, () => [1, .85, .9]); b.em = 0; b.setSway(0); b.pop(); }, 14 + pi);
    out.earL = earMesh(w, sh(col, .97), [1, .66, .76], -1, 52 + pi, { round: 1 }); out.earR = earMesh(w, sh(col, .97), [1, .66, .76], 1, 53 + pi, { round: 1 });
    out.tail = cm(w, b => { b.jit = 0; b.em = .06; const c2 = sh(col, 1.1); sph(b, 0, .05, 0, .06, .055, .06, 26, 18, (dx, dy, dz) => sh(c2, .86 + .2 * (dy * .5 + .5))); coat(b, 0, .05, 0, .06, .055, .06, 70, .035, () => c2, null, { sway: .6 }); b.setSway(.8, .02, .1); sph(b, 0, .06, -.03, .035, .03, .03, 14, 10, () => [1, .92, .95]); b.setSway(0); }, 54 + pi);
    out.paw = pawMesh(w, sh(col, .9), bellyc, 15 + pi); out.hind = pawMesh(w, sh(col, .78), sh(col, .95), 16 + pi);
    out.shadow = cm(w, b => { b.blob(0, .012, 0, R * 1.2, R * 1.0, .42); }, 10);
    return (C3.meshes[key] = out);
  }
  const catBodyCol = (P, dx, dy, dz, x, y, z) => { let c = P.c; c = mixc(c, P.b, smoothc(.1, .8, dz) * smoothc(.3, -.5, dy) * .9); if (P.t) { const s = M.sin(z * 46 + VN(x * 5, y * 5, z * 5) * 2.2); c = mixc(c, sh(P.c, .58), smoothc(.55, .85, s) * smoothc(.2, .6, dy) * .85); } return sh(c, (.8 + .24 * smoothc(-1, .6, dy)) * (.94 + .12 * VN(dx * 6, dy * 6, dz * 6))); };
  function catMeshes(pi) { // Mewlet: katzenartig, grosser Kopf, spitze Ohren, Schnurrhaare, Streifen, geringelter Schwanz
    const key = 'c' + pi; if (C3.meshes[key]) return C3.meshes[key]; const w = W3(), P = CAT_PAL[pi % CAT_PAL.length], col = P.c, out = {}, dk = sh(col, .55), hr = [HR.x, HR.y, HR.z];
    const S = { hr, ex: .07, ey: .006, es: 1.2, iris: P.i, fur: col, lash: [.12, .08, .12], brow: sh(col, .66) };
    const E = out.E = eyeParts(w, S, 200 + pi * 40), FACEF = (b, fn) => { b.push(); b.rotX(-FT); fn(); b.pop(); };
    out.body = cm(w, b => { b.jit = 0; b.em = .06; sph(b, 0, .125, -.03, .15, .125, .165, 40, 28, (dx, dy, dz, u, v, e, x, y, z) => catBodyCol(P, dx, dy, dz, x, y, z));
      for (let sx = -1; sx <= 1; sx += 2) { sph(b, sx * .115, .075, -.075, .075, .07, .1, 20, 14, (dx, dy, dz) => sh(col, .96 + .08 * dy)); sph(b, sx * .062, .03, .13, .042, .034, .056, 16, 10, () => sh(P.b, .95)); }
      sph(b, 0, .1, .07, .085, .085, .08, 20, 14, () => sh(P.b, 1)); b.em = 0;
      coat(b, 0, .125, -.03, .15, .125, .165, 330, .04, n => catBodyCol(P, n[0], n[1], n[2], n[0] * .15, .125 + n[1] * .125, -.03 + n[2] * .165), n => n[1] < -.55 || (n[2] > .5 && n[1] < .3)); }, 61 + pi);
    out.head = cm(w, b => { b.jit = 0; b.em = .06; const hc = (dx, dy, dz) => { const ez = dy * FSN + dz * FCS; let c = col; c = mixc(c, P.b, smoothc(.2, .75, ez) * smoothc(.1, -.5, dy + .15) * .95); if (P.t) { for (const k of [-1, 0, 1]) { const m = smoothc(.66, .9, dy) * (1 - smoothc(.0, .1, M.abs(dx - k * .16))); c = mixc(c, sh(col, .55), m * .8); } } return sh(c, (.84 + .18 * smoothc(-.8, .8, dy)) * (.95 + .1 * VN(dx * 7, dy * 7, dz * 7))); };
      sph(b, 0, 0, 0, HR.x, HR.y, HR.z, 48, 34, hc); b.em = 0;
      // Wangen-Fell (seitlich abstehende Locken)
      b.setSway(.3, -.1, .2); for (let sx = -1; sx <= 1; sx += 2) for (let i = 0; i < 8; i++) { const a = -.5 + i * .16, y = -.07 - i * .004 + (i & 1) * .008; const n = [sx * M.cos(a + .3), -.1 - i * .03, M.sin(a + .9)]; const nl = M.hypot(n[0], n[1], n[2]); n[0] /= nl; n[1] /= nl; n[2] /= nl; const q = [sx * HR.x * .95 * M.cos(a * .4), y, HR.z * .75 * M.cos(a * .9)]; lock(b, q, [sx * .85, -.35, .35], .028 + (i & 1) * .01, .016, sh(col, .88), sh(P.b, 1.1)); } b.setSway(0);
      coat(b, 0, 0, 0, HR.x, HR.y, HR.z, 220, .032, n => hc(n[0], n[1], n[2]), n => n[2] * FCS + n[1] * FSN > .42 || n[1] < -.62, { lf: n => n[1] > .5 ? .6 : 1 }); }, 62 + pi);
    out.face = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, ny = -.043, nz = sf(0, ny);
      sph(b, 0, ny, nz - .004, .02, .0145, .014, 16, 10, (dx, dy) => mixc([.8, .38, .46], [1, .62, .7], clamp(dy * .5 + .5, 0, 1)), { em: .16 }); b.em = 1; sph(b, -.004, ny + .004, nz + .008, .005, .0032, .003, 6, 4, () => [1, 1, 1]); b.em = 0;
      b.color(.38, .16, .22); for (let sx = -1; sx <= 1; sx += 2) for (let k = 0; k <= 6; k++) { const f = k / 6, x = sx * (.004 + f * .034), y = -.066 - M.sin(f * M.PI) * .014 * 0 - (f < .5 ? f * .02 : (1 - f) * .02) + .0; sph(b, x, y - .008 + f * .006, sf(x, y) + .002, .0042, .0036, .004, 6, 4, () => [.38, .16, .22]); }
      b.em = .5; b.color(.98, .98, 1); for (let sx = -1; sx <= 1; sx += 2) for (let k = -1; k <= 1; k++) { const y0 = -.048 + k * .016, y1 = y0 + k * .018 - .004; for (let s2 = 0; s2 < 6; s2++) { const f = s2 / 5, x = sx * (.105 + f * .12), yy = y0 + (y1 - y0) * f, z = sf(x * .9, yy) - .018 + f * -.035; sph(b, x, yy, M.max(z, .02), .02, .0022, .0022, 6, 4, () => [.97, .97, 1]); } } b.em = 0;
      b.sink('trans'); for (let sx = -1; sx <= 1; sx += 2) { const x = sx * .125, y = -.046; sph(b, x, y, sf(x, y) - .001, .042, .024, .012, 18, 10, (dx, dy, dz) => [1, .5, .62, .5 * clamp(dz * 1.4, 0, 1) ** 1.5], { em: .25 }); } b.sink('sol'); }); }, 63 + pi);
    out.mouth = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, y = -.075, z = sf(0, y) - .002; out.mpos = [0, y * FCS + z * FSN, -y * FSN + z * FCS]; sph(b, 0, 0, 0, .024, .03, .012, 16, 10, (dx, dy) => mixc([.32, .06, .12], [.55, .14, .2], clamp(dy * .5 + .5, 0, 1))); sph(b, 0, -.014, .008, .014, .011, .007, 10, 8, () => [1, .5, .6], { em: .15 }); b.em = 0; }); }, 65 + pi);
    out.earL = earMesh(w, col, [1, .66, .74], -1, 66 + pi, {}); out.earR = earMesh(w, col, [1, .66, .74], 1, 67 + pi, {});
    const tseg = (c0, r0, r1, len, seed, lastc) => cm(w, b => { b.jit = 0; b.em = .06; sph(b, 0, 0, -len * .5, r0, r0, len * .62, 18, 12, (dx, dy, dz, u, v, e, x, y, z) => { const ring = P.t ? smoothc(.4, .6, M.abs(M.sin(z * 55))) : 1; return sh(mixc(sh(c0, .62), c0, ring), .9 + .15 * dy); }); if (lastc) sph(b, 0, 0, -len, r1, r1, r1, 16, 12, () => lastc); b.em = 0; }, seed);
    out.tail = tseg(col, .036, .03, .17, 68 + pi); out.tailB = tseg(col, .03, .03, .15, 69 + pi, P.b);
    out.paw = pawMesh(w, sh(P.b, 1), sh(P.b, 1.05), 70 + pi); out.hind = pawMesh(w, sh(col, .92), sh(P.b, .98), 71 + pi);
    out.shadow = cm(w, b => { b.blob(0, .012, 0, .21, .21, .4); }, 72);
    return (C3.meshes[key] = out);
  }
  function dogMeshes(pi) { // Pupkin: hundeartig, Schlappohren, helle Schnauze mit grosser Nase, Halsband mit Marke, wedelnder Schwanz
    const key = 'd' + pi; if (C3.meshes[key]) return C3.meshes[key]; const w = W3(), P = DOG_PAL[pi % DOG_PAL.length], col = P.c, out = {}, hr = [HR.x, HR.y, HR.z], patch = P.p || sh(col, .7);
    const S = { hr, ex: .078, ey: .036, es: 1.14, iris: P.i, fur: col, lash: [.12, .08, .1], brow: sh(P.p || col, .6) };
    const E = out.E = eyeParts(w, S, 300 + pi * 40), FACEF = (b, fn) => { b.push(); b.rotX(-FT); fn(); b.pop(); };
    const bc = (dx, dy, dz, x, y, z) => { let c = col; c = mixc(c, P.b, smoothc(.1, .8, dz) * smoothc(.3, -.5, dy) * .95); if (P.sp) { const m = smoothc(.58, .66, VN(x * 7 + 3, y * 7, z * 7)) * smoothc(0, .5, dy); c = mixc(c, patch, m * .9); } return sh(c, (.8 + .24 * smoothc(-1, .6, dy)) * (.94 + .12 * VN(dx * 6, dy * 6, dz * 6))); };
    out.body = cm(w, b => { b.jit = 0; b.em = .06; sph(b, 0, .12, -.03, .145, .12, .16, 40, 28, (dx, dy, dz, u, v, e, x, y, z) => bc(dx, dy, dz, x, y, z));
      for (let sx = -1; sx <= 1; sx += 2) { sph(b, sx * .115, .07, -.075, .075, .068, .1, 20, 14, (dx, dy) => sh(col, .96 + .08 * dy)); sph(b, sx * .066, .03, .125, .045, .035, .06, 16, 10, () => sh(P.b, .95)); }
      sph(b, 0, .1, .07, .075, .09, .07, 20, 14, () => sh(P.b, 1)); b.em = .12;
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; sph(b, M.sin(a) * .11, .205 + M.cos(a) * 0, -.0 + M.cos(a) * .085, .022, .02, .022, 8, 6, () => [.86, .2, .26]); } b.em = .8; sph(b, 0, .182, .1, .019, .019, .008, 12, 8, () => [1, .82, .25]); b.em = 0;
      coat(b, 0, .12, -.03, .145, .12, .16, 330, .04, n => bc(n[0], n[1], n[2], n[0] * .14, .12 + n[1] * .12, -.03 + n[2] * .16), n => n[1] < -.55 || (n[2] > .5 && n[1] < .3)); }, 81 + pi);
    out.head = cm(w, b => { b.jit = 0; b.em = .06; const hc = (dx, dy, dz, x, y, z) => { const ez = dy * FSN + dz * FCS; let c = mixc(col, P.b, smoothc(.45, .85, ez) * smoothc(.2, -.3, dy) * 1); if (P.sp) c = mixc(c, patch, smoothc(.5, .7, VN(x * 9 + 5, y * 9, z * 9)) * smoothc(.1, .4, dx) * .9); return sh(c, (.84 + .18 * smoothc(-.8, .8, dy)) * (.95 + .1 * VN(dx * 7, dy * 7, dz * 7))); };
      sph(b, 0, 0, 0, HR.x, HR.y, HR.z, 48, 34, (dx, dy, dz, u, v, e, x, y, z) => hc(dx, dy, dz, x, y, z)); b.em = 0;
      FACEF(b, () => { const sf = E.surf; sph(b, 0, -.052, sf(0, -.052) - .014, .082, .062, .062, 28, 20, (dx, dy, dz) => sh(P.b, .94 + .12 * (dy * .5 + .5))); });
      coat(b, 0, 0, 0, HR.x, HR.y, HR.z, 200, .03, n => hc(n[0], n[1], n[2], n[0] * HR.x, n[1] * HR.y, n[2] * HR.z), n => n[2] * FCS + n[1] * FSN > .38 || n[1] < -.62, { lf: n => n[1] > .5 ? .6 : 1 }); }, 82 + pi);
    out.face = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, nz = sf(0, -.03);
      b.em = .08; sph(b, 0, -.028, nz + .008, .034, .025, .024, 22, 14, (dx, dy) => mixc([.04, .035, .05], [.16, .14, .18], clamp(dy * .5 + .5, 0, 1) * .7)); b.em = 1.5; sph(b, .01, -.017, nz + .028, .011, .006, .005, 8, 6, () => [1, 1, 1]); sph(b, -.012, -.034, nz + .026, .004, .003, .003, 6, 4, () => [1, 1, 1]); b.em = 0;
      b.color(.3, .13, .15); for (let sx = -1; sx <= 1; sx += 2) for (let k = 0; k <= 6; k++) { const f = k / 6, x = sx * (.004 + f * .04), y = -.078 - M.sin(f * M.PI) * 0 - (f < .4 ? f * .016 : (1 - f) * .02) * 1; sph(b, x, y - .006 + f * .008, sf(x, y) - .004, .0046, .0038, .0045, 6, 4, () => [.3, .13, .15]); } sph(b, 0, -.055, nz - .004, .004, .02, .006, 6, 6, () => [.3, .13, .15]);
      if (P.sp) { b.color(patch); }
      b.sink('trans'); for (let sx = -1; sx <= 1; sx += 2) { const x = sx * .135, y = -.045; sph(b, x, y, sf(x, y) - .001, .04, .024, .012, 16, 10, (dx, dy, dz) => [1, .5, .62, .5 * clamp(dz * 1.4, 0, 1) ** 1.5], { em: .25 }); } b.sink('sol'); }); }, 83 + pi);
    out.mouth = cm(w, b => { b.jit = 0; FACEF(b, () => { const sf = E.surf, y = -.1, z = sf(0, y) - .004; out.mpos = [0, y * FCS + z * FSN, -y * FSN + z * FCS]; sph(b, 0, 0, 0, .04, .034, .018, 18, 12, (dx, dy) => mixc([.3, .06, .12], [.5, .12, .18], clamp(dy * .5 + .5, 0, 1))); b.em = .15; sph(b, 0, -.022, .012, .024, .036, .01, 14, 10, (dx, dy) => mixc([.9, .32, .45], [1, .55, .62], clamp(dy * .5 + .5, 0, 1))); sph(b, 0, -.024, .02, .0035, .026, .004, 5, 6, () => [.8, .25, .38]); b.em = 0; }); }, 85 + pi);
    out.earL = earMesh(w, sh(patch, 1), [1, .7, .76], -1, 86 + pi, { floppy: 1 }); out.earR = earMesh(w, sh(patch, 1), [1, .7, .76], 1, 87 + pi, { floppy: 1 });
    const dtail = (lastc, seed, len, r0) => cm(w, b => { b.jit = 0; b.em = .06; sph(b, 0, 0, -len * .5, r0, r0 * 1.05, len * .6, 18, 12, (dx, dy) => sh(lastc, .88 + .2 * dy)); coat(b, 0, 0, -len * .5, r0, r0 * 1.05, len * .6, 60, .03, () => lastc, null, { sway: .6 }); b.em = 0; }, seed);
    out.tail = dtail(col, 88 + pi, .12, .042); out.tailB = dtail(P.b, 89 + pi, .1, .04);
    out.paw = pawMesh(w, sh(P.b, 1), sh(P.b, 1.04), 90 + pi); out.hind = pawMesh(w, sh(col, .92), sh(P.b, .98), 91 + pi);
    out.shadow = cm(w, b => { b.blob(0, .012, 0, .21, .21, .4); }, 92);
    return (C3.meshes[key] = out);
  }
  function mothMeshes() {
    if (C3.meshes.moth) return C3.meshes.moth; const w = W3(), out = {};
    out.body = w.mesh(b => { b.jit = .04; b.color(.93, .95, 1); b.push(); b.translate(0, -.06, 0); b.ico(.055, .065, .05, 2, .05); b.pop();
      b.color(.12, .1, .2); for (let sx = -1; sx <= 1; sx += 2) { b.push(); b.translate(sx * .024, .005, .042); b.ico(.014, .018, .01, 1, 0); b.pop(); b.color(1, 1, 1); b.em = 1.4; b.push(); b.translate(sx * .024 + .005, .012, .05); b.ico(.005, .005, .004, 0, 0); b.pop(); b.color(.12, .1, .2); b.em = 0; }
      b.color(.8, .9, 1); b.em = .8; for (let sx = -1; sx <= 1; sx += 2) { b.push(); b.translate(sx * .018, .05, 0); b.rotZ(-sx * .5); b.cone(.004, .08, 3); b.pop(); b.push(); b.translate(sx * .018 + sx * .04, .115, 0); b.ico(.01, .01, .01, 0, 0); b.pop(); } b.em = 0;
      b.glow(0, 0, 0, .5, [.55, .8, 1], .55); b.emit(1, 5, [-.1, -.1, -.08, .1, .1, .08], [0, .05, 0], [1, 2], [.012, .02], [.7, .9, 1], .8); }, 21);
    out.wings = w.mesh(b => { for (let sx = -1; sx <= 1; sx += 2) { b.color(.55, .75, 1); b.em = .55; b.quad([sx * .03, .03, 0], [sx * .24, .1, 0], [sx * .2, -.07, 0], [sx * .03, -.03, 0]); b.quad([sx * .03, .03, 0], [sx * .03, -.03, 0], [sx * .2, -.07, 0], [sx * .24, .1, 0]);
      b.color(.8, .6, 1); b.em = .6; b.quad([sx * .03, -.02, 0], [sx * .17, -.06, 0], [sx * .12, -.14, 0], [sx * .03, -.07, 0]); b.quad([sx * .03, -.02, 0], [sx * .03, -.07, 0], [sx * .12, -.14, 0], [sx * .17, -.06, 0]);
      b.color(1, 1, 1); b.em = 1.3; b.push(); b.translate(sx * .13, .03, .004); b.ico(.014, .014, .006, 0, 0); b.pop(); } b.em = 0; }, 22);
    out.shadow = w.mesh(b => { b.blob(0, .012, 0, .08, .07, .3); }, 23);
    return (C3.meshes.moth = out);
  }
  function turtleMeshes() {
    if (C3.meshes.turtle) return C3.meshes.turtle; const w = W3(), out = {};
    out.shell = w.mesh(b => { b.jit = .08; b.color(.5, .5, .58); b.push(); b.translate(0, .05, 0); b.ico(.21, .13, .24, 2, .1); b.pop(); const r = b.r;
      for (let i = 0; i < 6; i++) { const a = r() * TAU, d = r() * .13; b.color(.35 + r() * .1, .62 + r() * .15, .3); b.push(); b.translate(M.cos(a) * d, .16 + r() * .02, M.sin(a) * d * 1.1); b.ico(.05, .025, .05, 1, .25); b.pop(); }
      for (let i = 0; i < 3; i++) { const x = (i - 1) * .075, z = -.02 + (i & 1) * .06; b.color(.45, .95, .9); b.em = .9; b.push(); b.translate(x, .17, z); b.rotZ((i - 1) * .2); b.dipyr(.022, .085, 4, .3); b.pop(); b.em = 0; }
      b.glow(0, .24, 0, .45, [.4, .95, .9], .45); b.emit(1, 3, [-.1, .2, -.1, .1, .36, .1], [0, .04, 0], [1, 2], [.01, .018], [.5, 1, .9], .8); }, 31);
    out.limbs = w.mesh(b => { b.jit = .05; b.color(.62, .66, .5); b.push(); b.translate(0, .045, .25); b.ico(.08, .075, .09, 2, .05); b.pop();
      b.color(.07, .06, .12); for (let sx = -1; sx <= 1; sx += 2) { b.push(); b.translate(sx * .045, .105, .31); b.ico(.026, .032, .02, 1, .02); b.pop(); b.color(1, 1, 1); b.em = 1.4; b.push(); b.translate(sx * .045 + .008, .12, .326); b.ico(.009, .009, .006, 0, 0); b.pop(); b.em = 0; b.color(.07, .06, .12); }
      b.color(.95, .6, .6); b.em = .1; for (let sx = -1; sx <= 1; sx += 2) { b.push(); b.translate(sx * .08, .07, .3); b.ico(.016, .01, .008, 0, 0); b.pop(); } b.em = 0;
      b.color(.58, .62, .48); for (let sx = -1; sx <= 1; sx += 2) for (let sz = -1; sz <= 1; sz += 2) { b.push(); b.translate(sx * .15, 0, sz * .12 + .02); b.ico(.05, .035, .06, 1, .08); b.pop(); } }, 32);
    out.shadow = w.mesh(b => { b.blob(0, .012, 0, .28, .27, .4); }, 33);
    return (C3.meshes.turtle = out);
  }
  const TILT = b => b.rotX(-FT * .9);   // Flaechen-Sprites zur Kamera neigen (Kamera schaut steil von oben)
  function heartMesh() { return C3.meshes.heart || (C3.meshes.heart = W3().mesh(b => { b.em = 1.15; b.jit = 0; b.push(); TILT(b); const N = 28, P = []; for (let i = 0; i < N; i++) { const t = i / N * TAU, x = 16 * M.pow(M.sin(t), 3), y = 13 * M.cos(t) - 5 * M.cos(2 * t) - 2 * M.cos(3 * t) - M.cos(4 * t); P.push([x * .0042, y * .0042 + .004]); }
    const ce = [1, .5, .68, 1], ed = [1, .16, .4, 1]; for (let i = 0; i < N; i++) { const p = P[i], q = P[(i + 1) % N]; b.tri([0, .012, .022], [p[0], p[1], 0], [q[0], q[1], 0], ce, ed, ed); b.tri([0, .012, -.022], [q[0], q[1], 0], [p[0], p[1], 0], ce, ed, ed); } b.pop(); b.glow(0, .01, .02, .26, [1, .4, .65], .1); }, 41)); }
  function zMesh() { return C3.meshes.z || (C3.meshes.z = W3().mesh(b => { b.color(.8, .88, 1); b.em = 1.1; b.push(); TILT(b); const q = (a, c, d, e) => { b.quad(a, c, d, e); b.quad(a, e, d, c); }; q([-.04, .045, 0], [.04, .045, 0], [.04, .03, 0], [-.04, .03, 0]); q([.04, .045, 0], [.04, .03, 0], [-.025, -.03, 0], [-.04, -.015, 0]); q([-.04, -.03, 0], [.04, -.03, 0], [.04, -.045, 0], [-.04, -.045, 0]); b.pop(); }, 42)); }
  function exclMesh() { return C3.meshes.excl || (C3.meshes.excl = W3().mesh(b => { b.jit = .02; b.em = 1.3; b.push(); TILT(b); b.color(1, .86, .2); b.push(); b.translate(0, .035, 0); b.cyl(.026, .016, .085, 8); b.pop(); EL(b, 0, .012, 0, .021, .021, .02, 1, .02); b.pop(); b.glow(0, .07, .02, .26, [1, .8, .3], .45); }, 45)); }
  const SNK = { cookie: { col: [.86, .62, .32] }, berry: { col: [.9, .22, .34] }, star: { col: [1, .86, .3] } };
  function segq(b, x0, y0, x1, y1, w) { const dx = x1 - x0, dy = y1 - y0, l = M.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w, a = [x0 - nx, y0 - ny, 0], d = [x0 + nx, y0 + ny, 0], e = [x1 + nx, y1 + ny, 0], f = [x1 - nx, y1 - ny, 0]; b.quad(a, d, e, f); b.quad(a, f, e, d); }
  function qMesh() { return C3.meshes.q || (C3.meshes.q = W3().mesh(b => { b.jit = .01; b.em = 1.25; b.color(.7, .9, 1); b.push(); TILT(b); let px = null, py = 0; for (let i = 0; i <= 9; i++) { const a = (200 - i * 29) * M.PI / 180, x = .03 * M.cos(a), y = .045 + .03 * M.sin(a); if (px != null) segq(b, px, py, x, y, .008); px = x; py = y; } segq(b, px, py, 0, .012, .008); EL(b, 0, -.05, 0, .011, .011, .01, 1, .02); b.pop(); b.glow(0, .04, .02, .22, [.6, .85, 1], .35); }, 47)); }
  function noteMesh() { return C3.meshes.note || (C3.meshes.note = W3().mesh(b => { b.jit = .01; b.em = 1.2; b.color(1, .72, .92); b.push(); TILT(b); EL(b, -.016, -.035, 0, .024, .017, .012, 1, .02); segq(b, .006, -.02, .006, .06, .006); segq(b, .006, .06, .034, .028, .006); segq(b, .034, .028, .024, .008, .006); b.pop(); b.glow(0, .02, .02, .2, [1, .7, .9], .35); }, 48)); }
  function snackMesh(k) { k = SNK[k] ? k : 'cookie'; return C3.meshes['snack_' + k] || (C3.meshes['snack_' + k] = W3().mesh(b => { b.jit = .06;
    if (k === 'cookie') { b.color(.86, .62, .32); b.cyl(.085, .08, .035, 10); b.color(.62, .4, .2); b.push(); b.translate(0, .033, 0); b.cyl(.07, .06, .012, 10); b.pop(); b.color(.3, .17, .1); for (let i = 0; i < 5; i++) { const a = i * 1.3; b.push(); b.translate(M.cos(a) * .04, .04, M.sin(a) * .04); b.ico(.014, .008, .014, 0, .2); b.pop(); } }
    else if (k === 'berry') { b.em = .1; b.color(.9, .2, .32); EL(b, 0, .05, 0, .055, .05, .055, 2, .04); EL(b, .045, .04, .02, .04, .036, .04, 1, .05); EL(b, -.03, .04, .035, .04, .036, .04, 1, .05); b.em = 0; b.color(.4, .75, .3); b.push(); b.translate(0, .095, 0); b.scale(1, .25, 1); b.cone(.04, .03, 5); b.pop(); b.color(1, .8, .8); b.em = 1; EL(b, .02, .075, .04, .008, .006, .006, 0, .1); b.em = 0; }
    else { b.em = .5; b.color(1, .84, .26); b.push(); b.translate(0, .01, 0); b.scale(1, .45, 1); b.dipyr(.09, .13, 5, .5); b.pop(); b.em = .9; b.color(1, .95, .6); EL(b, 0, .04, 0, .02, .02, .02, 0, .05); b.em = 0; }
    b.blob(0, .012, 0, .12, .11, .3); }, 43 + (k === 'berry' ? 20 : k === 'star' ? 40 : 0))); }
  function ringMesh() { return C3.meshes.ring || (C3.meshes.ring = W3().mesh(b => { b.color(1, .9, .5); b.em = 1; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; EL(b, M.cos(a) * .17, .02, M.sin(a) * .13, .015, .008, .015, 0, .05); } b.blob(0, .012, 0, .19, .15, .25); }, 46)); }
  function rockMesh() { return C3.meshes.rock || (C3.meshes.rock = W3().mesh(b => { b.jit = .03; b.color(.52, .5, .56); b.push(); b.scale(1, 1, .8); b.ico(.2, .17, .15, 2, .08); b.pop(); b.color(.45, .62, .35); b.push(); b.translate(.04, .28, 0); b.ico(.07, .02, .06, 1, .2); b.pop(); b.blob(0, .012, 0, .26, .2, .35); }, 44)); }

  // ---- Umgebung: Grenzen, Hindernisse, freie Plaetze
  const _p = { x: 0, y: 0 }, _q = { x: 0, y: 0 };
  function readWorld(force) {
    const t = nowMs(); if (!force && t - C3.rectAt < 350) return; C3.rectAt = t; const w = W3();
    const L = w.lanes(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < L.length; i++) { const l = L[i]; if (l.kind === 'hand') continue; x0 = M.min(x0, l.x - l.w / 2); x1 = M.max(x1, l.x + l.w / 2); z0 = M.min(z0, l.z - l.d / 2); z1 = M.max(z1, l.z + l.d / 2); }
    C3.bnd = x0 < x1 ? { x0: x0 - .45, x1: x1 + .45, z0: z0 - .35, z1: z1 + .15 } : null;
    C3.fg = fgDetect(w); const out = [], cds = [], els = document.querySelectorAll(AVOID3); for (let i = 0; i < els.length; i++) { const el = els[i], r = el.getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue; const q = [r.left, r.top, r.right, r.bottom]; if (C3.fg && el.matches(SOFT) && !el.closest(HARDANC)) { cds.push(q); continue; } out.push(q); } C3.rects = out; C3.cards = cds; C3.over = !!document.querySelector(OVER); C3.deciding = deciding();
  }
  // Vordergrund-Ebene (layer:'fg' in world3d): nur dann duerfen Wesen ueber Karten laufen; sonst bleiben Karten harte Hindernisse (altes Verhalten)
  function fgDetect() { return false; }   // creatures never walk over cards: every card / pile / counter is a hard obstacle // world3d: ST.layers = Vordergrund-Canvas vorhanden (layer:'fg')
  function deciding() { const S = S_(); const d = S && S.view && S.view.decision; return !!((S && (S.drag || (S.pd && S.pd.started))) || (d && !d.waiting && d.player === S.view.me && d.kind !== 'main' && d.kind !== 'priority') || (S && S.sel && S.sel.length) || document.body.classList.contains('dragging')); }
  function cardAt(x, z, rr) { const R_ = C3.cards; if (!R_ || !R_.length) return -1; const w = W3(); w.project(x, 0, z, _p); w.project(x + 1, 0, z, _q); const s = M.abs(_q.x - _p.x) || 100, px = _p.x, py = _p.y - .1 * s, py2 = _p.y + 1, e = (rr || 0) * s * .5; for (let i = 0; i < R_.length; i++) { const q = R_[i]; if (px > q[0] - e && px < q[2] + e && ((py > q[1] - e && py < q[3] + e) || (py2 > q[1] - e && py2 < q[3] + e))) return i; } return -1; }
  function free(x, z, hh, rr, nc) {
    const B = C3.bnd; rr = rr || .22; if (!B || x < B.x0 + rr || x > B.x1 - rr || z < B.z0 || z > B.z1) return false; const w = W3(); w.project(x, 0, z, _p); w.project(x + 1, 0, z, _q); const s = M.abs(_q.x - _p.x) || 100, vw = innerWidth, vh = innerHeight, ex = M.max(18, (rr > .2 ? .36 : .06) * s + 8);
    if (_p.x < ex || _p.x > vw - ex || _p.y < 70 || _p.y > vh - 22) return false; const l = _p.x - rr * s, r = _p.x + rr * s, tp = _p.y - ((hh || 0) + .42) * s, bt = _p.y + .05 * s, R_ = C3.rects;
    for (let i = 0; i < R_.length; i++) { const q = R_[i]; if (r > q[0] && l < q[2] && bt > q[1] && tp < q[3]) return false; }
    if (nc && C3.cards && C3.cards.length && cardAt(x, z, rr) >= 0) return false; return true;
  }
  function lineFree(x0, z0, x1, z1, hh) { const n = M.max(2, M.ceil(M.hypot(x1 - x0, z1 - z0) / .3)); for (let i = 1; i <= n; i++) { const k = i / n; if (!free(lerp(x0, x1, k), lerp(z0, z1, k), hh)) return false; } return true; }
  function spotNear(x, z, rmin, rmax, hh, need, nc) {
    if (!C3.bnd) return null; const pref = C3.fg || nc; // mit Vordergrund-Ebene: Ruheplaetze moeglichst NICHT auf Karten (ueberqueren ist ok)
    for (let i = 0; i < 30; i++) { const a = rnd(0, TAU), d = rnd(rmin, rmax), px = x + M.cos(a) * d, pz = z + M.sin(a) * d * .8, n1 = pref && (i < 20 || nc); if (free(px, pz, hh, null, n1 ? 1 : 0) && (!need || lineFree(x, z, px, pz, hh))) return [px, pz]; } return null;
  }
  function anySpot3(hh) { const B = C3.bnd; if (!B) return null; let best = null; for (let i = 0; i < 90; i++) { const x = rnd(B.x0, B.x1), z = M.max(rnd(B.z0, B.z1), rnd(B.z0, B.z1)); if (free(x, z, hh, null, C3.fg && i < 60 ? 1 : 0)) { if (!best || z > best[1]) best = [x, z]; if (i > 20 && best) break; } } return best; }
  function nearestFree(x, z, hh) { for (let r = .25; r < 4; r += .25) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + r, px = x + M.cos(a) * r, pz = z + M.sin(a) * r * .8; if (free(px, pz, hh)) return [px, pz]; } return anySpot3(hh); }

  // ---- Kreaturen
  const KINDS3 = ['fluff', 'cat', 'dog', 'moth', 'turtle'], NPAL = { fluff: 6, cat: 4, dog: 4, moth: 1, turtle: 1 };
  function rngS(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = M.imul(t ^ (t >>> 15), t | 1); t ^= t + M.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function roster(seed) { // deterministisch: 3 verschiedene Arten (die ersten zwei immer Fell-Wesen), gleiche Farben fuer beide Spieler
    const r = rngS(seed), g = ['fluff', 'cat', 'dog']; for (let i = 2; i > 0; i--) { const j = M.floor(r() * (i + 1)); const t = g[i]; g[i] = g[j]; g[j] = t; }
    const ks = [g[0], g[1], [g[2], 'moth', 'turtle'][M.floor(r() * 3)]]; return ks.map(k => ({ kind: k, pi: M.floor(r() * NPAL[k]) })); }
  C3.seed = (parseInt(ls.get('rb.critters.seed', ''), 10) || 0) || ((M.random() * 0x7fffffff) | 0) || 1; C3.listeners = []; C3.remote = 0; C3.role = 'solo'; C3.intentCbs = []; C3.seq = 0; C3.snId = 0; C3.ext = {};
  function makeCreature(kind, idx, pi) {
    const w = W3(), c = { kind, idx, id: kind + idx, pi: pi || 0, x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, look: 0, st: 'idle', t: 1, sub: '', subT: 0, tx: 0, tz: 0, sq: 0, sqv: 0, eye: 1, blink: rnd(1, 4), open: 0, ph: rnd(0, 6), trust: 0, taps: [], pet: 0, petT: 0, u: 1, hold: null, partner: null, spin: 0, spinV: 0, retract: 0, sleepy: 0, rock: null, snack: null, hopsLeft: 0, noSnd: 0, al: 0, parts: {}, zz: 0, gx: 0, gy: 0, wdT: 0, wgx: 0, wgy: 0, eL: { a: 0, v: 0, sq: 0, sqv: 0 }, eR: { a: 0, v: 0, sq: 0, sqv: 0 }, tb: 0, tbv: 0, ex: 'neutral', brow: 'n', browY: 0, cov: 0, arcs: false, loveK: 0, mpos: [0, 0, 0], thrown: 0, dizzy: 0, stuck: 0, lx: 0, lz: 0, nod: 0, stretch: 0, earK: 0, wa: .2, wf: 3, wph: rnd(0, 6), earT: rnd(2, 5), flick: 0, spN: 0, stl: 0, glA: 0, lid: 1, sec: 0, secv: 0, cardT: 0 };
    { const mn = modelFor(kind, pi); if (mn && makeModelCreature(c, mn)) return c; }
    const M_ = kind === 'fluff' ? fluffMeshes(c.pi) : kind === 'cat' ? catMeshes(c.pi) : kind === 'dog' ? dogMeshes(c.pi) : kind === 'moth' ? mothMeshes() : turtleMeshes();
    if (M_.E) { M_.eyes = M_.E.base; M_.eyesC = M_.E.arcs; M_.iris = M_.E.iris; }
    const add = (n, o) => { c.parts[n] = w.addActor(Object.assign({ mesh: M_[n], pos: [0, 0, 0], visible: false, layer: 'fg' }, o || {})); return c.parts[n]; };
    const face = () => { add('eyes'); add('eyesC'); add('iris'); add('lids', { mesh: M_.E.lids(1) }); add('brows', { mesh: M_.E.brows('n') }); add('face'); add('mouth'); c.E = M_.E; c.mpos = M_.mpos || [0, 0, 0]; };
    if (kind === 'fluff') { add('shadow'); add('tail'); add('body', { radius: .27, pick: () => c.canPick() }); add('pawL', { mesh: M_.paw }); add('pawR', { mesh: M_.paw }); face(); add('earL'); add('earR'); }
    else if (kind === 'cat' || kind === 'dog') { add('shadow'); add('tail'); add('tailB'); add('hindL', { mesh: M_.hind }); add('hindR', { mesh: M_.hind }); add('body', { radius: .27, pick: () => c.canPick() }); add('head'); add('pawL', { mesh: M_.paw }); add('pawR', { mesh: M_.paw }); face(); add('earL'); add('earR'); }
    else if (kind === 'moth') { add('shadow'); add('wings'); add('body', { radius: .17, pick: () => c.canPick(), light: [0, 0, 0, .6, .82, 1, .55, 1.5, .2] }); }
    else { add('shadow'); add('limbs'); add('shell', { radius: .22, pick: () => c.canPick() }); }
    c.canPick = () => c.al > .5 && !blockedAt(C3.pq.x, C3.pq.y, c); c.body = c.parts.body || c.parts.shell; c.trust = trustStore.get()[c.id] || 0; c.savedTrust = c.trust;
    return c;
  }

  // ---- Echte animierte glTF-Modelle (Quaternius "Ultimate Monsters", CC0; RB.Models + World3D.addModelActor). Art/Verhalten/ids bleiben unveraendert (Sync API v2); nur die Darstellung wechselt. Faellt auf Prozedural-Meshes zurueck.
  const MDL = { Cat: { f: .46, yaw: 0 }, Dog: { f: .46, yaw: 0 }, PinkBlob: { f: .42, yaw: 0 }, GreenBlob: { f: .42, yaw: 0 }, Mushnub: { f: .44, yaw: 0 }, Chicken: { f: .44, yaw: 0 }, Birb: { f: .4, yaw: 0 }, Pigeon: { f: .42, yaw: 0 } };
  function modelFor(kind, pi) {
    if (root.__NO_MODELS || /w3d=nomodels/.test(String(root.location && location.hash))) return null; const w = W3(); if (!w || !w.hasModel || !w.addModelActor) return null;
    const n = kind === 'cat' ? 'Cat' : kind === 'dog' ? 'Dog' : kind === 'fluff' ? ['PinkBlob', 'GreenBlob', 'Mushnub'][(pi || 0) % 3] : kind === 'moth' ? ['Birb', 'Pigeon'][(pi || 0) % 2] : 'Chicken';
    return w.hasModel(n) ? n : null;
  }
  function makeModelCreature(c, mn) {
    const w = W3(); let a = null; try { a = w.addModelActor({ model: mn, layer: 'fg', pos: [0, 0, 0], scl: 1, visible: false, pick: () => c.canPick() }); } catch (e) { a = null; } if (!a) return false;
    const sh = C3.meshes.mshadow || (C3.meshes.mshadow = w.mesh(b => { b.blob(0, .012, 0, .24, .22, .4); }, 71));
    c.parts.shadow = w.addActor({ mesh: sh, pos: [0, 0, 0], visible: false, layer: 'fg' }); c.parts.body = a; c.mdl = mn; c.mk = MDL[mn] || { f: .44, yaw: 0 };
    c.canPick = () => c.al > .5 && !blockedAt(C3.pq.x, C3.pq.y, c); c.body = a; c.trust = trustStore.get()[c.id] || 0; c.savedTrust = c.trust;
    c.play = (n, o) => a.pose.play(n, o); return true;
  }
  function mdlStep(c, dt) { // Clip-Aufloesung: Gehen nur bei echter Bewegung (Tempo ~ Schritttempo), Einmal-Clips laufen aus und fallen auf den Zustands-Clip zurueck
    if (c.clipRev > 0) { c.clipRev -= dt; if (c.clipRev <= 0) { c.clipRev = 0; c.clipK = ''; } else return; }
    const k = CLIPS[c.st] || CLIPS.idle; let n = k[0], sp = k[1];
    if (n === 'Walk') { if (c.moving) sp = k[1] * clamp((c.spN || .5) * 1.7, .7, 1.7); else { n = 'Idle'; sp = 1; } }
    if (c.clip === n && c.clipK === n) { c.body.pose.setSpeed(sp); return; } clipPlay(c, n, { speed: sp });
  }
  function applyMdl(c, t, u, sx, sy, yaw, by, vis) {
    const a = c.body, sh = c.parts.shadow, k = u * c.mk.f, hh = clamp(c.y * (c.kind === 'moth' ? .6 : 1.2), 0, 1), sk = c.kind === 'turtle' ? 1 - (c.retract || 0) * .25 : 1;
    a.visible = vis; sh.visible = vis; if (!vis) return;
    sh.pos[0] = c.x; sh.pos[1] = 0; sh.pos[2] = c.z; sh.scl[0] = sh.scl[2] = u * (1 - hh * .45) * (c.mk.f / .44); sh.scl[1] = 1; sh.yaw = 0;
    a.pos[0] = c.x + c.lx; a.pos[1] = by + (c.kind === 'moth' ? .06 * u : 0); a.pos[2] = c.z + c.lz; a.scl[0] = a.scl[2] = k * sx * sk; a.scl[1] = k * sy * sk; a.yaw = yaw + (c.vyaw || 0) + c.mk.yaw; mdlFace(c, t, a);
  }

  // ---- Gesichter: Emotionen, Blick zum Betrachter, Kopf-Aim, Neigung zur Kamera, Interaktionen (Hover-Winken, Aufmerksamkeit, Streicheln)
  const EXN = ['neutral', 'happy', 'love', 'sleepy', 'curious', 'startled', 'sad', 'dizzy', 'proud'], EXI = ex => M.max(0, EXN.indexOf(ex));
  const EXP = { // lu/ll: Lid zu (oben/unten), tilt: aeussere Lidkante (+ traurig), ps: Pupille, ia: Irisweite, bl: Rouge, ly: Blick-Offset hoch/runter, hr: Kopf-Rolle, hp: Kopf-Nick
    neutral: { lu: .1, ll: 0, tilt: 0, ps: 1, ia: .82, bl: 0, ly: 0, hp: 0 }, happy: { lu: .02, ll: .24, tilt: -.1, ps: 1.15, ia: .88, bl: .9, ly: .05, hp: .05 }, love: { lu: .02, ll: .14, tilt: 0, ps: 1, ia: .86, bl: 1, ly: 0, hp: .08 },
    sleepy: { lu: .5, ll: .14, tilt: .08, ps: .9, ia: .8, bl: .3, ly: -.1, hp: -.12 }, curious: { lu: 0, ll: 0, tilt: -.06, ps: 1.12, ia: .94, bl: 0, ly: 0, hp: .08 }, startled: { lu: 0, ll: 0, tilt: 0, ps: .38, ia: .66, bl: 0, ly: 0, hp: .1 },
    sad: { lu: .24, ll: .05, tilt: .45, ps: 1.28, ia: .92, bl: 0, ly: .1, hp: -.14 }, dizzy: { lu: 0, ll: 0, tilt: .1, ps: 1, ia: .8, bl: 0, ly: 0, hp: 0 }, proud: { lu: 0, ll: .2, tilt: -.12, ps: 1.15, ia: .92, bl: 1, ly: .1, hp: .12 } };
  const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qAx = (ax, ang) => { const h = ang / 2, s = M.sin(h); return [ax === 0 ? s : 0, ax === 1 ? s : 0, ax === 2 ? s : 0, M.cos(h)]; };
  function mdlLife(c, dt, t) {
    const now = nowMs(); c.fdt = dt; if (c.vk == null) { c.vk = .3; c.vyaw = 0; c.hy = c.hp = c.hr = 0; c.lnB = 0; c.hv = 0; }
    const st = c.st, calm = (st === 'idle' || st === 'stare' || st === 'cuddle') && !c.moving, ptr = ptrNear(c, 3.4);
    if (c.exT > 0) c.exT -= dt; if (c.farT > 0) c.farT -= dt; if (c.hv > 0) c.hv -= dt; if (c.seek > 0) c.seek -= dt;
    // Interaktion: Hover -> Blick + Winken; lange ignoriert -> Aufmerksamkeit erheischen
    if (calm && !c.hold && c.al > .5 && !C3.press && C3.on && !root.__NO_HW) {
      const pn = ptrNear(c, 1.9); if (pn && now > (c.hwAt || 0) && now - C3.ptrAt < 900) { c.hwAt = now + 9000 + rnd(0, 5000); c.hv = 2.4; clipPlay(c, 'Yes', { loop: false, dur: 1.1, speed: 1.2, force: true }); say(c); c.exN = 'happy'; c.exT = 1.8; }
      else if (!c.pp && c.st === 'idle' && now - C3.lastAct > 24000 && now > (c.seekAt || 0)) { c.seekAt = now + rnd(14000, 26000); c.seek = 2.2; c.hv = 2.2; hop3(c, 2.1); say(c); c.exN = 'curious'; c.exT = 2.4; }
    }
    // Aufmerksamkeit (0..1): wie stark das Wesen zum Betrachter (Kamera) schaut
    let vk; if (c.farT > 0) vk = 0; else if (st === 'sleep') vk = 0; else if (st === 'pet' || st === 'cuddle' || st === 'cheer' || st === 'giggle' || st === 'happy' || c.hv > 0) vk = 1; else if (c.call > 0 || c.callD > 0 || c.greet) vk = 1;
    else if (st === 'held' || st === 'fly' || st === 'tumble' || st === 'dizzy') vk = .55; else if (st === 'eat' || st === 'eatgo' || st === 'notice' || st === 'sniffo' || st === 'toyplay' || st === 'toygo') vk = .15; else if (c.moving) vk = .22;
    else { vk = ptr ? .92 : (.5 + .5 * M.sin(t * .42 + c.ph * 3)) > .5 ? .88 : .3; if (now - C3.lastAct < 6000) vk = M.max(vk, .85); }
    c.vk += (vk - c.vk) * M.min(1, dt * (vk > c.vk ? 4.5 : 2.2));
    // Koerper dreht sich zum Betrachter (nur im Stehen)
    const W = W3(), cam = W && W.cam; let ty = 0; if (cam && calm && c.vk > .1 && c.st !== 'sleep') { const dx = cam.ex - c.x, dz = cam.ez - c.z; if (M.hypot(dx, dz) > .9) ty = clamp(wrapA(M.atan2(dx, dz) - (c.yaw + (c.yawA || 0))), -1.1, 1.1) * c.vk * .8; }
    c.vyaw += (ty - c.vyaw) * M.min(1, dt * 3.5);
  }
  function mdlFace(c, t, a) {
    const F = a.face, W = W3(), cam = W && W.cam; if (!F || !cam || !F.E.length) return; const dt = c.fdt || .016, st = c.st, ex = c.ex || 'neutral', P0 = EXP[ex] || EXP.neutral, sleeping = st === 'sleep';
    c.fp = c.fp || { lu: .1, ll: 0, tilt: 0, ps: 1, ia: .8, bl: 0, tear: 0, lx: 0, ly: 0, e: 0 }; const fp = c.fp, k = M.min(1, dt * 11);
    // Blickrichtung (Welt) -> Modell-lokal
    const sh = a.scl[1], hx = a.pos[0], hy = a.pos[1] + sh * .72, hz = a.pos[2], yaw = a.yaw, cy = M.cos(yaw), sy = M.sin(yaw);
    let cdx = cam.ex - hx, cdy = cam.ey - hy, cdz = cam.ez - hz; const cl = M.hypot(cdx, cdy, cdz) || 1; cdx /= cl; cdy /= cl; cdz /= cl; const hor = M.hypot(cdx, cdz) || 1, camEl = M.atan2(cdy, hor);
    let ox = M.sin(yaw), oy = 0, oz = M.cos(yaw); const now = nowMs(); // "anderes" Ziel: Gegnerseite / Zeiger / Spielobjekt / geradeaus
    if (c.farT > 0 && C3.bnd) { ox = 0; oz = -1; oy = .05; } else if (c.lkT > now) { ox = c.lkx - hx; oz = c.lkz - hz; oy = -hy * .8; } else if (C3.ptr && now - C3.ptrAt < 4000 && M.hypot(C3.ptr.x - c.x, C3.ptr.z - c.z) < 7) { ox = C3.ptr.x - hx; oz = C3.ptr.z - hz; oy = -hy; }
    { const l = M.hypot(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l; }
    const vk = sleeping ? 0 : c.vk; let Dx = ox + (cdx - ox) * vk, Dy = oy + (cdy - oy) * vk, Dz = oz + (cdz - oz) * vk; { const l = M.hypot(Dx, Dy, Dz) || 1; Dx /= l; Dy /= l; Dz /= l; }
    // Neigung des ganzen Koerpers zur Kamera (Gesicht lesbar von oben), Richtung weg von der Kamera
    const mv = c.moving ? .55 : 1, lt = sleeping ? clamp(camEl * .4, .1, .5) : clamp(camEl * .62, 0, .78) * mv * (.75 + .3 * vk) + (st === 'pet' ? .06 : 0); c.lnB += (lt - c.lnB) * M.min(1, dt * 4);
    const hlx = cy * cdx - sy * cdz, hlz = sy * cdx + cy * cdz, hl = M.hypot(hlx, hlz) || 1, lxv = -hlx / hl * c.lnB, lzv = -hlz / hl * c.lnB; a.pose.setLean(lxv, lzv);
    // lokale Wunschrichtung, relativ zur geneigten Gesichtsachse
    let lx = cy * Dx - sy * Dz, lz = sy * Dx + cy * Dz, ly = Dy; { const th = M.hypot(lxv, lzv); if (th > 1e-4) { const ax = lzv / th, az = -lxv / th, cs = M.cos(th), sn = M.sin(th), dd = ax * lx + az * lz, cx_ = -(az * ly), cy_ = az * lx - ax * lz, cz_ = ax * ly; // v*cos - (a x v)*sin + a(a.v)(1-cos)
        lx = lx * cs - cx_ * sn + ax * dd * (1 - cs); ly = ly * cs - cy_ * sn; lz = lz * cs - cz_ * sn + az * dd * (1 - cs); } }
    const yawR = M.atan2(lx, lz), pitR = M.asin(clamp(ly, -1, 1)), hyT = sleeping ? 0 : clamp(yawR * .75, -.8, .8), hpT = sleeping ? -.08 : clamp(pitR * .7, -.3, .55) + P0.hp + (st === 'pet' ? M.sin(t * 7) * .1 : 0), hrT = ex === 'curious' ? .22 * M.sin(c.ph * 7 + M.floor(t * .35)) : ex === 'sad' ? -.08 : 0;
    const kk = M.min(1, dt * 6); c.hy += (hyT - c.hy) * kk; c.hp += (hpT - c.hp) * kk; c.hr += (hrT - c.hr) * M.min(1, dt * 4);
    { let q = qm(qAx(1, -c.hp), qAx(0, c.hy)); q = qm(q, qAx(2, c.hr)); const q1 = [0, 0, 0, 1], sc = (w) => { const an = M.acos(clamp(q[3], -1, 1)) * 2 * w, s0 = M.sin(M.acos(clamp(q[3], -1, 1))) || 1e-6, ax = q[0] / s0, ay = q[1] / s0, az = q[2] / s0, h = an / 2, s = M.sin(h); return [ax * s, ay * s, az * s, M.cos(h)]; };
      void q1; const A = sc(.58), B = sc(.42); a.pose.setExtra(3, A[0], A[1], A[2], A[3]); a.pose.setExtra(2, B[0], B[1], B[2], B[3]); }
    // Lider / Form
    let shape = 0, blinkK = c.bl > 0 ? 1 : 0, cyc = t * .9 + c.ph; const cheerish = st === 'cheer' || st === 'giggle' || st === 'play' || c.sub === 'bounce' || c.sub === 'wiggle';
    if (sleeping) shape = 5; else if (ex === 'love') shape = (st === 'pet' || st === 'cuddle') && (t * .55 + c.ph) % 1 > .8 ? 4 : 1; else if (ex === 'dizzy') shape = 3; else if (ex === 'proud') shape = M.sin(t * 5 + c.ph) > .35 ? 4 : 2; else if (ex === 'happy' && cheerish && (t * .8 + c.ph) % 1 > .6) shape = 4;
    const tgt = { lu: P0.lu, ll: P0.ll, tilt: P0.tilt, ps: P0.ps, ia: P0.ia, bl: P0.bl }; if (ex === 'sleepy' && st !== 'sleep') tgt.lu = clamp(.5 - (c.sleepy || 0) * .0, .3, .5); if (blinkK && shape !== 5 && shape !== 4) { tgt.lu = .54; tgt.ll = .54; }
    if (sleeping) { tgt.lu = .54; tgt.ll = .54; tgt.bl = .6; } fp.lu += (tgt.lu - fp.lu) * M.min(1, dt * (blinkK ? 40 : 14)); fp.ll += (tgt.ll - fp.ll) * M.min(1, dt * (blinkK ? 40 : 14)); for (const kx of ['tilt', 'ps', 'ia', 'bl']) fp[kx] += (tgt[kx] - fp[kx]) * k;
    fp.tear += ((ex === 'sad' ? 1 : 0) - fp.tear) * M.min(1, dt * (ex === 'sad' ? .7 : 3));
    // Pupillen: Rest-Blick nach dem Kopf (Parallelblick, Sakkaden)
    const sac = ex === 'sleepy' ? 0 : M.sin(t * 1.3 + c.ph * 5) * .04, ptx = clamp(yawR - c.hy, -.62, .62) + sac, pty = clamp(pitR - c.hp + P0.ly, -.5, .5); fp.lx += (ptx - fp.lx) * M.min(1, dt * 14); fp.ly += (pty - fp.ly) * M.min(1, dt * 14);
    const key = [shape, fp.lu.toFixed(2), fp.ll.toFixed(2), fp.tilt.toFixed(2), fp.ps.toFixed(2), fp.ia.toFixed(2), fp.bl.toFixed(1), fp.tear.toFixed(1), fp.lx.toFixed(2), fp.ly.toFixed(2), shape === 1 || shape === 2 || shape === 3 ? (t * 12) | 0 : 0].join(',');
    if (key !== c.fkey) { c.fkey = key; F.build({ shape, lu: fp.lu, ll: fp.ll, tilt: fp.tilt, ps: fp.ps, ia: fp.ia, blush: fp.bl, tear: fp.tear > .15 ? fp.tear : 0, look: [fp.lx, fp.ly], t, par: 1 }); }
    c.emoCode = EXI(ex); void cyc;
  }
  function killCreature(c) { Object.keys(c.parts).forEach(k => c.parts[k].remove()); if (c.rock) c.rock.remove(); c.rock = null; c.dead = true; }
  function saveTrust() { const o = trustStore.get(); C3.cr.forEach(c => { o[c.id] = +c.trust.toFixed(3); }); trustStore.set(o); }
  function spawn3() {
    if (!C3.cr.length) { const k0 = LODK; lodInit(); if (LODK !== k0) C3.meshes = {}; }
    const n = wantN3(); readWorld(true); while (C3.cr.length > n) killCreature(C3.cr.pop()); const R = roster(C3.seed);
    while (C3.cr.length < n) { const i = C3.cr.length, k = R[i].kind; const c = makeCreature(k, i, R[i].pi); const p = anySpot3(k === 'moth' ? .6 : 0) || [0, .3]; c.x = p[0]; c.z = p[1]; c.u = coarse() ? 1.25 : 1.45; c.st = 'pop'; c.t = .5 + i * .35; C3.cr.push(c); }
  }
  function despawn3() { if (C3.tag && C3.tag.parentNode) C3.tag.parentNode.removeChild(C3.tag); C3.tag = null; C3.cr.forEach(killCreature); C3.cr.length = 0; C3.hearts.forEach(h => h.a.remove()); C3.hearts.length = 0; C3.zs.forEach(z => z.remove()); C3.zs.length = 0; C3.snacks.forEach(s => s.a.remove()); C3.snacks.length = 0; if (C3.drv) { C3.drv.remove(); C3.drv = null; } if (C3.btn && C3.btn.parentNode) C3.btn.parentNode.removeChild(C3.btn); C3.btn = null; if (C3.sd) sdEnd(); if (C3.prev) { C3.prev.remove(); C3.ring.remove(); C3.prev = C3.ring = null; } if (C3.ghost && C3.ghost.parentNode) C3.ghost.parentNode.removeChild(C3.ghost); C3.ghost = null; C3.on = false; const t = document.querySelector('.table'); if (t && C3.hover) t.style.cursor = ''; C3.hover = ''; }

  // ---- Effekte (Herzen, Funken, Toene)
  function heart(x, y, z, big) { const w = W3(); let h = C3.hearts.find(q => q.life <= 0); if (!h) { if (C3.hearts.length >= 28) return; h = { a: w.addActor({ mesh: heartMesh(), pos: [0, 0, 0], visible: false, layer: 'fg' }), life: 0 }; C3.hearts.push(h); } h.life = h.max = big ? 1.9 : 1.5; h.x = x + rnd(-.24, .24); h.y = y; h.z = z + .06; h.s = (big ? 3.6 : 2.6) * rnd(.85, 1.15); h.vx = rnd(-.18, .18); h.vz = -rnd(.35, .6); h.ph = rnd(0, 6); }
  function sfx(n, c, o) { try { const A = RB.Audio; if (A && A.play) A.play(n, Object.assign({ intensity: rnd(.2, .8), pan: c ? clamp(c.x / 5, -.8, .8) : 0 }, o || {})); } catch (e) { /* ignore */ } }
  function spark3(c, n, col, y) { const w = W3(); if (w.burst) w.burst(c.x, (y == null ? .35 : y) + c.y, c.z + .05, n, col || [1, .85, .45], .5, .035, .9, false); }
  const voice = c => c.kind === 'moth' ? 'critter_chirp' : c.kind === 'turtle' ? 'critter_blub' : c.kind === 'cat' ? 'critter_mew' : c.kind === 'dog' ? 'critter_yip' : 'critter_squeak';
  function say(c, n) { sfx(n || voice(c), c, c.kind === 'turtle' ? { intensity: .2 } : null); }
  function bump(c, v) { c.sqv += v; }
  function hop3(c, v) { if (c.y < .03) { c.vy = (v || 2.4); bump(c, 2.5); clipPlay(c, 'Jump', { loop: false, dur: .7, speed: .65, force: true }); } }
  // Animations-Clips (optionaler Hook c.play(name,{loop,speed,blend}) fuer skinned glTF-Wesen; Prozedural-Meshes ignorieren ihn)
  const CLIPS = { idle: ['Idle', 1], stare: ['Idle', 1], cuddle: ['Idle', .5], sleep: ['Idle', .25], walk: ['Walk', 1], follow: ['Walk', 1], curs: ['Walk', 1], orbit: ['Walk', 1], tocuddle: ['Walk', 1], shoo: ['Walk', 1.8], eatgo: ['Walk', 1.3], toygo: ['Walk', 1.3], hidego: ['Walk', 1.9], play: ['Walk', 1.7], fleeplay: ['Walk', 1.7], held: ['Walk', 2.1], hop: ['Jump', 1], fly: ['Jump', 1], pop: ['Jump', 1], cheer: ['Dance', 1], happy: ['Dance', .8], giggle: ['Dance', 1.5], pet: ['Yes', .6], notice: ['Yes', 1.4], sniffo: ['Yes', 1.2], sad: ['No', .5], shy: ['No', 1], dizzy: ['No', 1.6], eat: ['Bite_Front', 1], toyplay: ['HitRecieve', 1], hide: ['HitRecieve', .3], tumble: ['Death', 1.2], toysit: ['Idle', .7] };
  function clipPlay(c, n, o) { if (typeof c.play !== 'function') return; o = o || {}; const k = n + (o.loop === false ? '!' : ''); if (c.clipK === k && o.force !== true) return; c.clipK = k; c.clip = n; try { c.play(n, { loop: o.loop !== false, speed: o.speed || 1, blend: o.blend == null ? .18 : o.blend }); } catch (e) { /* ignore */ } if (o.loop === false) c.clipRev = o.dur || .8; }
  function clipSt(c) { const k = CLIPS[c.st] || CLIPS.idle; clipPlay(c, k[0], { speed: k[1] }); }
  function setSt(c, s, t) { c.st = s; c.t = t == null ? 0 : t; c.sub = ''; c.subT = 0; c.call = 0; if (s !== 'sleep') c.zz = 0; if (typeof c.play === 'function') clipSt(c); }
  function wake(c) { c.napT = 0; if (c.st === 'sleep') { setSt(c, 'idle', 1.2); c.sub = 'yawn'; c.subT = 1.4; c.partner = null; c.sleepAfter = 0; } c.sleepy = 0; }
  function wakeAll() { C3.lastAct = nowMs(); C3.cr.forEach(wake); }

  // ---- Interaktion (Pointer)
  function blockedAt(x, y, c) { try { const el = document.elementFromPoint(x, y); if (!(el && el.closest && el.closest(BLOCK))) return false;
    // Vordergrund-Ebene: ein Wesen, das ueber einer Karte gezeichnet wird, darf getroffen werden - ausser bei Entscheidungen / Ziehen (dann gewinnt immer die Karte)
    if (c && C3.fg && !C3.deciding && !deciding() && !el.closest(HARDBLOCK)) return false; return true; } catch (e) { return false; } }
  function paused() { const S = S_(); return !!((S && (S.drag || (S.pd && S.pd.started))) || document.body.classList.contains('dragging') || C3.over || document.hidden); }
  function pickAt(x, y) { const w = W3(); C3.pq.x = x; C3.pq.y = y; if (!w || !C3.on) return null; const a = w.pickActor(x, y); if (!a) return null; return C3.cr.find(c => c.body === a) || null; }
  function gp(x, y, h) { const g = W3().pickGround(x, y, null, h || 0); return { x: g.x, y: g.y, z: g.z }; }
  const tbl2 = () => document.querySelector('.table');
  function stopTouch(ev) { if (C3.press && ev.cancelable) ev.preventDefault(); }
  function onDown3(e) {
    if (C3.on) C3.p2 = { x: e.clientX, y: e.clientY, t: nowMs() }; if (!C3.on || e.button > 0 || paused()) return; try { if (C3.ext.down && C3.ext.down(e)) return; } catch (er) { C3.err = String(er && er.stack || er); } const c = pickAt(e.clientX, e.clientY); if (!c) { trackTap(e); return; }
    C3.lastAct = nowMs(); wake(c); const g = gp(e.clientX, e.clientY, 0); C3.press = { c, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: nowMs(), moved: false, pet: false, hist: [{ x: g.x, z: g.z, t: nowMs() }], type: e.pointerType, cur: g, sv: 0, lx: e.clientX, ly: e.clientY }; c.hold = C3.press;
    if (e.pointerType === 'touch') document.addEventListener('touchmove', stopTouch, { passive: false });
  }
  function callTo(g, local) { // alle Wesen rufen: sie kommen angerannt (gestaffelt)
    let n = 0; C3.cr.forEach((c, i) => { if (c.ps < .5 || c.st === 'held' || c.st === 'fly' || c.st === 'hide' || c.st === 'hidego' || c.st === 'pet' || c.st === 'pop' || c.st === 'eat') return; wake(c); c.partner = null; const p = spotNear(g.x, g.z, .3 + n * .32, .75 + n * .35, hhOf(c), true) || [g.x, g.z]; c.tx = p[0]; c.tz = p[1]; setSt(c, 'walk', 9); c.call = 1; c.greet = 1; c.callD = n * .16 + .12; if (n === 0) zUp(c, '!'); n++; });
    if (n) sfx('critter_notice', null, { intensity: .35 }); return n;
  }
  function trackTap(e) { // Doppel-Klick/-Tipp auf freien Tisch -> Wesen rufen
    if (blockedAt(e.clientX, e.clientY)) return; const t = nowMs(); if (t - C3.tapAt < 520 && M.hypot(e.clientX - C3.tapX, e.clientY - C3.tapY) < 30) { C3.tapAt = 0; C3.lastAct = t; const g = gp(e.clientX, e.clientY, 0); callTo(g, true); const n = nrm(g.x, g.z); emitLocal({ t: 'call', x: n[0], y: n[1] }); } else { C3.tapAt = t; C3.tapX = e.clientX; C3.tapY = e.clientY; }
  }
  const petTop = c => c.y + (c.kind === 'turtle' ? .42 : c.kind === 'moth' ? .52 : .62 * c.u / 1.45 + .02);
  const nrm = (x, z) => { const B = C3.bnd; return B ? [+((x - B.x0) / (B.x1 - B.x0)).toFixed(3), +((z - B.z0) / (B.z1 - B.z0)).toFixed(3)] : [.5, .5]; };
  const dnrm = (nx, ny) => { const B = C3.bnd; return B ? [B.x0 + nx * (B.x1 - B.x0), B.z0 + ny * (B.z1 - B.z0)] : [0, 0]; };
  // Lokale Interaktion melden: 'solo' -> alte Peer-Ereignisse (onLocalEvent, Sicht des lokalen Spielers); 'guest' -> Intent (Tischkoordinaten aus Sicht des Hosts) fuer onIntent; 'host' -> nichts (Zustand reist per snapshot())
  function emitLocal(ev) {
    if (C3.remote) return; if (C3.role === 'solo') C3.listeners.slice().forEach(cb => { try { cb(ev); } catch (e) { /* ignore */ } });
    if (C3.role === 'guest') { const it = Object.assign({}, ev); if (it.x != null) { it.x = +(1 - it.x).toFixed(3); it.y = +(1 - it.y).toFixed(3); } if (it.vx != null) { it.vx = -it.vx; it.vy = -it.vy; } it.n = ++C3.seq; C3.intentCbs.slice().forEach(cb => { try { cb(it); } catch (e) { /* ignore */ } }); }
  }
  function onMove3(e) {
    if (!C3.on) return; const P = C3.press, t = nowMs(); C3.p2 = { x: e.clientX, y: e.clientY, t };
    if (e.pointerType !== 'touch') { const pm = C3.pm; if (pm && t > pm.t) C3.ptrSpd = lerp(C3.ptrSpd || 0, M.hypot(e.clientX - pm.x, e.clientY - pm.y) / (t - pm.t) * 1000, .35); C3.pm = { x: e.clientX, y: e.clientY, t }; C3.ptr = gp(e.clientX, e.clientY, 0); C3.ptrAt = t; }
    if (P && (e.pointerId === P.id || e.pointerType === 'mouse')) {
      const c = P.c, dist = M.hypot(e.clientX - P.x0, e.clientY - P.y0); P.cur = gp(e.clientX, e.clientY, 0);
      if (!P.moved && !P.pet && dist > 9) { const el = t - P.t0; if (dist / M.max(el, 60) < .45 && c.st !== 'held') startPet(c, P); else { P.moved = true; startHeld(c); } } // langsames Streichen = Streicheln, schnelles Ziehen = Hochheben
      if (P.pet) { const d = M.hypot(e.clientX - P.lx, e.clientY - P.ly); P.sv = M.min(1, (P.sv || 0) + d / 150); const w = W3(); w.project(c.x, .3, c.z, _p); w.project(c.x + 1, .3, c.z, _q); const pxu = M.abs(_q.x - _p.x) || 100; if (M.hypot(e.clientX - _p.x, e.clientY - _p.y) > .3 * c.u * pxu * 2.4) { P.moved = true; P.pet = false; startHeld(c); } }
      P.lx = e.clientX; P.ly = e.clientY;
      if (c.st === 'held') { const g = gp(e.clientX, e.clientY, 0); P.hist.push({ x: g.x, z: g.z, t }); if (P.hist.length > 6) P.hist.shift(); if (C3.role === 'guest' && t - (P.sentAt || 0) > 66) { P.sentAt = t; const n = nrm(g.x, g.z); emitLocal({ t: 'cdrag', id: c.id, x: n[0], y: n[1] }); } }
      return;
    }
    if (e.pointerType === 'touch' || paused()) return; if (t - C3.hoverAt < 70) return; C3.hoverAt = t; const c = pickAt(e.clientX, e.clientY), cur = c ? 'grab' : ''; if (c) { C3.tagC = c; C3.tagUntil = t + 1500; } if (C3.hover !== cur && tbl2()) { C3.hover = cur; tbl2().style.cursor = cur; }
    if (c && c.trust > .3 && t - (c.greetAt || 0) > 6000) { c.greetAt = t; heart(c.x, .55, c.z); }
  }
  function onUp3(e) { const P = C3.press; if (!P || (e.pointerId !== P.id && e.pointerType !== 'mouse')) return; endPress(false); }
  function startPet(c, P) { P.pet = true; setSt(c, 'pet', 0); c.pet = 0; c.petT = 0; c.hT = 0; c.petEm = 0; say(c); heart(c.x, petTop(c), c.z); C3.lastAct = nowMs(); }
  function petBurst(c) { for (let i = 0; i < 7; i++) heart(c.x + rnd(-.2, .2), petTop(c) + rnd(-.05, .22), c.z, i < 3); spark3(c, 16, [1, .62, .85], .5); sfx('critter_love', c, { intensity: .6 }); hop3(c, 2.2); say(c); }
  function petRemote(c) { const now = nowMs(); if (c.st === 'held' || c.st === 'fly' || c.st === 'hide' || c.st === 'hidego') return; if (c.st !== 'pet') { setSt(c, 'pet', 0); c.pet = 0; c.petT = 0; c.hT = 0; c.petEm = 9; say(c); } c.petUntil = now + 1900; c.farT = 2.6; wake(c); }
  function startHeld(c) { C3.press.pet = false; setSt(c, 'held', 0); c.partner = null; say(c, 'critter_squeak'); bump(c, 2); c.vy = 0; c.vx = c.vz = 0; c.dizzy = 0; if (c.rock) hideRock(c, false); }
  function endPress(abort) {
    const P = C3.press; if (!P) return; const c = P.c; C3.press = null; c.hold = null; document.removeEventListener('touchmove', stopTouch); C3.lastAct = nowMs(); const dt = nowMs() - P.t0; C3.swallow = nowMs() + 450;
    if (c.st === 'held') { // sanft werfen
      const h = P.hist, a = h[0], b = h[h.length - 1], dtt = M.max(.03, (b.t - a.t) / 1000); let vx = (b.x - a.x) / dtt, vz = (b.z - a.z) / dtt; const sp = M.hypot(vx, vz), cap = 5; if (sp > cap) { vx *= cap / sp; vz *= cap / sp; } if (nowMs() - b.t > 90) { vx *= .15; vz *= .15; }
      c.vx = vx * .65; c.vz = vz * .65; c.vy = .9 + M.min(2, sp * .2); setSt(c, 'fly', 0); c.thrown = M.min(sp, 4); c.spinV = clamp(vx * .6, -6, 6); say(c, 'critter_whirr'); const B = C3.bnd; if (B) emitLocal({ t: 'throw', id: c.id, vx: +(c.vx / (B.x1 - B.x0)).toFixed(3), vy: +(c.vz / (B.z1 - B.z0)).toFixed(3) }); return;
    }
    if (c.st === 'pet') { setSt(c, 'happy', 1.2); petBurst(c); return; }
    if (!abort && dt < 380) tap3(c);
  }
  function tap3(c) {
    const t = nowMs(); C3.tagC = c; C3.tagUntil = t + 2200; c.taps = c.taps.filter(q => t - q < 2200); c.taps.push(t); c.trust = M.min(1, c.trust + .03); wake(c); const n = nrm(c.x, c.z); emitLocal({ t: 'tap', id: c.id });
    if (c.kind === 'turtle') { setSt(c, 'shy', 2.4); say(c); sfx('critter_thud', c, { intensity: .3 }); heart(c.x, .4, c.z); return; }
    say(c); hop3(c, c.kind === 'moth' ? 1.4 : 2.6); spark3(c, 6, [1, .8, .9], .3); heart(c.x, .55, c.z); heart(c.x + .1, .5, c.z); void n;
    if (c.taps.length >= 3) { c.taps = []; setSt(c, 'giggle', 2.2); c.spinV = 12; heart(c.x, .7, c.z, true); zUp(c, '\u266a'); } else if (c.st === 'idle') { c.sub = 'happy'; c.subT = .8; }
  }
  function petTick(c, dt) {
    const P = c.hold; c.pet += dt; c.trust = M.min(1, c.trust + dt * .04); c.petT -= dt; c.hT -= dt; c.petEm -= dt; let sv = 0; if (P) { sv = P.sv || 0; P.sv = sv * M.max(0, 1 - dt * 2.2); }
    if (c.hT <= 0) { c.hT = (.46 - .3 * sv) * rnd(.8, 1.2); heart(c.x + rnd(-.12, .12), petTop(c) + rnd(0, .08), c.z, M.random() < .15); if (M.random() < .5) spark3(c, 2, [1, .65, .85], .5); }
    if (c.petT <= 0) { c.petT = c.kind === 'turtle' ? .9 : .6; sfx(c.kind === 'moth' ? 'critter_chirp' : 'critter_purr', c, { intensity: .4 + sv * .3, pitch: c.kind === 'turtle' ? .7 : 1 + c.idx * .12 }); }
    if (c.petEm <= 0 && P) { c.petEm = 1.3; const n = nrm(c.x, c.z); emitLocal({ t: 'pet', id: c.id, x: n[0], y: n[1] }); }
  }
  // Klick auf ein Wesen darf nicht zusaetzlich auf dem Battlefield darunter wirken (nur direkt nach einer Wesen-Interaktion)
  document.addEventListener('click', e => { if (C3.on && nowMs() < C3.swallow) { const c = pickAt(e.clientX, e.clientY); if (c) { e.stopPropagation(); e.preventDefault(); C3.swallow = 0; } } }, true);
  document.addEventListener('pointerdown', onDown3, true); document.addEventListener('pointermove', onMove3, { passive: true, capture: true }); document.addEventListener('pointerup', onUp3, true); document.addEventListener('pointercancel', onUp3, true);

  // ---- Snacks: ziehbare Ablage (Plaetzchen, Beere, Stern) + Doppeltipp auf freien Tisch
  function dropSnackAt(x, y, kind) { const t = nowMs(); if (!C3.on || paused() || t - C3.snackAt < 500) return false; const g = gp(x, y, 0); readWorld(true); if (!free(g.x, g.z, 0, .12, 1)) return false; placeSnack(g.x, g.z, kind); return true; }
  const SNACK_CSS = '.rb-snacktray{position:fixed;left:8px;top:300px;z-index:30;display:flex;flex-direction:column;align-items:center;gap:5px;padding:6px 5px 5px;border-radius:18px;background:rgba(40,28,20,.74);border:1px solid rgba(255,225,160,.42);touch-action:none;user-select:none;-webkit-user-select:none;opacity:.78;transition:opacity .2s}.rb-snacktray:hover{opacity:1}.rb-snacktray small{font:600 9px/1 system-ui,sans-serif;color:#ffe3a8;letter-spacing:.06em;text-transform:uppercase}'
    + '.rb-snack,.rb-sn-ghost{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,225,160,.5);background:rgba(255,240,200,.14);padding:0;position:relative;touch-action:none}.rb-snack{cursor:grab}.rb-snack:hover,.rb-snack:focus-visible{background:rgba(255,240,200,.3);transform:scale(1.08)}.rb-snack i,.rb-sn-ghost i{position:absolute;inset:6px;border-radius:50%;pointer-events:none}'
    + '[data-critter-snack=cookie] i{background:radial-gradient(circle at 34% 30%,#efc07a,#bd8340);box-shadow:inset -2px -2px 0 #7a4c22,inset 3px 3px 0 -1px #5b3517}[data-critter-snack=berry] i{background:radial-gradient(circle at 34% 30%,#ff8fa0,#d92b4a 70%);box-shadow:inset -2px -2px 0 #8f1630,0 -4px 0 -2px #5cc15a}[data-critter-snack=star] i{inset:4px;border-radius:0;background:linear-gradient(#ffe88a,#ffc933);clip-path:polygon(50% 0,62% 36%,100% 38%,70% 60%,80% 100%,50% 76%,20% 100%,30% 60%,0 38%,38% 36%)}'
    + '.rb-sn-ghost{position:fixed;z-index:9999;pointer-events:none;transform:translate(-50%,-50%) scale(1.15);box-shadow:0 6px 14px rgba(0,0,0,.4);display:none}.rb-sn-ghost.bad{filter:grayscale(1);opacity:.55}.rb-sn-ghost.bad::after{content:"";position:absolute;left:50%;top:-4px;bottom:-4px;width:3px;margin-left:-1px;background:#e55;transform:rotate(45deg)}'
    + '.rb-snacktray.h{flex-direction:row;padding:4px 8px;gap:6px}.rb-snacktray.h small{display:none}@media (pointer:coarse){.rb-snack,.rb-sn-ghost{width:38px;height:38px}}';
  function snackButton() {
    if (!document.getElementById('rb-snack-css')) { const st = document.createElement('style'); st.id = 'rb-snack-css'; st.textContent = SNACK_CSS; document.head.appendChild(st); }
    if (C3.ext.tray) return C3.ext.tray();
    if (!C3.btn || !C3.btn.isConnected) {
      const tr = document.createElement('div'); tr.className = 'rb-snacktray'; tr.title = 'Drag a snack onto the table'; const lb = document.createElement('small'); lb.textContent = 'Snacks'; tr.appendChild(lb);
      ['cookie', 'berry', 'star'].forEach(k => { const b = document.createElement('button'); b.type = 'button'; b.className = 'rb-snack'; b.setAttribute('data-critter-snack', k); b.setAttribute('aria-label', 'Snack: ' + k + ' (drag onto the table, or click)'); b.appendChild(document.createElement('i'));
        b.addEventListener('pointerdown', e => trayDown(e, k)); b.addEventListener('click', ev => { ev.stopPropagation(); if (nowMs() - (C3.sdAt || 0) < 700) return; dropSnack(k); }); tr.appendChild(b); });
      document.body.appendChild(tr); C3.btn = tr;
    }
    C3.btn.style.display = C3.over ? 'none' : ''; placeTray();
  }
  // Ablage dort platzieren, wo sie kein Spielelement (Karte/Button/Stapel) ueberdeckt; bleibt, solange sie frei steht
  function placeTray() {
    const t = C3.btn; if (!t || C3.over) return; const co = coarse(), now = nowMs(); t.classList.toggle('h', co); if (now - (C3.trayAt || 0) < 1200) return; C3.trayAt = now;
    const w = t.offsetWidth, h = t.offsetHeight, vw = innerWidth, vh = innerHeight; if (!w) return; const R_ = []; document.querySelectorAll(AVOID3).forEach(e => { if (e.closest('.rb-snacktray')) return; const r = e.getBoundingClientRect(); if (r.width > 3 && r.height > 3) R_.push([r.left - 3, r.top - 3, r.right + 3, r.bottom + 3]); });
    const hit = p => { const r = [p[0], p[1], p[0] + w, p[1] + h]; if (r[0] < 2 || r[1] < 50 || r[2] > vw - 2 || r[3] > vh - 2) return true; return R_.some(q => r[2] > q[0] && r[0] < q[2] && r[3] > q[1] && r[1] < q[3]); };
    const cur = t._pos || [NaN, NaN]; if (t._pos && !hit(cur)) return;
    const cands = co ? [[8, vh - h - 8], [8, vh * .62], [8, vh * .4], [vw - w - 8, vh * .5], [vw * .3, vh - h - 3], [vw - w - 8, 60]] : [[12, vh - h - 14], [12, vh * .66], [12, vh * .45], [vw - w - 12, vh * .5], [150, vh - h - 8]];
    let best = null; for (let i = 0; i < cands.length && !best; i++) if (!hit(cands[i])) best = cands[i];
    for (let y = vh - h - 4; !best && y >= 50; y -= 16) for (let x = vw - w - 4; !best && x >= 2; x -= 16) if (!hit([x, y])) best = [x, y];   // no preferred spot free: any free spot
    t.style.visibility = best ? '' : 'hidden'; if (!best) return;   // never sit on a control
    t._pos = [Math.round(best[0]), Math.round(best[1])]; t.style.left = '0px'; t.style.top = '0px'; t.style.bottom = 'auto'; t.style.translate = t._pos[0] + 'px ' + t._pos[1] + 'px';   // translate: moving it is not a layout shift
  }
  function sdGhost(on, kind, x, y, bad) { let g = C3.ghost; if (!g || !g.isConnected) { g = C3.ghost = document.createElement('div'); g.className = 'rb-sn-ghost'; g.appendChild(document.createElement('i')); document.body.appendChild(g); } if (!on) { g.style.display = 'none'; return; } g.setAttribute('data-critter-snack', kind); g.style.display = 'block'; g.style.left = x + 'px'; g.style.top = y + 'px'; g.className = 'rb-sn-ghost' + (bad ? ' bad' : ''); }
  function sdEnd() { document.removeEventListener('pointermove', trayMove, true); document.removeEventListener('pointerup', trayUp, true); document.removeEventListener('pointercancel', trayCancel, true); C3.sd = null; sdGhost(false); if (C3.prev) { C3.prev.visible = false; C3.ring.visible = false; } }
  function trayDown(e, kind) { if (!C3.on || (e.button != null && e.button > 0) || C3.sd) return; if (e.cancelable) e.preventDefault(); C3.sd = { id: e.pointerId, kind, x0: e.clientX, y0: e.clientY, moved: false, g: null, ok: false }; C3.lastAct = nowMs(); document.addEventListener('pointermove', trayMove, true); document.addEventListener('pointerup', trayUp, true); document.addEventListener('pointercancel', trayCancel, true); }
  function trayMove(e) {
    const D = C3.sd; if (!D || (e.pointerId !== D.id && e.pointerType !== 'mouse')) return; if (!D.moved && M.hypot(e.clientX - D.x0, e.clientY - D.y0) > 7) { D.moved = true; readWorld(true); } if (!D.moved) return; if (e.cancelable) e.preventDefault();
    const px = e.clientX, py = e.clientY - (e.pointerType === 'touch' ? 46 : 0); D.sx = e.clientX; D.sy = e.clientY; D.g = gp(px, py, 0); D.ok = !!(!paused() && !blockedAt(px, py) && free(D.g.x, D.g.z, 0, .12, 1)); sdGhost(D.ok ? false : true, D.kind, e.clientX, e.clientY - (e.pointerType === 'touch' ? 30 : 0), !D.ok);
  }
  function trayUp(e) { const D = C3.sd; if (!D || (e.pointerId !== D.id && e.pointerType !== 'mouse')) return; C3.sdAt = nowMs(); if (D.moved) { if (D.ok && D.g) placeSnack(D.g.x, D.g.z, D.kind); else sfx('critter_sad', null, { intensity: .2 }); } else dropSnack(D.kind); sdEnd(); if (C3.ext.trayDone) C3.ext.trayDone(); }
  function trayCancel() { if (C3.sd) { C3.sdAt = nowMs(); sdEnd(); } }
  function sdStep(t) { // Vorschau am Zeiger
    const D = C3.sd, w = W3(); if (!D || !D.moved || !D.ok || !D.g) { if (C3.prev) { C3.prev.visible = false; C3.ring.visible = false; } return; }
    if (!C3.prev) { C3.prev = w.addActor({ mesh: snackMesh(D.kind), pos: [0, 0, 0], visible: false }); C3.ring = w.addActor({ mesh: ringMesh(), pos: [0, 0, 0], visible: false }); } C3.prev.mesh = snackMesh(D.kind);
    C3.prev.visible = C3.ring.visible = true; C3.prev.pos[0] = C3.ring.pos[0] = D.g.x; C3.prev.pos[2] = C3.ring.pos[2] = D.g.z; C3.prev.pos[1] = .2 + M.sin(t * 6) * .03; C3.prev.yaw = t * 1.5; C3.ring.yaw = -t; const k = 1 + M.sin(t * 5) * .06; C3.ring.scl[0] = C3.ring.scl[2] = k; C3.prev.scl[0] = C3.prev.scl[1] = C3.prev.scl[2] = 1.25;
  }
  function dropSnack(kind) {
    if (!C3.on) return; readWorld(true); const c = C3.cr.filter(q => q.kind !== 'moth')[0] || C3.cr[0]; let p = c ? spotNear(c.x, c.z, .7, 1.8, 0) : null; p = p || anySpot3(0); if (p) placeSnack(p[0], p[1], kind);
  }
  const NOTICE_X = { held: 1, fly: 1, sad: 1, hide: 1, hidego: 1, eat: 1, eatgo: 1, notice: 1, pet: 1 };
  function placeSnack(x, z, kind) {
    const w = W3(); kind = SNK[kind] ? kind : 'cookie'; C3.snackAt = nowMs(); C3.lastAct = nowMs(); while (C3.snacks.length >= 4) C3.snacks.shift().a.remove();
    const s = { id: ++C3.snId, pred: C3.role === 'guest' && !C3.remote ? nowMs() : 0, x, z, y: .9, vy: 0, bites: 3, k: kind, a: w.addActor({ mesh: snackMesh(kind), pos: [x, .9, z], scl: [1, 1, 1], visible: true }), life: 40, taken: [] }; C3.snacks.push(s);
    if (C3.role !== 'guest') C3.cr.forEach(wake); sfx('critter_thud', null, { intensity: .2 }); const n = nrm(x, z); if (!C3.remote) emitLocal({ t: 'snack', x: n[0], y: n[1], k: kind }); if (C3.role === 'guest') return s;
    const ranked = C3.cr.filter(c => !NOTICE_X[c.st]).sort((a, b) => M.hypot(a.x - x, a.z - z) - M.hypot(b.x - x, b.z - z));
    ranked.forEach((c, i) => { if (i < 2) { c.snack = s; s.taken.push(c); setSt(c, 'notice', .45 + i * .22 + M.min(.3, M.hypot(c.x - x, c.z - z) * .08)); c.nd = 0; } else if (c.st === 'idle' || c.st === 'walk') { setSt(c, 'stare', 1.6); c.tx = x; c.tz = z; } });
    return s;
  }
  function snackStep(dt) {
    for (let i = C3.snacks.length - 1; i >= 0; i--) { const s = C3.snacks[i]; s.vy -= 9 * dt; s.y += s.vy * dt; if (s.y < 0) { s.y = 0; s.vy *= -.3; if (M.abs(s.vy) < .3) s.vy = 0; } if (C3.role !== 'guest') s.life -= dt; s.a.pos[0] = s.x; s.a.pos[1] = s.y; s.a.pos[2] = s.z; const k = s.bites / 3 * .7 + .3; s.a.scl[0] = s.a.scl[1] = s.a.scl[2] = 1.55 * (s.bites <= 0 ? 0 : k) * (s.life < 2 ? s.life / 2 : 1);
      if (s.life <= 0 || s.bites <= 0) { s.a.remove(); C3.snacks.splice(i, 1); C3.cr.forEach(c => { if (c.snack === s) c.snack = null; }); } }
  }

  // ---- Synchronisation (Presence/Net): kompakte Ereignisse, normierte Tischkoordinaten 0..1 aus Sicht des lokalen Spielers
  function seed(n) { n = ((parseInt(n, 10) || 0) >>> 0) || 1; if (n === C3.seed) return n; C3.seed = n; ls.set('rb.critters.seed', String(n)); if (C3.on) { C3.cr.forEach(killCreature); C3.cr.length = 0; C3.snacks.forEach(q => q.a.remove()); C3.snacks.length = 0; spawn3(); } return n; }
  function onLocalEvent(cb) { if (typeof cb === 'function' && C3.listeners.indexOf(cb) < 0) C3.listeners.push(cb); return () => { const i = C3.listeners.indexOf(cb); if (i >= 0) C3.listeners.splice(i, 1); }; }
  function applyRemote(ev) {
    if (!ev || typeof ev !== 'object' || !C3.on) return false; readWorld(); C3.remote = 1; let ok = false;
    try {
      const c = ev.id ? C3.cr.find(q => q.id === ev.id) : null, B = C3.bnd;
      if (ev.t === 'tap' && c) { tap3(c); ok = true; }
      else if (ev.t === 'pet' && c) { petRemote(c); ok = true; }
      else if (ev.t === 'throw' && c && B && c.st !== 'held') { const vx = -(+ev.vx || 0) * (B.x1 - B.x0), vz = -(+ev.vy || 0) * (B.z1 - B.z0); wake(c); c.vx = vx; c.vz = vz; c.vy = .9 + M.min(2, M.hypot(vx, vz) * .2); setSt(c, 'fly', 0); c.thrown = M.min(4, M.hypot(vx, vz)); c.spinV = clamp(vx * .6, -6, 6); say(c, 'critter_whirr'); ok = true; }
      else if (ev.t === 'call' && B) { const q = dnrm(1 - (+ev.x || 0), 1 - (+ev.y || 0)); callTo({ x: q[0], z: q[1] }); ok = true; }
      else if (ev.t === 'snack' && B) { const q = dnrm(1 - (+ev.x || 0), 1 - (+ev.y || 0)); let p = [q[0], q[1]]; if (!free(p[0], p[1], 0, .12)) p = nearestFree(p[0], p[1], 0) || p; placeSnack(p[0], p[1], ev.k); ok = true; }
    } catch (e) { ok = false; } finally { C3.remote = 0; } return ok;
  }
  function state() { if (!C3.on || !C3.bnd) return undefined; return { r: C3.seed, c: C3.cr.map(c => { const n = nrm(c.x, c.z); return [c.id, n[0], n[1]]; }), s: C3.snacks.filter(q => q.bites > 0).map(q => { const n = nrm(q.x, q.z); return [q.k, n[0], n[1], q.bites]; }) }; }
  function setState(st) {
    if (!st || typeof st !== 'object' || !C3.on) return false; readWorld(); C3.remote = 1;
    try {
      if (st.r && st.r !== C3.seed) seed(st.r);
      (st.c || []).forEach(a => { const c = C3.cr.find(q => q.id === a[0]); if (!c || NOTICE_X[c.st] && c.st !== 'notice' || c.st === 'pop') return; const q = dnrm(1 - a[1], 1 - a[2]), d = M.hypot(q[0] - c.x, q[1] - c.z); if (d < .7) return; const p = free(q[0], q[1], hhOf(c)) ? q : nearestFree(q[0], q[1], hhOf(c)); if (!p) return; if (d > 3.2) { c.x = p[0]; c.z = p[1]; spark3(c, 8, [.8, .9, 1], .3); } else { c.tx = p[0]; c.tz = p[1]; setSt(c, 'walk', 8); } });
      (st.s || []).forEach(a => { if (C3.snacks.length >= 4 || C3.snacks.some(q => q.k === a[0] && M.hypot(q.x - dnrm(1 - a[1], 1 - a[2])[0], q.z - dnrm(1 - a[1], 1 - a[2])[1]) < .5)) return; const q = dnrm(1 - a[1], 1 - a[2]); if (free(q[0], q[1], 0, .12)) placeSnack(q[0], q[1], a[0]); });
    } catch (e) { return false; } finally { C3.remote = 0; } return true;
  }

  // ---- Ereignisse
  function lane(id) { return W3().lanes().find(l => l.id === id) || null; }
  function onConquer(id, owner) {
    if (!C3.on) return; wakeAll(); const l = lane(id);
    C3.cr.forEach((c, i) => { if (c.st === 'held' || c.st === 'fly') return; if (owner === 0) { setSt(c, 'cheer', 1.6 + i * .25); c.hopsLeft = 3; c.noSnd = i * .2; } else if (l) { setSt(c, 'stare', 2); c.tx = l.x; c.tz = l.z; } });
    if (owner === 0) sfx('critter_cheer', null, { intensity: .5 });
  }
  function onCombat() {
    if (!C3.on) return; wakeAll(); C3.combatUntil = nowMs() + 5200;
    C3.cr.forEach((c, i) => { if (c.st === 'held' || c.st === 'fly' || c.st === 'hide' || c.st === 'hidego') return; c.noSnd = i * .18; setSt(c, 'hidego', 0); });
  }
  function onHold() { if (!C3.on) return; C3.cr.forEach((c, i) => { if (c.st === 'idle' || c.st === 'walk') { c.hopsLeft = 1; setSt(c, 'cheer', .7 + i * .2); c.noSnd = i * .15; } }); }
  function onContested(id) { if (!C3.on) return; const l = lane(id); if (!l) return; C3.cr.forEach(c => { if (c.st === 'idle' || c.st === 'walk') { setSt(c, 'stare', 1.8); c.tx = l.x; c.tz = l.z; } }); }
  function bindEvents() { const w = W3(); if (!w || !w.on || C3.bound) return; C3.bound = true; w.on('conquer', onConquer); w.on('combat', onCombat); w.on('hold', onHold); w.on('contested', onContested); }
  const now0 = () => Date.now();
  function watchGame() { // gespielte Karten (Kette waechst), Sieg / Niederlage
    const S = S_(), v = S && S.view; if (!v || !C3.on) return; const n = (v.chain && v.chain.length) || 0;
    if (n > C3.chainN) { const el = document.querySelector('.stage-host > *, .chainbox'); let tx = null; if (el) { const r = el.getBoundingClientRect(); tx = gp(r.left + r.width / 2, r.top + r.height / 2, 0); }
      wakeAll(); let q1 = 0; C3.cr.forEach(c => { if (c.st === 'idle' || c.st === 'walk' || c.st === 'sleep') { setSt(c, 'stare', 2.2); const p = tx || { x: 0, z: -2 }; c.tx = p.x; c.tz = p.z; if (!q1++) zUp(c, '?'); } }); }
    C3.chainN = n;
    { const pl = v.players || [], me = v.me | 0, a = pl[me] && +pl[me].points, fo = v.opponents ? v.opponents[0] : 1 - me, o = pl[fo] && +pl[fo].points; // Punktestand: eigene Punkte -> Jubel, Gegner-Punkte -> aufgeschreckt
      if (C3.pts && a === a && o === o) { if (a > C3.pts[0]) { wakeAll(); C3.cr.forEach((c, i) => { if (c.st === 'idle' || c.st === 'walk' || c.st === 'sleep') { c.hopsLeft = 2; c.noSnd = i * .18; setSt(c, 'cheer', 1.1 + i * .2); } }); sfx('critter_cheer', null, { intensity: .4 }); }
        else if (o > C3.pts[1]) { wakeAll(); C3.cr.forEach((c, i) => { if (c.st === 'idle' || c.st === 'walk') { setSt(c, 'sad', 2.6 + i * .3); say(c, 'critter_sad'); } }); } }
      if (a === a && o === o) C3.pts = [a, o]; }
    { const act = v.active, mine = act === v.me; if (act !== C3.actP) { C3.actP = act; C3.actAt = now0(); if (mine) C3.cr.forEach(c => { if (c.st === 'sleep' && c.napT) { wake(c); } }); }
      else if (act != null && !mine && C3.cr.length && now0() - C3.actAt > 24000 && now0() - C3.lastAct > 8000) { C3.cr.forEach((c, i) => { if (c.st === 'idle' && c.ps > .5 && !c.hold && !c.onCard && c.kind !== 'moth' && M.random() < .5) { setSt(c, 'sleep', rnd(20, 40)); c.napT = 1; c.sleepy = 1; } }); C3.actAt = now0() - 12000; } }
    let m = v.winner != null ? (v.winner === v.me ? 'victory' : 'defeat') : ''; if (!m) { try { const mm = RB.Audio && RB.Audio.music && RB.Audio.music.mood; if (mm === 'victory' || mm === 'defeat') m = mm; } catch (e) { /* ignore */ } }
    if (m !== C3.mood) { C3.mood = m; if (m === 'victory') C3.cr.forEach((c, i) => { wake(c); setSt(c, 'cheer', 5); c.hopsLeft = 9; c.noSnd = i * .25; }); else if (m === 'defeat') C3.cr.forEach(c => { wake(c); setSt(c, 'sad', 0); say(c, 'critter_sad'); }); else C3.cr.forEach(c => { if (c.st === 'sad' || c.st === 'cheer') setSt(c, 'idle', 1); }); }
  }

  // ---- Verhalten
  const easeBack = k => { k = clamp(k, 0, 1); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * M.pow(k - 1, 3) + c1 * M.pow(k - 1, 2); };
  const hhOf = c => c.kind === 'moth' ? .5 : 0;
  function others(c) { return C3.cr.filter(o => o !== c && o.ps > .5); }
  function busy(o) { return o.st === 'tumble' || o.st === 'held' || o.st === 'fly' || o.st === 'hide' || o.st === 'hidego' || o.st === 'eat' || o.st === 'eatgo' || o.st === 'notice' || o.st === 'sad' || o.st === 'pet' || o.st === 'cheer' || o.st === 'pop' || o.st === 'sniffo' || o.st === 'sleep' || o.st === 'toyplay' || o.st === 'toysit'; }
  // Radius / Kollision
  const rOf = c => (c.kind === 'turtle' ? .25 : c.kind === 'dog' ? .22 : .2) * c.u / 1.45;
  const solid = c => c.kind !== 'moth' && c.ps > .5 && c.st !== 'pop' && c.st !== 'held';
  const kissing = (a, b) => (a.partner === b || b.partner === a) && (a.st === 'cuddle' || b.st === 'cuddle' || a.st === 'sniffo' || b.st === 'sniffo' || a.st === 'tocuddle' || b.st === 'tocuddle');
  // Bewegung mit weicher Ausweichlenkung (Kurs um andere Wesen herum), weichem Kurswechsel, Anlauf/Auslauf, Gleiten an Hindernissen.
  // Gibt Restdistanz zurueck, -1 wenn blockiert
  function move(c, dt, tx, tz, speed, ignore) {
    const dx = tx - c.x, dz = tz - c.z, d = M.hypot(dx, dz); if (d < .04) { c.moving = 0; return d; }
    let wx = dx / d, wz = dz / d, ax = 0, az = 0;
    if (c.kind !== 'moth') for (let i = 0; i < C3.cr.length; i++) { const o = C3.cr[i]; if (o === c || !solid(o) || o === c.partner) continue; const rx = o.x - c.x, rz = o.z - c.z, dd = M.hypot(rx, rz), R = rOf(c) + rOf(o) + .24; if (dd > R + .55 || dd < 1e-3) continue;
      const ah = rx * wx + rz * wz, lat = -rx * wz + rz * wx;
      if (ah > -.05 && M.abs(lat) < R) { const side = M.abs(lat) < .03 ? ((c.idx + o.idx) & 1 ? 1 : -1) : (lat > 0 ? -1 : 1), k = (1 - M.abs(lat) / R) * (1 - M.min(1, M.max(0, ah) / (R + .55))); ax += -wz * side * k * 2.1; az += wx * side * k * 2.1; }
      if (dd < R) { const k = (R - dd) / R; ax -= rx / dd * k * 1.3; az -= rz / dd * k * 1.3; } }
    let hx = wx + ax, hz = wz + az; const hl = M.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    if (c.hdx == null || !c.moved0) { c.hdx = hx; c.hdz = hz; } const kk = M.min(1, dt * 7); c.hdx += (hx - c.hdx) * kk; c.hdz += (hz - c.hdz) * kk; const hn = M.hypot(c.hdx, c.hdz) || 1; c.hdx /= hn; c.hdz /= hn; c.moved0 = 1;
    c.spN = lerp(c.spN || 0, speed * clamp(.4 + d / .45, .4, 1), M.min(1, dt * 5.5)); const st = M.min(d, M.max(.05 * speed, c.spN) * dt); let nx = c.x + c.hdx * st, nz = c.z + c.hdz * st;
    if (!ignore && !free(nx, nz, hhOf(c))) { if (free(nx, c.z, hhOf(c))) nz = c.z; else if (free(c.x, nz, hhOf(c))) nx = c.x; else { c.moving = 0; return -1; } }
    c.x = nx; c.z = nz; c.moving = speed; const ph0 = c.ph; c.ph += dt * (4.5 + c.spN * 8); if (M.floor(c.ph / M.PI) !== M.floor(ph0 / M.PI) && c.y < .03) footfall(c);
    const sx = c.hdx * M.min(d, 2);
    c.hy = clamp(M.atan2(sx, M.abs(c.hdz * M.min(d, 2)) + .6) * 1.1, c.kind === 'turtle' ? -1.3 : -.9, c.kind === 'turtle' ? 1.3 : .9);
    if (c.kind === 'turtle') c.hy = clamp(M.atan2(c.hdx, c.hdz + (c.hdz < 0 ? .5 : 0)), -1.4, 1.4);
    return d - st;
  }
  function footfall(c) { // Gewicht: kleines Einfedern bei jedem Schritt, Staubwoelkchen, leises Tapsen
    c.stepN = (c.stepN || 0) + 1; bump(c, c.kind === 'turtle' ? -.25 : -.55); if (c.kind === 'moth') return; if (c.stepN % 2 === 0 && c.spN > .25) { const w = W3(); if (w.burst) w.burst(c.x - M.sin(c.yaw) * .05, .02, c.z - M.cos(c.yaw) * .05, 1, [.86, .8, .7], .1, .05 * c.u / 1.45, .55, true); if (M.random() < .35) sfx('critter_pad', c, { intensity: .12 + c.spN * .12 }); }
  }
  // Kollision zwischen Wesen (weich), mit Tisch-Rand und Snacks; geworfene Wesen prallen voneinander ab. Kleines "Boop" mit Blickkontakt.
  function boop(a, b, ov, hard) {
    const now = nowMs(); if (now < (a.bumpAt || 0)) return; a.bumpAt = now + 1100; bump(a, hard ? -1.6 : -.9); a.stl = .55; a.gl = { o: b, t: 1.3 };
    if (a.st === 'idle' && !hard) { a.sub = 'look'; a.subT = 1; } if (!a.sfxAt || now > a.sfxAt) { a.sfxAt = now + 700; sfx('critter_boop', a, { intensity: clamp(ov * 3 + (hard ? .3 : 0), .15, .7), pitch: 1 + a.idx * .1 }); }
    if (a.y < .03 && !busy(a) && a.st !== 'sleep') hop3(a, hard ? 1.6 : 1.1); else if (a.st !== 'sleep' && a.st !== 'held') clipPlay(a, 'HitRecieve', { loop: false, dur: .45, speed: .8, force: true });
  }
  function separate(dt) {
    const L = C3.cr, B = C3.bnd, k = clamp(dt * 22, .35, .9);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!solid(a) || !solid(b)) continue; let dx = b.x - a.x, dz = b.z - a.z, d = M.hypot(dx, dz), min = rOf(a) + rOf(b); if (kissing(a, b) || (a.st === 'sleep' && b.st === 'sleep')) min *= .82; if (d >= min) continue;
      if (d < 1e-4) { dx = M.cos(i + j); dz = M.sin(i + j); d = 1; } const nx = dx / d, nz = dz / d, ov = min - d, fa = a.st === 'fly', fb = b.st === 'fly';
      if ((fa || fb) && M.abs(a.y - b.y) > .4) continue;
      let wa = fa ? .5 : a.st === 'sleep' ? .35 : 1, wb = fb ? .5 : b.st === 'sleep' ? .35 : 1; const ws = wa + wb; wa /= ws; wb /= ws;
      const mv = (c, sx, sz) => { const px = c.x + sx, pz = c.z + sz; if (c.st === 'fly' || free(px, pz, 0) || !free(c.x, c.z, 0)) { c.x = px; c.z = pz; return true; } if (free(px, c.z, 0)) { c.x = px; return true; } if (free(c.x, pz, 0)) { c.z = pz; return true; } return false; };
      const pa = ov * k * wb * 1.05, pb = ov * k * wa * 1.05; const oka = mv(a, -nx * pa, -nz * pa), okb = mv(b, nx * pb, nz * pb); if (!oka && okb) mv(b, nx * pa, nz * pa); else if (!okb && oka) mv(a, -nx * pb, -nz * pb);
      if (fa || fb) { // Abprallen: Geschwindigkeitsanteile entlang der Normale tauschen (e = .8)
        const av = (fa ? a.vx * nx + a.vz * nz : 0), bv = (fb ? b.vx * nx + b.vz * nz : 0), rel = av - bv; if (rel > 0) { const e = .85, ja = (fa && fb) ? rel * (1 + e) / 2 : rel * (1 + e) * (fa ? .6 : .4); if (fa) { a.vx -= nx * ja; a.vz -= nz * ja; } if (fb) { b.vx += nx * ja; b.vz += nz * ja; } if (fa && !fb) { b.sqv -= 1.5; } if (fb && !fa) { a.sqv -= 1.5; } if (fa) a.spinV = (a.spinV || 0) * -1; if (fb) b.spinV = (b.spinV || 0) * -1; } boop(a, b, ov, 1); boop(b, a, ov, 1); if (rel > .8) { const w = W3(); if (w.burst) w.burst((a.x + b.x) / 2, .25, (a.z + b.z) / 2, 6, [1, .9, .6], .4, .035, .5, false); }
      } else if (ov > .05) { boop(a, b, ov, 0); boop(b, a, ov, 0); }
    }
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (!solid(c)) continue;
      for (let q = 0; q < C3.snacks.length; q++) { const sn = C3.snacks[q]; if (sn.bites <= 0 || c.snack === sn) continue; let dx = c.x - sn.x, dz = c.z - sn.z; const d = M.hypot(dx, dz), min = .12 + rOf(c) * .7; if (d < min && d > 1e-4) { const p = (min - d) * k; const px = c.x + dx / d * p, pz = c.z + dz / d * p; if (c.st === 'fly' || free(px, pz, 0)) { c.x = px; c.z = pz; } } }
      if (B && c.st !== 'fly' && c.st !== 'shoo') { const rr = rOf(c) * .6; c.x = clamp(c.x, B.x0 + rr, B.x1 - rr); c.z = clamp(c.z, B.z0, B.z1); } }
  }
  function shyPtr(c) { // nur bei laufender Entscheidung / Kartenziehen: Wesen auf einer Karte unter dem Zeiger machen Platz (Karten haben immer Vorrang)
    const P = C3.p2; if (!P || !C3.deciding || c.hold || nowMs() - P.t > 7000 || (c.taps.length && nowMs() - c.taps[c.taps.length - 1] < 2500)) return false; const w = W3(); w.project(c.x, .2, c.z, _p); w.project(c.x + 1, .2, c.z, _q); const s = M.abs(_q.x - _p.x) || 100;
    if (M.hypot(P.x - _p.x, P.y - _p.y) < s * .85) return true; const ci = cardAt(c.x, c.z, .2); if (ci >= 0) { const q = C3.cards[ci]; if (P.x > q[0] - 6 && P.x < q[2] + 6 && P.y > q[1] - 6 && P.y < q[3] + 6) return true; } return false;
  }
  function lookAt(c, x, z) { c.lkx = x; c.lkz = z; c.lkT = nowMs() + 350; const dx = x - c.x, dz = z - c.z; c.lookT = clamp(dx / (1 + M.abs(dz)) * 1.4, -.95, .95); }
  function ptrNear(c, r) { const t = nowMs(); return C3.ptr && t - C3.ptrAt < 4000 && M.hypot(C3.ptr.x - c.x, C3.ptr.z - c.z) < r ? C3.ptr : null; }
  function showRock(c, x, z) { const w = W3(); if (!c.rock) c.rock = w.addActor({ mesh: rockMesh(), visible: false, pos: [x, 0, z], layer: 'fg' }); c.rock.pos[0] = x; c.rock.pos[2] = z; c.rockT = 1; c.rockS = c.rockS || 0; }
  function hideRock(c) { c.rockT = 0; }
  function decide(c) {
    const o = others(c).filter(q => !busy(q)), quiet = (nowMs() - C3.lastAct) / 1000, moth = c.kind === 'moth', turtle = c.kind === 'turtle', cat = c.kind === 'cat', dog = c.kind === 'dog', r = M.random();
    { const sn = C3.snacks.filter(q => q.bites > 0 && C3.cr.filter(z => z.snack === q).length < 2).sort((a, b) => M.hypot(a.x - c.x, a.z - c.z) - M.hypot(b.x - c.x, b.z - c.z))[0]; if (sn) { c.snack = sn; setSt(c, 'notice', .4); return; } }
    if (C3.ext.decide && C3.ext.decide(c, r)) return;
    if (quiet > 22 && r < .5 && c.sleepy > 0 && !c.onCard) { const q = !turtle && !moth && M.random() < .7 ? o.find(z => z.kind !== 'turtle' && z.kind !== 'moth' && z.st === 'idle') : null; if (q) { c.partner = q; c.sleepAfter = 1; setSt(c, 'tocuddle', 9); return; } setSt(c, 'sleep', rnd(14, 28)); return; } if (quiet > 22) c.sleepy = 1;
    const pt = ptrNear(c, 4.5); if (pt && c.trust > .2 && r < .15 + c.trust * .5) { const p = spotNear(pt.x, pt.z, .45, .95, hhOf(c), true); if (p) { c.tx = p[0]; c.tz = p[1]; setSt(c, 'walk', 6); c.greet = 1; return; } }
    if (r < .3) { const p = spotNear(c.x, c.z, .5, turtle ? 1.1 : 2.2, hhOf(c), true) || anySpot3(hhOf(c)); if (p) { c.tx = p[0]; c.tz = p[1]; setSt(c, 'walk', 9); return; } }
    if (r < .38 && !moth && C3.bnd && r > .3) { const B = C3.bnd; for (let i = 0; i < 24; i++) { const sd = M.random() < .5 ? -1 : 1, px = sd < 0 ? B.x0 + rnd(.25, .5) : B.x1 - rnd(.25, .5), pz = rnd(B.z0 + .2, B.z1 - .4); if (free(px, pz, 0, null, 1) && lineFree(c.x, c.z, px, pz, 0)) { c.tx = px; c.tz = pz; c.edge = 1; setSt(c, 'walk', 12); return; } } }
    if (r < .46 && o.length) { const q = o[M.floor(M.random() * o.length)]; const k = M.random();
      if (moth) { c.partner = q; setSt(c, 'orbit', rnd(5, 9)); return; }
      if (k < .28 && !turtle) { c.partner = q; c.sleepAfter = 0; setSt(c, 'tocuddle', 8); return; } if (k < .5 && !turtle && q.kind !== 'turtle') { c.partner = q; c.sn = 0; setSt(c, 'sniffo', 9); return; } if (k < .75) { c.partner = q; setSt(c, 'follow', rnd(5, 8)); return; } if (!turtle && q.kind !== 'turtle') { c.partner = q; c.role = 1; q.partner = c; q.role = 0; setSt(c, 'play', 5.5); setSt(q, 'fleeplay', 5.5); return; } }
    const subs = moth ? ['flit', 'look', 'flit'] : turtle ? ['look', 'yawn', 'nibble', 'look'] : cat ? ['look', 'groom', 'yawn', 'sit', 'stretch', 'look', 'sniff', 'groom'] : dog ? ['look', 'sniff', 'sit', 'chase', 'bounce', 'pant', 'yawn', 'look'] : ['look', 'sniff', 'groom', 'yawn', 'sit', 'look', 'bounce', 'wiggle']; c.sub = subs[M.floor(M.random() * subs.length)]; c.subT = rnd(1.4, 3.2); c.t = c.subT + rnd(.2, 1.2);
    if (c.sub === 'yawn') { sfx('critter_yawn', c, { intensity: .3 }); c.subT = 1.4; } if (c.sub === 'stretch') { c.subT = 2; c.t = 2.4; } if (c.sub === 'chase') { c.subT = rnd(1.5, 2.2); c.t = c.subT + .4; } if ((cat || dog) && c.sub === 'look' && M.random() < .3) say(c); if (c.sub === 'bounce') hop3(c, 2); if (c.sub === 'flit' && moth) { const p = spotNear(c.x, c.z, .3, .8, .5); if (p) { c.tx = p[0]; c.tz = p[1]; setSt(c, 'walk', 4); } }
  }
  function endState(c) { setSt(c, 'idle', rnd(.6, 1.8)); }
  function step(c, dt, t) {
    const moth = c.kind === 'moth', turtle = c.kind === 'turtle', cat = c.kind === 'cat', dog = c.kind === 'dog', now = nowMs();
    // Einblenden
    if (c.st === 'pop') { c.t -= dt; c.ps = 0; if (c.t <= 0) { c.ps = .02; setSt(c, 'idle', .8); spark3(c, 14, [1, .9, .7], .3); heart(c.x, .55, c.z); } } else c.ps = M.min(1, c.ps + dt * 2.6); c.al = c.ps > .02 ? 1 : 0; if (c.ps <= 0) return;
    // Federn
    c.sqv += (-120 * c.sq - 11 * c.sqv) * dt; c.sq += c.sqv * dt; c.cwv = (c.cwv || 0); c.cw = c.cw || 0; c.cw += (c.sq - c.cw) * M.min(1, dt * 9);
    c.blink -= dt; if (c.blink <= 0) { c.bl = .13; c.blink = rnd(1.8, 4.5); } c.bl = M.max(0, (c.bl || 0) - dt);
    c.subT -= dt; c.noSnd -= dt; c.chk = (c.chk || 0) - dt;
    // Halten -> Streicheln
    const H = c.hold; if (H && !H.moved && !H.pet && now - H.t0 > 260 && c.st !== 'held') { startPet(c, H); }
    let eyeT = 1, open = 0, lookT = 0, bobAmp = 0, nodT = 0, lxT = 0, lzT = 0, strT = 0, earT = 0; c.moving = 0; c.hy = c.hy == null ? 0 : c.hy; const spd = turtle ? .26 : moth ? .9 : dog ? .8 : cat ? .7 : .62;
    const ptr = (C3.sd && C3.sd.ok && C3.sd.g) ? C3.sd.g : ptrNear(c, 3.2); if (ptr && c.st !== 'sleep' && c.st !== 'held') lookAt(c, ptr.x, ptr.z); else c.lookT = c.lookT || 0; if (!ptr && c.st !== 'stare') c.lookT *= (1 - dt * 2);
    switch (c.st) {
      case 'idle': {
        c.t -= dt; const sb = c.sub; if (sb === 'look') c.lookT = M.sin(t * 1.4 + c.ph) * .85;
        else if (sb === 'sniff') { c.sqv += M.sin(t * 22) * .5 * dt * 60 * .02; bobAmp = .01; c.lookT = M.sin(t * 3) * .3; if (c.subT > 0 && M.random() < dt * 3) bump(c, -.6); }
        else if (sb === 'groom') { c.spin = M.sin(t * 9) * .22; c.sq += M.sin(t * 18) * .004; eyeT = .3; if (cat) { nodT = .7; open = M.max(0, M.sin(t * 9)) * .25; c.spin = M.sin(t * 5) * .1; } }
        else if (sb === 'yawn') { open = M.sin(clamp(1 - c.subT / 1.4, 0, 1) * M.PI); c.sq += (open * .22 - c.sq) * dt * 3; eyeT = 1 - open * .9; }
        else if (sb === 'sit') { c.sq += (-.12 - c.sq) * dt * 3; c.lookT = M.sin(t * .7 + c.ph) * .6; if (c.subT > 0 && c.subT < 5.5) { c.wa = M.max(c.wa, .12); } }
        else if (sb === 'nibble') { c.limbZ = M.sin(t * 5) * .03; }
        else if (sb === 'stretch') { strT = M.sin(clamp(1 - c.subT / 2, 0, 1) * M.PI); eyeT = .35; open = strT > .6 ? .4 : 0; }
        else if (sb === 'chase') { c.yawA = (c.yawA || 0) + dt * 9; c.ph += dt * 14; bobAmp = .03; eyeT = 1.1; c.chasing = 1; }
        else if (sb === 'pant') { open = .55 + M.sin(t * 12) * .2; eyeT = .5; }
        else if (sb === 'wiggle') { c.sq += M.sin(t * 24) * .006; c.spin = M.sin(t * 14) * .25; eyeT = .5; }
        if (c.subT <= 0 && sb && sb !== 'happy') { if (sb === 'chase') c.yawA = wrapA(c.yawA || 0); c.sub = ''; c.spin = 0; c.limbZ = 0; c.chasing = 0; }
        if (c.sub === 'happy') { c.sq += M.sin(t * 20) * .004; eyeT = .15; }
        c.cf = (c.cf || 0) - dt; if (c.cf <= 0) { c.cf = .5; const pt = ptrNear(c, 4.2); if (pt && c.st === 'idle' && now - C3.ptrAt < 700 && C3.ptrSpd < 300 && C3.ptrSpd > 4 && M.hypot(pt.x - c.x, pt.z - c.z) > 1.05 && !deciding() && !C3.press && !C3.sd && !c.hold && c.trust > .08 && M.random() < .5 && !(C3.fg && cardAt(pt.x, pt.z, .1) >= 0)) { c.partner = null; zUp(c, '?'); setSt(c, 'curs', rnd(5, 8)); break; } }
        if (c.t <= 0) decide(c);
        c.onCard = !moth && C3.fg && cardAt(c.x, c.z, .2) >= 0; c.cardT = c.onCard ? c.cardT + dt : 0; c.cchk = (c.cchk || 0) - dt;
        if (c.onCard && c.cchk <= 0 && !c.hold) { c.cchk = .3; const shy = shyPtr(c); if (shy || c.cardT > 2.6 + c.idx * .6) { const p = spotNear(c.x, c.z, .5, shy ? 1.5 : 2.2, hhOf(c), true, true); if (p) { c.tx = p[0]; c.tz = p[1]; if (shy) { c.stl = .35; setSt(c, 'shoo', 5); } else setSt(c, 'walk', 7); break; } } }
        if (c.chk <= 0) { c.chk = .45; if (!free(c.x, c.z, hhOf(c)) && !C3.over) { const p = nearestFree(c.x, c.z, hhOf(c)); if (p) { c.tx = p[0]; c.tz = p[1]; setSt(c, 'shoo', 5); } } }
        break; }
      case 'walk': case 'shoo': { c.t -= dt; if (c.callD > 0) { c.callD -= dt; eyeT = 1.15; earT = 1; lookAt(c, c.tx, c.tz); break; } const ig = c.st === 'shoo', d = move(c, dt, c.tx, c.tz, ig ? spd * 2.4 : spd * (c.call ? 2.2 : 1), ig); if (c.call) { eyeT = 1.1; earT = .7; } bobAmp = turtle ? .008 : .04; if (d >= 0 && d < .06 || c.t <= 0) { if (c.greet) { c.greet = 0; heart(c.x, .55, c.z); } endState(c); if (c.edge) { c.edge = 0; c.sub = 'sit'; c.subT = rnd(6, 10); c.t = c.subT + .5; } } else if (d < 0) { c.stuck++; if (c.stuck > 8) { c.stuck = 0; endState(c); } } else c.stuck = 0; break; }
      case 'sleep': { c.t -= dt; eyeT = .04; if (moth) c.fyT = 0; c.sq += (-.12 + M.sin(t * 1.7 + c.ph) * .025 - c.sq) * dt * 2; if (!c.zz || (c.zz -= dt) <= 0) { c.zz = 1.5; zUp(c); } const p = ptrNear(c, .55); if (p && now - C3.ptrAt < 300 && M.random() < dt * 2) wake(c); if (c.t <= 0) wake(c); if (turtle) c.retractT = .6; break; }
      case 'hop': break;
      case 'toygo': case 'toyplay': case 'toysit': { const o = C3.ext.cstep ? C3.ext.cstep(c, dt, t) : null; if (o) { if (o.eyeT != null) eyeT = o.eyeT; if (o.open != null) open = o.open; if (o.bob != null) bobAmp = o.bob; if (o.nod != null) nodT = o.nod; if (o.earT != null) earT = o.earT; if (o.sq != null) c.sq += (o.sq - c.sq) * M.min(1, dt * 6); } else endState(c); break; }
      case 'cheer': { c.t -= dt; eyeT = .25; if (c.noSnd > 0) break; if (c.y < .03 && c.hopsLeft > 0) { c.hopsLeft--; hop3(c, moth ? 1.6 : turtle ? 1.2 : 3); spark3(c, 5, [1, .85, .45], .3); if (c.hopsLeft % 2 === 0) say(c); c.spinV = (M.random() < .5 ? 1 : -1) * 5; } if (c.t <= 0) endState(c); break; }
      case 'happy': { c.t -= dt; eyeT = .15; if (c.t <= 0) endState(c); else if (c.y < .03 && M.random() < dt * 1.5) hop3(c, 1.8); break; }
      case 'giggle': { c.t -= dt; eyeT = .1; c.sq += (M.sin(t * 28) * .05 - c.sq) * dt * 10; open = .5; c.spin = M.sin(t * 19 + c.ph) * .35; c.tm = (c.tm || 0) - dt; if (c.tm <= 0) { c.tm = .45; say(c); } if (c.t <= 0) { c.spinV = 0; endState(c); } break; }
      case 'shy': { c.t -= dt; c.retractT = 1; eyeT = .3; if (c.t <= 0) { c.retractT = 0; endState(c); } break; }
      case 'stare': { c.t -= dt; lookAt(c, c.tx, c.tz); eyeT = 1.18; c.sq += (.06 - c.sq) * dt * 4; earT = .8; if (c.t <= 0) endState(c); break; }
      case 'notice': { c.t -= dt; const s = c.snack; if (!s || s.bites <= 0) { c.snack = null; endState(c); break; } lookAt(c, s.x, s.z); eyeT = 1.25; earT = 1; c.sq += (.1 - c.sq) * dt * 8; if (!c.nd) { c.nd = 1; zUp(c, '!'); sfx('critter_notice', c, { intensity: .5 }); hop3(c, 1.3); } if (c.t <= 0) { c.nd = 0; setSt(c, 'eatgo', 0); } break; }
      case 'sad': { if (c.t > 0 && (c.t -= dt) <= 0) { endState(c); break; } eyeT = .5; c.sq += (-.3 - c.sq) * dt * 2; c.lookT = 0; if (turtle) c.retractT = .6; if (moth) c.fyT = .0; break; }
      case 'pet': { if (!c.hold && !(c.petUntil > now)) { if (c.petUntil) { c.petUntil = 0; petBurst(c); } endState(c); break; } petTick(c, dt); eyeT = .06; c.sq += (M.sin(t * 5) * .05 - .04 - c.sq) * dt * 8; c.rip = .035; c.spin = M.sin(t * 26) * .06; open = 0; nodT = .5; earT = -.8; const P_ = c.hold; if (P_ && P_.cur) { const dx = P_.cur.x - c.x, dz = P_.cur.z - c.z, d = M.hypot(dx, dz) || 1, k = M.min(.1, d * .5); lxT = dx / d * k; lzT = dz / d * k; c.hy = clamp(M.atan2(dx, M.abs(dz) + .7), -.8, .8); c.yaw += wrapA(c.hy * .6 - c.yaw) * M.min(1, dt * 5); } if (turtle) c.retractT = 0; break; }
      case 'held': { const P = c.hold, g = P ? P.hist[P.hist.length - 1] : (c.rh && now - c.rh.t < 700 ? c.rh : null); if (!g) { setSt(c, 'fly', 0); break; } c.x += (g.x - c.x) * M.min(1, dt * 18); c.z += (g.z - c.z) * M.min(1, dt * 18); c.y += (.38 - c.y) * M.min(1, dt * 12); c.vy = 0; c.sq += (.18 + M.sin(t * 9) * .03 - c.sq) * dt * 8; c.spin = M.sin(t * 7) * .35; eyeT = 1.12; open = .6; c.lookT = 0; if (turtle) c.retractT = 1; break; }
      case 'fly': {
        c.vy -= 9.5 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; c.yawA = (c.yawA || 0) + c.spinV * dt; c.spinV *= (1 - dt * .8); eyeT = .7; open = .5; if (turtle) c.retractT = 1;
        const B = C3.bnd; if (B) { if (c.x < B.x0 + .1) { c.x = B.x0 + .1; c.vx = M.abs(c.vx) * .6; } if (c.x > B.x1 - .1) { c.x = B.x1 - .1; c.vx = -M.abs(c.vx) * .6; } if (c.z < B.z0) { c.z = B.z0; c.vz = M.abs(c.vz) * .6; } if (c.z > B.z1) { c.z = B.z1; c.vz = -M.abs(c.vz) * .6; } }
        if (moth) { c.vy += 7 * dt; c.vx *= (1 - dt * 3); c.vz *= (1 - dt * 3); if (c.y < .3) c.vy += 10 * dt; if (M.hypot(c.vx, c.vz) < .5 && c.y > .2) { setSt(c, 'dizzy', 1.2); } break; }
        if (c.y <= 0) { c.y = 0; if (c.vy < -1.3) { c.vy = -c.vy * .45; c.vx *= .72; c.vz *= .72; c.sq = -.35; c.sqv = 0; sfx('critter_thud', c, { intensity: clamp(-c.vy / 4, .2, .9) }); W3().burst(c.x, .05, c.z, 5, [.8, .75, .65], .35, .05, .6, true); if (c.thrown < 1.2) { c.sq = -.2; W3().burst(c.x, .04, c.z, 5, [.86, .8, .7], .3, .05, .7, true); } c.bounces = (c.bounces || 0) + 1; if (c.thrown > 4 && c.bounces === 1) W3().shake(.15); } else { c.vy = 0; c.vx *= (1 - dt * 5); c.vz *= (1 - dt * 5); c.spinV *= .9; if (M.hypot(c.vx, c.vz) < .25) { c.bounces = 0; if (c.thrown < 1.2) { setSt(c, 'happy', .9); heart(c.x, .5, c.z); } else { setSt(c, 'dizzy', c.thrown > 2.5 ? 2.2 : 1); if (c.thrown > 2.5) clipPlay(c, 'Death', { loop: false, dur: 1.1, speed: .9, force: true }); } c.vx = c.vz = 0; } } }
        break; }
      case 'dizzy': { c.t -= dt; eyeT = .55; c.spin = M.sin(t * 5) * .7; c.lookT = M.sin(t * 9) * .8; c.sq += (M.sin(t * 6) * .05 - c.sq) * dt * 6; c.dizzy -= dt; if (c.dizzy <= 0) { c.dizzy = .35; spark3(c, 2, [1, .9, .4], .6); } if (turtle) c.retractT = 1; if (moth) c.fyT = .5;
        if (c.t <= 0) { c.spin = 0; if (!free(c.x, c.z, hhOf(c))) { const p = nearestFree(c.x, c.z, hhOf(c)); if (p) { c.tx = p[0]; c.tz = p[1]; setSt(c, 'shoo', 5); break; } } endState(c); } break; }
      case 'eatgo': { const s = c.snack; if (!s || s.bites <= 0) { c.snack = null; endState(c); break; } const dx = c.x - s.x, dz = c.z - s.z; if (s.ang == null) s.ang = M.atan2(dz, dx); const ang = s.ang + (s.taken.indexOf(c) > 0 ? M.PI : 0), rr = turtle ? .3 : .27, tx = s.x + M.cos(ang) * rr, tz = s.z + M.sin(ang) * rr * .85, d = move(c, dt, tx, tz, spd * 1.9, true); bobAmp = .05; if (d >= 0 && d < .06) { setSt(c, 'eat', 0); c.bite = .4; } if (moth) c.fyT = .35; earT = .6; break; }
      case 'eat': { const s = c.snack; if (!s || s.bites <= 0) { c.snack = null; c.trust = M.min(1, c.trust + .03); c.hopsLeft = 2; c.noSnd = 0; setSt(c, 'cheer', 1.3); heart(c.x, .55, c.z); heart(c.x + .12, .5, c.z); spark3(c, 8, [1, .85, .5], .4); say(c); break; } lookAt(c, s.x, s.z); c.lookT *= .3; eyeT = .35; c.bite -= dt; open = c.bite < .2 ? .7 : .1; nodT = .55 + M.sin(t * 14) * .15; earT = .3; if (c.bite <= 0) { c.bite = dog ? .38 : cat ? .62 : .55; s.bites--; sfx('critter_munch', c, { intensity: .5 }); bump(c, -1.3); const sc = (SNK[s.k] || SNK.cookie).col; W3().burst(s.x, .1, s.z, 10, sc, .38, .045, .8, true); W3().burst(s.x, .12, s.z, 3, [1, .95, .7], .25, .025, .5, false); if (M.random() < .45) heart(c.x, .5, c.z); } break; }
      case 'hidego': { c.hg = (c.hg || 0) + dt; if (now > C3.combatUntil) { c.hg = 0; c.hp = null; hideRock(c); endState(c); break; } if (turtle) { setSt(c, 'hide', 0); c.retractT = 1; break; } if (!c.hp) { const p = spotNear(c.x, c.z, .4, 1.3, hhOf(c), false); c.hp = p || [c.x, c.z]; showRock(c, c.hp[0], c.hp[1] + .28); } const d = move(c, dt, c.hp[0], c.hp[1], spd * 2.6, true); bobAmp = .05; if (d < .06 || c.hg > 2.5) { c.hg = 0; setSt(c, 'hide', 0); } break; }
      case 'hide': { eyeT = .5; c.sq += (-.22 - c.sq) * dt * 5; if (moth) c.fyT = 0; if (turtle) c.retractT = 1; c.lookT = M.sin(t * 2) * .4; if (now > C3.combatUntil) { c.hp = null; hideRock(c); c.retractT = 0; setSt(c, 'happy', 1.2); hop3(c, 2); say(c); } break; }
      case 'tocuddle': { c.t -= dt; const q = c.partner; if (!q || busy(q) || c.t <= 0) { endState(c); break; } const dx = q.x - c.x, dz = q.z - c.z, d0 = M.hypot(dx, dz) || 1, d = move(c, dt, q.x - dx / d0 * .46, q.z - dz / d0 * .46, spd * 1.2); bobAmp = .04; if (d < 0) { c.stuck++; if (c.stuck > 8) { c.stuck = 0; endState(c); } } if (d >= 0 && M.hypot(dx, dz) < .56) { setSt(c, 'cuddle', rnd(4, 6)); if (!busy(q) || q.st === 'idle') { setSt(q, 'cuddle', c.t); q.partner = c; q.sleepAfter = c.sleepAfter; } } break; }
      case 'cuddle': { c.t -= dt; const q = c.partner; eyeT = .12; c.sq += (-.1 + M.sin(t * 2.2 + c.ph) * .03 - c.sq) * dt * 3; c.hy = q ? clamp((q.x - c.x) * 1.5, -.7, .7) : 0; if (M.random() < dt * .9) heart(c.x, .55, c.z); if (c.t > 0 && c.petT <= 0) { c.petT = .8; sfx('critter_purr', c, { intensity: .25, pitch: 1 + c.idx * .1 }); } c.petT -= dt; if (c.t <= 0 && c.sleepAfter && q && q.st === 'cuddle' && !c.onCard) { const tt = rnd(14, 26); setSt(c, 'sleep', tt); setSt(q, 'sleep', tt); c.sleepAfter = q.sleepAfter = 0; c.sleepy = q.sleepy = 1; break; } if (c.t <= 0 || !q || q.st !== 'cuddle') { c.partner = null; endState(c); } break; }
      case 'sniffo': { c.t -= dt; const q = c.partner; if (!q || c.t <= 0 || NOTICE_X[q.st] || q.st === 'sleep') { c.partner = null; if (c.sn) { c.sn = 0; setSt(c, 'happy', 1.1); heart(c.x, .55, c.z); } else endState(c); break; }
        const dx = q.x - c.x, dz = q.z - c.z, d0 = M.hypot(dx, dz) || 1;
        if (!c.sn) { const d = move(c, dt, q.x - dx / d0 * .45, q.z - dz / d0 * .45, spd * 1.15); bobAmp = .04; if (d < 0) c.stuck++; if (c.stuck > 8) { c.stuck = 0; c.partner = null; endState(c); break; } if (d0 < .56) { c.sn = 1; c.t = 2; c.snT = 0; if (q.st === 'idle' || q.st === 'walk' || q.st === 'follow') { setSt(q, 'sniffo', 2); q.partner = c; q.sn = 1; q.snT = .3; } } }
        else { eyeT = .75; lookAt(c, q.x, q.z); nodT = .5 + M.sin(t * 9) * .25; earT = .5; c.snT -= dt; if (c.snT <= 0) { c.snT = .5; sfx('critter_sniff', c, { intensity: .25 }); bump(c, .7); } }
        break; }
      case 'follow': { c.t -= dt; const q = c.partner; if (!q || c.t <= 0) { endState(c); break; } const d0 = M.hypot(q.x - c.x, q.z - c.z); if (d0 > .7) { const d = move(c, dt, q.x + (c.x - q.x) / d0 * .55, q.z + (c.z - q.z) / d0 * .55, spd * 1.15); bobAmp = .04; if (d < 0) c.stuck++; if (c.stuck > 10) { c.stuck = 0; endState(c); } } else { eyeT = .9; lookAt(c, q.x, q.z); } break; }
      case 'play': { c.t -= dt; const q = c.partner; if (!q || c.t <= 0) { c.partner = null; setSt(c, 'happy', 1.2); hop3(c, 2.4); say(c); break; } const d = move(c, dt, q.x, q.z, spd * 1.9); bobAmp = .06; c.sqv += 0; if (d < 0) c.stuck++; if (M.hypot(q.x - c.x, q.z - c.z) < .42 || c.stuck > 6) { c.stuck = 0; if (M.random() < .35 && q.st === 'fleeplay' && c.kind !== 'moth' && q.kind !== 'moth') { const tt = rnd(1.8, 2.8); setSt(c, 'tumble', tt); setSt(q, 'tumble', tt); c.partner = q; q.partner = c; zUp(c, '\u266a'); break; } c.role = 0; q.role = 1; hop3(c, 2.4); say(c); const tmp = c.st; c.st = q.st; q.st = tmp; } break; }
      case 'fleeplay': { c.t -= dt; const q = c.partner; if (!q || c.t <= 0) { c.partner = null; endState(c); break; } if (c.subT <= 0 || M.hypot(c.tx - c.x, c.tz - c.z) < .1) { const p = spotNear(c.x, c.z, 1, 2.2, hhOf(c), true); if (p) { c.tx = p[0]; c.tz = p[1]; } c.subT = 1.1; } const d = move(c, dt, c.tx, c.tz, spd * 1.85); bobAmp = .06; if (d < 0) c.subT = 0; break; }
      case 'orbit': { c.t -= dt; const q = c.partner; if (!q || c.t <= 0) { endState(c); break; } c.orb = (c.orb || 0) + dt * 1.2; const ox = q.x + M.cos(c.orb) * .55, oz = q.z + M.sin(c.orb) * .4; if (free(ox, oz, .5)) move(c, dt, ox, oz, spd * 1.6, true); break; }
      case 'curs': { c.t -= dt; const p = ptrNear(c, 6); if (!p || now - C3.ptrAt > 1500 || C3.ptrSpd > 520 || c.t <= 0 || C3.press) { if (p && c.t > 0 && c.t < 99) { /* Zeiger schnell: neugierig stehen bleiben */ } endState(c); break; } const dx = p.x - c.x, dz = p.z - c.z, d0 = M.hypot(dx, dz) || 1; lookAt(c, p.x, p.z); eyeT = 1.1; earT = .7;
        if (d0 > .95) { const d = move(c, dt, p.x - dx / d0 * .7, p.z - dz / d0 * .7, spd * (d0 > 2 ? 1.5 : 1.1)); bobAmp = turtle ? .008 : .04; if (d < 0) { c.stuck++; if (c.stuck > 8) { c.stuck = 0; endState(c); } } else c.stuck = 0; } else { nodT = .25; c.wa = M.max(c.wa, .3); c.sq += (.05 - c.sq) * dt * 3; if (M.random() < dt * .45) heart(c.x, .55, c.z); }
        break; }
      case 'tumble': { c.t -= dt; const q = c.partner; if (c.t <= 0 || !q || q.st !== 'tumble') { c.partner = null; c.spin = 0; setSt(c, 'happy', 1.1); heart(c.x, .55, c.z); say(c); break; } eyeT = .15; open = .55; c.spin = M.sin(t * 6.5 + c.ph) * 1.1; c.sq += (M.sin(t * 15 + c.ph) * .05 - .1 - c.sq) * dt * 8; c.x += M.sin(t * 5 + c.ph) * dt * .22; c.z += M.cos(t * 4.3 + c.ph) * dt * .16; c.tm = (c.tm || 0) - dt; if (c.tm <= 0) { c.tm = rnd(.5, .8); say(c); bump(c, -1); } break; }
      default: endState(c);
    }
    if (dog && (c.st === 'happy' || c.st === 'cheer' || c.st === 'play' || c.st === 'fleeplay' || c.st === 'pet' || c.st === 'giggle')) open = M.max(open, .5);
    return finish(c, dt, t, eyeT, open, nodT, lxT, lzT, strT, earT, bobAmp);
  }
  function finish(c, dt, t, eyeT, open, nodT, lxT, lzT, strT, earT, bobAmp) {
    const moth = c.kind === 'moth', turtle = c.kind === 'turtle', cat = c.kind === 'cat', dog = c.kind === 'dog', now = nowMs();
    c.ex = exprOf(c); if (c.ex === 'sleepy' && c.st !== 'sleep') eyeT = M.min(eyeT, .5);
    // Schreck, Blickkontakt, Karten freigeben, Anlauf-Reset
    if (c.stl > 0) { c.stl -= dt; if (c.st !== 'sleep' && c.st !== 'pet' && c.st !== 'held') { eyeT = M.max(eyeT, 1.22); earT = M.max(earT, .9); } }
    if (c.gl && c.gl.t > 0) { c.gl.t -= dt; if (c.st !== 'pet' && c.st !== 'held' && c.st !== 'sleep' && c.gl.o) { lookAt(c, c.gl.o.x, c.gl.o.z); if (!c.moving) c.glA = clamp(M.atan2(c.gl.o.x - c.x, M.abs(c.gl.o.z - c.z) + .7) * .8, -.7, .7); } } else c.glA = (c.glA || 0) * (1 - M.min(1, dt * 4));
    if (!c.moving) { c.moved0 = 0; c.spN *= M.exp(-dt * 9); }
    // Zielwerte glaetten
    c.eye += (eyeT - c.eye) * M.min(1, dt * 14); { const lt = c.bl > 0 ? .06 : c.eye; c.lid += (lt - c.lid) * M.min(1, dt * (lt < c.lid ? 38 : 20)); if (c.px == null) { c.px = c.x; c.pz = c.z; } const vxs = dt > 0 ? (c.x - c.px) / dt : 0; c.px = c.x; c.pz = c.z; c.secv += (-110 * c.sec - 10 * c.secv + clamp(vxs, -2.5, 2.5) * -9) * dt; c.sec += c.secv * dt; c.sec = clamp(c.sec, -.6, .6); } c.open += (open - c.open) * M.min(1, dt * 12); c.look += (clamp(c.lookT, -1, 1) - c.look) * M.min(1, dt * 7); c.rip = (c.rip || 0) * (1 - M.min(1, dt * 6)); { const k8 = M.min(1, dt * 8); c.nod += (nodT - c.nod) * k8; c.stretch += (strT - c.stretch) * M.min(1, dt * 5); c.lx += (lxT - c.lx) * k8; c.lz += (lzT - c.lz) * k8; c.earK += (earT - c.earK) * M.min(1, dt * 7);
      const hap = c.st === 'happy' || c.st === 'cheer' || c.st === 'pet' || c.st === 'eat' || c.st === 'cuddle' || c.st === 'play' || c.st === 'giggle' || c.st === 'notice' || c.st === 'eatgo' || c.st === 'fleeplay' || c.sub === 'happy', dn = c.st === 'sad' || c.st === 'hide' || c.st === 'sleep' || c.st === 'held';
      const wA = dn ? (c.st === 'sad' ? 0 : .05) : hap ? (dog ? .85 : .5) : (dog ? .35 : .22), wF = dn ? 1 : hap ? (dog ? 17 : 10) : (dog ? 6 : 2.2); c.wa += (wA - c.wa) * M.min(1, dt * 5); c.wf += (wF - c.wf) * M.min(1, dt * 5); c.wph += dt * c.wf;
      c.earT -= dt; if (c.earT <= 0) { c.earT = rnd(2, 6); c.flick = 1; } c.flick = M.max(0, c.flick - dt * 3.5); if (c.st === 'sad') c.earK += (-1 - c.earK) * M.min(1, dt * 5); }
    if (c.st === 'pet') c.rip = .035;
    c.petAge = c.st === 'pet' ? (c.petAge || 0) + dt : 0; { const rk0 = c.rubK || 0, rt = (c.st === 'pet' && c.petAge > 3.4 && !moth && !turtle) ? 1 : c.st === 'tumble' ? .85 : (c.st === 'giggle' && !moth && !turtle) ? .7 : 0; c.rubK = rk0 + (rt - rk0) * M.min(1, dt * (rt > rk0 ? 3.2 : 5)); if (rt === 1 && !c.rubSnd) { c.rubSnd = 1; heart(c.x, petTop(c) + .1, c.z, true); say(c); zUp(c, '\u266a'); } if (rt < 1) c.rubSnd = 0; if (c.clipRev > 0 && (c.clipRev -= dt) <= 0) { c.clipK = ''; clipSt(c); } }
    // Hoehe (Hopsen) / Falter-Flughoehe
    if (c.pp) { /* Puppet: Hoehe kommt aus dem Snapshot */ } else if (moth) { const base = c.fyT != null ? c.fyT : null; const fly = (c.st === 'sleep' || c.st === 'hide' || c.st === 'sad') ? 0 : (c.st === 'eat' ? .2 : .55 + M.sin(t * 1.6 + c.ph) * .08); if (c.st !== 'fly' && c.st !== 'held') { const target = base != null && (c.st === 'sad' || c.st === 'eatgo' || c.st === 'dizzy') ? base : fly; c.fyT = null; c.y += (target + (c.hopY || 0) - c.y) * M.min(1, dt * 3); c.vy = 0; } }
    else if (c.st !== 'held' && c.st !== 'fly') { c.vy -= 9.5 * dt; c.y += c.vy * dt; if (c.y <= 0) { c.y = 0; if (c.vy < -1.2) { bump(c, -2.2); if (c.vy < -2.4) sfx('critter_thud', c, { intensity: .2 }); } c.vy = 0; } }
    if (c.st !== 'fly') { c.yawA = (c.yawA || 0); }
    // Ausrichtung
    if (c.st === 'giggle' || c.st === 'cheer') { c.yawA = (c.yawA || 0) + c.spinV * dt; c.spinV *= (1 - dt * 3); }
    if (c.st !== 'fly' && c.st !== 'giggle' && c.st !== 'cheer' && !c.chasing) c.yawA = (c.yawA || 0) * (1 - M.min(1, dt * 5));
    const th = (c.moving ? c.hy : (turtle ? (c.hy || 0) * .94 : (c.st === 'idle' || c.st === 'follow' || c.st === 'stare' ? c.glA || 0 : 0))); c.yaw += wrapA(th - c.yaw) * M.min(1, dt * (turtle ? 3 : 7));
    // Falter-Flap, Fell wippen, Bob
    c.bob = bobAmp * M.abs(M.sin(c.ph)); c.bobAmp = bobAmp; if (c.sq > .8) c.sq = .8; if (c.sq < -.5) c.sq = -.5;
    c.retract += ((c.retractT || 0) - c.retract) * M.min(1, dt * 7); if (c.st !== 'sleep' && c.st !== 'shy' && c.st !== 'hide' && c.st !== 'held' && c.st !== 'fly' && c.st !== 'dizzy' && c.st !== 'sad') c.retractT = 0;
    if (c.rock) { c.rockS = lerp(c.rockS || 0, c.rockT || 0, M.min(1, dt * 6)); c.rock.visible = c.rockS > .03; const k = easeBack(c.rockS) * 1; c.rock.scl[0] = c.rock.scl[1] = c.rock.scl[2] = M.max(.001, k); if (c.rockS < .03 && !c.rockT) { c.rock.remove(); c.rock = null; } }
    if (c.trust > c.savedTrust + .08) { c.savedTrust = c.trust; saveTrust(); }
    if (c.E) furAnim(c, dt, t, now);
  }


  // ---- Puppet-Modus (Gast): Position/Zustand kommen aus Snapshots des Hosts (toys.js interpoliert, schreibt c.x/c.z/c.y/c.pp.*); hier nur Animation/Ausdruck
  function puppetEnter(c, st) {
    setSt(c, st, 99); c.t = 99; const moth = c.kind === 'moth', turtle = c.kind === 'turtle';
    if (st === 'cheer' || st === 'giggle' || st === 'happy') { if (st === 'giggle') zUp(c, '\u266a'); say(c); bump(c, 2.2); spark3(c, 5, [1, .85, .45], .3); } else if (st === 'notice') { zUp(c, '!'); sfx('critter_notice', c, { intensity: .5 }); bump(c, 1.4); }
    else if (st === 'sad') say(c, 'critter_sad'); else if (st === 'held') { say(c, 'critter_squeak'); bump(c, 2); } else if (st === 'fly') say(c, 'critter_whirr'); else if (st === 'sleep') c.zz = 0.2; else if (st === 'curs') zUp(c, '?'); else if (st === 'tumble') zUp(c, '\u266a'); else if (st === 'pop') { c.ps = 0; } else if (st === 'stare') { c.stl = .35; }
    if (turtle && st === 'shy') say(c);
  }
  function puppetStep(c, dt, t) {
    const moth = c.kind === 'moth', turtle = c.kind === 'turtle', cat = c.kind === 'cat', dog = c.kind === 'dog', now = nowMs(), pp = c.pp, local = !!(c.hold || c.petUntil > now);
    if (!local && pp.st && pp.st !== c.st) puppetEnter(c, pp.st); if (!local && pp.sub !== undefined && pp.sub !== c.sub) { c.sub = pp.sub; c.subT = 2; if (c.sub === 'yawn') sfx('critter_yawn', c, { intensity: .3 }); }
    c.ps = M.min(1, c.ps + dt * 2.6); c.al = c.ps > .02 ? 1 : 0; if (c.ps <= 0) c.ps = .02;
    c.sqv += (-120 * c.sq - 11 * c.sqv) * dt; c.sq += c.sqv * dt; c.cw = c.cw || 0; c.cw += (c.sq - c.cw) * M.min(1, dt * 9);
    c.blink -= dt; if (c.blink <= 0) { c.bl = .13; c.blink = rnd(1.8, 4.5); } c.bl = M.max(0, (c.bl || 0) - dt); c.subT -= dt; c.noSnd -= dt;
    const H = c.hold; if (H && !H.moved && !H.pet && now - H.t0 > 260 && c.st !== 'held') startPet(c, H);
    let eyeT = 1, open = 0, nodT = 0, lxT = 0, lzT = 0, strT = 0, earT = 0, bobAmp = 0; const t_ = t, st = c.st, sb = c.sub;
    const sp = M.hypot(pp.vx || 0, pp.vz || 0), mvs = sp > .12 && st !== 'sleep' && st !== 'held' && st !== 'fly' && st !== 'pet' && st !== 'pop';
    if (mvs) { c.spN = lerp(c.spN || 0, M.min(sp, 1.5), M.min(1, dt * 6)); c.hdx = pp.vx / sp; c.hdz = pp.vz / sp; c.moving = c.spN; const ph0 = c.ph; c.ph += dt * (4.5 + c.spN * 8); if (M.floor(c.ph / M.PI) !== M.floor(ph0 / M.PI) && c.y < .03) footfall(c); const k = M.min(sp, 2) / M.max(sp, .001);
      c.hy = turtle ? clamp(M.atan2(c.hdx, c.hdz + (c.hdz < 0 ? .5 : 0)), -1.4, 1.4) : clamp(M.atan2(c.hdx * M.min(sp, 2) * k, M.abs(c.hdz * M.min(sp, 2) * k) + .6) * 1.1, -.9, .9); bobAmp = turtle ? .008 : .04; } else { c.moving = 0; c.spN = (c.spN || 0) * M.exp(-dt * 9); }
    if (c.hy == null) c.hy = 0; c.lookT = c.lookT || 0;
    if (st === 'sleep') { eyeT = .04; c.sq += (-.12 + M.sin(t_ * 1.7 + c.ph) * .025 - c.sq) * dt * 2; if (!c.zz || (c.zz -= dt) <= 0) { c.zz = 1.5; zUp(c); } if (turtle) c.retractT = .6; c.lookT *= (1 - dt * 2); }
    else if (st === 'pet') { eyeT = .06; c.sq += (M.sin(t_ * 5) * .05 - .04 - c.sq) * dt * 8; c.rip = .035; c.spin = M.sin(t_ * 26) * .06; nodT = .5; earT = -.8; if (turtle) c.retractT = 0; const P_ = c.hold; if (P_ && P_.cur) { const dx = P_.cur.x - c.x, dz = P_.cur.z - c.z, d = M.hypot(dx, dz) || 1, k = M.min(.1, d * .5); lxT = dx / d * k; lzT = dz / d * k; c.hy = clamp(M.atan2(dx, M.abs(dz) + .7), -.8, .8); c.yaw += wrapA(c.hy * .6 - c.yaw) * M.min(1, dt * 5); } if (!c.hold && !(c.petUntil > now) && !pp.st) { /* lokal beendet */ } c.petTH = (c.petTH || 0) - dt; if (c.petTH <= 0) { c.petTH = .5; heart(c.x + rnd(-.12, .12), petTop(c), c.z); } if (c.hold) petTick(c, dt); }
    else if (st === 'held') { const P = c.hold; if (P) { const g = P.hist[P.hist.length - 1]; c.x += (g.x - c.x) * M.min(1, dt * 18); c.z += (g.z - c.z) * M.min(1, dt * 18); c.y += (.38 - c.y) * M.min(1, dt * 12); } c.sq += (.18 + M.sin(t_ * 9) * .03 - c.sq) * dt * 8; c.spin = M.sin(t_ * 7) * .35; eyeT = 1.12; open = .6; if (turtle) c.retractT = 1; }
    else if (st === 'fly') { eyeT = .7; open = .5; c.yawA = (c.yawA || 0) + (c.spinV || 0) * dt; c.spinV = (c.spinV || 0) * (1 - dt * .8); if (turtle) c.retractT = 1; }
    else if (st === 'dizzy') { eyeT = .55; c.spin = M.sin(t_ * 5) * .7; c.lookT = M.sin(t_ * 9) * .8; c.sq += (M.sin(t_ * 6) * .05 - c.sq) * dt * 6; if (turtle) c.retractT = 1; }
    else if (st === 'cheer') { eyeT = .25; if (M.random() < dt * 1.2) heart(c.x, .55, c.z); } else if (st === 'happy') eyeT = .15; else if (st === 'giggle') { eyeT = .1; c.sq += (M.sin(t_ * 28) * .05 - c.sq) * dt * 10; open = .5; }
    else if (st === 'shy' || st === 'hide' || st === 'hidego') { c.retractT = 1; eyeT = .3; if (st !== 'shy') { eyeT = .5; c.sq += (-.22 - c.sq) * dt * 5; } if (st === 'hidego') bobAmp = .05; }
    else if (st === 'stare') { eyeT = 1.18; c.sq += (.06 - c.sq) * dt * 4; earT = .8; } else if (st === 'notice') { eyeT = 1.25; earT = 1; c.sq += (.1 - c.sq) * dt * 8; }
    else if (st === 'sad') { eyeT = .5; c.sq += (-.3 - c.sq) * dt * 2; c.lookT = 0; if (turtle) c.retractT = .6; }
    else if (st === 'eat' || st === 'eatgo') { eyeT = st === 'eat' ? .35 : 1; open = st === 'eat' ? .1 + M.max(0, M.sin(t_ * 11)) * .6 : 0; nodT = st === 'eat' ? .55 + M.sin(t_ * 14) * .15 : 0; earT = .3; bobAmp = st === 'eatgo' ? .05 : 0; }
    else if (st === 'tumble') { eyeT = .15; open = .55; c.spin = M.sin(t_ * 6.5 + c.ph) * 1.1; c.sq += (M.sin(t_ * 15 + c.ph) * .05 - .1 - c.sq) * dt * 8; }
    else if (st === 'curs') { eyeT = 1.1; earT = .7; bobAmp = c.moving ? .04 : 0; nodT = .25; }
    else if (st === 'cuddle') { eyeT = .12; c.sq += (-.1 + M.sin(t_ * 2.2 + c.ph) * .03 - c.sq) * dt * 3; if (M.random() < dt * .9) heart(c.x, .55, c.z); }
    else if (st === 'sniffo') { eyeT = .75; nodT = .5 + M.sin(t_ * 9) * .25; earT = .5; } else if (st === 'follow') eyeT = .9;
    else if (st === 'play' || st === 'fleeplay') bobAmp = .06; else if (st === 'toyplay') { eyeT = 1.1; bobAmp = .06; open = dog ? .4 : 0; } else if (st === 'toysit') { c.sq += (-.12 - c.sq) * dt * 3; eyeT = .8; } else if (st === 'toygo') { bobAmp = .05; eyeT = 1; }
    else if (st === 'idle' || st === 'walk' || st === 'tocuddle') {
      if (sb === 'look') c.lookT = M.sin(t_ * 1.4 + c.ph) * .85; else if (sb === 'sniff') { c.sqv += M.sin(t_ * 22) * .5 * dt * 60 * .02; bobAmp = .01; c.lookT = M.sin(t_ * 3) * .3; }
      else if (sb === 'groom') { c.spin = M.sin(t_ * 9) * .22; eyeT = .3; if (cat) { nodT = .7; open = M.max(0, M.sin(t_ * 9)) * .25; c.spin = M.sin(t_ * 5) * .1; } }
      else if (sb === 'yawn') { open = M.sin(clamp(1 - c.subT / 1.4, 0, 1) * M.PI); c.sq += (open * .22 - c.sq) * dt * 3; eyeT = 1 - open * .9; } else if (sb === 'sit') { c.sq += (-.12 - c.sq) * dt * 3; c.lookT = M.sin(t_ * .7 + c.ph) * .6; }
      else if (sb === 'nibble') c.limbZ = M.sin(t_ * 5) * .03; else if (sb === 'stretch') { strT = M.sin(clamp(1 - c.subT / 2, 0, 1) * M.PI); eyeT = .35; open = strT > .6 ? .4 : 0; }
      else if (sb === 'chase') { c.yawA = (c.yawA || 0) + dt * 9; c.ph += dt * 14; bobAmp = .03; eyeT = 1.1; c.chasing = 1; } else if (sb === 'pant') { open = .55 + M.sin(t_ * 12) * .2; eyeT = .5; } else if (sb === 'wiggle') { c.sq += M.sin(t_ * 24) * .006; c.spin = M.sin(t_ * 14) * .25; eyeT = .5; } else if (sb === 'happy') { c.sq += M.sin(t_ * 20) * .004; eyeT = .15; }
      if (sb !== 'chase') { c.chasing = 0; if (sb !== 'groom' && sb !== 'wiggle') c.spin = 0; } if (st === 'idle' && !sb) c.lookT *= (1 - dt * 2);
    }
    if (dog && (st === 'happy' || st === 'cheer' || st === 'play' || st === 'fleeplay' || st === 'pet' || st === 'giggle')) open = M.max(open, .5);
    if (st !== 'pet' && st !== 'giggle' && st !== 'sleep') c.rip = 0; if (st !== 'idle' && st !== 'held' && st !== 'pet' && st !== 'dizzy' && st !== 'giggle' && st !== 'sleep' && st !== 'tumble') c.spin = (c.spin || 0) * (1 - M.min(1, dt * 6));
    if (st !== 'fly' && !c.chasing) c.yawA = (c.yawA || 0) * (1 - M.min(1, dt * 5));
    return finish(c, dt, t, eyeT, open, nodT, lxT, lzT, strT, earT, bobAmp);
  }
  function exprOf(c) {
    if (c.exForce) return c.exForce; if (c.pp && c.exNet) return c.exNet; if (c.exT > 0) return c.exN; const s = c.st; if (s === 'dizzy' || s === 'tumble') return 'dizzy'; if (c.stl > 0 || s === 'fly' || s === 'hide' || s === 'hidego' || s === 'held') return 'startled'; if (s === 'sad') return 'sad'; if (s === 'cheer') return 'proud';
    if (s === 'sleep' || c.sub === 'yawn' || (c.sleepy > 0 && (s === 'idle' || s === 'walk'))) return 'sleepy'; if (s === 'pet' || s === 'cuddle') return 'love';
    if (s === 'happy' || s === 'cheer' || s === 'giggle' || s === 'eat' || s === 'eatgo' || s === 'play' || s === 'fleeplay' || c.sub === 'happy' || c.sub === 'bounce' || c.sub === 'wiggle' || c.sub === 'chase') return 'happy';
    if (s === 'toyplay') return 'happy'; if (s === 'stare' || s === 'notice' || s === 'sniffo' || s === 'follow' || s === 'tocuddle' || s === 'toygo' || c.sub === 'look' || c.sub === 'sniff' || c.greet) return 'curious'; return 'neutral';
  }
  const BROW = { proud: 'happy', dizzy: 'worry', startled: 'up', curious: 'curious', happy: 'happy', love: 'happy', sad: 'worry', sleepy: 'n', neutral: 'n' };
  const BROWY = { proud: .006, dizzy: -.002, startled: .012, curious: .004, happy: .006, love: .004, sad: -.004, sleepy: -.008, neutral: 0 };
  function furAnim(c, dt, t, now) { // Ausdruck, Blick (Pupillen folgen Zeiger / Karten / Wesen), Lider, Ohr- und Schwanz-Federn
    const ex = c.ex, k8 = M.min(1, dt * 8), hap = ex === 'happy' || ex === 'love' || ex === 'proud';
    if (c.arcs) { if (c.eye > .4 || !hap) c.arcs = false; } else if (c.eye < .28 && hap) c.arcs = true;
    c.cov = c.arcs ? 0 : clamp(1 - c.lid, 0, 1); c.loveK += ((ex === 'love' ? 1 : 0) - c.loveK) * M.min(1, dt * 6);
    c.brow = BROW[ex] || 'n'; c.browY += (BROWY[ex] - c.browY) * M.min(1, dt * 9);
    // Blick
    let tx = null, tz = null; if (c.lkT > now) { tx = c.lkx; tz = c.lkz; } else if (C3.ptr && now - C3.ptrAt < 4000 && M.hypot(C3.ptr.x - c.x, C3.ptr.z - c.z) < 7) { tx = C3.ptr.x; tz = C3.ptr.z; }
    let gtx, gty; if (tx != null) { const dx = tx - c.x, dz = tz - c.z, d = M.hypot(dx, dz), hy = c.yaw + c.look * .8, lx = M.cos(hy) * dx - M.sin(hy) * dz, lz = M.sin(hy) * dx + M.cos(hy) * dz; gtx = clamp(lx / (d + .25) * 1.5, -1, 1); gty = clamp(-lz / (d + .6) * .8 + .1, -.8, .8); }
    else { c.wdT -= dt; if (c.wdT <= 0) { c.wdT = rnd(.9, 2.8); c.wgx = rnd(-.55, .55); c.wgy = rnd(-.35, .25); } gtx = c.wgx; gty = c.wgy; }
    if (c.st === 'sleep') { gtx = 0; gty = -.5; } if (c.st === 'dizzy') { gtx = M.sin(t * 7); gty = M.cos(t * 7) * .6; }
    c.gx += (gtx - c.gx) * M.min(1, dt * 16); c.gy += (gty - c.gy) * M.min(1, dt * 16);
    // Ohren: Feder-Daempfer (Bewegung / Huepfen schlenkert, Flick-Impuls), Schwanzspitze zieht nach
    const flk = c.flick > .93 && !c.flk_; c.flk_ = c.flick > .5; const imp = flk ? (M.random() < .5 ? -1 : 1) * 7 : 0, mvq = c.moving ? 1 : 0;
    for (let i = 0; i < 2; i++) { const e = i ? c.eR : c.eL, sd = i ? 1 : -1, a0 = c.kind === 'dog' ? (mvq ? M.sin(c.ph * 2 + (i ? 1.4 : 0)) * .3 : 0) + (c.chasing ? M.sin(t * 20 + sd) * .4 : 0) : (c.st === 'pet' ? M.sin(t * 13) * .3 : 0);
      e.v += (-170 * (e.a - a0) - 8 * e.v + (flk && (sd === (imp < 0 ? -1 : 1)) ? M.abs(imp) * sd * 8 : 0) + clamp(c.sqv, -6, 6) * sd * 6 + (c.flick > .1 ? M.sin(t * 50) * c.flick * 30 * sd : 0)) * dt; e.a = clamp(e.a + e.v * dt, -.7, .7);
      e.sqv += (-140 * e.sq - 6 * e.sqv - clamp(c.sqv, -6, 6) * .5) * dt; e.sq = clamp(e.sq + e.sqv * dt, -.2, .2); }
    const tgt = M.sin(c.wph - 1.1) * c.wa * .9 + c.sec * .5; c.tbv += (-110 * (c.tb - tgt) - 6 * c.tbv) * dt; c.tb = clamp(c.tb + c.tbv * dt, -1.1, 1.1); void k8;
  }
  function zUp(c, kind) { const w = W3(); let z = C3.zs.find(q => !q.live); if (!z) { if (C3.zs.length >= 6) return; z = w.addActor({ mesh: zMesh(), pos: [0, 0, 0], visible: false, layer: 'fg' }); C3.zs.push(z); } kind = kind || 'z'; if (kind === '!' && c.st !== 'sleep') clipPlay(c, 'HitRecieve', { loop: false, dur: .4, speed: 1, force: true }); z.kind = kind; z.mesh = kind === '!' ? exclMesh() : kind === '?' ? qMesh() : kind === '\u266a' ? noteMesh() : zMesh(); z.live = z.max = kind === '!' ? 1.1 : kind === 'z' ? 1.8 : 1.5; z.cx = c.x + (kind !== 'z' ? 0 : .12); z.cy = (c.kind === 'turtle' ? .3 : c.kind === 'moth' ? .5 : .62 * c.u / 1.45 + .08) + c.y; z.cz = c.z; z.owner = c; }

  // ---- Darstellung (Actors positionieren)
  function put(a, X, Y, Z, oy, ox, oyy, oz, s0, s1, s2, yw) { const cs = M.cos(oy), sn = M.sin(oy); a.pos[0] = X + cs * ox + sn * oz; a.pos[1] = Y + oyy; a.pos[2] = Z - sn * ox + cs * oz; a.scl[0] = s0; a.scl[1] = s1; a.scl[2] = s2; a.yaw = yw == null ? oy : yw; }

  // ---- Fell-Wesen (Fluffkin / Mewlet / Pupkin): Koerper, Kopf, Gesicht (Augen mit Blick, Lider, Brauen), Pfoten, Ohren / Schwanz mit Federn
  const faceOff = (fx, fy) => [fx, fy * FCS, -fy * FSN];
  function applyFur(c, t, X, Z, by, yaw, u, sx, sy) {
    const P = c.parts, fl = c.kind === 'fluff', dog = c.kind === 'dog', bs = sx * u, E = c.E, nod = c.nod, st = c.stretch; let hx, hy, hz, hyaw, hs1;
    if (fl) { put(P.body, X, by, Z, yaw, 0, 0, 0, bs, sy * u, bs); hs1 = sy * u; hx = X; hy = by + GEO.yc * hs1; hz = Z; hyaw = yaw + c.look * .35; }
    else { put(P.body, X, by, Z, yaw, 0, 0, .02 * u, bs * 1.1, sy * u * 1.06 * (1 - st * .1), bs * 1.12 * (1 + st * .3)); const hoy = ((dog ? .29 : .3) * sy - nod * .075 - st * .11) * u, hoz = ((dog ? .06 : .05) + nod * .05 + st * .08) * u; hx = X + M.sin(yaw) * hoz; hz = Z + M.cos(yaw) * hoz; hy = by + hoy; hs1 = sy * u * (1 - nod * .05); hyaw = yaw + c.look * .8 + (c.ex === 'curious' ? M.sin(t * .9 + c.ph) * .12 : 0); put(P.head, hx, hy, hz, hyaw, 0, 0, 0, bs, hs1, bs); }
    // Gesicht
    const ew = 1 + clamp((c.lid - 1) * .45, 0, .2) + (c.ex === 'startled' ? .08 : 0), arcs = c.arcs, fs = bs * ew, fh = hs1 * ew, F = (a, vis) => { a.visible = vis; put(a, hx, hy, hz, hyaw, 0, 0, 0, fs, fh, fs); };
    F(P.eyes, !arcs); F(P.eyesC, arcs); F(P.face, true); F(P.lids, !arcs && c.cov > .04); F(P.brows, true);
    { const f = faceOff(c.gx * .017 * E.es, c.gy * .011 * E.es), a = P.iris; a.visible = !arcs; a.mesh = c.loveK > .5 ? E.irisL : E.iris; put(a, hx, hy, hz, hyaw, f[0] * fs, f[1] * fh, f[2] * fs, fs, fh, fs); }
    { const k = M.round(clamp(c.cov, 0, 1) * 6); if (P.lids.visible) P.lids.mesh = E.lids(k); const bv = c.brow; if (P.brows.bv !== bv) { P.brows.bv = bv; P.brows.mesh = E.brows(bv); } P.brows.pos[1] += c.browY * hs1; }
    { const mp = c.mpos, o = c.open + (c.ex === 'startled' ? .35 : 0), mo = P.mouth; mo.visible = o > .06; put(mo, hx, hy, hz, hyaw, mp[0] * bs, mp[1] * hs1, mp[2] * bs, bs * (c.ex === 'startled' ? .55 + o * .4 : .62 + o * .55), hs1 * (.3 + o * .85), bs); }
    // Ohren (Federn) und Schwanz (zweigliedrig, Spitze schwingt nach)
    const ek = c.earK, sdv = [-1, 1];
    for (const sd of sdv) { const q = sd < 0 ? P.earL : P.earR, e = sd < 0 ? c.eL : c.eR, sp = e.a, ym = 1 - M.min(.2, M.abs(sp) * .25) + e.sq;
      if (fl) put(q, hx, by, hz, hyaw, sd * .125 * bs, .4 * sy * u, -.03 * u, bs, hs1 * (1 + .15 * ek) * ym, bs, hyaw + sd * (-ek * .3 + .0) + sp + c.sec * .7);
      else if (dog) put(q, hx, hy, hz, hyaw, sd * .155 * bs, .07 * hs1, -.012 * u, bs, hs1 * (1 - .12 * ek) * (1 + e.sq * 2), bs, hyaw + sd * (-.05 + ek * .2) + sp + c.sec * .7);
      else put(q, hx, hy, hz, hyaw, sd * .122 * bs, .12 * hs1, -.02 * u, bs * 1.2, hs1 * 1.2 * (1 + .12 * ek) * ym, bs * 1.2, hyaw + sd * (.12 - ek * .45) + sp + c.sec * .5); }
    const wv = M.sin(c.wph) * c.wa;
    if (fl) put(P.tail, X, by, Z, yaw, M.sin(c.wph) * c.wa * .07 * u, .12 * sy * u, -.21 * bs, bs, sy * u, bs, yaw + wv + c.sec * 1.1);
    else { const ya = yaw + wv * (dog ? 1.1 : .85) + c.sec * 1.1, L = (dog ? .12 : .17) * u, bx = X - M.sin(ya) * .19 * bs - M.sin(yaw) * 0, bz = Z - M.cos(ya) * .19 * bs; put(P.tail, X, by, Z, yaw, 0, .07 * sy * u, -.19 * bs, bs, sy * u, bs, ya); const yb = ya + c.tb;
      put(P.tailB, X + M.sin(yaw) * -.19 * bs - M.sin(ya) * L * bs * 0 + M.sin(ya + 3.14159) * L * bs, by + .07 * sy * u + (dog ? .0 : .05) * u * (1 - .5 * M.abs(c.tb)), Z + M.cos(yaw) * -.19 * bs + M.cos(ya + 3.14159) * L * bs, yaw, 0, 0, 0, bs, sy * u, bs, yb); void bx; void bz; }
    // Pfoten: vorne sichtbar, tapsen beim Gehen; hinten schauen unter dem Koerper hervor
    const mv = c.st === 'held' ? 1.25 : c.moving ? clamp(c.spN * 1.6, .4, 1.2) : 0, fx = fl ? .085 : .072, fz = fl ? .19 : .155, st_ = c.st, pet = st_ === 'pet', cheer = st_ === 'cheer' || st_ === 'giggle', sit = c.sub === 'sit', groom = c.sub === 'groom' && !fl, PH = st_ === 'held' ? t * 15 : c.ph, rk = c.rubK || 0;
    for (const sd of sdv) { const pw = sd < 0 ? P.pawL : P.pawR, ph = PH + (sd < 0 ? 0 : M.PI), lift = mv * M.max(0, M.sin(ph)) * .06, fw = mv * M.cos(ph) * .045;
      let ox = sd * fx * (pet ? .55 : 1), oy = lift, oz = fz + fw; if (pet) { oy = .13 + M.sin(t * 9 + sd) * .015; oz = fz * .8; } if (cheer) { oy = .05 + M.max(0, M.sin(t * 12 + (sd < 0 ? 0 : 2))) * .09; ox = sd * fx * 1.25; } if (rk > .02) { oy = oy * (1 - rk) + (.17 + M.sin(t * 13 + sd * 2.2) * .05) * rk; oz = oz * (1 - rk) + fz * .5 * rk; } if (sit) { oz = fz + .02; ox = sd * fx * .8; } if (groom && sd > 0) { oy = .15; oz = fz * .6; ox = .03; }
      put(pw, X, by, Z, yaw, ox * bs, oy * u + by * 0, oz * bs, bs, sy * u, bs, yaw + sd * (pet ? .25 : 0)); }
    if (!fl) for (const sd of sdv) { const pw = sd < 0 ? P.hindL : P.hindR, ph = PH + (sd < 0 ? M.PI : 0), lift = mv * M.max(0, M.sin(ph)) * .05 + rk * (.12 + M.sin(t * 12 + (sd < 0 ? 0 : 2.4)) * .05), fw = mv * M.cos(ph) * .04;
      put(pw, X, by, Z, yaw, sd * .095 * bs, lift * u, (-.06 + fw) * bs, bs, sy * u, bs, yaw); }
  }
  // Perspektiv-Ausgleich: nahe am Tischrand / an den Seiten wird die Hochachse von der Kamera stark in die Laenge gezogen -> Wesen dort entsprechend flacher bauen (wirkt weich statt verzerrt)
  let PREF = 0, PREFT = 0;
  function persp(c) {
    try {
      const w = W3(), nw = H_now(); if (nw - PREFT > 800 || !PREF) { PREFT = nw; const B = C3.bnd; if (B) { const x = (B.x0 + B.x1) / 2, z = B.z1 - .6, a = w.project(x, 0, z, {}), b = w.project(x, .5, z, {}), h = w.project(x + .5, 0, z, {}); PREF = M.hypot(b.x - a.x, b.y - a.y) / M.max(1, M.hypot(h.x - a.x, h.y - a.y)) || 0; } }
      if (!PREF) return 1; const a = w.project(c.x, 0, c.z, {}), b = w.project(c.x, .5, c.z, {}), h = w.project(c.x + .5, 0, c.z, {}), r = M.hypot(b.x - a.x, b.y - a.y) / M.max(1, M.hypot(h.x - a.x, h.y - a.y)), tg = clamp(PREF / M.max(.01, r), .4, 1);
      c.pf = c.pf == null ? tg : c.pf + (tg - c.pf) * .15; return c.pf;
    } catch (e) { return 1; }
  }
  function H_now() { return Date.now(); }
  function applyC(c, t) {
    const P = c.parts, u = c.u * easeBack(c.ps), vis = c.al > 0, br = M.sin(t * (c.st === 'sleep' ? 1.5 : 2.2) + c.ph) * (c.st === 'sleep' ? .022 : c.st === 'pet' ? .008 : .011), sq = c.sq + br - (c.rubK || 0) * .3, sx = 1 - sq * .45 + (c.rip ? M.sin(t * 40) * c.rip : 0), sy = (1 + sq) * persp(c), yaw = c.yaw + (c.yawA || 0) + (c.spin || 0) + (c.rubK || 0) * M.sin(t * 4.2 + c.ph) * .6, by = c.y + (c.bob || 0);
    if (c.mdl) { applyMdl(c, t, u, sx, 1 + (sy / persp(c) * (1 + (persp(c) - 1) * .4) - 1), yaw, by, vis); return; }
    for (const k in P) P[k].visible = vis; if (!vis) return;
    const sh_ = P.shadow, hh = clamp(c.y * (c.kind === 'moth' ? .6 : 1.2), 0, 1); sh_.pos[0] = c.x; sh_.pos[1] = 0; sh_.pos[2] = c.z; sh_.scl[0] = sh_.scl[2] = u * (1 - hh * .45); sh_.scl[1] = 1; sh_.yaw = 0;
    if (c.kind === 'fluff' || c.kind === 'cat' || c.kind === 'dog') {
      applyFur(c, t, c.x + c.lx, c.z + c.lz, by, yaw, u, sx, sy);
    } else if (c.kind === 'moth') {
      const b = P.body, w = P.wings, fl = c.st === 'sleep' || c.st === 'hide' || c.st === 'sad' ? .15 : c.st === 'eat' ? .5 : 1, f = fl * (.28 + .72 * M.abs(M.sin(t * (c.st === 'sleep' ? 2 : 17 + c.idx))));
      b.pos[0] = c.x; b.pos[1] = by + .06 * u; b.pos[2] = c.z; b.scl[0] = b.scl[2] = u * sx; b.scl[1] = u * sy; b.yaw = yaw; if (b.light) b.light[6] = .5 * (c.st === 'sleep' ? .5 : 1) * (c.st === 'pet' ? 1.6 : 1);
      w.pos[0] = c.x; w.pos[1] = by + .06 * u; w.pos[2] = c.z; w.scl[0] = u * f; w.scl[1] = w.scl[2] = u; w.yaw = yaw;
    } else {
      const s = P.shell, l = P.limbs, rk = 1 - c.retract * .96, sa = 1 + sq * .5;
      s.pos[0] = c.x; s.pos[1] = by; s.pos[2] = c.z; s.scl[0] = s.scl[2] = u * (1 - sq * .3); s.scl[1] = u * sa; s.yaw = yaw;
      l.pos[0] = c.x + M.sin(yaw) * (c.limbZ || 0) * u; l.pos[1] = by * .5; l.pos[2] = c.z + M.cos(yaw) * (c.limbZ || 0) * u; l.scl[0] = l.scl[2] = u * M.max(.05, rk) * (c.st === 'idle' && c.sub === 'nibble' ? 1 : 1); l.scl[1] = u * M.max(.05, rk) * (c.bl > 0 ? 1 : 1); l.yaw = yaw + c.look * .4;
      l.visible = c.retract < .98;
    }
  }
  function effects(dt, t) {
    for (let i = 0; i < C3.hearts.length; i++) { const h = C3.hearts[i]; if (h.life <= 0) { h.a.visible = false; continue; } h.life -= dt; const k = 1 - h.life / h.max; h.y += dt * (.5 - k * .25); h.z += h.vz * dt; h.x += h.vx * dt; const s = easeBack(k * 4) * (h.life < .4 ? h.life / .4 : 1) * h.s; h.a.visible = true; h.a.pos[0] = h.x + M.sin(t * 5 + h.ph) * .03; h.a.pos[1] = h.y; h.a.pos[2] = h.z; h.a.yaw = M.sin(t * 3.2 + h.ph) * .5; h.a.scl[0] = h.a.scl[1] = h.a.scl[2] = M.max(.001, s); }
    for (let i = 0; i < C3.zs.length; i++) { const z = C3.zs[i]; if (!z.live || z.live <= 0) { z.visible = false; z.live = 0; continue; } z.live -= dt; const k = 1 - z.live / z.max, o = z.owner;
      if (z.kind !== 'z') { if (o) { z.cx = o.x; z.cz = o.z; z.cy = o.y + (o.kind === 'turtle' ? .4 : o.kind === 'moth' ? .5 : .68 * o.u / 1.45 + .1); } z.visible = true; z.pos[0] = z.cx; z.pos[1] = z.cy + M.sin(k * 16) * .03 * (1 - k) + k * .12; z.pos[2] = z.cz + .1; const s = easeBack(k * 4) * (z.live < .25 ? z.live / .25 : 1) * 2.3; z.scl[0] = z.scl[1] = z.scl[2] = M.max(.001, s); continue; }
      z.visible = !!(o && o.st === 'sleep'); z.pos[0] = z.cx + k * .12 + M.sin(k * 6) * .02; z.pos[1] = z.cy + k * .3; z.pos[2] = z.cz + .1; const s = (k < .2 ? k / .2 : 1) * (z.live < .5 ? z.live / .5 : 1) * (.7 + k * .6) * 1.8; z.scl[0] = z.scl[1] = z.scl[2] = M.max(.001, s); }
  }
  const NAMES = { fluff: ['Pomo', 'Tuft', 'Mochi', 'Fizz', 'Nubbin', 'Bibi'], cat: ['Mira', 'Whisk', 'Pip', 'Luna', 'Mew', 'Soot'], dog: ['Biscuit', 'Scout', 'Otto', 'Wafer', 'Dash', 'Bram'], moth: ['Glim', 'Lumi', 'Wisp', 'Flicker'], turtle: ['Pebble', 'Moss', 'Tilly', 'Boulder'] };
  function nameOf(c) { if (c.nm && c.nmS === C3.seed) return c.nm; let h = C3.seed >>> 0; for (let i = 0; i < c.id.length; i++) h = M.imul(h ^ c.id.charCodeAt(i), 16777619) >>> 0; const L = NAMES[c.kind] || NAMES.fluff; c.nmS = C3.seed; return (c.nm = L[h % L.length]); }
  function moodOf(c) { const s = c.st; if (s === 'sleep') return ['zZ', 'sleepy']; if (s === 'sad') return ['\u2639', 'sad']; if (s === 'hide' || s === 'hidego' || s === 'shy') return ['!', 'scared']; if (s === 'tumble' || s === 'play' || s === 'fleeplay') return ['\u266a', 'playful']; if (s === 'pet' || s === 'cuddle' || s === 'cheer' || s === 'happy' || s === 'giggle' || s === 'eat') return ['\u2665', 'happy']; if (s === 'notice' || s === 'stare' || s === 'curs' || s === 'sniffo') return ['?', 'curious']; if (s === 'held' || s === 'fly' || s === 'dizzy') return ['!', 'wheee']; return c.trust > .6 ? ['\u2665', 'fond'] : c.trust > .25 ? ['\u266a', 'content'] : ['', 'calm']; }
  function tagStep() {
    let el = C3.tag; if (!el || !el.isConnected) { if (!document.getElementById('rb-tag-css')) { const st = document.createElement('style'); st.id = 'rb-tag-css'; st.textContent = '.rb-crit-tag{position:fixed;left:0;top:0;z-index:29;pointer-events:none;opacity:0;transition:opacity .22s;padding:3px 9px;border-radius:11px;background:rgba(40,28,20,.86);border:1px solid rgba(255,225,160,.45);color:#ffe3a8;font:600 11px/1.2 system-ui,sans-serif;white-space:nowrap;will-change:transform}.rb-crit-tag b{color:#fff;margin-right:5px}'; document.head.appendChild(st); } el = C3.tag = document.createElement('div'); el.className = 'rb-crit-tag'; document.body.appendChild(el); }
    const c = C3.tagC, now = nowMs(), show = !!(c && !c.dead && c.al > 0 && now < C3.tagUntil && !C3.over && !document.hidden && !C3.press);
    if (show) { const w = W3(); w.project(c.x, petTop(c) + .2, c.z, _p); const m = moodOf(c), txt = nameOf(c) + '|' + m[0] + ' ' + m[1]; if (el._t !== txt) { el._t = txt; el.innerHTML = '<b></b><span></span>'; el.firstChild.textContent = nameOf(c); el.lastChild.textContent = m[0] + ' ' + m[1]; } el.style.transform = 'translate(' + _p.x.toFixed(1) + 'px,' + _p.y.toFixed(1) + 'px) translate(-50%,-100%)'; }
    el.style.opacity = show ? '1' : '0';
  }
  let lastWatch = 0;
  function tickAll(dt, t) {
    dt = M.min(dt, .05); if (!C3.on) return; readWorld(); bindEvents(); const now = nowMs(); if (now - lastWatch > 400) { lastWatch = now; watchGame(); snackButton(); }
    const gst = C3.role === 'guest'; try { if (C3.ext.tick) C3.ext.tick(dt, t, gst); } catch (e) { C3.err = String(e && e.stack || e); }
    snackStep(dt); sdStep(t); for (let i = 0; i < C3.cr.length; i++) { const c = C3.cr[i]; try { if (gst) { c.pp = c.pp || {}; puppetStep(c, dt, t); } else { c.pp = null; step(c, dt, t); } } catch (e) { c.err = String(e && e.stack || e); c.st = 'idle'; c.ps = 1; } } try { if (!gst) separate(dt); } catch (e) { C3.err = String(e && e.stack || e); } for (let i = 0; i < C3.cr.length; i++) { const c = C3.cr[i]; try { if (c.mdl) { mdlStep(c, dt); mdlLife(c, dt, t); } applyC(c, t); } catch (e) { c.err = String(e && e.stack || e); c.st = 'idle'; c.ps = 1; } } effects(dt, t); tagStep();
  }
  function poll3() {
    const ok = w3ok() && !!tbl2() && tbl2().offsetWidth > 200;
    if (ok) { if (!C3.on) { C3.on = true; spawn3(); const w = W3(); C3.drv = w.addActor({ update: tickAll }); C3.lastAct = nowMs(); C3.mood = ''; C3.chainN = 0; C3.pts = null; snackButton(); } else if (C3.cr.length !== wantN3()) spawn3(); }
    else if (C3.on) { saveTrust(); despawn3(); }
  }
  setInterval(poll3, 600);

  // ---------------------------------------------------------------- API
  function event(kind) {
    if (!run) return; if (kind === 'conquer') { list.forEach((c, i) => cheer(c, i * .22)); sound('critter_cheer'); } else if (kind === 'hold') { list.forEach((c, i) => { if (c.z < 1) setTimeout(() => hop(c, 150), i * 120); }); } else if (kind === 'combat') { hideUntil = nowMs() + 5200; }
  }
  function setOn(v) { CFG.on = !!v; ls.set('rb.critters', CFG.on ? '1' : '0'); if (!CFG.on) stopDraw(); else schedule(50); }
  function setFoil(v) { CFG.foil = !!v; ls.set('rb.foil', CFG.foil ? '1' : '0'); document.documentElement.classList.toggle('rb-foil-off', !CFG.foil); }
  document.documentElement.classList.toggle('rb-foil-off', !CFG.foil);
  C3.hub = { EXN, EXI, callTo, C3, W3, nrm, dnrm, gp, readWorld, setSt, wake, tap3, petRemote, petBurst, say, sfx, heart, spark3, bump, hop3, zUp, placeSnack, free, nearestFree, anySpot3, spotNear, blockedAt, paused, pickAt, lookAt, rOf, hhOf, busy, emitLocal, coarse, fxMode, easeBack, put, sh, cm, sph, mixc, lock, coat, smoothc, VN, startHeld, snackButton, placeTray, trayDown, sdGhost, dropSnack, AVOID3, BLOCK, HARDBLOCK, S_, ls, rnd, clamp, lerp, nowMs, TAU, SNK, dcf, solid, move };
  RB.Critters = { _hub: C3.hub, _place: placeSnack, _nrm: nrm, _dnrm: dnrm, seed, onLocalEvent, applyRemote, state, setState, roster: n => roster(n == null ? C3.seed : n), _free: free, _cardAt: cardAt, _rOf: rOf, _spot: anySpot3, _read: readWorld, mode: () => C3.on ? '3d' : run ? '2d' : 'off', snack: dropSnack, _c3: C3, _pick: pickAt, event, setOn, setFoil, get on() { return CFG.on; }, get foil() { return CFG.foil; }, get running() { return run; }, _stats: stats, _list: () => list, _wake: () => { schedule(10); } };
  schedule(800);
})(typeof window !== 'undefined' ? window : globalThis);
