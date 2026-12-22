(function (root) { 'use strict'; const RB = root.RB = root.RB || {}; const T = s => (RB.I18n ? RB.I18n.t(s) : s);
// RB.Mobile - Handy-Bedienung (Querformat): Layout-Groessen, Hand-Karussell, Vollbild-Kartenansicht, App-Gefuehl.
// Greift nur, wenn <html> die Klasse `is-mobile` traegt (Touch-Geraet mit kleinem Bildschirm oder Fensterhoehe < 500 px).
// Spricht ueber RB.UI._S / RB.UI._X (Hooks am Ende von RB.UI.init) mit der Oberflaeche; ui.js bleibt unveraendert.
const doc = document, html = doc.documentElement;
const M = { on: false, car: null, vib: true };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
function h(tag, attrs) {
  const e = doc.createElement(tag);
  if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : String(v)); }
  for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(x => e.appendChild(x && x.nodeType ? x : doc.createTextNode(String(x)))); }
  return e;
}
const S = () => RB.UI && RB.UI._S, X = () => RB.UI && RB.UI._X;

/* ------------------------------------------------------------------ Erkennung + Layout */
function detect() {
  const W = innerWidth, H = innerHeight;
  const coarse = !!(root.matchMedia && matchMedia('(pointer: coarse)').matches);
  return (coarse && Math.min(W, H) <= 520) || H < 500;
}
function layout(force) {
  const on = detect(); const was = M.on; M.on = on;
  html.classList.toggle('is-mobile', on);
  if (!on) { if (was) { html.style.removeProperty('--m-rail'); const X0 = X(); if (X0) X0.applyScale(); } return; }
  const W = innerWidth, H = innerHeight, st = html.style;
  const land = W >= H; html.classList.toggle('is-land', land);
  const hh = 28, hs = 46;                                    // schlanke Kopfzeile, eingeklappte Hand (Kante + Kosten)
  const tw = 64, rail = tw * 2 + 6;                          // Legende/Champion-Kacheln: mind. 64 px breit
  const cu = clamp(Math.round(54 + (H - 360) * 0.14), 54, 66);                       // Einheiten auf Battlefields
  const lanes = cu * 1.396 * 2 + 14;                         // zwei Einheitenreihen + Mittelleiste
  let bh = Math.floor((H - hh - hs - lanes - 14) / 2); bh = clamp(bh, 54, 96);
  const bu = clamp(Math.floor((bh - 6) / 1.396), 34, cu);
  M.cu = cu + 'px'; st.setProperty('--cu', cu + 'px'); st.setProperty('--hh', hh + 'px');
  st.setProperty('--m-tw', tw + 'px'); st.setProperty('--m-rail', rail + 'px'); st.setProperty('--m-bh', bh + 'px'); st.setProperty('--m-bu', bu + 'px');
  st.setProperty('--m-hs', hs + 'px'); st.setProperty('--m-hv', Math.round(cu * 1.4 * 1.396 * (M.up ? .66 : 0)) + 'px'); st.setProperty('--hv', (M.up ? .66 : hs / (cu * 1.4 * 1.396)).toFixed(3)); st.setProperty('--peeks', clamp(H * .62 / (cu * 1.954), 1.1, 2.4).toFixed(2)); st.setProperty('--hint', '22px');
  st.setProperty('--rcw', '26px'); st.setProperty('--vh', H + 'px');
  st.setProperty('--m-vh', H + 'px'); slot();
}

