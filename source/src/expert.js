(function (root) { 'use strict'; const RB = root.RB = root.RB || {}; const T = s => (RB.I18n ? RB.I18n.t(s) : s);
if (typeof document === 'undefined') return;
// Experten-Modus (Oberflaeche): Schalter in den Einstellungen, Bearbeiten-Menue (Rechtsklick / Langdruck + "Bearbeiten"), Experten-Leiste
// (Verlauf/Zeitleiste, Karte erschaffen, Spiel-Werkzeuge, Zustand speichern/laden, Fehler melden). Engine-Seite: src/engine.expert.js.
// Haengt sich ueber RB.UI._S / RB.UI._X und DOM-Beobachter an; ui.js bleibt unveraendert.
const doc = document, html = doc.documentElement;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
function h(tag, attrs) {
  const e = doc.createElement(tag);
  if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  const app = c => { if (c == null || c === false) return; if (Array.isArray(c)) { c.forEach(app); return; } e.appendChild(c && c.nodeType ? c : doc.createTextNode(String(c))); };
  for (let i = 2; i < arguments.length; i++) app(arguments[i]);
  return e;
}
const US = () => RB.UI && RB.UI._S, UX = () => RB.UI && RB.UI._X;
const XP = { panel: null, menu: null, fab: null, ask: null, confirm: null, tab: 'verlauf', dur: 'endOfTurn', kw: '', cOwner: 'me', cZone: 'hand', cPos: 'top', cq: '', ctrl: null, tapEdit: false, sess: null, asked: false, lastLen: -1, lastView: null, declined: false, note: '' };
const ZN = { hand: 'Hand', deck: 'Deck', trash: 'Trash', banished: 'Banished', base: 'Base', runes: 'Runes', runeDeck: 'Rune deck', championZone: 'Champion Zone', legend: 'Legend', hidden: 'facedown', chain: 'Chain' };
const isBf = z => typeof z === 'string' && /^bf[0-9]$/.test(z), isBoard = z => z === 'base' || isBf(z);
const sess = () => { const S = US(); return S && S.session && S.session.expertAvailable ? S.session : null; };
const view = () => { const S = US(); return S && S.inGame ? S.view : null; };
const ex = () => { const v = view(); return v && v.expert || null; };
const isOn = () => { const e = ex(); return !!(e && e.on); };
const defOf = id => (RB.Cards && RB.Cards.defs && RB.Cards.defs[id]) || null;
const cname = c => c && c.defId ? ((UX() && UX().ci(c.defId).name) || (defOf(c.defId) || {}).name || c.defId) : 'Facedown card';
const pname = i => { const v = view(); return v && v.players[i] ? (i === v.me ? 'You' : v.players[i].name) : 'Player'; };
const bfNameOf = id => { const v = view(), b = v && v.battlefields.find(x => x.id === id); return b && b.card && b.card.defId ? cname(b.card) : id; };
const zlabel = z => isBf(z) ? bfNameOf(z) : (ZN[z] || z);
const toast = (t, k) => { const x = UX(); if (x && x.toast) x.toast(t, k || 'info'); };
function send(a) { const s = sess(); if (!s) { toast('Expert actions are not available here.', 'err'); return; } s.expertDo(a); }

/* ------------------------------------------------------------------ Karten/Ziele finden */
function findCard(v, id) {
  for (const pl of v.players) {
    for (const c of [pl.legend, pl.championZone].concat(pl.extraLegends || [])) if (c && c.id === id) return c;
    for (const z of ['hand', 'base', 'trash', 'banished', 'runes', 'deck', 'runeDeck']) for (const c of (pl[z] || [])) if (c.id === id) return c;
  }
  for (const b of v.battlefields) { if (b.card && b.card.id === id) return b.card; for (const z of ['units', 'gear', 'hidden']) for (const c of (b[z] || [])) if (c.id === id) return c; }
  for (const it of (v.chain || [])) if (it.card && it.card.id === id) return it.card;
  return null;
}
function resolveTarget(el) {
  if (!el || !el.closest || el.closest('.xp-menu, .xp-panel, .xp-fab, .xp-ask, .xp-confirm')) return null;
  let t = el.closest('.ch-item[data-chain-id]'); if (t) return { kind: 'chain', id: t.getAttribute('data-chain-id') };
  t = el.closest('[data-card-id]'); if (t) { const id = t.getAttribute('data-card-id'); if (id && !/^pv-/.test(id)) return { kind: 'card', id }; }
  t = el.closest('[data-pile][data-owner], [data-pk][data-owner]'); if (t) return { kind: 'pile', zone: t.getAttribute('data-pile') || t.getAttribute('data-pk'), owner: +t.getAttribute('data-owner') };
  t = el.closest('.scol'); if (t) { const v = view(); return { kind: 'player', player: t.classList.contains('me') ? v.me : 1 - v.me }; }
  t = el.closest('.pool[data-pool]'); if (t) { const v = view(); return { kind: 'player', player: t.getAttribute('data-pool') === 'me' ? v.me : 1 - v.me }; }
  t = el.closest('[data-bf]'); if (t) return { kind: 'bf', id: t.getAttribute('data-bf') };
  return null;
}

/* ------------------------------------------------------------------ kleine Bausteine */
function chip(label, fn, o) { o = o || {}; return h('button', { class: 'xp-chip' + (o.on ? ' on' : '') + (o.warn ? ' warn' : ''), type: 'button', disabled: o.disabled, title: o.title, 'data-xp': o.id, onclick: ev => { ev.stopPropagation(); fn(ev); } }, label); }
function stepper(val, min, max, set, id) {
  const inp = h('input', { type: 'number', class: 'xp-num', value: String(val), min: String(min), max: String(max), 'data-xp': id, onchange: () => { const n = parseInt(inp.value, 10); if (isFinite(n)) set(clamp(n, min, max)); } });
  inp.addEventListener('keydown', e => { e.stopPropagation(); });
  return h('span', { class: 'xp-step' }, h('button', { type: 'button', class: 'xp-b', 'data-xp': id && id + '-dec', onclick: ev => { ev.stopPropagation(); set(clamp(val - 1, min, max)); } }, '−'), inp, h('button', { type: 'button', class: 'xp-b', 'data-xp': id && id + '-inc', onclick: ev => { ev.stopPropagation(); set(clamp(val + 1, min, max)); } }, '+'));
}
const row = (label, ...kids) => h('div', { class: 'xp-row' }, h('span', { class: 'xp-l' }, label), h('div', { class: 'xp-c' }, kids));
const sect = (title, ...kids) => h('div', { class: 'xp-sect' }, title ? h('div', { class: 'xp-st' }, title) : null, kids);
function select(opts, val, set, id) { const s = h('select', { class: 'xp-sel', 'data-xp': id, onchange: () => set(s.value) }, opts.map(o => h('option', { value: o[0], selected: o[0] === val }, o[1]))); s.addEventListener('keydown', e => e.stopPropagation()); return s; }
const DUR = [['endOfTurn', 'End of turn'], ['combat', 'Combat'], ['permanent', 'permanent']];

/* ------------------------------------------------------------------ Bearbeiten-Menue */
function closeMenu() { if (XP.menu) { XP.menu.el.remove(); XP.menu = null; } }
function openMenu(target, pos) {
  closeMenu(); if (!isOn()) return;
  const el = h('div', { class: 'xp-menu', role: 'dialog', 'aria-label': 'Expert: Edit' });
  const M = XP.menu = { el, target, pos: pos || { x: innerWidth / 2, y: innerHeight / 3 } };
  doc.body.appendChild(el); renderMenu(true);
  ['pointerdown', 'click', 'contextmenu', 'mouseover', 'mouseout'].forEach(t => el.addEventListener(t, e => { e.stopPropagation(); }));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
function renderMenu(place) {
  const M = XP.menu, v = view(); if (!M || !v) return; const t = M.target; let title = '', sub = '', body = null;
  if (t.kind === 'card') { const c = findCard(v, t.id); if (!c) { closeMenu(); return; } ({ title, sub, body } = cardMenu(c)); }
  else if (t.kind === 'player') ({ title, sub, body } = playerMenu(t.player));
  else if (t.kind === 'pile') ({ title, sub, body } = pileMenu(t.zone, t.owner));
  else if (t.kind === 'bf') ({ title, sub, body } = bfMenu(t.id));
  else if (t.kind === 'chain') ({ title, sub, body } = chainMenu(t.id));
  if (!body) { closeMenu(); return; }
  const sc = M.el.querySelector('.xp-mb'), top = sc ? sc.scrollTop : 0;
  while (M.el.firstChild) M.el.removeChild(M.el.firstChild);
  M.el.append(h('div', { class: 'xp-mh' }, h('div', { class: 'xp-mt' }, h('b', null, title), sub ? h('small', null, sub) : null), h('button', { class: 'xp-x', type: 'button', 'aria-label': 'Close', onclick: closeMenu }, '✕')), h('div', { class: 'xp-mb' }, body));
  const nsc = M.el.querySelector('.xp-mb'); if (nsc) nsc.scrollTop = top;
  if (place) placeMenu();
}
function placeMenu() {
  const M = XP.menu; if (!M) return; const el = M.el, W = innerWidth, H = innerHeight; el.style.maxHeight = (H - 16) + 'px';
  const r = el.getBoundingClientRect(); let x = M.pos.x + 8, y = M.pos.y + 8;
  if (html.classList.contains('is-mobile')) { x = W - r.width - 8; y = 8; } else { if (x + r.width > W - 8) x = Math.max(8, M.pos.x - r.width - 8); if (y + r.height > H - 8) y = Math.max(8, H - r.height - 8); }
  el.style.left = Math.max(8, x) + 'px'; el.style.top = Math.max(8, y) + 'px';
}
function moveChips(c, v) {
  const d = defOf(c.defId) || {}, type = d.type, out = [], z = c.zone, owner = c.owner, me = v.me;
  const mv = (zone, pos) => () => send({ op: 'move', id: c.id, zone, pos, ctrl: isBoard(zone) ? XP.ctrl : undefined });
  const add = (label, zone, pos, id) => out.push(chip(label, mv(zone, pos), { on: z === zone && !pos, id: 'move-' + (id || zone), disabled: z === zone && !pos && zone !== 'deck' }));
  if (type === 'rune') { add('Runes', 'runes'); add('Rune deck', 'runeDeck', 'bottom', 'runeDeck'); }
  else {
    add('Hand', 'hand'); add('Top of deck', 'deck', 'top', 'deck-top'); add('Bottom of deck', 'deck', 'bottom', 'deck-bottom'); add('Random place in deck', 'deck', 'random', 'deck-random');
    add('Trash', 'trash'); add('Banished', 'banished'); add('Base', 'base');
    for (const b of v.battlefields) out.push(chip(bfNameOf(b.id), mv(b.id), { on: z === b.id, id: 'move-' + b.id, disabled: z === b.id }));
    if (type === 'unit' && !c.token) add('Champion Zone', 'championZone');
  }
  if (c.token || c.exp) out.push(chip('Remove', mv('void'), { warn: true, id: 'move-void', title: 'Remove from game' }));
  return out;
}
function cardMenu(c) {
  const v = view(), d = defOf(c.defId) || {}, isRune = d.type === 'rune', board = isBoard(c.zone), inPlay = board || c.zone === 'legend' || c.zone === 'runes' || c.zone === 'championZone';
  const title = c.hidden ? 'Facedown card' : cname(c);
  const sub = zlabel(c.zone) + ' · ' + pname(c.owner) + (board && c.controller !== c.owner ? ' (control: ' + pname(c.controller) + ')' : '') + (c.exp ? ' · created' : '');
  if (XP.ctrl == null || XP.ctrlFor !== c.id) { XP.ctrl = board ? c.controller : c.owner; XP.ctrlFor = c.id; }
  const body = h('div', null);
  if (c.zone === 'legend' || c.zone === 'chain') { body.append(sect('', h('div', { class: 'xp-note' }, c.zone === 'chain' ? 'Cards on the chain: edit them in the "Game" tab or by right-clicking the chain item.' : 'The legend cannot be moved.'))); }
  if (c.zone !== 'legend' && c.zone !== 'chain') {
    body.append(sect('Move to', h('div', { class: 'xp-chips' }, moveChips(c, v)),
      !isRune ? row('Control (board)', chip('Me', () => { XP.ctrl = v.me; renderMenu(); }, { on: XP.ctrl === v.me, id: 'ctrl-me' }), chip('Opponent', () => { XP.ctrl = 1 - v.me; renderMenu(); }, { on: XP.ctrl === 1 - v.me, id: 'ctrl-opp' })) : null));
  }
  if (inPlay && !c.hidden) body.append(sect('Status', row('State', chip(c.exhausted ? 'Exhausted → ready' : 'Ready → exhausted', () => send({ op: 'ready', id: c.id, exhausted: !c.exhausted }), { id: 'ready' }))));
  if (board && !c.hidden) {
    const st = body.lastChild;
    st.append(row('Damage', stepper(c.damage || 0, 0, 99, n => send({ op: 'damage', id: c.id, n }), 'damage')),
      row('Buff', stepper(c.buffed ? 1 + (c.buffExtra || 0) : 0, 0, 9, n => send({ op: 'counter', id: c.id, kind: 'buff', n }), 'buff'), chip(c.stunned ? 'Stunned ✓' : 'Stunned', () => send({ op: 'counter', id: c.id, kind: 'stun', n: c.stunned ? 0 : 1 }), { on: c.stunned, id: 'stun' })));
    const kws = RB.Expert ? RB.Expert.keywords() : [];
    body.append(sect('Might & keywords',
      row('Duration', DUR.map(o => chip(o[1], () => { XP.dur = o[0]; renderMenu(); }, { on: XP.dur === o[0], id: 'dur-' + o[0] }))),
      row('Might', [-3, -2, -1, 1, 2, 3].map(n => chip((n > 0 ? '+' : '') + n, () => send({ op: 'mod', id: c.id, might: n, until: XP.dur }), { id: 'might' + (n > 0 ? '+' : '') + n }))),
      row('Keyword', select([['', '–'], ...kws.map(k => [k, k])], XP.kw, k => { XP.kw = k; }, 'kw'), chip('Give', () => XP.kw && send({ op: 'kw', id: c.id, kw: XP.kw, give: true, until: XP.dur }), { id: 'kw-give' }), chip('Take', () => XP.kw && send({ op: 'kw', id: c.id, kw: XP.kw, give: false, until: XP.dur }), { id: 'kw-take' })),
      (c.mods || []).length ? row('Effect', (c.mods || []).map((m, i) => chip(((m.might ? (m.might > 0 ? '+' : '') + m.might + ' Might' : '') + (m.keywords ? ' ' + m.keywords.join(',') : '') || 'Effect') + ' ✕', () => send({ op: 'unmod', id: c.id, index: i }), { id: 'unmod-' + i, title: 'Remove' }))) : null));
  }
  const more = [];
  if (!c.hidden && c.zone !== 'void') more.push(chip('Reveal', () => send({ op: 'reveal', id: c.id }), { id: 'reveal' }));
  if (!c.hidden && c.defId && !isRune && !c.token) more.push(chip('Create a copy in hand', () => send({ op: 'create', defId: c.defId, owner: v.me, zone: 'hand' }), { id: 'copy' }));
  if (more.length) body.append(sect('More', h('div', { class: 'xp-chips' }, more)));
  return { title, sub, body };
}
function poolRows(i) {
  const v = view(), p = v.players[i], pool = p.pool || { energy: 0, power: {} }, out = [];
  out.push(row('Energy', stepper(pool.energy || 0, 0, 99, n => send({ op: 'pool', player: i, key: 'energy', n }), 'pool-energy')));
  out.push(row('Spell Energy', stepper(pool.spellEnergy || 0, 0, 99, n => send({ op: 'pool', player: i, key: 'spellEnergy', n }), 'pool-spell')));
  const doms = (RB.Cards && RB.Cards.DOMAINS || []).concat('any');
  out.push(h('div', { class: 'xp-pw' }, doms.map(d => h('label', { class: 'xp-pwi' }, h('span', null, d === 'any' ? 'Any' : d), stepper((pool.power || {})[d] || 0, 0, 99, n => send({ op: 'pool', player: i, key: d, n }), 'pool-' + d)))));
  return out;
}
function playerMenu(i) {
  const v = view(), p = v.players[i], body = h('div', null);
  body.append(sect('Points & XP', row('Points', stepper(p.points || 0, 0, 99, n => send({ op: 'points', player: i, n }), 'points')), row('XP', stepper(p.xp || 0, 0, 99, n => send({ op: 'counter', kind: 'xp', player: i, n }), 'xp'))),
    sect('Energy / Power pool', poolRows(i)),
    sect('More', h('div', { class: 'xp-chips' },
      chip('Is the active player (Main Phase)', () => send({ op: 'turn', active: i, phase: 'main' }), { id: 'turn', title: 'Set the active player and jump to the Main Phase' }),
      chip('Shuffle deck', () => send({ op: 'shuffle', player: i, zone: 'deck' }), { id: 'shuffle-deck' }), chip('Shuffle rune deck', () => send({ op: 'shuffle', player: i, zone: 'runeDeck' }), { id: 'shuffle-rune' }),
      chip('Create card …', () => { XP.cOwner = i === v.me ? 'me' : 'opp'; openPanel('create'); closeMenu(); }, { id: 'to-create' }))));
  return { title: p.name + (i === v.me ? ' (you)' : ''), sub: 'Player', body };
}
function pileMenu(zone, owner) {
  const v = view(), p = v.players[owner], body = h('div', null), mine = owner === v.me, e = ex();
  let cards = [], known = true;
  if (zone === 'deck') { cards = mine ? (e.deck || []) : (p.deck || []); known = mine; }
  else if (zone === 'runeDeck') { cards = mine ? (e.runeDeck || []) : (p.runeDeck || []); known = mine; }
  else cards = p[zone] || [];
  const mvTop = (to, pos) => chip('Top → ' + ZN[to], () => { const c = (p[zone] || [])[0]; if (c) send({ op: 'move', id: c.id, zone: to }); }, { id: 'top-' + to, disabled: !(p[zone] || []).length });
  const acts = [];
  if (zone === 'deck' || zone === 'runeDeck') acts.push(chip('Shuffle', () => send({ op: 'shuffle', player: owner, zone }), { id: 'shuffle' }));
  if (zone === 'deck') acts.push(mvTop('hand'), mvTop('trash'), mvTop('banished'));
  if (zone === 'trash' || zone === 'banished' || zone === 'deck') acts.push(chip('Create card …', () => { XP.cOwner = mine ? 'me' : 'opp'; XP.cZone = zone === 'deck' ? 'deck' : zone; openPanel('create'); closeMenu(); }, { id: 'to-create' }));
  body.append(sect('Actions', h('div', { class: 'xp-chips' }, acts)));
  body.append(sect((known ? 'Cards (' : 'Cards (facedown, ') + cards.length + ')', h('div', { class: 'xp-list' }, cards.slice(0, 80).map((c, i) => h('button', { class: 'xp-li', type: 'button', 'data-xp': 'pile-card', onclick: ev => { ev.stopPropagation(); openMenu({ kind: 'card', id: c.id }, XP.menu.pos); } }, h('i', null, i + 1), known && c.defId ? cname(c) : 'Facedown card'))), cards.length > 80 ? h('div', { class: 'xp-note' }, '… ' + (cards.length - 80) + ' more') : null));
  return { title: ZN[zone] + ' of ' + pname(owner), sub: 'Zone', body };
}
function bfMenu(id) {
  const v = view(), b = v.battlefields.find(x => x.id === id); if (!b) return {};
  const body = h('div', null);
  body.append(sect('Control', h('div', { class: 'xp-chips' }, chip('Nobody', () => send({ op: 'bfControl', bf: id, ctrl: null }), { on: b.controller == null, id: 'bfc-none' }), chip('Me', () => send({ op: 'bfControl', bf: id, ctrl: v.me }), { on: b.controller === v.me, id: 'bfc-me' }), chip('Opponent', () => send({ op: 'bfControl', bf: id, ctrl: 1 - v.me }), { on: b.controller === 1 - v.me, id: 'bfc-opp' }))));
  const all = (b.units || []).concat(b.gear || []);
  body.append(sect('Cards here (' + all.length + ')', h('div', { class: 'xp-list' }, all.map(c => h('button', { class: 'xp-li', type: 'button', onclick: ev => { ev.stopPropagation(); openMenu({ kind: 'card', id: c.id }, XP.menu.pos); } }, cname(c), h('small', null, ' ' + pname(c.controller)))))));
  return { title: bfNameOf(id), sub: 'Battlefield', body };
}
function chainMenu(id) {
  const v = view(), i = (v.chain || []).findIndex(x => x.id === id); if (i < 0) return {}; const it = v.chain[i], body = h('div', null), n = v.chain.length;
  const nm = it.sourceName || (it.defId ? cname(it) : 'Ability');
  body.append(sect('Remove', h('div', { class: 'xp-chips' }, chip(it.card ? 'Remove → trash' : 'Remove', () => { send({ op: 'chainRemove', itemId: id, to: 'trash' }); closeMenu(); }, { id: 'chain-rm' }),
    it.card ? chip('→ Hand', () => { send({ op: 'chainRemove', itemId: id, to: 'hand' }); closeMenu(); }, { id: 'chain-hand' }) : null, it.card ? chip('→ Banished', () => { send({ op: 'chainRemove', itemId: id, to: 'banished' }); closeMenu(); }, { id: 'chain-ban' }) : null)),
    sect('Order (bottom = played first, top = resolves first)', row('Position ' + (i + 1) + ' of ' + n, chip('▲ move up', () => send({ op: 'chainMove', itemId: id, to: i + 1 }), { disabled: i >= n - 1, id: 'chain-up' }), chip('▼ move down', () => send({ op: 'chainMove', itemId: id, to: i - 1 }), { disabled: i <= 0, id: 'chain-down' }))));
  return { title: nm, sub: 'Chain item', body };
}

/* ------------------------------------------------------------------ Experten-Leiste */
function closePanel() { if (XP.panel) { XP.panel.remove(); XP.panel = null; } syncFab(); }
function openPanel(tab) { if (tab) XP.tab = tab; if (!XP.panel) { XP.panel = h('div', { class: 'xp-panel', role: 'dialog', 'aria-label': 'Expert bar' }); ['pointerdown', 'click', 'contextmenu'].forEach(t => XP.panel.addEventListener(t, e => e.stopPropagation())); doc.body.appendChild(XP.panel); } renderPanel(); syncFab(); }
const TABS = [['verlauf', 'History'], ['create', 'Create'], ['spiel', 'Game'], ['zustand', 'State']];
function renderPanel() {
  const P = XP.panel, v = view(), e = ex(); if (!P || !v || !e) return;
  const sc = P.querySelector('.xp-pb'), top = sc ? sc.scrollTop : 0; while (P.firstChild) P.removeChild(P.firstChild);
  let body;
  if (XP.tab === 'verlauf') body = tabVerlauf(v, e); else if (XP.tab === 'create') body = tabErschaffen(v, e); else if (XP.tab === 'spiel') body = tabSpiel(v, e); else body = tabZustand(v, e);
  P.append(h('div', { class: 'xp-ph' }, h('b', null, 'Expert'), h('div', { class: 'xp-tabs' }, TABS.map(t => h('button', { class: 'xp-tab' + (XP.tab === t[0] ? ' on' : ''), type: 'button', 'data-xp': 'tab-' + t[0], onclick: () => { XP.tab = t[0]; renderPanel(); } }, t[1]))), h('button', { class: 'xp-x', type: 'button', 'aria-label': 'Close', 'data-xp': 'panel-close', onclick: closePanel }, '✕')), h('div', { class: 'xp-pb' }, body));
  const nsc = P.querySelector('.xp-pb'); if (nsc) nsc.scrollTop = top;
}
function askConfirm(text, okLabel, fn) {
  if (XP.confirm) XP.confirm.remove();
  const el = XP.confirm = h('div', { class: 'xp-confirm', role: 'alertdialog' }, h('div', { class: 'xp-cbox' }, h('p', null, text), h('div', { class: 'xp-cbtn' }, chip('Cancel', () => { el.remove(); XP.confirm = null; }, { id: 'confirm-cancel' }), chip(okLabel, () => { el.remove(); XP.confirm = null; fn(); }, { warn: true, id: 'confirm-ok' }))));
  ['pointerdown', 'click', 'contextmenu'].forEach(t => el.addEventListener(t, ev => ev.stopPropagation())); doc.body.appendChild(el);
}
function jumpTo(k, lbl) {
  const net = ex() && ex().online;
  askConfirm('Back to ' + (k === 0 ? 'Game start' : 'step ' + k + (lbl ? ' („' + lbl.slice(0, 60) + '“)' : '')) + '? The game state is reset to this point in time' + (net ? ' – for the opponent as well' : '') + ' (the history is kept, you can also jump forward again).', 'Jump back', () => send({ op: 'jump', to: k }));
}
function tabVerlauf(v, e) {
  const body = h('div', null), n = e.len;
  body.append(sect('', h('div', { class: 'xp-chips' }, chip('↶ Back one step', () => n > 0 && jumpTo(n - 1, (e.list[e.list.length - 1] || {}).lbl), { id: 'back1', disabled: n < 1 }), chip('⏮ Game start', () => jumpTo(0), { id: 'back0', disabled: n < 1 })),
    h('div', { class: 'xp-note' }, n + ' steps recorded. "Back to here" restores the state AFTER this step – independent of the normal undo rules.')));
  const list = h('div', { class: 'xp-tl', 'data-xp': 'timeline' });
  e.list.slice().reverse().forEach(it => {
    if (it.k === 'sys') return;
    const cur = it.i + 1 === n;
    list.appendChild(h('div', { class: 'xp-tr k-' + it.k + (cur ? ' cur' : ''), 'data-i': it.i + 1 }, h('span', { class: 'xp-tn' }, '#' + (it.i + 1)), h('span', { class: 'xp-tx' }, h('small', null, 'Turn ' + it.t + ' · ' + pname(it.p)), it.lbl || ''),
      cur ? h('span', { class: 'xp-now' }, 'now') : h('button', { class: 'xp-go', type: 'button', 'data-xp-jump': it.i + 1, onclick: ev => { ev.stopPropagation(); jumpTo(it.i + 1, it.lbl); } }, 'Back to here')));
  });
  if (e.list.length && e.list[0].i > 0) list.appendChild(h('div', { class: 'xp-note' }, 'Older steps (#1–#' + e.list[0].i + ') only via "Game start".'));
  body.append(list); return body;
}
function tabErschaffen(v, e) {
  const body = h('div', null), RBx = RB.Expert; const zones = [['hand', 'Hand'], ['deck', 'Deck'], ['trash', 'Trash'], ['banished', 'Banished'], ['base', 'Base']].concat(v.battlefields.map(b => [b.id, bfNameOf(b.id)]));
  const results = h('div', { class: 'xp-list', 'data-xp': 'create-results' });
  const fill = () => {
    while (results.firstChild) results.removeChild(results.firstChild);
    (RBx.searchCards(XP.cq, 30)).forEach(r => {
      const isRune = r.type === 'rune', zone = isRune ? 'runes' : XP.cZone, owner = XP.cOwner === 'me' ? v.me : 1 - v.me, tok = r.type === 'token' || /Token/.test((defOf(r.defId) || {}).supertypes || '');
      results.appendChild(h('div', { class: 'xp-li' }, h('span', { class: 'xp-ln' }, r.name, h('small', null, ' ' + r.type + (r.code ? ' · ' + r.code : ''))),
        chip('Create', () => send({ op: 'create', defId: r.defId, owner, zone: (tok || isBoard(zone)) && !isBoard(zone) ? 'base' : zone, pos: XP.cPos }), { id: 'create-' + r.defId })));
    });
    if (!results.firstChild) results.appendChild(h('div', { class: 'xp-note' }, 'No card found.'));
  };
  const q = h('input', { type: 'search', class: 'xp-q', placeholder: 'Search card (name or code) …', value: XP.cq, 'data-xp': 'create-q' });
  q.addEventListener('input', () => { XP.cq = q.value; fill(); }); q.addEventListener('keydown', ev => ev.stopPropagation());
  body.append(sect('Create card', q,
    row('Owner', chip('Me', () => { XP.cOwner = 'me'; renderPanel(); }, { on: XP.cOwner === 'me', id: 'co-me' }), chip('Opponent', () => { XP.cOwner = 'opp'; renderPanel(); }, { on: XP.cOwner === 'opp', id: 'co-opp' })),
    row('Zone', select(zones, XP.cZone, z => { XP.cZone = z; renderPanel(); }, 'create-zone'), (XP.cZone === 'deck') ? select([['top', 'top'], ['bottom', 'bottom'], ['random', 'random']], XP.cPos, p => { XP.cPos = p; }, 'create-pos') : null),
    h('div', { class: 'xp-note' }, 'Runes go to the runes automatically, tokens onto the board. Created cards do not count toward deck size.')), results);
  fill(); return body;
}
function tabSpiel(v, e) {
  const body = h('div', null), chain = v.chain || [];
  body.append(sect('Chain (' + chain.length + ')', chain.length ? h('div', { class: 'xp-list' }, chain.map((it, i) => h('button', { class: 'xp-li', type: 'button', 'data-xp': 'chain-item', onclick: ev => { ev.stopPropagation(); openMenu({ kind: 'chain', id: it.id }, { x: innerWidth - 330, y: 80 }); } }, h('i', null, i + 1), it.sourceName || 'Ability', h('small', null, ' ' + pname(it.controller))))) : h('div', { class: 'xp-note' }, 'The chain is empty.')),
    sect('Turn & phase', row('Active player', chip('Me', () => send({ op: 'turn', active: v.me, phase: v.phase === 'gameover' ? 'main' : (v.phase || 'main') }), { on: v.active === v.me, id: 'turn-me' }), chip('Opponent', () => send({ op: 'turn', active: 1 - v.me, phase: v.phase || 'main' }), { on: v.active === 1 - v.me, id: 'turn-opp' })),
      row('Phase', ['awaken', 'beginning', 'channel', 'draw', 'main', 'ending'].map(ph => chip(({ awaken: 'Awaken', beginning: 'Beginning', channel: 'Channel', draw: 'Draw', main: 'Main', ending: 'End' })[ph], () => send({ op: 'turn', active: v.active, phase: ph }), { on: v.phase === ph, id: 'phase-' + ph }))),
      h('div', { class: 'xp-note' }, 'Setting the phase plays the following phases automatically up to the Main Phase (turn number ' + v.turn + ').')),
    sect('Emergency exit', h('div', { class: 'xp-chips' }, chip('Cancel pending effect', () => askConfirm('Cancel the open decision or running effect? The game jumps to the next Main Phase decision.', 'Cancel', () => send({ op: 'abort' })), { id: 'abort', warn: true }), chip('End showdown', () => send({ op: 'endShowdown' }), { id: 'end-showdown', warn: true, disabled: !v.showdown })),
      h('div', { class: 'xp-note' }, 'Only if the game is stuck: the effect is discarded, cards stay where they are.')),
    sect('Edit cards', h('div', { class: 'xp-note' }, 'Right-click a card, a pile, the score bar, the rune pool or a battlefield. On a phone: long-press a card and choose "Edit" – or turn on "Tap = Edit" below.'),
      h('div', { class: 'xp-chips' }, chip(XP.tapEdit ? 'Tap = Edit: ON' : 'Tap = Edit: off', () => { XP.tapEdit = !XP.tapEdit; syncFab(); renderPanel(); }, { on: XP.tapEdit, id: 'tapedit' }))));
  return body;
}
const SLOT_KEY = 'rb.expert.slots';
const slots = () => { try { const a = JSON.parse(lsGet(SLOT_KEY, '[]')); return Array.isArray(a) ? a : []; } catch (x) { return []; } };
function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = h('a', { href: url, download: name }); doc.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 500);
  XP.lastDownload = { name, obj };
}
const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
function tabZustand(v, e) {
  const body = h('div', null), s = sess(), local = !e.online;
  if (local) {
    body.append(sect('Browser storage', h('div', { class: 'xp-chips' }, chip('Save state', () => {
      const f = s.expertExport(); if (!f) { toast('Saving is not possible.', 'err'); return; }
      const a = slots(); a.unshift({ at: Date.now(), turn: v.turn, label: 'Turn ' + v.turn + ' · ' + v.players[0].points + ':' + v.players[1].points + ' points', data: f }); while (a.length > 4) a.pop();
      try { localStorage.setItem(SLOT_KEY, JSON.stringify(a)); toast('State saved.', 'info'); } catch (x) { toast('Storage full – use the file export.', 'err'); } renderPanel();
    }, { id: 'save' }), chip('Export as file', () => { const f = s.expertExport(); if (f) download('riftbound-zustand-' + stamp() + '.json', f); }, { id: 'export' }),
    chip('Import file …', () => { const inp = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' }); inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { askConfirm('Load state from "' + f.name + '"? The current game state is replaced (you can go back via the history).', 'Load', () => s.expertLoad(JSON.parse(String(r.result)))); } catch (x) { toast('Not a valid file.', 'err'); } }; r.readAsText(f); inp.remove(); }); doc.body.appendChild(inp); inp.click(); }, { id: 'import' })),
      slots().length ? h('div', { class: 'xp-list' }, slots().map((sl, i) => h('div', { class: 'xp-li' }, h('span', { class: 'xp-ln' }, new Date(sl.at).toLocaleString('de-DE'), h('small', null, ' ' + sl.label)),
        chip('Load', () => askConfirm('Load the saved state? The current game state is replaced (you can go back via the history).', 'Load', () => s.expertLoad(sl.data)), { id: 'load-' + i }),
        chip('✕', () => { const a = slots(); a.splice(i, 1); lsSet(SLOT_KEY, JSON.stringify(a)); renderPanel(); }, { title: T('Delete') })))) : h('div', { class: 'xp-note' }, 'Nothing saved yet (up to 4 slots).')));
  } else body.append(sect('State', h('div', { class: 'xp-note' }, 'Online games have no state saving/loading (hidden opponent cards). The History tab still works.')));
  const ta = h('textarea', { class: 'xp-ta', placeholder: 'What went wrong? (optional)', rows: '2', 'data-xp': 'report-note' }, XP.note); ta.addEventListener('input', () => { XP.note = ta.value; }); ta.addEventListener('keydown', ev => ev.stopPropagation());
  body.append(sect('Report a bug', ta, h('div', { class: 'xp-chips' }, chip('Save bug report (file)', () => { const rep = s.expertReport(XP.note); download('riftbound-fehler-' + stamp() + '.json', rep); toast('Report saved – please send the file.', 'info'); }, { id: 'report' })),
    h('div', { class: 'xp-note' }, 'Contains the last 50 log entries, the last actions and ' + (local ? 'the complete game state.' : 'your game view (online without the opponent\'s hidden cards).'))));
  body.append(sect('Expert mode', h('div', { class: 'xp-chips' }, chip('Leave expert mode', () => setSetting(false), { id: 'off', warn: true }))));
  return body;
}

/* ------------------------------------------------------------------ Schalter (Einstellungen), Modus-Abgleich, Anzeige */
function setSetting(on) {
  lsSet('rb.expert', on ? '1' : '0'); XP.asked = false; XP.declined = false;
  const s = sess(), v = view(); if (s && v) syncMode(true);
  doc.querySelectorAll('[data-xpset]').forEach(b => b.classList.toggle('on', b.getAttribute('data-xpset') === (on ? '1' : '0')));
  if (!on) { closeMenu(); closePanel(); XP.tapEdit = false; }
}
function syncMode(force) {
  const s = sess(), v = view(), e = ex(); if (!s || !v || !e) return;
  if (s.handover) return;
  if (XP.sess !== s) { XP.sess = s; XP.asked = false; XP.lastLen = -1; XP.declined = false; }
  if (e.len < XP.lastLen) { XP.asked = false; }   // neue Partie (Rematch): Modus ist zurueckgesetzt
  XP.lastLen = e.len;
  const want = lsGet('rb.expert', '0') === '1';
  if (want && !e.on) {
    if (!e.online) s.setExpert(true);
    else if ((force || !XP.asked) && !e.consent[v.me]) { XP.asked = true; s.setExpert(true); toast('Request sent – the opponent must agree to expert mode.', 'info'); }
  } else if (!want && e.on) s.setExpert(false);
}
function consentPrompt() {
  const v = view(), e = ex(); const need = !!(v && e && e.online && !e.on && e.consent[1 - v.me] && !e.consent[v.me] && !XP.declined);
  if (!need) { if (XP.ask) { XP.ask.remove(); XP.ask = null; } return; }
  if (XP.ask) return;
  XP.ask = h('div', { class: 'xp-ask', role: 'alertdialog' }, h('div', { class: 'xp-cbox' }, h('p', null, h('b', null, v.players[1 - v.me].name), ' wants to turn on expert mode (manual corrections to the game state, time jumps). Both players see every change in red in the log; you can turn the mode off at any time.'),
    h('div', { class: 'xp-cbtn' }, chip('Decline', () => { XP.declined = true; XP.ask.remove(); XP.ask = null; const s = sess(); if (s) s.setExpert(false); }, { id: 'ask-no' }), chip('Agree', () => { lsSet('rb.expert', '1'); XP.ask.remove(); XP.ask = null; const s = sess(); if (s) s.setExpert(true); }, { warn: true, id: 'ask-yes' }))));
  ['pointerdown', 'click', 'contextmenu'].forEach(t => XP.ask.addEventListener(t, ev => ev.stopPropagation())); doc.body.appendChild(XP.ask);
}
function syncFab() {
  const on = isOn() && !!view();
  html.classList.toggle('xp-on', on); html.classList.toggle('xp-tap', on && XP.tapEdit);
  if (!on) { if (XP.fab) { XP.fab.remove(); XP.fab = null; } return; }
  if (!XP.fab) { XP.fab = h('button', { class: 'xp-fab', type: 'button', 'data-xp': 'fab', title: 'Expert bar: history, create card, state, bug report', onclick: ev => { ev.stopPropagation(); if (XP.panel) closePanel(); else openPanel(); } }); ['pointerdown', 'contextmenu'].forEach(t => XP.fab.addEventListener(t, ev => ev.stopPropagation())); doc.body.appendChild(XP.fab); }
  const e = ex(); XP.fab.textContent = 'EXPERT' + (XP.tapEdit ? ' · Tap=Edit' : '') + (XP.panel ? ' ▾' : ' ▸'); XP.fab.classList.toggle('open', !!XP.panel); XP.fab.title = 'Expert bar (' + (e ? e.len : 0) + ' steps recorded)';
}
function tick() {
  const S = US(); const v = view(), s = sess();
  if (!S || !v || !s) { if (XP.fab || XP.menu || XP.panel || XP.ask) { closeMenu(); closePanel(); syncFab(); if (XP.ask) { XP.ask.remove(); XP.ask = null; } } return; }
  syncMode(); consentPrompt(); syncFab();
  if (!isOn()) { if (XP.menu) closeMenu(); if (XP.panel) closePanel(); return; }
  if (v !== XP.lastView) { XP.lastView = v; if (XP.menu) renderMenu(); if (XP.panel) renderPanel(); injectEdit(); }
}

/* ------------------------------------------------------------------ Eingabe: Rechtsklick, Langdruck-Knopf, Tippen=Bearbeiten */
function onCtxCapture(e) {
  if (!isOn() || !view()) return; if (e.target.closest && e.target.closest('.xp-menu, .xp-panel')) return;
  const t = resolveTarget(e.target); if (!t) return;
  e.preventDefault(); e.stopImmediatePropagation(); const x = UX(); if (x && x.hidePreview) x.hidePreview(); openMenu(t, { x: e.clientX, y: e.clientY });
}
function onClickCapture(e) {
  if (!isOn() || !view() || !e.target.closest) return;
  const eb = e.target.closest('.xp-edit'); if (eb) { e.preventDefault(); e.stopPropagation(); return; }
  if (!XP.tapEdit) return; const t = resolveTarget(e.target); if (!t) return;
  e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); openMenu(t, { x: e.clientX, y: e.clientY });
}
function openEditFor(id) { const x = UX(); if (x && x.hidePreview) x.hidePreview(); const M = root.RB && RB.Mobile; if (M && M.closeCarousel) M.closeCarousel(true); openMenu({ kind: 'card', id }, { x: innerWidth / 2, y: 60 }); }
function onPointerUpCapture(e) {
  const b = e.target.closest && e.target.closest('.xp-edit'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); const id = b.getAttribute('data-edit-id'); if (id) openEditFor(id);
}
function injectEdit() {
  if (!isOn()) return;
  const S = US(); if (!S) return;
  const pv = S.el && S.el.preview;
  if (pv && pv.style.display !== 'none' && pv.classList.contains('pinned') && !pv.querySelector('.xp-edit')) {
    const el = S.hoverEl, id = el && el.getAttribute && el.getAttribute('data-card-id');
    if (id) { const box = pv.querySelector('.pv-card') || pv; box.appendChild(h('button', { class: 'xp-edit', type: 'button', 'data-edit-id': id, 'data-xp': 'edit-btn' }, '✎ Edit')); }
  }
  const M = root.RB && RB.Mobile; const C = M && M.car;
  if (C && C.el && C.el.isConnected) {
    let b = C.el.querySelector('.xp-edit'); const c = C.cards && C.cards[C.idx];
    if (!b && C.el.querySelector('.hc-foot')) { b = h('button', { class: 'xp-edit car', type: 'button', 'data-xp': 'edit-btn' }, '✎ Edit'); C.el.querySelector('.hc-foot').appendChild(b); }
    if (b && c) b.setAttribute('data-edit-id', c.id);
  }
}
function boot() {
  root.addEventListener('contextmenu', onCtxCapture, true); root.addEventListener('click', onClickCapture, true); root.addEventListener('pointerup', onPointerUpCapture, true);
  doc.addEventListener('keydown', e => { if (e.key === 'Escape' && (XP.menu || XP.confirm)) { if (XP.confirm) { XP.confirm.remove(); XP.confirm = null; } else closeMenu(); } }, true);
  setInterval(tick, 300);
  try { const S = US(); if (S && S.el && S.el.preview) new MutationObserver(() => injectEdit()).observe(S.el.preview, { childList: true, attributes: true, attributeFilter: ['class', 'style'] }); } catch (e) { /* ignore */ }
  try { const M = root.RB && RB.Mobile; new MutationObserver(() => injectEdit()).observe(doc.body, { childList: true }); } catch (e) { /* ignore */ }
}
RB.ExpertUI = { setOn: setSetting, isOn: () => lsGet('rb.expert', '0') === '1', init: boot, openMenu, openPanel, closeMenu, closePanel, _XP: XP, tick };
const start = () => { if (RB.UI && RB.UI._S) boot(); else setTimeout(start, 100); };
if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
})(typeof window !== 'undefined' ? window : globalThis);
