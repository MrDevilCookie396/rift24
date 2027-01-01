(function (root) { 'use strict'; const RB = root.RB = root.RB || {};
// RB.UI - komplette Oberflaeche (Lobby, Spielbrett, Prompts, Log, Chat). Spricht nur mit `session`
// (SPEC 6), liest nur session.view (SPEC 5), RB.Engine.cardInfo und RB.Cards.decks.

/* ------------------------------------------------------------------ helpers */
function h(tag, attrs) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (sk.startsWith('--')) e.style.setProperty(sk, v[sk]); else e.style[sk] = v[sk]; } }
    else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'disabled' || k === 'checked' || k === 'readOnly' || k === 'selected') e[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (let i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function add(e, k) {
  if (k == null || k === false) return;
  if (Array.isArray(k)) k.forEach(x => add(e, x));
  else if (k.nodeType) e.appendChild(k);
  else e.appendChild(document.createTextNode(String(k)));
}
const NS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
  for (let i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }

/* ------------------------------------------------------------------ DOM-Abgleich (Keyed Morph)
   Statt den Tisch bei jedem View-Update komplett zu ersetzen, wird der frisch gebaute (nicht eingehaengte) Baum
   gegen den vorhandenen abgeglichen: Karten bleiben ueber data-fx (Karten-id) dieselben Knoten, nur geaenderte
   Attribute/Texte werden geschrieben. Ergebnis: kaum Layout-/Style-Arbeit, CSS-Uebergaenge laufen weiter. */
const MORPH_PIN = n => n.nodeType === 1 && (n.classList.contains('bf-scene') || n.classList.contains('w3d-fg')); // bf-scene: von syncScenes verwaltet; w3d-fg: Vordergrund-Canvas der 3D-Welt
function mkey(n) {
  if (n.nodeType !== 1) return null;
  let k = n.getAttribute('data-fx'); if (k) return 'f' + k;
  k = n.getAttribute('data-bf'); if (k) return 'b' + k;
  k = n.getAttribute('data-pk'); if (k) return 'p' + k + (n.getAttribute('data-owner') || '');
  k = n.getAttribute('data-pile'); if (k) return 'q' + k + (n.getAttribute('data-owner') || '') + n.className;
  if (n.classList.contains('uw')) { const c = n.firstChild; k = c && c.getAttribute && c.getAttribute('data-fx'); if (k) return 'u' + k; }
  return null;
}
function morphAttrs(o, n) {
  const na = n.attributes;
  for (let i = 0; i < na.length; i++) {
    const a = na[i]; let v = a.value;
    if (a.name === 'class' && o.classList.contains('has-img') && !n.classList.contains('has-img') && o.querySelector(':scope > img.cimg')) v += ' has-img';
    if (o.getAttribute(a.name) !== v) o.setAttribute(a.name, v);
  }
  const oa = o.attributes;
  for (let i = oa.length - 1; i >= 0; i--) { const nm = oa[i].name; if (!n.hasAttribute(nm)) o.removeAttribute(nm); }
}
function morphEl(o, n) {
  if (n.nodeType === 3) {
    if (o.nodeValue !== n.nodeValue) { const pe = o.parentNode; if (pe && pe.nodeType === 1 && window.RB && RB.Motion && /^\d+$/.test(n.nodeValue) && /^\d+$/.test(o.nodeValue) && (pe.classList.contains('pile-n') || (pe.nodeName === 'B' && pe.parentNode && /\bpl-[ep]\b/.test(pe.parentNode.className)))) RB.Motion.tick(pe, +n.nodeValue, { ms: 260 }); else o.nodeValue = n.nodeValue; }
    return;
  }
  morphAttrs(o, n);
  if (n.nodeName === 'IMG') return;
  morphKids(o, n);
}
function morphKids(o, n) {
  const oldKids = o.childNodes, nk = n.childNodes;
  if (!oldKids.length) { while (n.firstChild) o.appendChild(n.firstChild); return; }
  const byKey = new Map(), loose = [];
  for (let i = 0; i < oldKids.length; i++) { const c = oldKids[i]; if (MORPH_PIN(c)) continue; const k = mkey(c); if (k) byKey.set(k, c); else loose.push(c); }
  let li = 0; const out = [], used = new Set();
  while (n.firstChild) {
    const nc = n.firstChild; n.removeChild(nc); let oc = null; const k = mkey(nc);
    if (k) { oc = byKey.get(k) || null; if (oc && oc.nodeName !== nc.nodeName) oc = null; }
    else {
      const cn = nc.nodeType === 1 ? (nc.getAttribute('class') || '').split(' ')[0] : '';
      for (let j = li; j < loose.length; j++) { const c = loose[j]; if (!c || c.nodeType !== nc.nodeType || c.nodeName !== nc.nodeName) continue; if (c.nodeType === 1 && (c.getAttribute('class') || '').split(' ')[0] !== cn) continue; oc = c; loose[j] = null; if (j === li) li++; break; }
    }
    if (oc) { used.add(oc); morphEl(oc, nc); out.push(oc); } else out.push(nc);
  }
  for (let i = oldKids.length - 1; i >= 0; i--) { const c = oldKids[i]; if (!used.has(c) && !MORPH_PIN(c)) o.removeChild(c); }
  let cur = o.firstChild; while (cur && MORPH_PIN(cur)) cur = cur.nextSibling;
  for (let i = 0; i < out.length; i++) {
    const r = out[i];
    if (r === cur) { cur = cur.nextSibling; while (cur && MORPH_PIN(cur)) cur = cur.nextSibling; } else o.insertBefore(r, cur);
  }
}
const $ = (sel, el) => (el || document).querySelector(sel);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Polish: einheitliche Kurven/Dauern (Karten mit leichtem Overshoot, UI ease-out); gleiche Werte als CSS-Variablen --ease-card/--ease-out
const EASE = { card: 'cubic-bezier(.34,1.38,.5,1)', out: 'cubic-bezier(.2,.8,.3,1)', inout: 'cubic-bezier(.45,0,.25,1)' };   // same family as RB.Motion.E
const MT = { fast: 160, base: 280, slow: 520 };   // timing scale (RB.Motion.T)
const DUR = { play: 420, chain: 300, hit: 150, cap: 1500 };
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
/* ------------------------------------------------------------------ RB.I18n: Oberflaeche ist Englisch (Standard); Menues (Lobby, Einstellungen, Online, Deck) optional Deutsch.
   Spielbegriffe, Phasen, Schluesselwoerter und Kartentexte bleiben immer Englisch. t(englisch) -> Uebersetzung oder der englische Text selbst. */
const I18N_DE = {
"Slow": "Langsam",
"Normal": "Normal",
"Fast": "Schnell",
"Turn sound on": "Ton einschalten",
"Turn sound off": "Ton ausschalten",
"Volume": "Lautstärke",
"Full": "Voll",
"Simple": "Einfach",
"Off": "Aus",
"Settings": "Einstellungen",
"Effects": "Effekte",
"3D table, particles, projectiles, decay, waves": "3D-Tisch, Partikel, Geschosse, Zerfall, Wellen",
"No projectiles, particles or tilting": "Keine Geschosse, Partikel oder Kippen",
"Simple projectiles and few particles": "Einfache Geschosse und wenige Partikel",
"Battlefield scenes": "Battlefield-Szenen",
"Living scene behind each battlefield (full quality)": "Lebendige Szene hinter jedem Battlefield (volle Qualität)",
"No scenes (saves battery and graphics)": "Keine Szenen (schont Akku und Grafik)",
"Scenes with few particles (recommended for phones)": "Szenen mit wenigen Partikeln (empfohlen fürs Handy)",
"Off (default): you confirm every spell, ability and showdown of the opponent with \"Continue\" (Space / Enter). On: when you cannot respond, play continues automatically after a short display time (about 1.5 s).": "Aus (Standard): du bestätigst jeden Zauber, jede Fähigkeit und jeden Showdown des Gegners mit „Weiter“ (Leertaste / Enter). An: ohne Antwortmöglichkeit läuft es nach kurzer Anzeigezeit (ca. 1,5 s) automatisch weiter.",
"Auto-confirm when I cannot respond": "Automatisch bestätigen, wenn ich nicht reagieren kann",
"On": "An",
"On (default): the engine picks the runes to pay with. Off: you choose which runes to exhaust or recycle yourself.": "An (Standard): die Engine wählt die Runen zum Bezahlen. Aus: du wählst selbst, welche Runen du erschöpfst oder recycelst.",
"Auto-pay": "Automatisch bezahlen",
"Opponent speed": "Tempo des Gegners",
"Sound": "Ton",
"Master": "Gesamt",
"Music": "Musik",
"Ambience": "Umgebung",
"Concede": "Aufgeben",
"Settings: effects, speed, sound": "Einstellungen: Effekte, Tempo, Ton",
"Meta (tournament)": "Meta (Turnier)",
"My decks": "Eigene Decks",
"My deck": "Eigenes Deck",
"Your name": "Dein Name",
"Delete": "Löschen",
"No custom decks yet – paste a deck list above (\"Import deck\").": "Noch keine eigenen Decks – füge oben eine Deckliste ein (\"Deck importieren\").",
"Random deck": "Zufälliges Deck",
"Name of player 2": "Name Spieler 2",
"Unofficial fan project, not endorsed by Riot Games": "Inoffizielles Fan-Projekt, nicht von Riot Games unterstützt",
"Load card images from the web (turn off for offline play)": "Kartenbilder aus dem Netz laden (für Offline-Spiel ausschalten)",
"Load card images": "Kartenbilder laden",
"Skip dice and battlefield choice: random battlefields and random first player": "Ohne Würfeln und Battlefield-Wahl: zufällige Battlefields und zufälliger Startspieler",
"1 · Choose your deck": "1 · Wähle dein Deck",
"Import deck": "Deck importieren",
"2 · Versus a friend (online)": "2 · Gegen Freund (Online)",
"A public relay only introduces the two devices; the game itself runs directly between them.": "Ein öffentlicher Vermittler stellt die beiden Geräte nur einander vor; das Spiel selbst läuft direkt zwischen ihnen.",
"Versus AI": "Gegen KI",
"Start game": "Spiel starten",
"Two players on one PC": "Zu zweit an einem PC",
"Deck of player 2": "Deck Spieler 2",
"Card images © Riot Games – unofficial fan project, not endorsed by Riot Games.": "Kartenbilder © Riot Games – inoffizielles Fan-Projekt, nicht von Riot Games unterstützt.",
"This deck is not playable yet (it contains unimplemented cards).": "Dieses Deck ist noch nicht spielbar (enthält nicht umgesetzte Karten).",
"Do you really want to concede? Your opponent wins.": "Willst du das Spiel wirklich aufgeben? Dein Gegner gewinnt.",
"Yes, concede": "Ja, aufgeben",
"To lobby": "Zur Lobby",
"Rename": "Umbenennen",
"Easy": "Leicht",
"Hard": "Schwer",
"Plays quickly and makes mistakes.": "Spielt schnell und macht Fehler.",
"A solid opponent.": "Ein solider Gegner.",
"Plans its whole turn.": "Plant den ganzen Zug.",
"Plays each line out against your likely replies. Thinks longer.": "Spielt jede Linie gegen deine wahrscheinlichen Antworten durch. Denkt länger.",
"No level peeks at your hidden cards.": "Keine Stufe schaut in deine verdeckten Karten.",
"Expert": "Experte",
"Quick start": "Schnellstart",
"Opponent deck": "Gegnerdeck",
"Level": "Stufe",
"Copy": "Kopieren",
"Save": "Speichern",
"Resume": "Fortsetzen",
"Discard": "Verwerfen",
"Connect": "Verbinden",
"Join": "Beitreten",
"Language": "Sprache",
"Deutsch (menus only)": "Deutsch (nur Menüs)",
"Game terms and card texts always stay in English.": "Spielbegriffe und Kartentexte bleiben immer englisch.",
"Deck list": "Deckliste",
"Export": "Exportieren"
};
const I18n = RB.I18n = { lang: lsGet('rb.lang', 'en') === 'de' ? 'de' : 'en', de: I18N_DE,
  t(s) { return I18n.lang === 'de' && I18N_DE[s] != null ? I18N_DE[s] : s; },
  set(l) { I18n.lang = l === 'de' ? 'de' : 'en'; lsSet('rb.lang', I18n.lang); try { document.documentElement.lang = I18n.lang; } catch (e) { /* ignore */ } } };
const T = s => I18n.t(s);

/* ------------------------------------------------------------------ static data */
const DOMS = {
  Fury: { c: '#e0452c', sh: 'tri' }, Calm: { c: '#3fb6a8', sh: 'circ' }, Mind: { c: '#4a90e2', sh: 'dia' },
  Body: { c: '#e8902e', sh: 'sq' }, Chaos: { c: '#9a58d8', sh: 'star' }, Order: { c: '#e4c74a', sh: 'hex' }
};
const DOM_LIST = Object.keys(DOMS);
const domColor = d => (DOMS[d] ? DOMS[d].c : '#8a93a3');
const SHAPES = {
  tri: '<polygon points="12,2 22.5,21 1.5,21"/>', circ: '<circle cx="12" cy="12" r="10"/>', dia: '<polygon points="12,1.5 22.5,12 12,22.5 1.5,12"/>',
  sq: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/>', star: '<polygon points="12,0.5 15.2,8.8 23.5,12 15.2,15.2 12,23.5 8.8,15.2 0.5,12 8.8,8.8"/>',
  hex: '<polygon points="12,1.5 21.5,6.8 21.5,17.2 12,22.5 2.5,17.2 2.5,6.8"/>'
};
function domIcon(d, size) {
  const s = sv('svg', { viewBox: '0 0 24 24', width: size || 14, height: size || 14, class: 'dicon', 'aria-hidden': 'true' });
  const g = sv('g', { fill: domColor(d), stroke: 'rgba(0,0,0,.55)', 'stroke-width': '1.6' });
  g.innerHTML = (SHAPES[(DOMS[d] || { sh: 'circ' }).sh]); // statische, eigene Konstante
  s.appendChild(g); return s;
}
function domChip(d) { return h('span', { class: 'dchip', style: { '--dc': domColor(d) }, title: d }, domIcon(d, 13), h('span', null, d)); }
const TEMPO = { langsam: 2000, normal: 1300, schnell: 500 };
const TEMPO_DE = { get langsam() { return T('Slow'); }, get normal() { return T('Normal'); }, get schnell() { return T('Fast'); } };
const tempoMs = () => TEMPO[S.tempo] || 1300;
const kk = () => tempoMs() / 1300;
const PHASES = { mulligan: 'Mulligan', awaken: 'Awaken', beginning: 'Beginning', channel: 'Channel', draw: 'Draw', main: 'Main Phase', ending: 'Ending Phase', gameover: 'Game over' };
const TYPE_DE = { unit: 'Unit', spell: 'Spell', gear: 'Gear', equipment: 'Gear', legend: 'Legend', battlefield: 'Battlefield', rune: 'Rune', token: 'Token' };
const DECK_ZONES = ['hand', 'base', 'runes', 'trash', 'banished', 'deck', 'runeDeck'];
const OFFBOARD = { trash: 1, banished: 1, deck: 1, runeDeck: 1, revealed: 1 };

// Kurz-Erklaerungen der Schluesselwoerter (Vorschau, Tooltips). Schluessel = Engine-Name ohne Zahl.
const KW_NAME = { QuickDraw: 'Quick-Draw' };
const KW_DE = {
  Action: 'Playable on your turn or in showdowns.',
  Reaction: 'Playable any time, also in response to the chain.',
  Assault: '+N Might while the unit is an attacker.',
  Shield: '+N Might while the unit is a defender.',
  Tank: 'Is assigned combat damage first.',
  Ganking: 'May move from battlefield to battlefield.',
  Deflect: 'Opponents must pay N extra Power of any type to target it.',
  Hidden: 'Can be placed facedown at a battlefield for [A] and played later as a Reaction for free.',
  Legion: 'Bonus if you have already played another card this turn.',
  Vision: 'When played: look at the top card of your deck; you may recycle it.',
  Temporary: 'Is killed at the start of your next Beginning Phase.',
  Accelerate: 'For an additional cost (1 Energy + 1 Power) the unit enters ready.',
  Equip: 'Pay a cost to attach to one of your units; it gets the bonus Might.',
  QuickDraw: 'Gear with Reaction speed: attaches to one of your units immediately when played, without paying its Equip cost.',
  Weaponmaster: 'When played, you may attach one of your Equipment to this unit for [A] less (even one already attached).',
  Repeat: 'Additional cost: if paid, the spell\'s effect happens a second time.',
  Mighty: 'Mighty: the unit has 5 or more Might.',
  Unique: 'Your deck may contain only 1 card with this name.',
  Backline: 'Is assigned combat damage last.',
  Ambush: 'Ambush: may be played as a Reaction to a battlefield where you have units.',
  Hunt: 'Hunt: when the unit conquers or holds, you gain N XP.',
  Level: 'Level N: the effect after it applies while you have N or more XP (active levels are highlighted).',
  Empower: 'Empower: pay a cost to make the card Empowered (only if it is not yet).',
  Empowered: 'Empowered: the extra effect after "Empowered:" applies while the card is Empowered (the counter shows repeated Empowering).',
  Flow: 'Flow: the spell may be played from the trash for its Flow cost, then it is banished.',
  Burn: 'Burn N: the top N cards of the Main Deck go to the trash.',
  Predict: 'Predict N: look at the top N cards of the Main Deck, recycle any number, and put the rest back in any order.',
  Deploy: 'Deploy: is played only to a battlefield (even an enemy-held one) and dies if an opponent holds it.',
  Disarm: 'Disarm N: when the unit attacks, an enemy unit there gets N less Might (until end of turn).',
  'Show Off': 'Show Off: when played, you may reveal a matching card from your hand or choose one of your objects; some effects check whether you showed something.',
  Stun: 'Stunned: the unit deals no combat damage this turn.',
  Buff: 'Buff: +1 Might; a unit can only carry one Buff. Some effects spend it.',
  Add: 'Add: adds resources to your pool; it cannot be responded to.',
  Deathknell: 'Deathknell: triggers when this unit dies – you do the effect even though it is gone.'
};
// Schluesselwoerter, die nur im Kartentext stehen (nicht in keywords): Name -> Regex im deutschen Text
const KW_TEXT = [['Empowered', /\bEmpowered\b/], ['Empower', /\bEmpower\b/], ['Level', /\bLevel \d/], ['Predict', /\bPredict\b/], ['Burn', /\bBurn\b/], ['Deploy', /\bDeploy\b/], ['Disarm', /\bDisarm\b/], ['Show Off', /\bShow Off\b/], ['Flow', /\bFlow\b/], ['Hunt', /\bHunt\b/], ['Ambush', /\bAmbush\b/], ['Backline', /\bBackline\b/], ['Stun', /\bBetäub/], ['Buff', /\bBuff\b/]];
const kwBase = k => String(k).replace(/\s+\d+$/, '');
const kwLabel = k => { const b = kwBase(k); const rest = String(k).slice(b.length); return (KW_NAME[b] || b) + rest; };
const kwTip = k => { const b = kwBase(k); const t = KW_DE[b]; if (!t) return ''; const m = /\d+/.exec(String(k)); return m ? t.replace(/\bN\b/, m[0]) : t; };
function fmtCostObj(c, doms) { // {energy, power, any, recycleTrash, sacUnit} -> "1 Energie, 1 Order-Power"
  if (!c) return ''; const o = [];
  if (c.energy) o.push(c.energy + ' Energy');
  if (c.power) o.push(c.power + (doms && doms.length ? ' ' + doms.join('/') + '-' : ' ') + 'Power');
  if (c.any) o.push(c.any + ' Power of any type');
  if (c.recycleTrash) o.push('recycle ' + c.recycleTrash + ' cards from trash');
  if (c.sacUnit) o.push('sacrifice one of your units');
  return o.join(', ') || 'free';
}
// Gezeichnete Ersatzkarten fuer Token ohne Bild
const TOKEN_ART = {
  mech: '<g fill="none" stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><rect x="20" y="8" width="24" height="17" rx="4" fill="#8aa4c8"/><rect x="25" y="13" width="14" height="5" rx="2" fill="#ffd35a"/><rect x="14" y="27" width="36" height="21" rx="4" fill="#6f8bb5"/><rect x="5" y="28" width="9" height="17" rx="3" fill="#8aa4c8"/><rect x="50" y="28" width="9" height="17" rx="3" fill="#8aa4c8"/><rect x="18" y="49" width="10" height="11" rx="2" fill="#566f95"/><rect x="36" y="49" width="10" height="11" rx="2" fill="#566f95"/><circle cx="32" cy="37" r="4.5" fill="#ffd35a"/><path d="M32 3v5" /></g>',
  sand_soldier: '<g stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><path d="M14 30c0-12 8-20 18-20s18 8 18 20v6H14z" fill="#d9b66a"/><rect x="14" y="28" width="36" height="9" fill="#a9824a"/><rect x="20" y="31" width="24" height="3.5" rx="1.5" fill="#1b1405"/><path d="M10 60c0-10 9-16 22-16s22 6 22 16z" fill="#c29a55"/><path d="M32 4v8" fill="none"/><path d="M28 6h8" fill="none"/></g>',
  gold: '<g stroke="#0b1220" stroke-width="1.8"><circle cx="32" cy="32" r="24" fill="#f0c63e"/><circle cx="32" cy="32" r="17" fill="#f8dd78"/><path d="M32 19l4 9 10 1-7.5 6.5 2.5 10L32 40l-9 5.500 2.5-10L18 29l10-1z" fill="#d9a21b"/></g>',
  bomb: '<g stroke="#0b1220" stroke-width="1.8" stroke-linejoin="round"><circle cx="30" cy="38" r="20" fill="#2c3340"/><ellipse cx="23" cy="30" rx="6" ry="4" fill="#5b6679" stroke="none" transform="rotate(-35 23 30)"/><rect x="24" y="14" width="12" height="7" rx="2" fill="#8a8f99"/><path d="M36 17c8-1 10-6 13-9" fill="none" stroke="#c9a05a" stroke-width="2.6" stroke-linecap="round"/><path d="M49 3l2.600 5 5-1.800-3 4.600 4 3.200-5.400-.2-1.200 5-2.400-4.800-5 1.200 3.600-3.800-2.600-4.800z" fill="#ffb02e" stroke="#c4352b" stroke-width="1.2"/></g>',
  shadow_clone: '<g stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><path d="M32 6c9 0 14 7 14 15 0 5-2 8-4 10 9 3 14 10 14 22H8c0-12 5-19 14-22-2-2-4-5-4-10 0-8 5-15 14-15z" fill="#3a2f66"/><path d="M32 12c5 0 8 4 8 9s-3 8-8 8-8-3-8-8 3-9 8-9z" fill="#1c1636"/><path d="M26 21h4M34 21h4" stroke="#b79cff" stroke-width="2.400" stroke-linecap="round" fill="none"/><path d="M10 52c6-6 12-6 22-6s16 0 22 6" fill="none" stroke="#7d63d6" stroke-width="2" stroke-dasharray="3 3"/></g>',
  tentacle: '<g stroke="#0b1220" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 60c-4-14 2-22 10-26s8-12 2-18 0-12 10-10c8 2 12 10 8 16-3 5-6 7-5 11 1 5 8 6 9 16" fill="none" stroke-width="12" stroke="#2f8f86"/><path d="M14 60c-4-14 2-22 10-26s8-12 2-18 0-12 10-10c8 2 12 10 8 16-3 5-6 7-5 11 1 5 8 6 9 16" fill="none" stroke-width="7.500" stroke="#4fc3b6"/><g fill="#d9fff6" stroke="none"><circle cx="22" cy="38" r="1.600"/><circle cx="27" cy="29" r="1.600"/><circle cx="29" cy="20" r="1.600"/><circle cx="36" cy="12" r="1.600"/><circle cx="43" cy="30" r="1.600"/><circle cx="47" cy="46" r="1.600"/></g></g>',
  bird: '<g stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><path d="M10 30c8-2 14 2 20 8 6-12 16-16 26-14-6 4-9 8-10 13 3 2 6 5 8 9-8-2-13 0-18 6l-2 6-4-7c-8-1-16-5-20-11z" fill="#e8d6a0"/><path d="M40 22c0-6 4-9 8-8l5 3-5 3z" fill="#f0a63a"/><circle cx="44" cy="19" r="1.600" fill="#0b1220"/><path d="M24 36c6 0 11 3 15 8" fill="none" stroke="#b79a52"/></g>',
  sprite: '<g stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><path d="M32 30C22 14 8 12 6 22c-1 8 10 14 26 12z" fill="#9de6ff" fill-opacity=".85"/><path d="M32 30c10-16 24-18 26-8 1 8-10 14-26 12z" fill="#9de6ff" fill-opacity=".85"/><ellipse cx="32" cy="38" rx="7" ry="13" fill="#ffe27a"/><circle cx="32" cy="24" r="6.500" fill="#fff0b8"/><path d="M29 24h1.500M34 24h1.500" stroke="#0b1220" stroke-width="1.800" stroke-linecap="round" fill="none"/><g fill="#fff" stroke="none"><circle cx="12" cy="48" r="1.800"/><circle cx="52" cy="46" r="1.800"/><circle cx="46" cy="8" r="1.400"/></g></g>',
  reflection: '<g stroke="#0b1220" stroke-width="1.6" stroke-linejoin="round"><path d="M32 6c9 0 15 6 15 14 0 8-6 14-15 14S17 28 17 20 23 6 32 6z" fill="#bfe6ff" fill-opacity=".8"/><path d="M12 58c0-12 8-20 20-20s20 8 20 20z" fill="#9ccff0" fill-opacity=".8"/><path d="M22 14c3-3 6-4 10-4" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/></g>',
  _: '<g stroke="#0b1220" stroke-width="1.8"><circle cx="32" cy="32" r="22" fill="#6f8bb5"/><path d="M32 14l5 12 13 1-10 8.500 3.500 13L32 41l-11.500 7.500L24 35.500 14 27l13-1z" fill="#ffd35a"/></g>'
};
function tokenArtEl(defId) {
  const s = sv('svg', { viewBox: '0 0 64 64', class: 'tart-svg', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid meet' });
  s.innerHTML = TOKEN_ART[defId] || TOKEN_ART._; // statische, eigene Konstante
  return h('div', { class: 'tart' }, s);
}

// Kartentext mit Level-Markierung: "Level N:" ist aktiv (gruen), wenn der Besitzer N oder mehr XP hat, sonst gedimmt
function xpOf(card) {
  const v = S.view; if (!v || !v.players) return 0;
  const i = card && card.controller != null ? card.controller : (card && card.owner != null ? card.owner : v.me);
  const p = v.players[i]; return p && typeof p.xp === 'number' ? p.xp : 0;
}
const KW_BOLD = /(\b(?:Action|Reaction|Accelerate|Assault|Deflect|Shield|Tank|Temporary|Ganking|Legion|Repeat|Equip|Weaponmaster|Mighty|Hidden|Hunt|Backline|Ambush|Predict|Vision|Deploy|Burn|Flow|Empowered|Empower|Disarm|Show Off|Quick-Draw|Buff|Deathknell|Level \d+)\b(?::|(?= \d))?|\[[A-Za-z][A-Za-z -]*(?: \d+)?\]|\[\d+\]|\[>\])/g;
function costSym(tok) { // [1] [T] [E] [C] [A] [S] [>] als Symbole (Kosten/Macht)
  const k = tok.slice(1, -1);
  if (/^\d+$/.test(k)) return h('span', { class: 'cs en', title: k + ' Energy' }, k);
  if (k === 'T' || k === 'E') return h('span', { class: 'cs ex', title: 'Exhaust' }, '⟳');
  if (k === 'S') return h('span', { class: 'cs mgt', title: 'Might' }, '⚔');
  if (k === 'C') return h('span', { class: 'cs pw c', title: 'Power of this card\'s domain' }, '◆');
  if (k === 'A') return h('span', { class: 'cs pw a', title: 'Power of any type' }, '◆');
  if (k === '>') return h('span', { class: 'cs ar' }, '▸');
  return null;
}
const COST_TOK = /\[(\d+|[TECAS>])\]/;
function keepCostTok(m, k) { return /^(\d+|[CAS])$/.test(k) ? m : k; }
// Text nodes with raw cost codes ([C] [A] [1] ...) -> the same cost icons as on cards (prompts, options, chain, log)
function symbolize(root) {
  if (!root || !root.nodeType) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.indexOf('[') >= 0 && COST_TOK.test(n.nodeValue) && !(n.parentNode && n.parentNode.closest && n.parentNode.closest('.cs,textarea,script,style,.card,.ctext')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const list = []; while (w.nextNode()) list.push(w.currentNode);
  list.forEach(n => { const re = /\[(\d+|[TECAS>])\]/g, t = n.nodeValue, fr = document.createDocumentFragment(); let last = 0, m; while ((m = re.exec(t))) { if (m.index > last) fr.appendChild(document.createTextNode(t.slice(last, m.index))); fr.appendChild(costSym(m[0]) || document.createTextNode(m[0])); last = m.index + m[0].length; } if (last < t.length) fr.appendChild(document.createTextNode(t.slice(last))); n.parentNode.replaceChild(fr, n); });
}
let symObs = null;
function symbolizeWatch(rootEl) {
  if (symObs) symObs.disconnect(); if (typeof MutationObserver === 'undefined') return;
  let q = new Set(), sch = false;
  const flush = () => { sch = false; const a = [...q]; q = new Set(); a.forEach(n => { if (n && n.isConnected) symbolize(n); }); };
  symObs = new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') { if (m.target.parentNode) q.add(m.target.parentNode); } else m.addedNodes.forEach(n => q.add(n.nodeType === 1 ? n : n.parentNode)); } if (!sch && q.size) { sch = true; requestAnimationFrame(flush); } });
  symObs.observe(rootEl, { childList: true, subtree: true, characterData: true });
}
function richText(t) { // Text mit fetten Schluesselwoertern -> Array aus Strings und <b class="kwt">
  const out = []; let last = 0, m; KW_BOLD.lastIndex = 0;
  while ((m = KW_BOLD.exec(t))) { if (m.index > last) out.push(t.slice(last, m.index)); out.push(costSym(m[0]) || h('b', { class: 'kwt', 'data-kw': kwLookup(m[0]) ? m[0] : null }, m[0])); last = m.index + m[0].length; if (m[0].length === 0) KW_BOLD.lastIndex++; }
  if (last < t.length) out.push(t.slice(last)); return out;
}
function ctextEl(inf, card, cls) {
  // gezeichnete Karte: englischer Originaltext (wie auf der echten Karte)
  const t = inf.text || inf.textDe || ''; const parts = []; const re = /Level (\d+):/g; let m, last = 0, marks = [];
  const tf = t.length > 300 ? .74 : t.length > 230 ? .82 : t.length > 160 ? .9 : 1;
  const st = tf < 1 ? { '--tf': tf } : null;
  while ((m = re.exec(t))) marks.push({ i: m.index, n: +m[1] });
  if (card && (card.hlPara != null || card.ablines) && !marks.length) {   // v9: Absatz, der gerade ausloest, ist hervorgehoben (Kette); Faehigkeitszeilen anklickbar (Vorschau)
    const ps = t.split('\n'); const kids = [];
    ps.forEach((p, i) => { if (i) kids.push('\n'); const L = card.ablines && card.ablines.find(l => l.para === i);
      let pre = ''; if (L) { const k = p.indexOf(':'); const m = k > 0 && (p.slice(0, k).split('(').length <= p.slice(0, k).split(')').length) ? /^(.*[.!?)]\s+)(?=[^.!?]*$)/.exec(p.slice(0, k)) : null; if (m) { pre = m[1]; p = p.slice(pre.length); } }
      if (pre) kids.push(h('span', { class: 'tp' }, richText(pre)));
      kids.push(h('span', { class: 'tp' + (i === card.hlPara ? ' hl' : '') + (L ? ' abl ' + (L.on ? 'on' : 'off') : ''), title: L ? (L.on ? 'Ability ready – tap / click the card' + (L.cost ? ' (' + L.cost + ')' : '') : 'Not usable right now: ' + L.reason) : null, 'data-lacts': L ? L.acts.join(',') : null }, richText(p), L && L.cost ? h('span', { class: 'abcost' }, ' [' + L.cost + ']') : null)); });
    return h('div', { class: cls || 'ctext', style: st }, kids);
  }
  if (!marks.length) return h('div', { class: cls || 'ctext', style: st }, richText(t));
  const xp = xpOf(card);
  if (marks[0].i > 0) parts.push(...richText(t.slice(0, marks[0].i)));
  marks.forEach((mk, k) => {
    const end = k + 1 < marks.length ? marks[k + 1].i : t.length; const on = xp >= mk.n;
    parts.push(h('span', { class: 'lv ' + (on ? 'on' : 'off'), title: 'Level ' + mk.n + ': ' + (on ? 'active' : 'inaktiv') + ' (you need ' + mk.n + ' XP, you have ' + xp + ')' }, richText(t.slice(mk.i, end))));
    last = end;
  });
  void last;
  return h('div', { class: cls || 'ctext', style: st }, parts);
}
function ci(defId) {
  if (defId == null) return { name: 'Delayed effect', type: 'Spell', supertypes: [], domains: [], energy: null, power: null, might: null, keywords: [], textDe: '', tags: [] };
  let i = null;
  try { i = root.RB && RB.Engine && RB.Engine.cardInfo ? RB.Engine.cardInfo(defId) : null; } catch (e) { i = null; }
  if (i) return i;
  const guess = (String(defId).match(/fury|calm|mind|body|chaos|order/i) || [])[0];
  const dm = guess ? guess[0].toUpperCase() + guess.slice(1).toLowerCase() : null;
  return { name: String(defId), type: /rune/i.test(defId) ? 'Rune' : 'Unit', supertypes: [], domains: dm ? [dm] : [], energy: null, power: null, might: null, keywords: [], textDe: '', tags: [] };
}
const typeKey = t => String(t || '').toLowerCase();
function typeLine(inf, withTags) {
  const t = TYPE_DE[typeKey(inf.type)] || inf.type || '';
  const sup = (inf.supertypes || []).filter(x => x !== 'Basic' && x !== 'Token').join(' ');
  let s = (sup ? sup + ' ' : '') + t;
  if ((inf.supertypes || []).indexOf('Token') >= 0) s = 'Token ' + t;
  if (withTags && inf.tags && inf.tags.length) s += ' · ' + inf.tags.join(', ');
  return s;
}
function powerList(inf) { // -> Array von Domaenen-Namen (eine pro Pip) oder null (=beliebig)
  const p = inf.power; const out = [];
  if (p == null) return out;
  const doms = inf.domains || [];
  if (typeof p === 'number') { for (let i = 0; i < p; i++) out.push(doms.length ? doms.slice() : null); return out; }
  if (Array.isArray(p)) { p.forEach(x => out.push(x ? [x] : null)); return out; }
  if (typeof p === 'object') { for (const k in p) for (let i = 0; i < p[k]; i++) out.push([k]); }
  return out;
}
function runeDomain(card) { const i = ci(card.defId); return (i.domains && i.domains[0]) || 'Chaos'; }
function stripeStyle(doms) {
  if (!doms || !doms.length) return { '--c1': '#6b7486', '--c2': '#6b7486' };
  return { '--c1': domColor(doms[0]), '--c2': domColor(doms[doms.length > 1 ? 1 : 0]) };
}
function snip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

/* ------------------------------------------------------------------ state */
const S = {
  root: null, el: {}, session: null, view: null, inGame: false,
  idx: {}, loc: {}, plays: {}, acts: {}, moveTo: {},
  sel: [], tsel: [], drag: null, pd: null, modal: null, popover: null,
  chat: [], chatUnread: 0, tab: 'log', logLast: 0, logTurn: -1,
  assign: null, assignKey: null, autoKey: null, rematchSent: false, hideOver: false,
  hoverEl: null, pinned: false, pinT: null, L: null, toastT: null,
  tempo: 'normal', vq: [], holdUntil: 0, pumpT: null, paused: false, mineExpect: 0, mineT: 0, lastActs: [], rc: null, onApplied: null,
  scn: 'einfach', quick: false, confirm: true, auto: false, autoPay: true, goldPay: true, scenes: {}, landBf: null, sceneHold: false, st: null, evLast: 0, custom: [], fx: 'voll', vol: 0.7, mute: false, settingsEl: null, sndOver: false, useImages: true, fxOn: true, anims: [], flipFrom: {}, prevPts: null, pendingView: null, autoT: null, dragEnd: 0, dropGhost: null, dropT: null
};


/* ------------------------------------------------------------------ Sound (Web Audio, synthetisiert) + Effekt-Modi + Partikel */
const AU = () => (root.RB && RB.Audio) || null;   // RB.Audio (src/audio.js): prozedurales Sounddesign, Musik, Ambiente
const SND = {
  unlock() { const A = AU(); if (A) { try { A.init(); } catch (e) { /* ignore */ } } },
  setLevel() { const A = AU(); if (A) { try { A.mute(!!S.mute); } catch (e) { /* ignore */ } } },
  get ready() { const A = AU(); return !!(A && A.ready && A.ready()); },
  play(name, o) { const A = AU(); if (A && !S.mute) A.play(name, o || {}); }, log: []
};
// sfx(name[, verzoegerung_ms][, {pan, intensity, domain}])
function sfx(name, delayMs, opts) {
  if (delayMs && typeof delayMs === 'object') { opts = delayMs; delayMs = 0; }
  const go = () => { try { SND.play(name, opts); } catch (e) { /* ignore */ } };
  if (delayMs > 20) setTimeout(go, delayMs); else go();
}
const dmgIntensity = amt => clamp(((+amt) || 1) / 7, 0.15, 1);
function setVol(v) { S.vol = clamp(+v || 0, 0, 1); lsSet('rb.vol', String(S.vol)); const A = AU(); if (A) A.setVolume({ master: S.vol }); syncSoundCtl(); }
function setVolCat(k, v) { const A = AU(); if (A) A.setVolume({ [k]: clamp(+v || 0, 0, 1) }); syncSoundCtl(); }
function setMute(m) { S.mute = !!m; lsSet('rb.mute', S.mute ? '1' : '0'); const A = AU(); if (A) { A.mute(S.mute); if (!S.mute) { A.init(); A.play('click'); musicSync(); } } syncSoundCtl(); }
// Musik-Stimmung: Spielstart calm, grosse gegnerische Zuege/Showdown tension, Kampf combat, Ende victory/defeat
function setMood(m) { const A = AU(); if (!A || S.mood === m) return; S.mood = m; try { if (!S.musicOn) { A.music.start(m, (S.view && S.view.turn) || 1); S.musicOn = true; } else A.music.setMood(m); } catch (e) { /* ignore */ } }
function musicSync() {
  const A = AU(); if (!A || !S.inGame || !S.view || S.mute) return; const v = S.view;
  let m = 'calm';
  if (v.phase === 'gameover') { const me = v.players[v.me], op = v.players[isTeam(v) ? v.opponents[0] : 1 - v.me]; m = (iWon(v) || (v.winner == null && me.points > op.points)) ? 'victory' : 'defeat'; }
  else if (v.showdown && v.showdown.combat) m = 'combat';
  else if (v.showdown || (S.tensionUntil && performance.now() < S.tensionUntil)) m = 'tension';
  if (v.phase === 'mulligan') m = 'calm';
  setMood(m);
}
function themeOfBf(bfId) { const v = S.view; const bf = v && (v.battlefields || []).find(b => b.id === bfId) || (v && v.battlefields && v.battlefields[0]); if (!bf || !bf.card || !root.RB || !RB.Scenes) return null; try { return RB.Scenes.themeFor(RB.Cards.defs[bf.card.defId] || { id: bf.card.defId, name: ci(bf.card.defId).name }); } catch (e) { return null; } }
function ambSync() {
  const A = AU(); if (!A || !S.inGame || !S.view || S.mute) return; const v = S.view; const th = v.phase === 'gameover' ? null : themeOfBf(v.showdown ? v.showdown.bf : null);
  if (S.ambTheme !== th) { S.ambTheme = th; try { A.ambience(th); } catch (e) { /* ignore */ } }
}
function syncSoundCtl() {
  document.querySelectorAll('[data-act="mute"]').forEach(b => { b.textContent = S.mute ? '🔇' : '🔊'; b.classList.toggle('on', S.mute); b.title = S.mute ? T('Turn sound on') : T('Turn sound off'); });
  document.querySelectorAll('input[data-role="vol"]').forEach(i => { if (+i.value !== Math.round(S.vol * 100)) i.value = Math.round(S.vol * 100); i.disabled = false; });
  try { syncSettings(); } catch (e) { /* panel not built yet */ }
}
function soundCtl() {
  const sl = h('input', { type: 'range', min: 0, max: 100, step: 1, class: 'vol', 'data-role': 'vol', 'aria-label': T('Volume'), value: Math.round(S.vol * 100), oninput: () => { setVol(sl.value / 100); if (S.mute && +sl.value > 0) setMute(false); } });
  sl.value = Math.round(S.vol * 100);
  return h('span', { class: 'soundctl' }, h('button', { class: 'btn sm ico', 'data-act': 'mute', onclick: () => setMute(!S.mute) }, S.mute ? '🔇' : '🔊'), sl);
}
// Effekte: voll (3D, Partikel, Kipp-Effekt) / reduziert (nur Animationen) / aus (nur die einfachen Fluege)
const FXM = { get voll() { return T('Full'); }, get reduziert() { return T('Simple'); }, get aus() { return T('Off'); } };
function setFxMode(m) {
  if (!FXM[m]) m = 'voll'; S.fx = m; lsSet('rb.fx', m);
  const r = S.root; if (r) { r.classList.remove('fx-voll', 'fx-reduziert', 'fx-aus'); r.classList.add('fx-' + m); }
  document.querySelectorAll('[data-fxmode]').forEach(b => b.classList.toggle('on', b.getAttribute('data-fxmode') === m));
  if (m !== 'voll') PT.clear();
  if (m === 'aus') EFX.clear();
  if (root.RB && RB.World3D) { try { RB.World3D.setMode(m); if (S.inGame && S.view && S.el && S.el.table) syncScenes(); } catch (e) { /* ignore */ } }
}
const fxFull = () => S.fx === 'voll';
function setLang(l) {
  if (I18n.lang === l) return; I18n.set(l); renderSettings();
  if (!S.inGame) { try { buildLobby(); } catch (e) { /* ignore */ } }
  else { toast(T('Language') + ': ' + (l === 'de' ? 'Deutsch (menus only)' : 'English'), 'ok'); }
}
function closeSettings() { if (S.settingsEl) { S.settingsEl.remove(); S.settingsEl = null; } }
/* ------------------------------------------------------------------ Settings panel (v2): one registry, five sections + Advanced, "Reset to defaults".
   Every setting = { id, ls (localStorage key), def, get, set, opts|slider }. Controls re-sync from get() after every change (syncSettings), so state never goes stale. */
const smallDevice = () => window.innerWidth < 900 || window.innerHeight < 520 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const gfxDefault = () => (S.fxOn && !smallDevice() ? 'voll' : 'reduziert');
function gfxGet() { return S.fx; }
function gfxSet(m) { if (!FXM[m]) m = 'voll'; setFxMode(m); setScn(m === 'voll' ? 'voll' : m === 'reduziert' ? 'einfach' : 'aus'); }
/* R3 (new 3D engine, r3/): reads the DOM board; drag/aim hit tests go through r3HitAt */
const r3On = () => !!(root.RB && RB.R3 && RB.R3.on);
const r3HitAt = (x, y) => (root.RB && RB.R3 && RB.R3.active ? RB.R3.domAt(x, y) : document.elementFromPoint(x, y));
// while the 3D board is shown, everything that moves is routed there (r3/story.js): no DOM flights, no 2D particle canvas
const r3fx = () => (root.RB && RB.R3 && RB.R3.active && RB.R3.fx) || null;
const r3Id = el => { if (!el || !el.querySelector) return null; const c = el.matches('[data-card-id]') ? el : el.querySelector('[data-card-id]'); return c ? c.getAttribute('data-card-id') : null; };
function setEngine3(b) { if (!root.RB || !RB.R3) return; RB.R3.setEnabled(!!b); if (S.inGame && S.view) refresh(); }
function setRevStay(b) { S.revStay = !!b; lsSet('rb.revstay', b ? '1' : '0'); }
function setStepEv(b) { S.stepEv = !!b; lsSet('rb.stepev', b ? '1' : '0'); try { renderEvBar(); } catch (e) { /* ignore */ } }
const onOff = () => [[true, 'On'], [false, 'Off']];
const PRES = k => ({ get: () => !!(root.RB && RB.Presence && RB.Presence.prefs()[k]), set: v => { if (root.RB && RB.Presence && RB.Presence.setPref) RB.Presence.setPref(k, !!v); } });
const SETTINGS = [
  // --- Gameplay
  { id: 'speed', sec: 'Gameplay', label: 'Opponent speed', desc: 'How fast the computer opponent plays its actions.', ls: 'rb.tempo', def: 'normal', get: () => S.tempo, set: setTempo, opts: [['langsam', 'Slow'], ['normal', 'Normal'], ['schnell', 'Fast']], leg: 'data-tempo' },
  { id: 'autopay', sec: 'Gameplay', label: 'Auto-pay', desc: 'On: the game picks which runes to pay with. Off: you choose.', ls: 'rb.autopay', def: true, get: () => S.autoPay, set: setAutoPay, opts: onOff(), leg: 'data-autopay', bool: 1 },
  { id: 'autocont', sec: 'Gameplay', label: 'Auto-continue', desc: 'On: play goes on by itself when you cannot respond. Off: you press Continue.', ls: 'rb.auto', def: false, get: () => S.auto, set: setAuto, opts: onOff(), leg: 'data-autoc', bool: 1, when: () => !(S.session && S.session.mode === 'hotseat') },
  { id: 'groups', sec: 'Gameplay', label: 'Hand groups', desc: 'Sort your hand into Units, Spells and Gear (learning aid).', ls: 'rb.handsplit', def: false, get: () => !!S.handSplit, set: setHandSplit, opts: onOff(), leg: 'data-handsplit', bool: 1 },
  // --- Display
  { id: 'gfx', sec: 'Display', label: 'Graphics', desc: 'Full: 3D table, scenes, particles. Simple: lighter, for phones. Low: flat and fast.', ls: 'rb.fx', def: gfxDefault, get: gfxGet, set: gfxSet, opts: [['voll', 'Full'], ['reduziert', 'Simple'], ['aus', 'Low']], leg: 'data-fxmode' },
  { id: 'engine', sec: 'Display', label: 'Graphics engine', desc: 'New (Preview): a living 3D world with 3D cards. Rules and controls are the same.', ls: 'rb.r3', def: false, get: () => !!(root.RB && RB.R3 && RB.R3.on), set: setEngine3, opts: [[false, 'Classic'], [true, 'New (Preview)']], leg: 'data-engine', bool: 1, has: () => !!(root.RB && RB.R3 && RB.R3.supported) },
  { id: 'view', sec: 'Display', label: 'Table view', desc: 'Camera angle of the table (needs Graphics: Full).', ls: 'rb.view', def: 'top', get: () => (root.RB && RB.TiltView ? RB.TiltView.get() : 'top'), set: v => { if (RB.TiltView) RB.TiltView.set(v); if (root.RB && RB.R3) { try { localStorage.removeItem('rb.r3cam'); } catch (e) { /* ignore */ } RB.R3.setView(); } }, opts: [['top', 'Top'], ['tilted', 'Tilted'], ['seated', 'Seated']], leg: 'data-viewmode', off: () => S.fx !== 'voll' && !r3On(), offNote: 'Needs Graphics: Full', has: () => !!(root.RB && RB.TiltView) },
  { id: 'csz', sec: 'Display', label: 'Card size', desc: 'Size of cards on the board and in your hand.', ls: 'rb.csz', def: 'M', get: () => S.csz, set: k => setCsz(k), opts: [['S', 'S'], ['M', 'M'], ['L', 'L'], ['XL', 'XL']], leg: 'data-csz' },
  // --- Sound
  { id: 'sound', sec: 'Sound', label: 'Sound', desc: 'Turn all sound and music on or off.', ls: 'rb.mute', def: 'on', get: () => (S.mute ? 'off' : 'on'), set: v => setMute(v === 'off'), opts: [['on', 'On'], ['off', 'Off']], leg: 'data-sound' },
  { id: 'vol-master', sec: 'Sound', label: 'Master volume', desc: '', ls: 'rb.audio.vol', def: 0.7, get: () => (AU() ? AU().volume.master : S.vol), set: v => setVol(v), slider: 'master' },
  { id: 'vol-music', sec: 'Sound', label: 'Music', desc: '', ls: 'rb.audio.vol', def: 0.3, get: () => (AU() ? AU().volume.music : 0.3), set: v => setVolCat('music', v), slider: 'music' },
  { id: 'vol-sfx', sec: 'Sound', label: 'Sound effects', desc: '', ls: 'rb.audio.vol', def: 1, get: () => (AU() ? AU().volume.sfx : 1), set: v => setVolCat('sfx', v), slider: 'sfx' },
  // --- Online
  { id: 'opphand', sec: 'Online', label: "Show opponent's hand", desc: 'Online games: show the opponent\'s hand gestures and emotes.', ls: 'rb.pres', def: true, bool: 1, opts: onOff(), leg: 'data-pres-show', has: () => !!(root.RB && RB.Presence && RB.Presence.setPref), ...PRES('show') },
  // --- Creatures
  { id: 'critters', sec: 'Creatures', label: 'Critters', desc: 'Little creatures wander across the table. Tap them for fun.', ls: 'rb.critters', def: true, bool: 1, opts: onOff(), leg: 'data-critters', has: () => !!(root.RB && RB.Critters), get: () => !!(RB.Critters && RB.Critters.on), set: v => RB.Critters.setOn(v) },
  // --- Advanced
  { id: 'cam', sec: 'Advanced', label: 'Camera controls', desc: 'Desktop: mouse wheel zooms, right-drag tilts, double-click resets.', ls: 'rb.camctl', def: true, bool: 1, opts: onOff(), leg: 'data-camctl', has: () => !!(root.RB && RB.TiltView && RB.TiltView.setCam), get: () => RB.TiltView.cam.on(), set: v => RB.TiltView.setCam(v) },
  { id: 'foil', sec: 'Advanced', label: 'Card foil shine', desc: 'Shimmer effect on cards (Graphics: Full).', ls: 'rb.foil', def: true, bool: 1, opts: onOff(), leg: 'data-foil', has: () => !!(root.RB && RB.Critters), get: () => !!(RB.Critters && RB.Critters.foil), set: v => RB.Critters.setFoil(v) },
  { id: 'vol-amb', sec: 'Advanced', label: 'Ambience volume', desc: '', ls: 'rb.audio.vol', def: 0.35, get: () => (AU() ? AU().volume.ambience : 0.35), set: v => setVolCat('ambience', v), slider: 'ambience' },
  { id: 'goldpay', sec: 'Advanced', label: 'Auto-use Gold', desc: 'Spend ready Gold for Power before recycling runes.', ls: 'rb.goldpay', def: true, get: () => S.goldPay, set: setGoldPay, opts: onOff(), leg: 'data-goldpay', bool: 1 },
  { id: 'reveals', sec: 'Advanced', label: 'Revealed cards', desc: 'Stay on screen until dismissed, or hide automatically.', ls: 'rb.revstay', def: true, get: () => S.revStay !== false, set: setRevStay, opts: [[true, 'Stay'], [false, 'Auto-hide']], leg: 'data-revstay', bool: 1 },
  { id: 'evbar', sec: 'Advanced', label: 'Event bar', desc: 'Always show the latest event (step back with the arrow keys).', ls: 'rb.stepev', def: false, get: () => !!S.stepEv, set: setStepEv, opts: onOff(), leg: 'data-stepev', bool: 1 },
  { id: 'expert', sec: 'Advanced', label: 'Expert mode', desc: 'Manual corrections after rules errors (online: the opponent must agree).', ls: 'rb.expert', def: false, bool: 1, opts: onOff(), leg: 'data-xpset', has: () => !!(root.RB && RB.ExpertUI && RB.ExpertUI.setOn), get: () => RB.ExpertUI.isOn(), set: v => RB.ExpertUI.setOn(v) },
  { id: 'hidecur', sec: 'Advanced', label: 'Hide my cursor', desc: 'Online: do not show your mouse cursor to the opponent.', ls: 'rb.pres', def: false, bool: 1, opts: onOff(), leg: 'data-pres-hide', has: () => !!(root.RB && RB.Presence && RB.Presence.setPref), ...PRES('hideMine') },
  { id: 'emosound', sec: 'Advanced', label: 'Emote & chat sounds', desc: 'Online: play a sound for emotes and chat.', ls: 'rb.pres', def: true, bool: 1, opts: onOff(), leg: 'data-pres-sound', has: () => !!(root.RB && RB.Presence && RB.Presence.setPref), ...PRES('sound') },
  { id: 'vibrate', sec: 'Advanced', label: 'Vibration', desc: 'Phones: short buzz on hits.', ls: 'rb.vibrate', def: true, bool: 1, opts: onOff(), leg: 'data-vib', has: () => !!(root.RB && RB.Mobile && RB.Mobile.setVib) && document.documentElement.classList.contains('is-mobile'), get: () => !!RB.Mobile.vib, set: v => RB.Mobile.setVib(v) },
  { id: 'lang', sec: 'Advanced', label: 'Menu language', desc: 'Card texts and game terms always stay in English.', ls: 'rb.lang', def: 'en', get: () => I18n.lang, set: setLang, opts: [['en', 'English'], ['de', 'Deutsch']], leg: 'data-lang' }
];
const SET_SECS = ['Gameplay', 'Display', 'Sound', 'Online', 'Creatures'];
const setOf = id => SETTINGS.find(s => s.id === id);
const setDef = s => (typeof s.def === 'function' ? s.def() : s.def);
function applySetting(s, v) { try { s.set(v); } catch (e) { /* ignore */ } syncSettings(); }
function resetSettings() {
  // order matters: graphics before view; sliders last
  SETTINGS.forEach(s => { if (s.has && !s.has()) return; try { s.set(setDef(s)); } catch (e) { /* ignore */ } });
  try { setMute(false); } catch (e) { /* ignore */ }
  syncSettings(); toast(T('Settings reset to defaults'), 'ok');
}
function syncSettings() {
  const p = S.settingsEl; if (!p) return;
  SETTINGS.forEach(s => {
    const row = p.querySelector('[data-setrow="' + s.id + '"]'); if (!row) return;
    if (s.slider) { const i = row.querySelector('input'); const v = Math.round(s.get() * 100); if (i && +i.value !== v && document.activeElement !== i) i.value = v; const o = row.querySelector('.sval'); if (o) o.textContent = v + '%'; row.classList.toggle('muted', !!S.mute); return; }
    const cur = s.get(); row.querySelectorAll('.seg').forEach(b => b.classList.toggle('on', String(b.getAttribute('data-val')) === String(cur)));
    const off = s.off ? !!s.off() : false; row.classList.toggle('dis', off); row.querySelectorAll('.seg').forEach(b => { b.setAttribute('aria-disabled', off ? 'true' : 'false'); });
    const note = row.querySelector('.snote'); if (note) note.textContent = off ? T(s.offNote) : '';
  });
  const m = p.querySelector('[data-act="mute"]'); if (m) m.textContent = S.mute ? '🔇' : '🔊';
}
function settingRow(s) {
  const lab = h('div', { class: 'slab' }, h('span', { class: 'st' }, T(s.label)), s.desc ? h('span', { class: 'sd' }, T(s.desc)) : null, s.offNote ? h('span', { class: 'snote' }) : null);
  let ctl;
  if (s.slider) {
    const val = Math.round(s.get() * 100), out = h('span', { class: 'sval' }, val + '%');
    const inp = h('input', { type: 'range', min: 0, max: 100, step: 1, class: 'vol', 'data-role': 'vol-' + s.slider, 'aria-label': T(s.label), value: val, oninput: () => { s.set(inp.value / 100); if (s.id === 'vol-master' && S.mute && +inp.value > 0) setMute(false); out.textContent = inp.value + '%'; syncSettings(); } });
    inp.value = val; ctl = h('div', { class: 'sslider' }, inp, out);
  } else {
    ctl = h('div', { class: 'segs' }, s.opts.map(o => h('button', Object.assign({ class: 'seg', type: 'button', 'data-set': s.id, 'data-val': String(o[0]), onclick: () => { const r = ctl.closest('.srow'); if (r && r.classList.contains('dis')) return; applySetting(s, o[0]); } }, s.leg ? { [s.leg]: String(o[0] === true ? '1' : o[0] === false ? '0' : o[0]) } : {}), T(o[1]))));
  }
  return h('div', { class: 'srow', 'data-setrow': s.id }, lab, ctl);
}
function buildSettings() {
  const vis = s => !(s.has && !s.has()) && !(s.when && !s.when());
  const sec = name => { const rows = SETTINGS.filter(s => s.sec === name && vis(s)); return rows.length ? h('section', { class: 'sset', 'data-sec': name }, h('h5', null, T(name)), rows.map(settingRow)) : null; };
  const adv = SETTINGS.filter(s => s.sec === 'Advanced' && vis(s));
  const tour = h('div', { class: 'srow' }, h('div', { class: 'slab' }, h('span', { class: 'st' }, T('Quick tour')), h('span', { class: 'sd' }, T('A short, skippable walkthrough of priority, the chain and showdowns.'))), h('div', { class: 'segs' }, h('button', { class: 'seg', type: 'button', 'data-act': 'tour-replay', onclick: tourStart }, T('Replay'))));
  const credit = AU() && AU().music && AU().music.creditLine ? h('div', { class: 'music-credit' }, AU().music.creditLine) : null;
  const advOpen = !!S.setAdvOpen;
  const det = h('details', { class: 'sset sadv', 'data-sec': 'Advanced', open: advOpen ? true : null, ontoggle: ev => { S.setAdvOpen = ev.currentTarget.open; } }, h('summary', null, T('Advanced')), adv.map(settingRow), tour, credit);
  const canConcede = S.inGame && S.view && S.view.phase !== 'gameover' && S.session;
  return [
    h('div', { class: 'set-head' }, h('h4', null, T('Settings')), h('button', { class: 'btn sm set-x', type: 'button', 'data-act': 'settings-close', 'aria-label': T('Close'), onclick: closeSettings }, '✕')),
    h('div', { class: 'set-body' }, SET_SECS.map(sec), det),
    h('div', { class: 'set-foot' }, h('button', { class: 'btn sm', type: 'button', 'data-act': 'settings-reset', onclick: resetSettings }, T('Reset to defaults')), canConcede ? h('button', { class: 'btn danger sm', type: 'button', 'data-act': 'concede', onclick: () => { closeSettings(); confirmConcede(); } }, T('Concede')) : null)
  ];
}
function renderSettings() { const p = S.settingsEl; if (!p) return; const sc = p.querySelector('.set-body'), top = sc ? sc.scrollTop : 0; p.replaceChildren(...buildSettings()); syncSettings(); const nb = p.querySelector('.set-body'); if (nb) nb.scrollTop = top; }
function openSettings(anchor) {
  if (S.settingsEl) { closeSettings(); return; }
  let r = anchor.getBoundingClientRect(); if (!r.width && !r.height) r = { right: window.innerWidth - 8, bottom: 40 };   // anchor hidden (e.g. lobby gear in game): dock top right
  const pop = h('div', { class: 'settings-pop settings-v2', role: 'dialog', 'aria-label': T('Settings'), style: { right: Math.max(8, window.innerWidth - r.right) + 'px', top: (r.bottom + 6) + 'px', maxHeight: (window.innerHeight - r.bottom - 14) + 'px' } }, ...buildSettings());
  S.settingsEl = pop; S.el.popHost.appendChild(pop); syncSettings();
}
const SCN = { get aus() { return T('Off'); }, get einfach() { return T('Simple'); }, get voll() { return T('Full'); } };
const CSZ = { S: 0.9, M: 1, L: 1.2, XL: 1.4 };
function setCsz(k, quiet) {
  if (!CSZ[k]) k = 'M'; S.csz = k; if (!quiet) lsSet('rb.csz', k);
  const st = document.documentElement.style; st.setProperty('--csz', String(CSZ[k])); st.setProperty('--csz-m', String(Math.min(CSZ[k], 1.15)));
  document.querySelectorAll('[data-csz]').forEach(b => b.classList.toggle('on', b.getAttribute('data-csz') === k));
  if (!quiet) { try { if (S.inGame && S.view) { clearTimeout(S.cszT); S.cszT = setTimeout(() => { applyScale(); refresh(); }, 30); } } catch (e) { /* ignore */ } }
}
function setScn(m) {
  if (!SCN[m]) m = 'einfach'; S.scn = m; lsSet('rb.scn', m);
  document.querySelectorAll('[data-scnmode]').forEach(b => b.classList.toggle('on', b.getAttribute('data-scnmode') === m));
  dropScenes(); if (S.inGame && S.view) syncScenes();
}
function setAuto(b) {
  S.auto = !!b; S.confirm = !S.auto; lsSet('rb.auto', b ? '1' : '0');
  document.querySelectorAll('[data-autoc]').forEach(x => x.classList.toggle('on', x.getAttribute('data-autoc') === (b ? '1' : '0')));
  document.querySelectorAll('.autosw').forEach(x => { x.classList.toggle('on', !!b); x.setAttribute('aria-pressed', b ? 'true' : 'false'); });
  try { if (S.session && typeof S.session.setConfirmAlways === 'function' && S.session.mode !== 'hotseat') S.session.setConfirmAlways(!b); } catch (e) { /* ignore */ }
}
function setAutoPay(b) {
  S.autoPay = !!b; lsSet('rb.autopay', b ? '1' : '0');
  document.querySelectorAll('[data-autopay]').forEach(x => x.classList.toggle('on', x.getAttribute('data-autopay') === (b ? '1' : '0')));
  try { if (S.session && typeof S.session.setManualPay === 'function') S.session.setManualPay(!b); } catch (e) { /* ignore */ }
}
function setGoldPay(b) {
  S.goldPay = !!b; lsSet('rb.goldpay', b ? '1' : '0');
  document.querySelectorAll('[data-goldpay]').forEach(x => x.classList.toggle('on', x.getAttribute('data-goldpay') === (b ? '1' : '0')));
  try { if (S.session && typeof S.session.setGoldPay === 'function') S.session.setGoldPay(!!b); } catch (e) { /* ignore */ }
}
function gearBtn() { return h('button', { class: 'btn sm ico', 'data-act': 'settings', title: T('Settings: effects, speed, sound'), onclick: ev => { ev.stopPropagation(); openSettings(ev.currentTarget); } }, '⚙'); }
// Partikel (Canvas, begrenzt)
const PT = {
  list: [], raf: 0, cv: null, cx: null, W: 0, H: 0,
  init(cv) { this.cv = cv; this.cx = cv.getContext && cv.getContext('2d'); this.resize(); },
  resize() { if (!this.cv) return; this.W = this.cv.width = window.innerWidth; this.H = this.cv.height = window.innerHeight; },
  clear() { this.list.length = 0; if (this.cx) this.cx.clearRect(0, 0, this.W, this.H); },
  burst(x, y, o) {
    if (!fxFull() || !this.cx) return; o = o || {};
    const n = Math.min(o.n || 14, 150 - this.list.length); const col = o.color || [255, 220, 120];
    for (let i = 0; i < n; i++) {
      const a = (o.dir != null ? o.dir + (Math.random() - .5) * (o.spread || 1.2) : Math.random() * Math.PI * 2), sp = (o.speed || 3) * (0.4 + Math.random() * 0.9);
      this.list.push({ t0: performance.now(), x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up || 0), life: 0, max: (o.life || 34) * (0.6 + Math.random() * 0.7), g: o.g == null ? 0.12 : o.g, r: (o.size || 2.6) * (0.6 + Math.random() * 0.8), c: col });
    }
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  },
  tick() {
    this.raf = 0; const cx = this.cx; if (!cx) return;
    cx.clearRect(0, 0, this.W, this.H); cx.globalCompositeOperation = 'lighter';
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.life++; if (p.life >= p.max || performance.now() - p.t0 > 1100) { L.splice(i, 1); continue; }   // Optik-Agent: harte Wandzeit-Grenze 1.1 s (bei niedriger fps hingen Partikel sonst ewig)
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= 0.985;
      const k = 1 - p.life / p.max; cx.fillStyle = 'rgba(' + p.c[0] + ',' + p.c[1] + ',' + p.c[2] + ',' + (k * 0.9).toFixed(2) + ')';
      cx.beginPath(); cx.arc(p.x, p.y, p.r * (0.4 + k), 0, 6.283); cx.fill();
    }
    if (L.length) this.raf = requestAnimationFrame(() => this.tick()); else cx.clearRect(0, 0, this.W, this.H);
  }
};
function burstAt(rect, o, delay) { if (!rect || !fxFull()) return; { const F = r3fx(); if (F) { F.burst(rect, o, delay); return; } } const c = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; if (delay > 20) setTimeout(() => PT.burst(c.x, c.y, o), delay); else PT.burst(c.x, c.y, o); }
// ---- Effekt-Overlay (EFX): eigene Canvas ueber dem Tisch, pointer-events:none, zeitbasiert. Zeigt WAS WIE WO passiert:
// Geschosse (Farbe nach Domaene), Einschlag, Heilung, Zerfall, Spur, Punkt-Flug, Welle. Voll = alles; Einfach = wenige Partikel, kein Zerfall/Welle; Aus = nichts.
const rgbOf = hex => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [200, 210, 230]; };
const domRgb = d => rgbOf(domColor(d));
function defRgb(defId) { const inf = defId ? ci(defId) : null; const d = inf && inf.domains && inf.domains[0]; return d ? domRgb(d) : [255, 214, 140]; }
const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
const EFX = {
  L: [], P: [], raf: 0, cv: null, cx: null, W: 0, H: 0, dpr: 1, last: 0, n: 0,
  init(cv) { this.cv = cv; this.cx = cv.getContext && cv.getContext('2d'); this.resize(); },
  resize() { if (!this.cv) return; this.dpr = Math.min(2, window.devicePixelRatio || 1); this.W = window.innerWidth; this.H = window.innerHeight; this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr); },
  on() { return !!(this.cx && S.fxOn && S.fx !== 'aus'); },
  q() { return fxFull() ? 1 : .4; },
  clear() { this.frozen = false; this.L.length = 0; this.P.length = 0; if (this.cx) { this.cx.setTransform(1, 0, 0, 1, 0, 0); this.cx.clearRect(0, 0, this.cv.width, this.cv.height); } },
  kick() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(() => this.tick()); } },
  add(e, delay) { if (!this.on()) return; e.t0 = performance.now() + (delay || 0); if (this.L.length > 70) this.L.shift(); this.L.push(e); this.n++; this.kick(); },
  part(x, y, o, delay) { // einzelnes Partikel
    if (!this.on() || this.P.length > 420) return;
    this.P.push(Object.assign({ x, y, vx: 0, vy: 0, g: .06, life: 600, r: 2.4, c: [255, 220, 140], shape: 'c', add: true, rot: 0, vr: 0, drag: .985, t0: performance.now() + (delay || 0) }, o)); this.kick();
  },
  tick() {
    this.raf = 0; const cx = this.cx; if (!cx || this.frozen) return; const now = performance.now(); const dt = Math.min(2.5, (now - this.last) / 16.7); this.last = now;
    cx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); cx.clearRect(0, 0, this.W, this.H);
    cx.globalCompositeOperation = 'lighter';
    for (let i = this.L.length - 1; i >= 0; i--) { const e = this.L[i], t = now - e.t0; if (t < 0) continue; if (t >= e.dur) { this.L.splice(i, 1); continue; } cx.save(); try { e.draw(cx, t / e.dur, t, e, dt); } catch (er) { this.L.splice(i, 1); } cx.restore(); }
    for (let i = this.P.length - 1; i >= 0; i--) {
      const p = this.P[i], age = now - p.t0; if (age < 0) continue; if (age >= p.life) { this.P.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(p.drag, dt); p.rot += p.vr * dt;
      const k = 1 - age / p.life; cx.globalCompositeOperation = p.add ? 'lighter' : 'source-over'; cx.fillStyle = rgba(p.c, k * (p.a == null ? .95 : p.a));
      if (p.shape === 'r') { cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.fillRect(-p.r, -p.r * .7, p.r * 2, p.r * 1.4); cx.restore(); }
      else if (p.shape === '+') { const r = p.r * (.6 + k * .6); cx.fillRect(p.x - r, p.y - r * .28, r * 2, r * .56); cx.fillRect(p.x - r * .28, p.y - r, r * .56, r * 2); }
      else { cx.beginPath(); cx.arc(p.x, p.y, p.r * (.4 + k * .8), 0, 6.283); cx.fill(); }
    }
    if (this.L.length || this.P.length) this.raf = requestAnimationFrame(() => this.tick()); else cx.clearRect(0, 0, this.W, this.H);
  },
  // Geschoss: leuchtende Kugel mit Schweif (Bezier-Bogen) von from nach to; liefert die Flugzeit
  flight(from, to) { return clamp(Math.hypot(to.x - from.x, to.y - from.y) * .85, 240, 620); },
  projectile(from, to, col, o) {
    o = o || {}; if (!this.on()) return 0; const dur = o.dur || this.flight(from, to), size = o.size || 11, self = this;
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, arc = (o.arc == null ? .16 : o.arc) * len;
    const cxp = (from.x + to.x) / 2 - dy / len * arc, cyp = (from.y + to.y) / 2 + dx / len * arc - (o.lift || 0);
    const at = k => { const u = 1 - k; return { x: u * u * from.x + 2 * u * k * cxp + k * k * to.x, y: u * u * from.y + 2 * u * k * cyp + k * k * to.y }; };
    this.add({ dur, draw(cx, k, t, e) {
      const N = self.q() > .5 ? 12 : 6;
      for (let j = N; j >= 0; j--) { const kk = Math.max(0, k - j * .028), p = at(kk), f = 1 - j / (N + 1); cx.fillStyle = rgba(col, .5 * f); cx.beginPath(); cx.arc(p.x, p.y, size * .8 * f, 0, 6.283); cx.fill(); }
      const h0 = at(k), r = size * (1.15 + .12 * Math.sin(t * .03)); const g = cx.createRadialGradient(h0.x, h0.y, 0, h0.x, h0.y, r * 2.2);
      g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.25, rgba([Math.min(255, col[0] + 60), Math.min(255, col[1] + 60), Math.min(255, col[2] + 60)], .9)); g.addColorStop(.6, rgba(col, .45)); g.addColorStop(1, rgba(col, 0));
      cx.fillStyle = g; cx.beginPath(); cx.arc(h0.x, h0.y, r * 2.2, 0, 6.283); cx.fill();
      if (self.q() > .5 && Math.random() < .8) self.part(h0.x, h0.y, { vx: (Math.random() - .5) * 1.4, vy: (Math.random() - .5) * 1.4 - .3, g: .02, life: 320 + Math.random() * 200, r: 1.2 + Math.random() * 1.6, c: col });
    } }, o.delay || 0);
    return dur;
  },
  impact(x, y, col, o) { // Einschlag: Blitz, Ring, Partikel
    o = o || {}; if (!this.on()) return; const q = this.q(), big = o.big ? 1.5 : 1;
    this.add({ dur: 360, draw(cx, k) {
      const r = (22 + 46 * k) * big; const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,' + (.9 * (1 - k)).toFixed(2) + ')'); g.addColorStop(.4, rgba(col, .6 * (1 - k))); g.addColorStop(1, rgba(col, 0));
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 6.283); cx.fill();
      cx.strokeStyle = rgba(col, .8 * (1 - k)); cx.lineWidth = 3 * (1 - k) + .5; cx.beginPath(); cx.arc(x, y, (10 + 54 * k) * big, 0, 6.283); cx.stroke();
    } }, o.delay || 0);
    const n = Math.round((o.n || 18) * q * big);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = (1.5 + Math.random() * 3.4) * big; this.part(x, y, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - .6, g: .1, life: 380 + Math.random() * 380, r: 1.4 + Math.random() * 2.2, c: Math.random() < .35 ? [255, 245, 220] : col }, o.delay || 0); }
  },
  flavor(dom, x, y, o) { // Zauber-Effekt je Domaene (Voll: aufwendig, Reduziert: ein Teil der Partikel)
    o = o || {}; if (!this.on() || !dom) return; const q = this.q(), big = o.big ? 1.4 : 1, d = o.delay || 0, self = this, col = domRgb(dom);
    const P = (n, f) => { for (let i = 0; i < Math.round(n * q); i++) f(i); };
    if (dom === 'Fury') { // Feuer: Flammenzungen und aufsteigende Glut
      this.add({ dur: 620, draw(cx, k) { for (let i = 0; i < 5; i++) { const a = -1.57 + (i - 2) * .35, L = (30 + 46 * Math.sin(k * 3.14)) * big * (1 - Math.abs(i - 2) * .12); const g = cx.createLinearGradient(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L); g.addColorStop(0, 'rgba(255,230,140,' + (.8 * (1 - k)).toFixed(2) + ')'); g.addColorStop(1, 'rgba(255,70,20,0)'); cx.strokeStyle = g; cx.lineWidth = 12 * (1 - k) + 2; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); cx.stroke(); } } }, d);
      P(22, () => this.part(x + (Math.random() - .5) * 26, y, { vx: (Math.random() - .5) * 1.6, vy: -(1.2 + Math.random() * 2.4), g: -.02, life: 700 + Math.random() * 500, r: 2 + Math.random() * 2.4, c: Math.random() < .5 ? [255, 140, 50] : [255, 210, 90] }, d));
    } else if (dom === 'Calm') { // Natur: Blaetter wirbeln, gruene Funken
      P(18, i => { const a = i * .7; this.part(x, y, { shape: 'r', add: false, r: 3 + Math.random() * 2, vx: Math.cos(a) * (1.4 + Math.random()), vy: Math.sin(a) * (1.4 + Math.random()) - 1.2, g: .035, life: 900 + Math.random() * 500, rot: Math.random() * 6, vr: (Math.random() - .5) * .35, c: Math.random() < .5 ? [110, 214, 130] : [60, 170, 140], a: .9 }, d); });
      this.add({ dur: 560, draw(cx, k) { cx.strokeStyle = rgba([150, 255, 190], .55 * (1 - k)); cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, 14 + 40 * k * big, 0, 6.283); cx.stroke(); } }, d);
    } else if (dom === 'Mind') { // Arkan: Runenring mit Zacken
      this.add({ dur: 760, draw(cx, k, t) { const R = (18 + 44 * Math.min(1, k * 1.6)) * big, a0 = t * .004; cx.strokeStyle = rgba([140, 190, 255], .8 * (1 - k)); cx.lineWidth = 2; cx.beginPath(); cx.arc(x, y, R, 0, 6.283); cx.stroke(); cx.setLineDash([3, 7]); cx.beginPath(); cx.arc(x, y, R * .7, a0, a0 + 6.283); cx.stroke(); cx.setLineDash([]); for (let i = 0; i < 6; i++) { const a = a0 + i * 1.047; cx.beginPath(); cx.moveTo(x + Math.cos(a) * R * .85, y + Math.sin(a) * R * .85); cx.lineTo(x + Math.cos(a) * R * 1.15, y + Math.sin(a) * R * 1.15); cx.stroke(); } } }, d);
      P(14, () => this.part(x, y, { shape: '+', vx: (Math.random() - .5) * 2.4, vy: (Math.random() - .5) * 2.4, g: 0, life: 700, r: 3.5, c: [170, 210, 255] }, d));
    } else if (dom === 'Body') { // Kraft: flache Schockwelle, Staub und Splitter
      this.add({ dur: 520, draw(cx, k) { cx.strokeStyle = rgba([255, 190, 110], .85 * (1 - k)); cx.lineWidth = 5 * (1 - k) + 1; cx.beginPath(); cx.ellipse(x, y + 8, (16 + 70 * k) * big, (6 + 22 * k) * big, 0, 0, 6.283); cx.stroke(); } }, d);
      P(16, () => this.part(x + (Math.random() - .5) * 30, y + 6, { shape: 'r', add: false, r: 2 + Math.random() * 2.4, vx: (Math.random() - .5) * 3.4, vy: -(.8 + Math.random() * 2.4), g: .14, life: 600 + Math.random() * 300, rot: Math.random() * 6, vr: (Math.random() - .5) * .3, c: Math.random() < .5 ? [190, 150, 100] : [120, 100, 80], a: .9 }, d));
    } else if (dom === 'Chaos') { // Chaos: violetter Strudel, Glitch-Streifen
      P(24, i => { const a = i * .55, rr = 6 + i * 1.6; this.part(x + Math.cos(a) * rr, y + Math.sin(a) * rr, { vx: Math.cos(a + 1.57) * 1.6, vy: Math.sin(a + 1.57) * 1.6, g: 0, drag: .97, life: 600 + i * 12, r: 2 + Math.random() * 2, c: Math.random() < .6 ? [170, 90, 255] : [255, 90, 200] }, d); });
      this.add({ dur: 420, draw(cx, k) { for (let i = 0; i < 4; i++) { const yy = y + (Math.random() - .5) * 60, ww = (20 + Math.random() * 50) * big; cx.fillStyle = rgba([190, 110, 255], .5 * (1 - k)); cx.fillRect(x - ww / 2 + (Math.random() - .5) * 14, yy, ww, 2); } } }, d);
    } else if (dom === 'Order') { // Licht: goldene Saeule, herabrieselnde Funken
      this.add({ dur: 640, draw(cx, k) { const w = (14 + 10 * Math.sin(k * 3.14)) * big, g = cx.createLinearGradient(x - w, 0, x + w, 0); g.addColorStop(0, 'rgba(255,230,150,0)'); g.addColorStop(.5, 'rgba(255,244,200,' + (.75 * (1 - k)).toFixed(2) + ')'); g.addColorStop(1, 'rgba(255,230,150,0)'); cx.fillStyle = g; cx.fillRect(x - w, y - 120 * big, w * 2, 120 * big + 14); } }, d);
      P(16, () => this.part(x + (Math.random() - .5) * 30, y - 40 - Math.random() * 60, { vx: (Math.random() - .5) * .5, vy: .6 + Math.random() * 1.2, g: .01, life: 700, r: 1.8 + Math.random() * 1.8, c: [255, 232, 150] }, d));
    }
    void self; void col;
  },
  rise(rect, col, o) { // aufsteigende Lichtpartikel (Heilung / Buff)
    o = o || {}; if (!this.on() || !rect) return; const n = Math.round(18 * this.q()), d = o.delay || 0;
    for (let i = 0; i < n; i++) this.part(rect.left + Math.random() * rect.width, rect.top + rect.height * (.55 + Math.random() * .45), { vx: (Math.random() - .5) * .5, vy: -(.7 + Math.random() * 1.1), g: -.004, life: 800 + Math.random() * 600, r: 2 + Math.random() * 2.4, shape: Math.random() < .5 ? '+' : 'c', c: col }, d + Math.random() * 260);
    if (fxFull()) this.add({ dur: 760, draw(cx, k) { const g = cx.createLinearGradient(0, rect.top + rect.height, 0, rect.top + rect.height * (1 - k * 1.1)); g.addColorStop(0, rgba(col, .0)); g.addColorStop(.3, rgba(col, .32 * (1 - k))); g.addColorStop(1, rgba(col, 0)); cx.fillStyle = g; cx.fillRect(rect.left, rect.top - rect.height * .1, rect.width, rect.height * 1.1); } }, d);
  },
  shatter(rect, col, o) { // Karte zerfaellt zu Bruchstuecken, die zur Ablage fallen
    o = o || {}; if (!this.on() || !fxFull() || !rect) return; const cols = 5, rows = 7, d = o.delay || 0, w = rect.width / cols, hh = rect.height / rows, cxm = rect.left + rect.width / 2, cym = rect.top + rect.height / 2;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = rect.left + (i + .5) * w, y = rect.top + (j + .5) * hh, ox = x - cxm, oy = y - cym;
      this.part(x, y, { shape: 'r', add: false, r: Math.max(2, Math.min(w, hh) * .5), vx: ox * .022 + (Math.random() - .5) * 1.4, vy: oy * .02 - Math.random() * 1.6, g: .16, life: 620 + Math.random() * 520, rot: Math.random() * 6, vr: (Math.random() - .5) * .3, c: Math.random() < .5 ? [58, 66, 88] : [Math.round(col[0] * .45 + 26), Math.round(col[1] * .45 + 26), Math.round(col[2] * .45 + 30)], a: .95, drag: .99 }, d + (j / rows) * 120);
    }
    for (let i = 0; i < 12; i++) this.part(cxm + (Math.random() - .5) * rect.width, cym + (Math.random() - .3) * rect.height, { vx: (Math.random() - .5) * .8, vy: -.3 - Math.random() * .6, g: -.01, life: 700, r: 3 + Math.random() * 3, c: [150, 156, 172], a: .4 }, d + 60);
  },
  trail(from, to, col, o) { // Bewegungsspur
    o = o || {}; if (!this.on()) return; const dur = o.dur || 420, self = this, dx = to.x - from.x, dy = to.y - from.y;
    this.add({ dur: dur + 260, draw(cx, k, t) {
      const kh = Math.min(1, t / dur), kt = Math.max(0, kh - .5) + (t > dur ? (t - dur) / 260 * .5 : 0); const hx = from.x + dx * kh, hy = from.y + dy * kh, tx = from.x + dx * Math.min(1, kt), ty = from.y + dy * Math.min(1, kt);
      const g = cx.createLinearGradient(tx, ty, hx, hy); g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, .75)); cx.strokeStyle = g; cx.lineCap = 'round'; cx.lineWidth = o.w || 7; cx.beginPath(); cx.moveTo(tx, ty); cx.lineTo(hx, hy); cx.stroke();
      if (t < dur && self.q() > .5 && Math.random() < .7) self.part(hx, hy, { vx: (Math.random() - .5) * .6, vy: (Math.random() - .5) * .6, g: 0, life: 360, r: 1.6 + Math.random() * 1.6, c: col });
    } }, o.delay || 0);
  },
  dot(from, to, col, o) { // Punkt-Flug (Siegpunkt zur Punkteleiste): goldene Kugel in hohem Bogen
    o = o || {}; if (!this.on()) return; const dur = o.dur || 760; return this.projectile(from, to, col, { dur, size: 9, arc: -.28, lift: 70, delay: o.delay });
  },
  wave(rect, col, o) { // Welle ueber ein Battlefield (Erobern / Halten)
    o = o || {}; if (!this.on() || !rect) return; const rings = fxFull() ? 2 : 1, cxm = rect.left + rect.width / 2, cym = rect.top + rect.height / 2;
    this.add({ dur: 1000, draw(cx, k) {
      for (let i = 0; i < rings; i++) { const kk = k - i * .18; if (kk <= 0 || kk >= 1) continue; cx.strokeStyle = rgba(col, .85 * (1 - kk)); cx.lineWidth = 6 * (1 - kk) + 1; cx.beginPath(); cx.ellipse(cxm, cym, rect.width * .62 * kk + 6, rect.height * .55 * kk + 4, 0, 0, 6.283); cx.stroke(); }
      const g = cx.createRadialGradient(cxm, cym, 0, cxm, cym, rect.width * .6); g.addColorStop(0, rgba(col, .22 * (1 - k))); g.addColorStop(1, rgba(col, 0)); cx.fillStyle = g; cx.fillRect(rect.left - 20, rect.top - 20, rect.width + 40, rect.height + 40);
    } }, o.delay || 0);
  }
};
// R3: the same story calls, drawn in the 3D scene instead of on the 2D overlay
['projectile', 'impact', 'wave', 'shatter', 'trail', 'dot', 'rise', 'flavor', 'part'].forEach(k => { const flat = EFX[k]; if (!flat) return; EFX[k] = function () { const F = r3fx(); if (!F) return flat.apply(this, arguments); return this.on() ? F.efx[k].apply(F.efx, arguments) : 0; }; });
const ctrOf = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
// Kipp-Effekt + Glanz beim Ueberfahren von Karten (nur Voll); nutzt die einzelnen CSS-Eigenschaften rotate (keine Konflikte mit transform)
const TILT = { el: null, raf: 0, ev: null };
function tiltMove(e) {
  if (!fxFull() || S.drag || (S.pd && S.pd.started) || e.pointerType === 'touch') return;
  TILT.ev = e; if (TILT.raf) return;
  TILT.raf = requestAnimationFrame(() => {
    TILT.raf = 0; const ev = TILT.ev; if (!ev) return;
    const t = ev.target.closest ? ev.target.closest('.cw:not(.back):not(.show):not(.dec):not(.dlg):not(.exh) > .card[data-card-id]') : null;
    if (TILT.el && TILT.el !== t) tiltReset(TILT.el);
    if (!t) { TILT.el = null; return; }
    TILT.el = t; const r = t.getBoundingClientRect(); if (!r.width) return;
    const nx = clamp((ev.clientX - r.left) / r.width, 0, 1) - .5, ny = clamp((ev.clientY - r.top) / r.height, 0, 1) - .5;
    const mag = Math.hypot(nx, ny) || .001;
    t.style.rotate = (-ny * 2).toFixed(3) + ' ' + (nx * 2).toFixed(3) + ' 0 ' + (Math.min(1, mag * 2) * 11).toFixed(1) + 'deg';
    let gl = t.querySelector(':scope > .glare'); if (!gl) { gl = document.createElement('div'); gl.className = 'glare'; t.appendChild(gl); }
    gl.style.setProperty('--gx', ((nx + .5) * 100).toFixed(0) + '%'); gl.style.setProperty('--gy', ((ny + .5) * 100).toFixed(0) + '%'); t.classList.add('tilting'); if (t.parentNode && t.parentNode.classList) t.parentNode.classList.add('tilt-host');
  });
}
function tiltReset(t) { if (!t) return; t.style.rotate = ''; if (t.parentNode && t.parentNode.classList) t.parentNode.classList.remove('tilt-host'); t.classList.remove('tilting'); const g = t.querySelector(':scope > .glare'); if (g) g.remove(); }

/* ------------------------------------------------------------------ init */

/* v9: Grosskarten-Layout: Typzeile einzeilig, Name max. 2 Zeilen, Text wird verkleinert bis er VOLLSTAENDIG passt; Faehigkeitszeilen bleiben sichtbar */
function fitFullCard(card) {
  if (!card.isConnected) return;
  const cw = card.closest('.cw'); if (!cw || !cw.clientWidth) return;
  const key = card.clientWidth + 'x' + card.clientHeight + ':' + (card.textContent || '').length;
  if (card._fit === key) return;
  const ty = card.querySelector('.ctype'), nm = card.querySelector('.cname'), tx = card.querySelector('.ctext');
  if (ty) {
    const sp = ty.querySelector('span'); if (sp) { if (sp._full == null) sp._full = sp.textContent; sp.textContent = sp._full; ty.title = sp._full; }
    let f = 1; ty.style.setProperty('--tyf', '1'); const over = () => ty.scrollWidth > ty.clientWidth + 1;
    while (over() && f > .64) { f -= .04; ty.style.setProperty('--tyf', f.toFixed(2)); }
    if (over() && sp && sp._full.indexOf(' · ') > 0) {   // Zusatzangaben (Tags) kuerzen, bis die Zeile in einer Zeile ohne Mini-Schrift passt
      const head = sp._full.split(' · ')[0], tags = sp._full.slice(head.length + 3).split(', ');
      while (tags.length && over()) { tags.pop(); sp.textContent = head + (tags.length ? ' · ' + tags.join(', ') : ''); }
    }
    while (over() && f > .4) { f -= .04; ty.style.setProperty('--tyf', f.toFixed(2)); }
  }
  if (nm) { let f = 1; nm.style.setProperty('--nf', '1'); const lh = () => parseFloat(getComputedStyle(nm).lineHeight) || 12; while (nm.scrollHeight > lh() * 2.2 && f > .6) { f -= .05; nm.style.setProperty('--nf', f.toFixed(2)); } }
  if (tx && tx.clientHeight > 0 && !tx.style.fontSize) {
    const full = card.classList.contains('full');
    let f = 1, n = 0; const set = v => { if (full) tx.style.setProperty('--tf', v.toFixed(2)); else tx.style.fontSize = v + 'px'; };
    let px = parseFloat(getComputedStyle(tx).fontSize) || 10; if (!full) f = px;
    const lim = full ? .3 : 5, step = full ? .03 : .3;
    if (full) tx.style.setProperty('--tf', '1');
    while (tx.scrollHeight > tx.clientHeight + 1 && n++ < 80) { f -= step; if (f < lim) break; set(f); }
    if (!full && tx.scrollHeight <= tx.clientHeight + 1) { let g = 0; while (g++ < 30 && f < px * 1.8) { f += .5; set(f); if (tx.scrollHeight > tx.clientHeight + 1) { set(f - .5); break; } } }
    if (tx.scrollHeight > tx.clientHeight + 1) { const a = tx.querySelector('.tp.abl'); if (a) tx.scrollTop = Math.max(0, a.offsetTop - 4); }
  }
  card._fit = key;
}
function fitAllIn(root) {
  const list = root.nodeType === 1 && root.matches && root.matches('.card') ? [root] : (root.querySelectorAll ? Array.from(root.querySelectorAll('.cw.big .card, .cw.show .card, .cw.modal .card, .cw.dec .card, .cw.hand .card')) : []);
  list.forEach(fitFullCard);
}
function fitObserve() {
  let q = new Set(), sched = false;
  const run = () => { sched = false; const l = Array.from(q); q.clear(); l.forEach(n => { try { fitAllIn(n); } catch (e) {} }); };
  const add = n => { if (n.nodeType !== 1) return; q.add(n); if (!sched) { sched = true; requestAnimationFrame(() => requestAnimationFrame(run)); } };
  new MutationObserver(ms => ms.forEach(m => { m.addedNodes.forEach(add); })).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', () => { document.querySelectorAll('.cw .card').forEach(c => { c._fit = null; }); add(document.body); });
  add(document.body);
}

function init(rootEl) {
  fitObserve();
  S.root = rootEl; clear(rootEl); symbolizeWatch(rootEl);
  rootEl.classList.add('rb-root');
  S.el.lobby = h('div', { class: 'screen lobby' });
  S.el.game = h('div', { class: 'screen game', style: { display: 'none' } });
  S.el.toasts = h('div', { class: 'toasts' });
  S.el.modalHost = h('div', { class: 'modal-host' });
  S.el.preview = h('div', { class: 'preview', style: { display: 'none' } });
  S.el.preview.addEventListener('mouseenter', () => { S.pvIn = true; clearTimeout(S.hideT); });
  S.el.preview.addEventListener('mouseleave', e => { S.pvIn = false; if (S.pinned || S.touch) return; const rel = e.relatedTarget; if (rel && rel.closest && rel.closest('[data-card-id],[data-def-id]') === S.hoverEl) return; clearTimeout(S.hideT); S.hideT = setTimeout(() => { if (!S.pvIn && !S.pinned) hidePreview(); }, 260); });
  S.el.popHost = h('div', { class: 'pop-host' });
  S.el.apHost = h('div', { class: 'ap-host' });
  S.el.over = h('div', { class: 'over-host' });
  S.el.fx = h('div', { class: 'fx-layer' });
  S.el.pcanvas = h('canvas', { class: 'pcanvas' });
  S.el.start = h('div', { class: 'start-host', style: { display: 'none' } });
  S.el.stage = h('div', { class: 'stage-host', style: { display: 'none' } });
  S.el.efx = h('canvas', { class: 'efxcanvas' });
  S.el.rotate = h('div', { class: 'rotate-hint', role: 'alert' }, (() => { const s = sv('svg', { viewBox: '0 0 64 64', width: 84, height: 84, class: 'rot-ico' }); s.innerHTML = '<g fill="none" stroke="#c8aa6e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="20" y="6" width="24" height="42" rx="4"/><path d="M30 42h4"/><path d="M12 54c10 8 30 8 40 0"/><path d="M48 48l4 6-7 1"/></g>'; return s; })(), h('b', null, 'Please rotate your device'), h('span', null, 'Riftbound Arena is played in landscape.'));
  rootEl.append(S.el.lobby, S.el.game, S.el.stage, S.el.start, S.el.modalHost, S.el.popHost, S.el.apHost, S.el.preview, S.el.over, S.el.pcanvas, S.el.efx, S.el.fx, S.el.toasts, S.el.rotate);
  try { PT.init(S.el.pcanvas); } catch (e) { /* kein Canvas */ }
  try { EFX.init(S.el.efx); } catch (e) { /* kein Canvas */ }
  S.useImages = lsGet('rb.images', '1') !== '0'; S.custom = loadCustom();
  { const small = window.innerWidth < 900 || window.innerHeight < 520 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    S.scn = lsGet('rb.scn', small ? 'einfach' : 'voll'); if (!SCN[S.scn]) S.scn = 'einfach'; const hs = /scn=(aus|einfach|voll)/i.exec(String(location.hash || '')); if (hs) S.scn = hs[1].toLowerCase();
    S.quick = lsGet('rb.quick', '0') === '1'; S.auto = lsGet('rb.auto', '0') === '1'; S.confirm = !S.auto; S.autoPay = lsGet('rb.autopay', '1') !== '0'; S.goldPay = lsGet('rb.goldpay', '1') !== '0'; S.revStay = lsGet('rb.revstay', '1') !== '0'; S.stepEv = lsGet('rb.stepev', '0') === '1'; }
  setCsz(lsGet('rb.csz', 'M'), true);
  S.handSplit = lsGet('rb.handsplit', '0') === '1';
  S.tempo = lsGet('rb.tempo', 'normal'); { const hm = /tempo=(langsam|normal|schnell)/i.exec(String(location.hash || '')); if (hm) { S.tempo = hm[1].toLowerCase(); lsSet('rb.tempo', S.tempo); } } if (!TEMPO[S.tempo]) S.tempo = 'normal';
  S.el.decide = h('div', { class: 'decide-host' }); rootEl.appendChild(S.el.decide);
  try { const mq = window.matchMedia('(prefers-reduced-motion: reduce)'); S.fxOn = !mq.matches; if (mq.addEventListener) mq.addEventListener('change', e => { S.fxOn = !e.matches; }); } catch (e) { S.fxOn = true; }
  { // Effekte / Ton aus Speicher und URL-Hash (#fx=aus, #sound=aus)
    const hs = String(location.hash || ''); const smallFx = window.innerWidth < 900 || window.innerHeight < 520 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches); let fm = lsGet('rb.fx', S.fxOn && !smallFx ? 'voll' : 'reduziert'); const hm = /fx=(voll|reduziert|aus)/i.exec(hs); if (hm) fm = hm[1].toLowerCase();
    { const A = AU(); S.vol = A ? A.volume.master : 0.7; S.mute = (A ? A.muted : false) || lsGet('rb.mute', '0') === '1'; if (/sound=(aus|off|0)/i.test(hs)) S.mute = true; if (A) A.mute(S.mute); }
    setFxMode(fm);
    const unl = () => { SND.unlock(); if (S.inGame) { musicSync(); ambSync(); } }; document.addEventListener('pointerdown', unl, true); document.addEventListener('keydown', unl, true);   // erster Klick/Tastendruck startet das Audio
    document.addEventListener('pointerdown', e => { if (S.settingsEl && !(e.target.closest && (e.target.closest('.settings-pop') || e.target.closest('[data-act="settings"]')))) closeSettings(); }, true);
    rootEl.addEventListener('pointermove', tiltMove);
    document.addEventListener('mouseleave', () => { tiltReset(TILT.el); TILT.el = null; });
    rootEl.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button, .seg, .deck-card'); if (b && !b.disabled) { sfx('click'); if (S.touch && navigator.vibrate && !S.mute) { try { navigator.vibrate(b.classList.contains('primary') ? 12 : 6); } catch (e) { /* haptic: optional */ } } } }, true);
    window.addEventListener('resize', () => { PT.resize(); EFX.resize(); });
    document.addEventListener('pointerdown', e => { S.touch = e.pointerType === 'touch'; S.mx = e.clientX; S.my = e.clientY; }, true);
    document.addEventListener('pointermove', e => { S.mx = e.clientX; S.my = e.clientY; if (S.inGame && !S.drag && !S.tgRaf && tgActive()) S.tgRaf = requestAnimationFrame(() => { S.tgRaf = 0; drawTgAim(); }); }, true);
    document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && S.touch) S.touch = false; }, true);
  }
  S.L = { name: lsGet('rb.name', 'Player'), deck: lsGet('rb.deck', ''), aiDeck: '', level: lsGet('rb.level', 'normal'), name2: 'Player 2', deck2: '', role: null, step: 0, code: '', answer: '', err: '', busy: false, input: '', sess: null, status: '' };
  const decks = deckList().filter(d => !deckTodo(d).length);
  if (!decks.some(d => d.id === S.L.deck)) S.L.deck = decks[0] ? decks[0].id : '';
  S.L.aiDeck = '__random';
  S.L.deck2 = (decks.find(d => d.id !== S.L.deck) || decks[0] || {}).id;
  buildLobby();
  applyScale();
  let rzT = null;
  window.addEventListener('resize', () => { applyScale(); if (S.inGame) { clearTimeout(rzT); rzT = setTimeout(() => { if (S.view && !S.drag) refresh(); }, 120); } });
  document.addEventListener('keydown', onKey); kwInit();
  rootEl.addEventListener('click', onClick);
  rootEl.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target && e.target.closest && e.target.closest('[data-bfpick]'); if (!el || e.target !== el) return; e.preventDefault(); e.stopPropagation(); handleDest(el.getAttribute('data-bfpick'), e); }, true);   // Tastatur: fokussiertes, waehlbares Battlefield/Basis
  rootEl.addEventListener('mouseover', onOver);
  rootEl.addEventListener('mouseout', onOut);
  rootEl.addEventListener('pointerdown', onPDown);
  rootEl.addEventListener('contextmenu', onCtx);
  rootEl.addEventListener('dragstart', e => e.preventDefault());
  rootEl.addEventListener('mouseover', e => { const it = e.target.closest && e.target.closest('.ch-item'); if (it && S.inGame && S.view) { const id = it.getAttribute('data-chain-id'); S.chHover = id; drawArrows(id); chHl(chItemById(id), true); } });
  rootEl.addEventListener('mouseout', e => { const it = e.target.closest && e.target.closest('.ch-item'); if (it && S.inGame && S.view && !(e.relatedTarget && it.contains(e.relatedTarget))) { S.chHover = null; drawArrows(S.chPinned || undefined); const p = chItemById(S.chPinned); chHl(p, !!p); } });
  RB.UI._S = S;
  RB.UI._X = { moveHandCard, apEligible, bubbleEligible, movableOwn, openAP, closeAP, handleCard, send, playLabel, playSub, openPile, playFromPile, showPreview, hidePreview, pinPreview, cardEl, ci, toast, myDecision, closePopover, showPopover, toggleDrawer, openSettings, clearPeek, startHandDrag, aimCancel, applyScale, refresh, closeModal };   // Hooks fuer RB.Mobile (src/mobile.js)
}
function applyScale() {
  const W = window.innerWidth, H = window.innerHeight, st = document.documentElement.style;
  const sc = clamp(Math.min(H / 900, W / 1440), 0.72, 1.5);
  st.setProperty('--s', sc.toFixed(3));
  // Spielfeld: Kartenbreite (--cu) aus Fenstergroesse; Zeilen: 2 Basen (je 1.4cu) + Schlachtfelder (3.3cu) + sichtbarer Handstreifen
  const compact = H < 520 || W < 900;                                   // kleine Fenster: Runenstreifen wandern in die Basisreihen
  const hh = compact ? clamp(Math.round(H * 0.075), 26, 32) : clamp(Math.round(H * 0.075), 30, 40), avail = H - hh;
  const hint0 = compact ? 18 : clamp(Math.round(H * 0.034), 22, 30);      // reservierte Hinweiszeile ueber der Hand
  const hgh = document.documentElement.classList.contains('is-mobile') ? (S.handSplit ? 30 : 0) : (S.handSplit ? 25 : 11);   // eigener Platz fuer Gruppenkoepfe / Typ-Reiter ueber der Hand (nie ueber Karten)
  const hint = hint0 + hgh;
  const f = compact ? clamp(0.62 + (H - 360) / 1200, 0.62, 0.7) : clamp(0.88 + (H - 360) / 4000, 0.88, 0.95);   // sichtbarer Anteil der Handkarten (Name, Kosten, Typ, Macht immer sichtbar)
  let u = 40;
  if (compact) {
    // Handy quer: so gross wie senkrecht moeglich (2 Basen + Arena = 5.58 Kartenhoehen + fester Rand), Hand nur angeschnitten
    u = clamp((avail - 2 - 62 - hint) / (4 * 1.396 + 1.954 * f), 30, W / 11);
  } else {
    const rows = 1.4 + 1.4 + 3.3 + 1.396 * 1.4 * f;
    for (let i = 0; i < 4; i++) { const strip = Math.max(30, Math.max(22, u * 0.4) * 1.4 + 6); u = Math.min((avail - 2 * strip - 36 - hint) / rows, 40 + (H - 360) * 0.12, W / 11); u = clamp(u, 30, 92); }
  }
  st.setProperty('--peeks', clamp((H * 0.6) / (u * 1.954), 1.1, compact ? 2.2 : 1.5).toFixed(2));
  S.hv = f; st.setProperty('--hh', hh + 'px'); st.setProperty('--hint', hint0 + 'px'); st.setProperty('--hgh', hgh + 'px'); st.setProperty('--hgm', (document.documentElement.classList.contains('is-mobile') && S.handSplit ? 34 : 30) + 'px'); st.setProperty('--cu', u.toFixed(1) + 'px'); st.setProperty('--hv', f.toFixed(3));
  st.setProperty('--rcw', Math.max(22, u * 0.4).toFixed(1) + 'px'); st.setProperty('--showw', clamp(H * 0.27, 110, 230).toFixed(0) + 'px'); st.setProperty('--pvw', clamp(H * 0.285, 92, 245).toFixed(0) + 'px'); st.setProperty('--vh', H + 'px');
  const root_ = S.root; if (root_) { root_.classList.toggle('compact', compact); root_.classList.toggle('tiny', H < 420); }
}
const CUSTOM_KEY = 'rb.customDecks';
// v28.1: gespeicherte Decks mit alten/umbenannten Karten-IDs oder -Namen beim Laden auf die aktuellen IDs umstellen
function migrateDeck(d) {
  const C = root.RB && RB.Cards; if (!C) return d;
  const fix = id => { if (!id) return id; const own = Object.prototype.hasOwnProperty.call(C.defs, id) && Object.keys(C.defs).indexOf(id) >= 0; if (own) return id; const f = C.defs[id] || (C.find && C.find(id)); return f && f.id ? f.id : id; };
  d.legend = fix(d.legend); d.champion = fix(d.champion);
  if (Array.isArray(d.main)) d.main.forEach(m => { if (m) m.defId = fix(m.defId); });
  if (Array.isArray(d.battlefields)) d.battlefields = d.battlefields.map(fix);
  return d;
}
function loadCustom() { try { const a = JSON.parse(lsGet(CUSTOM_KEY, '[]')); return Array.isArray(a) ? a.filter(d => d && d.id && d.legend).map(migrateDeck) : []; } catch (e) { return []; } }
function saveCustom() { lsSet(CUSTOM_KEY, JSON.stringify(S.custom || [])); }
const PG_IDS = ['annie', 'garen', 'lux', 'masteryi'];
function deckList() {
  const D = (root.RB && RB.Cards && RB.Cards.decks) || {};
  return Object.keys(D).map(k => D[k]).concat(S.custom || []);
}
const SET_GROUP = { OGN: 'origins', SFD: 'spiritforged', UNL: 'unleashed', VEN: 'vendetta', RAD: 'radiance', OGS: 'pg' };
const SET_NAME = { origins: 'Origins', spiritforged: 'Spiritforged', unleashed: 'Unleashed', vendetta: 'Vendetta', radiance: 'Radiance', pg: 'Proving Grounds', meta: T('Meta (tournament)'), custom: T('My decks') };
function deckSet(d) { // Set-Gruppe eines Decks: nach Set der Legende, sonst nach Praefix der Deck-id
  const st = d && d.legend ? String(ci(d.legend).set || '').toUpperCase() : '';
  if (SET_GROUP[st]) return SET_GROUP[st];
  const m = /^(ogn|sfd|unl|ven|rad)_/.exec(String((d && d.id) || '')); return m ? SET_GROUP[m[1].toUpperCase()] : 'pg';
}
function deckGroup(d) { return d.custom ? 'custom' : d.group === 'Meta' ? 'meta' : d.group === 'Proving Grounds' ? 'pg' : deckSet(d); }
function C_bannedIn(d) { try { return RB.Cards.bannedIn ? RB.Cards.bannedIn(d) : []; } catch (e) { return []; } }
function deckTodo(d) { // enthaelt noch nicht umgesetzte Karten -> nicht spielbar
  const ids = [d.legend, d.champion].concat((d.main || []).map(m => m.defId), d.battlefields || []).filter(Boolean);
  return ids.filter(id => ci(id).todo);
}
function deckById(id) { return ((root.RB && RB.Cards && RB.Cards.decks) || {})[id] || (S.custom || []).find(d => d.id === id); }
// Deck fuer die Session: Standarddecks per ID, eigene Decks als Objekt
function deckArg(id) { const d = deckById(id); return d && d.custom ? JSON.parse(JSON.stringify(d)) : id; }
function shortName(d) { if (d.custom) return d.name || T('My deck'); const n = legendName(d); return n.split(',')[0]; }
function deckToText(d) {
  const C = RB.Cards; const nm = id => { const df = C.defs[id]; if (!df) return id; const hit = C.find(df.name); return hit && hit.id === id ? df.name : df.name + (df.code ? ' (' + df.code + ')' : ''); };
  const L = []; if (d.name) L.push('Name: ' + d.name);
  L.push('Legend:', '1 ' + nm(d.legend), 'Champion:', '1 ' + nm(d.champion), 'MainDeck:');
  (d.main || []).forEach(m => L.push(m.qty + ' ' + nm(m.defId)));
  L.push('Battlefields:'); (d.battlefields || []).forEach(b => L.push('1 ' + nm(b)));
  L.push('Runes:'); Object.keys(d.runes || {}).forEach(k => { if (d.runes[k] > 0) L.push(d.runes[k] + ' ' + k + ' Rune'); });
  return L.join('\n');
}
function legendName(d) { return d ? ci(d.legend).name : ''; }

/* ------------------------------------------------------------------ toast / modal / popover */
function toast(text, kind) {
  if ([...S.el.toasts.children].some(n => n.textContent === text && !n.classList.contains('out'))) return;
  const t = h('div', { class: 'toast ' + (kind || '') }, text);
  S.el.toasts.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 4200);
  while (S.el.toasts.children.length > 4) S.el.toasts.firstChild.remove();
}
function openModal(o) {
  closeModal();
  const m = Object.assign({ closable: true }, o);
  m.body = h('div', { class: 'modal-body' });
  m.el = h('div', { class: 'modal-back', onmousedown: ev => { if (ev.target === m.el && m.closable) closeModal(); } },
    h('div', { class: 'modal' + (m.wide ? ' wide' : '') + (m.cls ? ' ' + m.cls : '') },
      h('div', { class: 'modal-head' }, h('h3', null, m.title || ''), m.closable ? h('button', { class: 'x', title: 'Close (Esc)', onclick: () => closeModal() }, '×') : null),
      m.body));
  S.modal = m; S.el.modalHost.appendChild(m.el);
  m.render(m.body, m);
  hidePreview();
  return m;
}
function closeModal() {
  if (!S.modal) return;
  const m = S.modal; S.modal = null; m.el.remove(); if (m.onClose) m.onClose();
}
function refreshModal(soft) {
  const m = S.modal; if (!m) return;
  const sc = m.body.scrollTop;
  if (soft) { /* unveraenderten Inhalt nicht neu aufbauen: sonst geht ein Klick verloren, wenn zwischen Maus-runter und -hoch neu gerendert wird */
    const tmp = h('div'); m.render(tmp, m); if (tmp.innerHTML === m.body.innerHTML) return;
    clear(m.body); while (tmp.firstChild) m.body.append(tmp.firstChild); m.body.scrollTop = sc; return;
  }
  clear(m.body); m.render(m.body, m); m.body.scrollTop = sc;
}
function closePopover() { if (S.popover) { S.popover.remove(); S.popover = null; } }
function showPopover(anchor, title, items, at) {
  closePopover();
  const pop = h('div', { class: 'popover' }, title ? h('div', { class: 'pop-title' }, title) : null,
    items.map(it => h('button', { class: 'pop-item' + (it.cls ? ' ' + it.cls : ''), 'aria-disabled': it.off ? 'true' : null, onclick: ev => { ev.stopPropagation(); if (it.off) return; closePopover(); it.run(); } },
      it.ico ? it.ico : null, h('span', null, it.label), it.sub ? h('small', null, it.sub) : null)));
  S.el.popHost.appendChild(pop); S.popover = pop;
  const r = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y, width: 0 } : anchor.getBoundingClientRect();
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let x = r.left + (r.width || 0) / 2 - pw / 2, y = r.top - ph - 8;
  if (y < 8) y = r.bottom + 8;
  pop.style.left = clamp(x, 8, window.innerWidth - pw - 8) + 'px';
  pop.style.top = clamp(y, 8, window.innerHeight - ph - 8) + 'px';
}


/* ------------------------------------------------------------------ images */
// Kartenbilder werden zur Laufzeit per <img> geladen (RB.Images, siehe src/images.js). Fehlt ein Bild
// oder schlaegt das Laden fehl, bleibt die CSS-gezeichnete Karte (.face) sichtbar.
const IM = { ok: {}, bad: {} };
function imgOf(defId) {
  if (!S.useImages) return null;
  const I = root.RB && RB.Images; let u = null;
  try { u = I && I.get ? I.get(defId) : (I && I.byDef && I.byDef[defId]); } catch (e) { u = null; }
  if (!u) { try { const inf = root.RB && RB.Engine && RB.Engine.cardInfo ? RB.Engine.cardInfo(defId) : null; u = inf && inf.imageUrl || null; } catch (e) { u = null; } }
  if (u && RB.CardImg) u = RB.CardImg.url(u);
  return u && !IM.bad[u] ? u : null;
}
function imgOrient(defId) {
  const I = root.RB && RB.Images; const o = I && I.orient && I.orient[defId]; if (o) return o;
  const u = imgOf(defId); const m = u && /-(\d+)x(\d+)\.\w+(\?.*)?$/.exec(u);
  return m ? (+m[1] > +m[2] ? 'landscape' : 'portrait') : null;
}
function isLand(defId, inf) {
  if (typeKey(inf.type) === 'battlefield') return true;
  return imgOrient(defId) === 'landscape' && !!imgOf(defId) && typeKey(inf.type) === 'legend';
}
function attachImg(cardEl_, defId, land) {
  const u = imgOf(defId); if (!u) return;
  const im = document.createElement('img');
  im.className = 'cimg'; im.alt = ''; im.draggable = false; im.decoding = IM.ok[u] ? 'sync' : 'async';
  im.setAttribute('referrerpolicy', 'no-referrer'); im.referrerPolicy = 'no-referrer';
  im.loading = 'eager';
  const orient = imgOrient(defId);
  if (land && orient === 'portrait') im.classList.add('rot');
  if (!land && orient === 'landscape') im.classList.add('rotl');
  im.onload = () => { IM.ok[u] = 1; cardEl_.classList.add('has-img'); };
  im.onerror = () => { IM.bad[u] = 1; if (im.parentNode) im.parentNode.removeChild(im); cardEl_.classList.remove('has-img'); };
  if (IM.ok[u]) cardEl_.classList.add('has-img');
  im.src = u;
  cardEl_.appendChild(im);
}

/* ------------------------------------------------------------------ cards */
function backEl(size, id) {
  return h('div', { class: 'cw back ' + size, 'data-fx': id || null }, h('div', { class: 'card back' }, h('div', { class: 'backmark' })));
}
// card: Card-Instanz oder {defId,id}; o: {size, zone, noId, defOnly}
const FULL_SIZES = { hand: 1, big: 1, show: 1, dec: 1, modal: 1 };
function cardEl(card, o) {
  o = o || {}; const size = o.size || 'board';
  if (!card || card.hidden || !card.defId) return backEl(size, card && card.id);
  const inf = ci(card.defId);
  const v = S.view;
  const comp = !o.defOnly && v && v.computed && v.computed[card.id] || null;
  if (!o.noId && card.id) S.idx[card.id] = { card, inf, comp };
  const doms = inf.domains || [];
  const tk = typeKey(inf.type);
  const isUnit = tk === 'unit' || tk === 'token';
  const land = isLand(card.defId, inf);
  const cls = ['card', 't-' + tk];
  if (card.token || (inf.supertypes || []).indexOf('Token') >= 0) cls.push('token');
  if (doms.length > 1) cls.push('multi');
  if (!powerList(inf).length) cls.push('nopip');
  if (comp && comp.mighty && isUnit) cls.push('mighty-u');
  if (inf.todo) cls.push('todo');
  const printed = inf.might;
  const might = comp && comp.might != null ? comp.might : (card.might != null ? card.might : printed);
  const diff = (printed != null && might != null) ? might - printed : 0;
  const eqB = comp && comp.equipBonus > 0 ? comp.equipBonus : 0;
  const mcls = (eqB > 0 ? ' eq' : '') + (diff > 0 ? ' up' : diff < 0 ? ' down' : '');
  const mSrc = ((comp && comp.explain) || []).filter(e => e && e.kind === 'might' && e.value).map(e => (e.value > 0 ? '+' : '') + e.value + ' ' + (e.source || 'effect')).join(', ');
  const mTip = 'Might ' + (diff ? printed + ' \u2192 ' + might : might) + (mSrc ? ' (' + mSrc + ')' : eqB ? ' (' + (might - eqB) + ' + ' + eqB + ' from gear)' : '');
  const gearBonus = tk === 'gear' ? (comp && comp.mightBonus != null ? comp.mightBonus : inf.mightBonus) : null;
  const pips = powerList(inf);
  const isCopy = !!(card.copyOf && card.copyOf !== card.defId);
  const noArt = (card.token || (inf.supertypes || []).indexOf('Token') >= 0 || tk === 'token') && (!imgOf(card.defId) || !!TOKEN_ART[card.defId]) && tk !== 'rune' && !isCopy;
  if (noArt) cls.push('tokart');
  if (FULL_SIZES[size] && !noArt && tk !== 'rune' && tk !== 'battlefield') cls.push('full');
  let face;
  if (tk === 'rune') {
    const d = (doms[0]) || runeDomain(card);
    face = h('div', { class: 'face' }, h('div', { class: 'rune-big' }, domIcon(d, 64)), h('div', { class: 'cname' }, inf.name));
  } else if (tk === 'battlefield') {
    face = h('div', { class: 'face' }, h('div', { class: 'cname' }, inf.name), ctextEl(inf, card));
  } else {
    const isFull = cls.indexOf('full') >= 0;
    const mightEl = isUnit && might != null ? h('div', { class: 'might' + mcls, title: mTip }, might) : null;
    const gearEl = gearBonus ? h('div', { class: 'might eqb', title: '+' + gearBonus + ' Might for the unit this gear is attached to' }, '+' + gearBonus) : null;
    const ctypeEl = h('div', { class: 'ctype' }, doms.map(d => domIcon(d, 12)), h('span', null, typeLine(inf, size === 'big' || size === 'show' || size === 'dec')));
    const pipsEl = pips.length ? h('div', { class: 'pips', title: 'Power cost' }, pips.map(p => h('i', { class: 'pip', style: p && p.length > 1 ? { background: 'linear-gradient(135deg,' + domColor(p[0]) + ' 50%,' + domColor(p[1]) + ' 50%)' } : { background: p && p[0] ? domColor(p[0]) : '#c9ced8' } }))) : null;
    face = h('div', { class: 'face' },
      h('div', { class: 'stripe' }),
      inf.energy != null ? (() => { const hc = card && S.view && S.view.handCosts && S.view.handCosts[card.id]; const cur = hc ? hc.energy : inf.energy; return cur !== inf.energy ? h('div', { class: 'cost ' + (cur < inf.energy ? 'cost-down' : 'cost-up'), title: 'Energy cost: ' + cur + ' right now (printed ' + inf.energy + ')' }, cur) : h('div', { class: 'cost', title: 'Energy cost' }, inf.energy); })() : null,
      h('div', { class: 'chead' }, h('div', { class: 'cname' }, inf.name), ctypeEl),
      isFull ? ((pipsEl || mightEl || gearEl) ? h('div', { class: 'cstat' }, pipsEl, mightEl || gearEl) : null) : pipsEl,
      ctextEl(inf, card),
      noArt ? tokenArtEl(card.defId) : null,
      isFull ? null : mightEl, isFull ? null : gearEl);
  }
  const el = h('div', Object.assign({ class: cls.join(' '), style: stripeStyle(doms) },
    o.noId ? { 'data-def-id': card.defId } : { 'data-card-id': card.id, 'data-zone': o.zone || '' }), face);
  attachImg(el, card.defId, land);
  // dynamische Overlays (liegen ueber dem Bild)
  if (isUnit && might != null && (diff) && (size === 'board' || size === 'big' || size === 'hand' || size === 'modal')) el.appendChild(h('div', { class: 'mbadge' + mcls, 'data-printed': printed != null ? printed : null, title: mTip }, might));   // v28: EIN Might-Abzeichen (oben rechts): aktueller Wert, gruen = hoeher / rot = niedriger als aufgedruckt, Tooltip base -> aktuell   // v22: base -> current
  const sts = [];   // Status-Zeile: jeder Status hat seinen eigenen Platz (kein Ueberlappen)
  const bigS = size === 'big' || size === 'modal';

  const cc = comp && comp.cost != null ? (typeof comp.cost === 'object' ? comp.cost.energy : comp.cost) : null;
  if (typeof cc === 'number' && inf.energy != null && cc !== inf.energy) el.appendChild(h('div', { class: 'costbadge' + (cc < inf.energy ? ' up' : ' down'), title: 'Cost changed' }, cc));
  if (card.damage > 0) el.appendChild(h('div', { class: 'mk dmg', title: 'Damage' }, card.damage));
  if (card.buffed) sts.push(h('div', { class: 'mk buff st', title: 'Buffed: +1 Might' }, '+1'));
  if (card.stunned) { el.appendChild(h('div', { class: 'stunfx', title: 'Stunned: cannot deal combat damage this turn' }, h('i', null), h('i', null), h('i', null))); sts.push(h('div', { class: 'mk stun st', title: 'Stunned: deals no combat damage' }, stunIcon(), bigS ? h('span', null, 'stunned') : null)); }
  const emp = card.empowered > 0 ? card.empowered : 0;
  if (emp) { el.classList.add('emp'); sts.push(h('div', { class: 'mk emp st', title: 'Empowered' + (emp > 1 ? ' ×' + emp : '') }, '⚡', emp > 1 ? h('span', { class: 'n' }, '×' + emp) : null, bigS ? h('span', { class: 'w' }, ' Empowered') : null)); }
  if (isCopy) sts.push(h('div', { class: 'mk copy st', title: 'Copy (' + (card.copyOf === 'reflection' ? 'Reflection-Token' : ci(card.copyOf).name) + ')' }, '⧉'));
  if (card.showed && card.showed.length) sts.push(h('div', { class: 'mk showoff st', title: 'Show Off: revealed – ' + card.showed.map(x => ci(x.defId).name).join(', ') }, '◉'));
  const kwl = comp && comp.keywords ? comp.keywords : null;
  if (kwl && isUnit && (size === 'board' || size === 'big' || size === 'modal')) {
    const tags = []; kwl.forEach(k => { const b = kwBase(k); if (b === 'Hunt' || b === 'Backline') tags.push(k); });
    { const gr = [], seen = {}; ((comp && comp.explain) || []).forEach(e => { if (!e || e.kind !== 'keyword') return; const kw = String(e.text || '').replace(/^Gains /, '').replace(/ \((Equipment|Empower)\)$/, ''); if (!kw || seen[kw]) return; seen[kw] = 1; const gear = /Equipment/.test(e.text || '') || (e.sourceId && isGearCard((S.loc[e.sourceId] || {}).card));   // v22: granted keyword chips (outlined, with source icon)
        gr.push(h('span', { class: 'kwg' + (gear ? ' fromgear' : ''), title: kw + ' \u2014 from ' + (e.source || 'an effect') + (e.until ? ' (' + e.until + ')' : '') }, h('i', { class: 'kwg-ic' }, gear ? '\u2699' : '\u2726'), kw)); });
      if (gr.length) el.appendChild(h('div', { class: 'grantrow' }, gr.slice(0, 3), gr.length > 3 ? h('span', { class: 'kwg more', title: 'More granted keywords' }, '+' + (gr.length - 3)) : null)); }
    if (tags.length) el.appendChild(h('div', { class: 'kwrow' }, tags.map(k => h('span', { class: 'kwp ' + kwBase(k).toLowerCase(), title: kwTip(k) }, kwBase(k) === 'Hunt' ? 'Hunt ' + (/\d+/.exec(k) || [''])[0] : 'Backline'))));
  }
  if (card.zone === 'hand' || o.zone === 'hand') {
    const ik = (inf.keywords || []).concat(comp && comp.keywords || []);
    const dd = v && v.decision; const pl = S.plays[card.id] || [];
    if (ik.some(k => kwBase(k) === 'Ambush') && dd && dd.kind === 'priority' && pl.some(a => a.to && a.to !== 'base')) el.appendChild(h('div', { class: 'mk ambush', title: 'Ambush: playable as a Reaction to a battlefield where you have units' }, 'Hinterhalt'));
  }
  if (cls.indexOf('token') >= 0) el.appendChild(h('div', { class: 'tokentag' }, 'Token'));
  if (card.exhausted) sts.push(h('div', { class: 'exhmark st', title: 'Exhausted' }, exhIcon(), bigS ? h('span', null, 'exhausted') : null));
  if (isUnit && comp && comp.keywords && comp.keywords.some(k => kwBase(k) === 'Temporary') && size !== 'chain' && size !== 'tgt') sts.push(h('div', { class: 'mk temp st', title: 'Temporary: killed at the start of your next Beginning Phase' }, '⏳'));
  if (sts.length && size !== 'chain' && size !== 'tgt' && size !== 'pilec') el.appendChild(h('div', { class: 'strow s-' + size }, sts));
  const ex = card.exhausted;
  const wr = h('div', { class: 'cw ' + size + (land ? ' land' : '') + (ex ? (land ? ' exh-land' : ' exh') : '') + (card.stunned ? ' stunned' : ''), 'data-fx': o.noId ? null : card.id }, el);
  return wr;
}

/* ------------------------------------------------------------------ preview (hover / pinned) */
function onOver(e) {
  if (S.drag || S.rd || (S.pd && S.pd.started) || S.touch || S.ap) return;
  const t = e.target.closest ? e.target.closest('[data-card-id],[data-def-id]') : null;
  if (!t || t.closest('.preview') || t.closest('.apanel') || t.closest('.start-host.vs')) return;
  clearTimeout(S.hideT);
  if (S.hoverEl === t) return;
  // v10: Vorschau erst nach kurzem Verweilen (130 ms): wer nur ueber Karten hinwegfaehrt, bekommt keine Vorschau, die das eigentliche Ziel verdeckt
  clearTimeout(S.ovT); S.ovT = setTimeout(() => {
    if (S.drag || (S.pd && S.pd.started) || S.hoverEl === t || !t.isConnected || !t.matches(':hover') || S.popover) return;   // v11: offenes Auswahlfenster nicht von der Vorschau verdecken
    S.hoverEl = t; S.pinned = false; clearTimeout(S.pinT);
    showPreview(t);
    S.pinT = setTimeout(() => { if (S.hoverEl === t && S.el.preview.style.display !== 'none') pinPreview(); }, 1600);
  }, 130);
}
function onOut(e) {
  clearTimeout(S.ovT);
  if (!S.hoverEl || S.pinned || S.touch) return;
  const rel = e.relatedTarget;
  if (rel && rel.closest && rel.closest('[data-card-id],[data-def-id]') === S.hoverEl) return;
  if (rel && rel.closest && rel.closest('.preview')) return;
  hidePreview();
}
function pinPreview() { S.pinned = true; S.el.preview.classList.add('pinned'); }
function hidePreview() { S.pvIn = false; clearTimeout(S.hideT); S.hoverEl = null; S.pinned = false; clearTimeout(S.pinT); S.el.preview.classList.remove('pinned'); S.el.preview.style.display = 'none'; }
// Zustandsfenster neben der Vorschau: warum steht hier +1, woher kommen Schluesselwoerter, erschoepft/betaeubt/Ausruestung/Schaden/Zaehler.
// Leer = kein Fenster. Nutzt das Engine-Feld `explain` (falls vorhanden), sonst Ableitung aus den View-Daten.
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const UNTIL_DE = { endOfTurn: ' (until end of turn)', combat: ' (in combat)', permanent: '' };
function stateRows(c, inf, comp) {
  const rows = []; const R = (t, cls, subs) => rows.push({ t, cls: cls || '', subs: subs || [] });
  const tk = typeKey(inf.type); const isUnit = tk === 'unit' || tk === 'token';
  const ex = (comp && Array.isArray(comp.explain)) ? comp.explain : (Array.isArray(c.explain) ? c.explain : null);
  const hasEx = !!ex; const exChips = [];
  if (ex) { // Engine-Erklaerung (view.computed[id].explain) ist massgeblich
    const mg = ex.filter(e => e && e.kind === 'might' && e.value);
    if (mg.length && comp && comp.might != null && inf.might != null) R('Might ' + comp.might + ' (printed ' + inf.might + ')', comp.might > inf.might ? 'up' : comp.might < inf.might ? 'down' : '', mg.map(e => sgn(e.value) + ' ' + (e.source || 'Effect') + (e.until && e.until !== 'permanent' && e.until !== 'permanent' ? ' (' + e.until + ')' : '')));
    ex.forEach(e => { if (!e || !e.text) return;
      if (e.kind === 'keyword') R(e.text + (e.until && e.until !== 'permanent' && e.until !== 'permanent' ? ' (' + e.until + ')' : ''), 'kw');
      else if (e.kind === 'cost') R(e.text, e.value != null && e.value < 0 ? 'up' : 'down');
      else if (e.kind === 'attached') R(e.text, 'att');
      else if (e.kind === 'status' || e.kind === 'counter') exChips.push([e.text, /Erschöpft/i.test(e.text) ? 'exh' : /Betäubt/i.test(e.text) ? 'stun' : /Schaden/i.test(e.text) ? 'dmg' : /Buff|Mighty|Empowered/i.test(e.text) ? 'buff' : '']);
    });
  }
  if (isUnit && comp && comp.might != null && inf.might != null && comp.might !== inf.might && !hasEx) {
    const subs = []; let sum = 0;
    (comp.equipment || []).forEach(id => { const cc = S.view.computed && S.view.computed[id]; const l = S.loc[id]; const gi = l && l.card && l.card.defId ? ci(l.card.defId) : null; const b = cc && cc.mightBonus != null ? cc.mightBonus : (gi && gi.mightBonus) || 0; if (b) { subs.push(sgn(b) + ' ' + (gi ? gi.name : 'Gear')); sum += b; } });
    if (comp.equipBonus > 0 && sum !== comp.equipBonus) { subs.push(sgn(comp.equipBonus - sum) + ' Gear'); sum = comp.equipBonus; }
    if (c.buffed) { subs.push('+1 Buff'); sum += 1; }
    (c.mods || []).forEach(m => { if (m.might) { subs.push(sgn(m.might) + ' ' + (m.srcDef && ci(m.srcDef) ? ci(m.srcDef).name : 'Effect') + (UNTIL_DE[m.until] || '')); sum += m.might; } });
    const rest = comp.might - inf.might - sum; if (rest) subs.push(sgn(rest) + ' effect (battlefield / other card)');
    R('Might ' + comp.might + ' (printed ' + inf.might + ')', comp.might > inf.might ? 'up' : 'down', subs);
  }
  // Schluesselwoerter, die nicht aufgedruckt sind: woher?
  if (comp && comp.keywords && !hasEx) {
    const printed = (inf.keywords || []).map(kwBase); const extra = comp.keywords.filter(k => printed.indexOf(kwBase(k)) < 0 && kwBase(k) !== 'Mighty' && kwBase(k) !== 'Equip');
    extra.forEach(k => {
      const mm = (c.mods || []).find(m => (m.keywords || []).some(x => kwBase(x) === kwBase(k)));
      const eq = (comp.equipment || []).map(nameOf).filter(Boolean);
      R(kwLabel(k) + ' – ' + (mm ? 'from ' + (mm.srcDef && ci(mm.srcDef) ? ci(mm.srcDef).name : 'Effect') + (UNTIL_DE[mm.until] || '') : eq.length ? 'from gear ' + eq.join(', ') : 'from an effect / battlefield'), 'kw');
    });
  }
  const st = hasEx ? exChips : [];
  if (!hasEx && c.exhausted) st.push(['Exhausted', 'exh']);
  if (!hasEx) if (c.stunned) st.push(['Stunned – no combat damage', 'stun']);
  if (!hasEx) if (c.damage > 0) st.push(['Damage ' + c.damage + (comp && comp.might != null ? ' / Might ' + comp.might : ''), 'dmg']);
  if (!hasEx) if (c.buffed && !(isUnit && comp && comp.might !== inf.might)) st.push(['Buff +1 Might', 'buff']);
  if (!hasEx) if (c.empowered > 0) st.push(['Empowered' + (c.empowered > 1 ? ' ×' + c.empowered : ''), 'emp']);
  if (!hasEx) if (comp && comp.mighty && isUnit) st.push(['Mighty (Might ≥ 5)', 'buff']);
  if (!hasEx) if (c.attacking) st.push(['Attacking', '']);
  if (c.token) st.push(['Token', '']);
  if (c.copyOf && c.copyOf !== c.defId) st.push(['Copy of ' + (c.copyOf === 'reflection' ? 'Reflection' : ci(c.copyOf).name), '']);
  if (c.named) st.push(['Named: ' + c.named, '']);
  if (c.showed && c.showed.length) st.push(['Revealed: ' + c.showed.map(x => ci(x.defId).name).join(', '), '']);
  if (st.length) R('', 'chips', st);
  const lvs = []; { const re = /Level (\d+)/g; let m; const t = inf.text || inf.textDe || ''; while ((m = re.exec(t))) lvs.push(+m[1]); }
  if (lvs.length && (isUnit || tk === 'legend' || tk === 'gear')) { const xp = xpOf(c); R('XP ' + xp, '', [lvs.map(n => 'Level ' + n + (xp >= n ? ' active' : ' inactive')).join(', ')]); }
  if (hasEx) { /* Angelegt / Ausruestung steht in explain */ }
  else if (c.attachedTo) { const an = nameOf(c.attachedTo); if (an) R('Attached to ' + an, 'att'); }
  else if ((comp && comp.equipment && comp.equipment.length) && !hasEx && !rows.some(r => r.subs.some(x => /Ausrüstung|Gear|Long|Sword/.test(x)))) R('Gear: ' + comp.equipment.map(nameOf).filter(Boolean).join(', '), 'att');
  if (!hasEx && comp && typeof comp.cost !== 'undefined' && comp.cost != null && inf.energy != null) { const cc = typeof comp.cost === 'object' ? comp.cost.energy : comp.cost; if (typeof cc === 'number' && cc !== inf.energy) R('Cost ' + cc + ' (printed ' + inf.energy + ')', cc < inf.energy ? 'up' : 'down'); }
  if (inf.equip) R('Equip: ' + fmtCostObj(inf.equip, inf.domains), '');
  if (inf.repeat && inf.extraCost) R('Repeat: ' + fmtCostObj(inf.extraCost, inf.domains), '');
  if (inf.todo) R('Not playable yet', 'down');
  return rows;
}
function stateWindow(c, inf, comp, kws) {
  const rows = stateRows(c, inf, comp);
  const kl = kws.filter(k => kwTip(k));
  if (!rows.length && !kl.length) return null;
  const body = rows.map(r => r.cls === 'chips' ? h('div', { class: 'pvs-chips' }, r.subs.map(x => h('span', { class: 'pvs-chip ' + x[1] }, x[0])))
    : h('div', { class: 'pvs-row ' + r.cls }, r.t, r.subs.length ? h('ul', null, r.subs.map(x => h('li', null, x))) : null));
  const kwBox = kl.length ? h('div', { class: 'pvs-kw' }, h('div', { class: 'pvs-chips' }, kl.map(k => h('span', { class: 'pvs-chip kw', 'data-kwx': kwBase(k), title: kwTip(k) }, kwLabel(k)))),
    h('div', { class: 'pvs-kwx' })) : null;
  return h('div', { class: 'pv-state' + (rows.length ? '' : ' kwonly') }, rows.length ? h('div', { class: 'pvs-title' }, 'State') : null, body, kwBox);
}
// v9: aktivierbare Fahigkeiten einer Karte -> Zeilen im Kartentext (abilMapOf) mit Zustand; ohne eindeutige Zuordnung: Knopfliste unter der Karte
function actReason(c, line) {
  const v = S.view, d = myDecision(), df = defOf(c.defId), ab = (df && df.activated && df.activated[line.acts[0]]) || {}, cost = ab.cost || {}, l = S.loc[c.id];
  const ctl = c.controller != null ? c.controller : (l ? l.pi : null);
  if (ctl !== v.me) return ally(ctl, v.me) ? 'Belongs to your teammate.' : 'Belongs to your opponent.';
  if (!d || (d.kind !== 'main' && d.kind !== 'priority')) return v.active === v.me ? 'Another decision is pending right now.' : 'You do not have priority right now.';
  if (!l || !(isBoardZone(l.zone) || l.zone === 'legend' || l.zone === 'championZone')) return 'Only usable on the board.';
  if (cost.exhaust && c.exhausted) return 'Exhausted – ready again next turn.';
  const pl = v.players[v.me], pool = pl.pool || {}, ready = (pl.runes || []).filter(r => !r.exhausted).length;
  const cmp = v.computed && v.computed[c.id], exc = cmp && Array.isArray(cmp.explain) ? cmp.explain.map(e => e && e.kind === 'cost' ? /kostet jetzt (\d+) Energie/.exec(e.text || '') : null).filter(Boolean)[0] : null;
  const ac = cmp && Array.isArray(cmp.abilityCost) ? cmp.abilityCost.find(x => x && x.idx === line.acts[0]) : null;
  const needE = ac ? (ac.energy || 0) : exc ? +exc[1] : cost.energy;   // v10: aktuelle (ermaessigte) Kosten, z. B. Empower "kostet [1] weniger je Rune"
  if (needE && needE > ready + (pool.energy || 0)) return 'Not enough Energy (need: ' + needE + (exc && needE !== cost.energy ? ', base cost ' + cost.energy : '') + ').';
  if (ab.timing === 'main' && !(v.active === v.me && d.kind === 'main')) return 'Only in your Main Phase with an empty chain.';
  if (cost.energy || cost.any || cost.power) { const need = (needE || 0) + (cost.any || 0) + (cost.power || 0); if (need > ready + (pool.energy || 0) + (pool.power || 0)) return 'Not enough runes / Power (need: ' + need + ', ready: ' + (ready + (pool.energy || 0) + (pool.power || 0)) + ').'; }
  if (/^\s*Empowered/i.test(String(ab.text || '')) && !(c.empowered > 0)) return 'Only usable while the card is Empowered.';
  if (/^Empower\b/i.test(String(ab.text || '')) && c.empowered > 0) return 'Already Empowered.';
  if (ab.oncePerTurn) return 'Already used (once per turn) or condition not met.';
  if (ab.targets && ab.targets.length) return 'No valid target.';
  return 'Condition not met right now.';
}
// v10: aktuelle (ermaessigte) Kosten einer aktivierten Faehigkeit aus view.computed[id].abilityCost; nur wenn sie vom Grundtext abweichen
function abilCostNow(c, idx) {
  const comp = S.view && S.view.computed && S.view.computed[c.id], list = comp && comp.abilityCost; if (!Array.isArray(list)) return null;
  const e = list.find(x => x && x.idx === idx); if (!e) return null; const df = defOf(c.defId), base = (df && df.activated && df.activated[idx] && df.activated[idx].cost) || {};
  if ((e.energy || 0) === (base.energy || 0) && (e.any || 0) === (base.any || 0) && (e.power || 0) === (base.power || 0)) return null;
  const o = []; if (e.energy) o.push(e.energy + ' Energy'); if (e.power) o.push(e.power + ' Power'); if (e.any) o.push(e.any + ' Power of any type');
  return 'Cost now: ' + (o.join(' + ') || 'free');
}
function ablinesFor(c) {
  if (!c || !c.defId || !c.id) return null; const df = defOf(c.defId); if (!df || !df.activated || !df.activated.length) return null;
  const l = S.loc[c.id]; if (!l) return null; const ctl = c.controller != null ? c.controller : l.pi; if (ctl !== S.view.me) return null;
  if (!(isBoardZone(l.zone) || l.zone === 'legend' || l.zone === 'championZone')) return null;
  const acts = S.acts[c.id] || [], map = abilMapOf(c.defId);
  const mk = (idxs, label) => { const av = acts.filter(a => idxs.indexOf(a.ability || 0) >= 0); const on = av.length > 0; return { on, label, reason: on ? '' : actReason(c, { acts: idxs }), cost: abilCostNow(c, idxs[0]) }; };
  if (map.length) return { lines: map.map(m => Object.assign({ para: m.para, acts: m.acts }, mk(m.acts))) };
  return { btns: df.activated.map((a, i) => Object.assign({ act: i }, mk([i], (/equip/i.test(String(a.text)) && ci(c.defId).equip ? '⚔ Equip' : '⚡ ' + snip(a.text || 'Ability ' + (i + 1), 46))))) };
}
/* ------------------------------------------------------------------ v12: Fähigkeiten-Panel (ein Weg fuer ALLE aktivierbaren Faehigkeiten)
   Karte (oder ⚡-Abzeichen) antippen/anklicken -> Panel neben der Karte (Handy: unten): links die Karte gross, rechts je Faehigkeit ein grosser Knopf
   mit Text, aktuellen Kosten und Zustand (nutzbar / Grund); dazu "Bewegen". Ein Knopf = genau eine Aktion; danach folgt die Zielwahl wie gewohnt. */
function boltIcon() { return sv('svg', { viewBox: '0 0 24 24', class: 'bolt', 'aria-hidden': 'true' }, sv('path', { d: 'M13.4 2 5 13.2h5.6L9.4 22 19 9.6h-5.8z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linejoin': 'round' })); }
function apEligible(id) {
  const l = S.loc[id]; if (!l || !l.card || !l.card.defId || !S.view) return false;
  if (!(isBoardZone(l.zone) || l.zone === 'legend')) return false;
  const ctl = l.card.controller != null ? l.card.controller : l.pi; if (ctl !== S.view.me) return false;
  const df = defOf(l.card.defId), cp = S.view.computed && S.view.computed[id]; return !!((df && df.activated && df.activated.length) || (cp && cp.abilityExtra && cp.abilityExtra.length && S.acts[id]));
}
function movableOwn(id) {   // v13 in-place: eigene Einheit auf dem Brett, die jetzt ziehen darf -> Aktionsblase (Move/Attack direkt am Ziel)
  const d = myDecision(); const l = S.loc[id]; if (!d || d.kind !== 'main' || !S.view || !l || !l.card || !l.card.defId) return false;
  if (!isBoardZone(l.zone) || (l.card.controller != null ? l.card.controller : l.pi) !== S.view.me) return false;
  const m = S.moveTo[id]; return !!(m && m.size && [...m].some(t => t !== l.zone));
}
function bubbleEligible(id) { return apEligible(id) || movableOwn(id); }
const AP_EXTRA = { disempower: 'Disempower', discard: 'Discard a card', spendBuff: 'Spend a Buff', recycleTrash: 'Recycle trash', xp: 'XP', sacUnit: 'Sacrifice a unit', killSelf: 'Kill this card', killGear: 'Sacrifice gear', banishTrash: 'Banish trash' };
function apCostEl(c, i) {   // aktuelle Kosten als Symbole: [T] [1] [A] ...
  const df = defOf(c.defId), comp = S.view.computed && S.view.computed[c.id], ac = comp && Array.isArray(comp.abilityCost) ? comp.abilityCost.find(x => x && x.idx === i) : null;
  const base = i < df.activated.length ? ((df.activated[i] && df.activated[i].cost) || {}) : (ac ? { energy: ac.energy, any: ac.any, power: ac.power, exhaust: /Exhaust|\[T\]/.test(apExtraOf(c, i).text) } : {});
  const en = ac ? (ac.energy || 0) : (base.energy || 0), pw = ac ? (ac.power || 0) : (base.power || 0), an = ac ? (ac.any || 0) : (base.any || 0);
  const kids = [];
  if (base.exhaust) kids.push(costSym('[T]'));
  if (en) kids.push(costSym('[' + en + ']'));
  for (let k = 0; k < pw; k++) kids.push(costSym('[C]'));
  for (let k = 0; k < an; k++) kids.push(costSym('[A]'));
  Object.keys(AP_EXTRA).forEach(k => { if (base[k]) kids.push(h('span', { class: 'cs xtra' }, AP_EXTRA[k] + (typeof base[k] === 'number' && base[k] > 1 ? ' ×' + base[k] : ''))); });
  const changed = ac && (en !== (base.energy || 0) || an !== (base.any || 0) || pw !== (base.power || 0));
  if (!kids.length) kids.push(h('span', { class: 'cs xtra' }, 'free'));
  return h('span', { class: 'ap-cost' + (changed ? ' cut' : ''), title: changed ? 'Current (changed) cost' : 'Cost' }, kids);
}
function apExtraOf(c, i) { const comp = S.view && S.view.computed && S.view.computed[c.id]; return (comp && Array.isArray(comp.abilityExtra) && comp.abilityExtra.find(x => x.idx === i)) || { idx: i, text: '' }; }
function apEffectText(df, i, c) {   // Faehigkeitstext ohne Kostenpraefix, "Empowered:" bleibt als Bedingung; i >= df.activated.length: verliehene/kopierte Faehigkeit (computed.abilityExtra)
  const src = i < df.activated.length ? df.activated[i] : (c ? apExtraOf(c, i) : null);
  let t = String((src && src.text) || ''); const parts = t.split(':'); let tag = '';
  if (parts.length > 1) { t = parts[parts.length - 1].trim(); const m = /^\s*(Empowered|Aktion|Reaktion|Action|Reaction)/i.exec(parts[0]); if (m) tag = m[1]; }
  t = t.replace(/\[(\d+)\]/g, '$1 Energy').replace(/\[C\]/g, '1 Power').replace(/\[A\]/g, '1 Power (any type)').replace(/\[[TECAS>]\]/g, '').replace(/\s+/g, ' ').trim(); if (!t) t = String((src && src.text) || 'Ability');
  if (/^empower$/i.test(t)) t = 'Empower – this card becomes Empowered (stronger ability)';
  t = t.charAt(0).toUpperCase() + t.slice(1); return { tag, text: snip(t, 110) };
}
function apRows(c) {
  const df = defOf(c.defId), inf = ci(c.defId), acts = S.acts[c.id] || [], rows = [];
  const equipGear = typeKey(inf.type) === 'gear' && !!inf.equip;
  const xs = ((S.view.computed && S.view.computed[c.id] || {}).abilityExtra || []), all = df.activated.slice(), ids = df.activated.map((a, i) => i);
  xs.forEach(x => { ids.push(x.idx); all.push({ text: x.text }); });
  acts.forEach(x => { if (ids.indexOf(x.ability || 0) < 0) { ids.push(x.ability || 0); all.push({ text: '' }); } });   // legale Aktion ohne bekannte Beschreibung: trotzdem ein Knopf
  all.forEach((a, k) => { const i = ids[k];
    const av = acts.filter(x => (x.ability || 0) === i); const eq = equipGear && i === 0 && /^\s*equip/i.test(String(a.text));
    const eff = apEffectText(df, i, c); const on = av.length > 0;
    rows.push({ i, eq, on, act: av[0] || null, tag: eff.tag, text: eq ? 'Equip – attach to one of your units' : eff.text, reason: on ? '' : actReason(c, { acts: [i] }) });
  });
  return rows;
}
function apSig(id) { const comp = S.view.computed && S.view.computed[id]; return JSON.stringify([pvSig(id), comp && comp.abilityCost, comp && comp.abilityExtra, S.sel.indexOf(id) >= 0, !!(S.moveTo[id]), (S.view.decision && S.view.decision.kind)]); }
function apShort(t, n) {   // v13: Knopfbeschriftung = erste Teilwirkung, kurz; der volle Text steht im Tooltip
  t = String(t || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); const m = /^(.*?[.;!])\s/.exec(t + ' '); if (m && m[1].length >= 6) t = m[1].replace(/[.;]$/, '');
  return snip(t, n || 30);
}
function apDests(id) {   // Zielorte fuer den Direktzug: [{to, label, attack}]
  const l = S.loc[id], m = S.moveTo[id]; if (!l || !m || !movableOwn(id)) return [];
  const me = S.view.me, out = [];
  [...m].filter(t => t !== l.zone).sort((x, y) => (x === 'base') - (y === 'base') || String(x).localeCompare(String(y))).forEach(t => {
    if (t === 'base') { out.push({ to: t, label: 'Back to base', attack: false }); return; }
    const bf = S.view.battlefields.find(b => b.id === t); const foe = !!(bf && (bf.units || []).some(u => u.controller !== me));
    const nm = bfName(t), same = S.view.battlefields.filter(b => bfName(b.id) === nm); const ix = same.findIndex(b => b.id === t);
    out.push({ to: t, label: nm + (same.length > 1 ? (same.length === 2 ? (ix ? ' (right)' : ' (left)') : ' #' + (ix + 1)) : ''), attack: foe });
  });
  return out;
}
function apBuild(id) {
  const l = S.loc[id], c = l.card, inf = ci(c.defId), d = myDecision(), live = d && (d.kind === 'main' || d.kind === 'priority');
  const rows = apEligible(id) ? apRows(c) : [], list = h('div', { class: 'ap-list' });
  const tip = h('div', { class: 'ap-tip', role: 'tooltip' }); const showTip = (b, txt) => { if (!txt) return; tip.textContent = txt; tip.classList.add('on'); const bb = b.getBoundingClientRect(), pr = b.closest('.apanel').getBoundingClientRect(); tip.style.top = Math.round(bb.top - pr.top + bb.height / 2) + 'px'; };
  const hook = (b, txt) => { b.setAttribute('title', txt || ''); b.setAttribute('data-full', txt || ''); b.addEventListener('mouseenter', () => showTip(b, txt)); b.addEventListener('focus', () => showTip(b, txt)); b.addEventListener('mouseleave', () => tip.classList.remove('on')); b.addEventListener('blur', () => tip.classList.remove('on')); };
  rows.forEach(r => {
    const b = h('button', { class: 'ap-btn ' + (r.on ? 'on' : 'off'), type: 'button', 'data-ap-i': r.i, 'aria-disabled': r.on ? null : 'true' },
      h('span', { class: 'ap-ico' }, r.eq ? '⚔' : boltIcon()),
      h('span', { class: 'ap-body' },
        h('span', { class: 'ap-txt' }, r.tag ? h('i', { class: 'ap-tag' }, r.tag) : null, r.eq ? 'Equip' : apShort(r.text)),
        h('span', { class: 'ap-sub' }, apCostEl(c, r.i), r.on ? null : h('span', { class: 'ap-state no' }, '✖ ' + snip(r.reason, 34)))));
    hook(b, (r.tag ? r.tag + ': ' : '') + r.text + (r.on ? '' : ' (' + r.reason + ')'));
    b.addEventListener('click', ev => { ev.stopPropagation(); apPress(id, r.i, b); });
    list.appendChild(b);
  });
  if (live && d.kind === 'main' && S.moveTo[id]) {
    const sel = S.sel.indexOf(id) >= 0;
    apDests(id).forEach(x => {
      const b = h('button', { class: 'ap-btn on dst' + (x.attack ? ' atk' : ''), type: 'button', 'data-ap-dest': x.to },
        h('span', { class: 'ap-ico' }, x.attack ? '⚔' : '➜'),
        h('span', { class: 'ap-body' }, h('span', { class: 'ap-txt' }, (x.attack ? 'Attack ' : x.to === 'base' ? '' : 'Move ') + x.label)));
      hook(b, (x.attack ? 'Attack at ' : 'Move to ') + x.label + (x.to === 'base' ? '' : ' (this unit moves there now)'));
      b.addEventListener('click', ev => { ev.stopPropagation(); if (apStale()) return; S.apSent = { view: S.view, t: performance.now() }; S.apPressT = performance.now(); S.apCtx = null; closeAP(); S.sel = []; send({ type: 'move', unitIds: [id], to: x.to }); });
      list.appendChild(b);
    });
    const b = h('button', { class: 'ap-btn on mv', type: 'button', 'data-ap-move': '1' }, h('span', { class: 'ap-ico' }, sel ? '✕' : '☑'),
      h('span', { class: 'ap-body' }, h('span', { class: 'ap-txt' }, sel ? 'Deselect' : 'Select to move'), h('span', { class: 'ap-sub' }, h('span', { class: 'ap-state ok' }, sel ? 'selected' : 'group, then tap a battlefield'))));
    hook(b, sel ? 'Unselect this unit' : 'Select this unit (tap more units for a group move), then tap or drop on a highlighted battlefield');
    b.addEventListener('click', ev => { ev.stopPropagation(); if (apStale()) return; closeAP(); toggleSel(id); });
    list.appendChild(b);
  }
  const chips = []; if (c.exhausted) chips.push(h('span', { class: 'ap-chip exh' }, 'exhausted')); if (c.empowered > 0) chips.push(h('span', { class: 'ap-chip emp' }, 'Empowered')); if (c.damage > 0) chips.push(h('span', { class: 'ap-chip dmg' }, 'Dmg ' + c.damage));
  const head = h('div', { class: 'ap-head' }, h('b', { class: 'ap-name', title: inf.name }, inf.name), chips.length ? h('span', { class: 'ap-chips' }, chips) : null,
    h('button', { class: 'ap-cancel', type: 'button', 'data-ap-cancel': '1', 'aria-label': 'Close', onclick: ev => { ev.stopPropagation(); closeAP(); } }, '✕'));
  const noacts = !rows.some(r => r.on) && !(list.querySelector('.mv'));
  return [h('div', { class: 'ap-main' + (noacts ? ' none' : '') }, head, list), tip];
}
function apStale() { return !S.ap || performance.now() - S.ap.t0 < 320 || S.ap.busy; }   // Entprellen: Geister-/Doppelklick direkt nach dem Öffnen zählt nicht
function apPress(id, i, btn) {
  if (apStale()) return;
  const rows = apRows(S.loc[id].card), r = rows.find(x => x.i === i); if (!r) return;
  if (!r.on) { btn.classList.remove('nope'); void btn.offsetWidth; btn.classList.add('nope'); return; }   // nicht nutzbar: Grund steht im Knopf, keine Aktion
  const a = r.act, df = defOf(S.loc[id].card.defId);
  S.ap.busy = true; S.apSent = { view: S.view, t: performance.now() }; S.apPressT = performance.now();
  S.apCtx = { id, name: ci(S.loc[id].card.defId).name, text: r.eq ? 'Equip' : apEffectText(df, i, S.loc[id].card).text, view: S.view };
  closeAP(); send(a);
}
function placeAP() {   // v13: Blase sitzt direkt an der Karte (oben, sonst unten, sonst seitlich), bleibt im Bild und nie ueber Hand / Aktionsfeld / Kopfzeile
  const P = S.ap && S.ap.el; if (!P) return; const src = S.ap.src && S.ap.src.isConnected ? S.ap.src : null;
  const W = innerWidth, H = innerHeight, M = 6, mob = document.documentElement.classList.contains('is-mobile');
  const r = src ? src.getBoundingClientRect() : { left: W / 2, right: W / 2, top: H / 2, bottom: H / 2, width: 0, height: 0 };
  const hdr = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0;
  const bad = []; const hr = S.el.table && S.el.table.querySelector('.handrow'); if (hr) { const kids = [...hr.children]; if (kids.length) { const rr = hr.getBoundingClientRect(); bad.push({ left: rr.left, right: rr.right, top: Math.min.apply(null, kids.map(k => k.getBoundingClientRect().top)) - 2, bottom: H }); } }
  const ar = S.el.action && S.el.action.getBoundingClientRect(); if (ar && ar.width) bad.push({ left: ar.left - 4, right: ar.right + 4, top: ar.top - 4, bottom: ar.bottom + 4 });
  P.style.left = P.style.top = '0px'; const pw = P.offsetWidth, ph = P.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const clampX = x => clamp(x, M + (mob ? 4 : 0), Math.max(M, W - pw - M - (mob ? 4 : 0)));
  const C = [{ k: 'up', x: clampX(cx - pw / 2), y: r.top - ph - 10 }, { k: 'down', x: clampX(cx - pw / 2), y: r.bottom + 10 }, { k: 'right', x: r.right + 10, y: cy - ph / 2 }, { k: 'left', x: r.left - pw - 10, y: cy - ph / 2 }];
  const hit = (o, b) => o.x < b.right && o.x + pw > b.left && o.y < b.bottom && o.y + ph > b.top;
  const ok = o => o.x >= M && o.x + pw <= W - M && o.y >= hdr + 2 && o.y + ph <= H - M && !bad.some(b => hit(o, b)) && !(o.x < r.right && o.x + pw > r.left && o.y < r.bottom && o.y + ph > r.top);
  let best = C.find(ok);
  if (!best) { best = C.map(o => { const y = clamp(o.y, hdr + 2, Math.max(hdr + 2, H - ph - M)), x = clamp(o.x, M, Math.max(M, W - pw - M)); const oc = !(x < r.right && x + pw > r.left && y < r.bottom && y + ph > r.top) ? 0 : 1; const ov = bad.some(b => hit({ x, y }, b)) ? 1 : 0; return { k: o.k, x, y, s: oc * 2 + ov }; }).sort((a, b) => a.s - b.s)[0]; }
  P.style.left = Math.round(best.x) + 'px'; P.style.top = Math.round(best.y) + 'px'; P.setAttribute('data-side', best.k);
  const tx = clamp(cx - best.x, 16, pw - 16), ty = clamp(cy - best.y, 16, ph - 16); P.style.setProperty('--tx', Math.round(tx) + 'px'); P.style.setProperty('--ty', Math.round(ty) + 'px');
  const t = P.querySelector('.ap-tip'); if (t) t.setAttribute('data-flip', best.x + pw + 230 > W ? 'l' : 'r');
}
// Das Abzeichen selbst ist nur Anzeige (pointer-events: none, sonst stiehlt es Ziehen/Touch-Gesten der Karte); sein Trefferbereich (>= 44 px auf dem Handy) wird hier per Koordinate geprueft
function abadgeAt(e) {
  if (!e || e.clientX == null || (!e.clientX && !e.clientY) || !S.view) return null; const x = e.clientX, y = e.clientY;
  if (e.target && e.target.closest && e.target.closest('.modal-host, .popover, .sidebar, .over-host, .decide-host, .dcard, .tour, .actionbox, .hintbar, .toasts, .apanel, .preview, button, input, select, textarea')) return null; let best = null, bd = 1e9;
  document.querySelectorAll('.abadge[data-ab]').forEach(b => { const r = b.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return; const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)); if (d < bd) { bd = d; best = b; } });
  return best;
}
function openAP(id, srcEl) {
  if (!bubbleEligible(id)) return;
  { const dd = myDecision(); if (dd && dd.kind !== 'main' && dd.kind !== 'priority') return; }   // bei Zielwahl/Bezahlen zaehlt der Tipp nur als Auswahl
  if (S.apSent && S.apSent.view === S.view && performance.now() - S.apSent.t < 2500) return;   // gerade ausgeloest, Zustand noch nicht da: kein zweites Panel / keine Doppelaktion
  closePopover(); hidePreview(); clearPeek(); closeAP(true);
  const host = S.el.apHost, P = h('div', { class: 'apanel', 'data-ap': id, role: 'dialog', 'aria-label': 'Abilities' });
  const bk = h('div', { class: 'ap-back' }); bk.addEventListener('click', ev => { ev.stopPropagation(); closeAP(); });
  S.ap = { id, el: P, back: bk, src: srcEl || null, t0: performance.now(), busy: false, sig: apSig(id) };
  apBuild(id).forEach(n => P.appendChild(n));
  host.append(bk, P); document.documentElement.classList.add('ap-open'); { const cd = srcEl && srcEl.querySelector ? srcEl.querySelector('.card') : null; if (cd) cd.classList.add('ap-src'); }
  placeAP();
}
function closeAP(quiet) {
  const A = S.ap; if (!A) return; S.ap = null; A.el.remove(); A.back.remove(); document.documentElement.classList.remove('ap-open');
  document.querySelectorAll('.card.ap-src').forEach(n => n.classList.remove('ap-src'));
}
function syncAP() {   // nach jedem Neuzeichnen: Panel schliessen (Karte weg / Zielwahl) oder bei geaenderten Kosten/Zustand neu aufbauen
  const A = S.ap; if (!A) return;
  const d = myDecision(); const bad = !bubbleEligible(A.id) || (d && d.kind !== 'main' && d.kind !== 'priority') || !S.inGame || !S.view || S.view.phase === 'gameover';
  if (bad) { closeAP(true); return; }
  const sg = apSig(A.id); if (sg === A.sig) return; A.sig = sg;
  clear(A.el); apBuild(A.id).forEach(n => A.el.appendChild(n));
  A.src = S.el.table && S.el.table.querySelector('.card[data-card-id="' + A.id + '"]') ? S.el.table.querySelector('.card[data-card-id="' + A.id + '"]').closest('.cw') : A.src; placeAP();
}
function placeNear(P, r, bad, pad) {   // v13: Schwebendes Element an Rechteck r: unten, oben, rechts, links - bleibt im Bild, nie ueber 'bad'-Flaechen
  const W = innerWidth, H = innerHeight, M = 6, pw = P.offsetWidth, ph = P.offsetHeight, hdr = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0, g = pad == null ? 8 : pad;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, cl = x => clamp(x, M, Math.max(M, W - pw - M));
  const C = [{ x: cl(cx - pw / 2), y: r.bottom + g }, { x: cl(cx - pw / 2), y: r.top - ph - g }, { x: r.right + g, y: cy - ph / 2 }, { x: r.left - pw - g, y: cy - ph / 2 }];
  const hit = (o, b) => o.x < b.right && o.x + pw > b.left && o.y < b.bottom && o.y + ph > b.top;
  const ok = o => o.x >= M && o.x + pw <= W - M && o.y >= hdr + 2 && o.y + ph <= H - M && !(bad || []).some(b => hit(o, b));
  const best = C.find(ok) || (() => { const o = C[1]; return { x: cl(o.x), y: clamp(o.y, hdr + 2, Math.max(hdr + 2, H - ph - M)) }; })();
  P.style.left = Math.round(best.x) + 'px'; P.style.top = Math.round(best.y) + 'px';
}
function dockBad() {   // Flaechen, die schwebende Bedienelemente nie verdecken: Hand (inkl. Daumenzone) + Aktionsfeld
  const H = innerHeight, bad = []; const hr = S.el.table && S.el.table.querySelector('.hand-me .handrow'); if (hr) { const kids = [...hr.children]; if (kids.length) { const rr = hr.getBoundingClientRect(); bad.push({ left: rr.left, right: rr.right, top: Math.min.apply(null, kids.map(k => k.getBoundingClientRect().top)) - 2, bottom: H }); } }
  const ar = S.el.action && S.el.action.getBoundingClientRect(); if (ar && ar.width) bad.push({ left: ar.left - 4, right: ar.right + 4, top: ar.top - 4, bottom: ar.bottom + 4 });
  return bad;
}
function syncPickChip() {   // v13: Zielwahl direkt auf dem Brett - kleine Bestaetigung an der zuletzt gewaehlten Karte (der Seitenknopf bleibt als Rueckfall)
  if (S.pickChip) { S.pickChip.remove(); S.pickChip = null; }
  const d = myDecision(); if (!d || d.kind !== 'targets' || !S.inGame || !S.tsel.length || !S.el.table || S.modal) return;
  const last = S.tsel[S.tsel.length - 1]; const el = [...S.el.table.querySelectorAll('.card[data-card-id="' + last + '"], [data-target-id="' + last + '"]')].find(e => e.getBoundingClientRect().width > 4); if (!el) return;
  const n = S.tsel.length, max = d.max == null ? (d.candidates || []).length : d.max, min = d.min == null ? 1 : d.min, okN = n >= min && n <= max && sizeOk(d, n);
  const chip = h('div', { class: 'pickchip', 'data-pickchip': '1' }, h('span', { class: 'pc-n' }, n + '/' + max),
    h('button', { class: 'go', type: 'button', 'data-pc': 'confirm', disabled: okN ? null : 'true', onclick: ev => { ev.stopPropagation(); if (okN) confirmTargets(); } }, 'Confirm'),
    h('button', { type: 'button', 'data-pc': 'clear', 'aria-label': 'Clear selection', onclick: ev => { ev.stopPropagation(); S.tsel = []; refresh(); } }, '✕'));
  S.el.popHost.appendChild(chip); S.pickChip = chip; const cb = [...S.el.table.querySelectorAll('.cand')].filter(e => e !== el && !e.contains(el) && !el.contains(e)).map(e => e.getBoundingClientRect()).filter(r => r.width > 4).map(r => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }));
  placeNear(chip, el.getBoundingClientRect(), dockBad().concat(cb), 6);
}
function pvSig(id) { const v = S.view, l = S.loc[id]; if (!v || !l) return null; return JSON.stringify([S.acts[id] || [], v.players[v.me].pool, v.decision && v.decision.kind, v.active, l.card && l.card.exhausted, v.turn]); }
function showPreview(t) {
  if (S.ap) return;
  let entry = null;
  const id = t.getAttribute('data-card-id');
  if (id) entry = S.idx[id];
  else { const d = t.getAttribute('data-def-id'); if (d) entry = { card: { defId: d, id: 'pv-' + d }, inf: ci(d), comp: null, def: true }; }
  if (!entry || !entry.card.defId) { hidePreview(); return; }
  const c = entry.card, inf = entry.inf, comp = entry.comp;
  let kws = ((comp && comp.keywords && comp.keywords.length ? comp.keywords : inf.keywords) || []).filter(k => kwBase(k) !== 'Equip');
  const tk0 = typeKey(inf.type);
  if (comp && comp.mighty && (tk0 === 'unit' || tk0 === 'token') && kws.indexOf('Mighty') < 0) kws = kws.concat(['Mighty']);
  if (tk0 === 'unit' && !comp && inf.might >= 5 && kws.indexOf('Mighty') < 0) kws = kws.concat(['Mighty']);
  if (inf.repeat && kws.every(k => kwBase(k) !== 'Repeat')) kws = kws.concat(['Repeat']);
  { const tx = inf.text || inf.textDe || ''; KW_TEXT.forEach(pr => { const name = pr[0]; if (!pr[1].test(tx) || kws.some(k => kwBase(k) === name)) return; const mm = new RegExp('\\b' + name + ' \\[?(\\d+)').exec(tx); kws = kws.concat([name + (mm && name !== 'Level' ? ' ' + mm[1] : '')]); }); }
  const lines = [];
  const fake = Object.assign({}, c, { id: c.id, exhausted: false, damage: 0, stunned: false, buffed: false });   // Zustand steht im Zustandsfenster, nicht auf der Karte
  const abl = !entry.def && S.view ? ablinesFor(c) : null; if (abl && abl.lines) fake.ablines = abl.lines;
  const el = clear(S.el.preview);
  const saveIdx = S.idx[c.id];
  const ce = cardEl(fake, { size: 'big', noId: true, defOnly: true });
  if (saveIdx) S.idx[c.id] = saveIdx;
  const sw = stateWindow(c, inf, comp, kws, lines);
  el.className = 'preview' + (sw ? ' has-state' : '') + (S.pinned ? ' pinned' : ''); el.setAttribute('data-pv-card', abl ? c.id : '');
  el.append(h('div', { class: 'pv-card' }, ce, h('div', { class: 'pv-pin' }, 'pinned – click to close')));
  if (sw) el.append(sw);
  el.style.display = 'flex'; el.style.visibility = 'hidden';
  placePreview(t, el);
  el.style.visibility = ''; S.pvSig = id ? pvSig(id) : null;
}
// Vorschau platzieren: nie ueber der eigenen Hand, dem Kontextknopf (samt Panel) oder der Kopfzeile
function placePreview(t, el) {
  const W = window.innerWidth, H = window.innerHeight, pw = el.offsetWidth, ph = el.offsetHeight, M = 6;
  const r = t.getBoundingClientRect(); const bad = [];
  const hh = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0;
  if (S.inGame && S.el.table) {
    const hr = S.el.table.querySelector('.handrow'); const kids = hr ? Array.from(hr.children) : [];
    if (hr && kids.length) { const rr = hr.getBoundingClientRect(); const l = Math.min.apply(null, kids.map(k => k.getBoundingClientRect().left)), rt = Math.max.apply(null, kids.map(k => k.getBoundingClientRect().right)); bad.push({ left: l - 4, right: rt + 4, top: rr.top - (1 - (S.hv || 0.8) + 0.16) * rr.height - 4, bottom: H }); }
    const ar = S.el.action && S.el.action.getBoundingClientRect(); if (ar && ar.width) bad.push({ left: ar.left - 6, right: ar.right + 6, top: ar.top - 6, bottom: ar.bottom + 6 });
  }
  const cb = S.el.chain && S.el.chain.classList.contains('has') ? S.el.chain.getBoundingClientRect() : null;
  if (cb && cb.width) bad.push({ left: cb.left - 6, right: cb.right + 6, top: cb.top - 6, bottom: cb.bottom + 6 });   // Kettenfeld nie verdecken
  const tb = { left: r.left - 4, right: r.right + 4, top: r.top - 4, bottom: r.bottom + 4 };                           // die Karte unter der Maus auch nicht
  const hit = (x, y) => bad.some(b => x < b.right && x + pw > b.left && y < b.bottom && y + ph > b.top);
  const hitT = (x, y) => !(t.closest && t.closest('.chainbox')) && x < tb.right && x + pw > tb.left && y < tb.bottom && y + ph > tb.top;
  const inHand = !!t.closest('.hand-me');
  const cy = r.top + r.height / 2 - ph / 2, cx = r.left + r.width / 2 - pw / 2;
  const C = inHand ? [[cx, r.top - ph - 14]] : [[r.right + 12, cy], [r.left - pw - 12, cy], [cx, r.top - ph - 10], [cx, r.bottom + 10]];
  let best = null;
    if (cb && cb.width) C.push([cb.left - pw - 14, cy]);
  C.forEach(c => { if (best) return; const x = clamp(c[0], M, Math.max(M, W - pw - M)), y = clamp(c[1], hh + M, Math.max(hh + M, H - ph - M)); if (!hit(x, y) && !hitT(x, y)) best = [x, y]; });
  if (!best) { let bd = 1e9; const ccx = r.left + r.width / 2, ccy = r.top + r.height / 2;   // freie Stelle mit kleinstem Abstand suchen
    for (let y = hh + M; y <= Math.max(hh + M, H - ph - M); y += 24) for (let x = M; x <= Math.max(M, W - pw - M); x += 24) { if (hit(x, y) || hitT(x, y)) continue; const dd = Math.hypot(x + pw / 2 - ccx, y + ph / 2 - ccy); if (dd < bd) { bd = dd; best = [x, y]; } } }
  if (!best) { // Fallback: oberhalb der gesperrten Zonen im freien Bereich
    const lim = bad.length ? Math.min.apply(null, bad.map(b => b.top)) : H; const x = clamp(r.right + 12 + pw > W ? r.left - pw - 12 : r.right + 12, M, Math.max(M, W - pw - M));
    best = [x, clamp(r.top + r.height / 2 - ph / 2, hh + M, Math.max(hh + M, lim - ph - M))];
  }
  el.style.left = best[0] + 'px'; el.style.top = best[1] + 'px';
}
// Langes Druecken (Touch) = Vorschau; Tippen bleibt auswaehlen/spielen
const LP = { t: null, x: 0, y: 0 };
function lpCancel() { clearTimeout(LP.t); LP.t = null; document.removeEventListener('pointermove', lpMove, true); document.removeEventListener('pointerup', lpEnd, true); document.removeEventListener('pointercancel', lpCancel, true); }
function lpMove(e) { if (Math.hypot(e.clientX - LP.x, e.clientY - LP.y) > 9) lpCancel(); }
function lpEnd() { const fired = S.lpFired && performance.now() - S.lpFired < 3000; lpCancel(); if (fired) { S.dragEnd = performance.now(); S.lpFired = 0; } }
function lpStart(e, el) {
  lpCancel(); LP.x = e.clientX; LP.y = e.clientY; S.lpFired = 0;
  LP.t = setTimeout(() => { LP.t = null; if (S.drag || (S.pd && S.pd.started)) return; S.lpFired = performance.now(); S.hoverEl = el; showPreview(el); pinPreview(); try { if (navigator.vibrate) navigator.vibrate(12); } catch (e2) { /* ignore */ } }, 420);
  document.addEventListener('pointermove', lpMove, true); document.addEventListener('pointerup', lpEnd, true); document.addEventListener('pointercancel', lpCancel, true);
}
/* ------------------------------------------------------------------ lobby */
function buildLobby() {
  const L = S.L; const el = clear(S.el.lobby);
  const decks = deckList();
  const nameIn = h('input', { type: 'text', class: 'txt', maxlength: 20, value: L.name, placeholder: T('Your name'), 'aria-label': T('Your name'),
    oninput: () => { L.name = nameIn.value; lsSet('rb.name', L.name); } });
  S.el.deckCards = {};
  const deckCard = d => {
    const todoN = deckTodo(d).length;
    const thumb = d.legend ? cardEl({ defId: d.legend, id: 'lg-' + d.id }, { size: 'thumb', noId: true, defOnly: true }) : null;
    const c = h('div', { class: 'deck-card' + (d.id === L.deck ? ' sel' : '') + (todoN ? ' todo' : ''), 'data-deck': d.id, role: 'button', tabindex: 0, title: (d.name || '') + (todoN ? ' – not playable yet: ' + todoN + ' card(s) not implemented' : ''), onclick: () => selectDeck(d.id),
      onkeydown: e => { if (e.key === 'Enter') selectDeck(d.id); } },
      thumb ? h('div', { class: 'deck-thumb' }, thumb) : null,
      h('div', { class: 'deck-info' },
        h('div', { class: 'deck-leg', title: d.desc || d.archetype || null }, shortName(d), h('small', null, d.custom ? ' · ' + legendName(d) : ' · ' + legendName(d).split(',').slice(1).join(',').trim())),
        h('div', { class: 'chips' }, (d.domains || []).map(domChip), todoN ? h('span', { class: 'todotag', title: todoN + ' card(s) of this deck are not implemented yet' }, 'not playable yet') : null, (d.banned && d.banned.length) || (d.custom && C_bannedIn(d).length) ? h('span', { class: 'todotag', 'data-role': 'banned-tag', title: 'Contains cards on the official ban list: ' + (d.banned || C_bannedIn(d)).join(', ') }, 'banned cards') : null, d.custom && deckSet(d) !== 'pg' ? h('span', { class: 'settag' }, SET_NAME[deckSet(d)]) : null),
        h('div', { class: 'deck-act' },
          h('button', { class: 'link', 'data-act': 'decklist', onclick: ev => { ev.stopPropagation(); openDeckModal(d.id); } }, T('Deck list')),
          d.custom ? h('button', { class: 'link', 'data-act': 'deck-export', onclick: ev => { ev.stopPropagation(); openExport(d.id); } }, T('Export')) : null,
          d.custom ? h('button', { class: 'link', 'data-act': 'deck-rename', onclick: ev => { ev.stopPropagation(); openRename(d.id); } }, T('Rename')) : null,
          d.custom ? h('button', { class: 'link del', 'data-act': 'deck-delete', onclick: ev => { ev.stopPropagation(); openDelete(d.id); } }, T('Delete')) : null)));
    S.el.deckCards[d.id] = c; return c;
  };
  const GROUPS = ['meta', 'pg', 'origins', 'spiritforged', 'unleashed', 'vendetta', 'radiance', 'custom'].map(k => [k, SET_NAME[k]]);
  const deckRow = h('div', { class: 'deck-groups' }, GROUPS.map(g => {
    const arr = decks.filter(d => deckGroup(d) === g[0]);
    if (!arr.length && g[0] !== 'custom') return null;
    return h('div', { class: 'deck-group', 'data-group': g[0] }, h('h3', null, g[1], h('small', null, ' (' + arr.length + ')')),
      arr.length ? h('div', { class: 'deck-row' }, arr.map(deckCard)) : h('p', { class: 'hint' }, T('No custom decks yet – paste a deck list above ("Import deck").')));
  }));
  const optList = (id, rnd) => [rnd ? h('option', { value: '__random', selected: id === '__random' }, T('Random deck')) : null].concat(GROUPS.map(g => {
    const arr = decks.filter(d => deckGroup(d) === g[0]); if (!arr.length) return null;
    return h('optgroup', { label: g[1] }, arr.map(d => h('option', { value: d.id, selected: d.id === id, disabled: deckTodo(d).length > 0 }, shortName(d) + ' (' + (d.domains || []).join(' / ') + ')' + (deckTodo(d).length ? ' – not playable yet' : ''))));
  }));
  const aiSel = h('select', { class: 'txt', 'data-role': 'ai-deck', onchange: () => { L.aiDeck = aiSel.value; } }, optList(L.aiDeck, true));
  const LEVELS = [['leicht', 'Easy', 'Plays quickly and makes mistakes.'], ['normal', 'Normal', 'A solid opponent.'], ['schwer', 'Hard', 'Plans its whole turn.'], ['expert', 'Expert', 'Plays each line out against your likely replies. Thinks longer.']];
  const levelDesc = () => T((LEVELS.find(l => l[0] === L.level) || LEVELS[1])[2]) + ' ' + T('No level peeks at your hidden cards.');
  const levelHint = h('p', { class: 'hint', 'data-role': 'level-desc' }, levelDesc());
  const levelBtns = LEVELS.map(([lv, name]) => h('button', { class: 'seg' + (L.level === lv ? ' on' : ''), 'data-level': lv, onclick: () => { L.level = lv; lsSet('rb.level', lv); levelBtns.forEach(b => b.classList.toggle('on', b.getAttribute('data-level') === lv)); levelHint.textContent = levelDesc(); } }, T(name)));
  const name2 = h('input', { type: 'text', class: 'txt', maxlength: 20, value: L.name2, 'aria-label': T('Name of player 2'), oninput: () => { L.name2 = name2.value; } });
  const hotSel = h('select', { class: 'txt', onchange: () => { L.deck2 = hotSel.value; } }, optList(L.deck2, false));
  const teamModes = teamLobby(optList);
  S.el.lobbyErr = h('div', { class: 'err', role: 'alert' });
  S.el.online = h('div', { class: 'online-body' });
  el.append(h('div', { class: 'lobby-in' },
    h('header', { class: 'lobby-head' },
      h('div', null, h('h1', null, 'Riftbound Arena'), h('p', { class: 'note' }, T('Unofficial fan project, not endorsed by Riot Games'))),
      h('div', { class: 'headright' },
        h('label', { class: 'namebox' }, h('span', null, T('Your name')), nameIn),
        h('div', { class: 'lobby-ctl' }, soundCtl(), gearBtn()),
        h('label', { class: 'imgtoggle', title: T('Load card images from the web (turn off for offline play)') },
          h('input', { type: 'checkbox', 'data-act': 'toggle-images', checked: S.useImages, onchange: ev => { S.useImages = !!ev.target.checked; lsSet('rb.images', S.useImages ? '1' : '0'); buildLobby(); } }), h('span', null, T('Load card images'))),
        h('label', { class: 'imgtoggle', title: T('Skip dice and battlefield choice: random battlefields and random first player') },
          h('input', { type: 'checkbox', 'data-act': 'toggle-quick', checked: S.quick, onchange: ev => { S.quick = !!ev.target.checked; lsSet('rb.quick', S.quick ? '1' : '0'); } }), h('span', null, T('Quick start'))))),
    h('section', { class: 'lobby-sec' }, h('div', { class: 'sec-head' }, h('h2', null, T('1 · Choose your deck')), h('button', { class: 'btn sm', 'data-act': 'deck-import', onclick: () => openImport() }, T('Import deck'))), deckRow),
    h('section', { class: 'lobby-sec modes' },
      h('div', { class: 'mode online' },
        h('h2', null, T('2 · Versus a friend (online)')),
        h('p', { class: 'hint' }, T('A public relay only introduces the two devices; the game itself runs directly between them.')),
        S.el.online),
      h('div', { class: 'side-modes' },
        h('div', { class: 'mode' },
          h('h2', null, T('Versus AI')),
          h('label', { class: 'f' }, h('span', null, T('Opponent deck')), aiSel),
          h('div', { class: 'f' }, h('span', null, T('Level')), h('div', { class: 'segs' }, levelBtns)),
          levelHint,
          h('div', { class: 'f' }, h('span', null, T('Opponent speed')), h('div', { class: 'segs' }, tempoSegs())),
          h('button', { class: 'btn primary', 'data-act': 'start-ai', onclick: startAI }, T('Start game'))),
        h('div', { class: 'mode' },
          h('h2', null, T('Two players on one PC')),
          h('label', { class: 'f' }, h('span', null, T('Name of player 2')), name2),
          h('label', { class: 'f' }, h('span', null, T('Deck of player 2')), hotSel),
          h('button', { class: 'btn', 'data-act': 'start-hot', onclick: startHot }, T('Start game'))))),
    teamModes,
    S.el.lobbyErr,
    h('footer', { class: 'lobby-foot' }, T('Card images © Riot Games – unofficial fan project, not endorsed by Riot Games.'))));
  renderOnline();
}
function selectDeck(id) {
  const dk = deckById(id); if (dk && deckTodo(dk).length) { toast(T('This deck is not playable yet (it contains unimplemented cards).'), 'info'); return; }
  S.L.deck = id; lsSet('rb.deck', id);
  for (const k in S.el.deckCards) S.el.deckCards[k].classList.toggle('sel', k === id);
}
function myName() { return (S.L.name || '').trim() || 'Player'; }
function lobbyError(t) { S.el.lobbyErr.textContent = t || ''; }
function curveBars(counts) { // Energiekurve 0..7+
  const arr = []; for (let i = 0; i < 8; i++) arr.push(0);
  Object.keys(counts).forEach(k => { const e = ci(k).energy; if (typeKey(ci(k).type) === 'unit' || typeKey(ci(k).type) === 'spell' || typeKey(ci(k).type) === 'gear') arr[Math.min(7, e || 0)] += counts[k]; });
  const mx = Math.max.apply(null, arr.concat([1]));
  return h('div', { class: 'curve', title: 'Energy curve' }, arr.map((n, i) => h('div', { class: 'cv-col' }, h('span', { class: 'cv-n' }, n || ''), h('i', { style: { height: Math.round(n / mx * 100) + '%' } }), h('b', null, i === 7 ? '7+' : i))));
}
function deckBody(body, d) {
  const groups = { Units: [], Spells: [], Gear: [], Other: [] }; let total = 0; const counts = {};
  (d.main || []).forEach(m => {
    const inf = ci(m.defId); total += m.qty; counts[m.defId] = m.qty; const tk = typeKey(inf.type);
    groups[tk === 'unit' ? 'Units' : tk === 'spell' ? 'Spells' : (tk === 'gear' || tk === 'equipment') ? 'Gear' : 'Other'].push({ m, inf });
  });
  const tile = (defId, qty, extra) => h('div', { class: 'dl-tile' + (extra ? ' ' + extra : '') + (ci(defId).todo ? ' todo' : ''), 'data-def-id': defId, title: ci(defId).todo ? ci(defId).name + ' – not playable yet' : '' }, cardEl({ defId, id: 'dl-' + defId }, { size: 'dlg', noId: true, defOnly: true }), qty > 1 ? h('span', { class: 'dl-qty' }, '×' + qty) : null, ci(defId).todo ? h('span', { class: 'dl-todo' }, 'not playable yet') : null);
  const runes = d.runes && typeof d.runes === 'object' ? Object.keys(d.runes).filter(k => d.runes[k] > 0).map(k => h('span', { class: 'dchip', style: { '--dc': domColor(k) } }, domIcon(k, 12), ' ' + d.runes[k])) : [];
  body.append(
    h('div', { class: 'dl-top' },
      h('div', { class: 'dl-special' }, d.legend ? tile(d.legend, 1, 'legend') : null, d.champion ? tile(d.champion, 1) : null, (d.battlefields || []).map(b => tile(b, 1, 'bfl'))),
      h('div', { class: 'dl-meta' },
        h('div', null, h('b', null, 'Legend: '), legendName(d)), h('div', null, h('b', null, 'Chosen Champion: '), d.champion ? ci(d.champion).name : ''),
        h('div', null, h('b', null, 'Battlefields: '), (d.battlefields || []).map(b => ci(b).name).join(' · ')),
        runes.length ? h('div', { class: 'chips' }, h('b', null, 'Runes: '), runes) : null,
        h('div', { class: 'chips' }, (d.domains || []).map(domChip)), curveBars(counts))),
    ...Object.keys(groups).filter(k => groups[k].length).map(k => {
      const arr = groups[k].sort((a, b) => (a.inf.energy || 0) - (b.inf.energy || 0) || a.inf.name.localeCompare(b.inf.name));
      return h('div', { class: 'dl-grp' }, h('h4', null, k + ' (' + arr.reduce((n, x) => n + x.m.qty, 0) + ')'), h('div', { class: 'dl-grid' }, arr.map(x => tile(x.m.defId, x.m.qty))));
    }),
    h('div', { class: 'dl-total' }, 'Main deck: ' + total + ' cards'));
}
function openDeckModal(id) {
  const d = deckById(id); if (!d) return;
  openModal({ title: shortName(d) + (d.name && !d.custom ? ' – ' + d.name.split('–').slice(1).join('–').trim() : ''), wide: true, render: body => deckBody(body, d) });
}
function copyBlockEl(label, text) {
  const ta = h('textarea', { class: 'code', readOnly: true, rows: 12, 'data-role': 'deck-export-text' }, text); ta.value = text;
  const b = h('button', { class: 'btn', 'data-act': 'copy', onclick: () => copyText(text, ta, b) }, T('Copy'));
  return h('div', { class: 'blk' }, h('label', null, label), ta, b);
}
function openExport(id) { const d = deckById(id); if (!d) return; openModal({ title: 'Export deck – ' + shortName(d), render: body => body.append(copyBlockEl('Deck list text (to share or re-import)', deckToText(d))) }); }
function openRename(id) {
  const d = deckById(id); if (!d) return;
  openModal({ title: 'Rename deck', render: body => {
    const inp = h('input', { type: 'text', class: 'txt', maxlength: 40, value: d.name || '', 'data-role': 'deck-name' });
    const go = () => { const n = inp.value.trim(); if (!n) return; d.name = n; saveCustom(); closeModal(); buildLobby(); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    body.append(h('div', { class: 'blk' }, inp, h('button', { class: 'btn primary', 'data-act': 'rename-ok', onclick: go }, T('Save'))));
  } });
}
function openDelete(id) {
  const d = deckById(id); if (!d) return;
  openModal({ title: 'Delete deck?', render: body => body.append(h('p', null, '"' + (d.name || shortName(d)) + '" will be deleted permanently.'),
    h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', 'data-act': 'delete-ok', onclick: () => { S.custom = S.custom.filter(x => x.id !== id); saveCustom(); if (S.L.deck === id) selectDeck(deckList()[0].id); if (S.L.aiDeck === id) S.L.aiDeck = '__random'; closeModal(); buildLobby(); } }, T('Delete')), h('button', { class: 'btn', onclick: closeModal }, 'Cancel'))) });
}
// Deck-Import: Text einfuegen -> pruefen -> speichern
function importCheck(text) {
  const C = RB.Cards; const r = C.parseDeckText(text); const deck = r.deck;
  const unknown = r.errors.filter(e => /^Unbekannte Karte/.test(e)), todo = r.errors.filter(e => /noch nicht umgesetzt/.test(e)), other = r.errors.filter(e => unknown.indexOf(e) < 0 && todo.indexOf(e) < 0);
  let v = { ok: false, errors: [], counts: {} };
  if (deck.legend) { try { v = C.validateDeck(deck); } catch (e) { v = { ok: false, errors: [errText(e)], counts: {} }; } }
  const ok = v.ok && !other.length;
  return { deck, unknown, todo, other, validation: v, ok };
}
function openImport() {
  openModal({ title: T('Import deck'), wide: true, render: body => {
    const ta = h('textarea', { class: 'code deck-in', rows: 10, 'data-role': 'deck-text', placeholder: 'Paste deck list text here, e.g.\nLegend:\n1 Volibear, Relentless Storm\nMainDeck:\n3 Pit Rookie\n…\nBattlefields:\n1 Navori Fighting Pit\nRunes:\n6 Fury Rune' });
    const res = h('div', { class: 'imp-res', 'data-role': 'deck-result' });
    let T = null;
    const check = () => {
      clear(res); const txt = ta.value.trim(); if (!txt) { res.append(h('p', { class: 'hint' }, 'Paste a deck list (legend, main deck, battlefields, runes) – formats like "3 Gust", "3x Gust" or "Gust x3" are recognized.')); return; }
      const R = importCheck(txt), d = R.deck, V = R.validation; let total = 0; (d.main || []).forEach(m => { total += m.qty; });
      const list = (cls, title, arr) => arr.length ? h('div', { class: 'imp-box ' + cls, 'data-role': 'imp-' + cls }, h('b', null, title), h('ul', null, arr.map(e => h('li', null, e)))) : null;
      const rn = Object.keys(d.runes || {}).reduce((n, k) => n + d.runes[k], 0);
      res.append(...[
        h('div', { class: 'imp-sum' }, h('span', null, 'Legend: ', h('b', null, d.legend ? ci(d.legend).name : '–')), h('span', null, 'Champion: ', h('b', null, d.champion ? ci(d.champion).name : '–')),
          h('span', null, 'Main deck: ', h('b', null, total + '/40')), h('span', null, 'Runes: ', h('b', null, rn + '/12')), h('span', null, 'Battlefields: ', h('b', null, (d.battlefields || []).length + '/3'))),
        h('div', { class: 'dl-grid imp-grid' }, (d.main || []).map(m => h('div', { class: 'dl-tile', 'data-def-id': m.defId }, cardEl({ defId: m.defId, id: 'im-' + m.defId }, { size: 'dlg', noId: true, defOnly: true }), m.qty > 1 ? h('span', { class: 'dl-qty' }, '×' + m.qty) : null))),
        list('unknown', 'Unknown cards (ignored)', R.unknown.map(e => e.replace(/^Unbekannte Karte:\s*/, ''))),
        list('todo', 'Cards not implemented yet', R.todo.map(e => e.replace(/^Karte noch nicht umgesetzt:\s*/, ''))),
        list('warn', 'Warning: cards on the official ban list (Standard, as of ' + (RB.Cards.BANNED_ASOF || '') + ')', C_bannedIn(d)),
        list('err', 'Rules check', R.other.concat(V.errors.filter(e => !/noch nicht implementiert/.test(e) && !/^Unbekannte Karte im Hauptdeck/.test(e))).filter((e, i, a) => a.indexOf(e) === i)),
        R.ok ? h('div', { class: 'imp-ok' }, '✔ The deck is valid and ready to play.') : h('div', { class: 'imp-bad' }, 'The deck is not playable yet.')].filter(Boolean));
      if (R.ok) {
        const nm = h('input', { type: 'text', class: 'txt', maxlength: 40, value: d.name || (ci(d.legend).name.split(',')[0] + ' – custom deck'), 'data-role': 'deck-name' });
        res.append(h('div', { class: 'imp-save' }, h('label', null, 'Name'), nm, h('button', { class: 'btn primary', 'data-act': 'import-save', onclick: () => {
          const id = 'custom_' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36);
          const dk = { id, name: nm.value.trim() || T('My deck'), custom: true, legend: d.legend, champion: d.champion, domains: ci(d.legend).domains.slice(), runes: Object.assign({}, d.runes), battlefields: d.battlefields.slice(), main: d.main.map(m => ({ defId: m.defId, qty: m.qty })) };
          S.custom.push(dk); saveCustom(); S.L.deck = id; lsSet('rb.deck', id); closeModal(); buildLobby();
        } }, 'Save & select')));
      }
    };
    ta.addEventListener('input', () => { clearTimeout(T); T = setTimeout(check, 150); });
    body.append(h('div', { class: 'blk' }, h('label', null, 'Decklisten-Text'), ta, h('button', { class: 'btn', 'data-act': 'import-check', onclick: check }, 'Check')), res);
    check();
  } });
}
function errText(e) { return (e && e.message) ? e.message : String(e || 'Unknown error'); }
function resetOnline(keepRole) {
  const L = S.L;
  clearInterval(L.tick); L.tick = null;
  if (L.sess) { try { L.sess.destroy(); } catch (e) { /* ignore */ } }
  if (S.session === L.sess) S.session = null;
  try { if (RB.Net && RB.Net.forget) RB.Net.forget(); } catch (e) { /* ignore */ }
  L.sess = null; L.step = 0; L.code = ''; L.answer = ''; L.err = ''; L.busy = false; L.input = ''; L.status = ''; L.way = 'room'; L.progress = ''; L.dead = false; L.t0 = 0;
  if (!keepRole) L.role = null;
  netBar('');
}
/* Online-Lobby: zwei Wege - "Raum-Code" (6 Zeichen, Vermittlung ueber oeffentlichen PeerJS-Server) und manueller Code-Austausch (ohne Server) */
function netBar(text) {
  let b = document.getElementById('rb-netbar');
  if (!text) { if (b) b.style.display = 'none'; return; }
  if (!b) { b = h('div', { id: 'rb-netbar', role: 'status', 'data-role': 'netbar', style: { position: 'fixed', top: '0', left: '50%', transform: 'translateX(-50%)', zIndex: '9999', background: '#7a4b00', color: '#fff', padding: '6px 16px', borderRadius: '0 0 10px 10px', font: '600 13px system-ui, sans-serif', boxShadow: '0 2px 10px rgba(0,0,0,.5)', maxWidth: '92vw', textAlign: 'center' } }); document.body.appendChild(b); }
  b.textContent = text; b.style.display = '';
}
function shareText(text) { try { return Promise.resolve(navigator.share({ title: 'Riftbound Arena', text })).catch(() => {}); } catch (e) { return Promise.resolve(); } }
function canShare() { try { return typeof navigator !== 'undefined' && typeof navigator.share === 'function'; } catch (e) { return false; } }
function pasteInto(ta, st) {
  const hint = () => { ta.focus(); toast('Please long-press the field and choose "Paste" (on a computer: Ctrl+V).', ''); };
  try {
    if (navigator.clipboard && navigator.clipboard.readText) { navigator.clipboard.readText().then(t => { if (t && t.trim()) { ta.value = t.trim(); st.input = ta.value; toast('Pasted.', 'ok'); } else hint(); }, hint); return; }
  } catch (e) { /* fallthrough */ }
  hint();
}
function codeCopyBlock(label, code, shareMsg) {
  const ta = h('textarea', { class: 'code', readOnly: true, rows: 4, 'data-role': 'code-out', onclick: () => ta.select() }, code);
  ta.value = code;
  const b = h('button', { class: 'btn', 'data-act': 'copy', onclick: () => copyText(code, ta, b) }, T('Copy'));
  const row = [b];
  if (canShare()) row.push(h('button', { class: 'btn', 'data-act': 'share', onclick: () => shareText(shareMsg || code) }, 'Share …'));
  return h('div', { class: 'blk' }, h('label', null, label), ta, h('div', { class: 'btnrow' }, row));
}
function codePasteBlock(label, btnLabel, st, busy, action) {
  const ta = h('textarea', { class: 'code', rows: 4, 'data-role': 'code-in', placeholder: 'Paste code here…', oninput: () => { st.input = ta.value; } }, '');
  ta.value = st.input || '';
  const go = h('button', { class: 'btn primary', 'data-act': 'connect', disabled: busy, onclick: () => action(ta.value) }, btnLabel);
  const pb = h('button', { class: 'btn', 'data-act': 'paste', onclick: () => pasteInto(ta, st) }, 'Paste');
  return h('div', { class: 'blk' }, h('label', null, label), ta, h('div', { class: 'btnrow' }, pb, go));
}
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function netStatusLine(L, dflt) { return h('div', { class: 'busy', 'data-role': 'net-status' }, h('span', { class: 'spin' }), h('span', { 'data-role': 'net-text' }, L.progress || dflt), L.t0 ? h('small', { 'data-role': 'elapsed', style: { color: 'var(--dim)', marginLeft: '6px' } }, '(' + mmss(Date.now() - L.t0) + ')') : null); }
function startTick() {
  const L = S.L; clearInterval(L.tick); L.t0 = Date.now();
  L.tick = setInterval(() => { const e = document.querySelector('[data-role=elapsed]'); if (e) e.textContent = '(' + mmss(Date.now() - L.t0) + ')'; }, 1000);
}
function hookPeer(sess) {
  const p = sess.peer; if (!p || p._ui) return; p._ui = 1;
  const L = S.L;
  p.onProgress = t => {
    L.progress = t; if (S.session !== sess) return;
    document.querySelectorAll('[data-role=net-text]').forEach(e => { e.textContent = t; });
    if (S.inGame && sess.status === 'reconnecting') syncOverlays();
  };
  p.onState = st => { if (S.session !== sess) return; if (S.inGame) netBar(st === 'reconnecting' ? 'Connection lost – reconnecting automatically …' : ''); };
}
function announceOpponent(sess) {
  setTimeout(() => {
    if (S.session !== sess) return;
    const v = sess.view; if (!v || !v.players) return;
    const me = typeof v.me === 'number' ? v.me : 0, op = v.players[1 - me]; if (!op) return;
    let lg = ''; try { const d = sess.decks && sess.decks[1 - me]; lg = d && d.legend ? d.legend : (op.legend && op.legend.defId ? ci(op.legend.defId).name : ''); } catch (e) { lg = ''; }
    toast('Connected to ' + (op.name || 'Opponent') + (lg ? ' – Legend: ' + lg : ''), 'ok');
  }, 700);
}
function renderOnline() {
  const L = S.L, el = clear(S.el.online);
  const host = L.role === 'host', guest = L.role === 'guest', room = L.way !== 'manual';
  const stepsHost = room ? ['Open room', 'Share room code', 'Wait for your friend'] : ['Create invitation code', 'Send code to your friend', 'Paste reply code'];
  const stepsGuest = room ? ['Enter room code', 'Connect', 'Game starts'] : ['Paste invitation code', 'Send reply code back', 'Wait for the host'];
  if (!L.role) {
    let sv = null; try { sv = RB.Session.getSavedHostGame && RB.Session.getSavedHostGame(); } catch (e) { sv = null; }
    if (sv) {
      const guestName = (sv.names && sv.names[1]) || 'Guest';
      el.append(h('div', { class: 'resume-card', 'data-role': 'resume-card' },
        h('b', null, 'Resume interrupted online game'),
        h('span', null, '(vs ' + guestName + ', turn ' + sv.turn + ', ' + (sv.points ? sv.points[0] + ':' + sv.points[1] : '–') + ')'),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn primary', 'data-act': 'resume', onclick: () => startHost(true) }, T('Resume')),
          h('button', { class: 'btn', 'data-act': 'discard', onclick: () => { try { RB.Session.clearSavedHostGame(); } catch (e) { /* ignore */ } renderOnline(); } }, T('Discard')))));
    }
    el.append(h('ul', { class: 'howto' },
      h('li', null, 'Easiest way: a 6-character room code (e.g. K7M2QX) – your friend just types it in.'),
      h('li', null, 'The game runs directly from browser to browser; only the connection setup briefly uses a public matchmaking server.'),
      h('li', null, 'Does not work (server blocked)? Then there is manual code exchange without any server.')));
    el.append(h('div', { class: 'big-btns' },
      h('button', { class: 'btn primary big', 'data-act': 'host', onclick: () => startHost() }, h('b', null, 'Create game'), h('small', null, 'You get a room code')),
      h('button', { class: 'btn big', 'data-act': 'guest', onclick: () => startGuest() }, h('b', null, 'Join game'), h('small', null, 'You have a room code'))));
    return;
  }
  const steps = host ? stepsHost : stepsGuest;
  el.append(h('ol', { class: 'steps' }, steps.map((s, i) => h('li', { class: i < L.step ? 'done' : i === L.step ? 'now' : '' }, h('i', null, i + 1), s))));
  const st = L;   // Eingabespeicher fuer die Einfuegefelder (L.input)
  if (host && room) {
    if (L.step === 0 && !L.dead) el.append(h('div', { class: 'busy' }, h('span', { class: 'spin' }), L.progress || 'Opening room…'));
    if (L.step >= 1 && !L.dead) {
      el.append(h('div', { class: 'blk' }, h('label', null, 'Your room code – send it to your friend or read it out'),
        h('div', { class: 'roomcode', 'data-role': 'room-code', style: { font: '700 38px/1.1 ui-monospace, Consolas, monospace', letterSpacing: '.18em', color: 'var(--gold)', background: '#07111f', border: '1px solid #2d4262', borderRadius: '10px', padding: '10px 16px', userSelect: 'all' } }, L.code),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', 'data-act': 'copy', onclick: ev => copyText(L.code, null, ev.currentTarget) }, T('Copy')),
          canShare() ? h('button', { class: 'btn', 'data-act': 'share', onclick: () => shareText('Play Riftbound Arena with me! Room code: ' + L.code + ' (Online → Join game)' + (/^https?:/.test(location.href) ? '\n' + location.href.split('#')[0] : '')) }, 'Share …') : null)));
      el.append(netStatusLine(L, 'Waiting for the other player …'));
      el.append(h('p', { class: 'hint', style: { color: 'var(--dim)', fontSize: '12px', margin: '4px 0' } }, 'Please keep this page open. You can wait as long as you like.'));
    }
  } else if (host) {
    if (L.step === 0 && !L.dead) el.append(h('div', { class: 'busy' }, h('span', { class: 'spin' }), 'Creating invitation…'));
    if (L.step >= 1) el.append(codeCopyBlock('1. Invitation code – send to your friend', L.code, 'Riftbound Arena – invitation code:\n' + L.code));
    if (L.step === 1) {
      el.append(netStatusLine(L, 'Waiting for reply code …'));
      el.append(codePasteBlock('2. Paste your friend\'s reply code (no time limit – keep this page open)', T('Connect'), st, L.busy, doAcceptAnswer));
    }
    if (L.step === 2) el.append(netStatusLine(L, 'Connecting… the game starts shortly.'));
  } else if (room) {
    if (L.step === 0 && !L.dead) {
      const inp = h('input', { type: 'text', class: 'txt', 'data-role': 'room-in', maxlength: 14, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', placeholder: 'K7M2QX', value: L.input || '',
        style: { font: '700 30px/1.2 ui-monospace, Consolas, monospace', letterSpacing: '.16em', textTransform: 'uppercase', textAlign: 'center', width: '100%', maxWidth: '320px' },
        oninput: () => { L.input = inp.value; }, onkeydown: ev => { if (ev.key === 'Enter') doJoinRoom(inp.value); } });
      el.append(h('div', { class: 'blk' }, h('label', null, 'Enter your friend\'s room code'), inp,
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', 'data-act': 'paste', onclick: () => pasteInto(inp, L) }, 'Paste'),
          h('button', { class: 'btn primary', 'data-act': 'connect', disabled: L.busy, onclick: () => doJoinRoom(inp.value) }, T('Join')))));
    }
    if (L.step >= 1 && !L.dead) el.append(netStatusLine(L, 'Connecting …'));
  } else {
    if (L.step === 0 && !L.dead) el.append(codePasteBlock('1. Paste your friend\'s invitation code', 'Continue', st, L.busy, doAcceptInvite));
    if (L.step >= 1) el.append(codeCopyBlock('2. Reply code – send back to the host', L.answer, 'Riftbound Arena – reply code:\n' + L.answer));
    if (L.step >= 1 && !L.dead) el.append(netStatusLine(L, 'Waiting for the host to paste the reply code …'));
  }
  if (L.busy && L.step === 0 && guest && !room) el.append(h('div', { class: 'busy' }, h('span', { class: 'spin' }), 'Checking code…'));
  if (L.err) el.append(h('div', { class: 'err', role: 'alert', 'data-role': 'online-err' }, L.err));
  if (L.dead) el.append(h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', 'data-act': 'retry', onclick: () => (host ? startHost(false, L.way) : startGuest(L.way)) }, 'Try again')));
  const other = room ? 'manual' : 'room';
  el.append(h('div', { class: 'btnrow' },
    h('button', { class: 'link', 'data-act': 'switch-way', onclick: () => (host ? startHost(false, other) : startGuest(other)) }, room ? (host ? 'Not working? Exchange codes manually (no server)' : 'I have a long invitation code') : 'Use a room code instead (easier)'),
    h('button', { class: 'link backlink', 'data-act': 'online-cancel', onclick: () => { resetOnline(); renderOnline(); } }, '← Cancel / back')));
}
function copyText(text, ta, btn) {
  const done = ok => { btn.textContent = ok ? 'Copied ✓' : 'Please copy manually'; setTimeout(() => { btn.textContent = T('Copy'); }, 2200); };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), () => fallback()); return; }
  } catch (e) { /* fallthrough */ }
  fallback();
  function fallback() {
    try {
      let t = ta; if (!t) { t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); }
      t.focus(); t.select(); const ok = document.execCommand('copy'); if (!ta) t.remove(); done(ok);
    } catch (e) { done(false); }
  }
}
function wireOnline(sess) {
  const L = S.L; L.sess = sess; attach(sess, false); hookPeer(sess);
  let greeted = false;
  sess.onStatus = (st, info) => {
    if (S.session !== sess) return;
    L.status = st; hookPeer(sess);
    if (st === 'disconnected') { const ft = sess.peer && sess.peer.failText; if (ft) info = Object.assign({}, info, { text: ft }); }
    if (st === 'disconnected' && !S.inGame) { L.err = 'Connection lost' + (info ? ': ' + (info.text || info.reason || info) : '') + '.'; L.busy = false; L.dead = true; clearInterval(L.tick); renderOnline(); }
    if (st === 'playing' && !greeted) { greeted = true; announceOpponent(sess); }
    if (st === 'playing') netBar('');
    onStatus(st, info);
  };
}
async function startHost(resume, way) {
  const L = S.L; lobbyError(''); resetOnline(); L.role = 'host'; L.step = 0; L.way = way === 'manual' ? 'manual' : 'room'; renderOnline();
  let sess = null;
  try {
    sess = resume === true && RB.Session.resumeHost ? RB.Session.resumeHost({ myName: myName() }) : RB.Session.createHost({ myName: myName(), myDeck: deckArg(L.deck), quickStart: S.quick, confirmAlways: S.confirm, manualPay: !S.autoPay, goldPay: S.goldPay, goldPay: S.goldPay }); wireOnline(sess);
    if (L.way === 'room' && !(sess.peer && sess.peer.openRoom)) L.way = 'manual';
    if (L.way === 'room') { L.code = await sess.peer.openRoom(resume === true ? lsGet('rb.room', '') : ''); lsSet('rb.room', L.code); }
    else L.code = await sess.createInvite();
    if (S.L.sess !== sess) return;
    L.step = 1; startTick();
  } catch (e) { if (S.L.sess !== sess) return; L.err = errText(e); L.step = 0; L.dead = true; }
  renderOnline();
}
async function startGuest(way) {
  const L = S.L, keep = L.err; lobbyError(''); resetOnline(); L.role = 'guest'; L.step = 0; L.way = way === 'manual' ? 'manual' : 'room'; void keep;
  try { const sess = RB.Session.createGuest({ myName: myName(), myDeck: deckArg(L.deck), confirmAlways: S.confirm, manualPay: !S.autoPay, goldPay: S.goldPay, goldPay: S.goldPay }); wireOnline(sess); if (L.way === 'room' && !(sess.peer && sess.peer.joinRoom)) L.way = 'manual'; } catch (e) { L.err = errText(e); L.dead = true; }
  renderOnline();
}
async function doJoinRoom(code) {
  const L = S.L; L.err = ''; L.busy = true; L.input = code; renderOnline();
  const sess = L.sess;
  try { await sess.peer.joinRoom(code); if (S.L.sess !== sess) return; L.busy = false; L.step = 1; startTick(); }
  catch (e) {
    if (S.L.sess !== sess) return;
    L.busy = false; const msg = errText(e), p = sess.peer;
    if (p && p.state !== 'new') { await startGuest('room'); L.input = code; }     // Peer ist nach einem Netzfehler beendet: frische Sitzung vorbereiten
    L.err = msg; L.step = 0;
  }
  renderOnline();
}
async function doAcceptAnswer(code) {
  const L = S.L; L.err = ''; L.busy = true; L.input = code; renderOnline();
  try { await L.sess.acceptAnswer(code); L.busy = false; L.step = 2; L.input = ''; } catch (e) { L.busy = false; L.err = errText(e); L.step = 1; }
  renderOnline();
}
async function doAcceptInvite(code) {
  const L = S.L; L.err = ''; L.busy = true; L.input = code; renderOnline();
  try { L.answer = await L.sess.acceptInvite(code); L.busy = false; L.step = 1; startTick(); } catch (e) { L.busy = false; L.err = errText(e); L.step = 0; }
  renderOnline();
}
function setTempo(t) {
  if (!TEMPO[t]) return; S.tempo = t; lsSet('rb.tempo', t);
  if (S.session && S.session.mode === 'ai') S.session.aiDelay = tempoMs();
  document.querySelectorAll('[data-tempo]').forEach(b => b.classList.toggle('on', b.getAttribute('data-tempo') === t));
}
function tempoSegs() { return Object.keys(TEMPO).map(t => h('button', { class: 'seg' + (S.tempo === t ? ' on' : ''), 'data-tempo': t, title: TEMPO[t] + ' ms per opponent action', onclick: () => setTempo(t) }, TEMPO_DE[t])); }
function aiDeckId() { const L = S.L; if (L.aiDeck && L.aiDeck !== '__random' && deckById(L.aiDeck) && !deckTodo(deckById(L.aiDeck)).length) return L.aiDeck; const all = deckList().filter(d => !deckTodo(d).length); return all[Math.floor(Math.random() * all.length)].id; }
function startAI() {
  lobbyError(''); const L = S.L;
  try { const s = RB.Session.createAI({ myName: myName(), myDeck: deckArg(L.deck), aiDeck: deckArg(aiDeckId()), aiLevel: L.level, aiDelay: tempoMs(), quickStart: S.quick, confirmAlways: S.confirm, manualPay: !S.autoPay, goldPay: S.goldPay, goldPay: S.goldPay }); attach(s, true); } catch (e) { lobbyError(errText(e)); }
}
function startHot() {
  lobbyError(''); const L = S.L; const n2 = (L.name2 || '').trim() || 'Player 2';
  try { const s = RB.Session.createHotseat({ names: [myName(), n2], decks: [deckArg(L.deck), deckArg(L.deck2)] }); attach(s, true); } catch (e) { lobbyError(errText(e)); }
}

/* ---- 2 vs 2 (official "Magma Chamber"): you + AI ally vs 2 AI, or four players on one device ---- */
function teamLobby(optList) {
  const L = S.L; L.t2 = L.t2 || { ai: ['__random', '__random', '__random'], hot: ['__random', '__random', '__random'], names: ['', '', ''] };
  const pick = (arr, i, label) => { const sel = h('select', { class: 'txt', 'data-role': 'team-deck', 'aria-label': label, onchange: () => { arr[i] = sel.value; } }, optList(arr[i], true)); return h('label', { class: 'f' }, h('span', null, label), sel); };
  const seat = (i, team) => { const nm = h('input', { type: 'text', class: 'txt', maxlength: 20, value: L.t2.names[i], placeholder: 'Player ' + (i + 2), 'aria-label': 'Name of player ' + (i + 2), oninput: () => { L.t2.names[i] = nm.value; } });
    return h('div', { class: 't2-lseat team-' + team }, h('b', null, 'Player ' + (i + 2) + ' · Team ' + team), nm, pick(L.t2.hot, i, 'Deck')); };
  return h('section', { class: 'lobby-sec modes t2-modes' },
    h('div', { class: 'mode' },
      h('h2', null, '2 vs 2 · You + AI ally vs 2 AI'),
      h('p', { class: 'hint' }, 'Official 2v2: teams share 11 points, 3 battlefields, turns alternate between the teams. Level and speed are taken from "Versus AI".'),
      pick(L.t2.ai, 1, 'Deck of your ally'), pick(L.t2.ai, 0, 'Deck of opponent 1'), pick(L.t2.ai, 2, 'Deck of opponent 2'),
      h('button', { class: 'btn primary', 'data-act': 'start-2v2', onclick: startTeamAI }, T('Start game'))),
    h('div', { class: 'mode' },
      h('h2', null, '2 vs 2 · Four players on one device'),
      h('p', { class: 'hint' }, 'You are player 1 (Team A). Teammates may not share a Legend or a battlefield. Hand the device over when asked.'),
      h('div', { class: 't2-lseats' }, seat(0, 'B'), seat(1, 'A'), seat(2, 'B')),
      h('button', { class: 'btn', 'data-act': 'start-2v2-hot', onclick: startTeamHot }, T('Start game'))));
}
// Fill random seats with decks that are legal together (CR 491: no shared Legend / battlefields between teammates, 2v2 ban list)
function teamDecks(ids) {
  const all = deckList().filter(d => !deckTodo(d).length);
  let out = null, errs = [];
  for (let t = 0; t < 300; t++) {
    out = ids.map(id => id !== '__random' && deckById(id) && !deckTodo(deckById(id)).length ? id : all[Math.floor(Math.random() * all.length)].id);
    errs = RB.Engine.teamDeckErrors(out.map(deckById));
    if (!errs.length) return out;
  }
  throw new Error('These decks cannot play 2v2 together: ' + errs.join(' '));
}
function startTeamAI() {
  lobbyError(''); const L = S.L, a = L.t2.ai;
  try { const d = teamDecks([L.deck, a[0], a[1], a[2]]).map(deckArg);
    const s = RB.Session.createAI({ team: true, myName: myName(), myDeck: d[0], aiDecks: d.slice(1), aiLevel: L.level, aiDelay: tempoMs(), quickStart: S.quick, confirmAlways: S.confirm, manualPay: !S.autoPay, goldPay: S.goldPay }); attach(s, true); } catch (e) { lobbyError(errText(e)); }
}
function startTeamHot() {
  lobbyError(''); const L = S.L;
  try { const d = teamDecks([L.deck].concat(L.t2.hot)).map(deckArg);
    const s = RB.Session.createHotseat({ team: true, names: [myName()].concat(L.t2.names.map(n => n.trim())), decks: d, quickStart: S.quick }); attach(s, true); } catch (e) { lobbyError(errText(e)); }
}

/* ------------------------------------------------------------------ session wiring */
function attach(session, enterNow) {
  S.session = session;
  session.onUpdate = view => { if (S.session !== session) return; onView(view || session.view); };
  session.onError = txt => { if (S.session === session) { S.mineExpect = 0; sfx('error'); toast(txt || 'Action rejected', 'err'); dropFail(); } };
  session.onChat = m => { if (S.session === session) addChat(m); };
  session.onStatus = (st, info) => { if (S.session === session) onStatus(st, info); };
  if (enterNow) { enterGame(); if (session.view) onView(session.view); }
  else if (session.view) onView(session.view);
}
function onStatus(st, info) {
  S.status = st; S.statusInfo = info;
  if (st === 'playing' && !S.inGame && S.session && S.session.view) onView(S.session.view);
  else if (st === 'playing' && !S.inGame && S.session) enterGame();
  if (S.inGame) syncOverlays();
}
function leaveGame() {
  const s = S.session; S.session = null;
  if (s && S.L.sess === s) S.L.sess = null;
  if (s) { try { s.destroy(); } catch (e) { /* ignore */ } }
  { const A = AU(); if (A) { try { A.music.stop(); A.ambience(null); } catch (e) { /* ignore */ } } S.musicOn = false; S.mood = null; S.ambTheme = undefined; }
  S.inGame = false; S.view = null; closeAP(true); S.apCtx = null; S.apSent = null; closeModal(); closePopover(); hidePreview(); clear(S.el.over); skipFx(); clear(S.el.fx); dropScenes(); S.st = null; S.sceneHold = false; if (S.el.start) { S.el.start.style.display = 'none'; clear(S.el.start); }
  closeLookPanel();   S.el.game.style.display = 'none'; S.el.lobby.style.display = ''; S.root.classList.remove('in-game');
  resetOnline(); buildLobby();
}

/* ------------------------------------------------------------------ view handling */
// Debug-Ringpuffer (nur mit ?trace oder window.RB_TRACE_ON, vom Bot gesetzt)
const TRK_ON = () => typeof window !== 'undefined' && (window.RB_TRACE_ON || /[?&#]trace/.test(location.href));
if (typeof document !== 'undefined') document.addEventListener('pointerdown', e => { if (!TRK_ON()) return; const t = document.elementFromPoint(e.clientX, e.clientY), c = t && t.closest && t.closest('[data-card-id]'); RB.trace('ptr', { x: Math.round(e.clientX), y: Math.round(e.clientY), tgt: e.target && (e.target.className || e.target.tagName || '').toString().slice(0, 40), top: t && (t.className || t.tagName || '').toString().slice(0, 40), card: c && c.getAttribute('data-card-id'), ptype: e.pointerType }); }, true);
RB.trace = (k, d) => { if (!TRK_ON()) return; const b = window.RB_TRACE = window.RB_TRACE || []; b.push({ t: Math.round(performance.now()), k, d }); if (b.length > 600) b.splice(0, b.length - 400); };
const vdesc = v => v ? { dk: v.decision ? v.decision.kind + ':' + v.decision.player + ':' + String(v.decision.prompt || '').slice(0, 40) + (v.decision.waiting ? ':w' : '') : '-', ch: (v.chain || []).length, ph: v.phase, tn: v.turn } : null;
function onView(view) {
  if (!view) return;
  S.lastRecv = view; S.lastRecvT = performance.now(); RB.trace('onView', Object.assign(vdesc(view), { drag: !!S.drag, rd: !!S.rd, pd: !!(S.pd && S.pd.started), vq: S.vq.length, hold: Math.round(S.holdUntil - performance.now()), mine: !!S.mineExpect, paused: S.paused }));
  if (!S.inGame) enterGame();
  if (S.drag || S.rd || (S.pd && S.pd.started)) { RB.trace('pending', { drag: !!S.drag, rd: !!S.rd, pd: !!(S.pd && S.pd.started) }); S.pendingView = view; return; } // waehrend eines Zugs der Karte nicht neu zeichnen
  const mode = S.session && S.session.mode;
  const mine = S.mineExpect && performance.now() - S.mineT < 4000; S.mineExpect = 0;
  if (!S.view || mode === 'hotseat' || view.phase === 'mulligan' && S.view.phase === 'mulligan') { flushQueue(); applyView(view, false); return; }
  if (mine) { flushQueue(); applyView(view, false); return; } // Antwort auf MEINE Aktion: sofort
  S.vq.push(view);
  { const d = view.decision; if (d && !d.waiting && d.player === view.me) { const cap = performance.now() + 450; if (S.holdUntil > cap) { S.holdUntil = cap; clearTimeout(S.pumpT); S.pumpT = null; } } }   // deine Entscheidung wartet hoechstens kurz auf Animationen
  pump();
}
// Watchdog: die UI konvergiert immer zur neuesten Session-View (<= 4 s ohne Eingabe, eigene Entscheidung nach ~1 s), nie blockiert durch Animation / Overlay / haengende Geste
S.wd = 0;
setInterval(() => {
  try {
    const lv = S.lastRecv; if (!S.inGame || !lv || S.view === lv || S.paused) return;
    const age = performance.now() - (S.lastRecvT || 0), d = lv.decision, mineDec = d && !d.waiting && d.player === lv.me;
    if (age < (mineDec ? 1000 : 4000)) return;
    if (S.drag && S.dragT0 && performance.now() - S.dragT0 < 20000 && age < 6000) return;
    S.wd++; RB.trace('WATCHDOG', { age: Math.round(age), vq: S.vq.length, drag: !!S.drag }); if (typeof console !== 'undefined') console.warn('[ui-watchdog] forcing latest view (age ' + Math.round(age) + ' ms, drag=' + !!S.drag + ', queue=' + S.vq.length + ', hold=' + Math.round(S.holdUntil - performance.now()) + ', pump=' + !!S.pumpT + ', dec=' + (d && d.kind) + ')');
    S.drag = null; S.pd = null; S.rd = null; clearTimeout(S.pumpT); S.pumpT = null; S.vq.length = 0; S.holdUntil = 0; S.pendingView = null;
    skipFx(); applyView(lv, false);
  } catch (e) { /* ignore */ }
}, 500);
// Gegner-/Fremdaktionen: Views strikt der Reihe nach, jede mit Mindestanzeigezeit
function pump() {
  if (S.pumpT || S.paused) return;
  while (S.vq.length) {
    const now = performance.now();
    { const lq = S.vq[S.vq.length - 1], ld = lq && lq.decision; if (ld && !ld.waiting && ld.player === lq.me && S.holdUntil > now + 250) S.holdUntil = now + 250; }   // am Ende der Schlange wartet deine Entscheidung
    if (now < S.holdUntil) { S.pumpT = setTimeout(() => { S.pumpT = null; pump(); }, S.holdUntil - now + 4); return; }
    applyView(S.vq.shift(), true);
  }
}
function flushQueue() { clearTimeout(S.pumpT); S.pumpT = null; while (S.vq.length) applyView(S.vq.shift(), false); S.holdUntil = 0; }
function skipHold() { if (S.holdUntil > performance.now() || S.vq.length) { S.holdUntil = 0; clearTimeout(S.pumpT); S.pumpT = null; if (!S.paused) pump(); } }
function togglePause() { S.paused = !S.paused; if (!S.paused) pump(); if (S.view) renderHeader(); }
function bubble(pi, text) {
  const v = S.view; if (!v || !S.el.score) return; const col = S.el.score.querySelector('.scol.' + (pi === v.me ? 'me' : 'opp')); if (!col) return; const r = col.getBoundingClientRect(); if (!r.width) return;
  const b = h('div', { class: 'pbubble ' + (pi === v.me ? 'me' : 'opp') }, text); b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.bottom + 8) + 'px'; S.el.fx.appendChild(b);
  setTimeout(() => b.remove(), 2400);
}
function passBubble(pv, v) { // wer hat gerade gepasst / den Zug beendet?
  if (!pv || !v || !pv.decision) return;
  const who = pv.decision.player; if (v.phase === 'gameover') return;
  if (v.turn !== pv.turn || (v.active !== pv.active && pv.decision.kind === 'main')) { bubble(pv.active, 'Turn ended'); return; }
  if (pv.decision.kind === 'priority' && (v.chain || []).length <= (pv.chain || []).length && ((v.passes || 0) > (pv.passes || 0) || (v.chain || []).length < (pv.chain || []).length || (!v.showdown && pv.showdown) || (v.showdown && pv.showdown && v.showdown.stage !== pv.showdown.stage)) && who !== v.me) bubble(who, 'Pass');   // eigenes Passen: kein verwaister Sprechblasen-Hinweis (die Reaktionsleiste/der Knopf zeigt es); nur der Gegner bekommt die Blase
}
// v10: eigenes (privates) Ansehen von Karten - Predict, Vision, "sieh dir die obersten N an", Fate Weaver, Suchen: die Karten bleiben als Panel
// stehen (unabhaengig von Animationen/Tempo), bis du "OK" klickst. Folgt eine Entscheidung mit denselben Karten, zeigt diese sie selbst.
function lookPanel(view) {
  if (!view || !S.inGame) return;
  const from = S.evFrom || 0, me = view.me, d = view.decision;
  const evs = (view.events || []).filter(e => e.type === 'look' && e.n > from && e.player === me && (e.cards || []).some(c => c && c.defId));
  if (!evs.length) return;
  const ev = evs[evs.length - 1], cards = ev.cards.filter(c => c && c.defId).slice(0, 8);
  if (d && !d.waiting && d.player === me && (d.cards || []).length && cards.every(c => d.cards.some(x => x.id === c.id))) return;
  closeLookPanel();
  const zone = ev.zone || ev.from || 'deck', where = zone === 'hand' ? ' in your hand' : zone === 'trash' ? ' in your trash' : '';
  const ltitle = zone === 'deck' || !where ? 'You look at the top ' + cards.length + (cards.length === 1 ? ' card' : ' cards') : 'You look at ' + cards.length + (cards.length === 1 ? ' card' : ' cards') + where;
  S.lookData = { title: ltitle, cards };
  if (d && !d.waiting && d.player === me && /^(targets|option|pay)$/.test(d.kind) && !decidePanelOnly(d)) { S.dcLook = { key: dcKey(d), title: ltitle, cards }; try { renderDecide(); } catch (e) { /* ignore */ } return; }   // eine Flaeche: Ergebnis steckt in der Entscheidungskarte
  const box = h('div', { class: 'lookpanel', role: 'dialog', 'aria-label': 'Cards seen' },
    h('div', { class: 'lp-title' }, ltitle),
    h('div', { class: 'lp-cards' }, cards.map(c => h('div', { class: 'lp-card' }, cardEl({ defId: c.defId, id: null }, { size: 'show', noId: true, defOnly: true }), h('small', null, c.name || ci(c.defId).name)))),
    h('button', { class: 'btn primary', 'data-act': 'look-ok', onclick: closeLookPanel }, 'OK'));
  S.el.game.appendChild(box); S.lookPanel = box; clearTimeout(S.lookT); if (!S.revStay) S.lookT = setTimeout(closeLookPanel, 12000);
}
function decidePanelOnly(d) { return false; }
function dcKey(d) { return d.kind + '|' + (d.prompt || ''); }
function closeLookPanel() { clearTimeout(S.lookT); if (S.lookPanel) { S.lookPanel.remove(); S.lookPanel = null; } }
function applyView(view, opp) {
  RB.trace('applyView', Object.assign(vdesc(view), { opp: !!opp }));
  S.pendingView = null;
  S.pfSnap = S.pf ? performance.now() : 0;
  const pv = S.view, snap = pv ? takeSnap() : null, prevLoc = S.loc, prevLogN = S.logLast;
  S.prevPts = pv ? pv.players.map(p => p.points) : null;
  { const evLast = S.evLast || 0; S.undone = (view.events || []).some(e => e.type === 'undo' && e.n > evLast); S.evFrom = evLast; }
  if (pv) { const lb = {}; (view.battlefields || []).forEach(b => { const pb = (pv.battlefields || []).find(x => x.id === b.id); if (!pb || (pb.card && b.card && pb.card.defId !== b.card.defId)) lb[b.id] = 1; }); if (Object.keys(lb).length && !S.undone) S.landBf = lb; }
  const T0 = S.pf ? performance.now() : 0;
  // Review-Fix: kommt eine neue Ziel-/Optionsentscheidung, dürfen ein offenes Fähigkeiten-Panel oder ein alter Klick-Ziel-Zustand
  // den ersten Klick nicht verschlucken (Spielbericht: "Choose a unit" reagierte erst beim zweiten Klick).
  { const nd = view.decision, od = pv && pv.decision; const fresh = nd && nd.player === view.me && (nd.kind === 'targets' || nd.kind === 'option') && (!od || od.kind !== nd.kind || od.prompt !== nd.prompt);
    if (fresh) { try { if (S.ap) closeAP(true); } catch (e) {} if (S.drag && S.drag.click) { try { aimCancel(); } catch (e) {} } S.apPressT = 0; } }
  S.view = view; renderAll();
  try { recordEvents(pv, view, prevLoc); } catch (e) { S.fxErr = e; }
  try { recapAuto(pv, view); } catch (e) { S.fxErr = e; }
  try { renderEvBar(); applyEvHl(); } catch (e) { /* ignore */ }
  try { lookPanel(view); } catch (e) { /* ignore */ }
  try { passBubble(pv, view); } catch (e) { /* ignore */ }
  const T1 = S.pf ? performance.now() : 0;
  let info = null;
  if (pv && !S.undone) { try { info = runFx(pv, view, snap, prevLoc, prevLogN, !!opp); } catch (e) { S.fxErr = e; } }
  if (S.pf) S.pf.push({ render: T1 - T0, fx: performance.now() - T1, snap: T0 - (S.pfSnap || T0) });
  if (typeof view.eventSeq === 'number') S.evLast = view.eventSeq;
  if (opp && pv && info) {
    const k = kk(); let hold = info.major ? 1300 * k : info.minor ? 700 * k : 150 * k;
    if (info.combat) hold = Math.max(hold, 1500 * k);
    S.holdUntil = performance.now() + Math.max(hold, info.ms * 0.95); RB.trace('hold', { ms: Math.round(S.holdUntil - performance.now()), info: Math.round(info.ms) });
  } else S.holdUntil = 0;
  if (opp && info && info.major) { S.tensionUntil = performance.now() + 7000; setTimeout(() => { if (S.inGame) musicSync(); }, 7100); }
  musicSync(); ambSync();
  if (S.onApplied) { try { S.onApplied({ opp: !!opp, t: performance.now() }); } catch (e) { /* ignore */ } }
  S.flipFrom = {}; removeDropGhost();
  // Zauber per Drag direkt auf ein Ziel gezogen -> folgende Zielwahl automatisch beantworten
  const A = S.autoT; S.autoT = null;
  if (A) {
    const d = myDecision();
    if (d && d.kind === 'targets' && (d.candidates || []).indexOf(A.target) >= 0 && (d.min == null ? 1 : d.min) <= 1 && (d.max == null || d.max >= 1) && (A.forCard == null || d.forCard == null || d.forCard === A.forCard)) {
      const sess = S.session; setTimeout(() => { if (S.session === sess && myDecision() && myDecision().kind === 'targets') send({ type: 'choose', ids: [A.target] }); }, 0);
    }
  }
}
function enterGame() {
  perfGuard();
  if (S.inGame) return;
  S.evH = []; S.evSeq = 0; S.evPos = -1; S.revHist = []; S.revSeen = {}; S.revHistOpen = false; closeRevStay(); if (S.revHistEl) { S.revHistEl.remove(); S.revHistEl = null; } if (S.el.evbar) { S.el.evbar.remove(); S.el.evbar = null; }
  S.inGame = true; S.scnCap = null; S.mood = null; S.musicOn = false; S.ambTheme = undefined; S.tensionUntil = 0; S.view = null; S.loc = {}; dropScenes(); S.st = null; S.sceneHold = false; S.landBf = null; S.evLast = 0; S.sel = []; S.tsel = []; S.chat = []; S.chatUnread = 0; S.logLast = 0; S.logTurn = -1; S.tab = 'log'; S.drawer = false; clearTimeout(S.lastT);
  S.assign = null; S.assignKey = null; S.rematchSent = false; S.hideOver = false; S.autoKey = null; S.pendingView = null; S.handOrder = []; S.rd = null; S.drag = null; S.pd = null; S.autoT = null; S.prevPts = null; S.vq = []; S.holdUntil = 0; S.fightEnd = 0; S.paused = false; S.lastActs = []; S.rc = null; closeRecap(); S.recapTurn = 0; clearTimeout(S.pumpT); S.pumpT = null;
  S.el.lobby.style.display = 'none'; S.el.game.style.display = ''; S.root.classList.add('in-game');
  buildGame(); applyScale();
}

/* ------------------------------------------------------------------ game shell */
function buildGame() {
  const g = clear(S.el.game);
  const E = S.el;
  E.header = h('div', { class: 'ghead' });
  E.score = h('div', { class: 'score' });
  E.table = h('div', { class: 'table' }, h('div', { class: 'loading' }, 'Preparing game…'));
  E.chain = h('div', { class: 'chainbox' });
  E.action = h('div', { class: 'actionbox' });
  E.hint = h('div', { class: 'hintbar' });
  E.rbar = h('div', { class: 'rbar', 'aria-live': 'polite' });
  E.last = h('div', { class: 'lastbar' });
  E.log = h('div', { class: 'log', 'aria-live': 'polite' });
  E.chatList = h('div', { class: 'chatlist' });
  const chatIn = h('input', { type: 'text', class: 'txt', maxlength: 200, placeholder: 'Message…', 'aria-label': 'Chat',
    onkeydown: e => { if (e.key === 'Enter') sendChat(); } });
  E.chatIn = chatIn;
  E.tabLog = h('button', { class: 'tab on', 'data-tab': 'log', onclick: () => setTab('log') }, 'Log');
  E.tabChat = h('button', { class: 'tab', 'data-tab': 'chat', onclick: () => setTab('chat') }, 'Chat');
  E.chatBadge = h('em', { class: 'badge', style: { display: 'none' } }, '0');
  E.tabChat.appendChild(E.chatBadge);
  E.chatPane = h('div', { class: 'pane chatpane', style: { display: 'none' } }, E.chatList,
    h('div', { class: 'chatin' }, chatIn, h('button', { class: 'btn', onclick: sendChat }, 'Send')));
  E.logPane = h('div', { class: 'pane' }, E.log);
  const hasChat = S.session && (S.session.mode === 'host' || S.session.mode === 'guest');
  S.drawer = false;
  E.sidebar = h('aside', { class: 'sidebar drawer', 'aria-label': 'Log and chat' },
    h('div', { class: 'tabs' }, E.tabLog, hasChat ? E.tabChat : null, h('button', { class: 'tab x', title: 'Close', 'data-act': 'drawer-close', onclick: () => toggleDrawer(false) }, '×')),
    E.logPane, hasChat ? E.chatPane : null);
  E.arrows = sv('svg', { class: 'arrows' });
  g.append(E.header, E.table, E.chain, E.sidebar, E.last, E.hint, E.rbar, E.action, E.arrows);
}
function toggleDrawer(on) {
  S.drawer = on == null ? !S.drawer : !!on; const E = S.el; if (!E.sidebar) return;
  E.sidebar.classList.toggle('open', S.drawer); S.el.game.classList.toggle('drawer-open', S.drawer);
  if (S.drawer) { hidePreview(); if (S.tab === 'chat') setTab('chat'); else E.log.scrollTop = E.log.scrollHeight; }
  if (S.view) renderHeader();
}
function setTab(t) {
  S.tab = t; const E = S.el;
  E.tabLog.classList.toggle('on', t === 'log'); E.tabChat.classList.toggle('on', t === 'chat');
  E.logPane.style.display = t === 'log' ? '' : 'none'; E.chatPane.style.display = t === 'chat' ? '' : 'none';
  if (t === 'chat' && S.drawer) { S.chatUnread = 0; E.chatBadge.style.display = 'none'; E.chatList.scrollTop = E.chatList.scrollHeight; }
}
function addChat(m) {
  if (!m) return; S.chat.push({ from: m.from, text: m.text, me: !!m.me });
  if (!S.inGame || !S.el.chatList) return;
  S.el.chatList.appendChild(h('div', { class: 'cm' + (m.me ? ' me' : '') }, h('b', null, m.from + ': '), h('span', null, m.text)));
  S.el.chatList.scrollTop = S.el.chatList.scrollHeight;
  if ((S.tab !== 'chat' || !S.drawer) && !m.me) { S.chatUnread++; S.el.chatBadge.textContent = S.chatUnread; S.el.chatBadge.style.display = ''; if (S.view) renderHeader(); }
}
function sendChat() {
  const t = S.el.chatIn.value.trim(); if (!t || !S.session) return;
  S.el.chatIn.value = '';
  try { S.session.sendChat(t); } catch (e) { toast(errText(e), 'err'); return; }
  addChat({ from: myNameInGame(), text: t, me: true });
}
function myNameInGame() { const v = S.view; return v && v.players && v.players[v.me] ? v.players[v.me].name : myName(); }
function confirmConcede() {
  openModal({
    title: 'Aufgeben?', render: body => {
      body.append(h('p', null, isTeam() ? 'Do you really want to concede? Your whole team loses.' : T('Do you really want to concede? Your opponent wins.')),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => closeModal() }, 'Keep playing'),
          h('button', { class: 'btn danger', 'data-act': 'concede-yes', onclick: () => { closeModal(); send({ type: 'concede' }); } }, T('Yes, concede'))));
    }
  });
}

/* ------------------------------------------------------------------ indexing of a view */
function indexView(v) {
  S.idx = {}; S.loc = {}; S.plays = {}; S.acts = {}; S.moveTo = {}; S.hides = {}; S.rune = {};
  (v.players || []).forEach((p, i) => {
    DECK_ZONES.forEach(z => (p[z] || []).forEach(c => { S.loc[c.id] = { card: c, zone: z, pi: i }; }));
    if (p.legend) S.loc[p.legend.id] = { card: p.legend, zone: 'legend', pi: i };
    if (p.championZone) S.loc[p.championZone.id] = { card: p.championZone, zone: 'championZone', pi: i };
  });
  (v.battlefields || []).forEach(bf => {
    S.loc[bf.id] = { bf: true, zone: 'bfpanel', card: bf.card };
    (bf.units || []).forEach(c => { S.loc[c.id] = { card: c, zone: bf.id, pi: c.controller, bf: bf.id }; });
    (bf.hidden || []).forEach(c => { S.loc[c.id] = { card: c, zone: 'hidden', pi: c.owner, bf: bf.id }; });
    (bf.gear || []).forEach(c => { S.loc[c.id] = { card: c, zone: bf.id, pi: c.controller != null ? c.controller : c.owner, bf: bf.id, gear: true }; });
  });
  const d = v.decision;
  if (d && d.cards) d.cards.forEach(c => { const o = S.loc[c.id]; if (!o || o.card.hidden) S.loc[c.id] = { card: c, zone: 'revealed', pi: c.owner }; });
  (v.legal || []).forEach(a => {
    if (a.type === 'play') (S.plays[a.cardId] = S.plays[a.cardId] || []).push(a);
    else if (a.type === 'activate') (S.acts[a.cardId] = S.acts[a.cardId] || []).push(a);
    else if (a.type === 'hide') (S.hides[a.cardId] = S.hides[a.cardId] || []).push(a);
    else if (a.type === 'tapRune') (S.rune[a.runeId] = S.rune[a.runeId] || {}).tap = a;
    else if (a.type === 'recycleRune') (S.rune[a.runeId] = S.rune[a.runeId] || {}).rec = a;
    else if (a.type === 'move') (a.unitIds || []).forEach(u => { (S.moveTo[u] = S.moveTo[u] || new Set()).add(a.to); });
  });
  S.ambBf = new Set();
  if (v.decision && v.decision.kind === 'priority' && v.decision.player === v.me) (v.legal || []).forEach(a => { if (a.type === 'play' && a.to && a.to !== 'base' && S.loc[a.cardId] && S.loc[a.cardId].zone === 'hand' && S.loc[a.cardId].card.defId && hasKw(S.loc[a.cardId].card.defId, 'Ambush', S.loc[a.cardId].card)) S.ambBf.add(a.to); });
}
const isBoardZone = z => z === 'base' || /^bf\d/.test(z || '');
function bfName(id) { const v = S.view; const bf = v && v.battlefields.find(b => b.id === id); return bf ? ci(bf.card.defId).name : id; }
function myDecision() { const d = S.view && S.view.decision; return d && !d.waiting && d.player === S.view.me ? d : null; }
function candSet(d) { return d && d.candidates ? new Set(d.candidates) : new Set(); }
function selDests() { // gemeinsame Ziele aller gewaehlten Einheiten
  if (!S.sel.length) return null;
  let res = null;
  S.sel.forEach(id => { const s = S.moveTo[id] || new Set(); res = res ? new Set([...res].filter(x => s.has(x))) : new Set(s); });
  return res;
}
function dragDests() { return S.drag && S.drag.dests ? S.drag.dests : null; }

/* ------------------------------------------------------------------ rendering */
function renderAll() {
  const v = S.view; if (!v) return;
  indexView(v);
  const d = myDecision();
  S.sel = S.sel.filter(id => S.moveTo[id] && d && d.kind === 'main');
  if (!(d && (d.kind === 'targets' || d.kind === 'mulligan'))) S.tsel = []; else { const cs = candSet(d); S.tsel = S.tsel.filter(id => cs.has(id)); }
  closePopover(); if (S.drag) S.drag.hsig = null;
  if (S.pf) { const P = S.pfp = S.pfp || {}; [['header', renderHeader], ['table', renderTable], ['side', renderSide], ['arrows', drawArrows], ['modals', syncModals], ['overlays', syncOverlays], ['log', updateLog], ['start', syncStart]].forEach(f => { const t = performance.now(); f[1](); const d = performance.now() - t; const e = P[f[0]] = P[f[0]] || [0, 0]; e[0] += d; e[1] = Math.max(e[1], d); }); }
  else { renderHeader(); renderTable(); renderSide(); drawArrows(); syncModals(); syncOverlays(); updateLog(); syncStart(); }
  if (S.plDirty) { S.plDirty = 0; placeLast(); }
  try { rehideFlying(); } catch (e) { /* ignore */ }
  try { applyEvHl(); } catch (e) { /* ignore */ }
  syncAP(); syncPickChip();
  if (S.hoverEl && !document.body.contains(S.hoverEl)) hidePreview();
  else if (S.hoverEl && S.el.preview.style.display !== 'none' && !S.pd) { const id = S.hoverEl.getAttribute('data-card-id'), sg = id ? pvSig(id) : null; if (sg !== null && sg !== S.pvSig) { const pin = S.pinned; try { showPreview(S.hoverEl); } catch (e) { hidePreview(); } S.pinned = pin; } }   // v10: Vorschau (Faehigkeitszeilen an/aus) nach jeder Zustandsaenderung neu aufbauen
}
function refresh() { // lokale Aenderung (Auswahl): ohne Animationen neu zeichnen
  if (!S.view) return; S.prevPts = null; indexView(S.view); closePopover();
  renderHeader(); renderTable(); renderSide(); drawArrows(); syncModals(); syncOverlays(); syncStart(); if (S.plDirty) { S.plDirty = 0; placeLast(); } try { rehideFlying(); } catch (e) { /* ignore */ } syncAP(); syncPickChip();
  if (S.hoverEl && !document.body.contains(S.hoverEl)) hidePreview();
}
function pn(i) { const v = S.view; return v.players[i] ? v.players[i].name : 'Player'; }
/* ---- 2 vs 2: seats 0..3 in turn order, team = seat % 2 (teams {0,2} and {1,3}); in 1v1 these reduce to "me" and "1 - me" ---- */
function isTeam(v) { v = v || S.view; return !!(v && v.mode === '2v2'); }
function ally(a, b) { return isTeam() ? a != null && b != null && ((a ^ b) & 1) === 0 : a === b; }
function foeI() { const v = S.view; return isTeam(v) ? v.opponents[0] : 1 - v.me; }
function iWon(v) { return isTeam(v) ? v.winnerTeam === (v.me & 1) : v.winner === v.me; }
function seatCls(i) { return i === S.view.me ? 'me' : ally(i, S.view.me) ? 'mate' : 'opp'; }
function renderHeader() {
  const v = S.view, E = S.el;
  const act = v.active === v.me;
  const over = v.phase === 'gameover';
  const sd = v.showdown;
  const hasChat = S.session && (S.session.mode === 'host' || S.session.mode === 'guest');
  const phase = PHASES[v.phase] || v.phase;
  const who = over ? '' : (act ? 'Your turn' : isTeam(v) ? pn(v.active) + '\'s turn' + (ally(v.active, v.me) ? ' (teammate)' : '') : 'Opponent\'s turn');
  renderScore();
  clear(E.header).append(
    h('div', { class: 'brand' }, 'Riftbound Arena'),
    E.score,
    h('div', { class: 'turn ' + (act ? 'mine' : 'theirs') + (over ? ' over' : '') + (sd ? ' in-sd' : ''), 'data-role': 'turn', title: 'Turn ' + v.turn + ' · ' + phase + (who ? ' · ' + who : '') },
      h('span', { class: 'dot' }), h('span', { class: 'tn' }, 'Turn ' + v.turn), who ? h('span', { class: 'who' }, who) : null,
      phaseBar(v),
      sd ? h('span', { class: 'sdtag' + (sd.combat ? ' combat' : ''), title: (sd.combat ? 'Combat' : 'Showdown') + ' at ' + bfName(sd.bf) + ' · Focus: ' + (sd.focus === v.me ? 'You' : pn(sd.focus)) }, (sd.combat ? '⚔ Combat' : '◆ Showdown') + ' · ' + bfName(sd.bf) + (sd.focus != null ? ' · ' + (sd.focus === v.me ? 'You have focus' : 'Opponent has focus') : '')) : null,
      null),
    h('div', { class: 'hk' }, S.session && S.session.mode === 'ai' ? h('button', { class: 'btn sm ico pausebtn' + (S.paused ? ' on' : ''), 'data-act': 'pause', title: 'Pause opponent actions (speed: Settings)', onclick: togglePause }, S.paused ? '▶' : '⏸') : null,
      h('button', { class: 'btn sm revbtn' + (S.revHistOpen ? ' on' : ''), 'data-act': 'revhist', title: 'Revealed cards (history)', onclick: ev => { ev.stopPropagation(); toggleRevHist(); } }, '◉', h('span', { class: 'dl' }, ' Revealed'), (S.revHist || []).length ? h('em', { class: 'badge rv' }, S.revHist.length) : null),
      h('button', { class: 'btn sm drawerbtn' + (S.drawer ? ' on' : ''), 'data-act': 'drawer', title: hasChat ? 'Show / hide log and chat' : 'Show / hide log', onclick: () => toggleDrawer() },
        '☰', h('span', { class: 'dl' }, hasChat ? ' Log + Chat' : ' Log'), S.chatUnread && hasChat ? h('em', { class: 'badge' }, S.chatUnread) : null),
      h('button', { class: 'btn sm ico', 'data-act': 'mute', onclick: () => setMute(!S.mute), title: S.mute ? T('Turn sound on') : T('Turn sound off') }, S.mute ? '🔇' : '🔊'),
      gearBtn()));
  S.plDirty = 1;   // Perf: Position erst nach allen Schreibzugriffen von renderAll lesen (ein Layout statt eines erzwungenen mittendrin)
}
// Phasenleiste: Erwachen -> Beginn -> Channeln -> Ziehen -> Haupt -> Ende; aktuelle Phase hervorgehoben
const PH_ORDER = ['awaken', 'beginning', 'channel', 'draw', 'main', 'ending'];
const PH_SHORT = { awaken: 'Awaken', beginning: 'Beginning', channel: 'Channel', draw: 'Draw', main: 'Main', ending: 'End' };
const PH_BANNER = { awaken: 'Awaken', beginning: 'Beginning Phase', channel: 'Channel', draw: 'Draw', main: 'Main Phase', ending: 'Ending Phase' };
const PH_TIP = { awaken: 'Awaken: your units and runes become ready.', beginning: 'Beginning: start-of-turn effects and holding battlefields.', channel: 'Channel: two runes enter play.', draw: 'Draw: you draw a card.', main: 'Main Phase: play cards, move units.', ending: 'Ending: damage heals, the rune pool empties.' };
function phaseBar(v) {
  const cur = PH_ORDER.indexOf(v.phase);
  if (cur < 0) return h('span', { class: 'ph' }, PHASES[v.phase] || v.phase);
  const key = v.turn + ':' + v.phase, now = performance.now(); if (S.phKey !== key) { S.phKey = key; S.phT = now; }
  const age = now - (S.phT || 0), ent = age < 420 && S.phKey !== undefined && S.phSeen;
  S.phSeen = true;
  return h('span', { class: 'phbar', title: PH_TIP[v.phase] || '' }, PH_ORDER.map((k, i) => h('i', { class: 'phc ' + (i < cur ? 'done' : i === cur ? 'cur' : 'next') + (ent && i === cur ? ' enter' : ''), style: ent && i === cur ? 'animation-delay:' + (-Math.round(age)) + 'ms' : null, 'data-ph': k, title: PH_TIP[k] }, PH_SHORT[k])));
}
// Allgemeine Spieler-Zaehler (nur sichtbar, wenn das Feld existiert und > 0); weitere Zaehler hier eintragen
const PLAYER_COUNTERS = [['xp', 'XP', 'Experience (XP)']];
function xpGame() { const v = S.view; return !!(v && (v.players || []).some(p => (p.xp || 0) > 0 || /^unl_/.test(String(p.deckId || '')))); }
function levelSteps(i) { // alle Level-Schwellen aus den Karten des Spielers (Hand, Brett, Legende), sortiert
  const v = S.view, p = v.players[i], set = {}; const cards = [].concat(p.hand || [], p.base || [], p.legend ? [p.legend] : [], p.championZone ? [p.championZone] : []); (v.battlefields || []).forEach(b => (b.units || []).forEach(u => { if (u.controller === i) cards.push(u); }));
  cards.forEach(c => { if (!c || !c.defId) return; const re = /Level (\d+):/g; let m; const t = ci(c.defId).text || ci(c.defId).textDe || ''; while ((m = re.exec(t))) set[m[1]] = 1; });
  return Object.keys(set).map(Number).sort((a, b) => a - b);
}
function counterChips(p, i) {
  const out = PLAYER_COUNTERS.filter(c => typeof p[c[0]] === 'number' && (p[c[0]] > 0 || (c[0] === 'xp' && xpGame()))).map(c => {
    const st = c[0] === 'xp' && i != null ? levelSteps(i) : [];
    const next = st.find(n => n > p.xp);
    return h('span', { class: 'pcount', 'data-counter': c[0], title: c[2] + ': ' + p[c[0]] + (st.length ? ' · Level thresholds on your cards: ' + st.map(n => n + (p.xp >= n ? ' ✓' : '')).join(', ') : '') }, c[1] + ' ', h('b', null, p[c[0]]), next != null ? h('small', { class: 'nx' }, ' → ' + next) : null);
  });
  return out.length ? h('span', { class: 'pcounts' }, out) : null;
}
function teamScore() { // 2v2: points are shared, one column per team, plus the turn order with the player who has to act
  const v = S.view, E = S.el, me = v.me, foe = foeI(), goal = v.winScore || 11;
  const col = (i, cls, label) => {
    const pts = v.players[i].points || 0, pulse = S.prevPts && S.prevPts[i] !== pts;
    const names = [i, (i + 2) % 4].map(pn).join(' & ');
    const segs = []; for (let k = 1; k <= goal; k++) segs.push(h('i', { class: 'seg' + (pts >= k ? ' on' : '') + (pts === k ? ' top' : '') }, k));
    return h('div', { class: 'scol ' + cls + (pulse ? ' pulse' : '') + (ally(v.active, i) ? ' act' : '') + (prioOf(i) || prioOf((i + 2) % 4) ? ' prio' : '') },
      h('span', { class: 'sname', title: label + ': ' + names + ' · ' + pts + ' of ' + goal + ' points' }, label), h('div', { class: 'segs', title: 'Goal: ' + goal + ' points' }, segs), h('b', { class: 'pts', 'data-points': cls }, pts), [i, (i + 2) % 4].map(q => v.players[q].xp > 0 ? counterChips(v.players[q], q) : null));
  };
  const order = h('div', { class: 't2-order', title: 'Turn order (teams alternate). Underlined: turn player. Bright frame: has to act now.' },
    [0, 1, 2, 3].map(k => { const i = (v.firstPlayer + k) % 4; return h('span', { class: 't2-seat ' + seatCls(i) + (v.active === i ? ' act' : '') + (prioOf(i) ? ' prio' : '') }, i === me ? 'You' : pn(i)); }));
  clear(E.score).append(col(me, 'me', 'Your team'), h('span', { class: 'sc-sep', title: 'Goal: ' + goal + ' points' }, ':'), col(foe, 'opp', 'Opponents'), order);
}
function renderScore() {
  const v = S.view, E = S.el, me = v.me, opp = 1 - me;
  if (isTeam(v)) return teamScore();
  const col = (i, cls) => {
    const p = v.players[i]; const pts = p.points || 0;
    const pulse = S.prevPts && S.prevPts[i] !== pts;
    const segs = []; for (let k = 1; k <= (v.winScore || 8); k++) segs.push(h('i', { class: 'seg' + (pts >= k ? ' on' : '') + (pts === k ? ' top' : '') }, k));
    return h('div', { class: 'scol ' + cls + (pulse ? ' pulse' : '') + (v.active === i ? ' act' : '') + (prioOf(i) ? ' prio' : '') }, h('span', { class: 'sname', title: p.name }, cls === 'me' ? 'You' : p.name), h('div', { class: 'segs', title: 'Goal: ' + (v.winScore || 8) + ' points' }, segs), h('b', { class: 'pts', 'data-points': cls }, pts), counterChips(p, i));
  };
  clear(E.score).append(col(me, 'me'), h('span', { class: 'sc-sep', title: 'Goal: ' + (v.winScore || 8) + ' points' }, ':'), col(opp, 'opp'));
}

function pileEl(label, count, o) {
  o = o || {};
  return h('div', Object.assign({ class: 'pile' + (o.click ? ' click' : '') + (o.cand ? ' cand' : '') + (o.cls ? ' ' + o.cls : ''), title: o.title || label }, o.attrs || {}),
    o.inner || null, h('div', { class: 'pile-n' }, count), h('div', { class: 'pile-l' }, label));
}
function stackPile(label, count, key, owner, size, title) {
  const stack = h('div', { class: 'pstack' }, [0, 1, 2].map(k => { const b = backEl(size); b.style.setProperty('--k', k); b.classList.add('pk'); return count > k ? b : h('div', { class: 'cw ' + size + ' pk empty', style: { '--k': k } }); }));
  return pileEl(label, count, { cls: 'stackp', inner: stack, title: title, attrs: { 'data-pk': key, 'data-owner': owner } });
}
function oppHand(p, seat) { // Faecher aus Kartenruecken am oberen Rand (v8): hängt ins Bild, Anzahl in der Mitte
  const n = p.handCount != null ? p.handCount : (p.hand || []).length;
  const hs = (p.hand || []).filter(c => c.hidden || !c.defId);
  const m = Math.min(n, 12), mid = (m - 1) / 2, backs = [];
  for (let i = 0; i < m; i++) { const c = hs[i]; const b = backEl('ofan', c && c.id); const off = i - mid; b.style.setProperty('--rot', (off * 5.2) + 'deg'); b.style.setProperty('--dy', (off * off * 0.9) + 'px'); b.style.zIndex = i + 1; backs.push(b); }
  return h('div', { class: 'ohand' + (seat != null ? ' t2-o' + (oppOrder(seat) === 1 ? '1' : '2') : ''), 'data-owner': seat != null ? String(seat) : null, title: (seat != null ? pn(seat) + '\'s hand: ' : 'Opponent hand: ') + n + ' cards' }, h('div', { class: 'backrow' }, backs), h('span', { class: 'cnt' }, n));
}
function hallEl() { // Umgebung: dunkle Halle mit Lichtkegeln und Bannern in Spielerfarben (statisch, nur CSS)
  return h('div', { class: 'hall', 'aria-hidden': 'true' }, h('i', { class: 'h-cone c1' }), h('i', { class: 'h-cone c2' }), h('i', { class: 'h-cone c3' }), h('i', { class: 'h-ban me' }), h('i', { class: 'h-ban opp' }), h('i', { class: 'h-arch' }), h('i', { class: 'h-floor' }));
}
function prioOf(i) { const v = S.view, d = v && v.decision; return !!(d && d.player === i && d.kind !== 'mulligan' && v.phase !== 'gameover' && !v.setup); }
function nameTag(p, cls) {
  return h('div', { class: 'ntag ' + cls + (prioOf(S.view.players.indexOf(p)) ? ' prio' : ''), title: p.legend ? ci(p.legend.defId).name : '' }, h('b', null, p.name), h('small', null, p.legend ? ci(p.legend.defId).name.split(',')[0] : legendName(deckById(p.deckId))));
}
function poolEl(p, i) {
  const deck = deckById(p.deckId); const pl = p.pool || { energy: 0, power: {} };
  const doms = (deck && deck.domains) ? deck.domains.slice() : (p.legend && ci(p.legend.defId).domains ? ci(p.legend.defId).domains.slice() : []);
  Object.keys(pl.power || {}).forEach(k => { if (pl.power[k] > 0 && doms.indexOf(k) < 0 && k !== 'any') doms.push(k); });
  const any = (pl.power && pl.power.any) || 0;
  return h('div', { class: 'pool', 'data-pool': i === S.view.me ? 'me' : 'opp', title: 'Rune pool: floating Energy and Power (used first when paying, empties at end of turn)' },
    h('span', { class: 'pl-e' + (pl.energy ? ' on' : ''), title: 'Energy' }, h('i', { class: 'pl-ei' }, '⚡'), h('b', null, pl.energy || 0)),
    pl.spellEnergy ? h('span', { class: 'pl-s', title: 'Energy for spells only' }, '+' + pl.spellEnergy, h('span', { class: 'pl-t' }, ' spell')) : null,
    doms.map(d => h('span', { class: 'pl-p' + ((pl.power && pl.power[d]) ? ' on' : ''), style: { '--dc': domColor(d) }, title: 'Power ' + d }, domIcon(d, 13), h('b', null, (pl.power && pl.power[d]) || 0))),
    any ? h('span', { class: 'pl-p on', style: { '--dc': '#cfd8ea' }, title: 'Power of any type' }, h('i', { class: 'pl-ei' }, '◇'), h('b', null, any)) : null);
}
// Manuelles Bezahlen: Auswahlzustand (exhaust/recycle/srcs) pro Zahlungsentscheidung
function payState(d) {
  if (!d || d.kind !== 'pay') { S.pay = null; return null; }
  const key = (d.forCard || '') + '|' + JSON.stringify(d.needs || {}) + '|' + (d.runes || []).map(r => r.id + (r.exhausted ? 'x' : '')).join(',');
  if (!S.pay || S.pay.key !== key) { const sg = d.suggested || {}; S.pay = { key, ex: new Set(sg.exhaust || []), rc: new Set(sg.recycle || []), sr: new Set(sg.srcs || []) }; }
  return S.pay;
}
function payLeft(d) {
  const P = S.pay; const n = d.needs || {}; let en = n.energy || 0, pw = (n.power || 0) + (n.any || 0);
  (d.sources || []).forEach(x => { if (P.sr.has(x.id)) { en -= x.energy || 0; pw -= x.power || 0; } });
  en -= P.ex.size; pw -= P.rc.size;
  return { energy: Math.max(0, en), power: Math.max(0, pw), over: en < 0 || pw < 0 };
}
function payToggleRune(id) {
  const d = myDecision(); const P = payState(d); if (!P) return false;
  const r = (d.runes || []).find(x => x.id === id); if (!r) return false;
  const ex = P.ex.has(id), rc = P.rc.has(id);
  if (r.exhausted) { rc ? P.rc.delete(id) : P.rc.add(id); }
  else if (!ex && !rc) P.ex.add(id);
  else if (ex && !rc) { P.ex.delete(id); P.rc.add(id); }
  else if (!ex && rc) P.ex.add(id);
  else { P.ex.delete(id); P.rc.delete(id); }
  sfx('click'); refresh(); return true;
}
function paySend() {
  const P = S.pay; send({ type: 'pay', exhaust: Array.from(P.ex), recycle: Array.from(P.rc), srcs: Array.from(P.sr) });
}
function runeRow(p, i, cls) {   // schmale Zeile: Namensschild + Runendeck (die Runenkarten stehen links der Basis, siehe runeLane)
  const act = S.view.active === i;
  return h('div', { class: 'rrow ' + cls + (act ? ' active' : '') },
    h('div', { class: 'rleft' }, nameTag(p, cls), stackPile('Runes', p.runeDeckCount != null ? p.runeDeckCount : (p.runeDeck || []).length, 'runeDeck', i, 'rune', 'Rune deck')));
}
// v13: Runenkarten LINKS der Basis in einer Reihe (bereit / erschoepft sichtbar), Antippen = Mini-Popover "Exhaust: +1 Energy" / "Recycle: +1 <Domain> Power"; der Pool (Floating Mana) steht daneben
function runeLane(p, i, cls) {
  const cs = candSet(myDecision()), rs = p.runes || [], mine = cls === 'me', d = myDecision(), live = mine && d && (d.kind === 'main' || d.kind === 'priority');
  const ready = rs.filter(r => !r.exhausted).length, dk = p.runeDeckCount != null ? p.runeDeckCount : (p.runeDeck || []).length;
  const cards = h('div', { class: 'runes rcards' + (rs.length > 6 ? ' many' : '') }, rs.map(r => {
    const w = cardEl(r, { size: 'rune', zone: 'runes' });
    if (cs.has(r.id)) w.firstChild.classList.add('cand');
    w.title = runeDomain(r) + ' Rune' + (r.exhausted ? ' (exhausted)' : ' (ready)') + (live ? ' – click: Exhaust for Energy / Recycle for Power' : '');
    if (live) { w.classList.add('rn-tap'); if (!r.exhausted) w.classList.add('rn-rdy'); }
    { const pd = myDecision(); if (pd && pd.kind === 'pay' && mine) { const P = payState(pd); const rr = (pd.runes || []).find(x => x.id === r.id);
      if (rr) { w.classList.add('pay-rune'); const ex = P.ex.has(r.id), rc = P.rc.has(r.id);
        if (ex) w.classList.add('pay-ex'); if (rc) w.classList.add('pay-rc');
        w.title = runeDomain(r) + ' Rune: click to ' + (rr.exhausted ? 'Recycle' : 'Exhaust / Recycle');
        if (ex || rc) w.appendChild(h('span', { class: 'paymark' }, ex && rc ? '⚡↻' : ex ? '⚡' : '↻')); } } }
    return w;
  }));
  return h('div', { class: 'rlane ' + cls + (act0(i) ? ' active' : ''), title: ready + ' of ' + rs.length + ' runes ready · rune deck ' + dk }, cards, h('div', { class: 'rl-info' }, runeCount(p, i), poolEl(p, i)));
}
// Ressourcenzaehler neben der Runenreihe: bereite / alle Runen (live waehrend des Bezahlens), Pool (Energie/Power) steht daneben
function runeCount(p, i) {
  const v = S.view, rs = p.runes || [], mine = i === v.me; let ready = rs.filter(r => !r.exhausted).length, pend = 0;
  const d = mine ? myDecision() : null;
  if (d && d.kind === 'pay') { const P = payState(d); (d.runes || []).forEach(r => { if (!r.exhausted && P && (P.ex.has(r.id) || P.rc.has(r.id))) pend++; }); }
  const pl = p.pool || { energy: 0, power: {} }, pw = Object.keys(pl.power || {}).reduce((a, k) => a + (pl.power[k] || 0), 0);
  return h('div', { class: 'rcnt ' + (mine ? 'me' : 'opp') + (ready - pend === 0 ? ' none' : ''), 'data-role': 'rune-count', 'data-ready': ready - pend, 'data-total': rs.length,
    title: (mine ? 'Your' : pn(i) + "'s") + ' runes: ' + (ready - pend) + ' of ' + rs.length + ' ready' + (pend ? ' (' + pend + ' selected for payment)' : '') + ' · floating Energy ' + (pl.energy || 0) + ', Power ' + pw },
    h('b', null, ready - pend), h('span', { class: 'rc-t' }, '/' + rs.length), h('small', null, ' ready'), pend ? h('em', null, '−' + pend) : null);
}
const act0 = i => !!(S.view && S.view.active === i);
function runePop(id, el) {   // Mini-Popover an einer eigenen Rune
  const r = S.rune[id] || {}, l = S.loc[id], c = l && l.card; if (!c) return false; const dom = runeDomain(c);
  const items = [
    { label: 'Exhaust: +1 Energy', sub: r.tap ? '' : (c.exhausted ? 'already exhausted' : 'not possible now'), cls: 'rn-it' + (r.tap ? '' : ' off'), off: !r.tap, run: () => { if (r.tap) send(r.tap); } },
    { label: 'Recycle: +1 ' + dom + ' Power', sub: r.rec ? 'rune goes to the bottom of the rune deck' : 'not possible now', cls: 'rn-it' + (r.rec ? '' : ' off'), off: !r.rec, run: () => { if (r.rec) send(r.rec); } }];
  showPopover(el, dom + ' Rune' + (c.exhausted ? ' (exhausted)' : ''), items); return true;
}
function zoneCard(c, size, zone) {
  if (!c) return h('div', { class: 'cw ' + size + ' empty' });
  return decorateStates(cardEl(c, { size, zone }), c.id, zone);
}
// Zustandsklassen: playable / movable / selected / cand / picked
function decorateStates(wr, id, zone) {
  const d = myDecision(); const card = wr.firstChild;
  if (!card || !card.classList) return wr;
  if (d && (d.kind === 'main' || d.kind === 'priority')) {
    if (S.plays[id]) { card.classList.add('playable'); wr.classList.add('g-play'); }
    else if (S.acts[id]) wr.classList.add('g-act');
    else if (S.hides[id]) wr.classList.add('g-hide');
    if (S.hides[id] && !S.plays[id]) card.classList.add('hideable');
    if (S.acts[id]) card.classList.add('activatable');
    if (d.kind === 'main' && S.moveTo[id] && zone !== 'hand') card.classList.add('movable');
  }
  if (apEligible(id) && (!d || d.kind === 'main' || d.kind === 'priority') && !(wr.classList.contains('eq') || wr.classList.contains('pilec'))) {   // v12: Fähigkeiten-Abzeichen (leuchtend = jetzt nutzbar, gedimmt = gerade nicht)
    const live = !!(S.acts[id] && d && (d.kind === 'main' || d.kind === 'priority'));
    wr.classList.add('has-ab'); if (S.ap && S.ap.id === id) card.classList.add('ap-src');
    wr.appendChild(h('span', { class: 'abadge ' + (live ? 'on' : 'off'), role: 'img', 'data-ab': id, 'aria-label': live ? 'Use ability' : 'View ability (not usable right now)', title: live ? 'Use ability' : 'View ability – not usable right now' }, h('span', { class: 'abi' }, boltIcon())));
  }
  if (S.sel.indexOf(id) >= 0) card.classList.add('selected');
  if (d && (d.kind === 'targets' || d.kind === 'mulligan') && candSet(d).has(id)) { card.classList.add('cand'); wr.classList.add('g-cand'); if (S.tsel.indexOf(id) >= 0) { card.classList.add('picked'); wr.classList.add('g-picked'); card.appendChild(h('div', { class: 'pickbadge', 'aria-label': 'Selected ' + (S.tsel.indexOf(id) + 1) }, S.tsel.length > 1 ? String(S.tsel.indexOf(id) + 1) : '\u2713')); } }
  const v = S.view;
  if (v.chain && v.chain.some(it => (it.targets || []).indexOf(id) >= 0)) card.classList.add('targeted');
  if (S.drag && S.drag.id === id) wr.classList.add('dragging');
  return wr;
}
const isGearCard = c => !!(c && c.defId && typeKey(ci(c.defId).type) === 'gear');
const onBoardId = id => { const l = S.loc[id]; return !!(l && isBoardZone(l.zone)); };
function equipOf(unitId) { // angelegte Gear-Karten einer Einheit (Reihenfolge wie in der Basis)
  const out = []; ((S.view && S.view.players) || []).forEach(p => (p.base || []).forEach(g => { if (g.attachedTo === unitId) out.push(g); })); return out;
}
// Einheit; traegt sie Equipment, schauen die Gear-Karten schmal versetzt hinter ihr hervor (+N-Marke), egal ob in Basis oder auf einem Battlefield
function unitSlot(c, size, zone) {
  const w = zoneCard(c, size, zone);
  const eq = isGearCard(c) || !c || !c.defId ? [] : equipOf(c.id);
  if (!eq.length) return w;
  const d = myDecision(), live = d && (d.kind === 'main' || d.kind === 'priority');
  return h('div', { class: 'uw', style: { '--n': eq.length } }, w, h('div', { class: 'eqlink', title: eq.length + ' attached gear: ' + eq.map(g => ci(g.defId).name).join(', ') }, h('i', null, '\u26d3'), eq.length > 1 ? h('b', null, '\u00d7' + eq.length) : null), eq.map((g, k) => {
    const gw = zoneCard(g, 'eq', 'base'); const inf = ci(g.defId); const comp = S.view.computed && S.view.computed[g.id];
    const bonus = comp && comp.mightBonus != null ? comp.mightBonus : inf.mightBonus;
    gw.classList.add('eqcard'); gw.style.setProperty('--k', k); gw.title = inf.name + (bonus ? ' (+' + bonus + ' Might)' : '') + ' – attached';
    gw.appendChild(h('div', { class: 'eqstrip' + (live && S.acts[g.id] ? ' act' : '') }, h('b', null, bonus ? '+' + bonus : '•'), h('span', null, inf.name)));
    return gw;
  }));
}
function unitsRow(cards, zone, size, cls) { return h('div', { class: 'units' + (cls ? ' ' + cls : ''), style: { '--n': Math.max(1, cards.length) } }, cards.map(c => unitSlot(c, size || 'board', zone))); }
// v9: freie Gear-Karten stehen in der Basis-Reihe, gleich gross wie Einheiten, gruppiert am Ende (Gear-Rahmen); gleiche Token (Gold ...) liegen als Stapel mit Zaehler
function gearGroup(gear) {
  const groups = []; const byDef = {};
  gear.forEach(c => { const inf = ci(c.defId); const tok = !!(c.token || (inf.supertypes || []).indexOf('Token') >= 0); if (!tok) { groups.push([c]); return; } (byDef[c.defId] = byDef[c.defId] || (groups.push([]), groups[groups.length - 1])).push(c); });
  return groups.map(g => {
    const lead = g.find(c => S.acts[c.id] && !c.exhausted) || g.find(c => !c.exhausted) || g[0]; const inf = ci(lead.defId);
    const gold = /^gold$/i.test(inf.name) || lead.defId === 'gold';
    const w = zoneCard(lead, 'board', 'base'); w.classList.add('gearc'); if (gold) w.classList.add('goldc');
    const ready = g.filter(c => !c.exhausted).length;
    const kids = [w, h('span', { class: 'gtag' }, gold ? 'Resource' : 'Gear')];
    if (g.length > 1) kids.push(h('span', { class: 'gcount', title: g.length + '× ' + inf.name + ' (' + ready + ' ready)' }, '×' + g.length));
    return h('div', { class: 'gslot' + (gold ? ' gold' : '') + (g.length > 1 ? ' stacked' : ''), style: { '--n': Math.min(3, g.length) }, title: g.length > 1 ? g.length + '× ' + inf.name + ' – each usable individually (' + ready + ' ready)' : inf.name }, kids);
  });
}
function baseEl(i, mine) {
  const v = S.view, p = v.players[i];
  const dests = selDests() || dragDests();
    const bpk = mine ? bfPickSet() : null, bpOk = !!(bpk && bpk.has('base'));
  const ok = mine && ((dests && dests.has('base')) || bpOk);
  const all = p.base || [], gear = all.filter(c => isGearCard(c) && !(c.attachedTo && onBoardId(c.attachedTo))), units = all.filter(c => !isGearCard(c));
  const row = h('div', { class: 'units' + (gear.length ? ' with-gear' : '') }, units.map(c => unitSlot(c, 'board', 'base')), gear.length ? h('div', { class: 'gearrow', title: 'Gear' }, gearGroup(gear)) : null);
  return h('div', Object.assign({ class: 'base ' + (mine ? 'mine' : 'opp') + (ok ? ' dest-ok' : '') + (bpOk ? ' bfpick cand' : bpk && mine ? ' bfnopick' : '') + (gear.length ? ' has-gear' : ''), 'data-base': String(i) }, mine ? { 'data-dest': 'base' } : {}, bpOk ? { role: 'button', tabindex: '0', 'aria-label': 'Choose your base', 'data-bfpick': 'base' } : {}),
    bpOk ? h('div', { class: 'bf-choose', 'aria-hidden': 'true' }, 'Choose') : null,
    h('div', { class: 'zlabel' }, mine ? 'Your base' : 'Base of ' + p.name), row);
}
function pilesEl(i) {
  const v = S.view, p = v.players[i];
  const d = myDecision(); const cs = candSet(d);
  const trashCand = d && (p.trash || []).some(c => cs.has(c.id));
  const bn = (p.banished || []).length;
  const tr = p.trash || []; const top = tr.length ? tr[tr.length - 1] : null;
  const trInner = top ? h('div', { class: 'pstack' }, (() => { const w = cardEl(top, { size: 'pilec', noId: true }); w.classList.add('pk'); return w; })()) : h('div', { class: 'pstack' }, h('div', { class: 'cw pilec pk empty' }));
  const mineP = i === v.me && d && (d.kind === 'main' || d.kind === 'priority');
  const trPlay = mineP ? tr.filter(c => S.plays[c.id]).length : 0, bnPlay = mineP ? (p.banished || []).filter(c => S.plays[c.id]).length : 0;
  return h('div', { class: 'piles' },
    stackPile('Deck', p.deckCount != null ? p.deckCount : (p.deck || []).length, 'deck', i, 'pilec', 'Main deck'),
    pileEl('Trash', tr.length, { click: true, cand: trashCand, cls: 'stackp' + (trPlay ? ' playable-pile' : ''), title: trPlay ? 'View trash – ' + trPlay + ' card(s) playable via Flow' : 'View trash', inner: trInner, attrs: { 'data-pile': 'trash', 'data-owner': i, 'data-pk': 'trash' } }),
    trPlay ? h('div', { class: 'pbadge flow', 'data-pile': 'trash', 'data-owner': i, title: trPlay + ' card(s) in the trash playable (Flow)' }, 'Flow ' + trPlay) : null,
    bn ? pileEl('Banished', bn, { click: true, cls: bnPlay ? 'playable-pile' : '', title: bnPlay ? 'Banished – ' + bnPlay + ' card(s) playable' : 'Banished cards', attrs: { 'data-pile': 'banished', 'data-owner': i } }) : null);
}
function baseRow(i, mine) {
  const p = S.view.players[i];
  return h('div', { class: 'brow ' + (mine ? 'me' : ally(i, S.view.me) ? 'mate' : 'opp') + (prioOf(i) ? ' prio' : ''), 'data-seat': String(i) },
    h('div', { class: 'zones hrz' + (p.legend && p.legend.exhausted ? ' h-exh' : '') + ((p.legend && S.acts[p.legend.id]) || (p.championZone && S.acts[p.championZone.id]) ? ' h-rdy' : '') },
      zoneCard(p.legend, 'hand', 'legend'), zoneCard(p.championZone, 'hand', 'championZone'),
      h('div', { class: 'hero-cap' }, h('b', null, mine ? 'You' : p.name), h('span', null, (p.points || 0) + ' pts'))),
    pilesEl(i), runeLane(p, i, seatCls(i)), baseEl(i, mine));
}
// Handreihenfolge (pro Spiel gemerkt): neue Karten hinten, gespielte fallen heraus
function orderedHand(p) {
  const hand = (p.hand || []).slice(); const ord = S.handOrder || (S.handOrder = []); const have = new Set(hand.map(c => c.id));
  S.handOrder = ord.filter(id => have.has(id)); const seen = new Set(S.handOrder); hand.forEach(c => { if (!seen.has(c.id)) S.handOrder.push(c.id); });
  const pos = {}; S.handOrder.forEach((id, i) => { pos[id] = i; });
  if (S.handSplit) { const gi = c => HS_KEYS.indexOf(handTypeOf(c)); return hand.sort((a, b) => gi(a) - gi(b) || pos[a.id] - pos[b.id]); }   // Gruppen Units | Spells | Gear | Other, innerhalb die eigene Reihenfolge
  return hand.sort((a, b) => pos[a.id] - pos[b.id]);
}
// Kartentyp-Farben/Icons (Hand): immer als Reiter an der Karte, im Gruppenmodus zusaetzlich als Ueberschriften
const HS_KEYS = ['unit', 'spell', 'gear', 'other'];
const HS = {
  unit: { label: 'Units', one: 'Unit', ico: '\u2694', tip: 'Units stay on the board, fight and hold battlefields.' },
  spell: { label: 'Spells', one: 'Spell', ico: '\u2726', tip: 'Spells resolve once, then go to your trash.' },
  gear: { label: 'Gear', one: 'Gear', ico: '\u2699', tip: 'Gear attaches to a unit (equip) and boosts it.' },
  other: { label: 'Other', one: 'Other', ico: '\u25C6', tip: 'Other cards.' }
};
function handTypeOf(c) { const i = ci(c.defId); const k = typeKey(i && i.type); return k === 'unit' || k === 'token' || k === 'champion unit' || /unit/.test(k) ? 'unit' : k === 'spell' || /spell/.test(k) ? 'spell' : k === 'gear' || /gear|equip/.test(k) ? 'gear' : 'other'; }
function setHandSplit(on) { S.handSplit = !!on; lsSet('rb.handsplit', on ? '1' : '0'); try { applyScale(); } catch (e) { /* ignore */ } refresh(); }
let hgTimer = 0;
function layoutHandGroups(tbl, again) {   // Ueberschriften der Gruppen oberhalb der Karten ausrichten (nach dem Layout; Handy-Faecher/Resize setzen spaeter nach -> erneut)
  if (!again) { clearTimeout(hgTimer); hgTimer = setTimeout(() => { layoutHandGroups(null, true); hgTimer = setTimeout(() => layoutHandGroups(null, true), 350); }, 150); }
  const hm = (tbl || S.el.table) && (tbl || S.el.table).querySelector('.hand-me'); if (!hm) return; const gl = hm.querySelector('.hand-groups'); if (!gl) return;
  const base = hm.getBoundingClientRect(); const cws = Array.from(hm.querySelectorAll('.handrow > .cw[data-ty]')); const by = {};
  cws.forEach(w => { const r = w.getBoundingClientRect(); if (!r.width) return; const k = w.getAttribute('data-ty'); const g = by[k] || (by[k] = { l: 1e9, r: -1e9, n: 0 }); g.l = Math.min(g.l, r.left); g.r = Math.max(g.r, r.right); g.n++; });
  Array.from(gl.children).forEach(ch => { const g = by[ch.getAttribute('data-ty')]; if (!g) { ch.style.display = 'none'; return; } ch.style.display = ''; ch.style.left = (g.l - base.left).toFixed(0) + 'px'; ch.style.width = Math.max(40, g.r - g.l).toFixed(0) + 'px'; });
}
function handGroupsEl(hnd) {
  const cnt = {}; hnd.forEach(c => { const k = handTypeOf(c); cnt[k] = (cnt[k] || 0) + 1; });
  return h('div', { class: 'hand-groups', 'aria-label': 'Hand groups' }, HS_KEYS.filter(k => cnt[k]).map(k => h('div', { class: 'hg hg-' + k, 'data-ty': k, title: HS[k].label + ': ' + HS[k].tip, onpointerdown: ev => ev.stopPropagation(), onclick: ev => { ev.stopPropagation(); toast(HS[k].label + ': ' + HS[k].tip, 'info'); } },
    h('i', { class: 'hg-i', 'aria-hidden': 'true' }, HS[k].ico), h('b', null, HS[k].label), h('em', null, cnt[k]), h('small', null, HS[k].tip))));
}
function splitBtn() {
  return h('button', { class: 'hand-split' + (S.handSplit ? ' on' : ''), type: 'button', 'data-act': 'hand-split', 'aria-pressed': S.handSplit ? 'true' : 'false', title: 'Group your hand by card type (Units | Spells | Gear) with short explanations',
    onpointerdown: ev => ev.stopPropagation(), onclick: ev => { ev.stopPropagation(); setHandSplit(!S.handSplit); } }, '\u25A4 Groups');
}
function sortHand(mode) {
  const v = S.view; if (!v) return; const hand = orderedHand(v.players[v.me]); const tr = { unit: 0, token: 0, gear: 1, spell: 2 };
  const en = c => { const i = ci(c.defId); return i && i.energy != null ? i.energy : 99; }, ty = c => { const k = typeKey(ci(c.defId).type); return tr[k] != null ? tr[k] : 3; }, nm = c => ci(c.defId).name || '';
  hand.sort(mode === 'type' ? (a, b) => ty(a) - ty(b) || en(a) - en(b) || nm(a).localeCompare(nm(b)) : (a, b) => en(a) - en(b) || ty(a) - ty(b) || nm(a).localeCompare(nm(b)));
  S.handOrder = hand.map(c => c.id); S.handSort = mode; refresh();
}
function sortBtn() {
  return h('button', { class: 'hand-sort', type: 'button', 'data-act': 'hand-sort', title: 'Sort your hand (you can also drag cards left/right to reorder)', onpointerdown: ev => ev.stopPropagation(),
    onclick: ev => { ev.stopPropagation(); showPopover(ev.currentTarget, 'Sort hand', [{ label: 'By cost', sub: 'cheapest first', run: () => sortHand('cost') }, { label: 'By type', sub: 'units, gear, spells', run: () => sortHand('type') }]); } }, '⇅ Sort');
}
function handEl(p) {
  const hnd = orderedHand(p); const n = hnd.length;
  const mid = (n - 1) / 2;
  return h('div', { class: 'handrow' }, hnd.map((c, k) => {
    const w = zoneCard(c, 'hand', 'hand'); const off = k - mid; const ty = handTypeOf(c); w.setAttribute('data-ty', ty);
    if (k > 0 && S.handSplit && ty !== handTypeOf(hnd[k - 1])) w.classList.add('hs-first');
    if (w.appendChild) w.appendChild(h('i', { class: 'tytab', 'aria-hidden': 'true' }, h('u', null, HS[ty].ico), h('span', null, HS[ty].one)));
    w.style.setProperty('--rot', (off * 1.5) + 'deg'); w.style.setProperty('--dy', (off * off * 0.07) + 'em');
    w.style.zIndex = k + 1; return w;
  }));
}
function sideMight(bf, who) { // Gesamtmacht einer Seite im Kampf
  let s = 0; (bf.units || []).forEach(u => { if (!ally(u.controller, who)) return; const c = S.view.computed && S.view.computed[u.id]; if (u.stunned) return; s += c && c.might != null ? c.might : 0; });
  return s;
}
// v13: Gesamt-Might je Seite auf einem Battlefield (Summe der aktuellen Might, Anzahl Einheiten), farbig je Spieler; die vorne liegende Seite leuchtet
function sideTotal(bf, who) {
  let sum = 0, n = 0; const rows = [];
  (bf.units || []).forEach(u => {
    if (!ally(u.controller, who)) return; const c = S.view.computed && S.view.computed[u.id]; const inf = ci(u.defId);
    const m = c && c.might != null ? c.might : (u.might || 0), st = !!u.stunned, parts = [];
    if (inf.might != null && m !== inf.might) { parts.push('printed ' + inf.might); if (c && c.equipBonus > 0) parts.push('+' + c.equipBonus + ' gear'); if (u.buffed) parts.push('+1 buff'); }
    if (st) parts.push('stunned: deals no damage');
    rows.push({ name: inf.name, might: m, eff: st ? 0 : m, note: parts.join(', ') }); if (!st) sum += m; n++;
  });
  return { sum, n, rows };
}
function sideTip(t, who, label) {
  if (!t.n) return label + ': no units here';
  return label + ': Might ' + t.sum + ' from ' + t.n + ' unit' + (t.n === 1 ? '' : 's') + '\n' + t.rows.map(r => '• ' + r.name + ' ' + r.eff + (r.note ? ' (' + r.note + ')' : '')).join('\n');
}
// Hidden cards / deployed gear of a battlefield: tags under the name plate, chips in the summary pill, lines in the lane tooltips
function bfExtraList(bf) {
  const me = S.view.me, out = [], who = p => p === me ? 'yours' : pn(p) + "'s";
  if ((bf.hidden || []).length) out.push({ k: 'hid', n: bf.hidden.length, mine: bf.hidden.some(c => ally(c.owner, me)), tip: 'Hidden (face down): ' + bf.hidden.map(c => who(c.owner) + (c.defId && !c.hidden ? ' – ' + ci(c.defId).name : '')).join(', ') });
  if ((bf.gear || []).length) out.push({ k: 'gear', n: bf.gear.length, mine: bf.gear.some(c => ally(c.controller != null ? c.controller : c.owner, me)), tip: 'Deployed gear: ' + bf.gear.map(c => ci(c.defId).name + ' (' + who(c.controller != null ? c.controller : c.owner) + ')').join(', ') });
  return out;
}
function bfExtraTip(bf) { return bfExtraList(bf).map(x => '\n' + x.tip).join(''); }
const hidFoe = (bf, x) => x.k === 'hid' && !(bf.hidden || []).some(c => ally(c.owner, S.view.me)) ? ' foe' : '';   // only enemy cards hidden here
function bfTagsEl(bf) {
  const l = bfExtraList(bf); if (!l.length) return null;
  return h('div', { class: 'bf-tags' }, l.map(x => h('span', { class: 'bf-tag ' + x.k + hidFoe(bf, x), title: x.tip }, x.k === 'hid' ? eyeSlashIcon(11) : h('u', null, '\u2699'), h('b', null, x.n), h('span', null, x.k === 'hid' ? ' hidden' : ' gear'))));
}
function bfSumEl(bf) {
  const v = S.view, me = v.me, o = sideTotal(bf, foeI()), m = sideTotal(bf, me), ext = bfExtraList(bf); if (!o.n && !m.n && !ext.length) return null;
  const extra = ext.map(x => h('span', { class: 'bsx ' + x.k + hidFoe(bf, x), title: x.tip, 'data-bsx': x.k }, x.k === 'hid' ? eyeSlashIcon(11) : h('u', null, '\u2699'), h('b', null, x.n)));
  S.sumPrev = S.sumPrev || {}; S.sumBump = S.sumBump || {}; const now = performance.now();
  const sd = v.showdown && v.showdown.bf === bf.id ? v.showdown : null;
  const open = (ev, t, label) => { ev.stopPropagation(); if (!t.n) return; showPopover(ev.currentTarget, label + ': ' + t.sum + ' Might', t.rows.map(r => ({ label: r.name + '  ' + r.eff, sub: r.note, cls: 'bs-row', run: () => {} }))); };
  const chip = (k, t, who) => {
    const key = bf.id + ':' + k, prev = S.sumPrev[key]; let tw = null; if (prev !== undefined && prev !== t.sum) { S.sumBump[key] = { t: now, up: t.sum > prev }; tw = prev; } S.sumPrev[key] = t.sum;
    const bp = S.sumBump[key] && now - S.sumBump[key].t < 900 ? S.sumBump[key] : null; const lead = t.sum > (k === 'me' ? o.sum : m.sum); const label = who === me ? (isTeam(v) ? 'Your team' : 'Your side') : isTeam(v) ? 'Opponents' : pn(who) + "'s side";
    return h('span', { 'data-from': tw, class: 'bs bs-' + k + (lead ? ' lead' : '') + (t.n ? '' : ' none') + (bp ? ' bump ' + (bp.up ? 'up' : 'dn') : ''), 'data-sum': k, title: sideTip(t, who, label) + bfExtraTip(bf), onclick: ev => open(ev, t, label) },
      h('i', { class: 'bs-ic' }, '⚔'), h('b', null, t.sum));
  };
  if (sd && sd.combat) {   // Kampf: eine Zeile "4 vs 2"
    const cm = chip('me', m, me), co = chip('opp', o, foeI());
    return h('div', { class: 'bf-sum vs', 'aria-label': 'Combat Might: yours vs opponent' }, cm, h('em', { class: 'bs-vs' }, 'vs'), co);
  }
  return h('div', { class: 'bf-sum', 'aria-label': 'Total Might at this battlefield' }, o.n || m.n ? chip('opp', o, foeI()) : h('span'), extra.length ? h('span', { class: 'bsx-col' }, extra) : null, o.n || m.n ? chip('me', m, me) : h('span'));
}
function sdBanner(sd) { // v9: Showdown/Kampf an diesem Battlefield: Banner + Weiter/Passen-Knopf direkt hier
  const v = S.view, d = myDecision(); const pass = d && d.kind === 'priority' && (v.legal || []).find(a => a.type === 'pass');
  const lab = (v.chain && v.chain.length) ? 'Pass' : 'Continue';
  return h('div', { class: 'sd-banner' + (sd.combat ? ' combat' : '') }, h('b', null, sd.combat ? '⚔ Combat here' : '⚑ Showdown here'),
    sd.combat && sd.attacker != null ? h('small', { class: 'sd-who', title: 'Attacker: ' + (sd.attacker === v.me ? 'You' : pn(sd.attacker)) }, 'Atk: ' + (sd.attacker === v.me ? 'You' : pn(sd.attacker))) : null,
    h('small', { class: 'sd-state', title: pass ? lab + ' (main action button)' : '' }, pass ? 'Your call' : (d ? '' : isTeam(v) && v.decision ? pn(v.decision.player) + ' to act' : 'Opponent\'s turn')));   // eine Hauptaktion: der grosse Knopf unten rechts (Continue / Pass)
}
function bfEl(bf) {
  const v = S.view, me = v.me; const inf = ci(bf.card.defId);
  const ctl = bf.controller == null ? 'none' : ally(bf.controller, me) ? 'me' : 'opp';
  const dests = selDests() || dragDests();
  const ok = dests && dests.has(bf.id);
  const d = myDecision(); const pks = bfPickSet(); const cand = !!(d && (candSet(d).has(bf.id) || (pks && pks.has(bf.id))));
  const sd = v.showdown && v.showdown.bf === bf.id ? v.showdown : null;
  const oppU = (bf.units || []).filter(u => !ally(u.controller, me)), myU = (bf.units || []).filter(u => ally(u.controller, me));
  const ctlLabel = ctl === 'none' ? 'Uncontrolled' : bf.controller === me ? 'You control' : pn(bf.controller) + ' controls';
  const cardW = cardEl(bf.card, { size: 'bfc', zone: 'bfcard' });
  cardW.classList.add('bfc');
  const comb = sd && sd.combat;
  const barts = imgOf(bf.card.defId);   // Arena 2: official battlefield art as the lane backdrop (CSS var, cover-cropped)
  return h('div', Object.assign({ class: 'bf ctl-' + ctl + (bf.card.token ? ' tokbf' : '') + (S.ambBf && S.ambBf.has(bf.id) ? ' amb-ok' : '') + (bf.replaced ? ' replaced' : '') + (bf.contested ? ' contested' : '') + (ok ? ' dest-ok' : '') + (cand ? ' cand' + (pks ? ' bfpick' : '') + (S.tsel.indexOf(bf.id) >= 0 ? ' picked' : '') : (pks ? ' bfnopick' : '')) + (sd ? ' sd' : '') + (comb ? ' combat' : '') + (barts ? ' has-art' : ''), 'data-bf': bf.id, 'data-dest': bf.id, 'data-target-id': bf.id }, barts ? { style: { '--bfart': 'url("' + barts + '")' } } : {}, cand && pks ? { role: 'button', tabindex: '0', 'aria-label': 'Choose ' + inf.name, 'data-bfpick': bf.id } : {}),
    cand && pks ? h('div', { class: 'bf-choose', 'aria-hidden': 'true' }, S.tsel.indexOf(bf.id) >= 0 ? 'Chosen' : 'Choose') : null,
    h('div', { class: 'bf-card' },
      h('div', { class: 'bf-name', title: inf.name + bfExtraTip(bf) }, inf.name),
      h('div', { class: 'bf-tagslot' }, bfTagsEl(bf)),
      bf.replaced && bf.replaced.defId ? h('div', { class: 'bf-repl', 'data-def-id': bf.replaced.defId, title: 'Replaced: ' + ci(bf.replaced.defId).name + ' (swaps back as soon as the token effect allows it)' }, h('i', null, '↺'), ' replaced: ' + snip(ci(bf.replaced.defId).name, 16)) : (bf.card.token ? h('div', { class: 'bf-repl tok', title: 'Token battlefield' }, 'Token') : null),
      h('div', { class: 'bfwrap' },
        cardW),
      (bf.gear || []).length ? h('div', { class: 'bf-gear', title: 'Gear at this battlefield (Deploy)' }, (bf.gear || []).map(g => { const w = zoneCard(g, 'gear', bf.id), own = ally(g.controller != null ? g.controller : g.owner, me);
        w.classList.add('dpl', own ? 'mine' : 'opp'); w.appendChild(h('i', { class: 'dpl-stand', 'aria-hidden': 'true' }, h('u', null, '\u2699'), h('b', null, 'Deploy'))); return w; })) : null,
      ['opp', 'me'].map(side => { const hs = (bf.hidden || []).filter(c => ally(c.owner, me) === (side === 'me')); return hs.length ? h('div', { class: 'bf-hid ' + side + '-side', title: side === 'me' ? 'Your facedown cards (Hidden)' : 'Enemy facedown cards (Hidden)' }, h('div', { class: 'hid-lab' }, eyeSlashIcon(12), side === 'me' ? 'Hidden' : 'Enemy'), hs.map(hc => {
        const mineH = hc.owner === me && !hc.hidden;
        const w = mineH ? zoneCard(hc, 'hid', 'hidden') : backEl('hid', hc.id); const dd = myDecision(), now = mineH && !!(dd && (dd.kind === 'main' || dd.kind === 'priority') && S.plays[hc.id]);
        w.classList.add('hid-slot', mineH ? 'mine' : 'opp', ally(hc.owner, me) ? 'own-me' : 'own-opp'); if (now) w.classList.add('react-now'); w.title = mineH ? 'Hidden (face down) – ' + ci(hc.defId).name + '. Only you can see it; you can play it later for free on this battlefield' + (now ? ' (playable now as a Reaction, free).' : '.') : 'Facedown card of ' + pn(hc.owner);
        w.appendChild(h('span', { class: 'hid-cover', 'aria-hidden': 'true' }, h('i', { class: 'hid-rune' }), h('i', { class: 'hid-emb' }, eyeSlashIcon(30)), h('i', { class: 'hid-shim' }), h('span', { class: 'hid-ribbon' }, mineH ? 'Hidden' : ally(hc.owner, me) ? 'Ally' : 'Enemy')));
        w.style.setProperty('--hid-rim', seatCol(hc.owner));   // rim = owner (2v2: one colour per player)
        w.appendChild(h('span', { class: 'hid-badge', 'aria-hidden': 'true' }, ally(hc.owner, me) ? eyeSlashIcon(11) : h('b', { class: 'hid-foe' }, '⚔')));
        if (mineH) w.appendChild(h('span', { class: 'hid-peek', 'aria-hidden': 'true' }, cardEl({ defId: hc.defId, id: 'hp' + hc.id }, { size: 'tgt', noId: true, defOnly: true })));
        if (now) w.appendChild(h('span', { class: 'hid-play' }, 'Free Reaction'));
        return w; })) : null; })),
    sd ? sdBanner(sd) : null, bfSumEl(bf),
    h('div', { class: 'bf-main' },
      h('div', { class: 'bf-side opp' }, unitsRow(oppU, bf.id)),
      h('div', { class: 'bf-mid' },
        h('div', { class: 'bf-l' }, h('span', { class: 'flag ctl' }, h('i', { class: 'cdot' }), ctlLabel), bf.contested ? h('span', { class: 'flag cont' }, 'contested') : null),
        h('div', { class: 'bf-r' }, sd ? h('span', { class: 'flag sd' }, (sd.combat ? '⚔ Combat' : 'Showdown')) : null,
          sd ? h('small', null, 'Focus: ' + (sd.focus === me ? 'You' : pn(sd.focus))) : null,
          sd && sd.attacker != null ? h('small', null, 'Attacker: ' + (sd.attacker === me ? 'You' : pn(sd.attacker))) : null)),
      h('div', { class: 'bf-side me' }, unitsRow(myU, bf.id))));
}
const oppOrder = i => (i - S.view.me + 4) % 4;   // 2v2: the next player sits on the left, the previous one on the right
function teamRows(v, mine) { // 2v2: two half-width seats per side (you + teammate at the bottom, both opponents on top)
  const seats = mine ? [v.me, v.mate] : v.opponents.slice().sort((a, b) => oppOrder(a) - oppOrder(b));
  const rr = h('div', { class: 't2-pair t2-runes ' + (mine ? 'me' : 'opp') }, seats.map(i => runeRow(v.players[i], i, seatCls(i))));
  const br = h('div', { class: 't2-pair t2-bases ' + (mine ? 'me' : 'opp') }, seats.map(i => baseRow(i, i === v.me)));
  return mine ? [br, rr] : [rr, br];
}
function teamTools() { // invite the teammate (CR 316.5.b.1) and show hands (CR 491.8.f)
  const v = S.view, me = v.me, mate = v.mate, p = v.players[mate], mine = v.players[me];
  const inv = (v.legal || []).some(a => a.type === 'invite');
  const shown = (p.hand || []).filter(c => c.defId), n = p.handCount != null ? p.handCount : (p.hand || []).length;
  const over = v.phase === 'gameover' || v.phase === 'mulligan' || !!v.setup;
  if (over) return null;
  return h('div', { class: 't2-tools' },
    inv ? h('button', { class: 'btn sm primary', 'data-act': 'invite', title: 'Pass priority to ' + pn(mate) + ' so they can play a spell or use an ability during your turn', onclick: () => send({ type: 'invite' }) }, 'Invite ' + pn(mate)) : null,
    h('button', { class: 'btn sm' + (mine.shareHand ? ' on' : ''), 'data-act': 'share-hand', 'aria-pressed': mine.shareHand ? 'true' : 'false', title: 'Teammates may show each other their hands. Opponents never see them.', onclick: () => send({ type: 'shareHand', on: !mine.shareHand }) }, mine.shareHand ? 'Your hand: shown to ally' : 'Show my hand to ally'),
    h('div', { class: 't2-mhand', title: pn(mate) + (shown.length ? ' shows you their hand' : ' keeps their hand private') }, h('small', null, pn(mate) + ' · ' + n + (n === 1 ? ' card' : ' cards') + (shown.length || !n ? '' : ' (not shown)')),
      shown.length ? h('div', { class: 't2-mcards' }, shown.map(c => cardEl({ defId: c.defId, id: 'mh' + c.id }, { size: 'tgt', noId: true, defOnly: true }))) : null));
}
function renderTable() {
  const v = S.view, E = S.el, me = v.me, opp = 1 - me; const pt = S.pf ? () => performance.now() : () => 0, tp = (k, t0) => { if (S.pf) { const P = S.pfp = S.pfp || {}, d = performance.now() - t0, e = P[k] = P[k] || [0, 0]; e[0] += d; e[1] = Math.max(e[1], d); } }; let tt = pt();
  const mp = v.players[me], op = v.players[opp];
  const dcs0 = myDecision();
  const tbl = h('div', { class: 'table' + (isTeam(v) ? ' t2' : '') + (S.drag && S.drag.spell ? ' drop-any' : '') + (dcs0 && dcs0.isCost ? ' cost-sel' : '') + (dcs0 && dcs0.kind === 'targets' && /^(Equip|Weaponmaster|Quick-Draw)/i.test(dcs0.prompt || '') ? ' equip-sel' : '') + (v.active === me ? ' my-turn' : ' opp-turn') },
    hallEl(),
    h('div', { class: 'bd3d' },
      h('i', { class: 'bd-front', 'aria-hidden': 'true' }),
      h('div', { class: 'tboard' },
        h('i', { class: 'bd-orn tl' }), h('i', { class: 'bd-orn tr' }), h('i', { class: 'bd-orn bl' }), h('i', { class: 'bd-orn br' }),
        isTeam(v) ? teamRows(v, false) : [runeRow(op, opp, 'opp'), baseRow(opp, false)],
        h('div', { class: 'lanes n' + v.battlefields.length }, (me & 1 ? v.battlefields.slice().reverse() : v.battlefields).map(bfEl)),   // real table: the battlefield on the host's left is on the guest's right (point symmetry)
        isTeam(v) ? teamRows(v, true) : [baseRow(me, true), runeRow(mp, me, 'me')],
        h('i', { class: 'bd-light' }))),
    isTeam(v) ? teamTools() : null,
    isTeam(v) ? v.opponents.slice().sort((a, b) => oppOrder(a) - oppOrder(b)).map(i => oppHand(v.players[i], i)) : oppHand(op),
    h('div', { class: 'hand-me' + (S.handSplit ? ' hs-on' : '') }, handEl(mp), S.handSplit ? handGroupsEl(mp.hand || []) : null, (mp.hand || []).length > 1 ? sortBtn() : null, (mp.hand || []).length > 0 ? splitBtn() : null));
  tp('t.build', tt); tt = pt();
  if (E.table.classList.contains('table') && E.table.firstChild && !E.table.querySelector(':scope > .loading')) morphEl(E.table, tbl); else { E.table.replaceWith(tbl); E.table = tbl; }
  const tblNew = E.table;
  tp('t.morph', tt); tt = pt(); fitAll(tblNew); layoutHandGroups(tblNew); tweenSums(tblNew); tp('t.fit', tt); tt = pt(); syncScenes(); tp('t.scenes', tt);
  if (S.peek) applyPeek(S.peek);
}
// Touch: erstes Antippen einer Handkarte hebt sie vergroessert ins Bild (Text lesbar), das zweite Antippen / Ziehen spielt sie
function clearPeek() { S.peek = null; S.peekAx = null; if (S.el.table) S.el.table.querySelectorAll('.handrow .cw.peek').forEach(w => { w.classList.remove('peek'); w.style.removeProperty('--px'); w.style.transition = ''; }); }
// Die vergroesserte Karte bleibt beim Blaettern an derselben Bildschirmstelle (Anker S.peekAx); Wischen verschiebt sie wie ein Karussell mit dem Finger.
function peekCw(id) { let r = null; if (S.el.table) S.el.table.querySelectorAll('.handrow .cw').forEach(w => { if (w.firstChild && w.firstChild.getAttribute && w.firstChild.getAttribute('data-card-id') === id) r = w; }); return r; }
function peekSlotCx(w) { const op = w.offsetParent; if (op) { const r = op.getBoundingClientRect(); return r.left - op.scrollLeft + w.offsetLeft + w.offsetWidth / 2; } const r = w.getBoundingClientRect(); return r.left + r.width / 2; }   // ohne Transformationen (offsetLeft)
function peekBounds(w) {
  const sc = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--peeks')) || 1.5; const hm = S.el.table.querySelector('.hand-me'); const hr = hm ? hm.getBoundingClientRect() : { left: 0, right: window.innerWidth };
  const lo = Math.max(4, hr.left), hi = Math.min(window.innerWidth - 4, hr.right), half = w.offsetWidth * sc / 2; return { lo: lo + half, hi: hi - half, half, sc };
}
function applyPeek(id) {
  const tbl = S.el.table; if (!tbl) return; if (S.hb && S.hb.on) return; let found = false;
  tbl.querySelectorAll('.handrow .cw').forEach(w => {
    const on = !!id && !!w.firstChild && w.firstChild.getAttribute && w.firstChild.getAttribute('data-card-id') === id;
    const had = w.classList.contains('peek'); const px0 = w.style.getPropertyValue('--px');
    w.classList.remove('peek'); w.style.removeProperty('--px'); w.style.transition = '';
    if (!on) return;
    found = true; const cx = peekSlotCx(w), B = peekBounds(w);
    if (S.peekAx == null) S.peekAx = clamp(cx, B.lo, Math.max(B.lo, B.hi));
    w.style.setProperty('--px', (S.peekAx - cx).toFixed(1) + 'px'); w.classList.add('peek'); void had; void px0;
  });
  if (!found) { S.peek = null; S.peekAx = null; }
}
// Wischen in der vergroesserten Hand: die Karte folgt dem Finger (Wischen nach links = naechste, rechte Karte kommt von rechts herein)
function peekDrag(dx) {
  const b = S.hb; if (!b || !S.peek) return; const ids = b.ids || (b.ids = (S.view.players[S.view.me].hand || []).filter(c => c.defId).map(c => c.id)); const cur = ids.indexOf(S.peek); if (cur < 0) return;
  const wc = peekCw(S.peek); if (!wc) return; const dir = dx < 0 ? 1 : -1, nid = ids[cur + dir] || null, wn = nid ? peekCw(nid) : null;
  if (b.nid && b.nid !== nid) { const wo = peekCw(b.nid); if (wo) { wo.classList.remove('peek'); wo.style.removeProperty('--px'); wo.style.transition = ''; } }
  b.nid = nid; b.wn = wn; b.dir = dir;
  if (!b.slot) { b.slot = {}; ids.forEach(i => { const w = peekCw(i); if (w) b.slot[i] = peekSlotCx(w); }); b.stride = wc.getBoundingClientRect().width + 10; }
  const base = S.peekAx - b.slot[S.peek]; b.dx = dx;
  wc.style.transition = 'none'; wc.style.setProperty('--px', (base + (wn ? dx : dx * .3)).toFixed(1) + 'px');
  if (wn) { wn.classList.add('peek'); wn.style.transition = 'none'; wn.style.setProperty('--px', (S.peekAx - b.slot[nid] + dir * b.stride + dx).toFixed(1) + 'px'); }
}
function peekRelease(b) {
  const wc = S.peek && peekCw(S.peek), wn = b.wn, nid = b.nid; if (!wc) return; const dt = Math.max(1, performance.now() - (b.t0 || 0)), dx = b.dx || 0;
  const go = !!wn && (Math.abs(dx) > b.stride * .28 || (Math.abs(dx) > 18 && Math.abs(dx) / dt > .35)); const base = S.peekAx - b.slot[S.peek];
  const T = 'transform .22s cubic-bezier(.2,.8,.3,1)'; wc.style.transition = T; if (wn) wn.style.transition = T;
  if (go) { wc.style.setProperty('--px', (base - b.dir * b.stride).toFixed(1) + 'px'); wn.style.setProperty('--px', (S.peekAx - b.slot[nid]).toFixed(1) + 'px'); try { if (navigator.vibrate && RB.Mobile && RB.Mobile.vib !== false) navigator.vibrate(8); } catch (x) { /* ignore */ } }
  else { wc.style.setProperty('--px', base.toFixed(1) + 'px'); if (wn) wn.style.setProperty('--px', (S.peekAx - b.slot[nid] + b.dir * b.stride).toFixed(1) + 'px'); }
  setTimeout(() => { if (go) S.peek = nid; if (S.peek) applyPeek(S.peek); else clearPeek(); if (!go && wn) { wn.classList.remove('peek'); wn.style.removeProperty('--px'); wn.style.transition = ''; } }, 240);
}
function tweenSums(tbl) { // Might-Summen zaehlen animiert hoch/runter
  tbl.querySelectorAll('.bs[data-from]').forEach(el => {
    const from = +el.getAttribute('data-from'); el.removeAttribute('data-from'); const b = el.querySelector('b'); if (!b || !S.fxOn) return; const to = +b.textContent; if (!isFinite(from) || from === to) return;
    const t0 = performance.now(), D = 420 + Math.min(300, Math.abs(to - from) * 40); b.textContent = String(from);
    const tick = now => { const k = clamp((now - t0) / D, 0, 1), e = 1 - Math.pow(1 - k, 3); if (!b.isConnected) return; b.textContent = String(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(tick); else b.textContent = String(to); };
    requestAnimationFrame(tick);
  });
}
function fitAll(tbl) { // gestapelt: erst alle Schreibzugriffe, dann alle Lesezugriffe, dann Schreiben (ein Layout statt eines je Reihe)
  const boxes = Array.from(tbl.querySelectorAll('.units, .runes, .handrow, .backrow'));
  boxes.forEach(b => { if (b.style.getPropertyValue('--ov')) b.style.removeProperty('--ov'); });
  const jobs = boxes.map(box => {
    const kids = Array.from(box.children).filter(c => c.offsetWidth > 0); if (kids.length < 2) return null;
    let sum = 0; kids.forEach(c => { sum += c.offsetWidth; });
    return { box, n: kids.length, w0: kids[0].offsetWidth, avail: box.clientWidth - 2 - 14 * box.querySelectorAll(':scope > .hs-first').length - (box.classList.contains('handrow') ? Math.round(kids[0].offsetWidth * 0.3) : 0), sum, gap: box.classList.contains('handrow') ? 6 : 3 };
  });
  jobs.forEach(j => { if (!j) return; const ov = (j.avail - j.sum) / (j.n - 1); if (ov < j.gap) j.box.style.setProperty('--ov', Math.max(ov, -j.w0 * 0.9).toFixed(1) + 'px'); });
}

/* ------------------------------------------------------------------ Spielstart: Wuerfel -> Wer faengt an -> Battlefield-Wahl -> Aufdecken */
// Zwei W20 rollen in echtem 3D (Ikosaeder, Canvas 2D); die Endlage dreht die Gewinnerzahl zur Kamera.
const ICO = (function () {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const N = F.map(f => { const m = [0, 1, 2].map(k => (V[f[0]][k] + V[f[1]][k] + V[f[2]][k]) / 3); const l = Math.hypot(m[0], m[1], m[2]); return m.map(x => x / l); });
  const num = new Array(20).fill(0); let k = 1;
  for (let i = 0; i < 20; i++) { if (num[i]) continue; let j = 0; for (; j < 20; j++) if (N[j][0] * N[i][0] + N[j][1] * N[i][1] + N[j][2] * N[i][2] < -.99) break; num[i] = k; num[j] = 21 - k; k++; }
  const face = {}; num.forEach((n, i) => { face[n] = i; });
  return { V, F, N, num, face };
})();
const m3 = {
  mul(A, B) { const C = []; for (let i = 0; i < 3; i++) { C[i] = []; for (let j = 0; j < 3; j++) C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]; } return C; },
  vec(M, v) { return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]]; },
  aa(a, ang) { const c = Math.cos(ang), s2 = Math.sin(ang), t = 1 - c, x = a[0], y = a[1], z = a[2]; return [[t * x * x + c, t * x * y - s2 * z, t * x * z + s2 * y], [t * x * y + s2 * z, t * y * y + c, t * y * z - s2 * x], [t * x * z - s2 * y, t * y * z + s2 * x, t * z * z + c]]; },
  cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
  fromTo(a, b) { const c = m3.cross(a, b), l = Math.hypot(c[0], c[1], c[2]), d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if (l < 1e-6) return d > 0 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : m3.aa([0, 1, 0], Math.PI); return m3.aa([c[0] / l, c[1] / l, c[2] / l], Math.atan2(l, d)); }
};
function dieFinal(value) { // Rotation, die die Flaeche mit der Zahl zur Kamera dreht, Zahl aufrecht
  const fi = ICO.face[value], A = m3.fromTo(ICO.N[fi], [0, 0, 1]); const f = ICO.F[fi], m = ICO.N[fi];
  const a = m3.vec(A, [ICO.V[f[0]][0] - m[0] * .0, ICO.V[f[0]][1], ICO.V[f[0]][2]]); const cm = m3.vec(A, ICO.N[fi]);
  const vx = a[0] - cm[0] * 0.745, vy = a[1] - cm[1] * 0.745; // Richtung der Ecke relativ zur Flaechenmitte (Mitte liegt bei Radius ~0.795 auf der Normalen)
  const th = Math.atan2(vy, vx), tgt = -Math.PI / 2; return m3.mul(m3.aa([0, 0, 1], tgt - th), A);
}
function drawDie(c, die, now, cx, cy, R) {
  const p = Math.max(0, Math.min(1, (now - die.t0) / die.dur)), e = 1 - Math.pow(1 - p, 3);
  const M = m3.mul(die.Rf, m3.aa(die.axis, die.spin * (1 - e)));
  const hop = Math.abs(Math.sin(p * Math.PI * 3.2)) * (1 - p) * R * .55, sc = 1 + .12 * (1 - p);
  c.save(); c.translate(cx, cy - hop); c.scale(sc, sc);
  c.fillStyle = 'rgba(0,0,0,' + (.35 - hop / R * .2).toFixed(2) + ')'; c.beginPath(); c.ellipse(0, R * 1.05 + hop * .6, R * (.8 - hop / R * .2), R * .16, 0, 0, 6.283); c.fill();
  const L = [-.35, -.55, .75]; const faces = [];
  for (let i = 0; i < 20; i++) { const n = m3.vec(M, ICO.N[i]); if (n[2] > .02) faces.push([i, n]); }
  faces.sort((a, b) => a[1][2] - b[1][2]);
  const b = die.col;
  faces.forEach(fn => {
    const i = fn[0], n = fn[1], f = ICO.F[i], P = f.map(k => m3.vec(M, ICO.V[k]));
    const sh = .38 + .62 * Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    c.beginPath(); c.moveTo(P[0][0] * R, P[0][1] * R); c.lineTo(P[1][0] * R, P[1][1] * R); c.lineTo(P[2][0] * R, P[2][1] * R); c.closePath();
    c.fillStyle = 'rgb(' + Math.round(b[0] * sh) + ',' + Math.round(b[1] * sh) + ',' + Math.round(b[2] * sh) + ')'; c.fill(); c.strokeStyle = 'rgba(255,228,160,.7)'; c.lineWidth = 1.4; c.stroke();
    if (n[2] > .28) { // Zahl auf der Flaeche (affine Abbildung der Flaechenebene)
      const m = [(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3, (P[0][2] + P[1][2] + P[2][2]) / 3];
      let up = [P[0][0] - m[0], P[0][1] - m[1], P[0][2] - m[2]]; const ul = Math.hypot(up[0], up[1], up[2]) || 1; up = [up[0] / ul, up[1] / ul, up[2] / ul];
      const y3 = [-up[0], -up[1], -up[2]], x3 = m3.cross(y3, n);
      c.save(); c.transform(x3[0], x3[1], y3[0], y3[1], m[0] * R, m[1] * R + 0);
      const num = ICO.num[i]; c.font = '800 ' + Math.round(R * (num > 9 ? .36 : .44)) + 'px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(0,0,0,.45)'; c.fillText(num, R * .02, R * .03); c.fillStyle = '#fff7da'; c.fillText(num, 0, 0); c.restore();
    }
  });
  c.restore();
}
function startDice(v) { // beide Wuerfel; bei Gleichstand wird weitergewuerfelt (Versuche nacheinander)
  const st = S.st; const rolls = (v.dice && v.dice.rolls || []).slice(-3); if (!rolls.length) { st.diceDone = true; return; }
  const cv = st.cv, c = cv.getContext('2d'), R = st.R, me = v.me; const cols = [[44, 108, 214], [196, 62, 52]];
  const dice = [0, 1].map(i => ({ col: cols[i === me ? 0 : 1], Rf: null, axis: null, spin: 0, t0: 0, dur: 1500, val: 0 }));
  let k = 0;
  const throwNext = () => {
    const r = rolls[k]; const now = performance.now();
    [0, 1].forEach(pi => { const d = dice[pi]; d.val = r[pi]; d.Rf = dieFinal(r[pi]); const a = [Math.random() - .5, Math.random() - .5, Math.random() - .5]; const l = Math.hypot(a[0], a[1], a[2]) || 1; d.axis = [a[0] / l, a[1] / l, a[2] / l]; d.spin = (7 + Math.random() * 4) * Math.PI * (Math.random() < .5 ? 1 : -1); d.t0 = now + pi * 140; d.dur = 1450 + pi * 120; });
    for (let t = 0; t < 7; t++) sfx('hide', t * 170 + 30);
    st.note.textContent = rolls.length > 1 && k < rolls.length - 1 ? 'Tie – rolling again …' : '';
  };
  const frame = () => {
    st.raf = 0; if (!S.st || S.st !== st || !cv.isConnected) return;
    const now = performance.now(); c.clearRect(0, 0, cv.width, cv.height);
    drawDie(c, dice[0], now, cv.width * .25, cv.height * .52, R); drawDie(c, dice[1], now, cv.width * .75, cv.height * .52, R);
    const end = Math.max(dice[0].t0 + dice[0].dur, dice[1].t0 + dice[1].dur);
    if (now < end) { st.raf = requestAnimationFrame(frame); return; }
    st.vals[0].textContent = dice[0].val; st.vals[1].textContent = dice[1].val; st.vals.forEach(x => x.classList.add('on'));
    if (k < rolls.length - 1) { k++; st.vals.forEach(x => { x.classList.remove('on'); x.textContent = '?'; }); setTimeout(() => { if (S.st === st) { throwNext(); st.raf = requestAnimationFrame(frame); } }, 900); return; }
    const w = v.dice.winner; st.cols[w].classList.add('win'); sfx('score', 0); st.note.textContent = ''; st.diceDone = true;
    setTimeout(() => { if (S.st === st && S.view && S.view.setup) renderStart(S.view, S.view.setup); }, 450);
  };
  throwNext(); st.raf = requestAnimationFrame(frame);
}
function syncStart() {
  const v = S.view, host = S.el.start; if (!host || !v) return;
  const su = v.setup;
  if (su) { if (S.st && S.st.done) S.st = null; if (!S.st) S.st = { on: true, diceShown: false, diceDone: false, key: '', pick: -1 }; S.st.on = true; renderStart(v, su); return; }
  if (S.st && S.st.on) { S.st.on = false; startReveal(v); return; }
  if (!S.st || !S.st.reveal) host.style.display = 'none';
}
/* ---- Versus-Bildschirm (v8): vor dem Wuerfeln sehen beide Spieler, wer gegen wen spielt ---- */
function defIdOf(x) { return !x ? null : typeof x === 'string' ? x : (x.defId || x.id || null); }
function vsInfo(pi) {
  const v = S.view, p = (v.players || [])[pi] || {}; const oi = pi !== v.me ? (v.opponentInfo || (v.setup && v.setup.opponentInfo) || null) : null;
  const deck = deckById(p.deckId) || {};
  const legend = defIdOf(oi && oi.legend) || defIdOf(p.legend) || deck.legend || null;
  const champ = defIdOf(oi && oi.champion) || defIdOf(p.championZone) || deck.champion || null;
  const doms = (oi && oi.domains) || (legend && ci(legend).domains) || deck.domains || [];
  return { name: (oi && oi.name) || p.name || (pi === v.me ? myName() : 'Opponent'), legend: legend, champ: champ, doms: doms, deck: (oi && oi.deckName) || deck.name || '', me: pi === v.me };
}
function vsSide(inf) {
  const lgN = inf.legend ? ci(inf.legend).name : '?';
  const art = inf.legend ? cardEl({ defId: inf.legend, id: 'vsl' + (inf.me ? 'm' : 'o') }, { size: 'big', noId: true, defOnly: true }) : backEl('big');
  const ch = inf.champ ? cardEl({ defId: inf.champ, id: 'vsc' + (inf.me ? 'm' : 'o') }, { size: 'big', noId: true, defOnly: true }) : null;
  return h('div', { class: 'vs-side ' + (inf.me ? 'me' : 'opp') },
    h('div', { class: 'vs-who' }, inf.me ? 'You' : 'Opponent'), h('div', { class: 'vs-name' }, inf.name),
    h('div', { class: 'vs-cards' }, h('div', { class: 'vs-leg', title: lgN }, art), ch ? h('div', { class: 'vs-ch', title: ci(inf.champ).name }, ch) : null),
    h('div', { class: 'vs-lname' }, lgN), ch ? h('div', { class: 'vs-cname' }, 'Champion: ' + ci(inf.champ).name) : null,
    h('div', { class: 'vs-doms' }, (inf.doms || []).map(domChip)));
}
function endVs() {
  const st = S.st; if (!st || !st.vsOn) return; st.vsOn = false; clearTimeout(st.vsT); st.vsLeaving = true;
  const host = S.el.start; host.classList.add('vs-out'); setTimeout(() => { if (S.st !== st) return; st.vsLeaving = false; host.classList.remove('vs-out'); clear(host); st.box = null; st.key = ''; st.diceShown = false; if (S.view && S.view.setup) renderStart(S.view, S.view.setup); }, S.fxOn ? 260 : 0);
}
function renderVs(v) {
  const host = S.el.start, st = S.st; host.style.display = ''; host.className = 'start-host vs';
  if (st.vsBox) return;
  const team = isTeam(v), side = seats => seats.map(i => { const x = vsSide(vsInfo(i)); if (team) { x.classList.remove('me', 'opp'); x.classList.add(ally(i, v.me) ? 'me' : 'opp'); x.querySelector('.vs-who').textContent = i === v.me ? 'You' : ally(i, v.me) ? 'Teammate' : 'Opponent'; } return x; });
  st.vsBox = h('div', { class: 'vs-box' + (team ? ' t2' : '') }, h('h2', null, team ? '2 vs 2' : 'Duel'),
    h('div', { class: 'vs-row' }, side(team ? [v.me, v.mate] : [v.me]), h('div', { class: 'vs-mid' }, h('i', { class: 'vs-bolt' }), h('b', null, 'VS')), side(team ? v.opponents : [1 - v.me])),
    h('div', { class: 'st-btns' }, h('button', { class: 'btn big primary', 'data-act': 'vs-go', onclick: () => { sfx('click'); endVs(); } }, 'Let\'s go – roll the dice')));
  clear(host).append(st.vsBox); host.onclick = null; sfx('chain');
  requestAnimationFrame(() => st.vsBox.querySelectorAll('.ctext').forEach(el => { let f = 1; el.style.setProperty('--tf', '1'); while (el.scrollHeight > el.clientHeight + 1 && f > .35) { f -= .05; el.style.setProperty('--tf', f.toFixed(2)); } }));
  st.vsT = setTimeout(endVs, S.quick ? 1800 : (S.fxOn ? 4200 : 2600));
}
function diceName(v, i) { return isTeam(v) ? (i === (v.me & 1) ? 'Your team' : 'Opponents') : (i === v.me ? 'You' : pn(i)); }   // 2v2: the roll is per team (dice index = team)
function renderStart(v, su) {
  const host = S.el.start, st = S.st, me = v.me; if (!st) return;
  if (st.vsOn === undefined) st.vsOn = true;
  if (st.vsOn) { renderVs(v); return; }
  if (st.vsLeaving) return; // vs-out animation running: the timer in endVs() re-renders (else the dice canvas is created and then wiped -> softlock)
  host.style.display = ''; host.className = 'start-host';
  if (!st.box) {
    const R = clamp(Math.round(Math.min(window.innerHeight * .15, window.innerWidth * .11)), 48, 110); st.R = R;
    st.cv = h('canvas', { class: 'dice-cv', width: Math.round(R * 6.4), height: Math.round(R * 3.1) });
    st.vals = [h('b', { class: 'dval' }, '?'), h('b', { class: 'dval' }, '?')];
    st.cols = [0, 1].map(i => h('div', { class: 'dcol ' + (i === (isTeam(v) ? me & 1 : me) ? 'me' : 'opp') }, h('span', { class: 'dn' }, diceName(v, i)), st.vals[i]));
    st.note = h('div', { class: 'dnote' });
    st.stage = h('div', { class: 'st-stage' });
    st.box = h('div', { class: 'start-box' }, h('h2', null, 'Game start'), h('div', { class: 'dice-wrap' }, st.cv, h('div', { class: 'dcols', style: { width: st.cv.width + 'px' } }, st.cols)), st.note, st.stage);
    clear(host).append(st.box);
  }
  if (v.dice && !st.diceShown) { st.diceShown = true; st.cols.forEach((c, i) => { c.querySelector('.dn').textContent = diceName(v, i); }); startDice(v); }
  if (!v.dice) st.diceDone = true;
  const d = myDecision(); const step = d && d.setupStep;
  st.box.classList.toggle('dice-done', su.stage === 'bf' && st.diceDone);
  const key = [su.stage, step || (d ? d.kind : 'w'), (su.chosen || []).join(), st.pick, st.diceDone ? 1 : 0].join('|');
  if (key === st.key) return; st.key = key;
  const stg = clear(st.stage); if (!st.diceDone) return;
  const send0 = i => () => { sfx('click'); send({ type: 'option', index: i }); };
  if (su.stage === 'first') {
    if (step === 'first') stg.append(h('div', { class: 'st-q' }, 'You won the roll!'), h('div', { class: 'st-sub' }, 'Who should take the first turn?'),
      h('div', { class: 'st-btns' }, (d.options || []).map((o, i) => h('button', { class: 'btn big' + (i === 0 ? ' primary' : ''), 'data-act': 'first-' + i, 'data-dbtn': String(i), onclick: send0(i) }, o))));
    else stg.append(h('div', { class: 'st-q' }, pn(su.winner) + ' won the roll'), h('div', { class: 'st-sub' }, 'and decides who starts …'), h('div', { class: 'dots big' }, h('i'), h('i'), h('i')));
  } else if (su.stage === 'bf') {
    if (step === 'battlefield') {
      const cards = d.cards || (d.defIds || []).map((x, i) => ({ id: 'bfopt' + i, defId: x }));
      stg.append(h('div', { class: 'st-q' }, 'Choose your battlefield'), h('div', { class: 'st-sub' }, 'Your choice stays hidden – both battlefields are revealed at the same time.'),
        h('div', { class: 'bfopts' }, cards.map((c, i) => h('div', { class: 'bfopt' + (st.pick === i ? ' sel' : ''), 'data-bfopt': String(i), role: 'button', tabindex: 0, onclick: () => { st.pick = i; sfx('click'); renderStart(S.view, S.view.setup); }, onkeydown: e => { if (e.key === 'Enter') { st.pick = i; renderStart(S.view, S.view.setup); } } },
          cardEl({ defId: c.defId, id: c.id }, { size: 'bfopt', noId: true, defOnly: true }), h('div', { class: 'bfname' }, ci(c.defId).name)))),
        h('div', { class: 'st-btns' }, h('button', { class: 'btn big primary', 'data-act': 'bf-confirm', disabled: st.pick < 0, onclick: () => { if (st.pick >= 0) { st.chosenDef = cards[st.pick].defId; send({ type: 'option', index: st.pick }); } } }, st.pick < 0 ? 'Tap a battlefield' : 'Choose this battlefield')));
    } else {
      const mine = su.chosen && su.chosen[me];
      stg.append(h('div', { class: 'st-q' }, mine ? 'Your battlefield is chosen' : pn(1 - me) + ' is choosing …'), h('div', { class: 'st-sub' }, mine ? 'Hidden – waiting for ' + pn(1 - me) + ' …' : 'Continuing in a moment.'),
        h('div', { class: 'bfopts one' }, h('div', { class: 'bfopt back' }, backEl('bfopt'))), h('div', { class: 'dots big' }, h('i'), h('i'), h('i')));
    }
  }
}
function startReveal(v) { // beide Battlefields gleichzeitig aufdecken, danach landen die Szenen
  const host = S.el.start, st = S.st; st.reveal = true; S.sceneHold = true;
  const me = v.me, bfs = (v.battlefields || []).slice().sort((a, b) => a.id < b.id ? -1 : 1);
  if (isTeam(v)) { st.reveal = false; st.done = true; host.style.display = 'none'; S.sceneHold = false; S.landBf = {}; bfs.forEach(b => { S.landBf[b.id] = 1; }); syncScenes(); return; }   // 2v2: the battlefields are chosen at random, no pick and no reveal
  const mine = bfs.find(b => b.id === 'bf' + me) || bfs[me], theirs = bfs.find(b => b.id === 'bf' + (1 - me)) || bfs[1 - me];
  if (!mine || !theirs) { st.reveal = false; st.done = true; host.style.display = 'none'; S.sceneHold = false; S.landBf = {}; (v.battlefields || []).forEach(b => { S.landBf[b.id] = 1; }); syncScenes(); return; }
  host.style.display = ''; host.className = 'start-host reveal'; clear(host);
  const slot = (bf, label, cls) => { const f = cardEl({ defId: bf.card.defId, id: 'rv' + bf.id }, { size: 'bfopt', noId: true, defOnly: true }); const b = backEl('bfopt');
    return h('div', { class: 'rv-slot ' + cls }, h('div', { class: 'rv-label' }, label), h('div', { class: 'rv-flip' }, h('div', { class: 'rv-face rv-back' }, b), h('div', { class: 'rv-face rv-front' }, f)), h('div', { class: 'rv-name' }, ci(bf.card.defId).name)); };
  const sa = slot(mine, 'Your battlefield', 'me'), sb = slot(theirs, 'Battlefield of ' + pn(1 - me), 'opp');
  host.append(h('div', { class: 'start-box rv' }, h('h2', null, 'Battlefields are revealed'), h('div', { class: 'rv-row' }, sa, sb)));
  let finished = false; const timers = [];
  const finish = () => {
    if (finished) return; finished = true; timers.forEach(clearTimeout);
    host.classList.add('out'); setTimeout(() => { host.style.display = 'none'; clear(host); host.className = 'start-host'; }, 380);
    st.reveal = false; st.done = true; S.sceneHold = false; S.landBf = {}; (S.view.battlefields || []).forEach(b => { S.landBf[b.id] = 1; }); syncScenes();
  };
  host.onclick = finish;
  [sa, sb].forEach((sl, i) => {
    const fl = sl.querySelector('.rv-flip'); const delay = 350;
    if (fl.animate && S.fxOn) { track(fl.animate([{ transform: 'translateY(60px) scale(.6) rotateY(180deg)', opacity: 0, offset: 0 }, { transform: 'translateY(0) scale(1) rotateY(180deg)', opacity: 1, offset: .3 }, { transform: 'translateY(-6px) scale(1.06) rotateY(90deg)', opacity: 1, offset: .55 }, { transform: 'translateY(0) scale(1) rotateY(0deg)', opacity: 1, offset: 1 }], { duration: 1250, delay, easing: EASE.out, fill: 'both' })); }
    else fl.style.transform = 'none';
    timers.push(setTimeout(() => { const r = fl.getBoundingClientRect(); EFX.impact(r.left + r.width / 2, r.top + r.height / 2, i ? [255, 115, 105] : [100, 175, 255], { n: 26, big: true }); if (i === 0) sfx('chain'); }, delay + 1050));
  });
  timers.push(setTimeout(() => { host.querySelectorAll('.rv-name,.rv-label').forEach(x => x.classList.add('on')); }, 1500));
  timers.push(setTimeout(finish, S.fxOn ? 3300 : 1500));
}

/* ------------------------------------------------------------------ Battlefield-Szenen (RB.Scenes) */
// Jede Szene lebt in einem eigenen Host-Element, das ueber alle Neuzeichnungen des Tisches hinweg erhalten bleibt und nach jedem Rendern
// in die neue .bf-Arena umgehaengt wird (Canvas hinter den Karten, pointer-events:none).
const scnQuality = () => S.scnCap === 'aus' || S.scn === 'aus' ? 'off' : S.scnCap === 'einfach' || S.scn !== 'voll' ? 'low' : 'high';
/* Adaptive Szenenqualitaet: misst die mittlere Bildzeit (nur im Spiel, nur sichtbar) und senkt die Qualitaet sitzungsweise (nicht gespeichert), wenn sie zu langsam ist. */
function perfGuard() {
  if (S.pgOn) return; S.pgOn = 1; let last = performance.now(), acc = 0, n = 0, bad = 0;
  const tick = t => {
    const dt = t - last; last = t;
    if (S.inGame && !document.hidden && dt < 400) { acc += dt; n++; }
    if (n >= 150) {
      const avg = acc / n; acc = 0; n = 0; bad = avg > 30 ? bad + 1 : 0;
      if (bad >= 2 && S.scn !== 'aus' && S.scnCap !== 'aus' && !S.fxBusy && !S.noGuard) {
        bad = 0; const nx = (S.scn === 'voll' && !S.scnCap) ? 'einfach' : 'aus'; S.scnCap = nx;
        dropScenes(); if (S.inGame && S.view) syncScenes();
        { const msg = nx === 'aus' ? 'Scenes turned off: low frame rate (Settings: Battlefield scenes)' : 'Scene quality reduced: low frame rate'; if (RB.Motion) RB.Motion.status(msg, 7000); else toast(msg, 'info'); }
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const scnOwner = bf => bf.controller == null ? null : (bf.controller === S.view.me ? 0 : 1);
function destroyScene(id) { const e = S.scenes[id]; if (!e) return; try { e.handle.destroy(); } catch (x) { /* ignore */ } if (e.host && e.host.parentNode) e.host.parentNode.removeChild(e.host); delete S.scenes[id]; }
function dropScenes() { Object.keys(S.scenes).forEach(destroyScene); S.scenes = {}; }
function syncScenes() {
  if (root.RB && RB.R3 && RB.R3.sync()) { if (Object.keys(S.scenes).length) dropScenes(); if (RB.World3D) RB.World3D.setMode('aus'); S.landBf = null; return; }   // new 3D engine replaces scenes / World3D
  const v = S.view; if (v && S.el.table && root.RB && RB.World3D && RB.World3D.sync(v, { fx: S.fx })) { if (Object.keys(S.scenes).length) dropScenes(); S.landBf = null; return; }   // 3D-Welt aktiv (world3d.js): 2D-Szenen nicht noetig
  if (!root.RB || !RB.Scenes || S.scn === 'aus' || !v || !S.el.table || S.sceneHold) return;
  const land = S.landBf || {}; const ids = {};
  (v.battlefields || []).forEach(bf => {
    ids[bf.id] = 1; const el = S.el.table.querySelector('.bf[data-bf="' + bf.id + '"]'); if (!el || !bf.card || !bf.card.defId) return;
    let e = S.scenes[bf.id];
    if (e && e.defId !== bf.card.defId) { destroyScene(bf.id); e = null; }
    if (e) { // vorhandene Szene in die neue Arena umhaengen, Besitzer nachfuehren
      if (e.host.parentNode !== el) el.insertBefore(e.host, el.firstChild);
      const o = scnOwner(bf); if (o !== e.owner) { e.owner = o; try { e.handle.setOwner(o); } catch (x) { /* ignore */ } }
      return;
    }
    const def = (RB.Cards && RB.Cards.defs && RB.Cards.defs[bf.card.defId]) || { id: bf.card.defId, name: ci(bf.card.defId).name };
    const host = h('div', { class: 'bf-scene' }); el.insertBefore(host, el.firstChild);
    const opts = { quality: scnQuality(), reducedMotion: !S.fxOn, owner: scnOwner(bf) }; let handle = null;
    try {
      if (land[bf.id] && S.fxOn) { const pr = RB.Scenes.landing(host, def, opts); handle = pr && pr.handle; if (pr && pr.then) pr.then(() => { host.classList.add('landed'); }); }
      else handle = RB.Scenes.mount(host, def, opts);
    } catch (x) { handle = null; }
    if (!handle) { host.remove(); return; }
    S.scenes[bf.id] = { host, handle, defId: bf.card.defId, owner: opts.owner };
    el.classList.add('has-scene');
  });
  Object.keys(S.scenes).forEach(k => { if (!ids[k]) destroyScene(k); });
  S.landBf = null;
  S.el.table.querySelectorAll('.bf').forEach(b => b.classList.toggle('has-scene', !!b.querySelector(':scope > .bf-scene')));
}
function scenePulse(id, kind, delay) {
  const go = () => { if (kind === 'conquer' && S.el && S.el.table) { const bfe = S.el.table.querySelector('.bf[data-bf="' + id + '"]'); if (bfe) { bfe.classList.add('a2-sweep'); setTimeout(() => bfe.classList.remove('a2-sweep'), 1700); } }
    if (root.RB && RB.World3D && RB.World3D.active()) { try { RB.World3D.pulse(id, kind); } catch (x) { /* ignore */ } } const e = S.scenes[id]; if (e && e.handle && e.handle.pulse) { try { e.handle.pulse(kind); } catch (x) { /* ignore */ } } };
  if (delay > 20) setTimeout(go, delay); else go();
}
S.sceneFx = (id, kind) => scenePulse(id, kind, 120);

/* ------------------------------------------------------------------ chain panel (Sidebar) */
// Quelle eines Kettenelements: Battlefield / Legende / Einheit / Ausruestung / Zauber / verzoegerter Effekt
const SRC_KIND = { battlefield: ['Battlefield', '⚑'], legend: ['Legend', '♛'], unit: ['Unit', '⚔'], token: ['Token', '⚔'], gear: ['Gear', '⛨'], spell: ['Spell', '✦'], rune: ['Rune', '◈'] };
function srcInfo(it) {
  if (!it || !it.defId) return { kind: 'Delayed effect', ic: '⏳', name: (it && it.text) ? snip(it.text, 26) : 'Start / end-of-turn effect' };
  const inf = ci(it.defId), k = SRC_KIND[typeKey(inf.type)] || ['Card', '✦'];
  return { kind: k[0], ic: k[1], name: inf.name };
}

/* ------------------------------------------------------------------ Herkunft eines Kettenelements
   Hand-Karte (Karte spielen) | Trigger (Hold, Conquer, Beginn, Tod, Angriff ...) | aktivierte Faehigkeit.
   Nutzt it.origin / it.triggerKind der Engine, sonst Ableitung aus kind/source/Text. */
const TRK = { // key: [Label, Beschriftung "<..> von X", Farbe, Symbolpfade (24er Raster, Strich)]
  hold: ['Hold', 'Hold effect', '#ffd35a', 'M12 2.5 4.5 5.5v6c0 4.8 3.2 8.5 7.5 10 4.3-1.5 7.5-5.2 7.5-10v-6z M9 12l2.2 2.2L15.5 9.8'],
  conquer: ['Conquer', 'Conquer effect', '#ff7a5f', 'M5.5 21V3.5 M5.5 4.5h12l-3 4.2 3 4.2h-12'],
  begin: ['Beginning', 'Beginning effect', '#ffe9a0', 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z M12 2.5v2.5 M12 19v2.5 M2.5 12H5 M19 12h2.5 M5.3 5.3l1.8 1.8 M16.9 16.9l1.8 1.8 M5.3 18.7l1.8-1.8 M16.9 7.1l1.8-1.8'],
  end: ['End of turn', 'End-of-turn effect', '#9db0ff', 'M20 14.2A8.3 8.3 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z'],
  death: ['Death', 'Death effect', '#c0a2ff', 'M12 3a7.5 7.5 0 0 0-7.5 7.5c0 2.6 1.3 4.5 3 5.6V19h9v-2.9c1.7-1.1 3-3 3-5.6A7.5 7.5 0 0 0 12 3z M9.2 11.2h.01 M14.8 11.2h.01 M10.5 19v2 M13.5 19v2'],
  attack: ['Attack', 'Attack effect', '#ff6b5f', 'M5 19 19 5 M13.5 5H19v5.5 M5 5l14 14 M5 10.5V5h5.5'],
  defend: ['Defense', 'Defense effect', '#7ec8ff', 'M12 2.5 4.5 5.5v6c0 4.8 3.2 8.5 7.5 10 4.3-1.5 7.5-5.2 7.5-10v-6z'],
  play: ['On play', 'Play effect', '#6ff0a0', 'M7 3.5h10v17H7z M10 8h4 M10 11.5h4'],
  move: ['Move', 'Move effect', '#7ec8ff', 'M4 12h14 M13 6l6 6-6 6'],
  draw: ['Draw', 'Draw effect', '#8fe0ff', 'M7 3.5h10v17H7z M12 8v6 M9.5 11.5 12 14l2.5-2.5'],
  other: ['Trigger', 'Effect', '#7be0d4', 'M12 3l2.4 6 6.1.6-4.7 4 1.5 6.2L12 16.7 6.7 19.8l1.5-6.2-4.7-4 6.1-.6z'],
  ability: ['Ability', 'Activated ability', '#ff9f3a', 'M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z'],
  hand: ['Played', 'Plays', '#6ff0a0', 'M7 3.5h10v17H7z M10.5 9.5l4 2.5-4 2.5z']
};
function guessTrigger(it) {
  const t = String(it.text || '') + ' ' + (it.defId && !it.text ? (ci(it.defId).text || '') : '');
  const R = [['hold', /\bhold|\bhalt/i], ['conquer', /conquer|erober/i], ['begin', /beginning|start of|beginn/i], ['end', /end of (your |the )?turn|ending phase|zugende|ende (deines|des) zug/i], ['death', /\bdies?\b|\bdeath|killed|stirbt|stirbt|tod\b|leaves/i],
    ['attack', /attack|angreif|angriff/i], ['defend', /defend|verteidig/i], ['play', /\bplay|spielst|beim spielen|wird gespielt/i], ['move', /\bmoves?\b|bewegt|bewegst/i], ['draw', /\bdraw|ziehst|zieht/i]];
  const m = R.find(r => r[1].test(t)); if (m) return m[0];
  if (it.source === 'battlefield') return 'hold';
  return 'other';
}
const TKMAP = { beginning: 'begin', endOfTurn: 'end', activated: 'ability', static: 'other' };
const ORIGIN_DE = { hand: 'from hand', trash: 'from trash', deck: 'from deck', champion: 'from the Champion Zone' };
function originOf(it) {
  const k = it.kind || 'spell';
  let type = k === 'trigger' ? 'trigger' : k === 'ability' ? 'ability' : 'hand';
  if (type === 'trigger' && it.triggerKind === 'activated') type = 'ability';
  let key = type === 'trigger' ? (TKMAP[it.triggerKind] || it.triggerKind) : type === 'ability' ? 'ability' : 'hand';
  if (!TRK[key]) key = type === 'trigger' ? guessTrigger(it) : type === 'ability' ? 'ability' : 'hand';
  const zone = type === 'hand' ? (it.origin && ORIGIN_DE[it.origin] ? it.origin : 'hand') : null;
  return { type, key, label: TRK[key][0], cap: TRK[key][1], col: TRK[key][2], zone, from: zone ? ORIGIN_DE[zone] : null };
}
function kindIcon(key, size) {
  const s = sv('svg', { viewBox: '0 0 24 24', width: size || 22, height: size || 22, class: 'kind-ico' });
  s.innerHTML = '<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="' + (TRK[key] || TRK.other)[3] + '"/>';
  return s;
}
/* v9: JEDES Kettenelement ist die Karte der Quelle (Zauber, Einheit, Legende, Battlefield, Gear), gleiche Form und Groesse.
   Trigger/Faehigkeiten tragen ein Band ("HALTEN", "FAEHIGKEIT" ...) und die ausloesende Textstelle ist hervorgehoben; gespielte Karten "GESPIELT". */
const BAND_DE = { hold: 'HOLD', conquer: 'CONQUER', begin: 'BEGINNING', end: 'END OF TURN', death: 'DEATH', attack: 'ATTACK', defend: 'DEFENSE', play: 'ON PLAY', move: 'MOVE', draw: 'DRAW', other: 'TRIGGER', ability: 'ABILITY', hand: 'PLAYED' };
const TRG_RE = { hold: /\bhold\b/i, conquer: /\bconquer/i, begin: /beginning|start of (?:your|each|the)|at the start/i, end: /end of (?:your |the )?turn|ending phase/i,
  death: /deathknell|when i die|when i'm killed|\bdies?\b|\bkilled/i, attack: /\battack/i, defend: /\bdefend/i, play: /when you play|when i'm played|when i enter|\[deploy\]|as you play/i, move: /\bmoves?\b/i, draw: /\bdraw/i };
/* ABILMAP-BEGIN */
// Absatz-Index des (englischen) Kartentexts, der eine aktivierte Faehigkeit beschreibt; Zuordnung in Reihenfolge der activated-Faehigkeiten.
function actParas(text) {
  const ps = String(text || '').split('\n');
  return ps.map((p, i) => {
    if (/^\s*$/.test(p)) return -1;
    const k = p.indexOf(':'); if (k < 0) return /^\[(Equip|Empower)\]/.test(p) ? i : -1;
    const c = p.slice(0, k); if (/^(When|At|If|While|Whenever|As|Each|Choose|\*)/i.test(c)) return -1;
    return /\[|Exhaust|Spend|Banish|Kill|Recycle|Disempower|Discard|Sacrifice|Pay|Remove/i.test(c) ? i : -1;
  }).filter(i => i >= 0);
}
// -> Liste { para, acts: [Faehigkeitsindizes] } je Zeile, die anklickbar sein soll; leer, wenn die Zuordnung nicht eindeutig ist (Rueckfall: Knopfliste)
function abilLines(text, nActs) {
  if (!nActs) return [];
  const ps = String(text || '').split('\n'), idx = actParas(text), out = [];
  if (idx.length === nActs) { idx.forEach((p, k) => out.push({ para: p, acts: [k] })); return out; }
  if (idx.length === 1 && nActs > 1) {
    const bl = []; for (let i = idx[0] + 1; i < ps.length && /^\s*\*/.test(ps[i]); i++) bl.push(i);
    if (bl.length === nActs) { bl.forEach((p, k) => out.push({ para: p, acts: [k] })); return out; }
    return [{ para: idx[0], acts: Array.from({ length: nActs }, (_, k) => k) }];
  }
  return [];
}
/* ABILMAP-END */
function abilMapOf(defId) {
  if (!defId) return [];
  S.amc = S.amc || {}; if (S.amc[defId]) return S.amc[defId];
  const df = defOf(defId), inf = ci(defId); return (S.amc[defId] = abilLines(inf.text || '', df && df.activated ? df.activated.length : 0));
}
function trigPara(it) {
  if (!it || !it.defId) return null;
  const inf = ci(it.defId); const text = inf.text || ''; const ps = text.split('\n'); if (!text) return null;
  const o = originOf(it);
  if (o.type === 'ability') { const m = abilMapOf(it.defId).find(l => l.acts.indexOf(it.abilityIndex || 0) >= 0); return m ? m.para : null; }
  if (o.type !== 'trigger') return null;
  const re = TRG_RE[o.key]; if (!re) return null;
  const hit = ps.map((p, i) => re.test(p) && !/^\s*\[?(Equip|Hidden)/.test(p) ? i : -1).filter(i => i >= 0);
  if (!hit.length) return null; if (hit.length === 1) return hit[0];
  const df = defOf(it.defId); const same = df && df.triggers ? df.triggers.map((t, i) => i).filter(i => { const on = String(df.triggers[i].on || ''); return (TKMAP[on] || on) === o.key || on === o.key; }) : [];
  const k = same.indexOf(it.abilityIndex); return hit[k >= 0 && k < hit.length ? k : 0];
}
function bandEl(it) {
  const o = originOf(it);
  return h('div', { class: 'cband bd-' + o.type + ' tk-' + o.key, style: { '--ab': o.col } }, kindIcon(o.key, 16), h('b', null, BAND_DE[o.key] || o.label.toUpperCase()));
}
function chainFace(it, size) {
  const card = { defId: it.defId, id: it.originId || it.cardId || ('ch' + it.id), hlPara: trigPara(it) };
  let el;
  if (it.defId) el = cardEl(card, { size, noId: true, defOnly: true });
  else el = h('div', { class: 'cw ' + size }, h('div', { class: 'card t-spell delayed' }, h('div', { class: 'face' }, h('div', { class: 'cname' }, 'Delayed effect'), h('div', { class: 'ctext' }, it.text || ''))));
  el.appendChild(bandEl(it));
  el.classList.add('chf', 'k-' + originOf(it).type);
  if (size === 'show' && originOf(it).type !== 'trigger') { const hc = howChips(howFor(it.cardId || it.originId, it.kind === 'ability' ? 'activate' : 'play'), 'side'); if (hc) el.appendChild(hc); }
  return el;
}
function playVerb(it) { const o = originOf(it), me = it.controller === S.view.me; return (me ? 'play' : 'plays') + (o.zone && o.zone !== 'hand' ? ' ' + o.from : ''); }
function whoName(pi) { return S.view && pi === S.view.me ? 'You' : pn(pi); }
function captionFor(it) {
  const o = originOf(it), si = srcInfo(it), nm = it.defId ? ci(it.defId).name : si.name, me = it.controller === S.view.me;
  if (o.type === 'trigger') return o.cap + ' of ' + si.name;
  if (o.type === 'ability') return whoName(it.controller) + (me ? ' activate ' : ' activates ') + nm;
  return whoName(it.controller) + ' ' + playVerb(it) + ' ' + nm;
}
function oppHandRect(pi) { // Position der Gegnerhand (Quelle fuer fliegende Karten ohne eigenes Element)
  const n = (isTeam() && S.root.querySelector('.ohand[data-owner="' + pi + '"]')) || S.root.querySelector('.rrow.opp .ohand') || S.root.querySelector('.ohand'); const r = n && n.getBoundingClientRect();
  return r && r.width ? { left: r.left + r.width * 0.45 - 20, top: r.top + r.height / 2 - 28, width: 40, height: 56 } : null;
}
function beamFx(a, b, col, delay, dur) { // Lichtstrahl zwischen Quelle und Kettenelement
  const rc = col.join(','), id = 'bm' + Math.floor(Math.random() * 1e6);
  const svg = sv('svg', { class: 'fx-beam', width: window.innerWidth, height: window.innerHeight });
  if (r3fx()) { r3Arrow(svg, a.x, a.y, b.x, b.y, col); S.el.fx.appendChild(svg); const an3 = svg.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: .16 }, { opacity: 1, offset: .78 }, { opacity: 0, offset: 1 }], { duration: dur, delay, fill: 'both' }); an3.addEventListener('finish', () => svg.remove()); an3.addEventListener('cancel', () => svg.remove()); track(an3); return; }
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, bow = Math.min(40, len * .08);
  const qx = (a.x + b.x) / 2 + nx * bow, qy = (a.y + b.y) / 2 + ny * bow, d = 'M' + a.x + ',' + a.y + ' Q' + qx + ',' + qy + ' ' + b.x + ',' + b.y;
  svg.appendChild(sv('defs', null, sv('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, sv('stop', { offset: '0', 'stop-color': 'rgb(' + rc + ')', 'stop-opacity': '.95' }), sv('stop', { offset: '1', 'stop-color': 'rgb(' + rc + ')', 'stop-opacity': '.25' }))));
  svg.appendChild(sv('path', { d, fill: 'none', stroke: 'rgba(' + rc + ',.22)', 'stroke-width': 16, 'stroke-linecap': 'round' }));
  svg.appendChild(sv('path', { d, fill: 'none', stroke: 'url(#' + id + ')', 'stroke-width': 5, 'stroke-linecap': 'round' }));
  const core = sv('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-dasharray': '14 22', opacity: .9 }); svg.appendChild(core);
  S.el.fx.appendChild(svg);
  const an = svg.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: .16 }, { opacity: 1, offset: .78 }, { opacity: 0, offset: 1 }], { duration: dur, delay, fill: 'both' });
  an.addEventListener('finish', () => svg.remove()); an.addEventListener('cancel', () => svg.remove()); track(an);
  if (core.animate) track(core.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -72 }], { duration: Math.max(500, dur * .8), delay, iterations: 2 }));
}
// Karte der Quelle (mit Band + hervorgehobenem Text) gross in der Tischmitte zeigen, fliegt von der Quelle los
function abilShow(it, fromRect, delay, o) {
  if (r3fx()) fromRect = null;
  const nd = chainFace(it, 'show'); nd.classList.add('ghost'); nd.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:84;pointer-events:none';
  S.el.fx.appendChild(nd);
  const w = nd.offsetWidth, hh = nd.offsetHeight, tb = S.el.table.getBoundingClientRect(), cx = tb.left + tb.width / 2, cy = tb.top + tb.height * 0.45;
  const fit = clamp(stageRoom().height / (hh * 1.03), .45, 1);
  const T = (x, y, sc) => 'translate(' + (x - w / 2) + 'px,' + (y - hh / 2) + 'px) scale(' + sc.toFixed(3) + ')';
    S.stageRect = { left: cx - w * fit / 2, top: cy - hh * fit / 2, width: w * fit, height: hh * 1.03 * fit, below: true };
  const fc = fromRect ? ctr(fromRect) : { x: cx, y: cy + 60 }, land = landRect(o.land), total = o.fly + o.hold + (land ? (o.hold > 0 ? 360 : 140) : 260), s0 = fromRect ? clamp(fromRect.height / hh, .15, .7) : .3;
  fadeChips(nd, delay, o.fly + o.hold + 90);
  if (land) { landGhost(nd, o.land, land, [fc.x, fc.y, s0], { w, hh, cx, cy, T, fit, fly: o.fly, hold: o.hold, total, delay }); return { x: cx, y: cy }; }
  animGhost(nd, [{ transform: T(fc.x, fc.y, s0), opacity: 0, offset: 0 }, { transform: T(fc.x + (cx - fc.x) * .15, fc.y + (cy - fc.y) * .15, s0 + .15), opacity: 1, offset: Math.min(.1, o.fly / total * .5) }, { transform: T(cx, cy, fit), opacity: 1, offset: o.fly / total },
    { transform: T(cx, cy, 1.03 * fit), opacity: 1, offset: (o.fly + o.hold) / total }, { transform: T(cx, cy, .85 * fit), opacity: 0, offset: 1 }], { duration: total, delay });
  return { x: cx, y: cy };
}

function hexRgb(h6) { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h6 || ''); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 214, 140]; }
function panX(r) { if (!r) return 0; const x = (r.left != null ? r.left + (r.width || 0) / 2 : r.x); return clamp((x / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1) * 0.8; }
function panOf(el) { return el && el.getBoundingClientRect ? panX(el.getBoundingClientRect()) : 0; }
function domOf(defId) { const inf = defId ? ci(defId) : null; return inf && inf.domains && inf.domains[0] || null; }
/* v12: Ketten-Panel – jedes Element zeigt Quelle, Controller, Ausloeser-Badge, "why", "extra", Effekttext und Ziele */
Object.assign(TRK, {
  deathknell: ['Deathknell', 'Deathknell', '#c0a2ff', TRK.death[3]],
  legend: ['Legend', 'Legend effect', '#ffd35a', 'M3.5 8.5 8 12l4-7 4 7 4.5-3.5-2 10h-13z'],
  battlefield: ['Battlefield', 'Battlefield effect', '#7be0d4', 'M5.5 21V3.5 M5.5 4.5h12l-3 4.2 3 4.2h-12'],
  spell: ['Played', 'Plays', '#6ff0a0', TRK.hand[3]],
  replacement: ['Replacement', 'Replacement effect', '#ffb36b', 'M4 8h13l-3-3 M20 16H7l3 3']
});
const CH_BADGE = { play: 'play', attack: 'attack', defend: 'defend', move: 'move', conquer: 'conquer', hold: 'hold', deathknell: 'deathknell', death: 'deathknell', spell: 'spell', ability: 'ability', legend: 'legend', battlefield: 'battlefield', replacement: 'replacement', beginning: 'begin', end: 'end', draw: 'draw' };
function chBadge(it) {
  const o = originOf(it); let key = it.trigger && CH_BADGE[it.trigger] ? CH_BADGE[it.trigger] : o.key;
  if (!it.trigger && key === 'death') key = 'deathknell';
  if (key === 'play' && (it.kind || 'spell') === 'spell') key = 'spell';
  const t = TRK[key] || TRK.other; return { key, label: key === 'play' ? 'On play' : t[0], col: t[2] };
}
function chWhy(it) { return it.why ? String(it.why) : captionFor(it); }
function chExtra(it, all) {
  if (it.extra) { const x = String(it.extra); return /^\s*[×x]\s*\d/.test(x) ? x : (/additional|extra|again|second|copy|twice/i.test(x) ? '×2 – ' : '') + x; }
  if ((it.kind || '') === 'trigger' && it.defId) { const k = all.findIndex(o => o !== it && o.kind === 'trigger' && o.defId === it.defId && (o.cardId || o.originId) === (it.cardId || it.originId) && (o.abilityIndex || 0) === (it.abilityIndex || 0) && String(o.text || '') === String(it.text || '')); if (k >= 0 && all.indexOf(it) > k) return '×2 – Additional trigger of the same effect'; }
  return null;
}
function chTargetEls(it) {
  const list = (it.targets || []).map(t => {
    const l = S.loc[t];
    if (l && l.card && l.card.defId) return { id: t, defId: l.card.defId, name: ci(l.card.defId).name };
    if (/^bf\d/.test(t)) { const bf = S.view.battlefields.find(b => b.id === t); return { id: t, defId: bf && bf.card ? bf.card.defId : null, name: bfName(t) }; }
    const pm = /^p(\d)$/.exec(String(t)); if (pm) return { id: t, defId: null, name: whoName(+pm[1]) };
    return null;
  }).filter(Boolean);
  return list;
}
// Ziel der Bewegung / Wahl (Engine liefert it.dest / it.mode / it.choiceText; sonst Text parsen)
function chLocName(id, owner) {
  id = String(id); if (/^bf\d/.test(id)) return bfName(id);
  if (id === 'base') return owner == null ? 'Base' : (owner === S.view.me ? 'your Base' : pn(owner) + "'s Base");
  return id;
}
function chDest(it) {
  let d = it.dest; if (d == null && it.mode && typeof it.mode === 'object') d = it.mode.dest || it.mode.to;
  if (Array.isArray(d)) d = d[0]; if (d && typeof d === 'object') d = d.id || d.to || d.loc || d.name;
  const tg = (it.targets || []).map(t => S.loc[t]).find(l => l && l.card), owner = tg ? (tg.card.owner != null ? tg.card.owner : tg.pi) : null;
  if (d != null && d !== '') { const id = String(d); const bf = S.view.battlefields.find(b => b.id === id || ci(b.card.defId).name.toLowerCase() === id.toLowerCase()); return bf ? { id: bf.id, name: ci(bf.card.defId).name, owner } : { id: /^base$/i.test(id) ? 'base' : id, name: it.destName && !/^base$/i.test(id) ? String(it.destName) : chLocName(/^base$/i.test(id) ? 'base' : id, owner), owner }; }
  const src = [it.choiceText, typeof it.mode === 'string' ? it.mode : null].filter(Boolean).join(' ');
  if (!src) return null;
  const low = src.toLowerCase(), bf = S.view.battlefields.find(b => low.indexOf(ci(b.card.defId).name.toLowerCase()) >= 0);
  if (bf) return { id: bf.id, name: ci(bf.card.defId).name, owner };
  if (/\bbase\b/i.test(src) && /\bto\b|→|move/i.test(src)) return { id: 'base', name: chLocName('base', owner), owner };
  return null;
}
function chChoice(it) {   // Modus / Betrag / Auswahltext als kurze Chips
  const out = [], dst = chDest(it);
  if (it.choiceText) { const t = String(it.choiceText); if (!dst || (t.toLowerCase().indexOf(dst.name.toLowerCase()) < 0 && !(dst.id === 'base' && /\bbase\b/i.test(t)))) out.push(t); }
  if (typeof it.mode === 'string' && it.mode && out.indexOf(it.mode) < 0 && !(dst && it.mode.toLowerCase().indexOf(dst.name.toLowerCase()) >= 0)) out.push(it.mode);
  else if (it.mode && typeof it.mode === 'object' && (it.mode.text || it.mode.label)) out.push(String(it.mode.text || it.mode.label));
  if (it.amount != null && it.amount !== '' && typeof it.amount !== 'object') out.push('Amount: ' + it.amount);
  return out;
}
function chainSummary(it) {   // eine Zeile: "Computer: Charm – move Lee Sin to Zaun Warrens"
  const v = S.view, inf = it.defId ? ci(it.defId) : null, name = inf ? inf.name : srcInfo(it).name;
  const tg = chTargetEls(it).map(t => t.name), dst = chDest(it), cx = chChoice(it), txt = String(inf && it.text && it.text !== inf.name ? it.text : (inf && inf.text) || it.text || '').replace(/\[([^\]]+)\]/g, keepCostTok).replace(/\s*\n\s*/g, ' ').trim();
  let what;
  if (it.choiceText) what = String(it.choiceText).replace(/Battlefield /g, '').replace(/^./, c => c.toLowerCase());
  else if (/^move\b/i.test(txt) && tg.length) what = 'move ' + tg.slice(0, 2).join(' and ') + (dst ? ' to ' + dst.name : '');
  else { what = cx.length ? cx.join(', ') : snip(txt, 46); if (tg.length) what += (what ? ' on ' : '') + tg.slice(0, 2).join(' and '); if (dst) what += ' to ' + dst.name; }
  return (it.controller === v.me ? 'You' : pn(it.controller)) + ': ' + name + (what ? ' – ' + what : '');
}
function chDestEl(dst) {
  if (!dst || !S.el.table) return null;
  if (/^bf\d/.test(dst.id)) return S.el.table.querySelector('[data-target-id="' + dst.id + '"] .bfc') || S.el.table.querySelector('[data-target-id="' + dst.id + '"]');
  if (dst.id === 'base') return S.el.table.querySelector('.base[data-base="' + (dst.owner != null ? dst.owner : S.view.me) + '"]');
  return null;
}
function chSourceId(it) { return it.sourceId || it.originId || it.cardId || null; }
function chHl(it, on) { // Quelle + Ziele auf dem Brett hervorheben
  if (!S.el.table) return;
  S.root.querySelectorAll('.ch-src-hl,.ch-tg-hl').forEach(n => n.classList.remove('ch-src-hl', 'ch-tg-hl', 'ch-dest-hl'));
  if (!on || !it) return;
  const fnd = id => id && (S.el.table.querySelector('.card[data-card-id="' + id + '"]') || S.el.table.querySelector('[data-target-id="' + id + '"]'));
  const s = fnd(chSourceId(it)); if (s && it.kind !== 'spell') s.classList.add('ch-src-hl');
  (it.targets || []).forEach(t => { const e = fnd(t); if (e) e.classList.add('ch-tg-hl'); });
  { const de = chDestEl(chDest(it)); if (de) de.classList.add('ch-tg-hl', 'ch-dest-hl'); }
}
function chItemById(id) { return (S.view && S.view.chain || []).find(x => x.id === id); }
function chPin(id) { S.chPinned = S.chPinned === id ? null : id; const it = chItemById(S.chPinned); chHl(it, !!it); drawArrows(S.chPinned || undefined); S.el.chain.querySelectorAll('.ch-item').forEach(n => n.classList.toggle('pinned', n.getAttribute('data-chain-id') === S.chPinned)); }
function chResultEl() {
  const r = S.chRes; if (!r || r.until < Date.now()) return null;
  const bad = r.outcome === 'countered' || r.outcome === 'fizzled';
  return h('div', { class: 'ch-result' + (bad ? ' bad' : ''), 'data-outcome': r.outcome || 'resolved' }, h('i', null, bad ? '✕' : '✓'), h('span', null, h('b', null, r.outcome === 'countered' ? 'Countered: ' : r.outcome === 'fizzled' ? 'Fizzled: ' : 'Resolved: '), r.name ? r.name + ' – ' : '', r.text));
}
// Trigger-Reihenfolge (view.reorderable = {player, ids oberstes zuerst}; Aktion {type:'reorder', order:[ids]} oberstes zuerst; intern st.order in Kettenreihenfolge wie view.chain)
function reorderMine() { const v = S.view, r = v && v.reorderable; if (!r || r.player !== v.me || !Array.isArray(r.ids) || r.ids.length < 2) return null; return !v.legal || v.legal.some(a => a.type === 'reorder') ? r : null; }
function reorderPanel(r) {
  const v = S.view, st = S.reord; const list = st.order.slice().reverse();   // oben = loest zuerst auf
  const nm = id => { const it = chItemById(id); const inf = it && it.defId ? ci(it.defId) : null; return inf ? inf.name : it ? srcInfo(it).name : id; };
  const move = (id, dir) => { const a = st.order, i = a.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= a.length) return; a.splice(i, 1); a.splice(j, 0, id); renderChain(); };
  const rows = list.map((id, k) => {
    const row = h('div', { class: 'ro-row', 'data-ro': id },
      h('span', { class: 'ro-grip', title: 'Drag to reorder' }, '⋮⋮'), h('span', { class: 'ro-n' }, k + 1), h('b', { class: 'ro-name' }, nm(id)), h('small', null, k === 0 ? 'resolves first' : ''),
      h('button', { type: 'button', class: 'ro-b', title: 'Resolve earlier', disabled: k === 0 ? 'disabled' : null, onclick: () => move(id, 1) }, '▲'),
      h('button', { type: 'button', class: 'ro-b', title: 'Resolve later', disabled: k === list.length - 1 ? 'disabled' : null, onclick: () => move(id, -1) }, '▼'));
    row.querySelector('.ro-grip').addEventListener('pointerdown', e => {
      e.preventDefault(); row.classList.add('drag'); const box = row.parentNode;
      const mv = ev => { const rs = [...box.children]; const t = rs.find(n => n !== row && ev.clientY > n.getBoundingClientRect().top && ev.clientY < n.getBoundingClientRect().bottom); if (t) { const above = rs.indexOf(t) < rs.indexOf(row); box.insertBefore(row, above ? t : t.nextSibling); } };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); st.order = [...box.children].map(n => n.getAttribute('data-ro')).reverse(); renderChain(); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    });
    return row;
  });
  const done = () => { const o = st.order.slice().reverse(); S.reord = null; if (o.join() === r.ids.join()) { renderChain(); return; } send({ type: 'reorder', order: o }); };
  return h('div', { class: 'ro-panel' }, h('div', { class: 'ro-t' }, 'Order triggers (top resolves first)'), h('div', { class: 'ro-list' }, rows),
    h('div', { class: 'ro-acts' }, h('button', { type: 'button', class: 'ro-cancel', onclick: () => { S.reord = null; renderChain(); } }, 'Cancel'), h('button', { type: 'button', class: 'ro-done', onclick: done }, 'Done')));
}
function chGhostEl(g) {
  const it = g.it, inf = it.defId ? ci(it.defId) : null, mine = S.view && it.controller === S.view.me, o = g.outcome;
  return h('div', { class: 'ch-ghost out-' + o + (mine ? ' mine' : ' opp'), 'data-ghost-id': it.id, 'data-outcome': o }, h('b', { class: 'ch-name' }, inf ? inf.name : srcInfo(it).name), h('span', { class: 'ch-stamp' }, o === 'countered' ? 'Countered' : o === 'fizzled' ? 'Fizzled' : 'Resolved'));
}
function chGhostSync() {   // verschwundene Elemente kurz als Stempel zeigen (Countered / Fizzled / Resolved), dann ausblenden
  const now = Date.now(); S.chGhost = (S.chGhost || []).filter(g => g.until > now);
  const list = S.el.chain && S.el.chain.querySelector('.ch-list2'); if (!list) return;
  S.chGhost.slice().reverse().forEach(g => { if (!list.querySelector('[data-ghost-id="' + g.it.id + '"]')) list.prepend(chGhostEl(g)); });
  list.querySelectorAll('.ch-ghost').forEach(n => { if (!S.chGhost.some(g => g.it.id === n.getAttribute('data-ghost-id'))) n.remove(); });
  clearTimeout(S.chGhT); if (S.chGhost.length) S.chGhT = setTimeout(() => { try { chGhostSync(); } catch (e) { /* ignore */ } }, Math.max(40, Math.min.apply(null, S.chGhost.map(g => g.until)) - now + 20));
}
function renderChain() {
  const v = S.view, box = clear(S.el.chain);
  const rr = reorderMine(); if (!rr) S.reord = null; else if (S.reord && S.reord.key !== rr.ids.join()) S.reord = null; const ch = v.chain || []; const d = myDecision();
  const canReact = !!(d && d.kind === 'priority' && !d.confirmOnly && ch.length);
  const res = chResultEl();
  box.className = 'chainbox' + (ch.length || res ? ' has' : '') + (canReact ? ' react' : '') + (S.chCol && ch.length ? ' col' : '');
  if (!ch.length) {
    S.chSeen = {}; S.chPinned = null;
    if (res) { box.classList.add('st-res', 'res-only'); box.append(h('div', { class: 'ch-head' }, h('span', { class: 'ch-title' }, 'Chain resolved')), res); clearTimeout(S.chResT); S.chResT = setTimeout(() => { if (S.view && !(S.view.chain || []).length) renderChain(); }, Math.max(50, S.chRes.until - Date.now() + 30)); }
    return;
  }
  S.chSeen = S.chSeen || {};
  const items = ch.slice().reverse();                        // neuestes zuerst (loest als Naechstes auf)
  const MAXN = 6, many = items.length > 2;
  const oppPrio0 = !!(v.decision && v.decision.player !== v.me && v.decision.kind === 'priority'), resolving = !canReact && !oppPrio0;
  const chItem = (it, i) => {
    const mine = it.controller === v.me, top = i === 0, bd = chBadge(it), pos = ch.length - ch.indexOf(it);   // 1 = loest zuerst auf
    const thumb = chainFace(it, 'ch1'); thumb.setAttribute('data-fx', 'chain:' + it.id);
    const fresh = !S.chSeen[it.id]; S.chSeen[it.id] = 1;
    const inf = it.defId ? ci(it.defId) : null, si = srcInfo(it), name = inf ? inf.name : si.name;
    const bi = ch.indexOf(it), uit = bi > 0 ? ch[bi - 1] : null, under = uit ? (uit.defId ? ci(uit.defId).name : srcInfo(uit).name) : null;
    const extra = chExtra(it, ch), tg = chTargetEls(it), dst = chDest(it), cx = chChoice(it);
    const txt = String(it.text || (inf && inf.text) || '').replace(/\[([^\]]+)\]/g, keepCostTok).replace(/\s*\n\s*/g, ' ');
    const body = h('div', { class: 'ch-body' },
      h('div', { class: 'ch-l1' }, h('span', { class: 'ch-badge', style: { '--bc': bd.col } }, kindIcon(bd.key, 13), bd.label), h('b', { class: 'ch-name' }, name)),
      h('div', { class: 'ch-who' }, h('i', { class: 'dot' }), mine ? 'You' : pn(it.controller)),
      h('div', { class: 'ch-why' }, chWhy(it)),
      under ? h('div', { class: 'ch-resp', title: 'Played in response – it resolves before the item below' }, h('i', null, '↩'), ' In response to ', h('b', null, under)) : null,
      extra ? h('div', { class: 'ch-extra' }, h('i', null, '⧉'), extra) : null,
      txt ? h('div', { class: 'ch-fx' }, snip(txt, top ? 190 : 110)) : null,
      tg.length ? h('div', { class: 'ch-tgs' }, h('span', { class: 'ch-tgl' }, '→'), tg.slice(0, 4).map(t => h('span', { class: 'ch-tg', title: t.name }, t.defId ? cardEl({ defId: t.defId, id: 'cht' + t.id }, { size: 'tgt', noId: true, defOnly: true }) : null, h('em', null, t.name))), tg.length > 4 ? h('span', { class: 'ch-tgl' }, '+' + (tg.length - 4)) : null) : null,
      (dst || cx.length) ? h('div', { class: 'ch-dest', 'data-role': 'ch-dest' }, dst ? h('span', { class: 'ch-dst', title: 'Destination' }, h('i', null, '➜'), ' to ', h('b', null, dst.name)) : null, cx.map(t => h('span', { class: 'ch-chip' }, snip(t, 60)))) : null);
    return h('div', { class: 'ch-item ' + (top ? 'top ' : 'back ') + (mine ? 'mine' : 'opp') + (many && !top ? ' slim' : '') + (extra ? ' has-extra' : '') + (S.chPinned === it.id ? ' pinned' : '') + (top && resolving ? ' resolving' : '') + (fresh && S.fxOn !== false ? ' enter' : ''), 'data-chain-id': it.id, 'data-def-id': it.defId || '', 'data-trig': bd.key, style: { '--i': i, '--bc': bd.col }, onclick: () => chPin(it.id) },
      h('div', { class: 'ch-num', title: top ? 'Resolves next' : 'Resolves ' + (i + 1) + '. (after the items above)' }, pos),
      h('div', { class: 'ch-thumb' }, thumb), body,
      top ? h('div', { class: 'ch-next' }, resolving ? 'Resolving…' : 'Resolves next') : null);
  };
  const shown = items.slice(0, MAXN);
  const oppPrio = !!(v.decision && v.decision.player !== v.me && v.decision.kind === 'priority');
  box.classList.add(canReact ? 'st-react' : oppPrio ? 'st-opp' : 'st-res');
  box.append(...[h('div', { class: 'ch-head' }, h('span', { class: 'ch-title' }, canReact ? 'Your priority' : oppPrio ? pn(v.decision.player) + ' has priority' : 'Chain resolving'), h('span', { class: 'ch-count' }, ch.length), ch.length > 1 ? h('button', { type: 'button', class: 'ch-fold', title: S.chCol ? 'Show the whole chain' : 'Show only the top item', 'aria-label': 'Collapse or expand the chain', 'aria-expanded': S.chCol ? 'false' : 'true', onclick: () => { S.chCol = !S.chCol; renderChain(); } }, S.chCol ? '▸ +' + (ch.length - 1) : '▾') : null, rr && !S.reord ? h('button', { type: 'button', class: 'ro-open', title: 'Choose the order your simultaneous triggers resolve in', onclick: () => { S.reord = { key: rr.ids.join(), order: rr.ids.slice().reverse() }; renderChain(); } }, 'Reorder') : null),
    h('div', { class: 'ch-prio' }, h('i', { class: 'pdot' }), canReact ? 'Respond with a Reaction or Pass' : oppPrio ? 'Waiting for a response…' : 'Resolving the top item…'),
    res || null,
    rr && S.reord ? reorderPanel(rr) : null,
    h('div', { class: 'ch-list2', style: { '--n': shown.length } }, (S.chGhost || []).filter(g => g.until > Date.now()).map(chGhostEl), shown.map(chItem), items.length > MAXN ? h('div', { class: 'ch-more' }, '+' + (items.length - MAXN) + ' more below') : null),
    h('div', { class: 'ch-foot' }, 'Last in, first out: the top item resolves first; each player may respond before it does.')].filter(Boolean));
}
function placeLast() { // Letzte-Aktion-Streifen sitzt exakt ueber der Zug-/Phasen-Anzeige der Kopfzeile (verdeckt weder Tisch noch Knoepfe)
  const b = S.el.last, t = S.el.header && S.el.header.querySelector('.turn'); if (!b || !t || !S.el.game) return;
  const r = t.getBoundingClientRect(), gr = S.el.game.getBoundingClientRect();
  b.style.left = (r.left - gr.left) + 'px'; b.style.top = (r.top - gr.top) + 'px'; b.style.width = r.width + 'px'; b.style.height = r.height + 'px';
}
function renderLast() {
  const box = S.el.last; if (!box) return; clear(box);
  const a = S.lastActs[S.lastActs.length - 1]; if (!a) return;
  box.title = a.text;
  box.append(a.defId ? cardEl({ defId: a.defId, id: 'la' }, { size: 'tgt', noId: true, defOnly: true }) : h('span', { class: 'la-ico' }, '•'), h('span', { class: 'la-txt' }, a.text));
  placeLast();
}
function pushLast(defId, text) {
  S.lastActs.push({ defId, text }); while (S.lastActs.length > 2) S.lastActs.shift(); renderLast(); placeLast();
  const b = S.el.last; if (!b) return; b.classList.add('on'); clearTimeout(S.lastT); S.lastT = setTimeout(() => b.classList.remove('on'), 4800);
}
// Entscheidungsfeld: bezieht sich eine Option-Entscheidung auf Karten, werden sie gross gezeigt
function decisionCards(d) {
  if (!d || d.kind !== 'option') return [];
  let list = (d.cards || []).filter(c => c && c.defId);
  if (!list.length && d.forCard) {
    const l = S.loc[d.forCard]; if (l && l.card && l.card.defId) list = [l.card];
    else { const it = (S.view.chain || []).find(x => x.cardId === d.forCard); if (it) list = [{ defId: it.defId, id: it.cardId }]; }
  }
  return list.slice(0, 3);
}
function decidePanel(d) { // Optionsfragen mit wenigen Optionen erscheinen als Panel in der Tischmitte (nie unten rechts ueber der HUD)
  return !!(d && d.kind === 'option' && (d.options || []).length && (d.options || []).length < OPT_BIG);
}
function renderDecide() {   // v13: EINE Entscheidungskarte fuer Ziele, Optionen, Ja/Nein, Kosten, Modi
  const host = clear(S.el.decide); const d = myDecision(); S.root.classList.remove('dc-on'); if (!d) return;
  const panel = decidePanel(d); if (!panel && !(S.dcBtns && S.dcBtns.d === d)) return;
  if (S.lookPanel && S.lookData && /^(targets|option|pay)$/.test(d.kind)) { S.dcLook = { key: dcKey(d), title: S.lookData.title, cards: S.lookData.cards }; closeLookPanel(); }
  let btns, X = {};
  if (panel) {
    const bfIds = optBfIds(d), so = dcSource(d), yn = dcIsYN(d);
    const btn = (label, i, cancel) => { const b = h('button', { class: 'btn dbtn' + (i === 0 && !cancel && (d.options || []).length === 1 ? ' primary' : yn && i === 0 && !cancel ? ' primary' : yn && i === 1 && !cancel ? ' skip-btn' : ''), 'data-dbtn': cancel ? 'cancel' : String(i), 'data-act': cancel ? 'cancel' : 'option-' + i, onclick: () => send(cancel ? { type: 'cancel' } : { type: 'option', index: i }) }, label);
      if (!cancel && bfIds && bfIds[i]) { b.setAttribute('data-bf-opt', bfIds[i]); b.addEventListener('mouseenter', () => hlBf(bfIds[i], true)); b.addEventListener('mouseleave', () => hlBf(bfIds[i], false)); } return b; };
    btns = (d.options || []).map((o, i) => btn(yn ? (i === 0 ? dcYesLabel(d, so) : dcNoLabel(d)) : o, i, false)); if (d.canCancel) btns.push(btn('Cancel', 0, true));
  } else { btns = S.dcBtns.btns; X = S.dcBtns; }
  const p = dcardEl(d, { btns, paysrc: X.paysrc, wt: X.wt, psub: X.psub }); host.append(p); S.root.classList.add('dc-on'); dcDock(p);
}
// Mittelkarte: oberstes Kettenelement gross + EINE Zeile darunter (wer / was / Wirkung); sonst bleibt die Mitte frei
function stageLine(it) {
  const v = S.view, o = originOf(it), src = srcInfo(it), inf = it.defId ? ci(it.defId) : null;
  const tg = (it.targets || []).map(t => { const l = S.loc[t]; return l && l.card && l.card.defId ? ci(l.card.defId).name : (/^bf\d/.test(t) ? bfName(t) : null); }).filter(Boolean);
  const dst0 = chDest(it), on = (tg.length ? ' → ' + tg.slice(0, 2).join(', ') + (tg.length > 2 ? ' …' : '') : '') + (dst0 ? ' to ' + dst0.name : '');
  if (dst0) return chainSummary(it);
  if (o.type === 'hand') return whoName(it.controller) + ' ' + playVerb(it) + ' ' + (inf ? inf.name : src.name) + on;
  if (o.type === 'ability') return whoName(it.controller) + ' ' + (it.controller === v.me ? 'activate' : 'activates') + ' ' + src.name + on;
  return o.cap + ' of ' + src.name + on;
}
// Lichtstrahl von der Quelle (Battlefield / Einheit / Legende) zur Plakette auf der Buehne
function stageBeam(srcEl, tx, ty, col) {
  let svg = S.el.beam; if (!svg) { svg = S.el.beam = sv('svg', { class: 'stage-beam' }); S.el.game.appendChild(svg); }
  clear(svg); svg.style.display = 'none'; if (!srcEl || !S.fxOn) return;
  const r = srcEl.getBoundingClientRect(); if (!r.width) return; const a = ctr(r), rc = col.join(',');
  const dx = tx - a.x, dy = ty - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, bow = Math.min(36, len * .08), qx = (a.x + tx) / 2 + nx * bow, qy = (a.y + ty) / 2 + ny * bow;
  const d = 'M' + a.x.toFixed(1) + ',' + a.y.toFixed(1) + ' Q' + qx.toFixed(1) + ',' + qy.toFixed(1) + ' ' + tx.toFixed(1) + ',' + ty.toFixed(1);
  svg.setAttribute('width', window.innerWidth); svg.setAttribute('height', window.innerHeight); svg.style.display = 'block';
  svg.appendChild(sv('path', { d, fill: 'none', stroke: 'rgba(' + rc + ',.2)', 'stroke-width': 14, 'stroke-linecap': 'round' }));
  svg.appendChild(sv('path', { d, fill: 'none', stroke: 'rgba(' + rc + ',.9)', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
  svg.appendChild(sv('path', { d, class: 'beam-core', fill: 'none', stroke: '#fff', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-dasharray': '10 18' }));
  svg.appendChild(sv('circle', { cx: a.x, cy: a.y, r: 7, fill: 'rgba(' + rc + ',.9)' }));
}
// Docked showcase: while I have to decide, the trigger card never sits over the board. It shrinks into the free spot closest to the top centre; hovering (or tapping) the mini card enlarges it.
function dockSpot(w, hh, keep) {
  const tb = S.el.table.getBoundingClientRect(), hd = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0, W = window.innerWidth, H = window.innerHeight;
  const boxes = []; S.root.querySelectorAll('.card, .hid-slot, button, .bf-name, .bf-tags, .bf-sum .bs, .bf-sum .bsx, .chain > *, .rbar > *, .flag, .zlabel, .header > *, .rune').forEach(n => { if (n.closest('.stage-host, .fx-layer, .modal-back, .preview')) return; const r = n.getBoundingClientRect(); if (r.width > 2 && r.height > 2) boxes.push(r); });
  if (keep && keep.x + w <= W && keep.y + hh <= H && !boxes.some(r => Math.min(keep.x + w, r.right) > Math.max(keep.x, r.left) && Math.min(keep.y + hh, r.bottom) > Math.max(keep.y, r.top))) return { x: keep.x, y: keep.y, overlap: 0 };   // stay put while the spot is still free
  let best = null; const px = tb.left + tb.width / 2 - w / 2, py = Math.max(hd, tb.top) + 4;
  for (let y = Math.max(2, hd + 2); y <= H - hh - 2; y += 8) for (let x = 2; x <= W - w - 2; x += 8) {
    let o = 0; for (let i = 0; i < boxes.length; i++) { const r = boxes[i], ox = Math.min(x + w, r.right) - Math.max(x, r.left), oy = Math.min(y + hh, r.bottom) - Math.max(y, r.top); if (ox > 0 && oy > 0) o += ox * oy; }
    const score = o * 1000 + Math.abs(x - px) + Math.abs(y - py) * 1.6;
    if (!best || score < best.score) best = { x, y, score, overlap: o };
  }
  return best || { x: W - w - 4, y: hd + 4 };
}
function dockReveal() { const n = S.rvStayEl; if (!n) return; const d = myDecision(); n.classList.toggle('docked', !!(d && !d.waiting && (d.kind === 'priority' || d.kind === 'targets'))); }
function renderStage() {
  const host = S.el.stage; if (!host) return; const v = S.view, d = myDecision(); dockReveal();
  const prevBox = host.style.display !== 'none' && host.firstChild ? host.firstChild.getBoundingClientRect() : null;
  S.stageOn = false; if (S.el.game) S.el.game.classList.remove('stage-on');
  if (S.el.table) S.el.table.querySelectorAll('.stage-src').forEach(n => n.classList.remove('stage-src'));
  if (!v || !d || d.kind !== 'priority' || !(v.chain && v.chain.length) || !S.el.table) { host.style.display = 'none'; clear(host); S.stageKey = null; if (S.el.beam) S.el.beam.style.display = 'none'; return; }
  const it = v.chain[v.chain.length - 1]; const tr = S.el.table.getBoundingClientRect(); const fresh = S.stageKey !== it.id; S.stageKey = it.id; S.stageOn = true;
  if (S.el.game) S.el.game.classList.add('stage-on');
  const lr = S.el.table.querySelector('.lanes'); const lrr = lr ? lr.getBoundingClientRect() : tr;
  const rows = S.el.table.querySelectorAll('.rrow'); let top = tr.top + 4, bot = tr.bottom - 4;   // Platz zwischen den Runenstreifen (bleiben frei)
  rows.forEach(r => { const rr = r.getBoundingClientRect(); if (rr.height < 2 || r.closest('.compact')) return; if (rr.bottom < lrr.top) top = Math.max(top, rr.bottom + 2); else if (rr.top > lrr.bottom) bot = Math.min(bot, rr.top - 2); });
  const o = originOf(it), capH = 40 + 24 + (it.why ? 18 : 0), maxW = Math.max(90, (bot - top - capH - 8) / 1.396);
  clear(host); host.style.display = ''; host.style.left = (tr.left + tr.width / 2) + 'px';
  const sw = Math.min(parseFloat(getComputedStyle(S.root).getPropertyValue('--showw')) || 200, maxW); host.style.setProperty('--showw', sw.toFixed(0) + 'px');
  const mine = it.controller === v.me; const cardH = sw * 1.396 + capH;
  const cy = Math.max(top + cardH / 2, Math.min(bot - cardH / 2, lrr.top + lrr.height / 2)); host.style.top = cy.toFixed(0) + 'px';
  const cap = h('div', { class: 'stage-cap' }, h('i', null, srcInfo(it).ic), ' ', stageLine(it), it.why ? h('small', { class: 'stage-why' }, (TRIG_LBL[it.trigger] && it.kind === 'trigger' ? TRIG_LBL[it.trigger] + ' – ' : 'Because: ') + String(it.why).replace(/\.$/, '')) : null);
  const face = chainFace(it, 'show'), hc = face.querySelector('.howchips'); if (hc) { hc.classList.remove('side'); hc.classList.add('mini'); cap.appendChild(hc); }
  host.append(h('div', { class: 'stage-card k-' + o.type + ' ' + (mine ? 'mine' : 'opp') + (fresh ? ' in' : ''), style: { '--ab': o.col } }, face, cap));
  // dock: full-size layout is measured, then scaled down and moved to a free spot
  host.classList.add('docked'); host.classList.toggle('peek', !!S.stagePeek && S.stagePeek === it.id);
  const card = host.firstChild, full = card.firstChild, fw = full.offsetWidth || sw, fh = full.offsetHeight || sw * 1.396;
  const mw = Math.round(clamp(window.innerHeight * .1, 44, 92)), k = mw / fw, mh = Math.round(fh * k);
  const spot = dockSpot(mw, mh, S.dockAt);
  S.dockAt = spot; host.style.left = '0px'; host.style.top = '0px'; host.style.translate = spot.x + 'px ' + spot.y + 'px'; host.style.width = mw + 'px'; host.style.height = mh + 'px';
  const bw = card.offsetWidth || fw, bh = card.offsetHeight || cardH, big = Math.min(1.3, (window.innerHeight - 16) / bh);
  const ex = clamp(spot.x + mw / 2 - bw * big / 2, 8, window.innerWidth - bw * big - 8) - spot.x, ey = clamp(spot.y, 8, window.innerHeight - bh * big - 8) - spot.y;
  const off = (card.offsetWidth - fw) / 2 * k;
  card.style.setProperty('--dock', 'translate(' + (-off).toFixed(1) + 'px,0) scale(' + k.toFixed(3) + ')'); card.style.setProperty('--peek', 'translate(' + ex.toFixed(1) + 'px,' + ey.toFixed(1) + 'px) scale(' + big.toFixed(3) + ')');
  const hitBox = h('button', { type: 'button', class: 'stage-hit', 'data-act': 'stage-peek', 'aria-label': 'Show the card that is waiting to resolve', onpointerenter: ev => { if (ev.pointerType !== 'touch') { S.stagePeek = it.id; host.classList.add('peek'); } }, onpointerleave: ev => { if (ev.pointerType !== 'touch') { S.stagePeek = null; host.classList.remove('peek'); } },
    onclick: ev => { ev.stopPropagation(); if (!S.touch) return; const on = !host.classList.contains('peek'); S.stagePeek = on ? it.id : null; host.classList.toggle('peek', on); clearTimeout(S.peekT); if (on) S.peekT = setTimeout(() => { S.stagePeek = null; host.classList.remove('peek'); }, 2600); } });
  host.append(hitBox);
  // board cards may still be gliding into place: look again once they have settled
  clearTimeout(S.dockT); S.dockT = setTimeout(() => { if (!S.stageOn || S.stageKey !== it.id || !S.el.table) return; const q = dockSpot(mw, mh, S.dockAt); if (!q.overlap || Math.abs(q.x - spot.x) + Math.abs(q.y - spot.y) < 4) { const r = hitBox.getBoundingClientRect(); if (![...S.root.querySelectorAll('.hid-slot, .hand-me .card, .lanes .card')].some(n => { const b = n.getBoundingClientRect(); return Math.min(r.right, b.right) - Math.max(r.left, b.left) > 2 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2; })) return; } S.dockAt = q; host.style.translate = q.x + 'px ' + q.y + 'px'; }, 800);
  // smooth shrink: from the middle of the table (new item) or from where the card was before
  const was = fresh ? { left: tr.left + tr.width / 2 - fw / 2, top: cy - fh / 2, width: fw } : prevBox;
  if (was && card.animate && S.fx !== 'aus' && !host.classList.contains('peek') && (fresh || Math.abs(was.left - spot.x) + Math.abs(was.top - spot.y) > 6)) card.animate([{ transform: 'translate(' + (was.left - spot.x).toFixed(1) + 'px,' + (was.top - spot.y).toFixed(1) + 'px) scale(' + (was.width / fw).toFixed(3) + ')', opacity: fresh ? 0 : 1 }, { opacity: 1, offset: .25 }, { transform: getComputedStyle(card).transform, opacity: 1 }], { duration: 420, delay: fresh ? 260 : 0, fill: 'backwards', easing: EASE.out });
  if (o.type !== 'hand') {
    const srcEl = S.el.table.querySelector('[data-fx="' + (it.originId || it.sourceId || it.cardId) + '"]');
    if (srcEl) { srcEl.classList.add('stage-src'); srcEl.style.setProperty('--sg', o.col); }
    if (o.type === 'trigger') stageBeam(srcEl, spot.x + mw / 2, spot.y + mh / 2, hexRgb(o.col)); else if (S.el.beam) S.el.beam.style.display = 'none';
  } else if (S.el.beam) S.el.beam.style.display = 'none';
}

/* Reaktionsfenster (Regeln 308-310, 334-340, 345-347): mittig ueber der Hand. Eigene Prioritaet = "Respond?" + oberstes Kettenelement + Pass; Gegner am Zug = ruhiger Hinweis;
   Showdown = Fokus-Halter + Einsatz (Battlefield, Might-Summen). Blockiert das Brett nicht (nur Knopf/Leiste klickbar, kompakt). */
function sdStake(sd) {
  const v = S.view, bf = sd && v.battlefields.find(b => b.id === sd.bf); if (!bf) return null;
  const tot = [0, 0]; (bf.units || []).forEach(u => { const cc = v.computed && v.computed[u.id]; const m = cc && cc.might != null ? cc.might : (ci(u.defId) || {}).might || 0; const o = u.controller; if (o != null) tot[o & 1] += m; });
  return { name: bfName(sd.bf), mine: tot[v.me & 1], opp: tot[1 - (v.me & 1)], combat: !!sd.combat };
}
function renderReact() {
  const el = S.el.rbar; if (!el) return; const v = S.view, root = S.root;
  const d = v && v.decision, ch = (v && v.chain) || [], sd = v && v.showdown;
  const mineP = !!(d && d.kind === 'priority' && d.player === v.me && !d.waiting && !d.confirmOnly);
  const oppP = !!(d && d.kind === 'priority' && (d.player !== v.me || d.waiting));
  const sig = JSON.stringify([mineP, oppP, ch.map(i => i.id), sd && [sd.bf, sd.focus, sd.combat], v && v.legal && v.legal.filter(a => a.type === 'play').length, v && d && d.context]);
  if (root) { root.classList.toggle('tsel-on', !!(d && d.kind === 'targets' && !d.waiting && d.player === v.me)); root.classList.toggle('rx-mine', mineP); root.classList.toggle('rx-opp', oppP && !mineP); }
  if (!v || v.phase === 'gameover' || !d || d.kind !== 'priority' || (!mineP && !oppP && !sd)) { if (el._sig !== '') { clear(el); el.className = 'rbar'; el._sig = ''; } return; }
  if (el._sig === sig) return; el._sig = sig;
  clear(el);
  const top = ch[ch.length - 1], inCh = !!top, nPlay = mineP ? new Set((v.legal || []).filter(a => a.type === 'play').map(a => a.cardId)).size : 0;
  const stake = sd ? sdStake(sd) : null, focusMine = sd && sd.focus === v.me;
  el.className = 'rbar ' + (mineP ? 'mine' : 'opp') + (inCh ? ' in-chain' : '') + (sd ? ' in-sd' : '');
  if (sd && stake && !inCh) {   // Showdown ohne Kette: Fokus + Einsatz
    el.append(h('div', { class: 'rb-sd' }, h('span', { class: 'rb-k' }, sd.combat ? 'Combat showdown' : 'Showdown'), h('b', { class: 'rb-bf' }, stake.name),
      h('span', { class: 'rb-focus ' + (focusMine ? 'me' : 'opp') }, focusMine ? 'Your focus' : pn(sd.focus) + ' has focus'),
      sd.combat ? h('span', { class: 'rb-might', title: 'Total might at this battlefield' }, h('i', { class: 'me' }, stake.mine), ' vs ', h('i', { class: 'opp' }, stake.opp)) : h('span', { class: 'rb-might' }, 'Claims the battlefield')));
  }
  if (mineP) {
    const face = top ? chainFace(top, 'ch1') : null;
    el.append(h('div', { class: 'rb-main' },
      face ? h('div', { class: 'rb-face' }, face) : h('div', { class: 'rb-face sd' }, h('i', null, '⚑')),
      h('div', { class: 'rb-txt' }, h('b', { class: 'rb-q' }, 'Respond?'),
        h('span', { class: 'rb-what' }, top ? chainSummary(top) : (d.context === 'showdown' ? (sd && sd.combat ? 'Play an Action or Reaction before combat damage' : 'Play an Action or Reaction, or pass to claim it') : 'Your priority')),
        h('span', { class: 'rb-sub' }, nPlay ? nPlay + ' playable ' + (nPlay === 1 ? 'card' : 'cards') + ' glowing in your hand' : 'Nothing playable right now – you can pass')),
      h('button', { type: 'button', class: 'rb-pass', 'data-act': 'rbar-pass', title: 'Pass priority. When both players pass in a row, the top item resolves (or the showdown moves on).', onclick: ev => { ev.stopPropagation(); send({ type: 'pass' }); } }, h('b', null, 'Pass'), h('small', null, inCh ? 'Resolve' : sd ? (sd.combat ? 'Resolve combat' : 'End showdown') : 'Continue'))));
  } else {
    el.append(h('div', { class: 'rb-wait' }, h('span', { class: 'rb-dot' }), (d.player !== v.me ? pn(d.player) : 'Opponent') + ' may respond', h('span', { class: 'dots' }, h('i'), h('i'), h('i'))));
  }
}
function renderSide() { arrowWatch(); renderChain(); try { renderReact(); } catch (e) { /* ignore */ } renderStage(); renderAction(); renderDecide(); drawTgAim(); tourMaybe(); }

/* ------------------------------------------------------------------ action area (Sidebar) */
function renderAction() {
  const box = clear(S.el.action); const p = promptEl(); const u = undoEl();
  const waiting = p.classList.contains('waiting'); const dd0 = myDecision(); S.dcBtns = null;
  const cardMode = !waiting && !!dd0 && (dd0.kind === 'targets' || dd0.kind === 'pay' || (dd0.kind === 'option' && !decidePanel(dd0)));
  if (cardMode) { const tx0 = p.querySelector('.ptext'); S.dcBtns = { d: dd0, btns: Array.from(p.querySelectorAll('.pbtns .btn')), paysrc: p.querySelector('.paysrc'), wt: tx0 && tx0.querySelector('.wt'), psub: tx0 && tx0.querySelector('.psub') }; }
  box.className = 'actionbox' + (waiting ? ' waiting' : '') + (S.view && S.view.active === S.view.me ? ' mine' : ' theirs');
  const row = h('div', { class: 'mainrow' }); if (u) row.append(u);
  { const dd = S.view && S.view.decision; if (dd && dd.kind === 'priority' && !dd.waiting && dd.player === S.view.me && S.session && S.session.mode !== 'hotseat')
    row.append(h('button', { class: 'btn sm autosw' + (S.auto ? ' on' : ''), 'aria-pressed': S.auto ? 'true' : 'false', 'data-act': 'autoconfirm', title: 'Auto-confirm when I cannot respond (default: off = you always confirm)', onclick: () => setAuto(!S.auto) }, h('span', { class: 'ui' }, S.auto ? '⏩' : '⏸'), h('span', { class: 'ul' }, 'Auto'))); }
  let prm = p.querySelector('.pbtns .primary'); if (!prm && !waiting) prm = p.querySelector('.pbtns .btn.skip-btn');   // optionale Ziele: Skip-Knopf bleibt im Aktionsfeld (sonst leer)
  const tx = p.querySelector('.ptext');
  if (cardMode) { /* Knoepfe stehen in der Entscheidungskarte */ } else if (prm) row.append(prm); else if (waiting && tx) { tx.classList.add('waitpill'); row.append(tx); }
  // Hinweise und Nebenknoepfe: eigene reservierte Zeile ueber der Hand (verdeckt weder Runenleiste noch Brett)
  const hint = clear(S.el.hint); const sec = Array.from(p.querySelectorAll('.pbtns .btn')).filter(b => b !== prm);
  const idle = p.classList.contains('quiet') && !p.classList.contains('has-wt') && !p.classList.contains('confirm-only');
  if (!waiting && tx && !cardMode && !(dd0 && dd0.kind === 'option' && decidePanel(dd0))) {
    if (p.classList.contains('has-decide')) tx.querySelectorAll('.wt').forEach(n => n.remove());
    const kids = Array.from(tx.childNodes).filter(n => !(n.classList && n.classList.contains('paysrc')));
    const hd = h('div', { class: 'hint-txt' + (idle ? ' idle' : '') + (tx.querySelector('.to-src') ? ' trig' : '') }, kids);
    const src = tx.querySelector('.paysrc');
    if (!(idle && !kids.length)) hint.append(hd); if (src) hint.append(src); if (sec.length) hint.append(h('div', { class: 'hint-btns' }, sec));
    hint.title = hd.textContent;
  }
  hint.classList.toggle('empty', !hint.firstChild);
  p.querySelectorAll('.ptext').forEach(n => n.remove()); p.querySelectorAll('.pbtns').forEach(n => n.remove());
  p.append(row); box.append(p);
  try { S.el.game.style.setProperty('--ach', box.offsetHeight + 'px'); } catch (e) { /* ignore */ }
}
function canUndoNow() { const v = S.view, s = S.session; return !!(v && v.canUndo) || !!(s && typeof s.canUndo === 'boolean' && s.canUndo); }
function doUndo() {
  if (!canUndoNow()) { toast((S.view && S.view.undoReason) || 'Undo is not possible right now.', 'info'); return; }
  const s = S.session; S.sel = []; S.tsel = []; closePopover(); S.mineExpect = 1; S.mineT = performance.now(); sfx('click');
  try { if (s && typeof s.undo === 'function') s.undo(); else send({ type: 'undo' }); } catch (e) { toast(errText(e), 'err'); }
}
function undoEl() {
  const v = S.view; if (!v || v.phase === 'gameover' || !S.session) return null;
  const on = canUndoNow();
  return h('button', { class: 'btn sm undo', 'data-act': 'undo', disabled: !on, onclick: doUndo,
    title: on ? 'Undo last action (Ctrl+Z)' : (v.undoReason || 'Not possible any more: hidden information was revealed, the opponent responded, or there is nothing to undo.') }, h('span', { class: 'ui' }, '↶'), h('span', { class: 'ul' }, 'Undo'));
}
function hlBf(id, on) { const n = S.el.table && S.el.table.querySelector(id === 'base' ? '.base.mine' : '.bf[data-bf="' + id + '"]'); if (n) n.classList.toggle('hl', !!on); }
// Kurze Zeile zum Prioritaetsfenster (d.window der Engine): "Computer spielt Fireball auf Garen", "Battlefield X löst aus: ..."
function windowText(d) {
  const w = d && d.window; if (!w) return ''; const v = S.view; const mine = w.controller === v.me; const who = mine ? 'You' : pn(w.controller);
  const nm = id => { if (/^bf\d/.test(id)) return bfName(id); const l = S.loc[id]; return l && l.card && l.card.defId ? ci(l.card.defId).name : null; };
  const tg = (w.targetIds || []).map(nm).filter(Boolean).filter(x => x !== w.sourceName); const on = tg.length ? ' on ' + tg.slice(0, 2).join(' and ') + (tg.length > 2 ? ' …' : '') : '';
  const kind = { battlefield: 'Battlefield', legend: 'Legend', card: 'Card' }[w.source] || 'Card'; const src = w.sourceName || '';
  if (w.kind === 'showdown') return (w.combat ? 'Combat' : 'Showdown') + (w.bf ? ' at ' + bfName(w.bf) : '') + ' begins';
  if (w.itemKind === 'spell') return who + (mine ? ' play ' : ' plays ') + src + on;
  if (w.itemKind === 'trigger') return kind + ' ' + src + ' triggers' + (w.text ? ': ' + snip(w.text, 44) : '') + on;
  if (w.itemKind === 'ability') return src + ': ability' + (w.text ? ' – ' + snip(w.text, 56) : '') + on;
  return d.prompt || '';
}
/* ------------------------------------------------------------------ v13 clarity: einheitliche Entscheidungskarte, Glossar, Tour */
const TRIG_LBL = { deathknell: 'Deathknell', attack: 'Attack trigger', defend: 'Defend trigger', play: 'Play trigger', move: 'Move trigger', conquer: 'Conquer trigger', hold: 'Hold trigger', spell: 'Spell', ability: 'Ability', legend: 'Legend trigger', battlefield: 'Battlefield trigger', delayed: 'Delayed trigger', replacement: 'Replacement' };
const dcCap = s => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const dcShort = n => String(n || '').split(',')[0];
function dcClean(t) { return String(t || '').replace(/\[([^\]]+)\]/g, keepCostTok).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim(); }
function dcClause(t) {   // Effekttext -> kurzer Satz: "Deal 2 damage to a unit"
  t = dcClean(t).replace(/^(?:Deathknell|Hold|Conquer|Attack|Defend|Play|Legion|Action|Reaction|Hidden|Ambush|Accelerate)\s*[—:-]+\s*/i, '').replace(/^(?:When|Whenever|At|After)\b[^,.]*,\s*/i, '').replace(/^(?:You may|May)\s+/i, '').replace(/^Then,?\s+/i, '');
  t = t.split(/[.!](?:\s|$)/)[0].replace(/\?$/, ''); return dcCap(t);
}
function dcVerb(t, n) {   // "Choose a unit to deal 2 damage to" -> "deal 2 damage"
  let s = dcClause(t).replace(/^(?:Do you want to|Would you like to|Will you|Do you)\s+/i, '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:choose|select|pick|target)\b.*?\bto\s+(?=[a-z])/i, '').replace(/^(?:choose|select|pick)\s+/i, 'choose ');
  const m = /^(\S+(?:\s+\S+)+?)\s+(?:to|on|from|at|into|onto|that|who|which)\s+/i.exec(s); if (m && m[1].split(' ').length >= 2) s = m[1];
  if (s.length > (n || 30)) { s = s.slice(0, n || 30); s = s.slice(0, s.lastIndexOf(' ') > 8 ? s.lastIndexOf(' ') : s.length) + '…'; }
  return s.charAt(0).toLowerCase() + s.slice(1);
}
function dcStrip(p, name) { p = String(p || '').trim(); if (name && p.toLowerCase().indexOf(name.toLowerCase() + ':') === 0) return p.slice(name.length + 1).trim(); return p.replace(/^[A-Z][^:?.!]{1,38}:\s+(?=\S)/, ''); }
function dcIsYN(d) { const o = (d && d.options) || []; return !!d && d.kind === 'option' && o.length === 2 && /^yes\b/i.test(o[0]) && /^no\b/i.test(o[1]); }
function dcSource(d) {
  const v = S.view; let id = d.forCard || null, defId = null, it = null;
  if (id) { it = (v.chain || []).slice().reverse().find(x => (x.cardId || x.originId || x.sourceId) === id) || null; const l = S.loc[id]; defId = l && l.card && l.card.defId || it && it.defId || null; }
  if (!defId && d.cards && d.cards[0] && d.cards.length === 1) { defId = d.cards[0].defId; id = id || d.cards[0].id; }
  if (!defId && S.apCtx && S.apCtx.id && S.loc[S.apCtx.id] && S.loc[S.apCtx.id].card) { id = S.apCtx.id; defId = S.loc[id].card.defId; }
  if (!defId) { const m = /^([^:?]{2,40}):/.exec(String(d.prompt || '')); if (m) { const nm = m[1].trim().toLowerCase(); const hit = Object.entries(S.loc).filter(([i, l]) => l.card && l.card.defId && ci(l.card.defId).name.toLowerCase() === nm).sort((a, b) => (b[1].zone === 'hand' || b[1].zone === 'championZone') - (a[1].zone === 'hand' || a[1].zone === 'championZone'))[0]; if (hit) { id = hit[0]; defId = hit[1].card.defId; } else { const D = defOf; if (!S.nameDef) { S.nameDef = {}; try { Object.keys(RB.Cards.defs).forEach(k => { const n = RB.Cards.defs[k].name; if (n && !S.nameDef[n.toLowerCase()]) S.nameDef[n.toLowerCase()] = k; }); } catch (e) { /* ignore */ } } if (S.nameDef[nm]) defId = S.nameDef[nm]; } } }
  return defId ? { defId, id, name: ci(defId).name, it } : null;
}
const TRIG_RX = { deathknell: /deathknell|when (?:i|this|it) (?:die|dies)|when i'm killed/i, death: /deathknell|when (?:i|this|it) (?:die|dies)|when i'm killed/i, play: /when you play me|when i'm played|when i enter|play me/i, attack: /when i attack|when (?:i|we) (?:attack|move to a battlefield)|attack/i,
  defend: /when i defend|defend/i, conquer: /conquer/i, hold: /\bhold/i, move: /when i move|\bmove/i, ready: /when i (?:become|am) ready|ready/i, chosen: /when i'm chosen|chosen|targeted/i, legend: /.*/, battlefield: /.*/ };
function dcTrigKind(src, d) {   // Art des ausloesenden Effekts: Kettenelement-trigger, sonst why-Label, sonst Fragetext
  const it = src && src.it; if (it && it.trigger) return it.trigger;
  const w = src && dcWhy(src, d); if (w && w.k) { const k = Object.keys(TRIG_LBL).find(x => TRIG_LBL[x] === w.k); if (k) return k; if (/deathknell/i.test(w.k)) return 'deathknell'; }
  return null;
}
function dcTrigPara(text, kind) {   // der zum Ausloeser passende Satz des Kartentexts; leer = unsicher (dann normaler Weg / voller Text)
  const rx = kind && TRIG_RX[kind]; if (!rx || kind === 'legend' || kind === 'battlefield') return '';
  const paras = String(text || '').split(/\n+|(?<=[.)])\s*(?=[A-Z\[])/).map(dcClean).filter(Boolean); const i = paras.findIndex(pp => rx.test(pp)); if (i < 0) return '';
  const out = [paras[i]]; for (let j = i + 1; j < paras.length && !/^(when|whenever|deathknell|\[|at the start|at the end)/i.test(paras[j]); j++) out.push(paras[j]);   // Folgesaetze desselben Effekts gehoeren dazu
  return out.join(' ').replace(/^\[?Deathknell\]?>?\s*/i, 'Deathknell: ');
}
function dcPara(text, prompt, exact) {   // der zur Frage passende Absatz des Kartentexts (sonst nichts statt etwas Falschem)
  const paras = String(text || '').split(/\n+|(?<=[.)])\s*(?=[A-Z])/).map(dcClean).filter(Boolean); if (!paras.length) return '';
  if (paras.length === 1) return paras[0];
  const w = String(prompt || '').toLowerCase().match(/[a-z']{4,}/g) || []; let best = '', bs = 0;
  paras.forEach(pp => { const l = pp.toLowerCase(); const sc = w.filter(x => l.indexOf(x) >= 0).length; if (sc > bs) { bs = sc; best = pp; } });
  return bs >= 1 ? best : '';
}
function dcWhy(src, d) {   // WARUM: Kettenelement-why, sonst Log-Eintrag des Triggers, sonst "You are playing X"
  const v = S.view; if (!src) return null;
  const it = src.it || (v.chain || []).slice().reverse().find(x => (x.cardId || x.originId || x.sourceId) === src.id);
  if (it && it.why) return { k: TRIG_LBL[it.trigger] || null, t: String(it.why).replace(/\.$/, '') };
  const lg = (v.log || []).slice(-14).reverse().find(e => e && e.text && src.name && e.text.indexOf(src.name) >= 0 && /goes on the chain|triggers/i.test(e.text));
  if (lg) { const m = / - ([^\[]+?)(?: \[|\.?$)/.exec(lg.text); if (m) return { k: /Deathknell/i.test(lg.text) ? 'Deathknell' : null, t: m[1].replace(/\.$/, '') }; }
  const l = S.loc[src.id];
  if (S.apCtx && S.apCtx.id === src.id) return { k: 'Ability', t: 'You activated ' + dcShort(src.name) };
  if (l && (l.zone === 'hand' || l.zone === 'championZone')) return { k: null, t: 'You are playing ' + dcShort(src.name) };
  return null;
}
function dcSelNames() { return S.tsel.map(id => { const l = S.loc[id]; return l && l.card && l.card.defId ? dcShort(ci(l.card.defId).name) : (/^bf\d/.test(id) ? bfName(id) : null); }).filter(Boolean); }
function dcYesLabel(d, src) { const p = dcStrip(d.prompt, src ? dcShort(src.name) : ''); const vb = dcVerb(p, 30); return vb ? 'Yes – ' + vb : 'Yes'; }
function dcNoLabel(d) { const t = dcClean(d.prompt).toLowerCase(); return /accelerate|additional cost|repeat|pay/.test(t) ? 'No – don\'t pay' : /\b(deal|kill|stun|damage)\b/.test(t) ? 'No – skip' : 'No'; }
function dcStripCards(d) {   // Kandidaten ausserhalb des Bretts (gesehene / Deck / Ablage / verdeckt): direkt anklickbar in der Entscheidungskarte (<= 6)
  if (!d || d.kind !== 'targets' || !S.view) return null;
  const cs = candSet(d), seen = (d.cards || []).filter(c => c && c.defId);
  const onBoard = id => { const l = S.loc[id]; return !!(l && l.card && !l.card.hidden && !OFFBOARD[l.zone] && !seen.some(x => x.id === id)); };
  const offIds = (d.candidates || []).filter(id => !onBoard(id));
  if (!offIds.length || offIds.length > 6) return null;
  const cards = []; seen.forEach(c => cards.push(S.loc[c.id] && S.loc[c.id].card && !S.loc[c.id].card.hidden ? S.loc[c.id].card : Object.assign({ owner: S.view.me }, c)));
  offIds.forEach(id => { if (!cards.some(c => c.id === id)) { const l = S.loc[id]; if (l && l.card && !l.card.hidden) cards.push(l.card); } });
  return cards.length <= 8 && cards.some(c => cs.has(c.id)) ? cards : null;
}
function dcBtnsEl(d, btns) {   // Battlefield-Wahl: Orte direkt auf dem Brett anklicken; die Namens-Knoepfe bleiben als Ausweichloesung unter "Options" (Abbrechen bleibt sichtbar)
  const arr = btns || [];
  if (!(d.kind === 'option' && decidePanel(d) && optBfIds(d))) return h('div', { class: 'dc-btns' }, arr);
  const cancel = arr.filter(b => b.getAttribute && b.getAttribute('data-dbtn') === 'cancel'), rest = arr.filter(b => cancel.indexOf(b) < 0);
  const open = S.bfOptOpen === dcKey(d);
  const det = h('details', { class: 'dc-more' }, h('summary', null, 'Options (' + rest.length + ')'), h('div', { class: 'dc-btns bf-fb' }, rest));
  if (open) det.open = true; det.addEventListener('toggle', () => { S.bfOptOpen = det.open ? dcKey(d) : null; });
  return h('div', { class: 'dc-bfpick' }, det, cancel.length ? h('div', { class: 'dc-btns' }, cancel) : null);
}
function dcardEl(d, X) {
  const v = S.view, src = dcSource(d), yn = dcIsYN(d), optT = d.kind === 'targets' && trigOptional(d), pay = d.kind === 'pay', mode = !!(d.kind === 'option' && d.map), bfIds = d.kind === 'option' ? optBfIds(d) : null;
  const sh = src ? dcShort(src.name) : '', pr = dcStrip(d.prompt, sh), why = src && !d.setupStep ? dcWhy(src, d) : null;
  const arts = d.kind === 'option' ? decisionCards(d) : []; if (!arts.length && src) arts.push({ defId: src.defId, id: src.id });
  let kick = optT ? 'Optional – you may' : yn ? 'Your choice' : bfIds ? 'Choose a battlefield' : mode ? 'Choose a mode' : pay ? 'Pay the cost' : d.kind === 'targets' ? (d.isCost ? 'Choose a cost' : (d.max > 1 ? 'Choose targets' : 'Choose a target')) : d.setupStep ? 'Game setup' : 'Choose one';
  let head = pay ? (sh ? 'Pay for ' + sh : 'Pay the cost') : (sh ? sh + ': ' : '') + dcCap(pr);
  const effT = src && !mode && !d.setupStep && !pay ? ((src.it && src.it.text) ? dcClean(src.it.text) : (S.apCtx && S.apCtx.id === src.id && S.apCtx.text) ? dcClean(S.apCtx.text) : (dcTrigPara(ci(src.defId).text, dcTrigKind(src, d)) || dcPara(ci(src.defId).text, d.prompt) || dcClean(ci(src.defId).text || '').slice(0, 220))) : '';
  let strip = null; { const sc = dcStripCards(d), cs = candSet(d); if (sc) strip = h('div', { class: 'dc-cands' }, sc.map(c => { const w = pickableCard(c, 'pick', cs, d, true); w.setAttribute('data-def-id', c.defId); if (!cs.has(c.id)) w.classList.add('dim'); w.title = (cs.has(c.id) ? '' : 'Not choosable – ') + ci(c.defId).name; return w; })); }
  X.btns = (X.btns || []).filter(b => !(strip && b.getAttribute && b.getAttribute('data-act') === 'open-pick'));
  const cons = h('div', { class: 'dc-cons' });
  if (d.kind === 'targets') {
    const n = S.tsel.length, max = d.max == null ? (d.candidates || []).length : d.max, min = d.min == null ? 1 : d.min, nm = dcSelNames();
    if (nm.length) cons.append(h('b', null, 'Selected: '), nm.join(', '), h('span', { class: 'dc-n' }, n + '/' + max));
    else cons.append(strip ? 'Click ' + (max > 1 ? 'the cards' : 'a card') + ' below to choose.' : optT ? 'Click a glowing target on the board – or answer No: nothing happens.' : 'Click ' + (max > 1 ? 'up to ' + max : 'a') + ' glowing ' + (max > 1 ? 'targets' : 'target') + ' on the board.', min === 0 && !optT ? ' You may choose none.' : '');
    if (d.isCost) cons.append(h('em', null, ' This is a cost – paid when you confirm.'));
  } else if (pay) { if (X.wt) cons.append(X.wt); if (X.psub) cons.append(X.psub); }
  else if (mode) cons.append('Pick one – the other modes do not happen.');
  else if (bfIds) cons.append('Click the glowing base / battlefield on the board, or use a button.');
  else if (yn) cons.append(/accelerate|additional cost|repeat|extra|pay/i.test(d.prompt || '') ? 'Paying uses your runes – see your resources below.' : 'Pick Yes to do it, No to skip it.');
  const showRes = pay || /pay|cost|power|energy|accelerate|repeat|extra/i.test(d.prompt || '');
  const p = h('div', { class: 'dcard k-' + d.kind + (strip ? ' wide' : '') + (optT ? ' opt' : '') + (yn ? ' yn' : '') + (why && why.k === 'Deathknell' ? ' dk' : '') + (S.view.active === v.me ? '' : ' opp-turn'), 'data-role': 'dcard' },
    arts.length ? h('div', { class: 'dc-art n' + Math.min(3, arts.length) }, arts.slice(0, 3).map(c => { const w = cardEl(c, { size: 'dec', noId: true, defOnly: true }); w.setAttribute('data-def-id', c.defId); return w; })) : null,
    h('div', { class: 'dc-body' },
      h('div', { class: 'dc-kick' }, h('span', { class: 'dc-k' }, kick), why && why.k ? h('span', { class: 'dc-k trig' }, why.k) : null),
      why ? h('div', { class: 'dc-why' }, '↯ ' + why.t) : null,
      h('div', { class: 'dc-head' }, richText(head)),
      S.dcLook && S.dcLook.key === dcKey(d) ? h('div', { class: 'dc-look' }, h('div', { class: 'dc-lt' }, S.dcLook.title), h('div', { class: 'dc-lc' }, S.dcLook.cards.slice(0, 8).map(c => { const w = cardEl({ defId: c.defId, id: null }, { size: 'tgt', noId: true, defOnly: true }); w.setAttribute('data-def-id', c.defId); w.title = c.name || ci(c.defId).name; return w; }))) : null,
      effT ? h('div', { class: 'dc-eff' }, richText(effT)) : null,
      cons, strip, showRes ? resLine() : null, X.paysrc || null,
      dcBtnsEl(d, X.btns)));
  return p;
}
function dcDock(p) {   // dockt seitlich / unten an und weicht den markierten Kandidaten aus
  const W = window.innerWidth, H = window.innerHeight; p.style.visibility = 'hidden'; p.style.left = p.style.right = p.style.top = p.style.bottom = 'auto';
  const w = p.offsetWidth, hh = p.offsetHeight, ab = S.el.action && S.el.action.getBoundingClientRect(), hand = S.el.table && document.querySelector('.hand-me'), hr = hand && hand.getBoundingClientRect();
  const sar = S.touch ? 10 : 12;
  const handTop = hr && hr.height > 20 && hr.top > H * .45 ? hr.top : H - 60;
  const opts = [{ k: 'r', x: W - w - sar, y: Math.max(8, (ab && ab.height ? ab.top : H - 60) - hh - 8) }, { k: 'l', x: sar, y: Math.max(8, handTop - hh - 8) }, { k: 't', x: Math.max(8, (W - w) / 2), y: 52 }];
  const rs = Array.from(document.querySelectorAll('.cand, .dest-ok, .bf.hl, [data-bf-opt].hl')).filter(e => !p.contains(e)).map(e => e.getBoundingClientRect()).filter(r => r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < H);
  const ov = o => rs.reduce((s, r) => s + Math.max(0, Math.min(o.x + w, r.right) - Math.max(o.x, r.left)) * Math.max(0, Math.min(o.y + hh, r.bottom) - Math.max(o.y, r.top)), 0);
  // v13: moeglichst direkt an der Quellkarte (auf dem Brett), nie ueber Kandidaten / Hand / Aktionsfeld
  const srcEl = d0 => d0 && d0.forCard && S.el.table ? [...S.el.table.querySelectorAll('.card[data-card-id="' + d0.forCard + '"]')].find(e => !e.closest('.hand-me, .preview') && e.getBoundingClientRect().width > 4) : null;
  { const se = srcEl(myDecision()); if (se) { const r = se.getBoundingClientRect(), hdr = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0, bad = dockBad().concat(rs.map(q => ({ left: q.left, right: q.right, top: q.top, bottom: q.bottom }))), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const near = [{ k: 's', x: r.right + 10, y: cy - hh / 2 }, { k: 's', x: r.left - w - 10, y: cy - hh / 2 }, { k: 's', x: cx - w / 2, y: r.top - hh - 10 }, { k: 's', x: cx - w / 2, y: r.bottom + 10 }].map(o => ({ k: o.k, x: Math.min(Math.max(8, o.x), W - w - 8), y: Math.min(Math.max(hdr + 4, o.y), H - hh - 8) }));
    const good = near.find(o => !(o.x < r.right && o.x + w > r.left && o.y < r.bottom && o.y + hh > r.top) && !bad.some(b => o.x < b.right && o.x + w > b.left && o.y < b.bottom && o.y + hh > b.top)); if (good) opts.unshift(good); } }
  let best = opts[0], bs = opts[0].k === 's' ? 0 : ov(best); if (bs > 0) opts.slice(1).forEach(o => { const s = ov(o); if (s < bs * .6) { best = o; bs = s; } });
  p.style.left = Math.round(Math.min(Math.max(4, best.x), W - w - 4)) + 'px'; p.style.top = Math.round(Math.min(Math.max(4, best.y), H - hh - 4)) + 'px'; p.setAttribute('data-dock', best.k); p.style.visibility = '';
}
/* Glossar: jedes Schluesselwort mit [data-kw] zeigt beim Ueberfahren / Antippen seine Kurzregel */
function kwLookup(txt) { let s = String(txt || '').replace(/[\[\]:]/g, '').trim(); if (/^Level \d+$/.test(s)) return kwTip('Level ' + s.slice(6)); if (s === 'Quick-Draw') s = 'QuickDraw'; return kwTip(s); }
function kwShow(el) {
  const t = kwLookup(el.getAttribute('data-kw')); if (!t) return;
  let tip = S.el.kwtip; if (!tip) { tip = S.el.kwtip = h('div', { class: 'kwtip', role: 'tooltip' }); document.body.appendChild(tip); }
  tip.textContent = ''; tip.append(h('b', null, String(el.getAttribute('data-kw')).replace(/[\[\]:]/g, '')), ' ' + t); tip.style.display = 'block';
  const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  let x = Math.min(Math.max(6, r.left + r.width / 2 - tw / 2), W - tw - 6), y = r.top - th - 8; if (y < 6) y = Math.min(H - th - 6, r.bottom + 8);
  tip.style.left = x + 'px'; tip.style.top = y + 'px'; clearTimeout(S.kwT); if (S.touch) S.kwT = setTimeout(kwHide, 4200);
}
function kwHide() { if (S.el.kwtip) S.el.kwtip.style.display = 'none'; }
function kwInit() {
  document.addEventListener('mouseover', e => { if (S.touch) return; const k = e.target.closest && e.target.closest('[data-kw]'); if (k) kwShow(k); else if (S.el.kwtip && S.el.kwtip.style.display !== 'none') kwHide(); });
  document.addEventListener('click', e => { const k = e.target.closest && e.target.closest('[data-kw]'); if (!k) { if (S.touch) kwHide(); return; } if (!S.touch || !kwLookup(k.getAttribute('data-kw')) || !k.closest('.dcard, .lgg, .evbar, .preview, .stage-host, .modal')) return; kwShow(k); if (k.closest('.dcard, .lgg, .evbar')) e.stopPropagation(); }, true);
  window.addEventListener('scroll', kwHide, true);
}
/* Einsteiger-Tour: kurz, ueberspringbar, einmalig (Einstellungen: erneut abspielen) */
const TOUR = [
  { t: 'Priority', a: '.actionbox', x: 'Only the player with priority can act. When you cannot or do not want to, press Pass (or End turn on your own turn). The game moves on when both players pass in a row.' },
  { t: 'The chain', a: '.chainbox, .ghead', x: 'Spells, abilities and triggers wait on the chain – newest on top. It resolves top to bottom, and each side may respond first. Hover an entry to see why it happened and what it targets.' },
  { t: 'Arrow colours', a: '.chainbox, .ghead', x: 'Red \u2694 damage / kill · green \u25B2 buff, heal, ready · purple \u27F2 banish / return · blue \u279C movement · yellow \u270B stun / weaken · gold \u25C6 resources / draw · grey dashed ? choose. Every arrow carries its symbol, so colour is never the only cue. Tags on cards (\u2620 dies, \u22123 HP, +2 Might) show what happens if you pass.' },
  { t: 'Showdowns', a: '.bf', x: 'Moving units to an empty or contested battlefield starts a showdown: players alternate Action and Reaction plays, then combat is resolved. Win it and you conquer the battlefield.' },
  { t: 'Hidden cards', a: '.hand-me', x: 'Cards with Hidden can be placed face-down at a battlefield you control for 1 Power and played later as a free Reaction. Drag one onto a battlefield to hide it.' }
];
function tourStop(done) { if (S.el.tour) { S.el.tour.remove(); S.el.tour = null; } document.querySelectorAll('.tour-hl').forEach(n => n.classList.remove('tour-hl')); if (done) lsSet('rb.tour', '1'); S.tourI = null; }
function tourShow(i) {
  document.querySelectorAll('.tour-hl').forEach(n => n.classList.remove('tour-hl')); if (S.el.tour) S.el.tour.remove();
  if (i >= TOUR.length) { tourStop(true); toast('Tour finished – replay it any time in Settings.', 'info'); return; }
  S.tourI = i; const st = TOUR[i], an = Array.from(document.querySelectorAll(st.a)).find(e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8; });
  if (an) an.classList.add('tour-hl');
  const b = S.el.tour = h('div', { class: 'tour', role: 'dialog', 'aria-label': 'Quick tour' },
    h('div', { class: 'tour-h' }, h('b', null, st.t), h('span', { class: 'tour-n' }, (i + 1) + ' / ' + TOUR.length)),
    h('div', { class: 'tour-x' }, st.x),
    h('div', { class: 'tour-b' }, h('button', { class: 'btn sm', 'data-act': 'tour-skip', onclick: () => tourStop(true) }, 'Skip tour'), i ? h('button', { class: 'btn sm', onclick: () => tourShow(i - 1) }, 'Back') : null, h('button', { class: 'btn sm primary', 'data-act': 'tour-next', onclick: () => tourShow(i + 1) }, i === TOUR.length - 1 ? 'Done' : 'Next')));
  document.body.appendChild(b);
  const W = window.innerWidth, H = window.innerHeight, r = an ? an.getBoundingClientRect() : { left: W / 2, right: W / 2, top: H / 2, bottom: H / 2, width: 0, height: 0 }, bw = b.offsetWidth, bh = b.offsetHeight;
  const above = (r.top + r.bottom) / 2 > H / 2; b.style.left = Math.round(Math.min(Math.max(8, (r.left + r.right) / 2 - bw / 2), W - bw - 8)) + 'px';
  b.style.top = Math.round(Math.min(Math.max(8, above ? r.top - bh - 12 : r.bottom + 12), H - bh - 8)) + 'px';
}
function tourStart() { if (!S.inGame) { lsSet('rb.tour', ''); toast('The quick tour will play at the start of your next game.', 'info'); return; } closeSettings(); tourShow(0); }
function tourMaybe() {
  if (S.tourI != null || !S.inGame || !S.view || lsGet('rb.tour', '') === '1' || (navigator.webdriver && !S.tourForce)) return;
  const d = S.view.decision; if (S.view.phase !== 'main' || !d || d.player !== S.view.me || d.kind !== 'main' || S.view.setup) return;
  clearTimeout(S.tourT); S.tourT = setTimeout(() => { if (S.inGame && S.tourI == null && lsGet('rb.tour', '') !== '1') tourShow(0); }, 1200);
}
function promptEl() {
  const v = S.view; const box = h('div', { class: 'prompt' });
  const btns = h('div', { class: 'pbtns' });
  const txt = h('div', { class: 'ptext' }); const sub = h('div', { class: 'psub' });
  box.append(txt, btns);
  const B = (label, cls, fn, o) => { o = o || {}; const b = h('button', { class: 'btn ' + (cls || '') + (o.primary ? ' primary' : ''), disabled: !!o.disabled, 'data-primary': o.primary ? '1' : null, 'data-cancel': o.cancel ? '1' : null, 'data-act': o.act || null, onclick: fn },
    o.sub ? [h('b', null, label), h('small', null, o.sub)] : label); btns.appendChild(b); return b; };
  const d = v.decision; S.root.classList.remove('trig-pick');
  if (v.phase === 'gameover') { txt.append('The game is over.'); return box; }
  if (!d) { txt.append('…'); return box; }
  if (d.waiting || d.player !== v.me) {
    box.classList.add('waiting');
    txt.append(h('span', null, isTeam(v) ? pn(d.player) + (v.chain && v.chain.length ? ' is responding' : ' is playing') : (v.chain && v.chain.length ? 'Opponent is responding' : 'Opponent\'s turn')), h('span', { class: 'dots' }, h('i'), h('i'), h('i')));
    return box;
  }
  const legalHas = t => (v.legal || []).some(a => a.type === t);
  if (d.isCost) box.classList.add('cost-pick');
  box.classList.add('k-' + d.kind);
  if (d.kind === 'main' || d.kind === 'priority') S.apCtx = null;
  const ctx = S.apCtx && (d.kind === 'targets' || d.kind === 'option' || d.kind === 'pay') ? S.apCtx : null;   // v12: Auswahl nach einem Fähigkeiten-Knopf: sagt, wofür
  if (ctx) txt.append(h('span', { class: 'apctx' }, '⚡ ' + String(ctx.name).split(',')[0] + ' – ' + snip(String(ctx.text).replace(/[.:]+$/, ''), 30) + ' → '));
  txt.append(d.isCost && !/^Kosten/i.test(d.prompt || '') ? 'Choose cost: ' + (d.prompt || '') : (d.prompt || ''));
  const KNOWN = { invite: 1,  tapRune: 1, recycleRune: 1, play: 1, move: 1, hide: 1, activate: 1, endTurn: 1, pass: 1, concede: 1, undo: 1, choose: 1, option: 1, cancel: 1, assign: 1 };
  if (d.kind === 'main') {
    if (S.sel.length) { sub.textContent = S.sel.length + ' unit' + (S.sel.length > 1 ? 's' : '') + ' selected – drag them or click a highlighted destination: ' + [...(selDests() || [])].map(t => t === 'base' ? 'Base' : bfName(t)).join(', '); txt.appendChild(sub); B('Deselect', '', () => { S.sel = []; refresh(); }, { cancel: true, act: 'clear-sel' }); }
    else { txt.textContent = ''; if (lsGet('rb.hintdone', '') !== '1') { sub.textContent = 'Drag cards from your hand into your base or onto a battlefield.'; txt.appendChild(sub); } box.classList.add('quiet'); }
    B('End turn', '', () => send({ type: 'endTurn' }), { primary: true, disabled: !legalHas('endTurn'), act: 'endturn' });
    (v.legal || []).filter(a => !KNOWN[a.type]).forEach(a => B(genericLabel(a), '', () => send(a), { act: 'generic' }));
  } else if (d.kind === 'priority') {
    const psub = d.context === 'showdown' ? (v.showdown && v.showdown.combat ? 'Resolve combat' : 'End showdown') : 'Resolve chain';
    box.classList.add('quiet');
    const topIt = (v.chain || [])[(v.chain || []).length - 1], wt = topIt ? chainSummary(topIt) : windowText(d);
    if (d.confirmOnly) { // nichts spielbar: klares "Weiter" mit kurzer Zeile, was gerade passiert
      box.classList.add('confirm-only'); txt.textContent = ''; if (!S.stageOn) txt.appendChild(h('span', { class: 'wt' }, wt || d.prompt || 'Continue'));
      sub.textContent = 'You cannot respond.'; txt.appendChild(sub);
      { const oc = chainOutcome(1); if (oc && oc.summary) txt.appendChild(h('span', { class: 'oc-sum', 'data-oc-sum': '1' }, 'On Continue: ' + oc.summary)); }
      B('Continue', 'r3-cont', () => send({ type: 'pass' }), { primary: true, disabled: !legalHas('pass'), act: 'pass', sub: 'Space / Enter' });
    } else {
      if (wt) { box.classList.add('has-wt'); txt.textContent = ''; if (!S.stageOn) txt.appendChild(h('span', { class: 'wt' }, wt)); sub.textContent = 'You can respond or pass.'; txt.appendChild(sub); }
      { const oc = chainOutcome(1); if (oc && oc.summary) txt.appendChild(h('span', { class: 'oc-sum', 'data-oc-sum': '1' }, 'If you pass: ' + oc.summary)); }
      B('Pass', '', () => send({ type: 'pass' }), { primary: true, disabled: !legalHas('pass'), act: 'pass', sub: psub }).setAttribute('title', 'Pass priority without responding. When both players pass in a row, the top chain item resolves (or the showdown moves on).');
    }
    (v.legal || []).filter(a => !KNOWN[a.type]).forEach(a => B(genericLabel(a), '', () => send(a), { act: 'generic' }));
  } else if (d.kind === 'targets' || d.kind === 'mulligan') {
    const n = S.tsel.length; const min = d.min == null ? (d.kind === 'targets' ? 1 : 0) : d.min; const max = d.max == null ? (d.candidates || []).length : d.max;
    sub.textContent = 'Selected ' + n + '/' + max + (min !== max ? ' (min. ' + min + ')' : '') + (/^Show Off/i.test(d.prompt || '') ? ' · tap a card to reveal it' : /^Predict|Vision/i.test(d.prompt || '') ? ' · selected cards are recycled' : ''); sub.className = 'psub count'; txt.appendChild(sub);
    const off = (d.candidates || []).filter(id => { const l = S.loc[id]; return l && OFFBOARD[l.zone]; });
    if (off.length && d.kind === 'targets') B('Choose from trash / deck (' + off.length + ')', '', () => openPick(), { act: 'open-pick' });
    if (d.canCancel || (d.kind === 'targets' && legalHas('cancel'))) B('Cancel', '', () => send({ type: 'cancel' }), { cancel: true, act: 'cancel' });
    const optT = trigOptional(d);   // v12: optionale Trigger-Ziele: Ja/Nein, nie per Space ueberspringen
    if (optT) {
      box.classList.add('trig-opt'); S.root.classList.add('trig-pick');
      const se = d.forCard && S.el.table && S.el.table.querySelector('.card[data-card-id="' + d.forCard + '"]'); if (se) se.classList.add('ch-src-hl');
      const so = dcSource(d), okN = n > 0 && n <= max && sizeOk(d, n);
      B(dcYesLabel(d, so), '', confirmTargets, { primary: true, disabled: !okN, act: 'confirm' });
      B(dcNoLabel(d), 'skip-btn', () => { S.tsel = []; confirmTargets(); }, { act: 'skip', disabled: !sizeOk(d, 0) }).setAttribute('data-skip', '1');
    } else {
      const label = d.kind === 'mulligan' ? (n === 0 ? 'Keep' : 'Swap ' + n + ' card' + (n > 1 ? 's' : '')) : (n === 0 && min === 0 ? pickNoneLabel(d) : 'Confirm');
      B(label, '', confirmTargets, { primary: true, disabled: !(n >= min && n <= max && sizeOk(d, n)), act: 'confirm', sub: d.kind === 'mulligan' ? null : (Array.isArray(d.sizes) ? 'Choose exactly ' + d.sizes.filter(x => x > 0).join(' or ') + (d.sizes.indexOf(0) >= 0 ? ' or none' : '') + ' (' + n + ' selected)' : n + ' / ' + max) });
    }
  } else if (d.kind === 'option') {
    if (decidePanel(d)) box.classList.add('has-decide');
    const opts = d.options || []; const bfIds = optBfIds(d);
    if (d.map) { box.classList.add('mode-pick'); sub.textContent = 'Choose a mode'; txt.appendChild(sub); }
    else if (bfIds) { sub.textContent = ctx ? 'Choose a battlefield for ' + ctx.name + ' – tap it or choose here' : 'Click a battlefield or choose here'; txt.appendChild(sub); }
    if (opts.length >= OPT_BIG) B('Open selection (' + opts.length + ')', '', () => openOptions(d), { primary: true, act: 'open-options' });
    else if (decidePanel(d)) { /* Optionen stehen im Mittel-Panel (renderDecide) */ }
    else opts.forEach((o, i) => { const b = B(o, '', () => send({ type: 'option', index: i }), { primary: opts.length === 1 && i === 0, act: 'option-' + i }); if (bfIds) { b.setAttribute('data-bf-opt', bfIds[i]); b.addEventListener('mouseenter', () => hlBf(bfIds[i], true)); b.addEventListener('mouseleave', () => hlBf(bfIds[i], false)); } });
    if (d.canCancel && !decidePanel(d)) B('Cancel', '', () => send({ type: 'cancel' }), { cancel: true, act: 'cancel' });
  } else if (d.kind === 'pay') {
    const P = payState(d); const L = payLeft(d); box.classList.add('mode-pay');
    const cs = d.cost || {}; const fp = d.fromPool || {};
    const part = (n, ic) => n ? n + ' ' + ic : null;
    const costTxt = [part(cs.energy, '⚡'), part(cs.power, '◆'), part(cs.any, '◇')].filter(Boolean).join('  ') || '0';
    txt.textContent = ''; txt.appendChild(h('span', { class: 'wt' }, 'Pay: ' + costTxt + (fp.energy || fp.power ? ' (pool covers ' + [part(fp.energy, '⚡'), part(fp.power, '◆')].filter(Boolean).join(' ') + ')' : '')));
    sub.textContent = ''; const left = h('span', { class: 'payleft' + (L.energy || L.power ? '' : ' done') + (L.over ? ' over' : '') },
      L.energy || L.power ? 'Still due: ' + [part(L.energy, '⚡ Energy (exhaust a rune)'), part(L.power, '◆ Power (recycle a rune)')].filter(Boolean).join(' · ') : (L.over ? 'Too many selected – check your selection' : 'Paid – confirm'));
    sub.append(left); txt.appendChild(sub);
    if ((d.sources || []).length) { const sr = h('div', { class: 'paysrc' }); (d.sources || []).forEach(x => sr.append(h('button', { class: 'btn sm psrc' + (P.sr.has(x.id) ? ' on' : ''), 'data-act': 'pay-src', title: (x.name || 'Source') + (x.kill ? ' (is used up)' : ''), onclick: () => { P.sr.has(x.id) ? P.sr.delete(x.id) : P.sr.add(x.id); refresh(); } }, (x.name || 'Source') + ' ' + [part(x.energy, '⚡'), part(x.power, '◆')].filter(Boolean).join(' ')))); txt.appendChild(sr); }
    B('Cancel', '', () => send({ type: 'cancel' }), { cancel: true, act: 'cancel' });
    B('Auto', '', () => send({ type: 'pay', auto: true }), { act: 'pay-auto' });
    B('Confirm', '', paySend, { primary: true, disabled: !!(L.energy || L.power), act: 'pay-confirm' });
  } else if (d.kind === 'assign') {
    B('Open assignment', '', () => syncModals(true), { primary: true, act: 'assign-open' });
  } else {
    const gl = (v.legal || []).filter(a => a.type !== 'concede');
    if (gl.length) { sub.textContent = 'Unknown decision (' + d.kind + ') – choose an action:'; txt.appendChild(sub); gl.forEach(a => B(genericLabel(a), '', () => send(a), { act: 'generic', cancel: a.type === 'cancel' })); }
    else if (d.canCancel) B('Cancel', '', () => send({ type: 'cancel' }), { cancel: true });
  }
  return box;
}

/* ------------------------------------------------------------------ chain arrows */
/* ---- v8: Zielpfeile als geschwungene, leuchtende Boegen mit Pfeilspitze, Ziel-Ring und fliessenden Partikeln ---- */
const ARC_COL = { me: ['#4aa8ff', '#e2f1ff'], opp: ['#ff6b5f', '#ffe3de'], ok: ['#6ff0a0', '#e6fff0'], gold: ['#ffd35a', '#fff6d6'] };
function arcArrow(svg, x1, y1, x2, y2, k, o) {
  o = o || {}; const C = ARC_COL[k] || ARC_COL.gold;
  if (r3fx()) return r3Arrow(svg, x1, y1, x2, y2, Array.isArray(C) ? C[0] : C);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  let nx = dy / len, ny = -dx / len; if (ny > 0) { nx = -nx; ny = -ny; }
  const bend = Math.min(o.maxBend || 130, Math.max(18, len * .26)), cx = (x1 + x2) / 2 + nx * bend, cy = (y1 + y2) / 2 + ny * bend;
  const tx = x2 - cx, ty = y2 - cy, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl, hl = o.head || 16;
  const ex = x2 - ux * hl * .6, ey = y2 - uy * hl * .6, d = 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' Q' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ',' + ey.toFixed(1);
  const g = sv('g', { class: 'arc ' + k + (o.cls ? ' ' + o.cls : '') });
  g.appendChild(sv('path', { d, class: 'arc-glow', stroke: C[0], fill: 'none' }));
  g.appendChild(sv('path', { d, class: 'arc-mid', stroke: C[0], fill: 'none' }));
  g.appendChild(sv('path', { d, class: 'arc-core', stroke: C[1], fill: 'none' }));
  const bx = x2 - ux * hl, by = y2 - uy * hl, px = -uy * hl * .55, py = ux * hl * .55;
  g.appendChild(sv('polygon', { class: 'arc-head', points: x2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + (bx + px).toFixed(1) + ',' + (by + py).toFixed(1) + ' ' + (bx - ux * hl * .25).toFixed(1) + ',' + (by - uy * hl * .25).toFixed(1) + ' ' + (bx - px).toFixed(1) + ',' + (by - py).toFixed(1), fill: C[0], stroke: C[1] }));
  g.appendChild(sv('circle', { cx: x1, cy: y1, r: 4.5, class: 'arc-src', fill: C[1], stroke: C[0] }));
  g.appendChild(sv('circle', { cx: x2, cy: y2, r: 13, class: 'arc-ring', stroke: C[0], fill: 'none' }));
  if (fxFull() && !o.still) for (let i = 0; i < 4; i++) {
    const c = sv('circle', { r: i % 2 ? 2 : 2.8, class: 'arc-p', fill: C[1] });
    c.appendChild(sv('animateMotion', { dur: (1.1 + i * .13) + 's', begin: (i * .27) + 's', repeatCount: 'indefinite', path: d }));
    g.appendChild(c);
  }
  svg.appendChild(g); return g;
}
function arrowSig() {   // Pfeile folgen der Kamera / Groessenaenderung: Signatur der Endpunkt-Rechtecke
  const v = S.view; if (!v || !v.chain || !v.chain.length || !S.el.table) return '';
  const r = e => { if (!e) return '-'; const b = e.getBoundingClientRect(); return Math.round(b.left) + ',' + Math.round(b.top) + ',' + Math.round(b.width); };
  const ids = new Set(); v.chain.forEach(it => { (it.targets || []).forEach(t => ids.add(t)); const sid = chSourceId(it); if (sid) ids.add(sid); const d = chDest(it); if (d) ids.add(d.id); });
  let sg = r(S.el.game) + '|' + r(S.el.chain) + '|' + r(S.el.stage); ids.forEach(id => { sg += '|' + r(S.el.table.querySelector('.card[data-card-id="' + id + '"]') || S.el.table.querySelector('[data-target-id="' + id + '"]')); });
  return sg;
}
function arrowWatch() {
  if (S.arrowT) return; S.arrowT = setInterval(() => { try { if (!S.inGame || !S.view || !(S.view.chain || []).length) { if (S.arrowSig && S.el.arrows) clear(S.el.arrows); S.arrowSig = ''; return; } const sg = arrowSig(); if (sg !== S.arrowSig) { S.arrowSig = sg; drawArrows(S.chHover || S.chPinned || undefined); } } catch (e) { /* ignore */ } }, 250);
}
/* ---- v13: Ergebnis-Vorschau "wenn du passt": die oberste Kettenaufloesung auf einem Klon simulieren, nur fuer dich sichtbare Karten vergleichen ---- */
const OC_RANDOM = /\brandom|shuffle|reveal|look at|top \d* ?cards?|from the top|at random|coin|dice|roll/i;
function flatLoc(v, any) {
  const L = {}; (v.players || []).forEach((p, i) => { DECK_ZONES.forEach(z => (p[z] || []).forEach(c => { if (c && (c.defId || any)) L[c.id] = { card: c, zone: z, pi: i }; })); });
  (v.battlefields || []).forEach(bf => { (bf.units || []).forEach(c => { if (c && c.defId) L[c.id] = { card: c, zone: bf.id, pi: c.controller }; }); });
  return L;
}
function chainOutcome(upto) {
  const v = S.view; if (!v || !v.chain || !v.chain.length) return null; upto = Math.max(1, Math.min(upto || 1, v.chain.length));
  const key = JSON.stringify([v.chain.map(i => [i.id, i.defId, i.targets, i.choices && i.choices.length]), upto, v.eventSeq, v.turn, v.phase, (v.log || []).length, v.players.map(p => p.base.length + ':' + p.trash.length)]); if (S.ocCache && S.ocCache.key === key) return S.ocCache.val;
  let val = null;
  try {
    const st = S.session && S.session._state && S.session._state();   // nur lokale Partien (Online: kein Zugriff auf den Spielzustand)
    if (st && RB.Engine && RB.Engine.clone && RB.Engine.viewFor) {
      const c = RB.Engine.clone(st, { noLog: true }), me = v.me, target = c.chain.length - upto; let unsure = false; const ev0 = Math.max(0, ...(c.events || []).map(e => e.n || 0));
      const resolving = c.chain.slice(target).map(i => (i.text || '') + ' ' + (i.defId && RB.Cards.defs[i.defId] ? RB.Cards.defs[i.defId].text || '' : ''));
      for (let i = 0; i < 14 && c.chain.length > target; i++) { const d = c.decision; if (!d || d.kind !== 'priority') { unsure = true; break; } const r = RB.Engine.applyAction(c, d.player, { type: 'pass' }); if (!r || r.ok === false) { unsure = true; break; } }
      if (c.chain.length > target || (c.decision && c.decision.kind !== 'priority' && c.decision.kind !== 'main')) unsure = true;
      const evs = (c.events || []).filter(e => e.n > ev0);
      if (resolving.some(t => OC_RANDOM.test(t)) || evs.some(e => /^(reveal|look|looked|shuffle)$/.test(e.type))) unsure = true;
      const v2 = RB.Engine.viewFor(c, me), pre = flatLoc(v), post = flatLoc(v2, true), dead = new Set(evs.filter(e => e.type === 'death').map(e => e.cardId)), tags = [], kinds = {};
      const dmgN = (/deals? (\d+)(?: damage| to )/i.exec(resolving.join(' ')) || [])[1];
      const add = (id, text, kind) => { if (tags.length < 8) { tags.push({ id, text, kind, name: ci(pre[id].card.defId).name }); kinds[id] = kind; } };
      if (!unsure) Object.keys(pre).forEach(id => {
        const a = pre[id], b = post[id]; if (!isBoardZone(a.zone) && !/^bf\d/.test(a.zone)) return;
        const bz = b ? b.zone : 'gone';
        if (bz === 'trash' || bz === 'gone') { add(id, (ci(a.card.defId).might != null || typeKey(ci(a.card.defId).type) === 'unit' || typeKey(ci(a.card.defId).type) === 'token' || dead.has(id) || bz === 'gone') ? '\u2620 dies' : '\u2192 trash', 'dmg'); return; }
        if (bz === 'banished') { add(id, '\u2192 banished', 'zone'); return; }
        if (bz === 'hand') { add(id, 'returns to hand', 'zone'); return; }
        if (bz === 'deck') { add(id, 'recycled', 'zone'); return; }
        if (bz !== a.zone) { add(id, '\u2192 ' + (bz === 'base' ? 'base' : bfName(bz)), 'move'); return; }
        const dd = (b.card.damage || 0) - (a.card.damage || 0); if (dd > 0) { add(id, '\u2212' + dd + ' HP', 'dmg'); return; }
        const m1 = v.computed && v.computed[id] && v.computed[id].might, m2 = v2.computed && v2.computed[id] && v2.computed[id].might;
        if (m1 != null && m2 != null && m2 !== m1) { add(id, (m2 > m1 ? '+' : '\u2212') + Math.abs(m2 - m1) + ' Might', m2 > m1 ? 'buff' : 'debuff'); return; }
        if (!a.card.stunned && b.card.stunned) { add(id, '\u270B stunned', 'debuff'); return; }
        if (!a.card.exhausted && b.card.exhausted) { add(id, 'exhausted', 'debuff'); return; }
        if (a.card.exhausted && !b.card.exhausted) { add(id, 'ready', 'buff'); }
      });
      const part = t => t.name + ' ' + (/dies/.test(t.text) ? 'dies' + (dmgN ? ' (' + dmgN + ' damage)' : '') : /banished/.test(t.text) ? 'is banished' : /hand/.test(t.text) ? 'returns to hand' : /^\u2192/.test(t.text) ? 'moves ' + t.text.replace('\u2192 ', 'to ') : /HP/.test(t.text) ? 'takes ' + t.text.replace(/\D/g, '') + ' damage' : /Might/.test(t.text) ? 'gets ' + t.text : t.text.replace(/^\S+ /, ''));
      val = { tags, kinds, unsure, summary: unsure ? 'Outcome depends on hidden information or your choices (?)' : tags.length ? tags.slice(0, 3).map(part).join('; ') + (tags.length > 3 ? ' +' + (tags.length - 3) + ' more' : '') : null };
    }
  } catch (e) { val = null; }
  S.ocCache = { key, val }; return val;
}
function syncOutcome(hoverId) {   // kleine Ergebnis-Marken an den betroffenen Karten (nur wenn ich Prioritaet habe oder ein Kettenelement ueberfahren wird)
  if (S.el.oc) { S.el.oc.remove(); S.el.oc = null; }
  const v = S.view; if (!v || !v.chain || !v.chain.length || !S.el.table || !S.el.game) return;
  const d = myDecision(), mineP = !!(d && d.kind === 'priority'); if (!mineP && !hoverId) return;
  const ix = hoverId ? v.chain.findIndex(i => i.id === hoverId) : v.chain.length - 1; if (ix < 0) return;
  const oc = chainOutcome(v.chain.length - ix); if (!oc || !oc.tags.length) return;
  const layer = S.el.oc = h('div', { class: 'oc-layer', 'data-oc': '1' }); S.el.game.appendChild(layer);
  oc.tags.forEach(t => { const e = S.el.table.querySelector('.card[data-card-id="' + t.id + '"]'); if (!e) return; const r = e.getBoundingClientRect(); if (r.width < 4) return;
    const n = h('div', { class: 'oc-tag oc-' + t.kind, 'data-oc-id': t.id, 'data-oc-kind': t.kind, title: 'If this resolves: ' + t.name + ' ' + t.text }, t.text); layer.appendChild(n); n.style.left = Math.round(r.left + r.width / 2) + 'px'; n.style.top = Math.round(r.top + 2) + 'px'; });
}
function drawArrows(hoverId) {
  const svg = clear(S.el.arrows); const v = S.view;
  try { syncOutcome(hoverId); } catch (e) { /* ignore */ }
  if (!v || !v.chain || !v.chain.length) return;
  svg.appendChild(aimDefs());
  const gr = S.el.game.getBoundingClientRect();
  svg.setAttribute('width', gr.width); svg.setAttribute('height', gr.height);
  const top = v.chain[v.chain.length - 1];
  v.chain.forEach(it => {
    if (it !== top && it.id !== hoverId) return;
    const stg = it === top && S.stageOn && S.el.stage ? S.el.stage.querySelector('.stage-card') : null;
    const from = stg || S.el.chain.querySelector('[data-chain-id="' + it.id + '"] .cw') || S.el.chain.querySelector('[data-chain-id="' + it.id + '"]'); if (!from) return;
    const fr = from.getBoundingClientRect(); if (fr.width < 2 || fr.height < 2 || (fr.left < 2 && fr.top < 2)) return;   // Quelle weg / nicht gelayoutet: nie von (0,0) zeichnen
    const k = it.controller === v.me ? 'me' : 'opp';
    const kind = chainIntent(it);
    const oc = (it === top || it.id === hoverId) ? chainOutcome(v.chain.length - v.chain.indexOf(it)) : null, kinds = (oc && oc.kinds) || {};
    if (it.id === hoverId && it.kind !== 'spell') { const sid = chSourceId(it), se = sid && (S.el.table.querySelector('.card[data-card-id="' + sid + '"]') || S.el.table.querySelector('[data-target-id="' + sid + '"] .bfc')); if (se) { const sr = se.getBoundingClientRect(); if (sr.width) arcArrow(svg, sr.left + sr.width / 2 - gr.left, sr.top + sr.height / 2 - gr.top, fr.left + fr.width / 2 - gr.left, fr.top + fr.height / 2 - gr.top, 'gold', { still: true, head: 12 }); } }
    (it.targets || []).forEach(t => {
      let to = S.el.table.querySelector('.card[data-card-id="' + t + '"]');
      if (!to) to = S.el.table.querySelector('[data-target-id="' + t + '"] .bfc');
      if (!to) to = S.el.table.querySelector('[data-target-id="' + t + '"]');
      if (!to) return;
      const tr = to.getBoundingClientRect();
      const x1 = fr.left + fr.width / 2 - gr.left, y1 = fr.top + fr.height / 2 - gr.top;
      let x2 = tr.left + tr.width / 2 - gr.left, y2 = tr.top + tr.height / 2 - gr.top;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      x2 -= dx / len * Math.min(10, tr.width / 3); y2 -= dy / len * Math.min(10, tr.height / 3);
      aimArrow(svg, x1, y1, x2, y2, kinds[t] || kind, { still: false });
    });
    if (oc) oc.tags.filter(t => (it.targets || []).indexOf(t.id) < 0).slice(0, 3).forEach(t => {   // betroffen, aber nicht gewaehlt (Flaechenwirkung): Pfeil von der Quelle
      const to = S.el.table.querySelector('.card[data-card-id="' + t.id + '"]'); if (!to) return; const tr = to.getBoundingClientRect(); if (tr.width < 4) return;
      const x1 = fr.left + fr.width / 2 - gr.left, y1 = fr.top + fr.height / 2 - gr.top; let x2 = tr.left + tr.width / 2 - gr.left, y2 = tr.top + tr.height / 2 - gr.top; const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1; x2 -= dx / len * 10; y2 -= dy / len * 10;
      aimArrow(svg, x1, y1, x2, y2, t.kind, { still: true });
    });
    const dst = chDest(it), pd = myDecision();
    if (dst && ((it === top && pd && pd.kind === 'priority') || it.id === hoverId)) {   // Pfeil Zieleinheit -> Zielort ("wohin wird bewegt")
      const de = chDestEl(dst), tid = (it.targets || []).find(t => S.el.table.querySelector('.card[data-card-id="' + t + '"]')), ue = tid && S.el.table.querySelector('.card[data-card-id="' + tid + '"]');
      if (de && ue) { const a = ue.getBoundingClientRect(), b = de.getBoundingClientRect(); if (a.width && b.width) arcArrow(svg, a.left + a.width / 2 - gr.left, a.top + a.height / 2 - gr.top, b.left + b.width / 2 - gr.left, b.top + b.height / 2 - gr.top, 'ok', { still: false, head: 14 }); }
    }
  });
}

/* ------------------------------------------------------------------ log */
const LG_ICO = { play: '▶', spell: '✦', ability: '⚡', trigger: '↯', combat: '⚔', showdown: '⚑', move: '➜', score: '★', damage: '✹', death: '☠', dead: '☠', draw: '▤', channel: '◈', legend: '♛', unit: '⚔', control: '⚐', resolve: '✓', replace: '⇄', delayed: '⏳', gameover: '♛', expert: '!' };
const LG_HEAD = /^(play|spell|ability|trigger|combat|showdown|move|legend|channel|activate|delayed)$/;
function logShort(t) { t = String(t || '').replace(/\s*\([^)]*\)/g, '').replace(/\.$/, ''); return t.length > 44 ? t.slice(0, 43) + '…' : t; }
function updateLog() {
  const v = S.view, E = S.el; const log = v.log || [];
  if (log.length && log[log.length - 1].n < S.logLast) { clear(E.log); S.logLast = 0; S.logTurn = -1; S.logGrp = null; }
  if (!log.length && S.logLast) { clear(E.log); S.logLast = 0; S.logGrp = null; }
  const atBottom = E.log.scrollHeight - E.log.scrollTop - E.log.clientHeight < 40;
  let added = false;
  log.forEach(en => {
    if (en.n <= S.logLast) return;
    if (en.turn !== S.logTurn) { S.logTurn = en.turn; S.logGrp = null; E.log.appendChild(h('div', { class: 'lg-turn' }, 'Turn ' + en.turn)); }
    const k = en.kind || 'info', side = en.player == null ? '' : ally(en.player, v.me) ? ' me' : ' opp';
    const who = typeof en.player === 'number' ? h('span', { class: 'lg-who' + side }, en.player === v.me ? 'You' : pn(en.player)) : null;
    const ln = (cls) => h('div', { class: cls + ' k-' + k + side }, h('i', { class: 'lg-ico' }, LG_ICO[k] || '•'), h('span', { class: 'lg-t' }, richText(String(en.text || ''))), en.why ? h('span', { class: 'lg-why' }, en.why) : null);
    if (k === 'phase') { S.logGrp = null; E.log.appendChild(ln('lg')); }
    else if (LG_HEAD.test(k) || !S.logGrp || (S.logGrp.p !== en.player && en.player != null && S.logGrp.p != null && !/^(effect|damage|death|dead|draw|score|zoned|might|control|resolve|replace|repeat)$/.test(k))) {
      if (S.logGrp && S.logGrp.subs && S.logGrp.subs.length > 1) S.logGrp.classList.add('col');
      const g = h('div', { class: 'lgg' + side }, who, ln('lg lgg-h')); g.p = en.player; g.head = en.text; g.subs = []; g.fl = h('div', { class: 'lgg-flow' }); g.appendChild(g.fl);
      g.addEventListener('click', ev => { if (ev.target.closest('[data-kw]')) return; g.classList.toggle('col'); }); E.log.appendChild(g); S.logGrp = g;
    } else { S.logGrp.appendChild(ln('lg lg-sub')); const g = S.logGrp; if (g.subs) { g.subs.push(logShort(en.text)); g.fl.textContent = '→ ' + g.subs.slice(0, 5).join(' → ') + (g.subs.length > 5 ? ' → …' : ''); } }
    S.logLast = en.n; added = true;
  });
  while (E.log.children.length > 500) E.log.firstChild.remove();
  if (added && atBottom) E.log.scrollTop = E.log.scrollHeight;
}

/* ------------------------------------------------------------------ interaction */
function send(action) {
  if (action && action.type === 'play' && lsGet('rb.hintdone', '') !== '1') lsSet('rb.hintdone', '1');   // Einstiegshinweis nach dem ersten Ausspielen dauerhaft weg
  if (action && action.type === 'activate') {   // v12: ein Klick = eine Aktivierung (Doppel-/Geisterklick bei unveraendertem Zustand wird verworfen)
    const key = JSON.stringify(action), now = performance.now();
    if (S.lastAct && S.lastAct.key === key && S.lastAct.view === S.view && now - S.lastAct.t < 900) return;
    S.lastAct = { key, view: S.view, t: now };
  }
  RB.trace('uiSend', { a: JSON.stringify(action).slice(0, 100), viewDec: vdesc(S.view) && vdesc(S.view).dk });
  S.peek = null; S.sel = []; S.tsel = []; closePopover(); S.mineExpect = 1; S.mineT = performance.now();
  if (S.modal && S.modal.kind !== 'assign') closeModal();
  if (action.type === 'assign') S.assign = null;
  try { S.session.send(action); } catch (e) { toast(errText(e), 'err'); dropFail(); }
}
function onClick(e) {
  if (!S.inGame) return;
  if (S.drag && S.drag.click) { e.stopPropagation(); e.preventDefault(); S.dragEnd = performance.now(); aimFinish(e.clientX, e.clientY); return; }
  if (S.apPressT && performance.now() - S.apPressT < 350) { e.stopPropagation(); e.preventDefault(); return; }   // v12: Doppeltipp auf den Fähigkeiten-Knopf: der zweite Tipp trifft nicht das Brett darunter
  if (S.ap) {   // v12: Fähigkeiten-Panel offen: Klick daneben schliesst es (ein Klick = eine Aktion); ein anderes Kartensymbol wechselt das Panel
    const tp = e.target; if (tp.closest && tp.closest('.apanel')) return;
    const ab2 = abadgeAt(e); const cc = tp.closest && tp.closest('[data-card-id]');
    const nid = ab2 ? ab2.getAttribute('data-ab') : cc && !cc.closest('.preview') ? cc.getAttribute('data-card-id') : null;
    closeAP(); if (!(nid && bubbleEligible(nid))) { e.stopPropagation(); e.preventDefault(); return; }
  }
  { const ab = abadgeAt(e); if (ab && bubbleEligible(ab.getAttribute('data-ab'))) { e.stopPropagation(); e.preventDefault(); openAP(ab.getAttribute('data-ab'), ab.closest('.cw') || ab); return; } }   // v13: Abzeichen einer Karte ohne jetzt nutzbare Aktion verschluckt den Klick nicht mehr (Nachbarkarte im Stapel)   // v12: Abzeichen = Panel
  { const pvTp = e.target && e.target.closest && e.target.closest('.preview .tp.abl'); if (pvTp) { const pc = pvTp.closest('.preview').getAttribute('data-pv-card'); if (pc && apEligible(pc)) { openAP(pc, S.hoverEl || null); return; } } }   // Klick auf die umrandete Textzeile der Vorschau oeffnet ebenfalls das Panel
  if (e.target && e.target.isConnected === false) return;   // Ziel wurde vom eigenen Handler schon neu gerendert (sonst doppelter Umschalter)
  if (performance.now() - (S.dragEnd || 0) < 350) { e.stopPropagation(); return; }
  const t = e.target;
  { const kc = t.closest && t.closest('.pvs-chip.kw'); if (kc) { const bx = kc.closest('.pv-state').querySelector('.pvs-kwx'); const k = kc.getAttribute('data-kwx'); const on = bx.getAttribute('data-k') === k; bx.setAttribute('data-k', on ? '' : k); bx.textContent = on ? '' : kc.title; kc.parentNode.querySelectorAll('.pvs-chip').forEach(x => x.classList.toggle('open', !on && x === kc)); return; } }
  if (S.pinned && !t.closest('.preview')) { hidePreview(); if (S.touch) return; }
  const chi = t.closest('.ch-item'); if (chi && !S.pinned) { S.hoverEl = chi; showPreview(chi); pinPreview(); return; }
  if (t.closest('.popover') || t.closest('.modal') || t.closest('.prompt') || t.closest('.hintbar') || t.closest('.decide') || t.closest('.dcard') || t.closest('.tour') || t.closest('.sidebar') || t.closest('.over-host') || t.closest('button')) return;
  const pile = t.closest('[data-pile]');
  if (pile) { openPile(+pile.getAttribute('data-owner'), pile.getAttribute('data-pile')); return; }
  let ce = t.closest('[data-card-id]');
  { const pc = S.pdCard; if (pc && e.clientX != null && performance.now() - pc.t < 1200 && Math.hypot(e.clientX - pc.x, e.clientY - pc.y) < 8 && (!ce || ce.getAttribute('data-card-id') !== pc.id) && !t.closest('.preview, .popover, .modal-host, .apanel')) { const n = [...document.querySelectorAll('.table .card[data-card-id="' + pc.id + '"]')].find(q => q.isConnected && q.getBoundingClientRect().width > 4 && !q.closest('.preview')); if (n) ce = n; } }
  if (!ce && e.clientX != null && (e.clientX || e.clientY)) { const pt = document.elementFromPoint(e.clientX, e.clientY); if (pt && pt !== t && t.contains(pt)) ce = pt.closest('[data-card-id]'); }   // v13: Ziel wurde zwischen Tippen-Beginn und -Ende neu gezeichnet: Klick landet auf dem Container -> Karte am Berührungspunkt nehmen
  if (!ce) { const w = t.closest('.cw.g-cand, .cw.g-play, .cw.board'); if (w && !w.closest('.preview, .popover, .modal-host')) ce = w.querySelector('[data-card-id]'); }   // Klick auf den Rahmen (gedrehte / erschoepfte Karte): zaehlt als Klick auf die Karte
  { const dsel = myDecision(); const selecting = dsel && (dsel.kind === 'targets' || dsel.kind === 'mulligan' || dsel.kind === 'pay') && ce && (dsel.kind === 'pay' || candSet(dsel).has(ce.getAttribute('data-card-id')));
    if (ce && S.touch && !selecting && ce.closest('.hand-me')) { const hid = ce.getAttribute('data-card-id'); if (S.peek !== hid) { if (!S.peek) S.peekAx = null; S.peek = hid; applyPeek(hid); return; } } }
  if (!(ce && ce.closest('.hand-me')) && S.peek) clearPeek();
  if (ce && handleCard(ce.getAttribute('data-card-id'), ce, e)) return;
  const dest = t.closest('[data-dest]');
  if (dest && handleDest(dest.getAttribute('data-dest'), e)) return;
  if (S.sel.length || S.popover) { S.sel = []; closePopover(); refresh(); }
}
function onCtx(e) {
  if (S.drag && S.drag.click) { e.preventDefault(); aimCancel(); return; }
  const t = e.target.closest ? e.target.closest('[data-card-id],[data-def-id]') : null;
  if (!t || t.closest('.preview') || t.closest('.apanel') || !S.inGame && !t.closest('.modal')) return;
  e.preventDefault(); if (S.ap) closeAP(); S.hoverEl = t; showPreview(t); pinPreview();
}
function fmtExtra(x) {
  if (!x) return ''; const o = [];
  if (x.energy) o.push('+' + x.energy + ' Energy'); if (x.power) o.push('+' + x.power + ' Power'); if (x.any) o.push('+' + x.any + ' Power of any type');
  return o.join(', ');
}
function defOf(defId) { return (defId && root.RB && RB.Cards && RB.Cards.defs && RB.Cards.defs[defId]) || null; }
function hasExtraSibling(a) { return (S.plays[a.cardId] || []).some(x => x !== a && x.to === a.to && (!!x.extra !== !!a.extra || !!x.alt !== !!a.alt || !!x.aura !== !!a.aura || !!x.accelerate !== !!a.accelerate)); }
function hasKw(defId, name, card) { const inf = ci(defId); const comp = card && S.view && S.view.computed && S.view.computed[card.id]; return (inf.keywords || []).concat(comp && comp.keywords || []).some(k => kwBase(k) === name); }
function playLabel(a, defId) {
  const inf = defId ? ci(defId) : null; const rep = !!(inf && inf.repeat);
  const loc = S.loc[a.cardId]; const zone = loc && loc.zone; const d = S.view && S.view.decision;
  let s = a.to == null ? 'Play' : a.to === 'base' ? 'To base' : 'To ' + bfName(a.to);
  if (inf && a.to && a.to !== 'base' && d && d.kind === 'priority' && hasKw(defId, 'Ambush', loc && loc.card)) s += ' · Ambush (Reaction)';
  if (a.accelerate) s += ' · Accelerate (+1 Energy, +1 Power, enters ready)';
  if (a.alt) {
    const df = defOf(defId);
    if (zone === 'trash') s = (a.to == null ? '' : s + ' · ') + 'Via Flow from the trash' + (df && df.flow ? ' (' + fmtCostObj(df.flow, inf && inf.domains) + ')' : '') + ' – banished afterwards';
    else if (zone === 'banished') s = (a.to == null ? '' : s + ' · ') + 'Play banished card';
    else s += ' · Alternative cost';
  } else if (zone === 'banished') s = (a.to == null ? 'Play' : s) + ' (banished, only until your next Ending Phase)';
  if (a.aura) s += ' · with Aura additional cost';
  if (a.extra) { const x = fmtCostObj(inf && inf.extraCost) || fmtExtra((defOf(defId) || {}).extraCost); s = (a.to == null ? '' : s + ' · ') + (rep ? 'With Repeat' : 'With additional cost') + (x && x !== 'free' ? ' (+' + x + ')' : ''); }
  else if (hasExtraSibling(a) && !a.alt && !a.aura) s = a.to == null ? 'Play normally' : s + ' · normal';
  return s;
}
function playSub(a, defId) {
  if (a.alt) { const z = S.loc[a.cardId] && S.loc[a.cardId].zone; return z === 'trash' ? 'Flow: playable from the trash, then banished.' : z === 'banished' ? 'Playable until your next Ending Phase.' : 'Alternative cost instead of the normal one.'; }
  if (a.aura) return 'Pay the additional cost to attach the card here (Aura).';
  if (!a.extra) return '';
  const inf = defId ? ci(defId) : null;
  return inf && inf.repeat ? 'The effect happens a second time.' : 'Optional additional cost for an extra effect.';
}
function abilityText(defId, idx) {
  const df = defOf(defId); const ab = df && df.activated && df.activated[idx];
  return ab && ab.text ? ab.text : '';
}

/* ---- Shared "Play / Hide" split (also used by mobile.js via RB.UI.hideSplit / eyeSlashIcon / splitHalfAt) ----
   hideSplit(cardId, bfId) -> {play:[acts], hide:[acts]} for that battlefield. When both exist the lane shows two drop halves while a card is dragged over it:
   left half = Hide (face down, violet), right half = Play. If only one is legal only that half appears (hide-only = full-lane violet drop zone). */
function hideSplit(cardId, bfId) { return { play: (S.plays[cardId] || []).filter(a => a.to === bfId), hide: (S.hides[cardId] || []).filter(a => a.bf === bfId) }; }
function splitHalfAt(x, laneEl) { const r = laneEl.getBoundingClientRect(); return x < r.left + r.width / 2 ? 'hide' : 'play'; }
function eyeSlashIcon(sz) {
  const s = sv('svg', { viewBox: '0 0 24 24', width: sz || 18, height: sz || 18, class: 'eye-slash', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  s.appendChild(sv('path', { d: 'M2 12s3.6-7 10-7c2 0 3.7.6 5.1 1.5M22 12s-3.6 7-10 7c-2 0-3.7-.6-5.1-1.5' })); s.appendChild(sv('circle', { cx: 12, cy: 12, r: 3 })); s.appendChild(sv('path', { d: 'M3 3l18 18' })); return s;
}
function splitCostText(a, defId, kind) {
  if (kind === 'hide') return 'Cost: 1 power (any)';
  const comp = a && a.cardId && S.view.computed && S.view.computed[a.cardId], inf = defId ? ci(defId) : null;
  const e = comp && comp.cost != null ? (typeof comp.cost === 'object' ? comp.cost.energy : comp.cost) : inf && inf.energy;
  return e != null ? 'Cost: ' + e + ' energy' + (inf && powerList(inf).length ? ' + power' : '') : '';
}
function splitOverlay(D, bfId) { // Overlay-Element fuer eine Bahn (pointer-events:none)
  const sp = hideSplit(D.id, bfId), dfId = S.loc[D.id] && S.loc[D.id].card.defId; if (!sp.hide.length) return null;
  const hide = h('div', { class: 'hs-h hs-hide' }, eyeSlashIcon(26), h('b', null, 'Hide (face down)'), h('small', null, splitCostText(sp.hide[0], dfId, 'hide')));
  const play = sp.play.length ? h('div', { class: 'hs-h hs-play' }, h('b', null, 'Play'), h('small', null, splitCostText(sp.play[0], dfId, 'play'))) : null;
  return h('div', { class: 'hs-ov' + (play ? '' : ' hide-only') }, hide, play);
}
function splitHover(x, laneEl) { // Hover: Lane-Haelfte unter dem Zeiger markieren
  S.el.table.querySelectorAll('.hs-h.on').forEach(n => n.classList.remove('on'));
  if (!laneEl) return; const ov = laneEl.querySelector('.hs-ov'); if (!ov) return;
  const half = ov.classList.contains('hide-only') ? 'hide' : splitHalfAt(x, laneEl), n = ov.querySelector('.hs-' + half); if (n) n.classList.add('on');
}
function actLabel(a, defId) {
  if (a.type === 'play') return playLabel(a, defId);
  if (a.type === 'hide') return 'Hide face down at ' + bfName(a.bf);
  if (a.type === 'activate') {
    const inf = defId ? ci(defId) : null;
    if (inf && inf.equip && !(a.ability > 0)) return '⚔ Equip (' + fmtCostObj(inf.equip, inf.domains) + ')';
    return '⚡ Ability ' + ((a.ability || 0) + 1) + ' activate';
  }
  return genericLabel(a);
}
function genericLabel(a) {
  const o = []; Object.keys(a).forEach(k => { if (k === 'type') return; let v = a[k]; if (typeof v === 'object') v = JSON.stringify(v); const nm = typeof v === 'string' && S.loc[v] && S.loc[v].card && S.loc[v].card.defId ? ci(S.loc[v].card.defId).name : v; o.push(k + ': ' + nm); });
  return String(a.type) + (o.length ? ' (' + o.join(', ') + ')' : '');
}
function hideBlockedWhy(id) { const c = S.view && S.view.computed && S.view.computed[id]; return c && typeof c.hideBlocked === 'string' && c.hideBlocked ? c.hideBlocked : null; }
function handleCard(id, el, ev) {
  { const d0 = myDecision(); const multi = !!S.sel.length || !!(ev && (ev.ctrlKey || ev.shiftKey || ev.metaKey)); if ((apEligible(id) || (movableOwn(id) && !multi)) && (!d0 || d0.kind === 'main' || d0.kind === 'priority')) { openAP(id, el); return true; } }   // v12: eigene Karte mit Faehigkeit -> immer dasselbe Panel
  const d = myDecision(); const loc = S.loc[id];
  if (!d) { if (loc && loc.pi === S.view.me && (loc.zone === 'hand' || loc.zone === 'championZone') && S.inGame) { toast(S.view.active === S.view.me ? 'Wait – another decision is pending right now.' : 'Not your turn – you can play cards when it is your turn or you have priority.', 'info'); return true; } return false; }
  if (d.kind === 'pay') return payToggleRune(id);
  if (loc && loc.zone === 'runes' && loc.pi === S.view.me && (d.kind === 'main' || d.kind === 'priority')) return runePop(id, el);
  if (d.kind === 'targets' || d.kind === 'mulligan') {
    if (candSet(d).has(id)) { toggleTarget(id); return true; }
    return false;
  }
  if (d.kind !== 'main' && d.kind !== 'priority') return false;
  if (!loc) return false;
  const plays = S.plays[id] || [], acts = S.acts[id] || [], hides = S.hides[id] || [];
  const movable = d.kind === 'main' && S.moveTo[id] && loc.zone !== 'hand';
  if (S.sel.length && S.sel.indexOf(id) >= 0) { S.sel = S.sel.filter(x => x !== id); refresh(); return true; }
  // v9: Faehigkeiten stecken in der Karte (anklickbare Zeilen in der Vorschau) - kein Aktionsfenster mehr dafuer
  if (!plays.length && !hides.length && !movable && !acts.length && (loc.zone === 'hand' || loc.zone === 'championZone') && hideBlockedWhy(id)) { toast('Cannot hide: ' + hideBlockedWhy(id), 'info'); return true; }
  if (!plays.length && !hides.length && !movable && !acts.length && loc.pi === S.view.me && (loc.zone === 'hand' || loc.zone === 'championZone')) { toast('Cannot play ' + ci(loc.card.defId).name + ' right now: not enough Energy/Power, wrong timing or no legal target.', 'info'); return true; }
  if (!plays.length && !hides.length && !movable) { if (acts.length) { S.hoverEl = el; showPreview(el); pinPreview(); return true; } return false; }
  if (movable && ev && (ev.ctrlKey || ev.shiftKey || ev.metaKey) && !plays.length) { toggleSel(id); return true; }
  const dfId = loc.card.defId;
  // Zauber mit Ziel / Karte mit mehreren Zielorten: Pfeil haengt am Cursor, Ziel anklicken (Handy: Auswahlfenster)
  if (!S.touch && ev && ev.clientX != null && (plays.length || hides.length) && (loc.zone === 'hand' || loc.zone === 'championZone' || loc.zone === 'hidden')) {
    const tos = new Set(plays.map(a => a.to || '').concat(hides.map(a => 'h' + a.bf)));
    const spellT = plays.some(a => !a.to) && specHasTargets(dfId);
    if ((tos.size > 1 || spellT) && !plays.some(hasExtraSibling)) { startAim(id, 'play', el, ev.clientX, ev.clientY); return true; }
  }
  if (plays.length === 1 && !movable && !hides.length) { send(plays[0]); return true; }
  const bfTo = movable && /^bf/.test(loc.zone) ? [...S.moveTo[id]].filter(t => /^bf/.test(t) && t !== loc.zone) : [];
  if (!plays.length && !hides.length && movable && !bfTo.length) { toggleSel(id); return true; }
  const items = [];
  plays.forEach(a => items.push({ label: playLabel(a, dfId), sub: playSub(a, dfId), cls: 'play', run: () => send(a) }));
  hides.forEach(a => items.push({ label: actLabel(a, dfId), sub: 'Face down, only you see it · ' + splitCostText(a, dfId, 'hide'), ico: eyeSlashIcon(18), cls: 'hide', run: () => send(a) }));
  bfTo.forEach(t => items.push({ label: 'Move to ' + bfName(t) + ' (Ganking)', sub: 'Directly from battlefield to battlefield', cls: 'play', run: () => send({ type: 'move', unitIds: [id], to: t }) }));
  if (movable) items.push({ label: 'Select to move', run: () => toggleSel(id) });
  showPopover(el, plays.some(hasExtraSibling) ? ci(dfId).name + ' – how to play?' : ci(dfId).name, items);
  return true;
}
function specHasTargets(defId) { const df = defOf(defId); return !!(df && !df.modes && (df.targets || []).some(sp => !sp.cost)); }
function toggleSel(id) {
  const i = S.sel.indexOf(id);
  if (i >= 0) S.sel.splice(i, 1);
  else {
    const next = S.sel.concat([id]);
    let res = null; next.forEach(u => { const s = S.moveTo[u] || new Set(); res = res ? new Set([...res].filter(x => s.has(x))) : new Set(s); });
    S.sel = res && res.size ? next : [id];
  }
  refresh();
}
function handleDest(dest, ev) {
  const d = myDecision(); if (!d) return false;
  if (d.kind === 'option') { const ids = optBfIds(d); const k = ids ? ids.indexOf(dest) : -1; if (k >= 0) { send({ type: 'option', index: k }); return true; } return false; }
  if (d.kind === 'targets' && candSet(d).has(dest)) { toggleTarget(dest); return true; }
  if (d.kind === 'main' && S.sel.length) {
    const ok = selDests();
    if (ok && ok.has(dest)) { send({ type: 'move', unitIds: S.sel.slice(), to: dest }); return true; }
  }
  void ev; return false;
}
function toggleTarget(id) {
  const d = myDecision(); if (!d) return;
  const i = S.tsel.indexOf(id);
  const max = d.max == null ? (d.candidates || []).length : d.max; const min = d.min == null ? 1 : d.min;
  if (i >= 0) S.tsel.splice(i, 1);
  else {
    if (d.kind === 'targets' && min === 1 && max === 1) { send({ type: 'choose', ids: [id] }); return; }
    if (S.tsel.length >= max) { if (max === 1) S.tsel = [id]; else { toast('At most ' + max + ' can be selected.', 'info'); return; } } else S.tsel.push(id);
  }
  refresh();
}
function confirmTargets() { const d = myDecision(); if (!d) return; send({ type: 'choose', ids: S.tsel.slice() }); }

/* ------------------------------------------------------------------ drag & drop (Pointer Events: Maus + Touch) */
const DRAG_PX = 6;
// Hand umsortieren: waagerechtes Ziehen in der Handreihe = Reihenfolge aendern, nach oben ziehen = Spielen (unveraendert)
function rdDown(e) {
  if (!S.inGame || S.drag || S.rd || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (document.documentElement.classList.contains('is-mobile') && e.pointerType !== 'mouse') return;   // Handy: Faecher-Gesten (mobile.js), Umsortieren ueber Pfeile
  const t = e.target.closest ? e.target.closest('.hand-me .handrow .card[data-card-id]') : null; if (!t) return;
  S.rdp = { id: t.getAttribute('data-card-id'), x: e.clientX, y: e.clientY, pid: e.pointerId, touch: e.pointerType === 'touch' };
  document.addEventListener('pointermove', rdMove, true); document.addEventListener('pointerup', rdUp, true); document.addEventListener('pointercancel', rdUp, true);
}
function rdOff() { document.removeEventListener('pointermove', rdMove, true); document.removeEventListener('pointerup', rdUp, true); document.removeEventListener('pointercancel', rdUp, true); }
function rdRow() { return S.el.table && S.el.table.querySelector('.hand-me .handrow'); }
function rdMove(e) {
  let r = S.rdp; if (!r && !S.rd) { rdOff(); return; }
  if (!S.rd) {
    const dx = e.clientX - r.x, dy = e.clientY - r.y; if (S.drag || (S.pd && S.pd.started)) { S.rdp = null; rdOff(); return; }
    if (Math.hypot(dx, dy) < 7) return;
    if (Math.abs(dx) > 1.3 * Math.abs(dy) && dy > -16) {   // waagerecht: Umsortieren
      const row = rdRow(), cur = row && [...row.children].find(w => w.firstChild && w.firstChild.getAttribute && w.firstChild.getAttribute('data-card-id') === r.id); if (!cur) { S.rdp = null; rdOff(); return; }
      if (S.pd) { S.pd = null; dragCleanupListeners(); } hidePreview(); closePopover(); clearTimeout(LP.t); lpCancel();
      const rc = cur.getBoundingClientRect(); S.rd = { id: r.id, row, cur, grab: r.x - (rc.left + rc.width / 2), tx: 0 }; cur.classList.add('rd-cur'); row.parentNode.classList.add('rd-on');
    } else { S.rdp = null; rdOff(); return; }   // eher nach oben: normales Spielen
  }
  const D = S.rd; e.preventDefault(); e.stopPropagation();
  const kids = [...D.row.children]; const rc = D.cur.getBoundingClientRect(), cx = rc.left + rc.width / 2, px = e.clientX - D.grab;
  const mine = kids.indexOf(D.cur); let to = mine;
  for (let i = 0; i < kids.length; i++) { if (kids[i] === D.cur) continue; const b = kids[i].getBoundingClientRect(), c = b.left + b.width / 2; if (i < mine && px < c) { to = i; break; } if (i > mine && px > c) to = i; }
  if (to !== mine) { const ref = to > mine ? kids[to].nextSibling : kids[to]; D.row.insertBefore(D.cur, ref); [...D.row.children].forEach((w, i) => { if (w !== D.cur) w.style.zIndex = i + 1; }); D.base = null; }
  const rc2 = D.cur.getBoundingClientRect(), cur0 = D.tx || 0, lay = (rc2.left + rc2.width / 2) - cur0;   // Mitte ohne translate
  D.tx = px - lay; D.cur.style.translate = D.tx.toFixed(1) + 'px 0'; void cx;
}
function rdUp(e) {
  S.rdp = null; rdOff(); const D = S.rd; if (!D) return; S.rd = null;
  if (e && e.stopPropagation) e.stopPropagation(); S.dragEnd = performance.now();
  const ids = [...D.row.children].map(w => w.firstChild && w.firstChild.getAttribute && w.firstChild.getAttribute('data-card-id')).filter(Boolean);
  S.handOrder = ids; D.cur.classList.add('rd-set'); D.cur.style.translate = '0 0';
  setTimeout(() => { D.cur.classList.remove('rd-cur', 'rd-set'); D.cur.style.removeProperty('translate'); if (D.row.parentNode) D.row.parentNode.classList.remove('rd-on'); if (S.pendingView && !S.drag) { const pv = S.pendingView; S.pendingView = null; applyView(pv); } }, 210);
}
function moveHandCard(id, dir) {   // Handy: angehobene Karte um eine Stelle verschieben
  const v = S.view; if (!v) return false; const hand = orderedHand(v.players[v.me]); const ids = hand.map(c => c.id); const i = ids.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= ids.length) return false;
  ids.splice(i, 1); ids.splice(j, 0, id); S.handOrder = ids; refresh(); return true;
}
function onPDown(e) {
  { const c0 = e.target && e.target.closest ? e.target.closest('.card[data-card-id]') : null; S.pdCard = c0 && !c0.closest('.preview, .popover, .modal-host, .apanel') ? { id: c0.getAttribute('data-card-id'), x: e.clientX, y: e.clientY, t: performance.now() } : null; }   // v13: Karte unter dem Zeiger bei Beginn (Hover-Hub / Neuzeichnen darf den Klick nicht auf eine Nachbarkarte lenken)
  rdDown(e);
  if (e.pointerType === 'touch' && e.isPrimary !== false) { const t0 = e.target.closest ? e.target.closest('[data-card-id],[data-def-id]') : null; if (t0 && !t0.closest('.preview') && !t0.closest('.apanel') && !S.ap) lpStart(e, t0); }
  if (e.pointerType === 'touch' && !S.drag) { const th = e.target.closest ? e.target.closest('.hand-me .card[data-card-id]') : null; if (th && S.inGame) hbDown(e, th); }
  if (!S.inGame || S.drag) return;
  skipFx(true); if (!(e.target.closest && e.target.closest('.tempo-ctl'))) skipHold();
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const t = e.target.closest ? e.target.closest('.card[data-card-id]') : null;
  if (!t || t.closest('.modal-host, .popover, .sidebar, .preview, .over-host, .apanel')) return;
  const d = myDecision(); if (!d || (d.kind !== 'main' && d.kind !== 'priority')) return;
  const id = t.getAttribute('data-card-id'), loc = S.loc[id]; if (!loc || !loc.card) return;
  const plays = S.plays[id] || [], hidesP = S.hides[id] || [];
  let kind = null;
  if ((plays.length || hidesP.length) && (loc.zone === 'hand' || loc.zone === 'championZone' || (loc.zone === 'hidden' && plays.length))) kind = 'play';
  else if (d.kind === 'main' && S.moveTo[id] && isBoardZone(loc.zone) && loc.card.controller === S.view.me) kind = 'move';
  else if (isGearCard(loc.card) && loc.zone === 'base' && loc.card.controller === S.view.me && equipAct(id)) kind = 'equip';
  if (!kind) return;
  S.pd = { id, kind, x: e.clientX, y: e.clientY, lx: e.clientX, tilt: 0, el: t, started: false, touch: e.pointerType === 'touch', hand: !!t.closest('.hand-me'), peeked: S.peek === id };
  document.addEventListener('pointermove', onPMove); document.addEventListener('pointerup', onPUp); document.addEventListener('pointercancel', onPCancel);
}
// Handy: in der Hand waagerecht wischen blaettert zur naechsten/vorherigen Karte (vergroesserte Ansicht ueber dem Brett)
function hbDown(e, t) {
  hbEnd(); S.hb = { x: e.clientX, y: e.clientY, ox: e.clientX, id: t.getAttribute('data-card-id'), on: false, peeked: !!S.peek };
  document.addEventListener('pointermove', hbMove, true); document.addEventListener('pointerup', hbEnd, true); document.addEventListener('pointercancel', hbEnd, true);
}
function hbMove(e) {
  const b = S.hb; if (!b) return; const dy = e.clientY - b.y;
  if (S.drag || (S.pd && S.pd.started)) { hbEnd(); return; }
  if (!b.on) { if (b.peeked && dy > -12 && Math.abs(e.clientX - b.x) > 14 && Math.abs(e.clientX - b.x) > Math.abs(dy) * 1.1) { b.on = true; b.ox = e.clientX; b.t0 = performance.now(); if (S.pd) { S.pd = null; dragCleanupListeners(); } clearTimeout(LP.t); lpCancel(); } else return; }
  e.preventDefault(); peekDrag(e.clientX - b.ox);
}
function hbEnd(e) {
  const b = S.hb; if (!b) return; document.removeEventListener('pointermove', hbMove, true); document.removeEventListener('pointerup', hbEnd, true); document.removeEventListener('pointercancel', hbEnd, true);
  if (b.on) { S.dragEnd = performance.now(); if (e && e.stopPropagation) e.stopPropagation(); if (e && e.type === 'pointercancel') { b.dx = 0; } peekRelease(b); }
  S.hb = null;
}
function equipAct(id) { const l = S.loc[id]; const inf = l && l.card && l.card.defId ? ci(l.card.defId) : null; return inf && inf.equip ? (S.acts[id] || []).find(a => !(a.ability > 0)) || null : null; }
function equipTargets() { // eigene Einheiten auf dem Brett
  const out = new Set(); Object.keys(S.loc).forEach(id => { const l = S.loc[id]; if (!l || !l.card || !l.card.defId || !isBoardZone(l.zone) || l.card.controller !== S.view.me) return; const tk = typeKey(ci(l.card.defId).type); if (tk === 'unit' || tk === 'token') out.add(id); });
  return out;
}
function dragCleanupListeners() {
  document.removeEventListener('pointermove', onPMove); document.removeEventListener('pointerup', onPUp); document.removeEventListener('pointercancel', onPCancel);
}
/* ------------------------------------------------------------------ v9: Ausspielen und Zielen mit Pfeil (wie MTG Arena)
   Ziehen (oder Klick -> Pfeil haengt am Cursor -> Ziel klicken): die Karte bleibt angehoben in der Hand, eine kleine Geisterkarte
   haengt am Zeiger, ein Pfeil zeigt die Absicht (Stil nach Art), rechts eine Info-Kachel. Loslassen ueber gueltigem Ziel fuehrt aus, sonst Abbruch. */
const AIM = {
  place: { col: ['#4aa8ff', '#e2f1ff'], name: 'Place' }, move: { col: ['#4aa8ff', '#e2f1ff'], name: 'Move' },
  dmg: { col: ['#ff4a3a', '#ffd9a8'], name: 'Damage' }, buff: { col: ['#4ee08a', '#e6fff0'], name: 'Buff' },
  heal: { col: ['#4ee08a', '#e6fff0'], name: 'Heal' }, ctrl: { col: ['#b07bff', '#eadcff'], name: 'Control' },
  zone: { col: ['#b07bff', '#eadcff'], name: 'Banish / return' }, debuff: { col: ['#ffd23a', '#fff6c8'], name: 'Stun / weaken' },
  res: { col: ['#e6c477', '#fff2c9'], name: 'Resources / draw' }, choose: { col: ['#9aa6ba', '#e6ebf4'], name: 'Choose' },
  equip: { col: ['#aab8cc', '#ffffff'], name: 'Equip' }, spell: { col: ['#5fd0ff', '#e0f6ff'], name: 'Spell' }
};
const AIM_ICO = { dmg: '\u2694', buff: '\u25B2', heal: '\u25B2', zone: '\u27F2', ctrl: '\u27F2', move: '\u279C', place: '\u279C', debuff: '\u270B', res: '\u25C6', choose: '?' };   // Symbol an der Pfeilspitze: Form + Farbe (auch ohne Farbsehen lesbar)
function candSide(ids) {
  if (!ids || !ids.size) return null; let m = 0, o = 0;
  ids.forEach(id => { const l = S.loc[id]; const c = l && l.card; if (!c) return; const ctl = c.controller != null ? c.controller : l.pi; if (ctl === S.view.me) m++; else o++; });
  return m && o ? 'mixed' : m ? 'mine' : o ? 'enemy' : null;
}
function spellKind(inf, side) {
  const t = (inf.text || '') + ' ' + (inf.textDe || '');
  if (/\bdeals?\b[^.\n]*\bdamage|\bkills?\b|\bdestroy|\bSchaden|\btöte|\bTöte/i.test(t) && side !== 'mine') return 'dmg';
  if (/\bheal|Heil/i.test(t) && side !== 'enemy') return 'heal';
  if (/\bstun\b|take control|\bbanish|\bdisarm|betäub|Kontrolle|verbann|\breturn\b[^.\n]*hand|auf die Hand|\bmove\b[^.\n]*(base|battlefield)|Basis bewege|\bexhaust\b|erschöpf/i.test(t)) return 'ctrl';
  if (/\bbuff|\bready\b|\bgive\b|\+\d|erhält|bereit|stärk|\bgains?\b/i.test(t)) return side === 'enemy' ? 'ctrl' : 'buff';
  return side === 'enemy' ? 'dmg' : side === 'mine' ? 'buff' : 'spell';
}
// Gueltige Ziele eines Zaubers VOR dem Ausspielen: Probelauf auf einer Kopie des Spielzustands (KI-/Hotseat-/Host-Partien); Gast: unbekannt
function probeTargets(act) {
  try {
    const st = S.session && S.session._state && S.session._state(); if (!st || !RB.Engine || !RB.Engine.clone) return { k: 'unknown' };
    const c = RB.Engine.clone(st, { noLog: true }); const me = S.view.me;
    const r = RB.Engine.applyAction(c, me, JSON.parse(JSON.stringify(act)));
    if (!r || r.ok === false) return { k: 'unknown' };
    const d = c.decision;
    if (d && d.player === me && d.kind === 'targets' && !d.isCost && (d.candidates || []).length) { const ids = new Set(d.candidates); const first = d.candidates[0]; if (/^bf\d/.test(first) || (S.loc[first] && isBoardZone(S.loc[first].zone))) return { k: 'set', ids }; return { k: 'unknown' }; }
    if (d && d.player === me && d.kind !== 'priority' && d.kind !== 'main') return { k: 'unknown' };
    return { k: 'none' };
  } catch (e) { return { k: 'unknown' }; }
}
function aimName(D) { const l = S.loc[D.id]; return l && l.card && l.card.defId ? ci(l.card.defId).name : ''; }
function pipsOf(inf) { return powerList(inf).map(p => h('i', { class: 'pip', style: p && p.length > 1 ? { background: 'linear-gradient(135deg,' + domColor(p[0]) + ' 50%,' + domColor(p[1]) + ' 50%)' } : { background: p && p[0] ? domColor(p[0]) : '#c9ced8' } })); }
function aimTileEl(D) {
  const l = S.loc[D.id], card = l && l.card; if (!card || !card.defId) return null; const inf = ci(card.defId); const A = AIM[D.intent] || AIM.spell;
  const verb = D.kind === 'move' ? 'You are moving' : D.kind === 'equip' ? 'You are equipping' : 'You are playing';
  const nm = D.kind === 'move' && D.ids.length > 1 ? D.ids.length + ' units' : inf.name;
  const comp = S.view.computed && S.view.computed[card.id]; const cc = comp && comp.cost != null ? (typeof comp.cost === 'object' ? comp.cost.energy : comp.cost) : inf.energy;
  const costRow = D.kind === 'move' ? null : h('div', { class: 'at-cost', title: 'Cost' }, cc != null ? h('span', { class: 'at-en' }, cc) : null, pipsOf(inf), cc == null && !powerList(inf).length ? h('small', null, 'free') : null);
  const eff = D.kind === 'move' ? 'Move a unit to another area.' : D.kind === 'equip' ? (inf.text ? snip(inf.text, 110) : 'Attach to one of your units.') : snip(inf.text || inf.textDe || '', 120);
  return h('div', { class: 'aimtile ai-' + D.intent, style: { '--ac': A.col[0] } },
    h('div', { class: 'at-card' }, cardEl({ defId: card.defId, id: 'at' }, { size: 'tgt', noId: true, defOnly: true })),
    h('div', { class: 'at-body' }, h('div', { class: 'at-top' }, verb, h('em', null, A.name)), h('b', { class: 'at-name' }, nm), h('div', { class: 'at-dest' }, '→ ', h('span', { class: 'at-d' }, 'Choose a target …')), costRow, h('div', { class: 'at-eff' }, eff)));
}
function aimTileSet(D, text, bad) {
  const t = S.aimTile; if (!t) return; const d = t.querySelector('.at-d'); if (d && d.textContent !== text) d.textContent = text; t.classList.toggle('bad', !!bad); t.classList.toggle('ok', !bad && !!text && text !== 'Choose a target …');
}
function aimDestText(D, r) {
  if (r.unit) { const l = S.loc[r.unit]; return l && l.card ? ci(l.card.defId).name : 'Unit'; }
  if (r.bfT) return bfName(r.bfT);
  if (r.zone) return r.zone === 'base' ? 'your base' : bfName(r.zone);
  if (r.any) return 'Board (takes effect immediately)';
  return null;
}
// Pfeil: Stil je Absicht. place/move gerade mit Landepunkt, dmg flammender Bogen + Fadenkreuz, buff/heal Bogen mit Plus, ctrl violett gepunktet, equip metallisch mit Kettenglied
function r3Arrow(svg, x1, y1, x2, y2, col, op) { const g = sv('g', { class: 'r3a' }); g.__a = [x1, y1, x2, y2, Array.isArray(col) ? col : rgbOf(col), op]; svg.appendChild(g); return g; }
function aimArrow(svg, x1, y1, x2, y2, kind, o) {
  o = o || {}; const A = AIM[kind] || AIM.spell, C = A.col;
  if (r3fx()) return r3Arrow(svg, x1, y1, x2, y2, C[0], o.bad ? .5 : null); const straight = kind === 'place' || kind === 'move';
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1; const ux = dx / len, uy = dy / len;
  let nx = dy / len, ny = -dx / len; if (ny > 0) { nx = -nx; ny = -ny; }
  const bend = straight ? 0 : Math.min(150, Math.max(24, len * .28)); const cx = (x1 + x2) / 2 + nx * bend, cy = (y1 + y2) / 2 + ny * bend;
  const tx = x2 - cx, ty = y2 - cy, tl = Math.hypot(tx, ty) || 1, hx = tx / tl, hy = ty / tl, hl = 20;
  const ex = x2 - hx * hl * .5, ey = y2 - hy * hl * .5;
  const d = straight ? 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' L' + ex.toFixed(1) + ',' + ey.toFixed(1) : 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' Q' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + ex.toFixed(1) + ',' + ey.toFixed(1);
  const g = sv('g', { class: 'aim aim-' + kind + (o.ok ? ' ok' : '') + (o.bad ? ' bad' : ''), style: '--ac:' + C[0] + ';--ac2:' + C[1] });
  g.appendChild(sv('path', { d, class: 'aim-glow', fill: 'none', stroke: C[0] }));
  g.appendChild(sv('path', { d, class: 'aim-body', fill: 'none', stroke: kind === 'equip' ? 'url(#aimMetal)' : kind === 'dmg' ? 'url(#aimFire)' : C[0] }));
  g.appendChild(sv('path', { d, class: 'aim-core', fill: 'none', stroke: C[1] }));
  if (kind === 'dmg') { g.appendChild(sv('path', { d, class: 'aim-flame f1', fill: 'none', stroke: '#ffb347' })); g.appendChild(sv('path', { d, class: 'aim-flame f2', fill: 'none', stroke: '#fff2b0' })); }
  if (kind === 'ctrl') g.appendChild(sv('path', { d, class: 'aim-dots', fill: 'none', stroke: C[1] }));
  if (kind === 'equip') g.appendChild(sv('path', { d, class: 'aim-links', fill: 'none', stroke: '#6b7a90' }));
  g.appendChild(sv('circle', { cx: x1, cy: y1, r: 5.5, class: 'aim-src', fill: C[1], stroke: C[0] }));
  // Spitze
  const bx = x2 - hx * hl, by = y2 - hy * hl, px = -hy * hl * .62, py = hx * hl * .62;
  if (kind !== 'dmg' && kind !== 'equip') g.appendChild(sv('polygon', { class: 'aim-head', points: x2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + (bx + px).toFixed(1) + ',' + (by + py).toFixed(1) + ' ' + (bx - hx * hl * .3).toFixed(1) + ',' + (by - hy * hl * .3).toFixed(1) + ' ' + (bx - px).toFixed(1) + ',' + (by - py).toFixed(1), fill: C[0], stroke: C[1] }));
  // Ziel-Symbol
  const T = sv('g', { class: 'aim-tgt', transform: 'translate(' + x2.toFixed(1) + ',' + y2.toFixed(1) + ')' });
  if (kind === 'dmg') {
    T.appendChild(sv('circle', { r: 17, class: 'xh-ring', fill: 'rgba(255,60,40,.12)' })); T.appendChild(sv('circle', { r: 7, class: 'xh-ring2', fill: 'none' }));
    [[-27, 0, -10, 0], [10, 0, 27, 0], [0, -27, 0, -10], [0, 10, 0, 27]].forEach(a => T.appendChild(sv('line', { x1: a[0], y1: a[1], x2: a[2], y2: a[3], class: 'xh-tick' })));
  } else if (kind === 'buff' || kind === 'heal') {
    T.appendChild(sv('circle', { r: 15, class: 'pl-ring', fill: 'rgba(20,16,4,.78)' })); T.appendChild(sv('path', { d: 'M-7 0H7M0 -7V7', class: 'pl-plus', fill: 'none' }));
  } else if (kind === 'ctrl') {
    T.appendChild(sv('circle', { r: 16, class: 'ct-ring', fill: 'rgba(24,10,44,.7)' })); T.appendChild(sv('circle', { r: 9, class: 'ct-ring2', fill: 'none' })); T.appendChild(sv('path', { d: 'M0 -6 6 0 0 6 -6 0z', class: 'ct-dia' }));
  } else if (kind === 'equip') {
    T.appendChild(sv('circle', { r: 16, class: 'eq-ring', fill: 'rgba(14,20,30,.85)' }));
    T.appendChild(sv('rect', { x: -10, y: -5, width: 12, height: 10, rx: 5, class: 'eq-link', fill: 'none' })); T.appendChild(sv('rect', { x: -2, y: -5, width: 12, height: 10, rx: 5, class: 'eq-link', fill: 'none' }));
  } else T.appendChild(sv('circle', { r: 11, class: 'pt-ring', fill: 'none' }));
  g.appendChild(T);
  { const ico = AIM_ICO[kind]; if (ico) { const ix = x2 - hx * 30, iy = y2 - hy * 30, ig = sv('g', { class: 'aim-ico', transform: 'translate(' + ix.toFixed(1) + ',' + iy.toFixed(1) + ')' }); ig.appendChild(sv('circle', { r: 10, class: 'aim-ico-bg' })); const tx_ = sv('text', { class: 'aim-ico-t', 'text-anchor': 'middle', y: 4 }); tx_.textContent = ico; ig.appendChild(tx_); g.appendChild(ig); } g.setAttribute('data-kind', kind); }
  if (fxFull() && !o.still && (kind === 'buff' || kind === 'heal' || kind === 'spell')) for (let i = 0; i < 4; i++) { const c = sv('circle', { r: i % 2 ? 2 : 3, fill: C[1], class: 'aim-sp' }); c.appendChild(sv('animateMotion', { dur: (1.1 + i * .13) + 's', begin: (i * .27) + 's', repeatCount: 'indefinite', path: d })); g.appendChild(c); }
  svg.appendChild(g); return g;
}
function aimDefs() {
  const df = sv('defs', null,
    sv('linearGradient', { id: 'aimFire', x1: '0', y1: '0', x2: '1', y2: '0' }, sv('stop', { offset: '0', 'stop-color': '#ff3b2a' }), sv('stop', { offset: '.6', 'stop-color': '#ff7a2a' }), sv('stop', { offset: '1', 'stop-color': '#ffd24a' })),
    sv('linearGradient', { id: 'aimMetal', x1: '0', y1: '0', x2: '1', y2: '1' }, sv('stop', { offset: '0', 'stop-color': '#8d9bb0' }), sv('stop', { offset: '.5', 'stop-color': '#f2f6fb' }), sv('stop', { offset: '1', 'stop-color': '#7d8aa0' })));
  return df;
}
function aimLayer() {
  let svg = S.el.larrow;
  if (!svg) { svg = S.el.larrow = sv('svg', { class: 'fx-arrow live' + (fxFull() ? '' : ' still'), width: window.innerWidth, height: window.innerHeight }); S.el.fx.appendChild(svg); }
  else if (!svg.isConnected) S.el.fx.appendChild(svg);
  svg.setAttribute('width', window.innerWidth); svg.setAttribute('height', window.innerHeight); return svg;
}
function aimOrigin(D) { const r = D.cw && D.cw.isConnected ? D.cw.getBoundingClientRect() : D.rect; return D.kind === 'play' && D.zone0 === 'hand' ? { x: r.left + r.width / 2, y: r.top + r.height * .12 } : { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
// Axis-aligned SVG overlays only match when the board is flat; in tilted/orbited 3D the element's own .dest-hover highlight follows the transform
function flatBoard() { if (r3fx()) return true; const bd = S.el.table && S.el.table.querySelector('.bd3d'); const t = bd ? getComputedStyle(bd).transform : 'none'; return document.documentElement.classList.contains('is-mobile') || (!bd) || t === 'none' && !document.documentElement.classList.contains('view-tilted') && !document.documentElement.classList.contains('view-seated') && !document.documentElement.classList.contains('view-top'); }
function liveArrow(D) {
  let svg = S.el.larrow;
  if (!D || !D.rect) { if (svg && svg.firstChild) clear(svg); return; }
  svg = aimLayer(); clear(svg); svg.appendChild(aimDefs());
  const o = aimOrigin(D); const x1 = o.x, y1 = o.y; let x2 = D.x, y2 = D.y;
  const r = dropTargetAt(D.x, D.y); let ok = false, el = null, lz = null;
  if (r.unit) el = S.el.table.querySelector('.card[data-card-id="' + r.unit + '"]'); else if (r.bfT && r.bfEl) el = r.bfEl.querySelector('.bfc') || r.bfEl; else if (r.zone && r.zoneEl) { el = r.zoneEl; lz = r.zoneEl; }
  if (el) { const b = el.getBoundingClientRect(); x2 = b.left + b.width / 2; y2 = b.top + b.height / 2; if (lz) { x2 = clamp(D.x, b.left + 24, b.right - 24); y2 = b.top + b.height / 2; } ok = true; } else if (r.any) ok = true;
  if (D.ghost) D.ghost.style.opacity = (r.unit || r.bfT) ? '0' : '';
  const txt = aimDestText(D, r); aimTileSet(D, txt || 'Choose a target …', !ok && !!(r.el && r.el.closest && (r.el.closest('.card[data-card-id]') || r.el.closest('[data-dest]') || r.el.closest('.bf')) && D.targets && !r.unit && !r.bfT));
  if (lz && flatBoard()) { const b = lz.getBoundingClientRect(); svg.appendChild(sv('rect', { x: b.left + 4, y: b.top + 4, width: b.width - 8, height: b.height - 8, rx: 10, class: 'aim-land ' + D.intent })); }
  if (Math.hypot(x2 - x1, y2 - y1) < 46) return;
  aimArrow(svg, x1, y1, x2, y2, D.intent, { ok, still: true });
}
function semKind(text, hasTarget) {   // Wirkungsart aus dem Satz (Rueckfall, wenn keine Vorschau vorliegt)
  const t = String(text || '');
  if (/\bdeals? (\d+|X) to\b|\bdeals?\b[^.\n]*\bdamage|\bkills?\b|\bdestroy|\bSchaden|\btöte/i.test(t)) return 'dmg';
  if (/\bbanish|\brecycle|\breturn\b[^.\n]*(hand|deck|trash)|\bto (its|their|your) owner'?s? hand|\bdiscard|verbann|auf die Hand/i.test(t)) return 'zone';
  if (/\bmove\b[^.\n]*(base|battlefield|unit)|\bswap\b|Basis bewege/i.test(t)) return 'move';
  if (/\bstun|\bexhaust|\bdisarm|\breduce|-\d|\bweaken|betäub|erschöpf/i.test(t)) return 'debuff';
  if (/\bbuff|\bheal|\bready\b|\+\d|\bgive\b[^.\n]*(might|keyword)|\bshield|\btank|stärk|bereit/i.test(t)) return 'buff';
  if (/\bdraw|\bchannel|\bgain\b[^.\n]*(energy|power|XP)|\badd\b[^.\n]*(energy|power)|\bXP\b/i.test(t)) return 'res';
  return hasTarget ? 'choose' : 'spell';
}
function chainIntent(it) {
  const inf = it.defId ? ci(it.defId) : { text: '', textDe: '' };
  return semKind((it.text || '') + ' ' + (inf.text || '') + ' ' + (inf.textDe || ''), !!(it.targets || []).length);
}
// Laufende Zielwahl (Entscheidung "targets"): Pfeil von der Quelle zum Zeiger, rastet auf gueltigem Ziel ein
function tgActive() {
  const d = myDecision(); if (!d || d.kind !== 'targets' || d.isCost || S.drag) return null;
  const c = d.candidates || []; if (!c.length || !c.some(id => /^bf\d/.test(id) || (S.loc[id] && isBoardZone(S.loc[id].zone)))) return null; return d;
}
function drawTgAim() {
  const d = tgActive(); const svg = S.el.larrow;
  if (!d || S.mx == null) { if (svg && svg.firstChild && !S.drag) clear(svg); return; }
  const cands = new Set(d.candidates); const src = d.forCard ? S.root.querySelector('[data-fx="' + d.forCard + '"]') : null;
  const sr = src && src.getBoundingClientRect(); const tb = S.el.table.getBoundingClientRect();
  let sr2 = sr && sr.width > 2 && !(sr.left < 2 && sr.top < 2) ? sr : null;
  if (!sr2) { const dc = S.root.querySelector('.dcard .dc-art .cw, .dcard .dc-art'); const q = dc && dc.getBoundingClientRect(); if (q && q.width > 2) sr2 = q; }   // Quelle nicht auf dem Brett (gestorben / Ablage): Pfeil von der Quellkarte der Entscheidungskarte, sonst gar keiner
  if (!sr2) { clear(aimLayer()); return; }
  const x1 = sr2.left + sr2.width / 2, y1 = sr2.top + sr2.height / 2;
  if (S.mx < tb.left || S.mx > tb.right || S.my < tb.top || S.my > tb.bottom + 40) { clear(aimLayer()); return; }   // Zeiger ausserhalb des Tischs (Kopfzeile / Rand): kein Zielpfeil zur Ecke
  let x2 = S.mx, y2 = S.my, ok = false;
  const el = r3HitAt(S.mx, S.my);
  const ce = el && el.closest && el.closest('.card[data-card-id]'), cid = ce && ce.getAttribute('data-card-id'), lane = el && el.closest && el.closest('.bf[data-target-id]'), lid = lane && lane.getAttribute('data-target-id');
  if (cid && cands.has(cid)) { const b = ce.getBoundingClientRect(); x2 = b.left + b.width / 2; y2 = b.top + b.height / 2; ok = true; } else if (lid && cands.has(lid)) { const b = (lane.querySelector('.bfc') || lane).getBoundingClientRect(); x2 = b.left + b.width / 2; y2 = b.top + b.height / 2; ok = true; }
  const lay = aimLayer(); clear(lay); lay.appendChild(aimDefs());
  if (Math.hypot(x2 - x1, y2 - y1) < 40) return;
  const sinf = d.forCard && S.loc[d.forCard] && S.loc[d.forCard].card && S.loc[d.forCard].card.defId ? ci(S.loc[d.forCard].card.defId) : { text: '', textDe: '' };
  aimArrow(lay, x1, y1, x2, y2, spellKind({ text: (d.prompt || '') + ' ' + (sinf.text || ''), textDe: sinf.textDe || '' }, candSide(cands)), { ok, still: true });
}
function updateHover(x, y) {
  const D = S.drag; if (!D || !S.el.table) return;
  const r = dropTargetAt(x, y);
  const hsig = (r.zoneEl ? r.zoneEl.getAttribute('data-dest') : '') + '|' + (r.zone && r.zoneEl ? r.zone : '') + '|' + (r.bfT && r.bfEl ? r.bfT : '') + '|' + (r.unit || '') + '|' + (r.any && !r.zone ? 1 : 0);   // Perf: DOM nur anfassen, wenn sich das Ziel unter dem Zeiger aendert
  if (D.hsig !== hsig) {
    D.hsig = hsig;
    S.el.table.querySelectorAll('.dest-hover').forEach(n => n.classList.remove('dest-hover'));
    if (r.zone && r.zoneEl) r.zoneEl.classList.add('dest-hover');
    if (r.bfT && r.bfEl) r.bfEl.classList.add('dest-hover');
    S.el.table.querySelectorAll('.dest-bad').forEach(n => n.classList.remove('dest-bad'));
    if (!r.zone && !r.unit && !r.bfT && r.zoneEl && D.dests && D.kind !== 'equip' && !D.spell && r.zoneEl.getAttribute('data-dest') !== D.zone0) r.zoneEl.classList.add('dest-bad');
    S.el.table.querySelectorAll('.eq-hover').forEach(n => n.classList.remove('eq-hover'));
    if (r.unit) { const n = S.el.table.querySelector('.card[data-card-id="' + r.unit + '"]'); if (n) n.classList.add('eq-hover'); }
    S.el.table.classList.toggle('drop-hover', !!(r.any && !r.zone));
  }
  splitHover(x, D.kind === 'play' && r.zone && r.zoneEl && r.zoneEl.classList.contains('bf') ? r.zoneEl : null);
}
function dropTargetAt(x, y) {
  const el = r3HitAt(x, y); const D = S.drag; const res = { el, zone: null, any: false };
  if (!el || !D) return res;
  const z = el.closest('[data-dest]'); const zd = z && z.getAttribute('data-dest');
  if (z && D.dests && D.dests.has(zd)) res.zone = zd;
  if (D.targets) {
    const ce = el.closest('.card[data-card-id]'); const id = ce && ce.getAttribute('data-card-id'); if (id && D.targets.has(id) && id !== D.id) res.unit = id;
    const lane = el.closest('.bf[data-target-id]'); const lid = lane && lane.getAttribute('data-target-id'); if (!res.unit && lid && D.targets.has(lid)) { res.bfT = lid; res.bfEl = lane; }
  }
  if (D.spell && D.tprobe !== 'set' && el.closest('.table') && !el.closest('.hand-me')) res.any = true;
  res.zoneEl = z;
  return res;
}
// Absicht + Ziele der Aktion bestimmen (D.intent, D.targets, D.tprobe)
function aimSetup(D) {
  const loc = S.loc[D.id], card = loc.card, inf = ci(card.defId), tk = typeKey(inf.type);
  D.targets = D.targets || null; D.tprobe = 'none';
  if (D.kind === 'move') D.intent = 'move';
  else if (D.kind === 'equip') D.intent = 'equip';
  else if (tk === 'unit' || tk === 'token' || tk === 'gear' || tk === 'battlefield') D.intent = 'place';
  else {
    const pr = D.any && D.any.length ? probeTargets(D.any[0]) : { k: 'none' };
    D.tprobe = pr.k; if (pr.k === 'set') D.targets = pr.ids;
    D.intent = spellKind(inf, candSide(D.targets));
  }
}
function makeAim(id, kind, el) {
  const loc = S.loc[id]; const plays = S.plays[id] || [];
  const D = { id, kind, spell: false, dests: null, any: [], ids: [id], x: 0, y: 0, zone0: loc.zone, click: false };
  if (kind === 'play') { const hs = S.hides[id] || []; D.hides = new Set(hs.map(a => a.bf)); D.dests = new Set(plays.filter(a => a.to).map(a => a.to).concat(hs.map(a => a.bf))); D.any = plays.filter(a => !a.to); D.spell = D.any.length > 0; }
  else if (kind === 'equip') { D.dests = new Set(); D.targets = equipTargets(); D.eq = equipAct(id); }
  else {
    D.ids = S.sel.indexOf(id) >= 0 ? S.sel.slice() : [id];
    let res = null; D.ids.forEach(u => { const s = S.moveTo[u] || new Set(); res = res ? new Set([...res].filter(x => s.has(x))) : new Set(s); });
    D.dests = res || new Set();
  }
  const cw = el.closest('.cw'); D.cw = cw; D.rect = cw.getBoundingClientRect();
  aimSetup(D); return D;
}
function aimGhost(D) {
  const loc = S.loc[D.id]; const gh = cardEl(loc.card, { size: 'board', noId: true, defOnly: D.kind === 'play' });
  gh.classList.remove('exh'); gh.classList.add('drag-ghost', 'mini-ghost'); return gh;
}
function aimShow(D) {
  D.ids.forEach(id => { const n = S.root.querySelector('[data-fx="' + id + '"]'); if (n) n.classList.add('dragging'); });
  S.root.classList.add('is-dragging', 'aim-' + D.intent); S.root.setAttribute('data-aim', D.intent);
  S.aimTile = aimTileEl(D); if (S.aimTile) S.el.fx.appendChild(S.aimTile);
  updateDestClasses();
}
function startDrag(e) {
  const pd = S.pd; pd.started = true; hidePreview(); closePopover();
  const D = makeAim(pd.id, pd.kind, pd.el); D.x = e.clientX; D.y = e.clientY;
  const cw = D.cw; if (cw.classList.contains('peek')) { cw.style.transition = 'none'; clearPeek(); }
  D.ox = 40; D.oy = 56;
  const gh = aimGhost(D); gh.style.transform = 'translate(' + (e.clientX - D.ox) + 'px,' + (e.clientY - D.oy) + 'px)'; S.el.fx.appendChild(gh); D.ghost = gh;
  S.drag = D; aimShow(D);
}
// Klick-Variante: Karte anklicken -> Pfeil haengt am Cursor -> Ziel anklicken (Esc / Rechtsklick / Klick daneben bricht ab)
function startAim(id, kind, el, x, y) {
  hidePreview(); closePopover();
  const D = makeAim(id, kind, el); D.x = x; D.y = y; D.click = true; D.ox = 40; D.oy = 56;
  const gh = aimGhost(D); gh.style.transform = 'translate(' + (x - D.ox) + 'px,' + (y - D.oy) + 'px)'; S.el.fx.appendChild(gh); D.ghost = gh;
  S.drag = D; aimShow(D); updateHover(x, y); liveArrow(D);
  document.addEventListener('pointermove', aimMove, true);
}
function aimMove(e) {
  const D = S.drag; if (!D || !D.click) { document.removeEventListener('pointermove', aimMove, true); return; }
  D.x = e.clientX; D.y = e.clientY; D.ghost.style.transform = 'translate(' + (D.x - D.ox) + 'px,' + (D.y - D.oy) + 'px)'; updateHover(D.x, D.y); liveArrow(D);
}
function aimCancel() { const D = S.drag; if (!D) return; if (D.ghost) D.ghost.remove(); endDrag(); }
// Handy-Faecher (mobile.js): Karte ueber der Schwelle -> Zieh-Pfeil wie beim Ziehen mit der Maus; loslassen ohne Zielzone spielt in die Basis (D.fan)
function startHandDrag(id, x, y) {
  if (S.drag || !S.inGame || !S.el.table) return false; const el = S.el.table.querySelector('.hand-me .card[data-card-id="' + id + '"]'), loc = S.loc[id], d = myDecision();
  if (!el || !loc || !loc.card || loc.zone !== 'hand' || !d || (d.kind !== 'main' && d.kind !== 'priority') || !((S.plays[id] || []).length || (S.hides[id] || []).length)) return false;
  S.pd = { id, kind: 'play', x, y, lx: x, tilt: 0, el, started: false, touch: true, hand: true, peeked: false };
  document.addEventListener('pointermove', onPMove); document.addEventListener('pointerup', onPUp); document.addEventListener('pointercancel', onPCancel);
  startDrag({ clientX: x, clientY: y }); if (S.drag) S.drag.fan = true; return !!S.drag;
}
function onPMove(e) {
  const pd = S.pd; if (!pd) return;
  if (!pd.started) {
    const dd = Math.hypot(e.clientX - pd.x, e.clientY - pd.y);
    if (pd.touch && pd.hand && pd.peeked) { if (dd < 12) return; const dx = e.clientX - pd.x, dy = e.clientY - pd.y; if (Math.abs(dx) > 1.2 * Math.abs(dy) && dy > -12) { S.pd = null; dragCleanupListeners(); return; } }   // vergroesserte Karte: waagerecht = blaettern (hbMove), sonst Pfeil
    else if (dd < DRAG_PX) return;
    startDrag(e);
  }
  const D = S.drag; if (!D) return;
  e.preventDefault();
  D.x = e.clientX; D.y = e.clientY;
  D.ghost.style.transform = 'translate(' + (D.x - D.ox) + 'px,' + (D.y - D.oy) + 'px)';
  updateHover(D.x, D.y); liveArrow(D);
}
// v22: Kostenmarken je Spielort (Hunters' Circle: "1 less here"), unbezahlbare Orte beschriftet; Daten: view.playCosts[cardId][to] (engine.js, additiv)
function costTxt(c) { const p = []; if (c.energy) p.push(c.energy + ' energy'); if (c.power) p.push(c.power + ' power'); if (c.any) p.push(c.any + ' any'); return p.length ? p.join(' + ') : 'free'; }
function updateCostBadges(D, tbl) {
  const pc = D && D.kind === 'play' && S.view && S.view.playCosts && S.view.playCosts[D.id] || null; const sig = pc ? D.id + JSON.stringify(pc) : '';
  if (tbl.__pcSig === sig) return; tbl.__pcSig = sig;
  tbl.querySelectorAll('.dest-cost').forEach(n => n.remove()); tbl.querySelectorAll('.dest-nopay').forEach(n => n.classList.remove('dest-nopay'));
  if (!pc) return; const keys = Object.keys(pc); const tot = c => (c.energy || 0) + (c.power || 0) + (c.any || 0); const differ = keys.some(k => costTxt(pc[k]) !== costTxt(pc[keys[0]])) || keys.some(k => !pc[k].ok);
  if (!differ) return;
  keys.forEach(k => { const e = tbl.querySelector('[data-dest="' + k + '"]'); if (!e) return; const c = pc[k], b = c.base || c; const nm = k === 'base' ? 'Base' : ((e.querySelector('.bf-name') || {}).textContent || 'this battlefield');
    const less = tot(b) - tot(c); let t, cls = 'dest-cost';
    if (!c.ok) { t = "Can't afford here: costs " + costTxt(c); cls += ' bad'; e.classList.add('dest-nopay'); }
    else if (tot(c) === 0 && tot(b) > 0) { t = 'Free here \u2014 ' + nm; cls += ' good'; }
    else if (less > 0) { t = less + ' less here \u2014 ' + nm + ' (' + costTxt(c) + ')'; cls += ' good'; }
    else t = 'Costs ' + costTxt(c);
    e.appendChild(h('div', { class: cls, title: t }, t)); });
}
function updateDestClasses() {
  const D = S.drag; const dd = dragDests() || selDests(); const tbl = S.el.table; if (!tbl) return;
  updateCostBadges(D, tbl);
  tbl.querySelectorAll('[data-dest]').forEach(e => {
    const id = e.getAttribute('data-dest'); const ok = !!(dd && dd.has(id));
    e.classList.toggle('dest-ok', ok);
    e.classList.toggle('aim-dim', !!(D && D.kind !== 'equip' && !D.spell && dd && !ok && id !== D.zone0));
  });
  tbl.classList.toggle('drop-any', !!(D && D.spell && D.tprobe !== 'set'));
  tbl.classList.toggle('eq-drag', !!(D && D.targets));
  tbl.querySelectorAll('.card[data-card-id]').forEach(n => {
    const id = n.getAttribute('data-card-id'); const isU = !!(D && D.targets && D.targets.has(id));
    n.classList.toggle('eq-ok', isU);
    const l = S.loc[id]; const onBoard = !!(l && isBoardZone(l.zone) && !n.closest('.hand-me'));
    n.classList.toggle('aim-dim', !!(D && D.targets && D.tprobe !== 'unknown' && onBoard && !isU && id !== D.id ));
  });
  tbl.querySelectorAll('.bf').forEach(e => {
    const id = e.getAttribute('data-bf');
    const hk = !!(D && D.kind === 'play' && D.hides && D.hides.has(id)); e.classList.toggle('hide-ok', hk);
    const ov = e.querySelector(':scope > .hs-ov'); if (!hk && ov) ov.remove(); else if (hk && !ov) { const o2 = splitOverlay(D, id); if (o2) e.appendChild(o2); }
    e.classList.toggle('aim-tgt-ok', !!(D && D.targets && D.targets.has(id)));
  });
  if (!D) { tbl.querySelectorAll('.dest-hover, .eq-hover, .dest-bad').forEach(n => n.classList.remove('dest-hover', 'eq-hover', 'dest-bad')); tbl.querySelectorAll('.aim-dim, .aim-tgt-ok').forEach(n => n.classList.remove('aim-dim', 'aim-tgt-ok')); tbl.classList.remove('drop-hover'); }
}
function endDrag() {
  const D = S.drag; S.drag = null; S.pd = null; dragCleanupListeners(); document.removeEventListener('pointermove', aimMove, true); liveArrow(null);
  if (S.aimTile) { S.aimTile.remove(); S.aimTile = null; }
  S.root.classList.remove('is-dragging'); if (D) S.root.classList.remove('aim-' + D.intent); S.root.removeAttribute('data-aim');
  if (D) D.ids.forEach(id => { const n = S.root.querySelector('[data-fx="' + id + '"]'); if (n) n.classList.remove('dragging'); });
  updateDestClasses(); sweepGhosts();
  if (S.pendingView) applyView(S.pendingView);
}
function snapBack(D) {
  const g = D.ghost; if (!g) return;
  if (!S.fxOn || !g.animate) { g.remove(); return; }
  const o = aimOrigin(D);
  const a = g.animate([{ transform: g.style.transform, opacity: 1 }, { transform: 'translate(' + (o.x - 40) + 'px,' + (o.y - 30) + 'px) scale(.6)', opacity: 0 }], { duration: 240, easing: EASE.out, fill: 'forwards' });
  a.onfinish = () => g.remove(); a.oncancel = () => g.remove(); setTimeout(() => g.remove(), 450);   // Rueckfall: Animation kann ausbleiben (Tab im Hintergrund, skipFx)
  S.anims.push(a);
}
function sweepGhosts() { setTimeout(() => { if (S.drag || !S.el.fx) return; S.el.fx.querySelectorAll('.drag-ghost').forEach(n => { if (n !== S.dropGhost) n.remove(); }); }, 700); }   // v13: nie ein verwaister Zieh-Geist (fx-Reinigung laesst .drag-ghost bewusst stehen)
function onPCancel() { if (S.drag) { const D = S.drag; snapBack(D); endDrag(); } else { S.pd = null; dragCleanupListeners(); } }
function onPUp(e) {
  const pd = S.pd; if (!pd) { dragCleanupListeners(); return; }
  if (!pd.started) { S.pd = null; dragCleanupListeners(); return; }
  S.dragEnd = performance.now();
  if (!S.drag) { S.pd = null; dragCleanupListeners(); return; }
  aimFinish(e.clientX, e.clientY);
}
function aimFinish(x, y) {
  const D = S.drag; if (!D) return; const r = dropTargetAt(x, y);
  if (D.fan && D.kind === 'play' && !r.zone && !r.unit && !r.bfT && D.dests && D.dests.size && D.tprobe !== 'set' && !D.spell) r.zone = D.dests.has('base') ? 'base' : (D.dests.size === 1 ? [...D.dests][0] : null);   // Handfaecher: ueber der Schwelle losgelassen = Standardziel
  let act = null, variants = null;
  if (D.kind === 'play') {
    if (r.zone) {
      const sp = hideSplit(D.id, r.zone); let as = sp.play.concat(sp.hide);
      if (sp.hide.length && r.zoneEl && r.zoneEl.classList.contains('bf')) as = !sp.play.length || splitHalfAt(x, r.zoneEl) === 'hide' ? sp.hide : sp.play;
      const onCard = D.spell && r.el && r.el.closest('.card[data-card-id]') && r.el.closest('.card[data-card-id]').getAttribute('data-card-id') !== D.id;
      if (D.spell && D.any.length && D.tprobe !== 'set') { if (onCard) as = D.any.slice(); else as = as.concat(D.any); }
      if (as.length === 1) act = as[0]; else if (as.length > 1) variants = as;
    }
    else if ((r.any || r.unit || r.bfT) && D.any.length) { if (D.any.length === 1) act = D.any[0]; else variants = D.any; }
  } else if (D.kind === 'equip') { if (r.unit && D.eq) act = D.eq; }
  else if (r.zone) act = { type: 'move', unitIds: D.ids.slice(), to: r.zone };
  const ghR = D.ghost ? D.ghost.getBoundingClientRect() : D.rect;
  if (act || variants) {
    // Ziel unter dem Zeiger merken: Zauber direkt auf ein Ziel gezogen -> Zielwahl automatisch beantworten
    let target = null;
    if (D.kind === 'equip') target = r.unit;
    if (D.kind === 'play' && D.spell) target = r.unit || r.bfT || null;
    if (D.kind === 'play' && D.spell && !target && r.el && D.tprobe !== 'set') {
      const cardT = r.el.closest('.card[data-card-id]'); const lane = r.el.closest('[data-target-id]');
      if (r.el.closest('.bfc') && lane) target = lane.getAttribute('data-target-id');
      else if (cardT && cardT.getAttribute('data-card-id') !== D.id) target = cardT.getAttribute('data-card-id');
    }
    S.flipFrom = {}; if (D.zone0 !== 'hand') D.ids.forEach(id => { S.flipFrom[id] = ghR; });
    setTimeout(() => { S.flipFrom = {}; }, 1500);
    if (variants) {
      if (D.ghost) D.ghost.remove(); endDrag(); S.sel = [];
      showPopover(null, variants.some(a => a.type === 'hide') ? 'Play or hide face down' : 'How to play?', variants.map(a => ({ label: actLabel(a, (S.loc[D.id] && S.loc[D.id].card.defId) || null), sub: a.type === 'play' ? playSub(a, (S.loc[D.id] && S.loc[D.id].card.defId) || null) : 'Face down, only you see it · ' + splitCostText(a, null, 'hide'), ico: a.type === 'hide' ? eyeSlashIcon(18) : null, cls: a.type === 'hide' ? 'hide' : 'play', run: () => { if (target) S.autoT = { forCard: D.id, target }; send(a); } })), { x, y });
      return;
    }
    if (D.ghost) { if (S.dropGhost && S.dropGhost !== D.ghost) S.dropGhost.remove(); S.dropGhost = D.ghost; D.ghost.classList.add('landed'); }
    clearTimeout(S.dropT); S.dropT = setTimeout(() => { if (S.dropGhost) { dropFail(); } }, 900);
    if (target) S.autoT = { forCard: D.id, target };
    endDrag(); send(act);
  } else {
    if (D.kind === 'equip') toast('To equip, drag the gear onto one of your units.', 'info');
    else if (D.kind === 'play' && D.spell && D.tprobe === 'set') toast('No valid target – drag the spell onto a glowing target.', 'info');
    else if (r.zoneEl && D.kind === 'play') toast(hideBlockedWhy(D.id) && r.zoneEl.classList.contains('bf') ? 'Cannot hide: ' + hideBlockedWhy(D.id) : 'This card cannot be played there.', 'info');
    else if (r.zoneEl && D.kind === 'move') toast('This unit cannot move there.', 'info');
    else if (D.kind === 'move' && D.dests && D.dests.size) toast('Drop the unit on a glowing battlefield or your base.', 'info');
    snapBack(D); endDrag();
  }
}
function dropFail() { // Aktion abgelehnt / nichts passiert: Karte zurueck
  const g = S.dropGhost; S.dropGhost = null; clearTimeout(S.dropT); S.autoT = null;
  if (g) g.remove();
  if (S.view && !S.drag) refresh();
}
function removeDropGhost() { const g = S.dropGhost; S.dropGhost = null; clearTimeout(S.dropT); if (g) g.remove(); }

/* ------------------------------------------------------------------ animation layer (rein kosmetisch) */
// Der DOM wird immer sofort aus dem neuen View gezeichnet. Danach werden aus dem Unterschied zwischen
// altem und neuem View (stabile Karten-IDs) + den neuen Log-Eintraegen kurze Effekte abgeleitet:
// FLIP-Fluege (Web Animations API auf den frischen Elementen), Geister-Klone fuer verschwundene Karten,
// Schadenszahlen, Banner. Ein Klick ueberspringt alles (skipFx); nichts davon veraendert den DOM-Zustand.
function track(a) {
  if (!a) return a; S.anims.push(a);
  const rm = () => { const i = S.anims.indexOf(a); if (i >= 0) S.anims.splice(i, 1); };
  a.addEventListener('finish', rm); a.addEventListener('cancel', rm);
  return a;
}
function skipFx(soft) {
  // soft (Klick/Tipp waehrend Fluegen): Kartenfluege laufen in ~0,1 s zu Ende statt hart an ihr Ziel zu springen (sonst "springen die Karten" bei jedem schnellen Folgeklick); der Rest wird sofort beendet
  if (!S.el.fx) return;
  { const F = r3fx(); if (F) F.skip(!!soft); }
  if (S.fightEnd > performance.now()) S.fightEnd = performance.now();
  EFX.clear(); capReset(); S.capQ = {}; (S.rcT || []).forEach(clearTimeout); S.rcT = [];
  const as = S.anims.splice(0), keep = [];
  as.forEach(a => { try {
    const t = a.effect && a.effect.target;
    if (soft && t && t.classList && t.classList.contains('flyghost') && t.isConnected && a.playState !== 'finished') { a.playbackRate = Math.max(6, (a.effect.getComputedTiming().endTime - (a.currentTime || 0)) / 90); S.anims.push(a); keep.push(t); return; }
    a.finish(); } catch (e) { try { a.cancel(); } catch (e2) { /* ignore */ } } });
  S.root.querySelectorAll('.flying, .flyhid').forEach(n => { if (soft && keep.length && S.hidFly && S.hidFly.some(e => e.ghost.isConnected && n.getAttribute('data-fx') === e.key)) return; n.classList.remove('flying', 'flyhid'); });
  Array.from(S.el.fx.children).forEach(n => { if (!n.classList.contains('drag-ghost') && n !== S.dropGhost && !(soft && keep.indexOf(n) >= 0)) n.remove(); });
}
function takeSnap() {
  const rect = {}, el = {};
  S.root.querySelectorAll('[data-fx]').forEach(n => { if (n.closest('.modal-back')) return; const r = n.getBoundingClientRect(); if (r.width) { const k = n.getAttribute('data-fx'); rect[k] = r; el[k] = n; } });
  return { rect, el };
}
function ctr(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function ghostOf(node, rect) {
  const g = node.cloneNode(true); if (r3fx()) g.classList.add('r3gone');
  g.removeAttribute('data-fx'); g.classList.remove('dragging', 'flying');
  g.querySelectorAll('[data-card-id],[data-fx]').forEach(n => { n.removeAttribute('data-card-id'); n.removeAttribute('data-fx'); });
  g.classList.add('ghost');
  g.style.cssText += ';position:fixed;left:' + rect.left + 'px;top:' + rect.top + 'px;margin:0;z-index:80;pointer-events:none;transform:none;transition:none';
  S.el.fx.appendChild(g); return g;
}
function shadeOn(g, kind, kf, opt) {   // dim / flash overlay on a ghost card: only its opacity animates
  const host = g.querySelector('.card') || g, o = h('i', { class: 'fxshade ' + kind }); host.appendChild(o);
  track(o.animate(kf, Object.assign({ fill: 'both' }, opt)));
}
function animGhost(g, kf, opt) {
  const a = g.animate(kf, Object.assign({ fill: 'both', easing: EASE.out }, opt));
  a.addEventListener('finish', () => g.remove()); a.addEventListener('cancel', () => g.remove());
  return track(a);
}
function backGhost(size, from, to, dur, delay) { // Kartenrueckseite fliegt von from nach to und blendet aus
  if (r3fx()) return;
  const b = backEl(size); b.classList.add('ghost');
  b.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:80;pointer-events:none';
  S.el.fx.appendChild(b);
  const w = b.offsetWidth || 1, hh = b.offsetHeight || 1;
  const T = (r, k) => 'translate(' + (r.left + r.width / 2 - w / 2) + 'px,' + (r.top + r.height / 2 - hh / 2) + 'px) scale(' + (k * r.height / hh).toFixed(3) + ')';
  animGhost(b, [{ transform: T(from, 1), opacity: 1, offset: 0 }, { transform: T(to, 1), opacity: 1, offset: .45 }, { transform: T(to, 1), opacity: 0, offset: .6 }, { transform: T(to, 1), opacity: 0, offset: 1 }], { duration: dur, delay });
}
// Das echte Zielelement bleibt unsichtbar, solange die fliegende Kopie lebt - auch wenn zwischendurch neu gerendert wird (neue DOM-Knoten): Schluessel data-fx wird nach jedem Render neu versteckt
function hideWhileFlying(el, ghost) {
  const key = el.getAttribute && el.getAttribute('data-fx'); el.classList.add('flyhid'); if (!key) return () => el.classList.remove('flying', 'flyhid');
  const ent = { key, ghost }; (S.hidFly = S.hidFly || []).push(ent);
  return () => { const i = S.hidFly.indexOf(ent); if (i >= 0) S.hidFly.splice(i, 1); if (S.hidFly.some(e => e.key === key)) return;   /* ein neuerer Flug derselben Karte (gleicher Knoten durch Morph) haelt sie versteckt */ el.classList.remove('flying', 'flyhid'); if (S.root) S.root.querySelectorAll('[data-fx="' + key + '"]').forEach(n => n.classList.remove('flying', 'flyhid')); };
}
function rehideFlying() {
  if (!S.hidFly || !S.hidFly.length || !S.root) return;
  S.hidFly = S.hidFly.filter(e => e.ghost.isConnected);
  S.hidFly.forEach(e => S.root.querySelectorAll('[data-fx="' + e.key + '"]').forEach(n => n.classList.add('flyhid')));
}
// Layout-Verschiebung ohne Geisterkopie: das echte Element gleitet per `translate` (kollidiert nicht mit transform/Drehung) von der alten an die neue Stelle.
function slideEl(el, from, dur) {
  if (!el || !el.animate || !from) return; const to = el.getBoundingClientRect(); if (!to.width || !from.width) return;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return; if (Math.hypot(dx, dy) > 700) return;
  track(el.animate([{ translate: dx.toFixed(1) + 'px ' + dy.toFixed(1) + 'px' }, { translate: '0px 0px' }], { duration: dur || 260, easing: EASE.out }));
}
function flipAnim(el, from, o) {
  o = o || {};
  { const F = r3fx(), id = F && r3Id(el);
    if (F && id != null) {
      const inHand = !!el.closest('.hand-me');
      if (inHand) {   // only arriving cards (draw, return) fly in 3D; the DOM hand reflows by itself
        if (o.arrive) { const hold = h('i', { class: 'r3hold' }); S.el.fx.appendChild(hold); const un = hideWhileFlying(el, hold); const done = () => { hold.remove(); un(); };
          if (!F.flip(el, from, Object.assign({}, o, { id, defId: (S.loc[id] && S.loc[id].card.defId) || null, done }))) done(); return; }
      } else if (el.closest('.table .bd3d')) { if (o.story) F.flip(el, from, Object.assign({}, o, { id, defId: (S.loc[id] && S.loc[id].card.defId) || null })); return; }
    } }
  { const ce0 = el.matches && el.matches('[data-card-id]') ? el : el.querySelector && el.querySelector('[data-card-id]'), gid0 = ce0 && ce0.getAttribute('data-card-id');   // laeuft fuer dieselbe Karte schon ein Flug: ein Abbild, neuer Flug startet dort, wo das alte gerade ist
    if (gid0 && S.el.fx) S.el.fx.querySelectorAll('.flyghost[data-gid="' + gid0 + '"]').forEach(g => { const r0 = g.getBoundingClientRect(); if (r0.width > 4 && !o.reveal) from = r0; g._sup = true; try { g._un && g._un(); } catch (e) { /* ignore */ } try { g._a && g._a.cancel(); } catch (e) { /* ignore */ } g.remove(); }); }
  { const ce1 = el.matches && el.matches('[data-card-id]') ? el : el.querySelector && el.querySelector('[data-card-id]'), gid1 = ce1 && ce1.getAttribute('data-card-id');   // Showcase-/Landekopie derselben Karte fliegt bereits: keine zweite Kopie daneben
    if (gid1 && !o.reveal && !o.pop && S.el.fx && S.el.fx.querySelector('.ghost:not(.flyghost)[data-gid="' + gid1 + '"]')) return; }
  const to = el.getBoundingClientRect(); if (!to.width || !from || !from.width) return;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sc = clamp(Math.sqrt((from.width / to.width) * (from.height / to.height)), .25, 4);
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(sc - 1) < .04) return;
  const T = (k) => 'translate(' + (dx * k).toFixed(1) + 'px,' + (dy * k).toFixed(1) + 'px) scale(' + (1 + (sc - 1) * k).toFixed(3) + ')';
  const dur = o.dur || (DUR.play - 60);
  const far = Math.hypot(dx, dy) > 40;
  let kf;
  if (o.reveal) kf = [{ transform: T(1), opacity: 0, offset: 0 }, { transform: T(.45), opacity: 0, offset: .42 }, { transform: T(.35), opacity: 1, offset: .5 }];
  else if (far && fxFull()) kf = [{ transform: T(1), opacity: o.pop ? 0 : 1, offset: 0 }, { transform: T(.5) + ' scale(1.14)', opacity: 1, offset: .5 }];
  else kf = [{ transform: T(1), opacity: o.pop ? 0 : 1, offset: 0 }];
  // Nur eine visuelle Kopie fliegt (Fx-Ebene, pointer-events: none); das echte Element bleibt unsichtbar an seiner Zielposition und ist sofort anklickbar/antippbar
  const gh = el.cloneNode(true); gh.removeAttribute('data-fx'); gh.classList.remove('dragging', 'flying', 'flyhid'); gh.classList.add('ghost', 'flyghost');
  { const ce = el.matches && el.matches('[data-card-id]') ? el : el.querySelector('[data-card-id]'); if (ce) gh.setAttribute('data-gid', ce.getAttribute('data-card-id')); }
  gh.querySelectorAll('[data-card-id],[data-fx]').forEach(n => { n.removeAttribute('data-card-id'); n.removeAttribute('data-fx'); });
  gh.style.cssText += ';position:fixed;left:' + to.left + 'px;top:' + to.top + 'px;width:' + to.width + 'px;height:' + to.height + 'px;margin:0;z-index:84;pointer-events:none;transform:none;transition:none';
  S.el.fx.appendChild(gh); el.classList.remove('flying'); const unhide = hideWhileFlying(el, gh);
  const a = gh.animate(kf, { duration: dur, delay: o.delay || 0, easing: far && !o.reveal ? EASE.card : EASE.out, fill: 'both' });
  const done = () => { if (gh._sup) return; unhide(); gh.remove(); };   // abgeloester Flug: 'cancel' kommt asynchron und duerfte sonst das echte Element des NEUEN Flugs wieder einblenden
  gh._un = unhide;
  a.addEventListener('finish', done); a.addEventListener('cancel', done);
  gh._a = a; track(a);
  if (o.reveal && o.backFrom) backGhost(o.backSize || 'hand', from, to, dur, o.delay || 0);
}
function floatText(text, cls, rect, delay, big) {
  if (!rect) return;
  { const F = r3fx(); if (F) { F.floatText(text, cls, rect, delay, big); return; } }
  const dmg = /\bdmg\b/.test(cls || '') && /^-/.test(String(text));   // Schadenszahl: ueber der Einheit, mit Kontur (verdeckt weder Name noch Kosten)
  const f = h('div', { class: 'fxf ' + (cls || '') + (big ? ' big' : '') + (dmg ? ' dmgnum' : '') }, text);
  f.style.left = (rect.left + rect.width / 2) + 'px'; f.style.top = (dmg ? rect.top - 2 : rect.top + rect.height / 2) + 'px';
  S.el.fx.appendChild(f);
  const kf = dmg ? [{ transform: 'translate(-50%,-70%) scale(.5)', opacity: 0, offset: 0 }, { transform: 'translate(-50%,-105%) scale(1.3)', opacity: 1, offset: .18 },
    { transform: 'translate(-50%,-115%) scale(1)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,-165%) scale(1)', opacity: 0, offset: 1 }]
    : [{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0, offset: 0 }, { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: .2 },
      { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: .65 }, { transform: 'translate(-50%,-140%) scale(1)', opacity: 0, offset: 1 }];
  const a = f.animate(kf, { duration: /^[-+✖]/.test(String(text)) ? (big ? 650 : 600) : (big ? 900 : 800), delay, fill: 'both', easing: EASE.out });   // bare numbers leave fast; words stay readable
  if (dmg && big) screenPulse([255, 70, 50], delay); else if (/\bgood\b|\bheal\b/.test(cls || '') && big) screenPulse([255, 215, 110], delay);
  a.addEventListener('finish', () => f.remove()); a.addEventListener('cancel', () => f.remove()); track(a);
}
function screenPulse(col, delay) { // dezentes Rand-Aufleuchten bei grossen Treffern
  if (!fxFull() || !S.el.fx || !S.el.fx.animate) return; const d = h('div', { class: 'scrpulse' }); d.style.boxShadow = 'inset 0 0 90px 10px rgba(' + col.join(',') + ',.38)'; S.el.fx.appendChild(d);
  const a = d.animate([{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 0 }], { duration: 380, delay, easing: EASE.out, fill: 'both' }); a.addEventListener('finish', () => d.remove()); a.addEventListener('cancel', () => d.remove()); track(a);
}
function hitFx(el, delay, good) {
  { const F = r3fx(); if (F && el && el.closest && el.closest('.table .bd3d')) { if (!good) F.hit(r3Id(el), delay); return; } }
  const c = el.querySelector('.card') || el; if (!c.animate) return;
  const fl = h('div', { class: good ? 'hitflash good' : 'hitflash' }); c.appendChild(fl);
  const fa = fl.animate([{ opacity: 0 }, { opacity: .6, offset: .2 }, { opacity: 0 }], { duration: MT.slow, delay, fill: 'both', easing: EASE.out }); fa.addEventListener('finish', () => fl.remove()); fa.addEventListener('cancel', () => fl.remove()); track(fa);
  if (!good) {
    const base = getComputedStyle(c).transform; const bt = base && base !== 'none' ? base + ' ' : '';
    track(c.animate([{ transform: bt + 'translateX(0)' }, { transform: bt + 'translateX(-5px)', offset: .15 }, { transform: bt + 'translateX(5px)', offset: .35 },
      { transform: bt + 'translateX(-3px)', offset: .55 }, { transform: bt + 'translateX(2px)', offset: .75 }, { transform: bt + 'translateX(0)' }], { duration: MT.base, delay }));
  }
}
function tableCenter() { const r = S.el.table.getBoundingClientRect(); return { left: r.left + r.width / 2, top: r.top + r.height / 2, width: 0, height: 0, tr: r }; }
function banner(text, cls, delay, icon) {
  const tr = S.el.table.getBoundingClientRect();
  const b = h('div', { class: 'banner ' + (cls || '') }, icon || null, h('span', null, text));
  b.style.left = (tr.left + tr.width / 2) + 'px'; b.style.top = (tr.top + tr.height * 0.42) + 'px';
  S.el.fx.appendChild(b);
  const a = b.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.6)', offset: 0 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.04)', offset: .16 },
    { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .75 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.1)', offset: 1 }], { duration: 1100, delay, fill: 'both', easing: EASE.out });
  a.addEventListener('finish', () => b.remove()); a.addEventListener('cancel', () => b.remove()); track(a);
}
// Schmales Phasen-Banner oben am Tisch ("Dein Zug – Beginn-Phase"); verdeckt weder Karten noch Knoepfe
function phaseSeq(list, who, mine, stepMs) {
  const tr = S.el.table.getBoundingClientRect();
  S.el.fx.querySelectorAll('.phbanner').forEach(x => x.remove());
  const b = h('div', { class: 'phbanner ' + (mine ? 'mine' : 'theirs') });
  b.style.left = (tr.left + tr.width / 2) + 'px'; b.style.top = (tr.top + 6) + 'px';
  S.el.fx.appendChild(b);
  const show = i => {
    if (!b.parentNode) return; clear(b).append(h('b', null, who), ' – ', PH_BANNER[list[i]]); b.classList.toggle('last', i === list.length - 1);
    if (S.el.header) S.el.header.querySelectorAll('.phc').forEach(c => { const k = PH_ORDER.indexOf(c.getAttribute('data-ph')), cu = PH_ORDER.indexOf(list[i]); c.classList.toggle('cur', k === cu); c.classList.toggle('done', k < cu); c.classList.toggle('next', k > cu); });
  };
  show(0); list.forEach((k, i) => { if (i) setTimeout(() => show(i), i * stepMs); });
  setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 320); }, list.length * stepMs + 750);
}
function exhIcon() { // Erschoepft-Symbol: Kreispfeil
  const s = sv('svg', { viewBox: '0 0 24 24', width: 16, height: 16, class: 'exh-ico' });
  s.innerHTML = '<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M19.5 3.5v4.4h-4.4"/></g>';
  return s;
}
function stunIcon() { // Betaeubt: Stern mit Kettenglied
  const s = sv('svg', { viewBox: '0 0 24 24', width: 16, height: 16, class: 'stun-ico' });
  s.innerHTML = '<g fill="currentColor"><path d="M12 1.5l2.3 6.2 6.2 2.3-6.2 2.3L12 18.5l-2.3-6.2-6.2-2.3 6.2-2.3z"/><circle cx="19" cy="18" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="5.5" cy="19.5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/></g>';
  return s;
}
function swordsIcon() {
  const s = sv('svg', { viewBox: '0 0 48 48', width: 46, height: 46, class: 'swords' });
  s.innerHTML = '<g stroke="#f4e4b0" stroke-width="3" stroke-linecap="round" fill="none"><path d="M8 8 L34 34"/><path d="M40 8 L14 34"/><path d="M6 36 L12 42"/><path d="M42 36 L36 42"/><path d="M30 30 L36 36"/><path d="M18 30 L12 36"/></g>';
  return s;
}
function capReset() { (S.capT || []).forEach(clearTimeout); S.capT = []; S.capFree = 0; S.capPend = 0; S.stageAbs = []; }
// Captions laufen nacheinander (nie zwei gleichzeitig), kurz und ueber der Zielkarte, wenn bekannt (anchor); sonst unter dem Phasen-Banner
function caption(text, delay, kind, dur, anchor) {
  if (!S.el.fx || !S.el.table) return;
  const now = performance.now(); S.capT = S.capT || []; S.capPend = S.capPend || 0;
  if (S.capQ && S.capQ[text] > now) return;                                   // dieselbe Zeile steht schon an
  let life = clamp(dur || DUR.cap, 1500, 2300); if (S.capPend >= 2) life = 800;
  const below = !!(anchor && anchor.below);   // am Showcase befestigt: lebt nur in dessen Fenster, wartet nicht in der Caption-Schlange
  if (below) { life = clamp(dur ? dur - 260 : 1200, 900, 2300) - 300; delay = (delay || 0) + 300; }   // erst wenn die Karte in der Mitte angekommen ist
  let start = below ? now + (delay || 0) : Math.max(now + (delay || 0), S.capFree || 0); if (!below) start = stageFreeAt(stageWins(), start, 1); if (!below) S.capFree = start + life + 90;
  (S.capQ = S.capQ || {})[text] = start + life; S.capPend++;
  let a0 = anchor ? { left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height, below: !!anchor.below } : null;
  let tries = 0;
  const fire = () => {
    if (S.el.fx && (S.el.fx.querySelector('.caption') || (!anchor && document.querySelector('.toasts .toast'))) && tries++ < 24) { t = setTimeout(fire, 110); S.capT.push(t); return; }   // nie zwei Captions gleichzeitig (auch bei Timer-Verzoegerung)
    S.capPend = Math.max(0, S.capPend - 1); S.capT = S.capT.filter(x => x !== t); if (!S.el.fx || !S.el.table) return;
    const tr = S.el.table.getBoundingClientRect(); const c = h('div', { class: 'caption k-' + (kind || 'info') + (a0 ? ' anch' : '') }, text);
    let x = tr.left + tr.width / 2, y = tr.top + 46, ty = '0';
    if (a0 && a0.width) { x = clamp(a0.left + a0.width / 2, tr.left + 120, tr.right - 120); const low = a0.top + a0.height / 2 > tr.top + tr.height * .5, below = a0.top + a0.height + 40 < tr.bottom, above = a0.top - tr.top > 110;   // Schwebezahlen steigen ueber der Karte auf: Caption darunter (untere Haelfte) bzw. darueber, ausserhalb der Zahl
      if (a0.below) { const bot = stageRoom().bottom; if (a0.top + a0.height + 34 <= bot || a0.top - stageRoom().top < 40) y = Math.min(a0.top + a0.height + 6, bot - 30); else { y = a0.top - 6; ty = '-100%'; } } else if ((low && below) || !above) { y = a0.top + a0.height + 6; } else { y = a0.top - 62; ty = '-100%'; } }
    c.style.left = x + 'px'; c.style.top = y + 'px'; S.el.fx.appendChild(c);
    const T = (dy, sc) => 'translate(-50%,calc(' + ty + ' + ' + dy + 'px)) scale(' + sc + ')', o1 = 180 / life, o2 = 1 - 260 / life;
    const an = c.animate([{ opacity: 0, transform: T(8, .92), offset: 0, easing: EASE.card }, { opacity: 1, transform: T(0, 1), offset: o1 }, { opacity: 1, transform: T(0, 1), offset: o2 }, { opacity: 0, transform: T(-4, 1), offset: 1 }], { duration: life, fill: 'both', easing: EASE.out });
    an.addEventListener('finish', () => c.remove()); an.addEventListener('cancel', () => c.remove()); track(an);
  };
  let t = setTimeout(fire, Math.max(0, start - now));
  S.capT.push(t);
}
function castFx(node, from, trashRect, delay, kt, info) { // Zauber: gross in die Mitte, aufleuchten, in die Ablage
  { const F = r3fx(); if (F) { const total = 520 + 420 * (kt || .6), m = centerRect(190, 265); S.stageRect = { left: m.left, top: m.top, width: m.width, height: m.height, below: true };
    F.cast({ id: info && info.id, defId: info && info.defId, from, to: trashRect, delay, total: total * 1.25 }); return total; } }
  const g = ghostOf(node, from); const tb = S.el.table.getBoundingClientRect();
  const fc = ctr(from);
  let cx = tb.left + tb.width / 2 - fc.x, cy = tb.top + tb.height * 0.45 - fc.y;
  const rm = stageRoom(), cyAbs = tb.top + tb.height * 0.45;
  let k = clamp(clamp(window.innerHeight * 0.34, 140, 270) / from.height, 1, 4);
  g.style.transform = 'translate(' + cx + 'px,' + cy + 'px) scale(' + k.toFixed(3) + ')'; const mr = g.getBoundingClientRect(); g.style.transform = 'none';   // echte Groesse im Zentrum messen
  cx += tb.left + tb.width / 2 - (mr.left + mr.width / 2); cy += cyAbs - (mr.top + mr.height / 2);   // Mitte der Karte exakt auf die Buehnenmitte
  if (mr.height * 1.05 > rm.height) k = Math.max(.35, k * rm.height / (mr.height * 1.05));
  const kk = k / (clamp(clamp(window.innerHeight * 0.34, 140, 270) / from.height, 1, 4)), sw = mr.width * kk * 1.05, sh = mr.height * kk * 1.05;
  S.stageRect = { left: tb.left + tb.width / 2 - sw / 2, top: cyAbs - sh / 2, width: sw, height: sh, below: true };
  const tx = trashRect ? ctr(trashRect).x - fc.x : cx, ty = trashRect ? ctr(trashRect).y - fc.y : cy;
  const total = 520 + 420 * (kt || .6); const a = MT.base / total, b = (MT.base + 160) / total, c2 = (total - MT.base) / total;
  animGhost(g, [
    { transform: 'none', opacity: 1, offset: 0 },
    { transform: 'translate(' + cx + 'px,' + cy + 'px) scale(' + k.toFixed(2) + ')', opacity: 1, offset: a },
    { transform: 'translate(' + cx + 'px,' + cy + 'px) scale(' + (k * 1.05).toFixed(2) + ')', opacity: 1, offset: b },
    { transform: 'translate(' + cx + 'px,' + cy + 'px) scale(' + k.toFixed(2) + ')', opacity: 1, offset: c2 },
    { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(.4)', opacity: 0, offset: 1 }], { duration: total, delay });
  shadeOn(g, 'flash', [{ opacity: 0, offset: 0 }, { opacity: 0, offset: a }, { opacity: .55, offset: b }, { opacity: 0, offset: c2 }, { opacity: 0, offset: 1 }], { duration: total, delay });
  return total;
}
function fadeChips(nd, delay, dur) { const c = nd.querySelector('.howchips'); if (c && c.animate) track(c.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: .93 }, { opacity: 0, offset: 1 }], { duration: Math.max(300, dur), delay, fill: 'forwards' })); }
function showcase(card, from, delay, o) { // Karte gross und offen in der Tischmitte zeigen
  { const F = r3fx(); if (F) { const land = landRect(o.land), total = o.fly + o.hold + (land ? (o.hold > 0 ? 360 : 140) : 280), m = centerRect(230, 320);
    S.stageRect = { left: m.left, top: m.top, width: m.width, height: m.height, below: true };
    F.present({ id: card && card.id, defId: (o.item && o.item.defId) || (card && card.defId), from, to: land, delay, fly: o.fly, hold: o.hold, total, flip: !!o.flip }); return total; } }
  const nd = o.item ? chainFace(o.item, 'show') : cardEl(Object.assign({}, card, { exhausted: false, damage: 0, stunned: false, buffed: false }), { size: 'show', noId: true, defOnly: true });
  if (o.label && !o.item) nd.appendChild(h('div', { class: 'sc-plate' }, kindIcon(o.label.ico, 18), h('span', null, o.label.text)));
  if (!o.item && card && card.id != null) { const hc = howChips(howFor(card.id, 'play'), 'side'); if (hc) nd.appendChild(hc); }
  nd.classList.add('ghost'); if (card && card.id != null) nd.setAttribute('data-gid', card.id); nd.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:84;pointer-events:none';
  S.el.fx.appendChild(nd);
  const w = nd.offsetWidth, hh = nd.offsetHeight, tb = S.el.table.getBoundingClientRect(), cx = tb.left + tb.width / 2, cy = tb.top + tb.height * 0.45;
  const fit = clamp(stageRoom().height / (hh * 1.04), .45, 1);
  const T = (x, y, sc) => 'translate(' + (x - w / 2) + 'px,' + (y - hh / 2) + 'px) scale(' + sc.toFixed(3) + ')';
    const fc = from ? ctr(from) : { x: cx, y: cy + 50 }, s0 = from ? clamp(from.height / hh, .12, 1) : .45;
  S.stageRect = { left: cx - w * fit / 2, top: cy - hh * fit / 2, width: w * fit, height: hh * 1.04 * fit, below: true };
  const land = landRect(o.land), total = o.fly + o.hold + (land ? (o.hold > 0 ? 360 : 140) : 280);
  if (o.flip) flipReveal(nd, delay, o.fly * .6, 380);
  fadeChips(nd, delay, o.fly + o.hold + 90);
  if (land) { landGhost(nd, o.land, land, [fc.x, fc.y, s0], { w, hh, cx, cy, T, fit, fly: o.fly, hold: o.hold, total, delay }); return total; }
  animGhost(nd, [{ transform: T(fc.x, fc.y, s0), opacity: from ? 1 : 0, offset: 0 }, { transform: T(cx, cy, fit), opacity: 1, offset: o.fly / total },
    { transform: T(cx, cy, 1.04 * fit), opacity: 1, offset: (o.fly + o.hold) / total }, { transform: T(cx, cy, .9 * fit), opacity: 0, offset: 1 }], { duration: total, delay });
  return total;
}
function landRect(el) { const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; return r && r.width > 4 ? r : null; }
// EINE durchgehende Bewegung: die Kopie fliegt (ggf. mit Pause in der Showcase-Position) bis auf das echte Zielelement; dieses bleibt bis zur Landung unsichtbar
function landGhost(nd, el, lr, f0, o) {
  const lc = ctr(lr), ls = clamp(lr.height / o.hh, .08, 1.2); const unhide = hideWhileFlying(el, nd);
  const kf = o.hold > 0 ? [{ transform: o.T(f0[0], f0[1], f0[2]), opacity: 1, offset: 0 }, { transform: o.T(o.cx, o.cy, o.fit), opacity: 1, offset: o.fly / o.total }, { transform: o.T(o.cx, o.cy, 1.04 * o.fit), opacity: 1, offset: (o.fly + o.hold) / o.total }, { transform: o.T(lc.x, lc.y, ls), opacity: 1, offset: 1 }]
    : [{ transform: o.T(f0[0], f0[1], f0[2]), opacity: 1, offset: 0 }, { transform: o.T((f0[0] + lc.x) / 2, Math.min(f0[1], lc.y) - 36, Math.max(.35, (f0[2] + ls) / 2 * 1.5)), opacity: 1, offset: .5 }, { transform: o.T(lc.x, lc.y, ls), opacity: 1, offset: 1 }];
  if (o.delay > 30) { kf[0] = Object.assign({}, kf[0], { opacity: 0 }); kf.splice(1, 0, Object.assign({}, kf[0], { opacity: 1, offset: .003 })); }   // wartet hinter einem offenen Showcase: erst sichtbar, wenn er dran ist
  const a = nd.animate(kf, { duration: o.total, delay: o.delay, fill: 'both', easing: EASE.out });
  const done = () => { nd.remove(); unhide(); }; a.addEventListener('finish', done); a.addEventListener('cancel', done); track(a);
}
function centerRect(w, hh) { const tb = S.el.table.getBoundingClientRect(); return { left: tb.left + tb.width / 2 - w / 2, top: tb.top + tb.height * 0.45 - hh / 2, width: w, height: hh }; }
function edgePt(r, tx, ty, gap) { // Punkt am Rand des Rechtecks r in Richtung (tx,ty)
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = tx - cx, dy = ty - cy; if (!dx && !dy) return { x: cx, y: cy };
  const k = Math.min(dx ? (r.width / 2) / Math.abs(dx) : 1e9, dy ? (r.height / 2) / Math.abs(dy) : 1e9), len = Math.hypot(dx, dy);
  return { x: cx + dx * k + dx / len * gap, y: cy + dy * k + dy / len * gap };
}
function dmgArrow(sr, dr, label, delay, dur) { // Angreifer -> Verteidiger: Pfeil von Rand zu Rand mit Zahl in der Mitte
  if (!sr || !dr) return;
  const sc = { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2 }, dc = { x: dr.left + dr.width / 2, y: dr.top + dr.height / 2 };
  const p0 = edgePt(sr, dc.x, dc.y, 3), p1 = edgePt(dr, sc.x, sc.y, 5); const dx = p1.x - p0.x, dy = p1.y - p0.y;
  const qx = (p0.x + p1.x) / 2 + dy * .12, qy = (p0.y + p1.y) / 2 - dx * .12, mx = (p0.x + 2 * qx + p1.x) / 4, my = (p0.y + 2 * qy + p1.y) / 4;
  const svg = sv('svg', { class: 'fx-arrow dmgarrow', width: window.innerWidth, height: window.innerHeight });
  arcArrow(svg, p0.x, p0.y, p1.x, p1.y, 'opp', { head: 20, maxBend: 60 });
  if (label !== '' && label != null) { const g = sv('g', { class: 'arrow-lab', transform: 'translate(' + mx + ',' + my + ')' }); g.appendChild(sv('circle', { r: 13, class: 'lab-bg' })); const t = sv('text', { class: 'lab-t', 'text-anchor': 'middle', 'dominant-baseline': 'central' }); t.textContent = String(label); g.appendChild(t); svg.appendChild(g); }
  S.el.fx.appendChild(svg);
  const a = svg.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .85 }, { opacity: 0, offset: 1 }], { duration: dur, delay, fill: 'both' });
  a.addEventListener('finish', () => svg.remove()); a.addEventListener('cancel', () => svg.remove()); track(a);
}
function fxArrow(from, toEl, delay, dur) {
  if (!toEl) return;
  const r = typeof toEl.getBoundingClientRect === 'function' ? toEl.getBoundingClientRect() : { left: toEl.x, top: toEl.y, width: 0, height: 0 }; const x2 = r.left + r.width / 2, y2 = r.top + r.height / 2;
  const svg = sv('svg', { class: 'fx-arrow', width: window.innerWidth, height: window.innerHeight });
  const dx = x2 - from.x, dy = y2 - from.y, len = Math.hypot(dx, dy) || 1;
  arcArrow(svg, from.x, from.y, x2 - dx / len * 12, y2 - dy / len * 12, 'opp');
  S.el.fx.appendChild(svg);
  const a = svg.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .85 }, { opacity: 0, offset: 1 }], { duration: dur, delay, fill: 'both' });
  a.addEventListener('finish', () => svg.remove()); a.addEventListener('cancel', () => svg.remove()); track(a);
}
// overlay glow: static box-shadow on its own element, only its opacity / scale animate (no repaint per frame)
function glowOn(host, delay, col, dur, cls) {
  const g = h('i', { class: 'fxglow ' + (cls || '') }); g.style.setProperty('--gc', 'rgb(' + col.join(',') + ')'); host.appendChild(g);
  const a = g.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'scale(1)', offset: .25 }, { opacity: .8, offset: .65 }, { opacity: 0, transform: 'scale(1.04)' }], { duration: dur, delay, fill: 'both', easing: EASE.out });
  a.addEventListener('finish', () => g.remove()); a.addEventListener('cancel', () => g.remove()); track(a);
}
function srcGlow(el, delay, col) { // Quelle eines Triggers leuchtet auf
  { const F = r3fx(); if (F && el && el.closest && el.closest('.table .bd3d')) { F.ring(el.getBoundingClientRect(), col, delay); return; } }
  const c = el.querySelector('.card') || el; if (!c.animate) return;
  glowOn(c, delay, col, 900);
  const r = el.getBoundingClientRect(); EFX.impact(r.left + r.width / 2, r.top + r.height / 2, col, { delay: delay + 60, n: 8 });
}
function pulseLane(id, delay) {
  { const F = r3fx(); if (F) { F.conquer(id, [255, 211, 90], delay); return; } }
  const n = S.root.querySelector('.bf[data-bf="' + id + '"]'); if (!n || !n.animate) return;
  glowOn(n, delay, [255, 211, 90], 900, 'lane');
}

function slamFx(el, delay, rect) { // Karte landet: kurzes Aufstampfen + Staub + leichtes Beben
  if (r3fx()) return;   // the 3D flight ends in its own landing ring and dust
  if (!fxFull() || !el) return;
  const c = el.querySelector('.card') || el; const r = rect || el.getBoundingClientRect();
  if (c.animate) track(c.animate([{ scale: '1.32', translate: '0 -1.1em', offset: 0 }, { scale: '.95', translate: '0 .12em', offset: .42 }, { scale: '1.02', translate: '0 -.1em', offset: .68 }, { scale: '1', translate: '0 0', offset: 1 }], { duration: 440, delay, easing: EASE.out, fill: 'backwards' }));
  burstAt(r, { n: 12, color: [220, 200, 150], speed: 2.4, dir: Math.PI / 2 * 3, spread: 3.2, g: .05, life: 26, size: 2.4 }, delay + 140);
  { const x = r.left + r.width / 2, y = r.top + r.height * .9, w = r.width; EFX.add({ dur: 460, draw(cx, k) { cx.strokeStyle = 'rgba(255,236,190,' + (.7 * (1 - k)).toFixed(2) + ')'; cx.lineWidth = 3 * (1 - k) + .6; cx.beginPath(); cx.ellipse(x, y, w * (.4 + 1.1 * k), w * (.1 + .3 * k), 0, 0, 6.283); cx.stroke(); } }, delay + 150); }
  const t = S.el.table; if (t && t.animate) track(t.animate([{ translate: '0 0' }, { translate: '0 3px', offset: .3 }, { translate: '0 -2px', offset: .6 }, { translate: '0 0' }], { duration: 240, delay: delay + 120 }));
}
function lungeFx(id, dir, delay) { // Angreifer rueckt kurz zum Schlachtfeld-Zentrum vor
  if (!fxFull()) return; { const F = r3fx(); if (F) { F.lunge(id, dir, delay); return; } } const n = S.root.querySelector('[data-fx="' + id + '"] .card'); if (!n || !n.animate) return;
  track(n.animate([{ translate: '0 0', scale: '1' }, { translate: '0 ' + (dir * 26) + 'px', scale: '1.12', offset: .38 }, { translate: '0 ' + (dir * 22) + 'px', scale: '1.08', offset: .6 }, { translate: '0 0', scale: '1' }], { duration: 640, delay, easing: EASE.out }));
}
function flipReveal(nd, delay, at, dur) { // verdeckte Karte dreht sich auf (Rueckseite -> Vorderseite)
  const card = nd.firstChild; if (!card || !card.animate) return;
  const cover = h('div', { class: 'flipcover' }); nd.appendChild(cover);
  track(cover.animate([{ transform: 'scaleX(1)', offset: 0 }, { transform: 'scaleX(0)', offset: .5 }, { transform: 'scaleX(0)', offset: 1 }], { duration: dur, delay: delay + at, fill: 'both' }));
  track(card.animate([{ transform: 'scaleX(0)', offset: 0 }, { transform: 'scaleX(0)', offset: .5 }, { transform: 'scaleX(1)', offset: 1 }], { duration: dur, delay: delay + at, fill: 'backwards' }));
}

/* ------------------------------------------------------------------ Kartenbewegungen (Zonen-Ereignisse der Engine): Ziehen, Ablegen, Verbannen, Recyceln, Zurueck auf die Hand, Aufdecken */
function handRect() { const n = S.el.table && S.el.table.querySelector('.hand-me'); const r = n && n.getBoundingClientRect(); return r && r.width ? { left: r.left + r.width / 2 - 30, top: r.top + 6, width: 60, height: 84 } : { left: window.innerWidth / 2 - 30, top: window.innerHeight - 90, width: 60, height: 84 }; }
function zoneRectOf(zone, pi, id, cur) {
  const v = S.view, mine = pi === v.me, q = sel => { const n = S.root.querySelector(sel); const r = n && n.getBoundingClientRect(); return r && r.width ? r : null; };
  if (id && cur && cur[id]) { const r = cur[id].getBoundingClientRect(); if (r.width) return r; }
  if (zone === 'deck') return q('[data-pk="deck"][data-owner="' + pi + '"]');
  if (zone === 'runeDeck') return q('[data-pk="runeDeck"][data-owner="' + pi + '"]');
  if (zone === 'trash') return q('[data-pk="trash"][data-owner="' + pi + '"]') || q('[data-pile="trash"][data-owner="' + pi + '"]');
  if (zone === 'banished') return q('[data-pile="banished"][data-owner="' + pi + '"]') || q('[data-pile="trash"][data-owner="' + pi + '"]');
  if (zone === 'hand') return mine ? handRect() : oppHandRect(pi);
  if (isTeam(v) && (zone === 'runes' || zone === 'base' || zone === 'legend' || zone === 'championZone')) return q('.brow[data-seat="' + pi + '"] ' + (zone === 'runes' ? '.runes' : zone === 'base' ? '.base' : '.zones'));
  if (zone === 'runes') return q('.rlane.' + (mine ? 'me' : 'opp') + ' .runes');
  if (zone === 'base') return q('.brow.' + (mine ? 'me' : 'opp') + ' .base');
  if (/^bf\d/.test(zone)) return q('.bf[data-bf="' + zone + '"] .bfc') || q('.bf[data-bf="' + zone + '"]');
  if (zone === 'legend' || zone === 'championZone') return q('.brow.' + (mine ? 'me' : 'opp') + ' .zones');
  if (zone === 'chain') return centerRect(80, 112);
  return null;
}
const shrinkRect = (r, k) => ({ left: r.left + r.width * (1 - k) / 2, top: r.top + r.height * (1 - k) / 2, width: r.width * k, height: r.height * k });
function cardGhost(defId, rect, size) { // freie Karte (Vorderseite) oder Rueckseite als Effektelement an rect
  const nd = defId ? cardEl({ defId, id: null }, { size: size || 'hand', noId: true, defOnly: true }) : backEl(size || 'hand');
  nd.classList.add('ghost'); nd.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:80;pointer-events:none'; S.el.fx.appendChild(nd);
  const w = nd.offsetWidth || 1, hh = nd.offsetHeight || 1;
  nd._T = (r, k, rot) => 'translate(' + (r.left + r.width / 2 - w / 2).toFixed(1) + 'px,' + (r.top + r.height / 2 - hh / 2).toFixed(1) + 'px) scale(' + ((k || 1) * r.height / hh).toFixed(3) + ')' + (rot ? ' rotate(' + rot + 'deg)' : '');
  return nd;
}
function pileLand(zone, pi, delay) { // Ablage/Deck bekommt die Karte: Stapel federt kurz
  const n = S.root.querySelector('[data-pk="' + (zone === 'trash' || zone === 'deck' || zone === 'runeDeck' ? zone : 'trash') + '"][data-owner="' + pi + '"]') || S.root.querySelector('[data-pile="' + zone + '"][data-owner="' + pi + '"]');
  if (!n || !n.animate) return; { const F = r3fx(); if (F) { F.ring(n.getBoundingClientRect(), [200, 210, 240], delay); return; } } const st = n.querySelector('.pstack') || n;
  track(st.animate([{ scale: '1' }, { scale: '1.18', offset: .35 }, { scale: '.97', offset: .7 }, { scale: '1' }], { duration: 380, delay, easing: 'ease-out' }));
  const r = n.getBoundingClientRect(); burstAt(r, { n: 6, color: [200, 205, 225], speed: 1.4, g: 0, life: 16, size: 1.8 }, delay + 40);
}
function dissolveFx(rect, defId, delay, dur, id) { // Verbannen: Karte loest sich in Licht auf
  { const F = r3fx(); if (F) { F.banish(id, defId, rect, delay); floatText('Banished', 'stun', rect, delay + 250); return; } }
  const nd = cardGhost(defId, rect, 'hand'); const col = defRgb(defId), rc = col.join(',');
  const kfs = [{ transform: nd._T(rect, 1), opacity: 1, offset: 0 }, { transform: nd._T(rect, 1.03), opacity: 1, offset: .3 },
    { transform: nd._T(rect, 1.1), opacity: .55, offset: .65 }, { transform: nd._T(rect, 1.2), opacity: 0, offset: 1 }];
  shadeOn(nd, 'banish', [{ opacity: 0, offset: 0 }, { opacity: .6, offset: .3 }, { opacity: .9, offset: 1 }], { duration: dur || 900, delay });
  const g = nd.animate(kfs, { duration: dur || 900, delay, fill: 'both', easing: 'ease-in' }); g.addEventListener('finish', () => nd.remove()); g.addEventListener('cancel', () => nd.remove()); track(g);
  burstAt(rect, { n: 26, color: col, speed: 2.2, g: -.05, life: 44, size: 2.6, dir: Math.PI * 1.5, spread: 3.4 }, delay + 200); EFX.impact(rect.left + rect.width / 2, rect.top + rect.height / 2, col, { delay: delay + 260, n: 10 });
  void rc; floatText('Banished', 'stun', rect, delay + 250);
}
function flyCard(defId, from, to, delay, o) { // Karte (oder Rueckseite) fliegt von from nach to, legt sich ab / schiebt sich unter das Deck
  o = o || {}; { const F = r3fx(); if (F) { F.fly({ defId, from, to, delay, dur: o.dur || 640, flip: o.flip, under: o.under }); return o.dur || 640; } }
  const nd = cardGhost(defId, from, o.size || 'hand'); const dur = o.dur || 640;
  const end = shrinkRect(to, o.fit || 1), mid = { left: (from.left + end.left) / 2, top: Math.min(from.top, end.top) - 30, width: (from.width + end.width) / 2, height: (from.height + end.height) / 2 };
  const rot = o.rot == null ? (Math.random() * 10 - 5) : o.rot;
  const kfs = [{ transform: nd._T(from, 1), opacity: 1, offset: 0 }, { transform: nd._T(mid, 1.12), opacity: 1, offset: .5 }, { transform: nd._T(end, 1, rot), opacity: o.fadeEnd === false ? 1 : 1, offset: .88 }, { transform: nd._T(end, o.under ? .9 : 1, rot), opacity: 0, offset: 1 }];
  const a = nd.animate(kfs, { duration: dur, delay, easing: EASE.out, fill: 'both' }); a.addEventListener('finish', () => nd.remove()); a.addEventListener('cancel', () => nd.remove()); track(a);
  if (o.flip) flipReveal(nd, delay, dur * .15, dur * .4);
  return dur;
}
function holdFor(ms, kt) { return Math.max(1500, Math.round(ms * Math.max(.6, kt || 1))); }   // Aufdecken: mind. 1,5 s, 2,4-3 s bei normalem Tempo
function revealReason(ev) { const o = ev.sourceId != null && S.loc[ev.sourceId] && S.loc[ev.sourceId].card; const nm = o && o.defId ? ci(o.defId).name : (ev.sourceName || ''); return nm; }
function revealFx(ev, delay, hold) { // Aufgedeckte Karten gross in der Mitte, fuer beide sichtbar
  const cards = (ev.cards || []).filter(c => c && c.defId).slice(0, 6); if (!cards.length) return 0;
  const tb = S.el.table.getBoundingClientRect(), cy = tb.top + tb.height * 0.45, n = cards.length;
  const w = clamp(Math.min(window.innerHeight * 0.36, (tb.width * 0.8) / (n * 1.1) / 1.0), 90, 260), hh = w * 1.396, gap = w * 0.12, total = n * w + (n - 1) * gap;
  const who = ev.player === S.view.me ? 'You reveal' : pn(ev.player) + ' reveals';
  const src = revealReason(ev), mine0 = ev.player === S.view.me;
  const what = ev.from === 'hand' ? (mine0 ? ' your hand' : ' their hand') : (n === 1 ? ' the top card of ' : ' the top ' + n + ' cards of ') + (mine0 ? 'your deck' : 'their deck');
  const lab = (src ? src + ': ' : '') + who + what;
  if (S.revStay !== false) { const tt = setTimeout(() => { try { revealStay(lab, cards); } catch (e) { /* ignore */ } }, delay); (S.rvT = S.rvT || []).push(tt); sfx('hand', delay + 300, { pan: 0 }); return 700; }
  const dur = 520 + hold + 360;
  cards.forEach((c, i) => {
    const nd = cardEl({ defId: c.defId, id: null }, { size: 'show', noId: true, defOnly: true }); nd.classList.add('ghost'); nd.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:85;pointer-events:none;--cw:' + w + 'px'; S.el.fx.appendChild(nd);
    const x = tb.left + tb.width / 2 - total / 2 + i * (w + gap) + w / 2, W = nd.offsetWidth || w, H = nd.offsetHeight || hh;
    const T = (px, py, sc) => 'translate(' + (px - W / 2) + 'px,' + (py - H / 2) + 'px) scale(' + sc + ')';
    const from = ev.from === 'hand' ? (ev.player === S.view.me ? handRect() : oppHandRect(ev.player)) : zoneRectOf('deck', ev.player, null, null);
    const fx = from ? from.left + from.width / 2 : x, fy = from ? from.top + from.height / 2 : cy;
    flipReveal(nd, delay + i * 120, 380, 420);
    const a = nd.animate([{ transform: T(fx, fy, .25), opacity: 0, offset: 0 }, { transform: T(x, cy, 1), opacity: 1, offset: 360 / dur }, { transform: T(x, cy, 1.04), opacity: 1, offset: (360 + hold) / dur }, { transform: T(x, cy + 30, .8), opacity: 0, offset: 1 }], { duration: dur, delay: delay + i * 120, fill: 'both', easing: EASE.out });
    a.addEventListener('finish', () => nd.remove()); a.addEventListener('cancel', () => nd.remove()); track(a);
  });
  const pl = h('div', { class: 'reveal-plate' }, kindIcon('draw', 18), h('span', null, lab + ' – ' + cards.map(c => c.name || ci(c.defId).name).join(', ')));
  pl.style.left = (tb.left + tb.width / 2) + 'px'; pl.style.top = (cy - hh / 2 - 44) + 'px'; S.el.fx.appendChild(pl);
  const pa = pl.animate([{ opacity: 0, transform: 'translate(-50%,-6px)', offset: 0 }, { opacity: 1, transform: 'translate(-50%,0)', offset: .15 }, { opacity: 1, transform: 'translate(-50%,0)', offset: .85 }, { opacity: 0, transform: 'translate(-50%,0)', offset: 1 }], { duration: dur, delay, fill: 'both' });
  pa.addEventListener('finish', () => pl.remove()); pa.addEventListener('cancel', () => pl.remove()); track(pa);
  sfx('hand', delay + 300, { pan: 0 });
  return dur;
}
// --- Reveal -> count -> result (e.g. Teemo, Strategist): cards flip one by one, every counting card pops "+1" which flies into a running total at the source, then the total is fired at the target
const RC = { intro: 520, step: 470, flip: 280, pop: 300, fly: 340, hold: 450, shot: 420, out: 750 };
function revealCountPlan(n, s) { const last = RC.intro + Math.max(0, n - 1) * RC.step, sum = last + RC.flip + RC.pop + RC.fly + 60; const shot = sum + RC.hold; return { s, sum: sum * s, shot: shot * s, hit: (shot + RC.shot) * s, dur: (shot + RC.shot + RC.out) * s }; }
function rcTimer(fn, ms) { (S.rcT = S.rcT || []).push(setTimeout(fn, ms)); }
function revealCountSeq(ev, dmg, delay, P, srcRect, tgtRect) {
  const cards = (ev.cards || []).filter(c => c && c.defId), n = cards.length; if (!n) return;
  const cnt = ev.count, hit = new Set(cnt.ids || []), per = cnt.per || 1, s = P.s;
  const tb = S.el.table.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const cw = Math.round(clamp(Math.min(H * .2, tb.width * .7 / (n * 1.14)), 62, 165)), ch = cw * 1.396, gap = cw * .14, row = n * cw + (n - 1) * gap;
  const cx = tb.left + tb.width / 2, cy = tb.top + tb.height * .42;
  const src = srcRect && srcRect.width ? srcRect : { left: cx - 30, top: cy + ch / 2 + 20, width: 60, height: 60 };
  const bs = clamp(H * .09, 44, 74);
  let bx = src.left + src.width / 2, by = src.top - bs * .35;
  if (by - bs / 2 < 4 || (by + bs / 2 > cy - ch / 2 && by - bs / 2 < cy + ch / 2 && bx + bs / 2 > cx - row / 2 && bx - bs / 2 < cx + row / 2)) { by = src.top + src.height + bs * .3; if (by - bs / 2 < cy + ch / 2 && by + bs / 2 > cy - ch / 2) by = cy + ch / 2 + bs * .75; }
  bx = clamp(bx, bs, W - bs); by = clamp(by, bs / 2 + 4, H - bs / 2 - 4);
  const layer = S.el.fx, anim = (el, kf, o) => track(el.animate(kf, Object.assign({ fill: 'both', easing: EASE.out }, o)));
  const gone = (el, at) => { const a = anim(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 * s, delay: delay + at, fill: 'forwards', composite: 'replace' }); a.addEventListener('finish', () => el.remove()); };
  const srcName = revealReason(ev), label = cnt.label || 'match';
  const plate = h('div', { class: 'ghost rc-plate', 'data-rc': 'plate' }, (srcName ? srcName + ': ' : '') + '+' + per + ' for every ' + label + ' card');
  plate.style.left = cx + 'px'; plate.style.top = Math.max(4, cy - ch / 2 - 40) + 'px'; layer.appendChild(plate);
  anim(plate, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 * s, delay }); gone(plate, P.shot - 100 * s);
  const num = h('b', null, '0'), badge = h('div', { class: 'ghost rc-total', 'data-rc': 'total', 'data-n': '0' }, num, h('small', null, label));
  badge.style.cssText = 'left:' + (bx - bs / 2) + 'px;top:' + (by - bs / 2) + 'px;width:' + bs + 'px;height:' + bs + 'px'; layer.appendChild(badge);
  anim(badge, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.15)', offset: .7 }, { opacity: 1, transform: 'scale(1)' }], { duration: 320 * s, delay });
  const from = zoneRectOf('deck', ev.player, null, null); let total = 0;
  cards.forEach((c, i) => {
    const x = cx - row / 2 + i * (cw + gap), y = cy - ch / 2, counts = hit.has(c.id);
    const face = cardEl({ defId: c.defId, id: null }, { size: 'show', noId: true, defOnly: true }); face.style.cssText += ';--cw:' + cw + 'px;margin:0';
    const back = h('i', { class: 'rc-back' }), nd = h('div', { class: 'ghost rc-card' + (counts ? ' counts' : ''), 'data-rc': 'card', 'data-def-id': c.defId, 'data-counts': counts ? '1' : '0' }, face, back);
    nd.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + cw + 'px;height:' + ch + 'px'; layer.appendChild(nd);
    const fx = from ? from.left + from.width / 2 - (x + cw / 2) : 0, fy = from ? from.top + from.height / 2 - (y + ch / 2) : 60;
    anim(nd, [{ opacity: 0, transform: 'translate(' + fx + 'px,' + fy + 'px) scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 320 * s, delay: delay + i * 60 * s });
    const F = (RC.intro + i * RC.step) * s;
    anim(nd, [{ scale: '1 1' }, { scale: '0 1.08', offset: .5 }, { scale: '1 1' }], { duration: RC.flip * s, delay: delay + F, fill: 'none', easing: 'ease-in-out' });
    anim(back, [{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay: delay + F + RC.flip * s / 2, fill: 'forwards' });
    rcTimer(() => { nd.classList.add('face'); sfx('hand', 0, { pan: 0 }); }, delay + F + RC.flip * s / 2);
    rcTimer(() => { nd.classList.add(counts ? 'lit' : 'dud'); }, delay + F + RC.flip * s);
    if (counts) {
      const at = F + RC.flip * s, px = x + cw / 2, py = y + ch * .38, one = h('div', { class: 'ghost rc-one', 'data-rc': 'one' }, '+' + per);
      one.style.cssText = 'left:' + px + 'px;top:' + py + 'px'; layer.appendChild(one);
      const T = (dx, dy, k) => 'translate(-50%,-50%) translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')', tot = (RC.pop + RC.fly) * s;
      const a = anim(one, [{ opacity: 0, transform: T(0, 0, .2) }, { opacity: 1, transform: T(0, -6, 1.45), offset: .2 }, { opacity: 1, transform: T(0, -10, 1.1), offset: RC.pop / (RC.pop + RC.fly) }, { opacity: 1, transform: T(bx - px, by - py, .6) }], { duration: tot, delay: delay + at, easing: 'cubic-bezier(.5,0,.6,1)' });
      a.addEventListener('finish', () => one.remove()); a.addEventListener('cancel', () => one.remove());
      rcTimer(() => { total += per; num.textContent = String(total); badge.setAttribute('data-n', String(total)); anim(badge, [{ scale: '1.35' }, { scale: '1' }], { duration: 300 * s, fill: 'none' }); sfx('trigger', 0, {}); }, delay + at + tot);
    }
    gone(nd, P.sum + 250 * s);
  });
  const amount = dmg ? dmg.amount : 0;
  rcTimer(() => {
    if (amount && total && amount !== total) { num.textContent = String(amount); badge.setAttribute('data-n', String(amount)); badge.classList.add('bonus'); }
    if (!total && !amount) badge.classList.add('zero');
    anim(badge, [{ scale: '1' }, { scale: '1.5' }, { scale: '1.15' }], { duration: 400 * s, fill: 'forwards' });
  }, delay + P.sum);
  if (amount && tgtRect && tgtRect.width) {
    const to = ctr(tgtRect), col = [255, 90, 77];
    const orb = h('div', { class: 'ghost rc-orb', 'data-rc': 'shot' }, String(amount)); layer.appendChild(orb);
    const T = (x, y, k) => 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) scale(' + k + ')';
    const a = anim(orb, [{ opacity: 0, transform: T(bx, by, .6) }, { opacity: 1, transform: T(bx, by - 8, 1.25), offset: .15 }, { opacity: 1, transform: T(to.x, to.y, 1) }], { duration: RC.shot * s, delay: delay + P.shot, easing: 'cubic-bezier(.55,0,.8,.6)' });
    a.addEventListener('finish', () => orb.remove()); a.addEventListener('cancel', () => orb.remove());
    EFX.projectile({ x: bx, y: by }, to, col, { delay: delay + P.shot, dur: RC.shot * s, size: 10 });
    floatText('-' + amount, 'dmg', tgtRect, delay + P.hit, true); sfx('damage', delay + P.hit, { pan: panX(tgtRect), intensity: dmgIntensity(amount) });
    burstAt(tgtRect, { n: 18, color: col, speed: 4, g: .1, life: 28, size: 2.6 }, delay + P.hit); EFX.impact(to.x, to.y, col, { delay: delay + P.hit, big: amount >= 3 });
  }
  gone(badge, P.hit + 250 * s);
}
function lookFx(ev, delay, hold) { // Gegner (oder du) sieht sich Karten an: Kartenruecken fliegen aus dem Deck, faechern sich in der Mitte auf, wackeln, gehen zurueck
  const n = clamp(ev.count != null ? ev.count : ev.n != null ? ev.n : (ev.cards || ev.targetIds || []).length || 1, 1, 8);
  const mine = ev.player === S.view.me, tb = S.el.table.getBoundingClientRect(), cy = tb.top + tb.height * 0.42;
  const w = clamp(window.innerHeight * 0.14, 60, 120), hh = w * 1.396, gap = w * 0.16, total = n * w + (n - 1) * gap, dur = 520 + hold + 380;
  const src = ev.from === 'hand' ? (mine ? handRect() : oppHandRect(ev.player)) : zoneRectOf('deck', ev.player, null, null);
  const fx0 = src ? src.left + src.width / 2 : tb.left + tb.width / 2, fy0 = src ? src.top + src.height / 2 : cy;
  for (let i = 0; i < n; i++) {
    const nd = backEl('show'); nd.classList.add('ghost'); nd.style.cssText += ';position:fixed;left:0;top:0;margin:0;z-index:85;pointer-events:none;--cw:' + w + 'px'; S.el.fx.appendChild(nd);
    const x = tb.left + tb.width / 2 - total / 2 + i * (w + gap) + w / 2, W = nd.offsetWidth || w, H = nd.offsetHeight || hh, rot = (i - (n - 1) / 2) * 4;
    const T = (px, py, sc, r) => 'translate(' + (px - W / 2) + 'px,' + (py - H / 2) + 'px) rotate(' + r + 'deg) scale(' + sc + ')';
    const a = nd.animate([{ transform: T(fx0, fy0, .3, 0), opacity: 0, offset: 0 }, { transform: T(x, cy, 1, rot), opacity: 1, offset: 380 / dur }, { transform: T(x, cy - 6, 1.05, rot * 1.3), opacity: 1, offset: .55 }, { transform: T(x, cy, 1.03, rot), opacity: 1, offset: (380 + hold) / dur }, { transform: T(fx0, fy0, .3, 0), opacity: 0, offset: 1 }], { duration: dur, delay: delay + i * 90, fill: 'both', easing: EASE.out });
    a.addEventListener('finish', () => nd.remove()); a.addEventListener('cancel', () => nd.remove()); track(a);
  }
  const lsrc = revealReason(ev);
  const pl = h('div', { class: 'reveal-plate look' }, kindIcon('draw', 18), h('span', null, (lsrc ? lsrc + ': ' : '') + (mine ? 'You look at ' : pn(ev.player) + ' looks at ') + n + (n === 1 ? ' card' : ' cards') + (ev.from === 'hand' ? ' (hand)' : ev.from === 'trash' ? ' (trash)' : '')));
  pl.style.left = (tb.left + tb.width / 2) + 'px'; pl.style.top = (cy - hh / 2 - 40) + 'px'; S.el.fx.appendChild(pl);
  const pa = pl.animate([{ opacity: 0, transform: 'translate(-50%,-6px)', offset: 0 }, { opacity: 1, transform: 'translate(-50%,0)', offset: .15 }, { opacity: 1, transform: 'translate(-50%,0)', offset: .85 }, { opacity: 0, transform: 'translate(-50%,0)', offset: 1 }], { duration: dur, delay, fill: 'both' });
  pa.addEventListener('finish', () => pl.remove()); pa.addEventListener('cancel', () => pl.remove()); track(pa);
  sfx('hand', delay + 250, { pan: 0 }); return dur;
}
function fxFlags(pv, v, PL) { // sichtbare Ereignisse grob einordnen (auch ohne Animationen, fuer die Anzeigezeit)
  const f = { major: false, minor: false, combat: false };
  const NL = S.loc;
  Object.keys(NL).forEach(id => { const n = NL[id], p = PL[id]; if (!p || n.zone === 'bfpanel') return;
    if (p.zone !== n.zone && ((p.zone === 'hand' && n.zone !== 'deck') || (isBoardZone(p.zone) && n.zone !== p.zone))) f.major = true;
    else if (p.zone !== n.zone && (n.zone === 'runes' || n.zone === 'hand')) f.minor = true;
    else if (p.zone === n.zone && n.card && p.card && ((n.card.damage || 0) !== (p.card.damage || 0))) f.major = true; });
  if ((pv.chain || []).length !== (v.chain || []).length) f.major = true;
  if (pv.turn !== v.turn || pv.active !== v.active || pv.phase !== v.phase) f.minor = true;
  v.players.forEach((p, i) => { if (p.points !== pv.players[i].points) f.minor = true; });
  if (v.showdown && v.showdown.combat) f.combat = true;
  return f;
}
// ---- Overlay-Orchestrator: Elemente der Buehnenmitte (Showcase, Aufdecken, Banner, Captions) laufen nacheinander; fliegende Karten kreuzen keinen offenen Showcase
function stageRoom() { // nutzbare Hoehe der Buehnenmitte: zwischen Kopfzeile und Handkarten
  const t = S.el.table.getBoundingClientRect(), hd = S.el.header ? S.el.header.getBoundingClientRect().bottom : 0, hm = S.root.querySelector('.hand-me'), hr = hm && hm.getBoundingClientRect();
  const top = Math.max(hd + 4, 0), bot = Math.min(hr && hr.height > 10 && hr.top > top + 120 ? hr.top - 34 : window.innerHeight * 0.84, window.innerHeight - 6), cy = t.top + t.height * 0.45;
  return { top, bottom: bot, cy, height: Math.max(100, Math.min(2 * (bot - 34 - cy), 2 * (cy - top - 6))) };
}
function stageWins() { const now = performance.now(); S.stageAbs = (S.stageAbs || []).filter(w => w[1] > now); return S.stageAbs; }
function stageFreeAt(wins, t, dur) { for (let k = 0; k < 24; k++) { const w = wins.find(x => t < x[1] && t + dur > x[0]); if (!w) break; t = w[1]; } return t; }
function stageHit(r0, r1) { const wn = stageWins(), sr = S.stageRect; if (!sr || !wn.some(w => w[0] <= performance.now() + 300)) return false; return [r0, r1].some(r => r && r.left < sr.left + sr.width && r.left + r.width > sr.left && r.top < sr.top + sr.height && r.top + r.height > sr.top); }
function stageSweep(steps) {
  const now = performance.now(), wins = stageWins().map(w => [w[0] - now, w[1] - now]), main = steps.filter(s => !s.float);
  let shift = 0;
  main.forEach(s => {
    s.delay += shift;
    if (s.stage > 0) { const d = stageFreeAt(wins, s.delay, s.stage); shift += d - s.delay; s.delay = d; wins.push([d, d + s.stage + 80]); }
    else if (s.fly > 0) { const d = stageFreeAt(wins, s.delay, s.fly); shift += d - s.delay; s.delay = d; }
  });
  steps.filter(s => s.float).forEach(s => { const d = stageFreeAt(wins, Math.max(s.min || 0, 0), s.float); s.delay = d; wins.push([d, d + s.float + 60]); });
  S.stageAbs = wins.filter(w => w[1] > 0).map(w => [w[0] + now, w[1] + now]);
  let end = 0; main.forEach(s => { end = Math.max(end, s.delay + (s.stage || s.fly || 0)); });
  return { shift: Math.round(shift), end: Math.round(end) };
}
let FXS = null;
const fxs = () => FXS || (FXS = RB.FxStory.create({ r3: r3fx, S, h, EFX, sfx, floatText, hitFx, burstAt, ci, track, defRgb, domOf, panX, dmgIntensity, kk, fxFull }));
// what the story module may look at for one view change (old + new positions, never changes anything)
function storyCtx(pv, v, snap, cur, evNew, opp) {
  const rectOf = id => { if (id == null) return null; const el = cur[id]; const r = el ? el.getBoundingClientRect() : (snap.rect[id] || null); return r && r.width ? r : null; };
  const NL = S.loc;
  return {
    cur, rectOf, me: v.me, speed: fxs().speed(opp), stage: () => centerRect(70, 98),
    defOf: id => (id != null && NL[id] && NL[id].card && NL[id].card.defId) || null,
    lethal: id => !!(snap.rect[id] && (!NL[id] || !isBoardZone(NL[id].zone)) && evNew.some(e => e.type === 'death' && (e.targetIds || []).indexOf(id) >= 0)),
    wasThere: id => !!snap.rect[id],
    pile: (zone, p) => zoneRectOf(zone, p, null, null),
    bfRect: id => { const n = S.root.querySelector('.bf[data-bf="' + id + '"]'); return (n && n.getBoundingClientRect()) || centerRect(300, 200); },
    mightSource: (e, n) => { const might = id => { const c = (pv.computed && pv.computed[id]) || (v.computed && v.computed[id]); return c ? c.might : null; }, tid = (e.targetIds || [])[0];
      if (e.sourceId !== tid && might(e.sourceId) === n) return e.sourceId;
      const it = (pv.chain || []).find(i => i.cardId === e.sourceId); return ((it && it.targets) || []).concat(evNew.filter(x => x.type === 'damage' && x.sourceId === e.sourceId).map(x => x.targetIds[0])).find(id => id !== tid && might(id) === n) || null; }
  };
}
function runFx(pv, v, snap, PL, prevLogN, opp) {
  const info = fxFlags(pv, v, PL); info.ms = 0;
  if (!snap || pv.me !== v.me || !pv.players || !S.el.fx) return info;
  if (!S.fxOn) {   // reduced motion: numbers only, nothing moves
    try { const evs = (v.events || []).filter(e => e.n > (S.evFrom || 0)), cur = {};
      S.root.querySelectorAll('[data-fx]').forEach(n => { if (!n.closest('.modal-back')) cur[n.getAttribute('data-fx')] = n; });
      const c = storyCtx(pv, v, snap, cur, evs, opp), ct = evs.find(e => e.type === 'combatTotals');
      const dm = fxs().planDamage(evs.filter(e => e.type === 'damage'), c); if (dm) dm.play(0);
      const st = fxs().planStats(evs.filter(e => e.type === 'statChange'), c); if (st) st.play(0);
      if (ct) fxs().planTally(ct, c).play(0, 500, 500);
    } catch (e) { S.fxErr = e; }
    return info;
  }
  const backlog = S.vq.length > 3 ? .45 : S.vq.length > 1 ? .7 : 1;   // queue piles up: every beat gets shorter
  const kt = opp ? kk() : 1, OW = ms => Math.round(ms * (opp ? clamp(kt, .6, 1.4) : 1) * backlog);
  const NL = S.loc, cur = {};
  S.root.querySelectorAll('[data-fx]').forEach(n => { if (!n.closest('.modal-back')) cur[n.getAttribute('data-fx')] = n; });   // Modal-Karten (Assign/Pile) teilen die Karten-id: nie als Flugziel
  const steps = [], flips = {}, rots = [];
  const step = (w, fn, prio, o) => { const s = Object.assign({ w, fn, delay: 0, prio: prio == null ? 1 : prio }, o || null); steps.push(s); return s; };   // o: { stage: ms } Mitte der Buehne (exklusiv), { fly: ms } fliegende Karte, { float: ms, min } Banner
  const pileRect = (pk, o) => { const n = S.root.querySelector('[data-pk="' + pk + '"][data-owner="' + o + '"]'); return n ? n.getBoundingClientRect() : null; };
  const ff = S.flipFrom || {};
  const seenFloat = {}; let nFloat = 0;
  const fl = (id, el, text, cls, good, col) => { if (nFloat++ > 8) return; step(OW(90), d => { const r = (el && el.getBoundingClientRect()) || null; if (r) { floatText(text, cls, r, d); hitFx(el, d, good); if (cls === 'dmg') { sfx('damage', d, { pan: panX(r), intensity: dmgIntensity(parseInt(String(text).replace(/\D/g, ''), 10)) }); burstAt(r, { n: 12, color: [255, 150, 70], speed: 3.6, g: .1, life: 24, size: 2.2 }, d); EFX.impact(r.left + r.width / 2, r.top + r.height / 2, [255, 150, 70], { delay: d, n: 10 }); } else if (cls === 'heal') { sfx('rune', d); EFX.rise(r, col || [120, 255, 170], { delay: d }); } } }, 0); };
  const evNew = (v.events || []).filter(e => e.n > (S.evFrom || 0));   // Engine-Ereignisse seit dem letzten View (falls vorhanden)
  const hasZone = evNew.some(e => e.type === 'zone');
  const evSrc = tid => { const ev = evNew.find(e => e.type === 'damage' && (e.targetIds || []).indexOf(tid) >= 0); if (!ev) return null; const ids = (ev.sourceIds && ev.sourceIds.length ? ev.sourceIds : [ev.sourceId]).filter(Boolean); for (const k of ids) if (cur[k] && cur[k] !== cur[tid]) return cur[k]; return null; };
  const psd0 = pv.showdown, sd0 = v.showdown;
  const combatRes = psd0 && psd0.combat && (!sd0 || !sd0.combat || sd0.bf !== psd0.bf) ? psd0.bf : null;   // Kampf wird in diesem View aufgeloest
  const combatEv = {}; if (combatRes) evNew.filter(e => e.type === 'damage' && e.from === 'combat').forEach(e => (e.targetIds || []).forEach(t => { const c = combatEv[t] = combatEv[t] || { amount: 0, src: [] }; c.amount += e.amount || 0; (e.sourceIds && e.sourceIds.length ? e.sourceIds : [e.sourceId]).filter(Boolean).forEach(x => { if (c.src.indexOf(x) < 0) c.src.push(x); }); }));
  const combatDead = [];
  let fight = null; const SETTLE = 760;   // ms from the death step until the shards are gone
  const sctx = storyCtx(pv, v, snap, cur, evNew, opp);
  const rcSrc = {}; evNew.filter(e => e.type === 'reveal' && e.count).forEach(e => { rcSrc[e.sourceId] = 1; });   // reveal -> count tells that damage itself
  const storyDmg = evNew.filter(e => e.type === 'damage' && e.from !== 'combat' && !rcSrc[e.sourceId]);
  const statEvs = evNew.filter(e => e.type === 'statChange' && e.delta);
  const evDmg = {}; storyDmg.forEach(e => (e.targetIds || []).forEach(t => { evDmg[t] = 1; }));
  const evStat = {}; statEvs.forEach(e => { evStat[e.cardId] = 1; });
  const deathAt = {}; let storyMs = 0;
  const dmgs = [], resolved = [], projCap = { n: opp && S.vq.length > 2 ? 0 : 4 };
  const SH = { fly: opp ? 380 : MT.base, hold: opp ? Math.max(1300, Math.round(2300 * kt)) : 380 }, SH0 = SH;   // Gegnerkarte: ca. 2,5 s bei normalem Tempo
  const swd = clamp(window.innerHeight * 0.27, 110, 230), cr = centerRect(swd, swd * 1.396);
  const tEl = t => S.root.querySelector('.card[data-card-id="' + t + '"]') || S.root.querySelector('.bf[data-target-id="' + t + '"] .bfc') || S.root.querySelector('.bf[data-target-id="' + t + '"]');

  Object.keys(NL).forEach(id => {
    const n = NL[id]; if (n.zone === 'bfpanel') return;
    const p = PL[id], el = cur[id];
    if (!p) {
      if (isBoardZone(n.zone) && el) {
        const isG = isGearCard(n.card), gname = n.card.defId ? ci(n.card.defId).name : '';
        flips[id] = { pop: true, step: step(isG ? OW(560) : OW(200), isG ? (d => { slamFx(el, d + 60, null); el.classList.add('glint'); setTimeout(() => el.classList.remove('glint'), 2200); sfx('unit', d + 90, { pan: panOf(el) }); const who = n.pi === v.me ? 'You get' : pn(n.pi) + ' gets'; caption(who + ' ' + gname, d, 'play', 1500); const rr = el.getBoundingClientRect(); if (rr.width) { floatText('+ ' + gname, 'buff', rr, d + 120, true); burstAt(rr, { n: 14, color: /gold/i.test(gname) ? [255, 214, 90] : [180, 205, 255], speed: 2.6, g: .02, life: 34, size: 2.6 }, d + 100); } if (n.pi !== v.me) pushLast(n.card.defId, pn(n.pi) + ' gets ' + gname); }) : null, 1) };
      }
      return;
    }
    const pz = p.zone, nz = n.zone;
    if (pz !== nz || p.pi !== n.pi) {
      if (combatRes && pz === combatRes && (nz === 'trash' || nz === 'banished') && snap.el[id] && snap.rect[id]) { combatDead.push({ id, node: snap.el[id], from: snap.rect[id], to: pileRect('trash', n.pi), defId: n.card.defId, pi: p.pi }); return; }
      if (pz === 'deck' && nz === 'hand') { const from = pileRect('deck', n.pi); if (el && from) flips[id] = { arrive: true, from, step: step(OW(170), d => { sfx('draw', d + 120, { pan: panX(from) }); }, 3), reveal: n.pi === v.me, backFrom: true, backSize: 'hand', dur: 360 }; }
      else if (pz === 'runeDeck' && nz === 'runes') { const from = pileRect('runeDeck', n.pi); if (el && from) flips[id] = { from, step: step(OW(150), d => { sfx('rune_channel', d + 160, { pan: panOf(el) }); burstAt(el.getBoundingClientRect(), { n: 6, color: [255, 220, 120], speed: 1.8, g: 0, life: 22, size: 2 }, d + 200); }, 3), reveal: true, backFrom: true, backSize: 'rune', dur: 340 }; }
      else if (pz === 'hand' && nz === 'hidden') {
        const from = ff[id] || snap.rect[id]; if (el && from) flips[id] = { from, step: step(OW(320), d => sfx('hide', d + 200), 1), dur: 460 };
      }
      else if ((pz === 'hand' || pz === 'championZone' || pz === 'hidden') && isBoardZone(nz)) {
        const from = ff[id] || snap.rect[id]; const nm = ci(n.card.defId).name;
        if (el && from && opp && n.pi !== v.me) {
          const SH = howNotable(howFor(id, 'play')) ? { fly: SH0.fly, hold: SH0.hold + Math.round(900 * Math.max(.5, kt)) } : SH0;
          const s = step(SH.fly + SH.hold + 420, d => { showcase(n.card, from, d, Object.assign({ flip: pz === 'hidden' || !p.card.defId, land: el }, SH)); caption(pn(n.pi) + ' plays ' + nm, d, 'play', SH.fly + SH.hold + 500, S.stageRect); sfx('unit', d + SH.fly + SH.hold + 380, { pan: panOf(el), domain: domOf(n.card.defId) }); slamFx(el, d + SH.fly + SH.hold + 400, null); }, 1, { stage: SH.fly + SH.hold + 400 });
          flips[id] = { skip: true };
          pushLast(n.card.defId, pn(n.pi) + ' plays ' + nm + (nz === 'base' ? ' (base)' : ' to ' + bfName(nz)));
        } else if (el && from) flips[id] = { from, step: step(OW(300), d => { sfx('unit', d + 330, { pan: panOf(el), domain: domOf(n.card.defId) }); slamFx(el, d + 340, null); }, 1), reveal: !p.card.defId, dur: 420 };
      }
      else if (isBoardZone(pz) && isBoardZone(nz)) {
        const from = ff[id] || snap.rect[id];
        if (el && from) {
          const dur = opp ? Math.max(420, Math.round(750 * kt)) : 380;
          const s = step(opp ? dur + 250 : 240, d => { sfx('move', d + 40, { pan: panOf(el) }); if (opp) pulseLane(nz, d + dur * .6); const tr = el.getBoundingClientRect(); if (tr.width) EFX.trail(ctr(from), ctr(tr), [92, 184, 255], { delay: d, dur: Math.max(260, dur * .9) }); }, 1); flips[id] = { from, step: s, dur };
          if (opp && n.card.controller !== v.me) { pushLast(n.card.defId, pn(n.card.controller) + ' moves ' + ci(n.card.defId).name + ' → ' + (nz === 'base' ? 'Base' : bfName(nz))); }
        }
      }
      else if (isBoardZone(pz) && (nz === 'trash' || nz === 'banished' || nz === 'hand' || nz === 'deck') && !(hasZone && nz !== 'trash')) {
        const node = snap.el[id], from = snap.rect[id], to = pileRect(nz === 'deck' ? 'deck' : 'trash', n.pi);
        if (node && from) step(OW(300), d0 => {
          const d = Math.max(d0, deathAt[id] || 0);   // never die before the hit has landed
          if (nz === 'trash' && evNew.some(e => e.type === 'death' && (e.targetIds || []).indexOf(id) >= 0)) fxs().slash(from, d);
          { const F = r3fx(); if (F) { if (nz === 'trash' && evNew.some(e => e.type === 'death' && (e.targetIds || []).indexOf(id) >= 0)) { F.die(id, d, n.card.defId); floatText('✖', 'death', from, d + 200); sfx('death', d + 260, { pan: panX(from) }); } else F.toPile(id, nz === 'deck' ? 'deck' : 'trash', n.pi, d, 520); return; } }
          const g = ghostOf(node, from), fc = ctr(from), tc = to ? ctr(to) : { x: fc.x, y: fc.y + 60 };
          const crumble = nz === 'trash' && EFX.on() && fxFull();
          const kfs = crumble ? [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'translate(0,0) rotate(-3deg)', opacity: 1, offset: .22 },
            { transform: 'translate(0,14px) scale(.92,.62) rotate(-5deg)', opacity: 0, offset: .55 }, { transform: 'translate(0,16px) scale(.9,.55)', opacity: 0, offset: 1 }] :
            [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'translate(0,0) rotate(-3deg)', opacity: 1, offset: .35 },
              { transform: 'translate(' + (tc.x - fc.x) + 'px,' + (tc.y - fc.y) + 'px) scale(.4) rotate(12deg)', opacity: 0, offset: 1 }];
          shadeOn(g, 'dead', [{ opacity: 0, offset: 0 }, { opacity: 1, offset: .25 }, { opacity: 1, offset: 1 }], { duration: 780, delay: d });
          animGhost(g, kfs, { duration: 780, delay: d });
          if (crumble) { EFX.shatter(from, defRgb(n.card.defId), { delay: d + 110 }); if (to) EFX.projectile(ctr(from), ctr(to), [170, 176, 196], { delay: d + 420, dur: 480, size: 5, arc: .1 }); }
          floatText('✖', 'death', from, d); sfx('death', d + 120, { pan: panX(from) }); burstAt(from, { n: 16, color: [190, 190, 200], speed: 2.6, g: .08, life: 36, size: 2.6 }, d + 150);
        }, 2, { fly: 800 });
      }
      else if (pz === 'runes' && nz === 'runeDeck') {
        const node = snap.el[id], from = snap.rect[id], to = pileRect('runeDeck', n.pi);
        if (node && from && to) step(OW(120), d => { { const F = r3fx(); if (F) { F.toPile(id, 'runeDeck', n.pi, d, 460); return; } } const g = ghostOf(node, from), fc = ctr(from), tc = ctr(to);
          animGhost(g, [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'translate(' + (tc.x - fc.x) + 'px,' + (tc.y - fc.y) + 'px) scale(.8)', opacity: 0, offset: 1 }], { duration: 420, delay: d }); }, 3, { fly: 450 });
      }
      else if ((pz === 'hand' || pz === 'hidden') && nz === 'trash') {
        const node = snap.el[id], from = ff[id] || snap.rect[id], to = pileRect('trash', n.pi), isSpell = n.card.defId && typeKey(ci(n.card.defId).type) === 'spell';
        if (node && from) {
          if (isSpell) step(OW(900), d => { const nd = cardEl(n.card, { size: 'hand', noId: true, defOnly: true }); nd.classList.add('ghost'); S.el.fx.appendChild(nd); const hh = nd.offsetHeight, ww = nd.offsetWidth; nd.remove();
            castFx(nd, { left: from.left + from.width / 2 - ww / 2, top: from.top + from.height / 2 - hh / 2, width: ww, height: hh }, to, d, kt, { id, defId: n.card.defId }); sfx('spell', d + 380, { domain: domOf(n.card.defId) }); burstAt(centerRect(210, 293), { n: 18, color: [150, 200, 255], speed: 3, g: 0, life: 34, size: 2.4 }, d + 400); caption(pn(n.pi) + ' casts ' + ci(n.card.defId).name, d, 'play', null, S.stageRect); if (opp) pushLast(n.card.defId, pn(n.pi) + ' casts ' + ci(n.card.defId).name); }, 1, { stage: 700 + 800 * kt });
          else if (!hasZone) step(OW(200), d => { const g = ghostOf(node, from), fc = ctr(from), tc = to ? ctr(to) : fc;
            animGhost(g, [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'translate(' + (tc.x - fc.x) + 'px,' + (tc.y - fc.y) + 'px) scale(.4)', opacity: 0, offset: 1 }], { duration: 560, delay: d }); }, 2, { fly: 600 });
        }
      }
      return;
    }
    const pc = p.card, nc = n.card; if (!pc || !nc || !el) return;
    if (!!pc.exhausted !== !!nc.exhausted && (nz === 'runes' || isBoardZone(nz))) rots.push({ el, ex: !!nc.exhausted });
    const dd = (nc.damage || 0) - (pc.damage || 0);
    if (dd > 0 && isBoardZone(nz)) { seenFloat[id] = 1; if (!evDmg[id]) dmgs.push({ id, el, dd, zone: nz, pi: n.pi }); }
    else if (dd < 0 && isBoardZone(nz) && (nc.damage || 0) === 0) { seenFloat[id] = 1; const hd = -dd; step(OW(90), d => { const r = el.getBoundingClientRect(); if (r.width) { fxs().heal(r, hd, d); sfx('rune', d); } }, 0); }
    if (evStat[id]) seenFloat[id] = 1;
    if (!pc.buffed && nc.buffed && !evStat[id]) { seenFloat[id] = 1; fl(id, el, '+1', 'heal', true, [255, 210, 90]); }
    if (!pc.stunned && nc.stunned) { seenFloat[id] = 1; fl(id, el, 'Stunned', 'stun', false); }
    if (!seenFloat[id] && isBoardZone(nz)) {
      const a = pv.computed && pv.computed[id], b = v.computed && v.computed[id];
      if (a && b && a.might != null && b.might != null && a.might !== b.might) fl(id, el, (b.might > a.might ? '+' : '') + (b.might - a.might), b.might > a.might ? 'heal' : 'dmg', b.might > a.might);
    }
  });
  Object.keys(PL).forEach(id => {
    const p = PL[id]; if (NL[id] || !p || !isBoardZone(p.zone) || !p.card.token) return;
    const node = snap.el[id], from = snap.rect[id]; if (!node || !from) return;
    if (combatRes && p.zone === combatRes) { combatDead.push({ id, node, from, to: null, defId: p.card.defId, pi: p.pi }); return; }
    step(OW(150), d => { { const F = r3fx(); if (F) { F.die(id, d, p.card.defId); return; } } const g = ghostOf(node, from); animGhost(g, [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'scale(.3)', opacity: 0, offset: 1 }], { duration: 420, delay: d }); shadeOn(g, 'flash', [{ opacity: 0 }, { opacity: .8 }], { duration: 420, delay: d }); }, 2, { fly: 450 });
  });
  // Kampf wie in MTG Arena: Angreifer und Verteidiger stellen sich gegenueber und prallen aufeinander (Funken, Beben), Schadenszahlen und
  // Pfeile (wer wem wie viel) erscheinen an jeder Einheit, kurze Pause - erst dann zerfallen die Toten.
  function combatFx() {
    const bfn = S.root.querySelector('.bf[data-bf="' + combatRes + '"]'); const br = bfn && bfn.getBoundingClientRect();
    const ct = evNew.find(e => e.type === 'combatTotals' && e.to === combatRes), tp = ct && fxs().planTally(ct, sctx);
    const tally = tp ? step(OW(tp.dur), null, 1) : null; if (tally) tally.story = tp.dur;
    const clash = step(OW(400), null, 1), pause = step(OW(r3fx() && combatDead.length ? 380 : 40), null, 1.8), die = step(OW(300), null, 2);
    fight = { die };
    const dirOf = pi => pi === v.me ? -1 : 1;
    if (tally) tally.fn = d => {
      tp.play(d, Math.max(300, clash.delay - d), clash.delay + 200);
      // the fallen stay on the table (static copy) until the clash takes over
      combatDead.forEach(cd => { const g = ghostOf(cd.node, cd.from); animGhost(g, [{ opacity: 1 }, { opacity: 1 }], { duration: Math.max(1, clash.delay) }); });
      const alive = ct.sides.map(sd => ({ p: sd.player, n: sd.units.filter(u => NL[u.id] && isBoardZone(NL[u.id].zone)).length, t: sd.total }));
      const [a, b] = alive; if (a && b) tp.win(Math.max(d, clash.delay - 140), a.n && !b.n ? a.p : b.n && !a.n ? b.p : a.t === b.t ? -1 : a.t > b.t ? a.p : b.p);
    };
    clash.fn = d => {
      const cx = br ? br.left + br.width / 2 : window.innerWidth / 2, cy = br ? br.top + br.height / 2 : window.innerHeight / 2;
      const T = Math.max(620, die.delay - d + 280), up = (px, dir) => dir * px;
      const lungeKf = dir => [{ translate: '0 0', offset: 0 }, { translate: '0 ' + up(36, dir) + 'px', offset: 240 / T }, { translate: '0 ' + up(26, dir) + 'px', offset: 330 / T }, { translate: '0 ' + up(26, dir) + 'px', offset: (T - 240) / T }, { translate: '0 0', offset: 1 }];
      Object.keys(PL).forEach(id => { const pp = PL[id]; if (pp.zone !== combatRes || !pp.card || !pp.card.defId) return; const el = NL[id] && NL[id].zone === combatRes ? cur[id] : null; if (!el) return;
        const c = el.querySelector('.card') || el; if (c.animate) track(c.animate(lungeKf(dirOf(pp.pi)), { duration: T, delay: d, easing: EASE.out })); });
      combatDead.forEach(cd => { const g = ghostOf(cd.node, cd.from); const Y = up(36, dirOf(cd.pi)), Y2 = up(26, dirOf(cd.pi)), TT = Math.max(620, die.delay - d) + 420;
        animGhost(g, [{ transform: 'none', opacity: 1, offset: 0 }, { transform: 'translate(0,' + Y + 'px)', opacity: 1, offset: 240 / TT }, { transform: 'translate(0,' + Y2 + 'px)', opacity: 1, offset: 330 / TT },
          { transform: 'translate(0,' + Y2 + 'px)', opacity: 1, offset: Math.max(340, die.delay - d + 60) / TT }, { transform: 'translate(0,' + (Y2 + 10) + 'px) scale(.94) rotate(-4deg)', opacity: 0, offset: Math.min(.98, Math.max(600, die.delay - d + 380) / TT) }, { opacity: 0, offset: 1 }], { duration: TT, delay: d }); shadeOn(g, 'dead', [{ opacity: 0, offset: 0 }, { opacity: 0, offset: Math.max(340, die.delay - d + 60) / TT }, { opacity: 1, offset: Math.min(.98, Math.max(600, die.delay - d + 380) / TT) }, { opacity: 1, offset: 1 }], { duration: TT, delay: d }); });
      { const F = r3fx(); if (F) { Object.keys(PL).forEach(id => { const pp = PL[id]; if (pp.zone === combatRes && pp.card && pp.card.defId) F.lunge(id, dirOf(pp.pi) * .6, d, T); }); F.clash(br, d + 230); } }
      if (!r3fx()) EFX.impact(cx, cy, [255, 226, 160], { delay: d + 200, n: 34, big: true }); sfx('clash', d + 230, { pan: panX({ x: cx }), intensity: 0.8 });
      if (S.el.table && S.el.table.animate) track(S.el.table.animate([{ translate: '0 0' }, { translate: '0 5px', offset: .25 }, { translate: '0 -4px', offset: .5 }, { translate: '0 2px', offset: .75 }, { translate: '0 0' }], { duration: 320, delay: d + 240 }));
      scenePulse(combatRes, 'combat', d + 240);
      let k = 0; Object.keys(combatEv).forEach(tid => { const ce = combatEv[tid]; const rect = (cur[tid] && cur[tid].getBoundingClientRect()) || snap.rect[tid]; if (!rect || !ce.amount) return;
        const dl = d + 240 + (k++) * 40; ce.src.slice(0, 3).forEach(sid => { const sr = (cur[sid] && cur[sid].getBoundingClientRect()) || snap.rect[sid]; if (sr && sid !== tid) dmgArrow(sr, rect, '', dl - 120, MT.slow); });
        fxs().number(ce.amount, rect, dl, sctx.lethal(tid)); if (cur[tid]) hitFx(cur[tid], dl, false); if (!r3fx()) EFX.impact(ctrOf(rect).x, ctrOf(rect).y, [255, 170, 110], { delay: dl, n: 12 }); });
    };
    die.fn = d => {
      const F = r3fx();   // 3D: one shatter per fallen card (no second ✖ / burst on top); the survivors stand still until it is over
      if (F) { combatDead.forEach(cd => { F.die(cd.id, d + 40, cd.defId); sfx('death', d + 420, { pan: panX(cd.from) }); }); if (combatDead.length) F.hold(Object.keys(PL).filter(id => PL[id].zone === combatRes && NL[id] && NL[id].zone === combatRes), d + SETTLE); return; }
      combatDead.forEach(cd => { const r = { left: cd.from.left, top: cd.from.top + dirOf(cd.pi) * 26 + 6, width: cd.from.width, height: cd.from.height }; EFX.shatter(r, defRgb(cd.defId), { delay: d + 40 }); floatText('✖', 'death', r, d + 40); sfx('death', d + 80, { pan: panX(r) }); burstAt(r, { n: 14, color: [190, 190, 200], speed: 2.6, g: .08, life: 36, size: 2.6 }, d + 60); }); };
    if (!combatDead.length) { die.w = 0; pause.w = Math.min(pause.w, OW(300)); }
  }
  // Kette: neue Elemente gross zeigen, dann ins Panel; aufgeloeste Elemente gross aufleuchten
  const pids = {}, nids = {}; (pv.chain || []).forEach(i => { pids[i.id] = i; }); (v.chain || []).forEach(i => { nids[i.id] = i; });
  const showNewItem = (it, el) => {
    const org = originOf(it), opp2 = it.controller !== v.me, col = hexRgb(org.col);
    const mustAct = !!(v.decision && v.decision.kind === 'priority' && v.decision.player === v.me && !v.decision.waiting);   // the docked showcase takes over: do not linger over the board
    const more = it.kind !== 'trigger' && howNotable(howFor(it.cardId || it.originId, it.kind === 'ability' ? 'activate' : 'play')) ? Math.round(900 * Math.max(.5, kt)) : 0;   // mehr zu lesen
    const hold = opp2 ? (it.virtual ? Math.max(SH.hold, 1800) + more : mustAct ? Math.min(SH.hold, 500) : SH.hold + more) : 0;   // gleich im selben Lauf aufgeloest: trotzdem mind. 1,8 s lesbar
    const srcEl = org.type === 'hand' ? null : cur[it.originId || it.sourceId || it.cardId];
    let from = ff[it.cardId] || snap.rect[it.cardId] || (srcEl && srcEl.getBoundingClientRect()) || null;
    if (org.type === 'hand' && !from && opp2) from = oppHandRect(it.controller);
    const cap = captionFor(it);
    const s = step(SH.fly + hold + 360, d => {
      if (org.type === 'trigger') {            // Trigger: Quelle leuchtet, Lichtstrahl zur Plakette, Plakette mit Symbol je Art
        if (srcEl) { srcGlow(srcEl, d, col); const sr = srcEl.getBoundingClientRect(); if (sr.width) { beamFx(ctr(sr), ctr(cr), col, d, SH.fly + hold); EFX.trail(ctr(sr), ctr(cr), col, { delay: d, dur: SH.fly, w: 9 }); } }
        abilShow(it, from, d, { fly: SH.fly, hold, land: el }); sfx('trigger', d + SH.fly * .5, { pan: panOf(srcEl) });
      } else if (org.type === 'ability') {     // aktivierte Faehigkeit: Quelle pulsiert, Energiering, runde Plakette
        if (srcEl) { srcGlow(srcEl, d, col); const sr = srcEl.getBoundingClientRect(); if (sr.width) EFX.wave(sr, col, { delay: d }); }
        abilShow(it, from, d, { fly: SH.fly, hold, land: el }); sfx('chain', d + SH.fly * .4, { pan: panOf(srcEl) });
      } else {                                 // Karte aus der Hand: Rueckseite fliegt aus der Hand, dreht sich um, grosse Karte
        showcase({ defId: it.defId, id: it.cardId }, from, d, { item: it, land: el, fly: SH.fly, hold, flip: opp2 && (!snap.el[it.cardId] || !!(snap.el[it.cardId].classList.contains('back'))), label: { ico: 'hand', text: whoName(it.controller) + ' ' + playVerb(it) } });
        sfx('play', d + SH.fly, { pan: panX(from), domain: domOf(it.defId) });
      }
      caption(cap, d, org.type === 'hand' ? 'play' : org.type === 'trigger' ? 'trig' : 'abil', SH.fly + hold + 500, S.stageRect);
      (it.targets || []).forEach(t => fxArrow({ x: cr.left + cr.width / 2, y: cr.top + cr.height / 2 }, tEl(t), d + SH.fly, hold));
    }, 1, { stage: SH.fly + hold + 400 });
    flips['chain:' + it.id] = { skip: true };
    if (opp2) pushLast(it.defId, cap);
  };
  (v.chain || []).forEach(it => { if (pids[it.id]) return; const el = cur['chain:' + it.id]; if (!el) return; showNewItem(it, el); });
  // v13: Gegner-Zauber/-Faehigkeit, die im selben Engine-Lauf auf die Kette kam UND aufgeloest wurde (z. B. weil ich nichts erwidern kann und automatisch passe):
  // steht in keiner Kette, nur in den Ereignissen (chainAdd) -> trotzdem als Showcase "X plays Y" zeigen, danach "Y resolves" (eigener Schritt)
  if (opp) evNew.filter(e => e.type === 'chainAdd' && e.itemId && !pids[e.itemId] && !nids[e.itemId] && e.player !== v.me && e.defId && (S.fxOn !== false)).slice(0, 3).forEach(e => {
    const vit = { id: e.itemId, defId: e.defId, cardId: e.sourceId, controller: e.player, kind: e.from === 'trigger' || e.from === 'ability' ? e.from : 'spell', targets: (e.targetIds || []).slice(), origin: e.origin, originId: e.originId, text: e.text, virtual: true };
    showNewItem(vit, null);
    step(OW(900), d => { caption(ci(e.defId).name + ' resolves', d, 'effect', null, S.stageRect); sfx('chain_resolve', d + 200, { domain: domOf(e.defId) }); }, 1, { stage: 600 + 600 * kt });
    S.chRes = { outcome: 'resolved', name: ci(e.defId).name, text: 'Resolved with no response from you', until: Date.now() + 3600 };
  });
  (pv.chain || []).forEach(it => {
    if (nids[it.id]) return;
    const node = snap.el['chain:' + it.id], from = snap.rect['chain:' + it.id]; if (!node || !from) return;
    const loc = NL[it.cardId]; const to = loc && loc.zone === 'trash' ? pileRect('trash', loc.pi) : null;
    const outEv = evNew.find(e => (e.type === 'counter' || e.type === 'fizzle') && e.itemId === it.id), outcome = outEv ? (outEv.type === 'counter' ? 'countered' : 'fizzled') : 'resolved';
    S.chGhost = (S.chGhost || []).filter(g => g.until > Date.now()); if (outcome !== 'resolved' || (S.fxOn !== false && S.fx !== 'aus')) S.chGhost.push({ it, outcome, until: Date.now() + (outcome === 'resolved' ? 900 : 1900) });
    const rs = step(OW(900), d => { castFx(node, from, to, d, kt, { id: it.cardId, defId: it.defId }); sfx('chain_resolve', d + 300, { domain: domOf(it.defId) }); caption(ci(it.defId).name + (outcome === 'countered' ? ' is countered' : outcome === 'fizzled' ? ' fizzles (no valid target)' : ' resolves'), d, 'effect', null, S.stageRect); }, 1, { stage: 520 + 420 * kt });
    rs.w = OW(MT.base + MT.fast);
    resolved.push({ it, step: rs });
    { const rl = (v.log || []).filter(e => e.n > prevLogN && !/^(phase|cost|pay|play|spell|ability|trigger|option|priority|chain)$/.test(e.kind || '')).slice(-2).map(e => e.text);
      S.chRes = { outcome, name: ci(it.defId).name, text: outcome === 'resolved' && evNew.some(e => e.type === 'reveal' && e.count && e.sourceId === it.cardId) ? 'Reveals cards, then counts them' : outcome === 'countered' ? 'the effect does not happen' : outcome === 'fizzled' ? 'no valid target any more' : rl.length ? rl.join(' · ') : (it.targets && it.targets.length ? 'Effect applied to ' + chTargetEls(it).map(t => t.name).join(', ') : 'Effect applied'), until: Date.now() + 3600 }; clearTimeout(S.chResT); S.chResT = setTimeout(() => { try { renderChain(); } catch (e) { /* ignore */ } }, 3700); try { if (!(v.chain || []).length) renderChain(); else { const hd = S.el.chain.querySelector('.ch-head'), re = chResultEl(); S.el.chain.querySelectorAll('.ch-result').forEach(n => n.remove()); if (hd && re) hd.after(re); chGhostSync(); } } catch (e) { /* ignore */ } }
  });
  // playinfo: Brett-Rueckmeldung - "Ready!" fuer Accelerate, Faehigkeits-Name an der Quelle, kleine Chips fuer eigene Einheiten/Gear
  evNew.forEach(e => {
    const hw = e.how; if (!hw) return;
    const onBoard = hw.kind === 'activate' || (hw.ctype !== 'spell');
    if (!onBoard) return;
    step(OW(120), d => {
      const el = cur[e.sourceId] || S.root.querySelector('.card[data-card-id="' + e.sourceId + '"]'); if (!el) return;
      const r = el.getBoundingClientRect(); if (!r.width) return;
      if (hw.kind === 'activate') { srcGlow(el, d, hexRgb(seatCol(hw.player))); floatText('⚡ ' + String(hw.ability || 'Ability').slice(0, 40), 'buff abil-pulse', r, d, true); }
      else if (hw.accelerated) { floatText('Ready!', 'buff ready-flash', r, d + 120, true); srcGlow(el, d + 120, [111, 240, 160]); }
      if (hw.kind === 'play' && hw.player === v.me && howNotable(hw)) howFloat(hw, r, d);
    }, 1, { par: true });
  });
  // Ursachen sichtbar: statChange / effect / runeMana -> Quelle leuchtet, Strahl zum Ziel, "+1 Shield" mit Kurzerklaerung
  let nCause = 0, nRune = 0;
  evNew.forEach(e => {
    if (e.type === 'runeMana') {
      step(OW(120), d => { sfx('rune_exhaust', d, {});
        const pe = S.el.table.querySelector('.pool[data-pool="' + (e.player === v.me ? 'me' : 'opp') + '"]') || S.root.querySelector('.pool[data-pool="' + (e.player === v.me ? 'me' : 'opp') + '"]');
        const to = (pe && pe.getBoundingClientRect().width && pe.getBoundingClientRect()) || zoneRectOf('runes', e.player, null, null), from = sctx.rectOf(e.sourceId) || zoneRectOf('runes', e.player, null, null);
        if (to && from && nRune++ < 8) fxs().chip('rune', e.mode === 'recycle' ? '+1 ' + (e.domain || 'Power') : '+1 ⚡', from, to, d + nRune * 60, MT.slow, () => { if (pe) hitFx(pe, 0, true); });
      }, 1, { par: true });
      return;
    }
    if ((e.type !== 'statChange' && e.type !== 'effect') || nCause >= 4) return;
    const tgt = e.type === 'statChange' ? [e.cardId] : (e.targetIds || []);
    if (e.type === 'statChange' && !e.delta) return;
    nCause++;
    const lab = e.type === 'statChange' ? ((e.delta > 0 ? '+' : '') + e.delta + ' ' + (e.stat === 'might' ? 'Might' : e.stat)) : '';
    const why = e.type === 'statChange' ? ((e.sourceName ? e.sourceName + ': ' : '') + (e.stat === 'might' ? 'Might' : e.stat) + ' ' + (e.delta > 0 ? '+' : '') + e.delta) : ((e.sourceName ? e.sourceName + ': ' : '') + String(e.text || '').slice(0, 70));
    step(OW(700), d => {
      const col = e.delta < 0 ? [255, 120, 110] : [255, 215, 110];
      const srcEl = e.sourceId != null ? cur[e.sourceId] : null;
      if (srcEl) srcGlow(srcEl, d, col);
      const sr = srcEl && srcEl.getBoundingClientRect();
      if (e.type === 'statChange') { if (e.sourceName) { const te = cur[tgt[0]], ar = te && te.getBoundingClientRect(); caption(why, d, 'effect', 1500, ar && ar.width ? ar : null); } return; }
      if (e.type !== 'statChange') tgt.forEach(t => {
        const te = cur[t]; if (!te) return; const tr = te.getBoundingClientRect(); if (!tr.width) return;
        if (sr && sr.width && te !== srcEl) { beamFx(ctr(sr), ctr(tr), col, d, 520); EFX.trail(ctr(sr), ctr(tr), col, { delay: d, dur: 480, w: 8 }); }
        if (lab) floatText(lab, e.delta < 0 ? 'dmg' : 'good', tr, d + (sr ? 420 : 0));
        hitFx(te, d + (sr ? 420 : 0), true);
      });
      sfx(e.delta < 0 ? 'death' : 'trigger', d + 300, {});
      const t0 = tgt.map(t => cur[t]).filter(Boolean)[0]; const ar = t0 && t0.getBoundingClientRect();
      caption(why, d, 'effect', 1500, ar && ar.width ? ar : null);
    }, 1, { par: true });
  });
  const rcTg = {}; let rcStep = null;
  evNew.filter(e => e.type === 'reveal' && e.count).slice(0, 2).forEach(ev => {
    const dmg = evNew.find(e => e.type === 'damage' && e.n > ev.n && e.sourceId === ev.sourceId), tid = dmg ? (dmg.targetIds || [])[0] : ev.count.targetId;
    const P = revealCountPlan((ev.cards || []).length, opp ? Math.max(.75, Math.min(1, kt)) : 1); if (tid) rcTg[tid] = 1;
    const srcRect = (cur[ev.sourceId] && cur[ev.sourceId].getBoundingClientRect()) || snap.rect[ev.sourceId] || null;
    const tEl0 = tid && NL[tid] && isBoardZone(NL[tid].zone) ? cur[tid] : null, tRect = (tEl0 && tEl0.getBoundingClientRect()) || (tid && snap.rect[tid]) || null;
    let cover = null;   // surviving target keeps its old look (no damage marker) until the hit lands
    if (dmg && tEl0 && snap.el[tid]) { cover = ghostOf(snap.el[tid], tRect); cover.setAttribute('data-rc', 'cover'); const un = hideWhileFlying(tEl0, cover); cover._un = un; }
    rcStep = step(P.dur, d => {
      revealCountSeq(ev, dmg, d, P, srcRect, tRect);
      if (cover) { const a = animGhost(cover, [{ opacity: 1 }, { opacity: 1 }], { duration: Math.max(1, d + P.hit) }); a.addEventListener('finish', cover._un); a.addEventListener('cancel', cover._un); if (tEl0) hitFx(tEl0, d + P.hit, false); }
    }, 1.2, { stage: P.dur });
  });
  // Schaden: Geschoss (Farbe nach Domaene) von der Zauberkarte / Quelle zum Ziel, Einschlag mit Partikeln, Zahl springt hoch, Ziel wackelt
  dmgs.forEach((dm, di) => {
    if ((combatEv[dm.id] && combatRes) || rcTg[dm.id]) return;
    if (nFloat++ > 8) return;
    step(OW(110), d => {
      const r = dm.el.getBoundingClientRect(); if (!r.width) return;
      const to = ctrOf(r); let from = null, col = [255, 190, 120], base = d;
      const rv = resolved.find(x => (x.it.targets || []).indexOf(dm.id) >= 0) || (resolved.length === 1 ? resolved[0] : null);
      if (rv) { base = rv.step.delay + 420; col = defRgb(rv.it.defId); const se = rv.it.kind !== 'spell' ? cur[rv.it.cardId] : null; from = se && se !== dm.el ? ctrOf(se.getBoundingClientRect()) : ctrOf(cr); }
      else if (evSrc(dm.id)) { const se = evSrc(dm.id); from = ctrOf(se.getBoundingClientRect()); col = [255, 236, 200]; }
      else { const other = Object.keys(NL).find(k => NL[k].zone === dm.zone && NL[k].pi !== dm.pi && cur[k] && NL[k].card && NL[k].card.defId); if (other) { from = ctrOf(cur[other].getBoundingClientRect()); col = [255, 236, 200]; } }
      let hitAt = base;
      if (from && projCap.n-- > 0 && EFX.on()) hitAt = base + EFX.projectile(from, to, col, { delay: base, dur: rv ? undefined : 230, size: rv ? 11 : 7 });
      floatText('-' + dm.dd, 'dmg', r, hitAt, dm.dd >= 3); hitFx(dm.el, hitAt, false); sfx('damage', hitAt, { pan: panX(r), intensity: dmgIntensity(dm.dd) });
      burstAt(r, { n: 12, color: col, speed: 3.6, g: .1, life: 24, size: 2.2 }, hitAt);
      EFX.impact(to.x, to.y, col, { delay: hitAt, big: dm.dd >= 3 }); if (rv) EFX.flavor(domOf(rv.it.defId), to.x, to.y, { delay: hitAt, big: dm.dd >= 3 }); if (/^bf\d/.test(dm.zone) && di < 2) scenePulse(dm.zone, 'damage', hitAt);
    }, 1.5);
  });
  { const dm = storyDmg.length && fxs().planDamage(storyDmg, sctx);
    if (dm) { const s = step(OW(dm.dur), d => {
        const rv = resolved.find(x => storyDmg.some(e => e.sourceId === x.it.cardId));
        const base = rv ? Math.max(d, rv.step.delay + MT.base + MT.fast) : d; dm.play(base); storyMs = Math.max(storyMs, base + dm.dur);
        Object.keys(dm.hit).forEach(id => { deathAt[id] = base + dm.hit[id] + 260; });
        dm.items.forEach(it => { if (/^bf\d/.test(it.e.to || '')) scenePulse(it.e.to, 'damage', base + dm.hit[it.tid]); });
      }, 1.5); s.story = dm.dur;
      if (statEvs.length) s.w = OW(Math.max(0, Math.max.apply(null, Object.values(dm.hit)) - MT.base)); }   // what follows starts once the hit has landed
    const st = statEvs.length && fxs().planStats(statEvs, sctx);
    if (st) { const s = step(OW(MT.fast / 2), d => { st.play(d); storyMs = Math.max(storyMs, d + st.dur); }, storyDmg.length && statEvs[0].n > storyDmg[0].n ? 1.6 : 1.4); s.story = st.dur; }
    evNew.filter(e => e.type === 'heal' && !(PL[e.targetIds[0]] && NL[e.targetIds[0]] && (PL[e.targetIds[0]].card.damage || 0) > (NL[e.targetIds[0]].card.damage || 0))).slice(0, 4).forEach(e => step(OW(90), d => { const r = sctx.rectOf(e.targetIds[0]); if (r) fxs().heal(r, e.amount, d); }, 1, { par: true }));
  }
  if (combatRes) combatFx();
  evNew.filter(e => e.type === 'hide' && e.to).slice(0, 3).forEach(e => {
    const foe = !ally(e.player, v.me), col = hexRgb(seatCol(e.player));
    step(OW(420), d => {
      const strip = S.root.querySelector('.bf[data-bf="' + e.to + '"] .bf-hid.' + (foe ? 'opp' : 'me') + '-side') || S.root.querySelector('.bf[data-bf="' + e.to + '"]'); if (!strip) return;
      const r = strip.getBoundingClientRect();
      if (e.player !== v.me) { const from = oppHandRect(e.player); if (from && fxFull()) backGhost('hid', from, shrinkRect(r, .7), 620, d); caption(pn(e.player) + ' hid a card at ' + bfName(e.to), d, foe ? 'hide-foe' : 'hide-ally', 1900); }
      EFX.wave(r, col, { delay: d + 280 }); burstAt(r, { n: 14, color: col, speed: 2.2, g: 0, life: 30, size: 2.4 }, d + 300);
    }, 1);
  });
  v.players.forEach((p, i) => {
    const dp = p.points - pv.players[i].points; if (dp <= 0) return;
    step(OW(260), d => { const n = S.el.score.querySelector('.scol.' + (i === v.me ? 'me' : 'opp')); if (n) { const r = n.getBoundingClientRect(); const pr = { left: r.left + r.width / 2, top: r.bottom + 34, width: 0, height: 0 };
      // Punkt fliegt vom Battlefield (erobert / gehalten) zur Punkteleiste
      const bfs = v.battlefields.filter(b => b.controller === i), won = bfs.find(b => { const pb = pv.battlefields.find(x => x.id === b.id); return pb && pb.controller !== i; }) || bfs.find(b => (b.units || []).some(u => u.controller === i)) || bfs[0];
      const bn = won && S.root.querySelector('.bf[data-bf="' + won.id + '"] .bfc'); const pt = n.querySelector('.pts'); const pr2 = (pt || n).getBoundingClientRect();
      let arr = 0; if (EFX.on()) arr = EFX.dot(bn ? ctrOf(bn.getBoundingClientRect()) : ctrOf(centerRect(10, 10)), ctrOf(pr2), [255, 214, 90], { delay: d, dur: 420 }) || 0;
      fxs().chip('score', '★ +' + dp, bn ? bn.getBoundingClientRect() : centerRect(10, 10), pr2, d, 420); sfx('score', d + arr, { pan: panX(pr) }); burstAt(pr, { n: 34, color: [255, 214, 90], speed: 4.6, g: .06, life: 46, size: 3 }, d + arr); EFX.impact(pr2.left + pr2.width / 2, pr2.top + pr2.height / 2, [255, 214, 90], { delay: d + arr, n: 16 }); if (pt && pt.animate) track(pt.animate([{ transform: 'scale(2)', color: '#fff' }], { duration: MT.base, delay: d + arr, easing: EASE.out })); } }, 2.2);
  });
  v.battlefields.forEach(b => { // Erobern / Halten: Welle ueber das Battlefield in der Farbe des Kontrolleurs
    const pb = pv.battlefields.find(x => x.id === b.id); if (!pb || b.controller == null) return;
    const gained = v.players[b.controller].points > pv.players[b.controller].points; const changed = pb.controller !== b.controller;
    if (!changed && !gained) return;
    const bn = S.root.querySelector('.bf[data-bf="' + b.id + '"]'); if (!bn) return;
    const col = b.controller === v.me ? [100, 175, 255] : [255, 115, 105]; const dl = opp ? 200 : 60;
    EFX.wave(bn.getBoundingClientRect(), col, { delay: dl }); if (r3fx()) r3fx().conquer(b.id, col, dl, true); else pulseLane(b.id, dl); if (S.sceneFx) S.sceneFx(b.id, changed ? 'conquer' : 'hold', b.controller);
  });
  // Kartenbewegungen aus Zonen-Ereignissen (Engine v7): Ziehen (Gegner), Ablegen, Verbrennen, Verbannen, Recyceln, Zurueck auf die Hand; gebuendelt bei vielen
  { const zev = evNew.filter(e => e.type === 'zone' && !{ play: 1, resolve: 1, die: 1, hide: 1, move: 1, channel: 1, recycleRune: 1, create: 1, remove: 1 }[e.reason]);
    const nDraw = zev.filter(e => e.reason === 'draw').length, wDraw = nDraw > 3 ? Math.max(40, Math.round(380 / nDraw)) : 110; let cnt = 0, snd = 0;
    zev.forEach(ev => {
      if (cnt++ > 14) return;
      const id = ev.cardId, pi = ev.player, mine = pi === v.me, defId = ev.defId || null, why = ev.reason;
      const oldR = snap.rect[id] || zoneRectOf(ev.from, pi, null, null);
      if (why === 'draw') {
        const from = zoneRectOf('deck', pi, null, null); if (!from) return;
        if (mine && cur[id] && !flips[id]) flips[id] = { arrive: true, from, step: step(OW(wDraw), d => { if (snd++ < 3) sfx('draw', d + 100, { pan: panX(from) }); }, 3), reveal: true, backFrom: true, backSize: 'hand', dur: 360 };
        else if (!mine) step(OW(wDraw), d => { const to = oppHandRect(pi); if (to) backGhost('ohc', from, to, 460, d); if (snd++ < 3) sfx('draw', d + 150, { pan: panX(from) * 0.6 }); }, 3, { fly: 520 });
      } else if (why === 'discard') {
        const to = zoneRectOf('trash', pi, null, null); if (!oldR || !to) return;
        step(OW(240), d => { flyCard(defId, oldR, to, d, { dur: 620, fit: .8, flip: !mine && defId }); sfx('hand', d + 500, { pan: panX(to) }); pileLand('trash', pi, d + 560); }, 2, { fly: 700 });
      } else if (why === 'burn') {
        const from = zoneRectOf('deck', pi, null, null), to = zoneRectOf('trash', pi, null, null); if (!from || !to) return;
        step(OW(160), d => { flyCard(defId, from, to, d, { dur: 640, fit: .8, flip: true, size: 'hand' }); pileLand('trash', pi, d + 560); if (snd++ < 3) sfx('death', d + 500, { pan: panX(to), intensity: .3 }); }, 3, { fly: 700 });
      } else if (why === 'banish') {
        const r = oldR; if (!r) return;
        step(OW(520), d => { fxs().vortex(r, d); dissolveFx(r, defId, d, 900, id); sfx('spell', d + 120, { pan: panX(r), domain: domOf(defId), intensity: .5 }); }, 2, { fly: 900 });
      } else if (why === 'recycle') {
        const to = zoneRectOf('deck', pi, null, null); if (!oldR || !to) return;
        step(OW(240), d => { flyCard(defId, oldR, to, d, { dur: 620, fit: .6, under: true }); sfx('rune_recycle', d + 480, { pan: panX(to) }); pileLand('deck', pi, d + 560); }, 3, { fly: 700 });
      } else if (why === 'return') {
        if (oldR && isBoardZone(ev.from)) step(0, d => { fxs().bounce(oldR, d); fxs().chip('draw', '⤴ to hand', oldR, (mine ? handRect() : oppHandRect(pi)) || oldR, d, 640); }, 0, { float: 0 });
        if (flips[id]) return;
        if (mine && cur[id] && oldR) flips[id] = { arrive: true, from: oldR, step: step(OW(200), d => { sfx('hand', d + 260, { pan: panX(oldR) }); }, 2), dur: 440 };
        else if (!mine && oldR) step(OW(200), d => { { const F = r3fx(); if (F) { F.away(id, d, 520); return; } } const to = oppHandRect(pi); if (to) backGhost('ohc', oldR, to, 460, d); }, 2, { fly: 520 });
      }
    }); }
  [['draw', 'deck', 'hand', 'draw', ' card'], ['channel', 'runeDeck', 'runes', 'rune', ' rune']].forEach(([type, from, to, cls, word]) => {
    const sum = {}; evNew.filter(e => e.type === type && e.amount > 0).forEach(e => { sum[e.player] = (sum[e.player] || 0) + e.amount; });
    Object.keys(sum).forEach(p => step(0, d => { const a = zoneRectOf(from, +p, null, null), b = zoneRectOf(to, +p, null, null); if (a && b) fxs().chip(cls, '+' + sum[p] + word + (sum[p] > 1 ? 's' : ''), a, b, d + 80, 760); }, 0, { float: 0 }));
  });
  evNew.filter(e => e.type === 'look').slice(0, 2).forEach(ev => { const hold = holdFor(2400, kt); const w = 520 + hold + 200; step(OW(w) > w ? OW(w) : w, d => { lookFx(ev, d, hold); }, 1.2, { stage: w }); });
  evNew.filter(e => e.type === 'reveal' && !e.count).slice(0, 2).forEach(ev => { const hold = holdFor(3000, kt); const w = S.revStay !== false ? 700 : 520 + hold + 200; step(OW(w) > w ? OW(w) : w, d => { revealFx(ev, d, hold); }, 1.2, { stage: w }); });
  // a new showdown / combat never starts on top of the last one: wait for its end plus a beat (follows the opponent speed)
  const nextFight = (v.showdown && (!pv.showdown || pv.showdown.bf !== v.showdown.bf)) || (combatRes && S.fightEnd > performance.now());
  const beat = S.fightEnd && nextFight ? Math.max(0, S.fightEnd + Math.round(750 * clamp(kk(), .5, 1.6) * backlog) - performance.now()) : 0;
  let t0 = 0;
  const turnChanged = (pv.turn !== v.turn || pv.active !== v.active) && v.phase !== 'gameover' && v.phase !== 'mulligan';
  { const ix = PH_ORDER.indexOf(v.phase); let pl = null;
    if (turnChanged && ix >= 0) pl = PH_ORDER.slice(0, ix + 1); else if (pv.phase !== v.phase && ix >= 0 && v.phase !== 'awaken') pl = [v.phase];
    if (pl && pl.length > 4) pl = pl.slice(-4);
    if (pl) phaseSeq(pl, v.active === v.me ? 'Your turn' : pn(v.active) + '\'s turn', v.active === v.me, opp ? Math.round(330 * Math.max(.5, kt)) : 240);
    if (turnChanged) { if (v.active === v.me) sfx('turn'); t0 = 300; } }
  const sd = v.showdown, psd = pv.showdown;
  t0 += beat;
  if (sd && (!psd || psd.bf !== sd.bf)) sfx('showdown', t0);
  if (sd && sd.combat && !(psd && psd.combat)) scenePulse(sd.bf, 'combat', t0 + 300);
  if (sd && sd.combat && !(psd && psd.combat)) { const bfo = v.battlefields.find(b => b.id === sd.bf); if (bfo) (bfo.units || []).forEach(u => { if (u.attacking) lungeFx(u.id, u.controller === v.me ? -1 : 1, t0 + 350); }); }
  if (sd && (!psd || psd.bf !== sd.bf)) step(0, d => banner((sd.combat ? 'Combat – ' : 'Showdown – ') + bfName(sd.bf), 'sd', d, sd.combat ? swordsIcon() : null), 0, { float: 900, min: t0 });
  else if (sd && psd && sd.combat && !psd.combat) step(0, d => banner('Combat – ' + bfName(sd.bf), 'sd', d, swordsIcon()), 0, { float: 900, min: t0 });
  evNew.filter(e => (e.type === 'conquer' || e.type === 'hold') && e.to).slice(0, 1).forEach(e => step(0, d => banner((e.player === v.me ? 'You' : pn(e.player)) + (e.type === 'conquer' ? (e.player === v.me ? ' conquer ' : ' conquers ') : (e.player === v.me ? ' hold ' : ' holds ')) + bfName(e.to), 'sd ' + e.type, d), 0, { float: 900, min: combatRes ? Math.max(1200, fight ? fight.die.delay + 300 : 0) : t0 }));
  const CAP = { damage: 1, death: 1, score: 1, combat: 1, showdown: 1, control: 1 };
  const shown = combatRes || storyDmg.length || rcStep;
  (v.log || []).filter(e => e.n > prevLogN && CAP[e.kind] && !(shown && (e.kind === 'damage' || e.kind === 'death' || e.kind === 'combat')) && e.kind !== 'score').slice(-1).forEach(e => caption(e.text, combatRes ? 1200 : 150, e.kind));
  (v.log || []).filter(e => e.n > prevLogN).slice(-12).forEach((e, i) => {   // Burn / XP / Show Off als Schwebetexte
    const tx = String(e.text || ''); let m;
    if ((m = /puts the top (\d+) card\(s\) of the deck into the trash/.exec(tx)) && e.player != null) { const r = pileRect('deck', e.player); if (r) { floatText('Burn ' + m[1], 'dmg', r, 120 + i * 80, true); sfx('death', 140 + i * 80); } }
    else if ((m = /gains (\d+) XP/.exec(tx)) && e.player != null) { const n = S.el.score && S.el.score.querySelector('.scol.' + (e.player === v.me ? 'me' : 'opp') + ' .pcount'); if (n) floatText('+' + m[1] + ' XP', 'heal', n.getBoundingClientRect(), 200 + i * 80, false); }
    else if (/\(Show Off\)/.test(tx)) caption(tx, 200 + i * 300, 'effect');
  });

  steps.sort((a, b) => a.prio - b.prio);
  const hasRv = evNew.some(e => e.type === 'reveal' || e.type === 'look');
  const budget = hasRv ? 1e9 : (opp ? Math.max(1900, 3600 * Math.max(.4, kt)) : 1100) + Math.min(4200, steps.reduce((a, s) => a + (s.story || 0), 0));   // story steps keep their time; the rest is compressed as before
  let t = 0; steps.forEach(s => { s.delay = t; if (!s.par) t += s.w; });
  const kk2 = t > budget ? budget / t : 1; steps.forEach(s => { s.delay = s.delay * kk2 + beat; });
  if (beat > 0 && v.showdown) { const F = r3fx(); if (F) F.conquer(v.showdown.bf, [255, 244, 214], beat - 60); }   // fresh beam: this is a new one
  Object.keys(flips).forEach(k => { const f = flips[k]; if (f.step && !f.step.stage && !f.step.fly) f.step.fly = 600; });
  { const sw = stageSweep(steps); info.ms = Math.round(t * kk2 + beat) + sw.shift; }
  steps.forEach(s => { if (s.fn) s.fn(s.delay); });
  if (storyMs) info.ms = Math.max(info.ms, Math.round(Math.min(storyMs, 4800)));
  // what the fight sends home leaves only after the fallen are gone
  const fightOver = fight ? fight.die.delay + (r3fx() ? SETTLE : 500) : 0;
  if (fightOver) S.fightEnd = performance.now() + fightOver; else if (pv.showdown && (!v.showdown || v.showdown.bf !== pv.showdown.bf)) S.fightEnd = Math.max(S.fightEnd || 0, performance.now() + Math.min(900, info.ms));
  if (!fightOver && beat > 0 && v.showdown) S.fightEnd = performance.now() + beat;   // the next one waits behind this banner, not behind the old fight
  Object.keys(flips).forEach(key => {
    const f = flips[key], el = cur[key]; if (!el || f.skip) return;
    let delay = (f.step ? f.step.delay : 0) + (f.extra || 0) * kk2;
    if (fightOver && r3fx() && PL[key] && PL[key].zone === combatRes) delay = Math.max(delay, fightOver);
    if (!r3fx() && f.from && !f.pop && stageHit(f.from, el.getBoundingClientRect())) return;   // kein Flug ueber einem offenen Showcase
    if (f.pop && f.from) { flipAnim(el, f.from, { delay, dur: f.dur || 400, pop: true, story: true }); return; }
    if (f.pop) { track(el.animate([{ transform: 'scale(.2)', opacity: 0 }], { duration: 320, delay, fill: 'backwards', easing: EASE.card })); return; }
    flipAnim(el, f.from, { delay, dur: f.dur || 320, story: true, arrive: f.arrive, reveal: f.reveal, backFrom: f.backFrom || f.reveal, backSize: f.backSize });
  });
  if (rots.some(r => r.el.closest('.runes'))) sfx(rots.some(r => r.el.closest('.runes') && r.ex) ? 'rune_exhaust' : 'rune_channel', 60);
  rots.forEach(r => { const c = r.el.querySelector('.card'); if (!c) return; track(c.animate([{ transform: r.ex ? 'rotate(0deg)' : 'rotate(14deg)', filter: r.ex ? 'none' : 'saturate(.4) brightness(.7)' }], { duration: MT.base, easing: EASE.out })); });
  Object.keys(cur).forEach(key => {
    if (flips[key]) return;
    const fr = ff[key] || snap.rect[key]; if (!fr) return;
    if (stageHit(fr, cur[key].getBoundingClientRect())) { slideEl(cur[key], fr, MT.base); return; }   // kein Geisterflug ueber einem offenen Showcase - das Element gleitet aber selbst an seinen Platz (nie hart springen)
    flipAnim(cur[key], fr, { dur: MT.base, delay: beat });
  });
  return info;
}

/* ------------------------------------------------------------------ modals tied to game state */
function playFromPile(c, w) {
  const plays = S.plays[c.id] || []; if (!plays.length) return;
  if (plays.length === 1) { closeModal(); send(plays[0]); return; }
  showPopover(w, ci(c.defId).name + ' – how to play?', plays.map(a => ({ label: playLabel(a, c.defId), sub: playSub(a, c.defId), cls: 'play', run: () => { closeModal(); send(a); } })));
}
function openPile(owner, zone) {
  const v = S.view; const p = v.players[owner];
  openModal({
    kind: 'pile', title: (owner === v.me ? 'Your ' : isTeam(v) ? pn(owner) + '\'s ' : 'Opponent\'s ') + (zone === 'trash' ? 'trash' : 'banished cards'), wide: true,
    render: body => {
      const cards = p[zone] || [];
      const d = myDecision(); const cs = candSet(d);
      const live = owner === v.me && d && (d.kind === 'main' || d.kind === 'priority');
      const nPlay = live ? cards.filter(c => S.plays[c.id]).length : 0;
      body.append(pickFooterHint(d) || '', nPlay ? h('div', { class: 'pilehint' }, h('b', null, nPlay + ' card' + (nPlay > 1 ? 's' : '') + ' playable'), zone === 'trash' ? ' (Flow or alternative cost) – click the highlighted cards.' : ' – click the highlighted cards.') : '',
        cards.length ? h('div', { class: 'cardgrid' }, cards.map(c => {
          const w = pickableCard(c, zone, cs, d);
          if (live && S.plays[c.id]) { w.firstChild.classList.add('playable'); w.classList.add('flowable'); w.addEventListener('click', ev => { ev.stopPropagation(); playFromPile(c, w); }); }
          return w; })) : h('p', { class: 'empty' }, 'No cards.'));
    }
  });
}
function pickableCard(c, zone, cs, d, big) {
  const w = cardEl(c, { size: big ? 'dec' : 'modal', zone });
  const card = w.firstChild;
  if (d && (d.kind === 'targets' || d.kind === 'mulligan') && cs.has(c.id)) {
    card.classList.add('cand'); if (S.tsel.indexOf(c.id) >= 0) card.classList.add('picked');
    w.addEventListener('click', ev => { ev.stopPropagation(); toggleTarget(c.id); });
  }
  return w;
}
function trigOptional(d) { return !!(d && d.kind === 'targets' && !d.isCost && (d.min == null ? 1 : d.min) === 0 && (d.candidates || []).length && !/^(Show Off|Predict|Vision)/i.test(d.prompt || '')); }
function skipLabel(d) { const t = String(d.prompt || ''); const m = /\b(deal|stun|kill|give|buff|ready|exhaust|draw|recycle|banish|return|move|heal|discard|attach|play)\b/i.exec(t); const w = m ? m[1].toLowerCase() : null;
  const ob = { deal: "don't deal damage", stun: "don't stun", kill: "don't kill", give: "don't give it", buff: "don't buff", ready: "don't ready", exhaust: "don't exhaust", draw: "don't draw", recycle: "don't recycle", banish: "don't banish", return: "don't return", move: "don't move", heal: "don't heal", discard: "don't discard", attach: "don't attach", play: "don't play" };
  return 'Skip – ' + (w ? ob[w] : "don't use this effect"); }
// Engine kann erlaubte Auswahlgrößen mit Lücken melden (d.sizes, z. B. [0, 4]): nur diese Anzahlen sind bestätigbar
function sizeOk(d, n) { return !Array.isArray(d.sizes) || d.sizes.indexOf(n) >= 0; }
function pickNoneLabel(d) { const t = d.prompt || ''; if (!(d.candidates || []).length) return 'Continue'; return /Predict|Vision/i.test(t) ? 'Recycle none' : /^Show Off/i.test(t) ? 'Show nothing' : 'No selection'; }
function pickFooterHint(d) {
  if (!d || d.kind !== 'targets') return null;
  const n = S.tsel.length; const max = d.max == null ? (d.candidates || []).length : d.max; const min = d.min == null ? 1 : d.min;
  return h('div', { class: 'pickbar' }, h('span', null, d.prompt || ''), h('b', null, n + '/' + max),
    h('button', { class: 'btn primary', 'data-act': 'pick-confirm', disabled: !(n >= min && n <= max && sizeOk(d, n)), onclick: confirmTargets }, n === 0 && min === 0 ? pickNoneLabel(d) : 'Confirm'));
}
function openPick() {
  const d = myDecision(); if (!d) return;
  openModal({
    kind: 'pick', title: 'Choose a card', wide: true, cls: (d.cards || []).filter(c => c && c.defId).length ? 'dockpick' : '',
    render: body => {
      const dd = myDecision(); if (!dd) return; const cs = candSet(dd);
      let cards = (dd.candidates || []).map(id => S.loc[id]).filter(l => l && l.card && !l.card.hidden).map(l => l.card);
      // v10: gehoeren zur Entscheidung weitere gesehene Karten (Fate Weaver: oberste 4, nur Zauber 4+ waehlbar), werden ALLE gezeigt, nicht waehlbare gedimmt
      const seen = (dd.cards || []).filter(c => c && c.defId);
      if (seen.length > cards.length) { const have = new Set(cards.map(c => c.id)); const all = seen.map(c => have.has(c.id) ? cards.find(x => x.id === c.id) : Object.assign({ owner: S.view.me }, c)); cards.forEach(c => { if (!all.some(x => x.id === c.id)) all.push(c); }); cards = all; }
      body.append(seen.length ? resLine() : '', pickFooterHint(dd) || '', seen.length ? h('div', { class: 'pickseen' }, 'Top cards – only the brightly shown ones can be chosen.') : '', h('div', { class: 'cardgrid' + (cards.length <= 3 ? ' big' : '') }, cards.map(c => { const w = pickableCard(c, 'pick', cs, dd, cards.length <= 3); if (!cs.has(c.id)) w.classList.add('nocand'); return w; })));
    }
  });
}
const OPT_BIG = 9;
function optBfIds(d) { // Option-Frage "Waehle ein Battlefield/Ort": bevorzugt d.values (engine: 'base' | Battlefield-id), sonst Namen -> ids (sonst null)
  if (!d || d.kind !== 'option' || d.setupStep || !(d.options || []).length || !S.view) return null;
  const bfs = S.view.battlefields || [], isId = x => x === 'base' || bfs.some(b => b.id === x);
  if (Array.isArray(d.values) && d.values.length === d.options.length && d.values.every(isId) && new Set(d.values).size === d.values.length) return d.values.slice();
  const ids = d.options.map(o => { const t = String(o).trim(); if (/^(your )?base$/i.test(t)) return 'base'; const n = t.replace(/^battlefield\s+/i, ''); const b = bfs.find(x => ci(x.card.defId).name === n || ci(x.card.defId).name === t); return b ? b.id : null; });
  return ids.every(x => x) && new Set(ids).size === ids.length ? ids : null;
}
// Alle Orte (Battlefield-ids / 'base'), die die aktuelle Entscheidung direkt auf dem Brett anklickbar macht (sonst null)
function bfPickSet() {
  const d = myDecision(); if (!d || !S.view) return null;
  if (d.kind === 'option') { const ids = optBfIds(d); return ids ? new Set(ids) : null; }
  if (d.kind === 'targets') { const bfs = S.view.battlefields || []; const c = (d.candidates || []).filter(x => x === 'base' || bfs.some(b => b.id === x)); return c.length ? new Set(c) : null; }
  return null;
}
function openOptions(d) {
  openModal({
    kind: 'opt', title: d.prompt || 'Choose', wide: true, closable: !!d.canCancel,
    render: body => {
      const dd = myDecision() || d; const opts = dd.options || [];
      const list = h('div', { class: 'optlist' }, opts.map((o, i) => h('button', { class: 'btn optbtn', 'data-opt': i, 'data-name': String(o).toLowerCase(), onclick: () => { closeModal(); send({ type: 'option', index: i }); } }, o)));
      const q = h('input', { type: 'text', class: 'txt optq', placeholder: 'Search … (' + opts.length + ' options)', 'aria-label': 'Search', oninput: () => { const t = q.value.trim().toLowerCase(); list.querySelectorAll('.optbtn').forEach(b => { b.style.display = !t || b.getAttribute('data-name').indexOf(t) >= 0 ? '' : 'none'; }); } });
      body.append(h('div', { class: 'optbar' }, q), list);
      if (dd.forCard) { const l = S.loc[dd.forCard]; if (l && l.card && l.card.defId) body.insertBefore(h('div', { class: 'opthead' }, cardEl(l.card, { size: 'mini', noId: true, defOnly: true }), h('span', null, ci(l.card.defId).name)), body.firstChild); }
      setTimeout(() => { try { if (!S.touch) q.focus(); } catch (e) { /* ignore */ } }, 30);
    }
  });
}
function syncModals(force) {
  const v = S.view; const d = myDecision();
  if (d && d.kind === 'option' && (d.options || []).length >= OPT_BIG) {
    const key = JSON.stringify([d.prompt, d.options.length, v.turn, (v.log || []).length]);
    if (S.optKey !== key && !S.modal) { S.optKey = key; openOptions(d); return; }
    return;
  }
  if (S.modal && S.modal.kind === 'opt') closeModal();
  if (d && d.kind === 'assign') {
    const key = JSON.stringify([d.bf, d.total, d.units, d.suggested]);
    if (S.assignKey !== key) { S.assignKey = key; S.assign = Object.assign({}, d.suggested || {}); closeModal(); }
    if (!S.modal || S.modal.kind !== 'assign') { if (S.modal) closeModal(); openAssign(d); }
    else if (force) { refreshModal(); }
    return;
  }
  S.assignKey = null;
  if (S.modal && S.modal.kind === 'assign') closeModal();
  if (d && d.kind === 'targets') {
    const off = (d.candidates || []).map(id => S.loc[id]).filter(l => l && OFFBOARD[l.zone]);
    const on = (d.candidates || []).length - off.length;
    const key = JSON.stringify([d.prompt, d.candidates, v.turn, (v.log || []).length]);
    const seenN = (d.cards || []).filter(c => c && c.defId).length;   // v10: gesehene Karten (Fate Weaver, Predict ...) immer zeigen, auch ohne waehlbare Karte
    if (dcStripCards(d)) { if (S.modal && S.modal.kind === 'pick') closeModal(); return; }   // Karten stehen direkt in der Entscheidungskarte
    if ((seenN || (off.length && !on)) && S.autoKey !== key && !S.modal) { S.autoKey = key; openPick(); return; }
  } else if (S.modal && S.modal.kind === 'pick') closeModal();
  if (S.modal && (S.modal.kind === 'pile' || S.modal.kind === 'pick')) refreshModal(true);
}
function openAssign(d) {
  const v = S.view;
  openModal({
    kind: 'assign', closable: false, title: 'Assign combat damage – ' + bfName(d.bf), cls: 'assign',
    render: body => {
      const map = S.assign || (S.assign = {});
      const used = (d.units || []).reduce((s, u) => s + (map[u.id] || 0), 0);
      const rem = d.total - used;
      const adj = (u, dl) => {
        const cur = map[u.id] || 0; const nv = clamp(cur + dl, 0, cur + dl > cur ? cur + Math.max(0, rem) : cur);
        if (nv === cur) return; if (nv <= 0) delete map[u.id]; else map[u.id] = nv; refreshModal();
      };
      body.append(
        h('div', { class: 'as-top' },
          h('div', { class: 'as-rem' + (rem === 0 ? ' ok' : '') }, h('b', { 'data-role': 'remaining' }, rem), ' of ' + d.total + ' damage left to assign'),
          h('button', { class: 'btn', 'data-act': 'suggest', onclick: () => { S.assign = Object.assign({}, d.suggested || {}); refreshModal(); } }, 'Use suggestion')),
        h('div', { class: 'as-hint' }, d.prompt || 'Assign the damage among the opposing units. Each unit must be assigned lethal damage before the next one receives any.'),
        h('div', { class: 'as-list' }, (d.units || []).map(u => {
          const l = S.loc[u.id]; const c = l ? l.card : null; const inf = c && c.defId ? ci(c.defId) : { name: u.id };
          const cur = map[u.id] || 0;
          return h('div', { class: 'as-row' + (cur >= u.lethal ? ' lethal' : ''), 'data-unit': u.id },
            c ? cardEl(c, { size: 'mini', zone: 'assign' }) : null,
            h('div', { class: 'as-name' }, h('b', null, inf.name), h('small', null, 'lethal at ' + u.lethal + ' damage')),
            h('div', { class: 'stepper' },
              h('button', { class: 'btn sm', 'data-act': 'minus', disabled: cur <= 0, onclick: () => adj(u, -1) }, '−'),
              h('output', { 'data-role': 'dmg' }, cur),
              h('button', { class: 'btn sm', 'data-act': 'plus', disabled: rem <= 0, onclick: () => adj(u, +1) }, '+')));
        })),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', 'data-act': 'assign-confirm', 'data-primary': '1', disabled: rem !== 0, onclick: () => { const m = {}; Object.keys(map).forEach(k => { if (map[k] > 0) m[k] = map[k]; }); send({ type: 'assign', map: m }); } }, 'Confirm')));
    }
  });
  void v;
}

/* ------------------------------------------------------------------ reconnect */
function rcState() { if (!S.rc || S.rc.sess !== S.session) S.rc = { sess: S.session, step: 0, code: '', input: '', err: '', busy: false, started: false }; return S.rc; }
function reconnectOverlay(s, status) {
  const info = S.statusInfo || {}; const R = rcState();
  const msg = info.text || info.reason || (typeof info === 'string' ? info : '');
  const opp = S.view && S.view.players && S.view.players[1 - S.view.me] ? S.view.players[1 - S.view.me].name : 'The other player';
  const lobbyBtn = h('button', { class: 'btn', 'data-act': 'to-lobby', onclick: leaveGame }, T('To lobby'));
  const canRc = typeof s.reconnect === 'function' && (status === 'reconnecting' || info.canReconnect);
  if (status === 'disconnected' && !canRc) {
    const left = info.reason === 'bye';
    return h('div', { class: 'overlay dc' }, h('div', { class: 'ov-card' }, h('h2', null, left ? opp + ' left the game.' : 'Connection lost'),
      h('p', null, left ? 'The game is over.' : 'The connection to the other player was lost.' + (msg ? ' (' + msg + ')' : '')), lobbyBtn));
  }
  if (status === 'disconnected') {
    return h('div', { class: 'overlay dc rc' }, h('div', { class: 'ov-card' }, h('h2', null, 'Connection lost – the game is saved'),
      h('p', null, (msg ? msg + ' ' : '') + 'You can reconnect and continue exactly where you left off.'),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn primary', 'data-act': 'reconnect', onclick: () => { R.step = 0; R.code = ''; R.input = ''; R.err = ''; R.started = false; try { s.reconnect(); } catch (e) { toast(errText(e), 'err'); } } }, 'Reconnect'), lobbyBtn)));
  }
  // status === 'reconnecting' im Raum-Modus: die Verbindung baut sich selbst wieder auf
  const hostRole = s.mode === 'host';
  if (RB.Net && RB.Net._resume && RB.Net._resume.role === s.mode) {
    hookPeer(s);
    return h('div', { class: 'overlay dc rc' }, h('div', { class: 'ov-card' }, h('h2', null, 'Reconnecting …'),
      h('div', { class: 'busy' }, h('span', { class: 'spin' }), h('span', { 'data-role': 'net-text' }, (s.peer && s.peer.detail) || (hostRole ? 'Waiting for the other player to come back …' : 'Connecting to the room …'))),
      h('p', null, 'The game is saved and continues exactly there. Please keep this page open.'),
      h('div', { class: 'btnrow' }, lobbyBtn)));
  }
  // status === 'reconnecting' ohne Raum: 2-Code-Assistent
  if (hostRole && !R.started) { R.started = true; R.busy = true; Promise.resolve().then(() => s.createInvite()).then(c => { R.code = c; R.step = 1; R.busy = false; if (S.session === s) syncOverlays(); }, e => { R.err = errText(e); R.busy = false; if (S.session === s) syncOverlays(); }); }
  const copyBlock = (label, code) => codeCopyBlock(label, code, 'Riftbound Arena – code:\n' + code);
  const pasteBlock = (label, btnLabel, action) => codePasteBlock(label, btnLabel, R, R.busy, action);
  const body = [];
  if (hostRole) {
    if (R.step === 0) body.push(h('div', { class: 'busy' }, h('span', { class: 'spin' }), 'Creating new invitation code…'));
    if (R.step >= 1) body.push(copyBlock('New invitation code – send to your friend', R.code));
    if (R.step === 1) body.push(pasteBlock('Paste your friend\'s reply code', T('Connect'), async code => {
      R.err = ''; R.busy = true; R.input = code; syncOverlays();
      try { await s.acceptAnswer(code); R.step = 2; R.input = ''; } catch (e) { R.err = errText(e); }
      R.busy = false; if (S.session === s) syncOverlays();
    }));
    if (R.step === 2) body.push(h('div', { class: 'busy' }, h('span', { class: 'spin' }), 'Connecting… the game continues shortly.'));
  } else {
    if (R.step === 0) body.push(pasteBlock('Paste the host\'s new invitation code', 'Continue', async code => {
      R.err = ''; R.busy = true; R.input = code; syncOverlays();
      try { R.code = await s.acceptInvite(code); R.step = 1; R.input = ''; } catch (e) { R.err = errText(e); }
      R.busy = false; if (S.session === s) syncOverlays();
    }));
    if (R.step >= 1) { body.push(copyBlock('Reply code – send back to the host', R.code)); body.push(h('div', { class: 'busy' }, h('span', { class: 'spin' }), 'Waiting for host…')); }
  }
  if (R.err) body.push(h('div', { class: 'err', role: 'alert', 'data-role': 'online-err' }, R.err));
  return h('div', { class: 'overlay dc rc' }, h('div', { class: 'ov-card wide' }, h('h2', null, 'Reconnect'),
    h('p', null, hostRole ? 'Send your friend the new code and paste their reply.' : 'Paste the host\'s new code and send your reply back.'),
    body, h('div', { class: 'btnrow' }, lobbyBtn)));
}

/* ------------------------------------------------------------------ overlays (gameover / disconnect / handover) */
function syncOverlays() {
  const v = S.view, s = S.session, host = clear(S.el.over);
  if (!s) return;
  const status = s.status;
  if (status === 'disconnected' || status === 'reconnecting') { host.append(reconnectOverlay(s, status)); return; }
  S.rc = null;
  if (s.handover) {
    const nm = v && v.players && v.players[s.me] ? v.players[s.me].name : 'Player';
    hidePreview();
    host.append(h('div', { class: 'overlay curtain' }, h('div', { class: 'ov-card' }, h('h2', null, 'Hand the device to ' + nm),
      h('p', null, 'The screen stays covered until you are ready.'),
      h('button', { class: 'btn primary big', 'data-act': 'handover', onclick: () => { try { s.confirmHandover(); } catch (e) { toast(errText(e), 'err'); } syncOverlays(); } }, 'I am ' + nm + ' – continue'))));
    return;
  }
  if (v && (v.phase === 'gameover' || (status === 'gameover' && !S.vq.length))) {
    const win = iWon(v); const draw = v.winner == null;
    if (!S.sndOver) { S.sndOver = true; sfx(draw ? 'defeat' : win ? 'victory' : 'defeat', 350); }
    const pts = v.players[v.me].points + ' : ' + v.players[foeI()].points;
    const card = h('div', { class: 'ov-card ' + (draw ? '' : win ? 'win' : 'lose') },
      h('h2', null, draw ? 'Draw' : win ? 'Victory' : 'Defeat'),
      h('div', { class: 'ov-pts' }, pts, h('small', null, isTeam(v) ? 'Points (your team : opponents) · ' + [v.winnerTeam, v.winnerTeam + 2].map(pn).join(' & ') + ' win' : 'Points (you : ' + pn(1 - v.me) + ')')),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn primary', 'data-act': 'rematch', disabled: S.rematchSent, onclick: () => { S.rematchSent = true; try { s.rematch(); } catch (e) { toast(errText(e), 'err'); } syncOverlays(); } }, S.rematchSent ? 'Waiting for opponent…' : 'Rematch'),
        h('button', { class: 'btn', 'data-act': 'to-lobby', onclick: leaveGame }, T('To lobby')),
        h('button', { class: 'btn link', 'data-act': 'view-board', onclick: () => { S.hideOver = !S.hideOver; syncOverlays(); } }, S.hideOver ? 'Show result' : 'View board')));
    host.append(h('div', { class: 'overlay gameover' + (S.hideOver ? ' min' : '') }, card));
  } else { S.rematchSent = false; S.sndOver = false; }
}


/* ------------------------------------------------------------------ v12.2 Ereignisse & Entscheidungen: Ressourcenzeile, Reveal-Historie / -Showcase, Ereignis-Schritte */
function resLine() { // kompakte Ressourcenzeile (Runen bereit, Energie, Power je Domain) fuer Entscheidungen
  const v = S.view; if (!v || !v.players || !v.players[v.me]) return null;
  const p = v.players[v.me], runes = p.runes || [], pl = p.pool || { energy: 0, power: {} };
  const ready = runes.filter(r => !r.exhausted).length, byDom = {};
  runes.forEach(r => { const dm = r.defId ? (ci(r.defId).domains || [])[0] : null; if (dm) byDom[dm] = (byDom[dm] || 0) + 1; });
  Object.keys(pl.power || {}).forEach(k => { if (k !== 'any' && pl.power[k] > 0) byDom[k] = (byDom[k] || 0) + pl.power[k]; });
  const any = (pl.power && pl.power.any) || 0, en = ready + (pl.energy || 0);
  return h('div', { class: 'dc-res', 'data-role': 'res-line', title: 'Your resources: Energy = ready runes + floating Energy; Power = runes you could recycle (per domain) + floating Power' },
    h('span', { class: 'rs-e' }, '⚡ ', h('b', null, en), h('small', null, ' energy')),
    h('span', { class: 'rs-r' }, h('b', null, ready), '/' + runes.length + ' runes ready'),
    Object.keys(byDom).map(d => h('span', { class: 'rs-p', style: { '--dc': domColor(d) }, title: 'Power ' + d }, domIcon(d, 12), h('b', null, byDom[d]))),
    any ? h('span', { class: 'rs-p', style: { '--dc': '#cfd8ea' }, title: 'Power of any type' }, '◇', h('b', null, any)) : null);
}
// --- Reveal-Showcase: bleibt stehen, bis man es wegklickt (Einstellung "Reveals")
function closeRevStay() { (S.rvT || []).forEach(clearTimeout); S.rvT = []; clearTimeout(S.rvAuto); if (S.rvStayEl) { const n = S.rvStayEl; S.rvStayEl = null; n.classList.add('out'); setTimeout(() => n.remove(), 180); } }
function revealStay(label, cards) {
  const d = myDecision();
  if (d && (d.cards || []).length && cards.every(c => d.cards.some(x => x.id === c.id))) return;   // die Entscheidung zeigt dieselben Karten selbst
  if (S.rvStayEl) { S.rvStayEl.remove(); S.rvStayEl = null; }
  const box = h('div', { class: 'rvstay', role: 'dialog', 'aria-label': 'Revealed cards', 'data-role': 'rv-stay' },
    h('div', { class: 'rvs-t' }, kindIcon('draw', 16), h('span', null, label)),
    h('div', { class: 'rvs-cards' }, cards.map(c => h('div', { class: 'rvs-card', 'data-def-id': c.defId }, cardEl({ defId: c.defId, id: null }, { size: 'show', noId: true, defOnly: true }), h('small', null, c.name || ci(c.defId).name)))),
    h('div', { class: 'rvs-acts' }, h('button', { class: 'btn primary', 'data-act': 'rv-dismiss', onclick: ev => { ev.stopPropagation(); closeRevStay(); } }, 'Dismiss'), h('span', { class: 'rvs-hint' }, 'Click anywhere on this box or press Esc')));
  box.addEventListener('click', ev => { if (!ev.target.closest('button')) closeRevStay(); });
  S.el.game.appendChild(box); S.rvStayEl = box; dockReveal();
}
// --- Historie "Revealed": jedes Aufdecken (und eigenes Ansehen) bleibt abrufbar, neuestes oben
function toggleRevHist(on) {
  const open = on == null ? !S.revHistOpen : !!on; S.revHistOpen = open;
  if (S.revHistEl) { S.revHistEl.remove(); S.revHistEl = null; }
  document.querySelectorAll('.revbtn').forEach(b => b.classList.toggle('on', open));
  if (!open) return;
  const list = (S.revHist || []).slice().reverse();
  const pan = h('div', { class: 'revhist', role: 'dialog', 'aria-label': 'Revealed cards history', 'data-role': 'rev-hist' },
    h('div', { class: 'rh-head' }, h('b', null, 'Revealed'), h('small', null, 'latest first'), h('button', { class: 'x', title: 'Close (Esc)', onclick: () => toggleRevHist(false) }, '×')),
    h('div', { class: 'rh-list' }, list.length ? list.map(e => h('div', { class: 'rh-item ' + (e.mine ? 'me' : 'opp') + (e.look ? ' look' : '') },
      h('div', { class: 'rh-l' }, h('span', { class: 'rh-turn' }, 'T' + e.turn), h('span', null, e.label)),
      h('div', { class: 'rh-cards' }, e.cards.map(c => h('div', { class: 'rh-card', 'data-def-id': c.defId, title: c.name }, cardEl({ defId: c.defId, id: null }, { size: 'show', noId: true, defOnly: true }), h('small', null, c.name)))))) : h('p', { class: 'rh-empty' }, 'Nothing revealed yet.')));
  S.el.game.appendChild(pan); S.revHistEl = pan;
}
function refreshRevBadge() { document.querySelectorAll('.revbtn').forEach(b => { let em = b.querySelector('.badge'); if (!em) { em = h('em', { class: 'badge rv' }); b.appendChild(em); } em.textContent = String((S.revHist || []).length); }); if (S.revHistOpen) toggleRevHist(true); }
// --- Ereignisverlauf zum Zurueck-/Vorwaertsblaettern
function evName(id, prevLoc) { const l = (S.loc && S.loc[id]) || (prevLoc && prevLoc[id]); return l && l.card && l.card.defId ? ci(l.card.defId).name : null; }
function evAdd(o) {
  o.id = ++S.evSeq; o.turn = S.view ? S.view.turn : 0; S.evH.push(o);
  if (S.evH.length > 80) { S.evH.shift(); if (S.evPos > 0) S.evPos--; }
  renderEvBar();
}
function revLabel(ev, v, prevLoc) {
  const me = v.me, mine = ev.player === me, n = (ev.cards || []).filter(c => c && c.defId).length;
  const o = ev.sourceId != null ? evName(ev.sourceId, prevLoc) : (ev.sourceName || '');
  const what = ev.type === 'look' ? (ev.from === 'hand' ? ' (hand)' : ev.from === 'trash' ? ' (trash)' : ' (deck)') : (ev.from === 'hand' ? (mine ? ' from your hand' : ' from their hand') : ' from the top of ' + (mine ? 'your deck' : 'their deck'));
  return (o ? o + ': ' : '') + (ev.type === 'look' ? (mine ? 'You look at ' : pn(ev.player) + ' looks at ') : (mine ? 'You reveal ' : pn(ev.player) + ' reveals ')) + n + (n === 1 ? ' card' : ' cards') + what;
}
function recordEvents(pv, v, prevLoc) {
  if (!pv || S.undone || !v || !v.players) return;
  if (!S.evH) { S.evH = []; S.evSeq = 0; S.evPos = -1; S.revHist = []; S.revSeen = {}; }
  const evNew = (v.events || []).filter(e => e.n > (S.evFrom || 0)), me = v.me;
  const pids = {}, nids = {}; (pv.chain || []).forEach(i => { pids[i.id] = i; }); (v.chain || []).forEach(i => { nids[i.id] = i; });
  (v.chain || []).forEach(it => {
    if (pids[it.id]) return; const o = originOf(it), tg = (it.targets || []).slice(0, 4);
    const tn = tg.map(t => evName(t, prevLoc) || (/^bf\d/.test(t) ? bfName(t) : null)).filter(Boolean);
    evAdd({ kind: o.type === 'hand' ? 'play' : o.type, text: captionFor(it) + (tn.length ? ' → ' + tn.join(', ') : ''), why: it.why || '', defId: it.defId, ids: [it.cardId, it.sourceId, it.originId].filter(Boolean), tg, mine: it.controller === me, by: it.controller });
  });
  (pv.chain || []).forEach(it => {
    if (nids[it.id]) return;
    evAdd({ kind: 'resolve', text: (it.defId ? ci(it.defId).name : 'Effect') + ' resolves', defId: it.defId, ids: [it.cardId, it.sourceId].filter(Boolean), tg: (it.targets || []).slice(0, 4), mine: it.controller === me });
  });
  evNew.forEach(e => {
    if (e.type === 'reveal' || e.type === 'look') {
      const cards = (e.cards || []).filter(c => c && c.defId).map(c => ({ defId: c.defId, id: c.id, name: c.name || ci(c.defId).name }));
      if (!cards.length || S.revSeen[e.n]) return; S.revSeen[e.n] = 1;
      if (e.type === 'look' && e.player !== me) return;
      const label = revLabel(e, v, prevLoc);
      S.revHist.push({ n: e.n, turn: v.turn, label, cards, mine: e.player === me, look: e.type === 'look' });
      evAdd({ kind: e.type, text: label, cards, ids: e.sourceId != null ? [e.sourceId] : [], tg: [], mine: e.player === me });
      refreshRevBadge();
    }
  });
  let nd = 0;
  evNew.forEach(e => {
    if (e.type !== 'damage' || !(e.amount > 0) || nd >= 4) return; nd++;
    const tg = (e.targetIds || []).slice(0, 4), src = (e.sourceIds && e.sourceIds.length ? e.sourceIds : [e.sourceId]).filter(Boolean).slice(0, 4);
    const sn = src.map(x => evName(x, prevLoc)).filter(Boolean), tn = tg.map(x => evName(x, prevLoc) || (/^bf\d/.test(x) ? bfName(x) : null)).filter(Boolean);
    evAdd({ kind: 'damage', text: (sn.length ? sn.join(', ') + ' deals ' : 'Damage: ') + e.amount + (tn.length ? ' to ' + tn.join(', ') : ''), ids: src, tg, mine: false });
  });
}
const EV_ICO = { play: '▶', trigger: '✦', ability: '✦', resolve: '✔', reveal: '◉', look: '◎', damage: '⚔' };
function evLive() { S.evPos = -1; renderEvBar(); applyEvHl(); }
function evStep(dir) {
  const n = (S.evH || []).length; if (!n) return;
  if (S.evPos < 0) { if (dir < 0) S.evPos = n - 1; else return; }
  else { S.evPos += dir; if (S.evPos >= n) S.evPos = -1; else if (S.evPos < 0) S.evPos = 0; }
  sfx('click'); renderEvBar(); applyEvHl();
  const e = S.evPos >= 0 ? S.evH[S.evPos] : null; if (e && e.cards && e.cards.length && S.revStay !== false) revealStay(e.text, e.cards);
}
function applyEvHl() {
  if (!S.root) return;
  S.root.querySelectorAll('.ev-hl, .ev-tg').forEach(n => n.classList.remove('ev-hl', 'ev-tg'));
  const e = S.evPos >= 0 && S.evH ? S.evH[S.evPos] : null; if (!e) return;
  const mark = (id, cls) => { const n = S.root.querySelector('.card[data-card-id="' + id + '"]') || S.root.querySelector('.bf[data-target-id="' + id + '"]'); if (n) (n.closest('.cw') || n).classList.add(cls); };
  (e.ids || []).forEach(id => mark(id, 'ev-hl')); (e.tg || []).forEach(id => mark(id, 'ev-tg'));
}
function renderEvBar() {
  if (!S.inGame || !S.el || !S.el.game) return;
  let bar = S.el.evbar; if (!bar || !bar.isConnected) { bar = S.el.evbar = h('div', { class: 'evbar', 'data-role': 'evbar' }); S.el.game.appendChild(bar); }
  const n = (S.evH || []).length, pos = S.evPos, e = pos >= 0 ? S.evH[pos] : null, last = n ? S.evH[n - 1] : null;
  bar.className = 'evbar' + (e ? ' stepping' : '') + (S.stepEv ? ' always' : '') + (!n ? ' empty' : '');
  const show = e || (S.stepEv && last);
  clear(bar);
  bar.append(...[h('button', { class: 'evb', 'data-act': 'ev-prev', title: 'Previous event (←)', disabled: !n || pos === 0, onclick: ev => { ev.stopPropagation(); evStep(-1); } }, '◀'),
    h('span', { class: 'evn' }, e ? (pos + 1) + '/' + n : n ? 'Events' : 'No events'),
    h('button', { class: 'evb', 'data-act': 'ev-next', title: 'Next event (→)', disabled: pos < 0, onclick: ev => { ev.stopPropagation(); evStep(1); } }, '▶'),
    h('button', { class: 'evb recapbtn', 'data-act': 'recap', title: "What happened on the opponent's turn", disabled: !recapEntries().length, onclick: ev => { ev.stopPropagation(); if (S.recapEl) closeRecap(); else showRecap(false); } }, '☰ Recap'),
    e ? h('button', { class: 'evb live', 'data-act': 'ev-live', title: 'Back to live (Esc)', onclick: ev => { ev.stopPropagation(); evLive(); } }, 'LIVE') : null,
    show ? h('div', { class: 'evtxt ' + (e ? e.kind : last.kind) + ((e || last).mine ? ' me' : ' opp') },
      (e || last).defId ? h('span', { class: 'evth', 'data-def-id': (e || last).defId }, cardEl({ defId: (e || last).defId, id: null }, { size: 'tgt', noId: true, defOnly: true })) : null,
      h('span', { class: 'evt' }, h('i', null, EV_ICO[(e || last).kind] || '•'), h('em', { class: 'ev-who ' + ((e || last).mine ? 'me' : 'opp') }, (e || last).mine ? 'You' : (isTeam() ? ((e || last).by != null ? pn((e || last).by) : 'Others') : S.view && S.view.players[1 - S.view.me] ? pn(1 - S.view.me) : 'Opponent')), richText(String((e || last).text || '')), (e || last).why ? h('small', null, (e || last).why) : null)) : null].filter(Boolean));
  let x0 = null;
  bar.onpointerdown = ev => { x0 = ev.clientX; }; bar.onpointerup = ev => { if (x0 == null) return; const dx = ev.clientX - x0; x0 = null; if (Math.abs(dx) > 28) evStep(dx > 0 ? -1 : 1); };   // Handy: nach rechts wischen = zurueck
}

/* ------------------------------------------------------------------ playinfo: WIE wurde gespielt (Chips), Zug-Rueckblick, Brett-Rueckmeldung */
function howFor(cardId, kind) {
  const ev = (S.view && S.view.events) || [];
  for (let i = ev.length - 1; i >= 0; i--) { const e = ev[i]; if (e.how && e.sourceId === cardId && e.how.kind === kind) return e.how; }
  return null;
}
function seatCol(pi) { const v = S.view; if (pi === v.me) return '#5cb8ff'; if (!isTeam(v)) return '#ff7d66'; return ally(pi, v.me) ? '#6ff0a0' : ((pi - v.me + 4) % 4 === 1 ? '#ff7d66' : '#ffb347'); }
function howList(how) {   // [{t, k (CSS-Art), icons?}] in Lesereihenfolge: Besonderheiten zuerst, Kosten zuletzt
  const out = [], add = (k, t, icons) => out.push({ k, t, icons });
  if (how.kind === 'activate') add('abil', 'Ability: ' + String(how.ability || '').slice(0, 90));
  if (how.accelerated) add('acc', 'Accelerated – enters ready'); else if (how.ready) add('acc', 'Enters ready');
  if (how.fromHidden) add('hid', 'From Hidden (was face down)');
  else if (how.fromZone === 'trash') add('zone', 'From trash'); else if (how.fromZone === 'banished') add('zone', 'From banishment'); else if (how.fromZone === 'championZone') add('zone', 'From Champion Zone'); else if (how.fromZone === 'deck') add('zone', 'From deck');
  if (how.ambush) add('acc', 'Ambush');
  if (how.repeat) add('rep', 'Repeat paid ×' + how.repeat);
  if (how.extraPaid) add('cost', 'Additional cost paid');
  if (how.x) add('cost', how.x);
  (how.extraCosts || []).forEach(c => add('cost', c.text));
  if (how.free) add('free', 'Free – no cost paid'); else if (how.viaEffect) add('zone', 'Played by an effect');
  if (how.legion) add('rep', 'Legion active');
  if (how.mode) add('mode', 'Mode: ' + String(how.mode).slice(0, 90));
  if (how.moveTo) add('dest', '→ ' + how.moveTo); else if (how.destName) add('dest', '→ ' + how.destName);
  const tn = chTargetEls({ targets: how.targets || [] }).map(t => t.name); if (tn.length) add('tgt', 'Target' + (tn.length > 1 ? 's' : '') + ': ' + tn.join(', '));
  const q = how.paid;
  if (q && (q.energy || q.recycled.length || q.pool || q.gold || q.xp || q.sources.length)) {
    const icons = [];
    if (q.energy) icons.push(h('b', { class: 'hc-e', title: q.energy + ' Energy' }, '⚡' + q.energy));
    q.recycled.forEach(dm => icons.push(h('span', { class: 'hc-r', title: dm + ' rune recycled' }, domIcon(dm, 13))));
    if (q.pool) icons.push(h('b', null, q.pool + ' Power from pool'));
    if (q.gold) icons.push(h('b', null, 'Gold ×' + q.gold));
    if (q.xp) icons.push(h('b', null, q.xp + ' XP'));
    q.sources.forEach(n => icons.push(h('b', null, n)));
    add('paid', 'Paid', icons);
    if (q.recycled.length) out[out.length - 1].tail = 'recycled ' + q.recycled.join(', ');
  }
  return out;
}
function howChips(how, cls) {
  const l = how ? howList(how) : []; if (!l.length) return null;
  return h('div', { class: 'howchips' + (cls ? ' ' + cls : ''), 'data-role': 'howchips', 'data-how-card': how.cardId, style: { '--pc': seatCol(how.player) } },
    l.map(c => h('span', { class: 'hc hc-' + c.k, title: c.tail ? 'Paid – ' + c.tail : c.t }, c.t, c.icons || null)));
}
function howNotable(how) { return !!how && howList(how).some(c => !/^(paid|dest|tgt)$/.test(c.k)); }
function howFloat(how, r, delay) {   // eigene Karte: leichtere Variante direkt am Feld
  const n = howChips(how, 'float'); if (!n || !S.el.fx) return; S.el.fx.appendChild(n);
  const w = n.offsetWidth, hh = n.offsetHeight; n.style.left = clamp(r.left + r.width / 2 - w / 2, 4, window.innerWidth - w - 4) + 'px'; n.style.top = clamp(r.top - hh - 4, 40, window.innerHeight - hh - 4) + 'px';
  const a = n.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .85 }, { opacity: 0, offset: 1 }], { duration: 2600, delay, fill: 'both' });
  a.addEventListener('finish', () => n.remove()); a.addEventListener('cancel', () => n.remove()); track(a);
}
// Zug-Rueckblick: alles, was die anderen seit meinem letzten Zug getan haben (aus view.events, tp = Zugspieler)
function recapEntries() {
  const v = S.view; if (!v || !v.events) return [];
  let mine = 0; v.events.forEach(e => { if (e.tp === v.me && e.turn > mine && (v.active !== v.me || e.turn < v.turn)) mine = e.turn; });
  const to = v.active === v.me ? v.turn - 1 : v.turn, out = [];
  const nm = id => { const l = S.loc && S.loc[id]; return l && l.card && l.card.defId ? ci(l.card.defId).name : null; };
  const dn = id => { const l = S.loc && S.loc[id]; return l && l.card && l.card.defId || null; };
  v.events.forEach(e => {
    if (!(e.turn > mine && e.turn <= to) || e.player === v.me || e.player == null) return;
    const base = { n: e.n, player: e.player, ids: [], tg: [] };
    if (e.type === 'play' && e.how) out.push(Object.assign(base, { kind: 'play', text: 'plays ' + e.how.name, defId: e.how.defId, how: e.how, ids: [e.sourceId], tg: (e.how.targets || []).concat((e.how.extraCosts || []).map(c => c.id).filter(Boolean)) }));
    else if (e.type === 'activate' && e.how) out.push(Object.assign(base, { kind: 'activate', text: 'activates ' + e.how.name, defId: e.how.defId, how: e.how, ids: [e.sourceId], tg: (e.how.targets || []).slice() }));
    else if (e.type === 'move') {
      const to2 = e.to === 'base' ? 'Base' : bfName(e.to), prev = out[out.length - 1];
      if (prev && prev.kind === 'move' && prev.player === e.player && prev.to === to2) { prev.ids.push(e.sourceId); prev.names.push(e.cardName); prev.text = 'moves ' + prev.names.join(', ') + ' → ' + to2; }
      else out.push(Object.assign(base, { kind: 'move', to: to2, names: [e.cardName], text: 'moves ' + e.cardName + ' → ' + to2, defId: dn(e.sourceId), ids: [e.sourceId] }));
    }
    else if (e.type === 'hide') out.push(Object.assign(base, { kind: 'hide', text: 'hides a card face down at ' + bfName(e.to), ids: [e.to] }));
    else if (e.type === 'conquer') out.push(Object.assign(base, { kind: 'score', text: 'conquers ' + e.cardName, defId: dn((e.targetIds || [])[0]), ids: [e.to] }));
    else if (e.type === 'hold') out.push(Object.assign(base, { kind: 'score', text: 'scores by holding ' + e.cardName, defId: dn((e.targetIds || [])[0]), ids: [e.to] }));
    else if (e.type === 'counter') out.push(Object.assign(base, { kind: 'counter', text: ((e.cardName || nm((e.targetIds || [])[0]) || 'A spell')) + ' is countered', defId: dn((e.targetIds || [])[0]), ids: (e.targetIds || []).slice() }));
  });
  return out;
}
const RECAP_ICO = { play: '▶', activate: '⚡', move: '➜', hide: '◓', score: '★', counter: '✕' };
function closeRecap() { clearTimeout(S.recapT); if (S.recapEl) { S.recapEl.remove(); S.recapEl = null; } }
function recapHl(e) {
  S.root.querySelectorAll('.ev-hl, .ev-tg').forEach(n => n.classList.remove('ev-hl', 'ev-tg'));
  const mark = (id, cls) => { const n = S.root.querySelector('.card[data-card-id="' + id + '"]') || S.root.querySelector('.bf[data-bf="' + id + '"]') || S.root.querySelector('.bf[data-target-id="' + id + '"]'); if (n && !n.closest('.recap')) (n.closest('.cw') || n).classList.add(cls); };
  e.ids.forEach(id => mark(id, 'ev-hl')); e.tg.forEach(id => mark(id, 'ev-tg'));
  clearTimeout(S.recapHlT); S.recapHlT = setTimeout(() => { try { applyEvHl(); } catch (x) { /* ignore */ } }, 2600);
}
function showRecap(auto) {
  closeRecap(); const list = recapEntries(); if (!list.length || !S.el.game) return;
  const v = S.view, team = isTeam(v);
  const pan = h('div', { class: 'recap' + (auto ? ' auto' : ''), 'data-role': 'recap' },
    h('div', { class: 'rc-head' }, h('b', null, team ? 'Since your last turn' : "Opponent's turn"), h('small', null, list.length + (list.length === 1 ? ' action' : ' actions')), h('button', { class: 'x', 'data-act': 'recap-close', title: 'Close (Esc)', onclick: ev => { ev.stopPropagation(); closeRecap(); } }, '×')),
    h('ol', { class: 'rc-list' }, list.map(e => {
      const th = h('span', { class: 'rc-th', 'data-def-id': e.defId || null }, e.defId ? cardEl({ defId: e.defId, id: null }, { size: 'tgt', noId: true, defOnly: true }) : h('i', null, RECAP_ICO[e.kind]));
      const li = h('li', { class: 'rc-item k-' + e.kind, style: { '--pc': seatCol(e.player) } }, th,
        h('div', { class: 'rc-b' }, h('div', { class: 'rc-t' }, h('i', null, RECAP_ICO[e.kind]), ' ', team ? h('em', null, pn(e.player) + ' ') : null, e.text), e.how ? howChips(e.how, 'mini') : null));
      li.addEventListener('click', ev => { ev.stopPropagation(); clearTimeout(S.recapT); pan.classList.remove('auto'); recapHl(e); if (e.defId) { S.hoverEl = th; showPreview(th); pinPreview(); const pr = S.el.preview, pb = pan.getBoundingClientRect(); pr.style.left = Math.max(4, Math.min(pb.right + 8, window.innerWidth - pr.offsetWidth - 4)) + 'px'; } });
      return li;
    })));
  S.el.game.appendChild(pan); S.recapEl = pan;
  const top = S.el.header ? S.el.header.getBoundingClientRect().bottom + 6 : 48; pan.style.top = top + 'px';
  if (auto) { const arm = ms => { clearTimeout(S.recapT); S.recapT = setTimeout(closeRecap, ms); }; arm(Math.min(12000, 5000 + list.length * 900)); pan.addEventListener('pointerenter', () => clearTimeout(S.recapT)); pan.addEventListener('pointerleave', () => { if (pan.classList.contains('auto')) arm(3000); }); }
}
document.addEventListener('pointerdown', e => { if (S.recapEl && !(e.target.closest && e.target.closest('.recap, .preview, .evbar'))) closeRecap(); }, true);   // nie im Weg: erster Griff aufs Brett schliesst
function recapAuto(pv, v) {
  if (!pv || !v || !v.players) return;
  if (v.turn !== S.recapTurn && (v.turn < (S.recapTurn || 0) || v.active !== v.me || v.phase === 'gameover')) { if (v.turn < (S.recapTurn || 0)) S.recapTurn = 0; if (v.active !== v.me) closeRecap(); return; }
  if (v.turn !== S.recapTurn && pv.turn !== v.turn && !v.setup) { S.recapTurn = v.turn; setTimeout(() => { try { if (S.inGame && S.view && S.view.turn === S.recapTurn && !S.recapEl) showRecap(true); } catch (e) { S.fxErr = e; } }, 350); }
}

/* ------------------------------------------------------------------ keyboard */
function onKey(e) {
  if (!S.inGame) { if (e.key === 'Escape' && S.modal) closeModal(); return; }
  const tag = e.target && e.target.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.key === 'Escape') {
    if (S.rvStayEl) { closeRevStay(); return; }
    if (S.recapEl) { closeRecap(); return; }
    if (S.revHistOpen) { toggleRevHist(false); return; }
    if (S.evPos >= 0 && !S.drag && !S.ap && !S.popover && !S.modal) { evLive(); return; }
    if (S.drag) { snapBack(S.drag); endDrag(); return; }
    if (S.ap) { closeAP(); return; }
    if (S.pinned) { hidePreview(); return; }
    if (S.popover) { closePopover(); return; }
    if (S.drawer) { toggleDrawer(false); return; }
    if (S.modal && S.modal.closable) { closeModal(); return; }
    if (S.sel.length) { S.sel = []; refresh(); return; }
    if (S.tsel.length) { S.tsel = []; refresh(); return; }
    const c = document.querySelector('[data-cancel]:not([disabled])'); if (c) c.click();
    return;
  }
  if (typing) return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !S.modal && !S.drag && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); evStep(e.key === 'ArrowLeft' ? -1 : 1); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); doUndo(); return; }
  if (e.key === 'Enter' && tag !== 'BUTTON' && S.view && S.view.decision && S.view.decision.confirmOnly) { const b = document.querySelector('.prompt.confirm-only [data-primary]:not([disabled])'); if (b) { e.preventDefault(); b.click(); } return; }
  if (e.key === ' ' || e.code === 'Space') {
    if (S.session && S.session.handover) { const b = document.querySelector('[data-act="handover"]'); if (b) { e.preventDefault(); b.click(); } return; }
    if (S.holdUntil > performance.now() || S.vq.length) { e.preventDefault(); skipFx(true); skipHold(); return; }
    const b = document.querySelector('.over-host [data-primary]:not([disabled]), .modal [data-primary]:not([disabled]), .prompt [data-primary]:not([disabled]), .decide .dbtn.primary');
    if (b) { e.preventDefault(); b.click(); }
    return;
  }
  if (/^[1-9]$/.test(e.key)) {
    const b = document.querySelector('.decide [data-act="option-' + (+e.key - 1) + '"], .prompt [data-act="option-' + (+e.key - 1) + '"]'); if (b) b.click();
  }
}

RB.UI = { init, layoutHandGroups: t => layoutHandGroups(t, true), _tourStart: tourStart, _fxMode: m => setFxMode(m), moveHandCard, orderedHand, sortHand, setCsz, _S: S, _revealFx: (ev, d, hold) => revealFx(ev, d || 0, hold || holdFor(3000, kk())), hideSplit, splitHalfAt, splitOverlay, splitHover, eyeSlashIcon, _noGuard: () => { S.noGuard = true; S.scnCap = null; }, _pf: { on: () => { S.pf = []; S.pfp = {}; }, get: () => S.pf, parts: () => S.pfp }, _applyView: (v, opp) => applyView(v, !!opp), _skipFx: skipFx, _tempo: setTempo, _renderOnline: () => renderOnline(), _deckToText: deckToText, _importCheck: importCheck, _snd: SND, _openImport: openImport, _efx: EFX, _freezeAt: ms => setTimeout(() => { EFX.frozen = true; document.getAnimations().forEach(a => { try { a.pause(); } catch (e) { /* ignore */ } }); }, ms) };
})(typeof globalThis !== 'undefined' ? globalThis : this);