// Meldungs-Platz in der Kopfzeile (Toasts/Banner/Captions): zwischen Punktestand und Knopfgruppe, nie darueber hinaus
function slot() {
  if (!M.on) return; const sc = doc.querySelector('.ghead .score'), hk = doc.querySelector('.ghead .hk'), st = html.style; if (!sc || !hk) return;
  const l = Math.max(120, Math.ceil(sc.getBoundingClientRect().right) + 6), r = Math.max(120, Math.ceil(innerWidth - hk.getBoundingClientRect().left) + 6);
  if (l !== M.sl) { M.sl = l; st.setProperty('--m-slot-l', l + 'px'); } if (r !== M.sr) { M.sr = r; st.setProperty('--m-slot-r', r + 'px'); }
}
/* ------------------------------------------------------------------ App-Gefuehl */
function vib(ms) { if (M.vib && navigator.vibrate) { try { navigator.vibrate(ms || 10); } catch (e) { /* ignore */ } } }
M.vibrate = vib;
function lockLand() { try { const o = screen.orientation; if (o && o.lock) { const p = o.lock('landscape'); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* ignore */ } }   // nur in einer Nutzergeste, Android-WebView/Chrome; sonst still ignoriert
M.lockLand = lockLand;
function rotateUi() {   // Hochformat-Hinweis: Tippen versucht zu drehen (Vollbild + Orientierungssperre)
  const s = S(), r = s && s.el && s.el.rotate; if (!r || r.querySelector('.rot-btn')) return;
  r.appendChild(h('button', { class: 'rot-btn', type: 'button', onclick: () => { if (M.tryFs) M.tryFs(); lockLand(); } }, 'Rotate automatically'));
  r.addEventListener('pointerup', () => { lockLand(); }, true);
}
function appFeel() {
  // kein Zoom / Pinch / Doppeltipp-Zoom, kein Bounce, keine Textauswahl, kein Kontextmenue
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => doc.addEventListener(t, e => { if (M.on) e.preventDefault(); }, { passive: false }));
  doc.addEventListener('touchmove', e => { if (M.on && e.touches.length > 1) e.preventDefault(); }, { passive: false });
  doc.addEventListener('contextmenu', e => { if (M.on && !(e.target.closest && e.target.closest('input, textarea'))) e.preventDefault(); });
  doc.addEventListener('selectstart', e => { if (M.on && !(e.target.closest && e.target.closest('input, textarea'))) e.preventDefault(); });
  // zuletzt benutzte Eingabeart (Touch -> Vollbild-Kartenansicht, Maus -> kleine Vorschau)
  doc.addEventListener('pointerdown', e => html.classList.toggle('m-touch', e.pointerType === 'touch'), true);
  doc.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') html.classList.remove('m-touch'); }, true);
  // Vollbild beim ersten Tippen
  const fs = () => { if (!M.on) return; doc.removeEventListener('pointerup', fs, true); const el = html; const rq = el.requestFullscreen || el.webkitRequestFullscreen; if (rq && !doc.fullscreenElement && !doc.webkitFullscreenElement) { try { const r = rq.call(el, { navigationUI: 'hide' }); if (r && r.then) r.then(lockLand, () => {}); else lockLand(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } } else lockLand(); };
  doc.addEventListener('pointerup', fs, true); M.tryFs = fs;
  // Haptik: Spielen / Treffer / Auswahl
  doc.addEventListener('click', e => { if (M.on && M.car && e.target.closest && e.target.closest('.actionbox button, .dcard button')) closeCar(true); }, true);   // Hauptknopf (Zug beenden / Passen) bleibt ueber dem Karussell bedienbar und schliesst es
  doc.addEventListener('click', e => { if (!M.on) return; const b = e.target.closest && e.target.closest('button.primary, [data-act="endturn"], .pop-item'); if (b) vib(12); }, true);
}


/* ------------------------------------------------------------------ Karussell (Hand, Ablage, Verbannt) */
// Karten fast in Bildschirmhoehe, horizontal wischbar (Scroll-Snap, native Traegheit), Punkte, "Spielen"-Knopf,
// Karte nach oben ziehen = spielen, nach unten ziehen = schliessen.
function playsOf(id) { const s = S(); return (s && s.plays && s.plays[id]) || []; }
function cardPlain(c) { return Object.assign({}, c, { exhausted: false, damage: 0, stunned: false, buffed: false }); }
function carHeight() { return Math.max(180, innerHeight - 74 - parseInt(getComputedStyle(html).getPropertyValue('--sab') || '0', 10)); }
// Kartentext vollstaendig: Schrift schrittweise verkleinern, bis Text/Typzeile passen
function fitCard(rootEl) {
  rootEl.querySelectorAll('.ctext').forEach(el => { let f = parseFloat(getComputedStyle(el).fontSize) || 10, n = 0; while (el.scrollHeight > el.clientHeight + 1 && f > 5 && n++ < 40) { f -= .4; el.style.fontSize = f + 'px'; } if (el.scrollHeight > el.clientHeight + 1) el.style.overflowY = 'auto'; });
  rootEl.querySelectorAll('.ctype').forEach(el => { el.style.whiteSpace = 'nowrap'; el.style.maxHeight = 'none'; const need = () => { const r = doc.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right - el.getBoundingClientRect().left; }; let f = parseFloat(getComputedStyle(el).fontSize) || 8, n = 0; while (need() > el.clientWidth + 1 && f > 4.5 && n++ < 60) { f -= .3; el.style.fontSize = f + 'px'; } });
}
M.fitCard = fitCard;
function openCar(o) {
  closeCar(true); M.lastO = o; const s = S(), x = X(); if (!s || !x) return;
  const cards = (o.cards || []).filter(c => c && (c.defId || o.facedown)); if (!cards.length) { x.toast(o.empty || 'No cards.', 'info'); return; }
  const ch = Math.round(carHeight()), cw = Math.round(ch / 1.396);
  const el = h('div', { class: 'hcar', role: 'dialog', 'aria-label': o.title || 'Cards' });
  el.style.setProperty('--hc-w', cw + 'px'); el.style.setProperty('--hc-h', ch + 'px');
  const track = h('div', { class: 'hc-track' }), dots = h('div', { class: 'hc-dots' }), play = h('button', { class: 'hc-play', type: 'button' });
  const title = h('div', { class: 'hc-title' }, o.title || '');
  const xb = h('button', { class: 'hc-x', type: 'button', 'aria-label': 'Close' }, '✕');
  const items = cards.map((c, i) => {
    const save = s.idx && s.idx[c.id]; const w = x.cardEl(cardPlain(c), { size: 'big', noId: true, defOnly: true }); if (save) s.idx[c.id] = save;
    const it = h('div', { class: 'hc-item', 'data-i': i }, h('div', { class: 'hc-in' }, w)); track.appendChild(it); return it;
  });
  const dotEls = cards.length <= 14 ? cards.map((c, i) => { const d = h('i', null); dots.appendChild(d); return d; }) : [];
  const cnt = h('span', { class: 'hc-cnt' }); dots.appendChild(cnt);
  el.append(h('div', { class: 'hc-bg' }), title, xb, track, h('div', { class: 'hc-foot' }, play, dots)); if (o.note) el.appendChild(h('div', { class: 'hc-fd' }, o.note));
  doc.body.appendChild(el); html.classList.add('m-car'); fitCard(track);
  const C = M.car = { el, track, items, cards, o, idx: -1, dead: false, stride: cw + 18, play, dotEls, cnt, cw };
  let raf = 0;
  const curPlays = i => (o.canPlay ? o.canPlay(cards[i]) : []) || [];
  function setIdx(i, quiet) {
    if (i === C.idx) return; const first = C.idx < 0; C.idx = i;
    dotEls.forEach((d, k) => d.classList.toggle('on', k === i)); cnt.textContent = (i + 1) + ' / ' + cards.length;
    const pl = curPlays(i); const can = pl.length > 0 && !!o.play;
    play.disabled = !can; play.classList.toggle('on', can);
    play.textContent = can ? (o.playLabel || 'Play') + (pl.length > 1 ? ' …' : '') : (o.noPlay ? o.noPlay(cards[i]) : 'Not playable');
    items.forEach((it, k) => it.classList.toggle('cur', k === i));
    if (!first && !quiet) vib(8);
  }
  function upd() {
    raf = 0; const st = track.scrollLeft, w = C.stride;
    const i = clamp(Math.round(st / w), 0, cards.length - 1); setIdx(i);
    items.forEach((it, k) => { const d = Math.abs(k * w - st) / w; const sc = 1 - Math.min(1, d) * .16; it.firstChild.style.transform = 'scale(' + sc.toFixed(3) + ')'; it.firstChild.style.opacity = (1 - Math.min(1, d) * .42).toFixed(2); });
  }
  track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true });
  C.go = (i, smooth) => { track.scrollTo({ left: i * C.stride, behavior: smooth ? 'smooth' : 'auto' }); };
  // Gesten: waagerecht scrollt der Browser (touch-action: pan-x), senkrecht verarbeiten wir selbst
  let g = null;
  track.addEventListener('pointerdown', e => { const it = e.target.closest('.hc-item'); g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), it, mode: '', dy: 0 }; });
  track.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.mode && Math.max(Math.abs(dx), Math.abs(dy)) > 9) g.mode = Math.abs(dy) > Math.abs(dx) * 1.1 ? 'v' : 'h';
    if (g.mode === 'v') { g.dy = dy; const it = items[C.idx]; if (it) { const up = dy < 0; it.style.transition = 'none'; it.style.transform = 'translateY(' + (up && !curPlays(C.idx).length ? dy * .25 : dy) + 'px)'; it.style.opacity = String(1 - Math.min(.5, Math.abs(dy) / 360)); el.classList.toggle('pulling', Math.abs(dy) > 12); } }
  });
  const endG = e => {
    if (!g || (e && e.pointerId !== g.id)) return; const G = g; g = null; el.classList.remove('pulling');
    const it = items[C.idx]; if (it) { it.style.transition = ''; it.style.transform = ''; it.style.opacity = ''; }
    if (e && e.type === 'pointerup' && G.mode === 'v') {
      const dt = Math.max(1, performance.now() - G.t), vy = G.dy / dt;
      if (G.dy < -64 || (G.dy < -28 && vy < -.5)) { if (curPlays(C.idx).length && o.play) doPlay(); else { vib(25); el.classList.add('nope'); setTimeout(() => el.classList.remove('nope'), 380); } }
      else if (G.dy > 70 || (G.dy > 30 && vy > .5)) closeCar();
    } else if (e && e.type === 'pointerup' && !G.mode) {
      const k = G.it ? +G.it.getAttribute('data-i') : -1;
      if (k < 0) closeCar(); else if (k !== C.idx) C.go(k, true);
    }
  };
  track.addEventListener('pointerup', endG); track.addEventListener('pointercancel', endG);
  function doPlay() { const c = cards[C.idx]; if (!c || !o.play) return; vib(18); const it = items[C.idx]; if (it) { it.style.transition = 'transform .22s ease-in, opacity .22s'; it.style.transform = 'translateY(-120%)'; it.style.opacity = '0'; } setTimeout(() => { closeCar(); o.play(c); }, 180); }
  play.addEventListener('click', e => { e.stopPropagation(); if (!play.disabled) doPlay(); });
  xb.addEventListener('click', e => { e.stopPropagation(); closeCar(); });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') closeCar(); });
  // Anfangskarte
  let start = o.start != null ? o.start : -1;
  if (start < 0) start = Math.max(0, cards.findIndex(c => curPlays(cards.indexOf(c)).length > 0));
  start = clamp(start, 0, cards.length - 1);
  C.sig = o.sig ? o.sig() : '';
  C.refresh = () => { if (o.sig && o.sig() !== C.sig) { const k = C.idx; closeCar(true); if (o.reopen) o.reopen(k); return; } const k = C.idx; C.idx = -1; setIdx(k, true); };
  track.scrollLeft = start * C.stride; upd(); el.classList.add('in');
  M.vibrate(10);
  return C;
}
function closeCar(quiet) {
  const C = M.car; if (!C) return; M.car = null; C.dead = true; html.classList.remove('m-car');
  if (quiet) { C.el.remove(); return; }
  C.el.classList.add('out'); setTimeout(() => C.el.remove(), 180);
}
M.closeCarousel = closeCar;
function anchorMid() { const W = innerWidth, H = innerHeight; return { getBoundingClientRect: () => ({ left: W / 2, right: W / 2, top: H * .55, bottom: H * .55, width: 0, height: 0 }) }; }
function handCards() { const s = S(); const v = s && s.view; if (!v) return []; const p = v.players[v.me]; return (p.hand || []).filter(c => c.defId); }
function openHand(startId) {
  const x = X(), s = S(); if (!x || !s || !s.view) return; const cs = handCards();
  const d = x.myDecision(); const live = !!d && (d.kind === 'main' || d.kind === 'priority');
  openCar({ title: 'Your hand', sig: () => handCards().map(c => c.id).join(), reopen: k => { const c2 = handCards(); openCar(Object.assign({}, M.lastO, { cards: c2, start: Math.min(k, c2.length - 1), sig: M.lastO.sig })); }, cards: cs, start: startId ? cs.findIndex(c => c.id === startId) : -1, empty: 'You have no cards in hand.',
    canPlay: c => (live ? playsOf(c.id) : []), play: c => x.handleCard(c.id, anchorMid(), null),
    noPlay: c => !live ? (s.view.active === s.view.me ? 'Not your turn' : 'Opponent\'s turn') : 'Not playable' });
}
function openPileCar(owner, zone) {
  const x = X(), s = S(); if (!x || !s || !s.view) return; const v = s.view; const p = v.players[owner];
  const d = x.myDecision(); const live = owner === v.me && !!d && (d.kind === 'main' || d.kind === 'priority');
  openCar({ title: (owner === v.me ? 'Your ' : 'Opponent\'s ') + (zone === 'trash' ? 'trash' : 'banished cards'), cards: (p[zone] || []).slice().reverse(), empty: 'No cards.',
    canPlay: c => (live ? playsOf(c.id) : []), playLabel: 'Play', play: c => x.playFromPile(c, anchorMid()), noPlay: () => owner === v.me ? 'Not playable' : 'View card' });
}
function openFacedownPile(owner, zone) {   // Deck / Runen-Deck: Reihenfolge ist verdeckt, also Kartenrueck + Anzahl
  const s = S(); if (!s || !s.view) return; const v = s.view, p = v.players[owner]; const n = zone === 'deck' ? (p.deckCount != null ? p.deckCount : (p.deck || []).length) : (p.runeDeckCount != null ? p.runeDeckCount : (p.runeDeck || []).length);
  const nm = (owner === v.me ? 'Your ' : 'Opponent\'s ') + (zone === 'deck' ? 'main deck' : 'rune deck');
  openCar({ title: nm + ' – ' + n + ' card' + (n === 1 ? '' : 's'), cards: n ? [{ id: 'fd-' + zone, hidden: true }] : [], facedown: true, empty: nm + ' is empty.', note: 'Face down – the order is hidden', canPlay: () => [], noPlay: () => n + ' cards left' });
}
M.openPile = function (owner, zone) { if (zone === 'deck' || zone === 'runeDeck') openFacedownPile(owner, zone); else openPileCar(owner, zone); };
M.openHand = openHand;

