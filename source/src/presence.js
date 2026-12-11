(function (root) { const RB = root.RB = root.RB || {};
  // RB.Presence - Nebenkanal fuer Online-Partien (Host/Gast): Gegner-Hand (Cursor in Brett-Koordinaten), Emotes (Wheel/Hotkeys 1-7), Faustgruss, Chat, Critter-Sync.
  // Protokoll: {t:'pres', p:<typ>, ...}  (Session leitet nur t==='pres' hierher; nie im Spielzustand, nie gepuffert, alte Gegenstellen ignorieren unbekannte t)
  //   p:'cur'  b:1 x,y = Brett-Koordinaten (0..1 = Brettflaeche, ausserhalb = Hand/UI; Perspektive/Fenstergroesse egal), z:1 = ueber eigener Hand, d:1 = gedrueckt, n = Sender-ms
  //            ohne b: alte Fensterkoordinaten | off:1 = Cursor versteckt.  Beim Empfaenger gespiegelt (1-x, 1-y). Laeuft ueber den unzuverlaessigen Kanal, wenn vorhanden.
  //   p:'gest' k in GESTS   p:'bumpack' Faustgruss bestaetigt   p:'chat' m (Text <= 200)
  //   p:'seed' n / p:'hi' (Critter-Samen)  p:'crit' ev / p:'cs' s (alt)  p:'csn' s,n,t (v2-Snapshot Host->Gast)  p:'ci' i (v2-Intent Gast->Host)
  const doc = typeof document !== 'undefined' ? document : null;
  const GESTS = { wave: 'Wave', thumbs: 'Thumbs up', clap: 'Clap', point: 'Look here', gg: 'GG', think: 'Hmm...', bump: 'Fist bump' };
  const ORDER = ['wave', 'thumbs', 'clap', 'point', 'gg', 'think', 'bump'];
  const POSE = { wave: 'open', thumbs: 'thumbs', clap: 'clap', point: 'point', gg: 'thumbs', think: 'point', bump: 'fist' };
  const SAY = { wave: 'Hi!', thumbs: 'Nice!', clap: 'Well played!', point: 'Look here!', gg: 'GG', think: 'Hmm...', bump: 'Fist bump?' };
  const SND = { wave: 'draw', thumbs: 'play', clap: 'click', point: 'hover', gg: 'turn', think: 'hover', bump: 'clash' };
  const QUICK = ['GG', 'Nice!', 'Oops', 'Thinking…', 'Your turn'];
  const CFG = { curMs: 33, curMsSlow: 66, delay: 90, extra: 120, idleMs: 2600, gestMs: 1900, bumpWin: 6000, bumpNear: 0.07, csMs: 20000, snapMs: 100, maxEv: 1500, maxCs: 6000, chatMax: 200, chatKeep: 50 };
  const ST = { sess: null, mode: null, active: false, wasPlaying: false, lastOpen: false, seed: null, role: null };
  let prefs = { show: true, hideMine: false, sound: true };
  try { const o = JSON.parse(localStorage.getItem('rb.pres') || 'null'); if (o && typeof o === 'object') prefs = Object.assign(prefs, { show: o.show !== false, hideMine: !!o.hideMine, sound: o.sound !== false }); } catch (e) { /* ignore */ }
  const savePrefs = () => { try { localStorage.setItem('rb.pres', JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clamp01 = v => clamp(v, 0, 1);
  const num = v => typeof v === 'number' && isFinite(v);
  const now = () => Date.now();
  const pnow = () => (root.performance && performance.now) ? performance.now() : Date.now();
  const stats = { sentCur: 0, sentFast: 0, recvCur: 0, recvGest: 0, sentGest: 0, bumps: 0, recvCrit: 0, sentCrit: 0, seeds: 0, sentSnap: 0, recvSnap: 0, sentIntent: 0, recvIntent: 0, sentChat: 0, recvChat: 0 };

  // ---------------------------------------------------------------- Brett-Geometrie (Homographie ueber 4 Eckmarker: funktioniert fuer jede CSS-3D-Ansicht)
  let mk = null;
  function board() { return doc ? doc.querySelector('.bd3d > .tboard') || doc.querySelector('.tboard') : null; }
  let qc = null, qcT = 0;
  function quad(maxAge) {
    const tn = pnow(); if (qc && maxAge && tn - qcT < maxAge && qc.tb === board()) return qc;
    const tb = board(); if (!tb || !tb.offsetWidth) return null;
    if (!mk || mk.parentNode !== tb) {
      mk = doc.createElement('i'); mk.className = 'pr-mk'; mk.setAttribute('aria-hidden', 'true');
      mk.innerHTML = '<b style="left:0;top:0"></b><b style="left:100%;top:0"></b><b style="left:100%;top:100%"></b><b style="left:0;top:100%"></b>'; tb.appendChild(mk);
    }
    const P = []; for (let i = 0; i < 4; i++) { const r = mk.children[i].getBoundingClientRect(); P.push([r.left + r.width / 2, r.top + r.height / 2]); }
    const [x0, y0] = P[0], [x1, y1] = P[1], [x2, y2] = P[2], [x3, y3] = P[3];
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1; let g = 0, h = 0;
    if (Math.abs(den) > 1e-9 && (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9)) { g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den; }
    const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
    // Inverse (Adjunkte)
    const A = e - f * h, B = c * h - b, C = b * f - c * e, D = f * g - d, E = a - c * g, F = c * d - a * f, G = d * h - e * g, H = b * g - a * h, I = a * e - b * d;
    qcT = tn; return qc = {
      tb, P, fwd(u, v) { const w = g * u + h * v + 1; return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w }; },
      inv(x, y) { const w = G * x + H * y + I; return { u: (A * x + B * y + C) / w, v: (D * x + E * y + F) / w }; },
      width: (Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x3, y2 - y3)) / 2
    };
  }
  const fromBoard = (u, v) => { const q = quad(60); if (q) return q.fwd(u, v); return { x: u * (root.innerWidth || 1), y: v * (root.innerHeight || 1) }; };
  const toBoard = (x, y) => { const q = quad(120); if (q) { const p = q.inv(x, y); if (num(p.u) && num(p.v)) return p; } return { u: x / (root.innerWidth || 1), v: y / (root.innerHeight || 1) }; };

  // ---------------------------------------------------------------- Handkunst (SVG, 100x100, Handschuh in Spielerfarbe)
  const SVG_DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
    '<linearGradient id="prg" gradientUnits="userSpaceOnUse" x1="14" y1="4" x2="82" y2="96"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".3" stop-color="var(--pg,#7fe0ff)"/><stop offset="1" stop-color="var(--pg2,#1d7fa8)"/></linearGradient>' +
    '<linearGradient id="prgm" gradientUnits="userSpaceOnUse" x1="14" y1="4" x2="82" y2="96"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".3" stop-color="#ffd88a"/><stop offset="1" stop-color="#b8731c"/></linearGradient>' +
    '<linearGradient id="prc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6e7ae"/><stop offset="1" stop-color="#a4833a"/></linearGradient></defs></svg>';
  const DK = '#0b1826';
  // Silhouette: alle Formen erst dick dunkel (Umriss der Vereinigung), dann gefuellt, dann Details -> saubere Aussenkontur wie bei Comic-Handschuhen
  const R_ = (x, y, w, h, r, tr) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"' + (tr ? ' transform="' + tr + '"' : '') + ' %/>';
  const hand = (shapes, details, cuff) => '<g>' + shapes.map(x => x.replace('%', 'fill="' + DK + '" stroke="' + DK + '" stroke-width="7" stroke-linejoin="round"')).join('') +
    shapes.map(x => x.replace('%', 'fill="url(#prg)"')).join('') + (details || '') + (cuff === false ? '' : '<rect x="22" y="84" width="46" height="13" rx="5" fill="url(#prc)" stroke="' + DK + '" stroke-width="3"/>') + '</g>';
  const LN = d => '<path d="' + d + '" stroke="rgba(8,24,40,.45)" stroke-width="2.4" stroke-linecap="round" fill="none"/>';
  const HL = d => '<path d="' + d + '" stroke="rgba(255,255,255,.7)" stroke-width="3" stroke-linecap="round" fill="none"/>';
  const OUT = (x, y, w, h, r, tr) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"' + (tr ? ' transform="' + tr + '"' : '') + ' fill="none" stroke="rgba(8,24,40,.5)" stroke-width="2.4"/>';
  const openShapes = [R_(24, 46, 50, 40, 16), R_(25, 12, 11.5, 48, 5.75), R_(37.5, 5, 11.5, 55, 5.75), R_(50, 9, 11.5, 51, 5.75), R_(62.5, 21, 11.5, 39, 5.75), R_(8, 50, 14, 34, 7, 'rotate(-35 15 67)')];
  const openDet = LN('M37 28v22M49.5 22v26M62 32v18') + HL('M30 20v22M43 14v24M55 18v22');
  const POSES = {
    thumbs: hand([R_(26, 44, 52, 40, 14), R_(30, 5, 21, 50, 10.5, 'rotate(-7 40 40)')], LN('M44 57h32M44 67h32M44 76h30') + OUT(34, 52, 40, 30, 12) + HL('M36 14v26') + '<rect x="34" y="9" width="11" height="12" rx="4.5" fill="rgba(255,255,255,.75)" transform="rotate(-7 40 40)"/>'),
    open: hand(openShapes, openDet),
    point: hand([R_(26, 44, 52, 40, 14), R_(34, 4, 15, 52, 7.5)], LN('M52 57h24M52 67h24M52 76h22') + OUT(28, 58, 30, 14, 7, 'rotate(8 43 65)') + HL('M39 12v28')),
    fist: hand([R_(18, 32, 64, 52, 20), '<circle cx="31" cy="34" r="9.5" %/>', '<circle cx="44" cy="31" r="9.5" %/>', '<circle cx="57" cy="31" r="9.5" %/>', '<circle cx="70" cy="34" r="9.5" %/>'], LN('M37.5 38v12M50.5 36v12M63.5 38v12') + OUT(26, 58, 48, 17, 8.5) + HL('M26 44v22')),
    clap: '<g class="cl-a" transform-origin="30 70"><g transform="translate(29 54) rotate(22) scale(.64) translate(-46 -52)">' + hand(openShapes, openDet, false) + '</g></g>' +
      '<g class="cl-b" transform-origin="70 70"><g transform="translate(71 54) rotate(-22) scale(-.64 .64) translate(-46 -52)">' + hand(openShapes, openDet, false) + '</g></g>' +
      '<g class="cl-s" stroke="#ffe27a" stroke-width="4" stroke-linecap="round"><path d="M50 6v14M34 12l6 11M66 12l-6 11"/></g>'
  };
  const svgFor = (pose, sz, own) => { const h = '<svg viewBox="0 0 100 100" width="' + (sz || 64) + '" height="' + (sz || 64) + '" aria-hidden="true" class="pr-svg pr-s-' + pose + '">' + POSES[pose] + '</svg>'; return own ? h.split('url(#prg)').join('url(#prgm)') : h; };

  // ---------------------------------------------------------------- Zustand
  const R = { u: 0.5, v: 0.3, sx: 0, sy: 0, buf: [], off: null, seen: 0, shown: false, hz: false, down: false, gest: null, gestAt: 0, offerUntil: 0, bumpAt: 0, pinUntil: 0, hide: false, scale: 1 };   // Gegner-Hand (schon gespiegelt)
  const M = { x: 0, y: 0, u: 0.5, v: 0.7, seen: 0, gest: null, gestAt: 0, offerUntil: 0, bumpAt: 0, sentAt: 0, down: false, tgt: null, pinUntil: 0, trail: 0, hide: false };
  const CH = { msgs: [], unread: 0, open: false, lastSent: 0, recvT: [] };
  let layer = null, rEl = null, mEl = null, btn = null, menu = null, wheel = null, chatBtn = null, chatPanel = null, chatList = null, chatIn = null, bumpBtn = null;
  let raf = 0, lastT = 0, csTimer = 0, snapTimer = 0, pollT = 0, bound = false, critBound = false, lastBumpFx = 0, snapSeq = 0, lastSnapTxt = '', lastSnapAt = 0, lastSnapRecv = -1, lpT = 0, lpXY = null;

  function handEl(cls) {
    const e = doc.createElement('div'); e.className = 'pr-hand ' + cls;
    e.innerHTML = '<div class="pr-tilt"><div class="pr-glove" data-pose="point">' + svgFor('point', 64, cls === 'pr-mine') + '</div></div><div class="pr-tag"></div>';
    return e;
  }
  function setPose(el, pose) {
    const g = el.querySelector('.pr-glove'); if (!g || g.dataset.pose === pose) return;
    g.dataset.pose = pose; g.innerHTML = svgFor(pose, 64, el.classList.contains('pr-mine'));
  }
  function ensureDom() {
    if (!doc || layer) return;
    layer = doc.createElement('div'); layer.id = 'rb-pres'; layer.innerHTML = SVG_DEFS;
    rEl = handEl('pr-remote'); mEl = handEl('pr-mine'); layer.appendChild(rEl); layer.appendChild(mEl);
    bumpBtn = doc.createElement('button'); bumpBtn.type = 'button'; bumpBtn.className = 'pr-bumpbtn'; bumpBtn.hidden = true; bumpBtn.innerHTML = '<b>Bump back!</b><small>click the fist</small>';
    bumpBtn.onclick = e => { e.stopPropagation(); bumpBack(); }; layer.appendChild(bumpBtn);
    doc.body.appendChild(layer);
    btn = doc.createElement('button'); btn.type = 'button'; btn.id = 'rb-pres-btn'; btn.className = 'pr-btn'; btn.setAttribute('aria-label', 'Emotes'); btn.title = 'Emotes (hotkeys 1-7, or right-click / long-press the table). Fist bump with your opponent!';
    btn.innerHTML = svgFor('thumbs', 28, true);
    btn.onclick = e => { e.stopPropagation(); if (wheel && wheel.classList.contains('open')) closeWheel(); else { const r = btn.getBoundingClientRect(); openWheel(r.right + 100, r.top + r.height / 2); } };
    chatBtn = doc.createElement('button'); chatBtn.type = 'button'; chatBtn.id = 'rb-chat-btn'; chatBtn.className = 'pr-btn pr-cbtn'; chatBtn.setAttribute('aria-label', 'Chat'); chatBtn.title = 'Chat with your opponent';
    chatBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="#dff6ff" stroke="#0b1826" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="11.5" r="1.4" fill="#0b1826"/><circle cx="12" cy="11.5" r="1.4" fill="#0b1826"/><circle cx="16" cy="11.5" r="1.4" fill="#0b1826"/></svg><i class="pr-badge" hidden></i>';
    chatBtn.onclick = e => { e.stopPropagation(); toggleChat(); };
    buildWheel(); buildMenu(); buildChat();
    [btn, chatBtn, menu, wheel, chatPanel].forEach(x => doc.body.appendChild(x));
    doc.addEventListener('pointerdown', ev => {
      const t = ev.target;
      if (menu && !menu.hidden && !menu.contains(t) && !(wheel && wheel.contains(t))) menu.hidden = true;
      if (wheel && wheel.classList.contains('open') && !wheel.contains(t) && !btn.contains(t)) closeWheel();
    }, true);
    syncMenu();
  }
  function buildWheel() {
    wheel = doc.createElement('div'); wheel.id = 'rb-pres-wheel'; wheel.className = 'pr-wheel'; wheel.setAttribute('role', 'menu');
    const R0 = 92, n = ORDER.length;
    let html = '<div class="pr-wring"></div>';
    ORDER.forEach((k, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / n;
      html += '<button type="button" class="pr-w' + (k === 'bump' ? ' pr-w-bump' : '') + '" data-g="' + k + '" style="--x:' + Math.round(Math.cos(a) * R0) + 'px;--y:' + Math.round(Math.sin(a) * R0) + 'px;--i:' + i + '" title="' + GESTS[k] + ' (key ' + (i + 1) + ')"><span class="pr-wi">' + svgFor(POSE[k], 38) + '</span><span class="pr-wl">' + GESTS[k] + '</span><kbd>' + (i + 1) + '</kbd></button>';
    });
    html += '<button type="button" class="pr-wc" data-cog="1" title="Options"><span>⚙</span></button>';
    wheel.innerHTML = html;
    wheel.addEventListener('click', ev => {
      ev.stopPropagation(); const g = ev.target.closest && ev.target.closest('[data-g]');
      if (g) { closeWheel(); gesture(g.dataset.g); return; }
      if (ev.target.closest && ev.target.closest('[data-cog]')) { closeWheel(); syncMenu(); menu.hidden = false; }
    });
    wheel.addEventListener('contextmenu', ev => ev.preventDefault());
  }
  function openWheel(cx, cy) {
    if (!wheel || !ST.active) return; const W = root.innerWidth || 800, H = root.innerHeight || 600, m = 104;
    cx = clamp(cx, m + 20, W - m - 20); cy = clamp(cy, m + 20, H - m - 20); wheel.style.left = cx + 'px'; wheel.style.top = cy + 'px';
    if (menu) menu.hidden = true; wheel.classList.add('open');
  }
  function closeWheel() { if (wheel) wheel.classList.remove('open'); }
  function buildMenu() {
    menu = doc.createElement('div'); menu.id = 'rb-pres-menu'; menu.className = 'pr-menu'; menu.hidden = true;
    menu.innerHTML = '<label class="pr-o"><input type="checkbox" data-o="show"> Show opponent\'s hand</label><label class="pr-o"><input type="checkbox" data-o="hideMine"> Hide my cursor</label><label class="pr-o"><input type="checkbox" data-o="sound"> Emote &amp; chat sounds</label>';
    menu.addEventListener('click', ev => ev.stopPropagation());
    menu.addEventListener('change', ev => { const o = ev.target && ev.target.dataset && ev.target.dataset.o; if (!o) return; prefs[o] = !!ev.target.checked; savePrefs(); onPrefs(); });
  }
  function syncMenu() { if (!menu) return; menu.querySelectorAll('[data-o]').forEach(i => { i.checked = !!prefs[i.dataset.o]; }); }
  function onPrefs() {
    if (prefs.hideMine) send({ p: 'cur', off: 1 }); else { M.sentAt = 0; }
    wake();
  }

  // ---------------------------------------------------------------- Senden (Cursor in Brett-Koordinaten, ~30 Hz ueber den schnellen Kanal)
  function send(o, fast) { const s = ST.sess; if (!s || !s.sendPresence) return false; return s.sendPresence(o, fast); }
  const fastOk = () => { const s = ST.sess; return !!(s && s.hasFastPresence && s.hasFastPresence()); };
  function onMove(ev) {
    if (!ST.active || !doc) return;
    M.x = ev.clientX; M.y = ev.clientY; M.seen = now(); M.tgt = ev.target; if (ev.type === 'pointerdown') M.down = true;
    pushCur();
  }
  function pushCur() {
    if (prefs.hideMine) return;
    const t = pnow(), gap = fastOk() ? CFG.curMs : CFG.curMsSlow;
    if (t - M.sentAt < gap) { if (!M.trail) M.trail = setTimeout(() => { M.trail = 0; pushCur(); }, gap - (t - M.sentAt) + 2); return; }
    M.sentAt = t; sendCur();
  }
  function sendCur() {
    const p = toBoard(M.x, M.y); M.u = p.u; M.v = p.v;
    const hz = !!(M.tgt && M.tgt.closest && M.tgt.closest('.hand-me, .m-fanact, .action, .m-fancancel'));
    const o = { p: 'cur', b: 1, x: Math.round(clamp(p.u, -0.6, 1.6) * 1000) / 1000, y: Math.round(clamp(p.v, -0.6, 1.8) * 1000) / 1000, n: Math.round(pnow()) };
    if (hz) o.z = 1; if (M.down) o.d = 1;
    stats.sentCur++; if (send(o, true)) { if (fastOk()) stats.sentFast++; }
    nearCheck();
  }
  function onUp() { M.down = false; if (ST.active && !prefs.hideMine) { M.sentAt = 0; sendCur(); } clearTimeout(lpT); }
  function gesture(k) {
    if (!GESTS[k] || !ST.active) return false;
    const t = now();
    if (k === 'bump' && R.offerUntil > t) { bumpBack(); return true; }     // Gegner bietet gerade an: gleiche Emote = zurueckstossen
    M.gest = k; M.gestAt = t; stats.sentGest++;
    if (k === 'bump') { M.bumpAt = t; M.offerUntil = t + CFG.bumpWin; }
    send({ p: 'gest', k });
    playGest(mEl, k); sound(k); showEmote('me', k);
    if (k === 'bump') checkBump();
    wake(); return true;
  }
  function bumpBack() { if (!R.offerUntil || R.offerUntil < now()) return; send({ p: 'bumpack' }); bumpFx(); }
  function sound(k) { if (!prefs.sound) return; try { if (root.RB && RB.Audio && RB.Audio.play) RB.Audio.play(SND[k] || 'click'); } catch (e) { /* ignore */ } }
  function playGest(el, k) {
    if (!el) return;
    setPose(el, POSE[k] || 'point'); el.dataset.gest = k; el.classList.remove('pr-go'); void el.offsetWidth; el.classList.add('pr-go');
    clearTimeout(el._gt); el._gt = setTimeout(() => { el.classList.remove('pr-go'); delete el.dataset.gest; setPose(el, 'point'); if (el === mEl) { M.gest = null; } else { R.gest = null; } wake(); }, k === 'bump' ? CFG.bumpWin : CFG.gestMs);
  }
  // Grosse Sprechblase am Spieler-Portrait: Handkunst + Text
  function showEmote(side, k, text) {
    if (!layer) return; const old = layer.querySelector('.pr-emo.' + side); if (old) old.remove();
    const e = doc.createElement('div'); e.className = 'pr-emo ' + side; e.dataset.k = k || '';
    e.innerHTML = (k ? '<span class="pr-ei">' + svgFor(POSE[k], 56, side === 'me') + '</span>' : '') + '<b>' + esc(text || SAY[k] || '') + '</b>';
    const tag = doc.querySelector('.ntag.' + (side === 'me' ? 'me' : 'opp')), W = root.innerWidth || 800, H = root.innerHeight || 600;
    let x = side === 'me' ? W * 0.22 : W * 0.22, y = side === 'me' ? H * 0.72 : H * 0.2;
    if (tag) { const r = tag.getBoundingClientRect(); if (r.width) { x = r.right + 8; y = r.top + r.height / 2; } }
    e.style.left = clamp(x, 6, W - 170) + 'px'; e.style.top = clamp(y, 40, H - 90) + 'px'; layer.appendChild(e);
    setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 400); }, k ? 2300 : 4200);
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------------------------------------------------------- Empfangen
  const rate = { t: 0, n: 0 };
  function incoming(s, m) {
    if (!m || typeof m.p !== 'string') return;
    if (s !== ST.sess) return;
    const t = now(); if (t - rate.t > 1000) { rate.t = t; rate.n = 0; } if (++rate.n > 160) return;     // Flutschutz
    switch (m.p) {
      case 'cur': {
        if (m.off === 1) { R.hide = true; R.seen = 0; wake(); break; }
        if (!num(m.x) || !num(m.y)) break;
        R.hide = false; stats.recvCur++; R.seen = t;
        const ts = num(m.n) ? m.n : null, pn = pnow();
        let u = m.x, v = m.y; if (!m.b) { /* alte Fensterkoordinaten: grob als Brett nehmen */ u = clamp01(u); v = clamp01(v); }
        u = 1 - clamp(u, -0.6, 1.6); v = 1 - clamp(v, -0.6, 1.8);
        let st = ts;
        if (st === null) st = pn; else { const o = pn - st; R.off = R.off === null || o < R.off ? o : R.off + (o - R.off) * 0.02; }
        const b = R.buf; if (b.length && st <= b[b.length - 1].t) { if (st < b[b.length - 1].t - 500) b.length = 0; else break; }   // unordered: Nachzuegler verwerfen
        b.push({ t: st, u, v, z: m.z === 1, d: m.d === 1 }); if (b.length > 24) b.shift();
        if (!R.shown) { R.u = u; R.v = v; R.shown = true; }
        wake(); break;
      }
      case 'gest':
        if (typeof m.k !== 'string' || !GESTS[m.k]) break;
        stats.recvGest++; R.gest = m.k; R.gestAt = t; R.seen = t; ensureDom();
        if (prefs.show) { playGest(rEl, m.k); sound(m.k); showEmote('opp', m.k); }
        if (m.k === 'bump') { R.bumpAt = t; R.offerUntil = t + CFG.bumpWin; M.offerUntil && checkBump(); offerPrompt(); }
        wake(); break;
      case 'bumpack': if (t - lastBumpFx > 1500) bumpFx(); break;
      case 'chat': onChat(m); break;
      case 'seed': if (ST.mode === 'guest' && num(m.n)) applySeed(m.n | 0); break;
      case 'hi': if (ST.mode === 'host') { sendSeed(); sendSnap(true); } break;
      case 'crit': stats.recvCrit++; if (!v2() && m.ev !== undefined && JSON.stringify(m.ev).length <= CFG.maxEv) crit('applyRemote', m.ev); break;
      case 'cs': if (!v2() && ST.mode === 'guest' && m.s !== undefined && JSON.stringify(m.s).length <= CFG.maxCs) crit('setState', m.s); break;
      case 'csn': {
        const c = v2(); if (!c || ST.mode !== 'guest' || m.s === undefined || !num(m.n)) break;
        if (m.n <= lastSnapRecv && m.n > lastSnapRecv - 1000) break;     // alt (unordered)
        lastSnapRecv = m.n; stats.recvSnap++;
        try { c.applySnapshot(m.s); } catch (e) { /* ignore */ }     // tMs = Empfangszeit (Standard: jetzt)
        break;
      }
      case 'ci': {
        const c = v2(); if (!c || ST.mode !== 'host' || m.i === undefined) break;
        try { if (JSON.stringify(m.i).length <= CFG.maxEv) { stats.recvIntent++; c.applyIntent(m.i, true); } } catch (e) { /* ignore */ }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Faustgruss
  const OFFER = { u: 0.5, v: 0.58 };      // Angebotsposition der eigenen Faust (eigene Sicht); beim Gegner gespiegelt
  function checkBump() {
    const t = now();
    if (M.offerUntil > t && R.offerUntil > t && t - lastBumpFx > 1500) { send({ p: 'bumpack' }); bumpFx(); }
  }
  function offerPrompt() { ensureDom(); if (prefs.show) { bumpBtn.hidden = false; bumpBtn.classList.remove('pr-pop'); void bumpBtn.offsetWidth; bumpBtn.classList.add('pr-pop'); } }
  function nearCheck() {     // Gegner bietet an: meine reale Hand beruehrt die Faust
    const t = now(); if (!R.offerUntil || t > R.offerUntil || t - lastBumpFx < 1500 || !R.shown) return;
    if (Math.hypot(M.u - (1 - OFFER.u), M.v - (1 - OFFER.v)) < CFG.bumpNear * 1.6) bumpBack();
  }
  function bumpFx() {
    ensureDom(); lastBumpFx = now(); M.bumpAt = R.bumpAt = 0; M.offerUntil = R.offerUntil = 0; stats.bumps++;
    R.pinUntil = M.pinUntil = now() + 1300; bumpBtn.hidden = true;
    [rEl, mEl].forEach(e => { clearTimeout(e._gt); delete e.dataset.gest; e.classList.remove('pr-go'); }); M.gest = null; R.gest = null;
    setPose(rEl, 'fist'); setPose(mEl, 'fist'); rEl.classList.add('pr-bumped', 'pr-flip'); mEl.classList.add('pr-bumped');
    const c = fromBoard(0.5, 0.5); setTimeout(() => burst(c.x, c.y), 230);
    setTimeout(() => { rEl.classList.remove('pr-bumped', 'pr-flip'); mEl.classList.remove('pr-bumped'); setPose(rEl, 'point'); setPose(mEl, 'point'); }, 1300);
    sound('bump'); setTimeout(() => sound('bump'), 40); setTimeout(() => { if (prefs.sound) try { RB.Audio.play('score'); } catch (e) { /* ignore */ } }, 160);
    showEmote('me', 'bump', 'BUMP!'); showEmote('opp', 'bump', 'BUMP!');
    wake();
  }
  function burst(x, y) {
    if (!layer) return;
    const box = doc.createElement('div'); box.className = 'pr-burst'; box.style.left = x + 'px'; box.style.top = y + 'px';
    const cols = ['#ffd45e', '#7fe0ff', '#ff7ab8', '#9dff9a', '#fff', '#ffb04a'];
    let html = '<i class="pr-ring"></i><i class="pr-ring r2"></i><b class="pr-pow">BUMP!</b>';
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 130, c = cols[i % cols.length], sp = i % 3 === 0;
      html += '<i class="' + (sp ? 'pr-spark' : 'pr-conf') + '" style="--dx:' + Math.round(Math.cos(a) * d) + 'px;--dy:' + Math.round(Math.sin(a) * d - 20) + 'px;--r:' + Math.round(Math.random() * 720 - 360) + 'deg;--c:' + c + ';--dl:' + Math.round(Math.random() * 90) + 'ms"></i>';
    }
    box.innerHTML = html; layer.appendChild(box); setTimeout(() => { if (box.parentNode) box.parentNode.removeChild(box); }, 1800);
  }

  // ---------------------------------------------------------------- Anzeige (Interpolation + kurze Extrapolation)
  function wake() { if (!raf && doc) { lastT = 0; raf = requestAnimationFrame(frame); } }
  function nameOf() { try { const v = ST.sess && ST.sess.view; return v && v.players && v.players[1 - v.me] ? String(v.players[1 - v.me].name || '') : ''; } catch (e) { return ''; } }
  function sample() {      // gewuenschte Position der Gegnerhand (Brett-Koordinaten, schon gespiegelt)
    const b = R.buf; if (!b.length) return null; const last = b[b.length - 1];
    if (R.off === null || b.length < 2) return last;
    const rt = pnow() - R.off - CFG.delay;
    if (rt >= last.t) {      // Extrapolation mit der Geschwindigkeit der letzten Abtastung, hoechstens CFG.extra ms
      const p = b[b.length - 2], dt = last.t - p.t; if (dt <= 0 || dt > 250) return last;
      const k = Math.min(rt - last.t, CFG.extra) / dt; return { u: last.u + (last.u - p.u) * k, v: last.v + (last.v - p.v) * k, z: last.z, d: last.d };
    }
    for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= rt) { const a = b[i - 1], c = b[i], k = (rt - a.t) / Math.max(1, c.t - a.t); return { u: a.u + (c.u - a.u) * k, v: a.v + (c.v - a.v) * k, z: c.z, d: c.d }; }
    return b[0];
  }
  function frame(ts) {
    raf = 0; if (!layer) return;
    const dt = lastT ? Math.min(0.1, (ts - lastT) / 1000) : 0.016; lastT = ts;
    const t = now(), W = root.innerWidth || 1, H = root.innerHeight || 1, q = quad(40);
    const scr = (u, v) => q ? q.fwd(u, v) : { x: u * W, y: v * H };
    let smp = sample(), pinned = t < R.pinUntil, offer = R.offerUntil > t;
    let tx, ty, sc = 1, k = 1 - Math.exp(-dt * 26);
    if (smp) { R.u = smp.u; R.v = smp.v; R.hz = !!smp.z; R.down = !!smp.d; }
    const c0 = scr(0.5, 0.5);
    if (pinned) { tx = c0.x - 30; ty = c0.y; k = 1 - Math.exp(-dt * 24); }
    else if (offer) { const p = scr(1 - OFFER.u, 1 - OFFER.v); tx = p.x; ty = p.y; k = 1 - Math.exp(-dt * 14); }
    else if (R.hz) { const oh = doc.querySelector('.ohand'), r = oh && oh.getBoundingClientRect(); if (r && r.width) { tx = r.left + clamp01(R.u) * r.width; ty = r.top + r.height * 0.45; } else { const p = scr(R.u, R.v); tx = p.x; ty = Math.max(14, p.y); } }
    else { const p = scr(R.u, R.v); tx = p.x; ty = p.y; if (q) { const p2 = q.fwd(R.u + 0.04, R.v); sc = clamp(Math.abs(p2.x - p.x) / (0.04 * q.width) || 1, 0.55, 1.5); } }
    if (!R.sx && !R.sy) { R.sx = tx; R.sy = ty; }
    if (pinned || offer || R.hz) { R.sx += (tx - R.sx) * k; R.sy += (ty - R.sy) * k; } else { R.sx = tx; R.sy = ty; }     // Interpolation steckt schon in sample(); hier nur sanft glaetten
    if (!pinned && !offer && !R.hz) { const s2 = 1 - Math.exp(-dt * 40); R.dx = (R.dx === undefined ? tx : R.dx + (tx - R.dx) * s2); R.dy = (R.dy === undefined ? ty : R.dy + (ty - R.dy) * s2); R.sx = R.dx; R.sy = R.dy; } else { R.dx = R.sx; R.dy = R.sy; }
    R.scale = sc;
    const idle = t - R.seen > CFG.idleMs, vis = ST.active && prefs.show && R.shown && !R.hide && (!idle || pinned || offer || !!R.gest);
    rEl.classList.toggle('pr-on', vis); rEl.classList.toggle('pr-hz', R.hz && !pinned && !offer); rEl.classList.toggle('pr-dn', R.down);
    rEl.style.transform = 'translate3d(' + R.sx.toFixed(1) + 'px,' + R.sy.toFixed(1) + 'px,0) scale(' + sc.toFixed(2) + ')';
    const nm = nameOf(); const tg = rEl.querySelector('.pr-tag'); if (tg.textContent !== nm) tg.textContent = nm;
    // Faustgruss-Aufforderung an der Faust des Gegners
    if (bumpBtn) { const on = offer && !pinned && prefs.show; if (bumpBtn.hidden === on) bumpBtn.hidden = !on; if (on) { bumpBtn.style.transform = 'translate3d(' + (R.sx - 52) + 'px,' + (R.sy + 52) + 'px,0)'; } }
    // eigene Hand: nur waehrend einer Geste sichtbar
    let mx = M.x, my = M.y; const moff = M.offerUntil > t;
    if (pinned) { mx = c0.x + 30; my = c0.y; } else if (moff) { const p = scr(OFFER.u, OFFER.v); mx = p.x; my = p.y; }
    const mvis = ST.active && (!!M.gest || pinned || moff); mEl.classList.toggle('pr-on', mvis);
    mEl.style.transform = 'translate3d(' + mx.toFixed(1) + 'px,' + my.toFixed(1) + 'px,0)';
    if (moff) mEl.classList.add('pr-off'); else mEl.classList.remove('pr-off');
    const moving = R.buf.length && (R.off !== null ? pnow() - R.off - CFG.delay < R.buf[R.buf.length - 1].t + 400 : false);
    if (vis || mvis || pinned || offer || moving) raf = requestAnimationFrame(frame);
    else if (R.shown && !idle) raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- Chat (zuverlaessiger Kanal, nur Text)
  function buildChat() {
    chatPanel = doc.createElement('div'); chatPanel.id = 'rb-chat'; chatPanel.className = 'pr-chat'; chatPanel.setAttribute('role', 'dialog'); chatPanel.setAttribute('aria-label', 'Chat');
    chatPanel.innerHTML = '<div class="pc-h"><b>Chat</b><small></small><button type="button" class="pc-x" aria-label="Close chat">✕</button></div><div class="pc-l" aria-live="polite"></div>' +
      '<div class="pc-q">' + QUICK.map(q => '<button type="button" class="pc-c" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' +
      '<form class="pc-f"><input type="text" class="pc-i" maxlength="' + CFG.chatMax + '" placeholder="Message …" autocomplete="off" enterkeyhint="send" aria-label="Chat message"><button type="submit" class="pc-s">Send</button></form>';
    chatList = chatPanel.querySelector('.pc-l'); chatIn = chatPanel.querySelector('.pc-i');
    chatPanel.querySelector('.pc-x').onclick = e => { e.stopPropagation(); toggleChat(false); };
    chatPanel.querySelector('.pc-q').onclick = e => { const c = e.target.closest && e.target.closest('[data-q]'); if (c) { e.stopPropagation(); chat(c.dataset.q); } };
    chatPanel.querySelector('.pc-f').onsubmit = e => { e.preventDefault(); const v = chatIn.value; if (chat(v)) chatIn.value = ''; };
    chatIn.addEventListener('keydown', e => {      // Tippen loest nie Spiel-Hotkeys aus
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); toggleChat(false); }
    });
    ['keyup', 'keypress'].forEach(t => chatIn.addEventListener(t, e => e.stopPropagation()));
    ['pointerdown', 'click', 'contextmenu'].forEach(t => chatPanel.addEventListener(t, e => e.stopPropagation()));
  }
  function toggleChat(on) {
    if (!chatPanel) return; CH.open = on === undefined ? !CH.open : !!on; chatPanel.classList.toggle('open', CH.open);
    if (CH.open) { CH.unread = 0; renderBadge(); renderChat(); closeWheel(); setTimeout(() => { try { chatIn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 30); }
    else if (doc.activeElement === chatIn) chatIn.blur();
  }
  function renderBadge() { if (!chatBtn) return; const b = chatBtn.querySelector('.pr-badge'); b.hidden = !CH.unread; b.textContent = CH.unread > 9 ? '9+' : String(CH.unread); }
  const clock = t => { const d = new Date(t); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); };
  function renderChat() {
    if (!chatList) return; chatPanel.querySelector('.pc-h small').textContent = nameOf() ? 'with ' + nameOf() : '';
    chatList.textContent = '';
    if (!CH.msgs.length) { const e = doc.createElement('div'); e.className = 'pc-e'; e.textContent = 'No messages yet. Say hi!'; chatList.appendChild(e); }
    CH.msgs.forEach(m => {
      const d = doc.createElement('div'); d.className = 'pc-m ' + (m.me ? 'me' : 'opp');
      const hd = doc.createElement('span'); hd.className = 'pc-n'; hd.textContent = m.name; const tm = doc.createElement('time'); tm.textContent = clock(m.t);
      const tx = doc.createElement('span'); tx.className = 'pc-t'; tx.textContent = m.text;     // nur Text, nie HTML
      d.appendChild(hd); d.appendChild(tm); d.appendChild(tx); chatList.appendChild(d);
    });
    chatList.scrollTop = chatList.scrollHeight;
  }
  const cleanText = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CFG.chatMax);
  function addMsg(me, text, name) {
    CH.msgs.push({ me, text, name: name || (me ? 'You' : (nameOf() || 'Opponent')), t: now() }); while (CH.msgs.length > CFG.chatKeep) CH.msgs.shift();
    renderChat(); if (!CH.open && !me) { CH.unread++; renderBadge(); }
    ensureDom(); showEmote(me ? 'me' : 'opp', null, text.length > 70 ? text.slice(0, 68) + '…' : text);
  }
  function chat(text) {
    if (!ST.active) return false; const s = cleanText(text); if (!s) return false;
    const t = now(); if (t - CH.lastSent < 600) return false; CH.lastSent = t;
    if (!send({ p: 'chat', m: s })) return false;
    stats.sentChat++; addMsg(true, s); return true;
  }
  function onChat(m) {
    if (typeof m.m !== 'string') return; const s = cleanText(m.m); if (!s) return;
    const t = now(); CH.recvT = CH.recvT.filter(x => t - x < 5000); if (CH.recvT.length >= 8) return; CH.recvT.push(t);
    stats.recvChat++; ensureDom(); addMsg(false, s);
    if (prefs.sound) try { RB.Audio.play('draw'); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- Hotkeys / Wheel-Ausloeser
  function onKeyDown(e) {
    if (!ST.active || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target, tag = tg && tg.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tg && tg.isContentEditable)) return;
    if (e.key === 'Escape') { if (wheel && wheel.classList.contains('open')) { closeWheel(); e.stopPropagation(); } else if (CH.open) { toggleChat(false); e.stopPropagation(); } else if (menu && !menu.hidden) { menu.hidden = true; } return; }
    if (/^[1-7]$/.test(e.key)) {
      const n = +e.key;
      if (!(wheel && wheel.classList.contains('open')) && doc.querySelector('.decide [data-act="option-' + (n - 1) + '"], .prompt [data-act="option-' + (n - 1) + '"]')) return;   // Spiel-Hotkey hat Vorrang
      if (S_modalOpen()) return;
      closeWheel(); gesture(ORDER[n - 1]); e.stopPropagation(); e.preventDefault();
    }
  }
  const S_modalOpen = () => { try { const s = RB.UI && RB.UI._S; return !!(s && (s.modal || s.settingsEl)); } catch (e) { return false; } };
  const emptyBoard = t => !!(t && t.closest && t.closest('.table, .tboard, .bd3d') && !t.closest('.card, .cw, button, input, a, .hand-me, .ohand, .modal, .popover, .prompt, .decide, .pr-wheel, .pr-chat, .evbar, .action, .m-fanact, .critter-ui'));
  function onCtx(e) { if (!ST.active || !emptyBoard(e.target)) return; e.preventDefault(); e.stopPropagation(); openWheel(e.clientX, e.clientY); }
  function onLpDown(e) {
    if (!ST.active || e.pointerType !== 'touch' || !emptyBoard(e.target)) return; clearTimeout(lpT); lpXY = [e.clientX, e.clientY];
    lpT = setTimeout(() => { if (lpXY) openWheel(lpXY[0], lpXY[1]); lpXY = null; }, 560);
  }
  function onLpMove(e) { if (lpXY && Math.hypot(e.clientX - lpXY[0], e.clientY - lpXY[1]) > 12) { clearTimeout(lpT); lpXY = null; } }

  // ---------------------------------------------------------------- Critter-Sync: v2 (Autoritaet: Host sendet Snapshots, Gast sendet Intents) mit Rueckfall auf alte Ereignisse
  const C = () => (root.RB && RB.Critters) || null;
  const v2 = () => { const c = C(); return c && typeof c.setRole === 'function' && typeof c.snapshot === 'function' && typeof c.applySnapshot === 'function' && typeof c.applyIntent === 'function' ? c : null; };
  function crit(fn, a) { try { const c = C(); if (c && typeof c[fn] === 'function') return c[fn](a); } catch (e) { /* ignore */ } }
  function applySeed(n) { ST.seed = n; stats.seeds++; crit('seed', n); }
  function sendSeed() {
    if (ST.mode !== 'host') return;
    if (ST.seed === null) ST.seed = (Math.random() * 0x7fffffff) | 0;
    send({ p: 'seed', n: ST.seed }); crit('seed', ST.seed);
  }
  function setRole(r) { const c = v2(); ST.role = r; if (c) { try { c.setRole(r); } catch (e) { /* ignore */ } } }
  function bindCritters() {
    const c = C(); if (!c) return;
    if (v2()) {
      setRole(ST.mode);
      if (!critBound && ST.mode === 'guest' && typeof c.onIntent === 'function') {
        try { c.onIntent(i => { if (!ST.active || ST.mode !== 'guest' || i === undefined) return; try { if (JSON.stringify(i).length > CFG.maxEv) return; } catch (e) { return; } stats.sentIntent++; send({ p: 'ci', i }); }); critBound = true; } catch (e) { /* ignore */ }
      }
      if (!snapTimer && ST.mode === 'host') snapTimer = setInterval(() => sendSnap(false), CFG.snapMs);
      return;
    }
    if (critBound || typeof c.onLocalEvent !== 'function') return;
    try { c.onLocalEvent(ev => { if (!ST.active || ev === undefined) return; try { if (JSON.stringify(ev).length > CFG.maxEv) return; } catch (e) { return; } stats.sentCrit++; send({ p: 'crit', ev }); }); critBound = true; } catch (e) { /* ignore */ }
  }
  function sendSnap(force) {
    const c = v2(); if (!c || ST.mode !== 'host' || !ST.active) return;
    try {
      const s = c.snapshot(); if (s === undefined || s === null) return; const txt = JSON.stringify(s), t = now();
      if (!force && txt === lastSnapTxt && t - lastSnapAt < 1000) return;
      lastSnapTxt = txt; lastSnapAt = t;
      const o = { p: 'csn', s, n: ++snapSeq, t: Math.round(pnow()) }; stats.sentSnap++;
      send(o, txt.length < 1100);      // klein: unzuverlaessig/unordered (der naechste Snapshot ersetzt ihn), gross: zuverlaessig
    } catch (e) { /* ignore */ }
  }
  function sendCs() {      // alt: grober Zustand
    if (ST.mode !== 'host' || !ST.active || v2()) return;
    const c = C(); if (!c || typeof c.state !== 'function') return;
    try { const s = c.state(); if (s !== undefined && JSON.stringify(s).length <= CFG.maxCs) send({ p: 'cs', s }); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- Lebenszyklus
  function poll() {
    const s = ST.sess; if (!s) return;
    const playing = s.status === 'playing' || s.status === 'gameover';
    const open = !!(s.peer && (s.peer.state === undefined || s.peer.state === 'open')) && playing;
    if (playing && !ST.active) activate(); else if (!playing && ST.active) deactivate();
    if (ST.active) {
      if (!critBound || !ST.role) bindCritters();
      if (s.status === 'playing' && !ST.wasPlaying) { ST.wasPlaying = true; setRole(ST.mode); if (ST.mode === 'host') { ST.seed = null; sendSeed(); sendSnap(true); } else send({ p: 'hi' }); }
      if (s.status === 'gameover') ST.wasPlaying = false;
      if (open && !ST.lastOpen) { setRole(ST.mode); if (ST.mode === 'host') { sendSeed(); sendSnap(true); } else send({ p: 'hi' }); if (prefs.hideMine) send({ p: 'cur', off: 1 }); R.buf.length = 0; R.off = null; lastSnapRecv = -1; }     // Neuverbindung: Resync
      ST.lastOpen = open;
    }
  }
  function activate() { ST.active = true; ensureDom(); bindCritters(); btn.classList.add('pr-vis'); chatBtn.classList.add('pr-vis'); wake(); if (!csTimer) csTimer = setInterval(sendCs, CFG.csMs); }
  function deactivate() {
    ST.active = false; ST.wasPlaying = false; ST.lastOpen = false; R.shown = false; R.seen = 0; R.gest = null; R.buf.length = 0; R.off = null; R.offerUntil = M.offerUntil = R.bumpAt = M.bumpAt = 0;
    if (btn) btn.classList.remove('pr-vis'); if (chatBtn) chatBtn.classList.remove('pr-vis'); if (menu) menu.hidden = true; closeWheel(); if (chatPanel) toggleChat(false); if (bumpBtn) bumpBtn.hidden = true;
    if (rEl) rEl.classList.remove('pr-on'); if (mEl) mEl.classList.remove('pr-on');
    clearInterval(csTimer); csTimer = 0; clearInterval(snapTimer); snapTimer = 0; setRole('solo'); ST.role = null; CH.msgs.length = 0; CH.unread = 0; renderBadge();
  }
  function attach(s, mode) {
    if (!doc || (mode !== 'host' && mode !== 'guest')) return;
    if (ST.sess && ST.sess !== s) detach(ST.sess);
    ST.sess = s; ST.mode = mode; ST.seed = null; ST.wasPlaying = false; ST.lastOpen = false; ST.role = null;
    if (!bound) {
      bound = true;
      doc.addEventListener('pointermove', onMove, { passive: true, capture: true }); doc.addEventListener('pointerdown', onMove, { passive: true, capture: true });
      doc.addEventListener('pointerup', onUp, { passive: true, capture: true }); doc.addEventListener('pointercancel', onUp, { passive: true, capture: true });
      doc.addEventListener('keydown', onKeyDown, true); doc.addEventListener('contextmenu', onCtx, true);
      doc.addEventListener('pointerdown', onLpDown, { passive: true, capture: true }); doc.addEventListener('pointermove', onLpMove, { passive: true, capture: true });
      doc.addEventListener('pointerup', () => { clearTimeout(lpT); lpXY = null; }, { passive: true, capture: true });
    }
    clearInterval(pollT); pollT = setInterval(poll, 300); poll();
  }
  function detach(s) { if (ST.sess !== s) return; deactivate(); clearInterval(pollT); pollT = 0; ST.sess = null; ST.mode = null; }

  RB.Presence = { attach, detach, incoming, gesture, chat, openWheel, closeWheel, GESTS: ORDER.slice(), prefs: () => Object.assign({}, prefs), setPref: (k, v) => { if (k in prefs) { prefs[k] = !!v; savePrefs(); onPrefs(); syncMenu(); } }, stats, _st: ST, _R: R, _M: M, _CH: CH, _cfg: CFG, _poll: poll, _quad: quad, toBoard, fromBoard, _art: svgFor };
})(typeof window !== 'undefined' ? window : globalThis);