/* ------------------------------------------------------------------ Handfaecher (wie MTG Arena) */
// Die Hand liegt als ueberlappender Faecher am unteren Rand. Finger auflegen und seitlich gleiten: die Karte unter dem Finger hebt sich gross
// ueber den Faecher (Nachbarn ruecken zur Seite), Treffer nach Fingerposition. Loslassen = nichts passiert. Spielen NUR durch Hochziehen ueber
// die Schwelle (FAN_THR der Bildschirmhoehe ueber dem Faecher): dann uebernimmt ui.js den Zieh-Pfeil (startHandDrag). Tippen hebt an, zweites Tippen
// auf die angehobene Karte = bisheriges Ausspiel-/Aktionsverhalten (handleCard). Die Karten-DOM bleibt die von ui.js; Lage per generiertem Stylesheet.
const FAN_THR = 0.15, FAN_VIS = 42;   // FAN_THR: Anteil der Bildschirmhoehe (min. 56 px) ueber dem Faecher, ab dem der Zieh-Pfeil startet; FLICK: Loslassen nach >= 30 px Hochziehen spielt die Karte direkt
const F = { chips: null, cancel: null, sticky: null, idx: -1, g: null, css: null, line: null, pill: null, up: 0, upT: 0, ux: 0, uy: 0, ptr: null, key: '' };
function fanCards() { const s = S(); const row = s && s.el && s.el.table && s.el.table.querySelector('.hand-me .handrow'); return row ? [...row.children].filter(c => c.querySelector('[data-card-id]')) : []; }
function fanIds() { return fanCards().map(c => c.querySelector('[data-card-id]').getAttribute('data-card-id')); }
function fanActive() { const s = S(); if (!M.on || M.up || !s || !s.inGame || !s.view || s.modal || s.drawer || s.settingsEl) return false; if (s.el.start && s.el.start.style.display !== 'none') return false; if (s.el.stage && s.el.stage.style.display !== 'none' && !s.el.stage.classList.contains('docked')) return false; return true; }
function fanGeo() {
  const s = S(), hm = s && s.el.table && s.el.table.querySelector('.hand-me'); if (!hm) return null; const cws = fanCards(); const n = cws.length; if (!n) return null;
  const hr = hm.getBoundingClientRect(); if (!hr.width) return null; const H = innerHeight, W = innerWidth;
  const cw = cws[0].offsetWidth || parseFloat(M.cu) * 1.4, ch = cws[0].offsetHeight || cw * 1.396;
  const pad = 22, avail = Math.max(0, hr.width - cw - pad * 2), step = n > 1 ? Math.min(cw * .72, avail / (n - 1)) : 0, x0 = (hr.width - cw - step * (n - 1)) / 2;
  const Lh = Math.min(H * .5, 230), sc = Lh / ch, Lw = cw * sc, gap = 10, cb = hr.bottom, fanTop = cb - FAN_VIS;
  return { n, cw, ch, hr, step, x0, Lh, sc, Lw, gap, cb, fanTop, thr: fanTop - Math.max(56, H * FAN_THR), W, H, L0: hr.left };
}
function fanIdxAt(G, x) { if (G.n < 2 || G.step <= 0) return 0; return clamp(Math.floor((x - G.L0 - G.x0) / G.step), 0, G.n - 1); }
function fanLiftRect(G, id) { const k = fanIds().indexOf(id); if (k < 0) return null; const cx = F.liftX(G, k); const bottom = G.cb - FAN_VIS - G.gap; return { left: G.L0 + cx - G.Lw / 2, right: G.L0 + cx + G.Lw / 2, top: bottom - G.Lh, bottom }; }
F.liftX = (G, k) => clamp(G.x0 + k * G.step + G.cw / 2, G.Lw / 2 + 6 - G.L0, G.W - G.L0 - G.Lw / 2 - 6);
function fanPlayable(id) { const s = S(), x = X(); if (!s || !x || !id) return false; const d = x.myDecision(); if (!d || (d.kind !== 'main' && d.kind !== 'priority')) return false; return ((s.plays && s.plays[id]) || []).length > 0 || ((s.hides && s.hides[id]) || []).length > 0; }
function fanWhy(id) { const s = S(), x = X(); const d = x && x.myDecision(); if (!d || (d.kind !== 'main' && d.kind !== 'priority')) return s && s.view && s.view.active === s.view.me ? 'Not your turn' : 'Opponent\'s turn'; return 'Not playable'; }
function fanStyle() { if (!F.css) { F.css = h('style', { id: 'm-fan-css' }); doc.head.appendChild(F.css); } return F.css; }
function fanUi() {
  if (F.line) return; F.line = h('div', { class: 'm-fanline' }, h('i', null)); F.pill = h('div', { class: 'm-fanpill' });
  F.cancel = h('div', { class: 'm-fancancel' }, h('b', null, '\u2715  Drop here to cancel'));
  F.chips = h('div', { class: 'm-fanact' });
  doc.body.appendChild(F.line); doc.body.appendChild(F.pill); doc.body.appendChild(F.cancel); doc.body.appendChild(F.chips);
}
// Stylesheet fuer alle Karten: Ruhelage (Faecher), angehobene Karte, Nachbarn, Mitziehen beim Hochziehen
function fanRender() {
  const css = fanStyle(); const on = fanActive() && html.classList.contains('m-fan'); const G = on ? fanGeo() : null;
  if (!G) { if (css.textContent) css.textContent = ''; return; }
  const ids = fanIds(), lift = F.idx >= 0 && F.idx < G.n ? F.idx : -1, g = F.g, up = g && g.mode === 'up' ? g : null;
  const mid = (G.n - 1) / 2, base = 'html.is-mobile.m-fan:not(.m-handup) .hand-me .handrow .cw:nth-child(', out = [];
  const cws = fanCards(), nth = k => cws[k] ? [...cws[k].parentNode.children].indexOf(cws[k]) + 1 : k + 1;
  for (let k = 0; k < G.n; k++) {
    const off = G.n > 1 ? (k - mid) / Math.max(1, mid) : 0, drop = off * off * 9, rot = off * 6; let tx = G.x0 + k * G.step, ty = G.ch - FAN_VIS + drop, r = rot, sc = 1, z = k + 1, tr = '.16s cubic-bezier(.2,.8,.3,1)', extra = '';
    if (lift >= 0 && k !== lift) { const d = k - lift, a = Math.abs(d); const sh = a === 1 ? 24 : a === 2 ? 12 : a === 3 ? 5 : 0; tx += Math.sign(d) * sh; if (a === 1) ty -= 5; }
    if (k === lift) {
      tx = F.liftX(G, k) - G.cw / 2; ty = -(FAN_VIS + G.gap); r = 0; sc = G.sc; z = 300; extra = 'filter:drop-shadow(0 6px 14px rgba(0,0,0,.7));';
      if (up) { const p = clamp((G.fanTop - up.y) / (G.fanTop - G.thr), 0, 1); const can = up.can; tr = 'none'; if (can) { ty += Math.min(0, up.y - (G.fanTop - 20)) * .8; tx += (up.x - up.x0) * .5; sc = G.sc * (1 - .42 * p); } else { ty += Math.min(0, up.y - (G.fanTop - 20)) * .22; } }
    }
    out.push(base + nth(k) + '){transform:translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) rotate(' + r.toFixed(2) + 'deg) scale(' + sc.toFixed(3) + ') !important;z-index:' + z + ' !important;transition:transform ' + tr + ' !important;' + extra + '}');
    if (k === lift) out.push(base + nth(k) + ') .card{box-shadow:0 0 0 2px #ffd35a,0 0 18px 3px rgba(255,211,90,.55) !important}');
  }
  const txt = out.join('\n'); if (txt !== css.textContent) { css.textContent = txt; if (RB.UI && RB.UI.layoutHandGroups) requestAnimationFrame(() => RB.UI.layoutHandGroups()); }
  fanUi(); const cur = lift >= 0 ? ids[lift] : null; const can = cur ? fanPlayable(cur) : false;
  const armed = !!(g && g.mode === 'drag'), pulling = !!(up && up.can) || armed;
  F.line.style.top = G.thr.toFixed(0) + 'px'; F.line.classList.toggle('show', pulling); F.line.classList.toggle('ready', armed);
  const inCancel = !!g && (g.mode === 'drag' || g.mode === 'up') && g.y > G.thr;
  F.cancel.style.height = (G.H - G.thr).toFixed(0) + 'px'; F.cancel.classList.toggle('show', pulling); F.cancel.classList.toggle('hot', inCancel);
  let ptxt = '', py = G.thr - 30;
  if (pulling) ptxt = armed ? 'Release to play' : (inCancel ? 'Release to cancel' : 'Drag above the line to play');
  else if (cur && !can && (up || (g && g.mode === 'slide'))) { ptxt = fanWhy(cur); py = 36; }
  F.pill.textContent = ptxt; F.pill.style.top = py.toFixed(0) + 'px'; F.pill.classList.toggle('show', !!ptxt); F.pill.classList.toggle('ready', armed);
  fanChips(G);
}
// Tipp-Ablauf: angehobene Karte zeigt ausdrueckliche Knoepfe "Play" / "Hide (face down)" (Tippen auf die Karte selbst spielt nie)
function fanChips(G) {
  const id = F.sticky, box = F.chips; if (!box) return;
  const show = !!id && !F.g && (fanPlayable(id) || fanIds().length > 1) && !(S() && S().drag) && !(S() && S().popover);
  if (!show) { if (box.dataset.id) { box.dataset.id = ''; box.textContent = ''; } box.classList.remove('show'); return; }
  const lr = fanLiftRect(G, id); if (!lr) return; const s = S(), x = X(), pl = (s.plays[id] || []), hd = (s.hides[id] || []);
  const pos = fanIds().indexOf(id); const key = id + '|' + pl.length + '|' + hd.length + '|' + pos + '|' + fanIds().length; const comp = s.view && s.view.computed && s.view.computed[id]; const e = comp && comp.cost != null ? (typeof comp.cost === 'object' ? comp.cost.energy : comp.cost) : null;
  if (box.dataset.id !== key) {
    box.dataset.id = key; box.textContent = '';
    const eye = RB.UI && RB.UI.eyeSlashIcon ? RB.UI.eyeSlashIcon(18) : null;
    box.appendChild(h('button', { type: 'button', class: 'fa-x', 'aria-label': 'Close', onclick: ev => { ev.stopPropagation(); clearLift(); } }, '\u2715'));
    if (fanIds().length > 1) box.appendChild(h('div', { class: 'fa-mvrow' }, [-1, 1].map(dir => h('button', { type: 'button', class: 'fa-mv', 'aria-label': dir < 0 ? 'Move card left' : 'Move card right', disabled: (dir < 0 && pos <= 0) || (dir > 0 && pos >= fanIds().length - 1) ? 'disabled' : null,
      onclick: ev => { ev.stopPropagation(); if (x.moveHandCard && x.moveHandCard(id, dir)) { vib(8); fanRender(); } } }, dir < 0 ? '\u25C0' : '\u25B6'))));
    if (pl.length) box.appendChild(h('button', { type: 'button', class: 'fa-play', onclick: ev => fanAct(ev, 'play') }, h('b', null, 'Play'), e != null ? h('small', null, e + ' energy') : null));
    if (hd.length) box.appendChild(h('button', { type: 'button', class: 'fa-hide', onclick: ev => fanAct(ev, 'hide') }, eye, h('b', null, 'Hide'), h('small', null, 'face down')));
  }
  const W = G.W, right = lr.right + 10 + 108 <= W - 6; box.style.left = (right ? lr.right + 10 : Math.max(6, lr.left - 10 - 108)) + 'px'; box.style.top = Math.max(34, lr.top + 4) + 'px'; box.classList.add('show');
}
function fanAct(ev, kind) {
  ev.stopPropagation(); const id = F.sticky, s = S(), x = X(); if (!id || !x) return; const cw = fanCards()[fanIds().indexOf(id)], card = cw && cw.querySelector('[data-card-id]'); F.sticky = null; F.idx = -1; fanRender(); if (!card) return; vib(12);
  if (kind === 'play') { x.handleCard(id, card, ev); return; }
  const hd = s.hides[id] || []; if (hd.length === 1) { x.send(hd[0]); return; }
  const bfn = b => { const bf = s.view.battlefields.find(q => q.id === b); return bf ? x.ci(bf.card.defId).name : b; };
  x.showPopover(card, 'Hide face down at …', hd.map(a => ({ label: 'Hide at ' + bfn(a.bf), sub: 'Face down, only you see it', cls: 'hide', run: () => x.send(a) })));
}
function snapGhost(G, cid) {   // Karte gleitet sichtbar zurueck in den Faecher (Abbruch)
  const s = S(), D = s && s.drag, gh = D && D.ghost; if (!gh || !gh.animate) return; D.ghost = null;
  const cw = fanCards()[fanIds().indexOf(cid)], r = cw ? cw.getBoundingClientRect() : { left: innerWidth / 2 - 30, top: innerHeight - 40, width: 60, height: 40 };
  const a = gh.animate([{ transform: gh.style.transform, opacity: 1 }, { transform: 'translate(' + (r.left + r.width / 2 - 40) + 'px,' + (r.top + r.height / 2 - 30) + 'px) scale(.55)', opacity: 0 }], { duration: 220, easing: 'cubic-bezier(.2,.85,.3,1)', fill: 'forwards' });
  a.onfinish = () => gh.remove(); a.oncancel = () => gh.remove(); setTimeout(() => gh.remove(), 400);
}
function setLift(i, quiet) { if (i === F.idx) return; F.idx = i; if (!quiet && i >= 0) vib(6); fanRender(); }
function clearLift() { F.sticky = null; F.g = null; if (F.idx !== -1) { F.idx = -1; } fanRender(); }
function fanDown(e) {
  if (!M.on || e.pointerType !== 'touch' || F.g || e.isPrimary === false) return; const s = S(), x = X(); if (!s || !x || !fanActive() || s.drag) return;
  const t = e.target; if (t && t.closest && t.closest('.popover, .modal-host, .modal, .preview, .sidebar, .over-host, .apanel, .actionbox, .decide, .dcard, .tour, .prompt, .m-fanact')) return;
  const G = fanGeo(); if (!G) { return; }
  if (!F.sticky && t && t.closest && t.closest('[data-card-id]') && !t.closest('.hand-me')) return;   // v13: Einheit der Basisreihe, die in den Faecherstreifen ragt: Tipp gehoert dem Brett (Aktionsblase), nicht der Hand
  const ids = fanIds(), px = e.clientX, py = e.clientY;
  const inStrip = py >= G.fanTop - 14 && px >= G.hr.left - 8 && px <= G.hr.right + 8;
  let lr = null; if (F.sticky) lr = fanLiftRect(G, F.sticky); const inLift = !!lr && px >= lr.left && px <= lr.right && py >= lr.top && py <= lr.bottom;
  if (!inStrip && !inLift) { if (F.sticky) { clearLift(); F.upT = performance.now(); F.ux = px; F.uy = py; F.swallow = e.pointerId; e.stopPropagation(); e.preventDefault(); vib(6); } return; }   // Tippen irgendwo ausserhalb: Faecher einfahren, Tipp wird verschluckt
  e.stopPropagation(); e.preventDefault(); if (s.ap && x.closeAP) x.closeAP(); try { x.clearPeek(); x.hidePreview(); } catch (er) { /* ignore */ }
  html.classList.add('m-touch'); F.ptr = e.pointerId; s.touch = true; s.mx = px; s.my = py;
  let k = inStrip ? fanIdxAt(G, px) : ids.indexOf(F.sticky); if (inStrip && inLift && F.sticky) k = ids.indexOf(F.sticky) >= 0 && py < G.fanTop - 14 ? ids.indexOf(F.sticky) : k;
  const cid = ids[k]; F.g = { id: e.pointerId, x0: px, y0: py, x: px, y: py, t0: performance.now(), cid, mode: 'slide', moved: false, was: F.sticky === cid, lock: !inStrip, can: fanPlayable(cid) };
  F.idx = -1; setLift(k, F.sticky === cid);
}
function fanMove(e) {
  const g = F.g; if (!g || e.pointerId !== g.id) return; const G = fanGeo(); if (!G) return; const x = e.clientX, y = e.clientY; g.x = x; g.y = y;
  if (Math.hypot(x - g.x0, y - g.y0) > 9) g.moved = true;
  if (g.mode === 'drag') {
    if (y > G.thr) { snapGhost(G, g.cid); const X0 = X(); if (X0 && X0.aimCancel) X0.aimCancel(); g.mode = 'up'; g.can = true; vib(8); fanRender(); e.stopPropagation(); }
    else { fanRender(); }
    return;
  }
  e.stopPropagation(); if (e.cancelable) e.preventDefault();
  const ids = fanIds(); if (g.mode === 'retract') return;
  if (g.mode === 'slide') {
    if (g.lock && y - g.y0 > 36) { g.mode = 'retract'; F.sticky = null; setLift(-1, true); vib(6); return; }   // grosse Karte nach unten wischen = einfahren
    if (g.moved && !g.dec) { g.dec = true; const ddx = Math.abs(x - g.x0), ddy = g.y0 - y; if (ddy > 3 && ddy * 1.7 > ddx) g.fixed = true; }   // erste Bewegung schraeg/nach oben: Absicht = Spielen, Karte festhalten (vorher wechselte schraeges Ziehen auf die Nachbarkarte = no-op)
    if (g.y0 - y > 14 || g.fixed) g.drift = true; else if (g.y0 - y < 6) g.drift = false;       // Finger driftet nach oben (Hochziehen zum Spielen): Karte festhalten, nicht mehr zu Nachbarn wechseln
    if (g.moved && !g.lock && !g.drift && y >= G.fanTop - 18) { const k = fanIdxAt(G, x); if (k !== F.idx) { g.cid = ids[k]; g.can = fanPlayable(g.cid); g.was = false; F.sticky = null; setLift(k); } }
    if (y < G.fanTop - 18 && (g.y0 - y) > 8) { g.mode = 'up'; g.x0 = x; F.sticky = null; }
    else { fanRender(); return; }
  }
  if (g.mode === 'up') {
    if (y >= G.fanTop - 10 && !g.lock) { g.mode = 'slide'; g.y0 = y; g.x0 = x; fanRender(); return; }
    if (g.can && y <= G.thr - 6) { const X0 = X(); if (X0 && X0.startHandDrag && X0.startHandDrag(g.cid, x, y)) { g.mode = 'drag'; setLift(-1, true); vib(18); fanRender(); return; } }
    fanRender();
  }
}
function fanUp(e) {
  const g = F.g; if (!g || e.pointerId !== g.id) return; const s = S(), x = X(); const G = fanGeo(); const now = performance.now(); F.g = null; F.ux = e.clientX; F.uy = e.clientY; F.upT = now;
  if (M.tryFs) M.tryFs();
  const done = () => { F.idx = -1; fanRender(); if (s) s.dragEnd = performance.now(); };
  if (g.mode === 'drag') {
    if (e.type === 'pointercancel' || !G || e.clientY > G.thr) { snapGhost(G, g.cid); if (x && x.aimCancel) x.aimCancel(); e.stopPropagation(); F.sticky = null; done(); }
    else { F.sticky = null; setTimeout(done, 0); }          // ui.js beendet den Zug im eigenen pointerup
    return;
  }
  e.stopPropagation(); if (e.cancelable) e.preventDefault();
  if (e.type === 'pointerup' && !g.moved) {
    F.sticky = g.cid; if (s) s.dragEnd = performance.now(); fanRender(); return;      // erstes Tippen: anheben und oben lassen
  }
  F.sticky = null; done();
}
function fanClick(e) {
  if (!M.on || performance.now() - F.upT > 500 || Math.hypot(e.clientX - F.ux, e.clientY - F.uy) > 48) return;
  const t = e.target; if (t && t.closest && t.closest('.popover, .pop-item, .modal, .apanel, .m-fanact')) return; e.stopPropagation(); e.preventDefault();
}
M.fanPoint = function (id) {   // Testhilfe: Bildschirmpunkt auf der (sichtbaren) Karte im Faecher bzw. ihrer angehobenen Grossansicht
  const G = fanGeo(); if (!G) return null; const ids = fanIds(), k = ids.indexOf(id); if (k < 0) return null;
  if (F.sticky === id) { const r = fanLiftRect(G, id); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, lifted: true }; }
  return { x: G.L0 + G.x0 + k * G.step + Math.min(G.step, G.cw) / 2, y: G.fanTop + 16, lifted: false };
};
M.fanOn = fanActive;
M.fanThr = function () { const G = fanGeo(); return G ? { thr: G.thr, fanTop: G.fanTop } : null; };
M.fanState = function () { return { idx: F.idx, sticky: F.sticky, mode: F.g && F.g.mode }; };
function handFan() {
  fanUi();
  addEventListener('pointerdown', fanDown, true); addEventListener('pointermove', fanMove, true);
  addEventListener('pointerup', e => { if (F.swallow === e.pointerId) { F.swallow = null; F.upT = performance.now(); F.ux = e.clientX; F.uy = e.clientY; } }, true);
  addEventListener('pointerup', fanUp, true); addEventListener('pointercancel', fanUp, true); addEventListener('click', fanClick, true);
  addEventListener('resize', () => { fanRender(); });
}

/* ------------------------------------------------------------------ Ablage / Verbannt / Helden antippen */
function tapRoutes() {
  doc.addEventListener('click', e => {
    if (!M.on || M.car) return; const s = S(), x = X(); if (!s || !s.inGame || !s.view || !e.target.closest) return;
    const t = e.target; if (t.closest('.popover, .modal, .preview, .sidebar, .decide, .dcard, .tour, .prompt, button')) return;
    if (performance.now() - (s.dragEnd || 0) < 350) return;
    const fd = t.closest('[data-pk="deck"], [data-pk="runeDeck"]');
    if (fd) { e.stopPropagation(); e.preventDefault(); openFacedownPile(+fd.getAttribute('data-owner'), fd.getAttribute('data-pk')); return; }
    const pile = t.closest('[data-pile]');
    if (pile) { const zone = pile.getAttribute('data-pile'); if (zone !== 'trash' && zone !== 'banished') return; const d = x.myDecision();
      if (d && (d.kind === 'targets' || d.kind === 'mulligan' || d.kind === 'pay')) return;      // Auswahl aus der Ablage: bisheriger Dialog
      e.stopPropagation(); e.preventDefault(); openPileCar(+pile.getAttribute('data-owner'), zone); return; }
    const hero = t.closest('.hrz [data-card-id]');
    if (hero) { const id = hero.getAttribute('data-card-id'); const d = x.myDecision(); const busy = d && (d.kind === 'targets' || d.kind === 'mulligan' || d.kind === 'pay');
      if (!busy && !((s.acts && s.acts[id]) || (s.plays && s.plays[id])) && !(x.apEligible && x.apEligible(id))) { e.stopPropagation(); e.preventDefault(); s.hoverEl = hero; x.showPreview(hero); x.pinPreview(); } }
  }, true);
}

/* ------------------------------------------------------------------ Vollbild-Kartenansicht (Langdruck) */
// ui.js zeigt bei Langdruck die fixierte Vorschau (Karte + Zustandsfenster). Auf dem Handy wird sie zum Vollbild;
// Tippen / Wischen nach unten / Kreuz schliessen sie.
function viewerUi() {
  const s = S(); if (!s || !s.el || !s.el.preview) return; const pv = s.el.preview;
  const add = () => { syncSoon(); if (!M.on || !pv.classList.contains('pinned') || pv.querySelector('.pv-close')) return; fitCard(pv); const b = h('button', { class: 'pv-close', type: 'button', 'aria-label': 'Close' }, '✕'); pv.appendChild(b); vib(14); };
  try { new MutationObserver(add).observe(pv, { childList: true, attributes: true, attributeFilter: ['class'] }); } catch (e) { /* ignore */ }
  const close = () => { const x = X(); if (x) x.hidePreview(); };
  let g = null;
  pv.addEventListener('pointerdown', e => { if (M.on && pv.classList.contains('pinned')) g = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; }, true);
  pv.addEventListener('pointermove', e => { if (g && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) g.moved = true; }, true);
  pv.addEventListener('pointerup', e => {
    if (!g || e.pointerId !== g.id) return; const G = g; g = null; if (!M.on || !pv.classList.contains('pinned')) return;
    const dy = e.clientY - G.y; if (e.target.closest && e.target.closest('.pvs-chip.kw, .tp.abl, .pv-abtn')) return; if ([...pv.querySelectorAll('.tp.abl')].some(l => { const r = l.getBoundingClientRect(); return e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3; })) return;   // v10: Faehigkeitszeilen/-knoepfe der Vollbildkarte duerfen nicht die Ansicht schliessen
    if (!G.moved || dy > 60) { e.stopPropagation(); close(); const st = S(); if (st) st.dragEnd = performance.now(); }
  }, true);
}

/* ------------------------------------------------------------------ Zustand abgleichen (nach jedem Neuzeichnen des Tisches) */
function sync() {
  const s = S(), x = X(); if (!M.on || !s || !x) return; const v = s.view; const inGame = !!(s.inGame && v);
  html.classList.toggle('m-ingame', inGame); if (M.bindSb) M.bindSb(); slot();
  const d = inGame ? x.myDecision() : null;
  // Hand aufklappen, wenn Handkarten gewaehlt werden muessen (Mulligan, Zielwahl in der Hand)
  let up = false; if (d && (d.kind === 'mulligan' || d.kind === 'targets')) { const ids = new Set(handCards().map(c => c.id)); up = (d.candidates || d.cards || []).some(c => ids.has(c && c.id ? c.id : c)); if (d.kind === 'mulligan') up = true; }
  if (up !== M.up) { M.up = up; html.classList.toggle('m-handup', up); layout(true); }
  html.classList.toggle('m-pay', !!(d && d.kind === 'pay'));
  const fon = fanActive(); html.classList.toggle('m-fan', fon); if (F.sticky && (!fon || fanIds().indexOf(F.sticky) < 0 || !!s.drag)) { F.sticky = null; if (!F.g) F.idx = -1; } if (F.idx >= fanCards().length) F.idx = -1; if (fon || F.css) fanRender();
  // Karussell nachfuehren: schliessen, wenn eine Auswahl/Zahlung ansteht; sonst Spielbarkeit neu bewerten
  const C = M.car; if (C && inGame) { if (d && d.kind !== 'main' && d.kind !== 'priority') closeCar(true); else { try { C.refresh && C.refresh(); } catch (e) { /* ignore */ } } }
  if (C && !inGame) closeCar(true);
}
function syncSoon() { if (syncT) return; syncT = requestAnimationFrame(() => { syncT = 0; sync(); }); }
let syncT = 0;
M.setVib = function (on) { M.vib = !!on; lsSet('rb.vibrate', on ? '1' : '0'); if (M.vib) vib(30); };
function watch() {
  const s = S(); if (!s || !s.el || !s.el.game) return;
  try { new MutationObserver(syncSoon).observe(s.el.game, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
  try { new MutationObserver(syncSoon).observe(s.root || doc.body, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* ignore */ }
  try { if (s.el.popHost) new MutationObserver(syncSoon).observe(s.el.popHost, { childList: true }); } catch (e) { /* ignore */ }
  // Haptik bei Treffern/Schaden: kurzer Impuls, sobald eine Schadens-/Wert-Einblendung erscheint
  try { if (s.el.fx) new MutationObserver(ms => { if (!M.on) return; for (const m of ms) for (const n of m.addedNodes) { if (n.classList && n.classList.contains('fxf')) { vib(/dmg/.test(n.className) ? 24 : 12); return; } } }).observe(s.el.fx, { childList: true }); } catch (e) { /* ignore */ }
  const bindSb = () => { try { if (s.el.sidebar && s.el.sidebar !== M.sbEl) { M.sbEl = s.el.sidebar; new MutationObserver(syncSoon).observe(s.el.sidebar, { attributes: true, attributeFilter: ['class'] }); } } catch (e) { /* ignore */ } };
  M.bindSb = bindSb; bindSb();
}

M.init = function () {
  M.vib = lsGet('rb.vibrate', '1') !== '0';
  layout(); appFeel(); rotateUi(); handFan(); tapRoutes(); viewerUi(); watch(); sync();
  // ui.js ruft applyScale() auch beim Spielstart auf und ueberschreibt dann die Groessen: sofort wieder setzen
  try { new MutationObserver(() => { if (M.on && html.style.getPropertyValue('--cu') !== M.cu) layout(); }).observe(html, { attributes: true, attributeFilter: ['style'] }); } catch (e) { /* ignore */ }
  addEventListener('resize', () => { layout(); }); addEventListener('orientationchange', () => setTimeout(layout, 120));
  if (root.matchMedia) { try { matchMedia('(pointer: coarse)').addEventListener('change', layout); } catch (e) { /* ignore */ } }
};
RB.Mobile = M;
})(typeof window !== 'undefined' ? window : globalThis);
