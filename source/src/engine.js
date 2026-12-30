(function (root) { const RB = root.RB = root.RB || {};
  if (!RB.Cards && typeof require === 'function') { try { require('./cards.js'); } catch (e) { /* Browser: cards.js wird vorher geladen */ } }
  // RB.Engine - Regel-Engine fuer Riftbound Arena (1v1 Duel). Rein, deterministisch, kein DOM.
  //
  // Aufbau dieser Datei:
  //   1. Hilfsfunktionen (RNG, Log, Zugriff auf Karten/Zonen)
  //   2. Macht, Schluesselwoerter, statische Effekte
  //   3. Kosten und Auto-Pay
  //   4. Ereignisse / ausgeloeste Faehigkeiten (Trigger)
  //   5. Zielauswahl (Spielen + Trigger) und Effekt-Aufloesung (fortsetzbar, als DATEN im Zustand)
  //   6. Engine-Helfer fuer Karteneffekte (E.*)
  //   7. Showdown, Kampf, Punkte, Cleanup
  //   8. Zugablauf
  //   9. Aktionen, legalActions, Hauptschleife (run), applyAction
  //  10. View, cardInfo, Invarianten, Export
  //
  // Fortsetzbarkeit: state.tasks ist ein Stapel von Daten-Objekten ({t:'effect'|'combat', ...}). Jede
  // Entscheidung (state.decision) hat ein Feld `cont`, das sagt, wer die Antwort verarbeitet. Es gibt keine
  // Closures im Zustand; der Zustand ist jederzeit JSON-serialisierbar.
  const defs = RB.Cards.defs, decks = RB.Cards.decks;
  const WIN = 8;   // Standard-Siegpunkte; die tatsaechliche Zahl liefert winScore(state) (Aspirant's Climb: +1)
  // ---- Seats and teams. 2 players (1v1) or 4 players in 2 teams (2v2, Magma Chamber, CR 491). Seat order = turn order, team = seat % 2 (RB.ally).
  const nPl = state => state.players.length;
  const isTeam = state => state.players.length === 4;
  const nextP = (state, p) => (p + 1) % state.players.length;
  const prevP = (state, p) => (p + state.players.length - 1) % state.players.length;
  const ally = RB.ally, foe = RB.foe;
  const mateOf = (state, p) => isTeam(state) ? (p + 2) % 4 : null;
  const foesOf = (state, p) => isTeam(state) ? [(p + 1) % 4, (p + 3) % 4] : [1 - p];
  const allBase = state => [].concat(...state.players.map(q => q.base));
  // CR 491.8.d: points are shared - both teammates always carry the team total
  const addTeamPoints = (state, p, n) => { for (let q = 0; q < state.players.length; q++) if (ally(q, p)) state.players[q].points += n; };
  // CR 491.8.b: a battlefield is scored at most once per team per turn; 491.8.b.1 / 315.2.b.3: not one the teammate controlled in the Scoring Step
  const teamScored = (state, p, bfId) => state.players.some((q, i) => ally(i, p) && q.scoredThisTurn.indexOf(bfId) >= 0);
  const mateHeld = (state, p, bfId) => !!state.allyHeld && state.allyHeld.team === (p & 1) && state.allyHeld.bfs.indexOf(bfId) >= 0;
  // CR 449.2.a/b, 464: in multiplayer, p's units cannot go to a battlefield with a teammate's units, nor into a staged/ongoing combat of others
  function bfClosed(state, p, bfId) {
    if (!isTeam(state) || bfId === 'base') return false;
    const bf = getBf(state, bfId); if (!bf) return false;
    const who = bf.units.filter(u => isUnitCard(u)).map(u => u.controller);
    if (who.some(q => q !== p && ally(q, p))) return true;
    return who.indexOf(p) < 0 && who.some(q => who.some(r => foe(q, r)));
  }
  const isBfId = z => typeof z === 'string' && /^bf[0-9]$/.test(z);
  const isUnitCard = c => { const t = defs[c.defId].type; return t === 'unit' || t === 'token' || !!c.unitGear; };   // c.unitGear = {might, src}: Gear, das (bis auf Weiteres) auch eine Einheit ist (Orianna, Lady of Clockwork)
  const isGearCard = c => defs[c.defId].type === 'gear';
  // Gear im Sinne der Regeln: echte Gear-Karten (inkl. Orianna-Unit-Gear) UND Doppeltyp-Karten 'Unit - Gear' (def.alsoGear, z. B. Patched Porobot). Doppeltypen sind Einheiten (units/Kampf), zaehlen aber fuer alles, was 'Gear' sagt.
  const isGearObj = c => { const d = defs[c.defId]; return d.type === 'gear' || !!d.alsoGear; };
  const isDualUnitGear = c => !!defs[c.defId].alsoGear && defs[c.defId].type === 'unit';
  const isBoardZone = z => z === 'base' || isBfId(z);
  const DOMS = RB.Cards.DOMAINS;

  // ============================ 1. Hilfsfunktionen ============================
  let TAINT = false;
  function rand(state) {
    TAINT = true;
    state.rng = (state.rng + 0x6D2B79F5) | 0; let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const randInt = (state, n) => Math.floor(rand(state) * n);
  function shuffle(state, a) { for (let i = a.length - 1; i > 0; i--) { const j = randInt(state, i + 1); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  // Tiefer Klon (JSON). opts.noLog: Spielprotokoll weglassen (schneller, z.B. fuer KI-Suche)
  function clone(state, opts) {
    if (opts && opts.noLog) { const lg = state.log; state.log = []; try { return JSON.parse(JSON.stringify(state)); } finally { state.log = lg; } }
    return JSON.parse(JSON.stringify(state));
  }
  const pn = (state, p) => state.players[p].name;
  function L(state, player, text, o) {
    const log = state.log;
    const e = { n: (log.length ? log[log.length - 1].n : 0) + 1, turn: state.turn, player, text, kind: (o && o.kind) || 'info' };
    if (o && o.private !== undefined) { e.private = o.private; e.publicText = o.publicText; }
    log.push(e);
    if (log.length > 500) log.splice(0, 100);
  }
  // Strukturierte Ereignisse fuer Animationen: {n, turn, type, player, sourceId, targetIds, amount, from, to, cardName, ...}. Nicht Teil von Undo-Snapshots (eigener Zaehler evSeq).
  // o.private = Spieler, dem das Ereignis voll gehoert; o.pub = Variante fuer den Gegner (fehlt: der Gegner sieht es nicht).
  function EV(state, ev, o) {
    const evs = state.events || (state.events = []); state.evSeq = (state.evSeq || 0) + 1;
    const e = Object.assign({ n: state.evSeq, turn: state.turn, tp: state.active, type: null, player: null, sourceId: null, targetIds: [], amount: null, from: null, to: null, cardName: null }, ev);
    if (o && o.private !== undefined) { e.private = o.private; e.pub = o.pub || null; }
    evs.push(e); if (evs.length > 400) evs.splice(0, 100);
    return e;
  }
  // >>> playinfo (additiv, nur Anzeige): WIE wurde gespielt / aktiviert. Liegt als `how` auf den Ereignissen 'play' und 'activate'.
  let LAST_PAY = null;
  const COST_WORD = { exhaust: 'Exhausted', kill: 'Killed', discard: 'Discarded', recycle: 'Recycled', spendBuff: 'Spent the buff of', banish: 'Banished', returnToHand: 'Returned to hand:', show: 'Revealed' };
  function howCosts(state, specs, chosen) {
    const out = [];
    for (const sp of specs) { if (!sp.cost) continue; for (const id of (chosen[sp.key] || [])) { const c = getCard(state, id); if (!c) continue; const act = sp.costAction || 'exhaust';
      if (act === 'recycle' && (c.zone === 'hand' || c.zone === 'deck')) out.push({ action: act, text: 'Recycled a card from hand' });   // nie eine verdeckte Karte benennen
      else out.push({ action: act, id, text: (COST_WORD[act] || 'Paid with') + ' ' + defs[c.defId].name }); } }
    return out;
  }
  function howChoice(state, d, chosen) {
    const o = {}, k = ['_dest', '_dest2', '_bf'].find(x => chosen[x] && chosen[x].length);
    if (k) { const v = chosen[k][0]; o.moveTo = v === 'base' ? 'Base' : bfName(state, v); }
    if (d && d.modes && chosen._mode) { const m = d.modes[+chosen._mode[0]]; if (m) o.mode = m.text; }
    return o;
  }
  // <<< playinfo
  const curSrc = () => (CUR_TASK && CUR_TASK.cardId) || null;
  const nameOfId = (state, id) => { const c = id ? getCard(state, id) : null; return c ? defs[c.defId].name : null; };
  function newCard(state, defId, owner, zone) {
    return { id: 'c' + (state.nextId++), defId, owner, controller: owner, zone, exhausted: false, damage: 0, buffed: false, stunned: false,
      mods: [], token: false, faceDown: false, playedTurn: 0, attacking: false, defending: false };
  }
  const cardName = c => defs[c.defId].name;
  const getBf = (state, id) => state.battlefields.find(b => b.id === id) || null;
  const bfName = (state, id) => { const b = getBf(state, id); return b ? defs[b.card.defId].name : id; };

  // Alle Karten durchsuchen (fuer getCard)
  function getCard(state, id) {
    for (let p = 0; p < state.players.length; p++) {
      const pl = state.players[p];
      if (pl.legend && pl.legend.id === id) return pl.legend;
      if (pl.extraLegends) for (const x of pl.extraLegends) if (x.id === id) return x;   // Neeko: zusaetzliche Legenden in der Legend Zone
      if (pl.championZone && pl.championZone.id === id) return pl.championZone;
      for (const z of ['hand', 'base', 'trash', 'runes', 'deck', 'banished', 'runeDeck']) { const arr = pl[z]; for (let i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; }
    }
    for (const b of state.battlefields) { if (b.card.id === id) return b.card; for (const u of b.units) if (u.id === id) return u; for (const g of (b.gear || [])) if (g.id === id) return g; for (const h of (b.hidden || [])) if (h.id === id) return h; }
    for (const it of state.chain) if (it.card && it.card.id === id) return it.card;
    for (const t of state.tasks) if (t.card && t.card.id === id) return t.card;
    return null;
  }
  // Container-Array einer Karte (null bei Einzelzonen legend/championZone/chain)
  function containerOf(state, card) {
    const z = card.zone;
    if (isBfId(z)) { const b = getBf(state, z); return b ? (isGearCard(card) && !card.unitGear ? (b.gear = b.gear || []) : b.units) : null; }   // [Deploy]-Gear liegt in b.gear
    if (z === 'hidden') { const b = getBf(state, card.hiddenAt); return b ? b.hidden : null; }
    if (z === 'hand' || z === 'deck' || z === 'trash' || z === 'banished' || z === 'base' || z === 'runes' || z === 'runeDeck') return state.players[z === 'base' ? card.controller : card.owner][z];
    return null;
  }
  // Rule 124: a zone change to or from a Non-Board Zone makes a new object. The card keeps its id (UI/animation); `zc` counts its object generations.
  // Chain items remember the generation of each target (item.tz) - a target with another generation is illegal (rules 359.3.e.2/.4). Board -> board (move, recall) keeps the object.
  const newObject = card => { card.zc = (card.zc || 0) + 1; };
  const targetStamps = (state, ids) => { const o = {}; for (const id of ids) { const c = getCard(state, id); if (c) o[id] = c.zc || 0; } return o; };
  const sameObject = (state, stamps, id) => { if (!stamps || stamps[id] === undefined) return true; const c = getCard(state, id); return !!c && (c.zc || 0) === stamps[id]; };
  function detach(state, card) {
    if (!isBoardZone(card.zone)) newObject(card);   // leaves a Non-Board Zone
    const arr = containerOf(state, card);
    if (arr) { const i = arr.indexOf(card); if (i >= 0) arr.splice(i, 1); return; }
    const pl = state.players[card.owner];
    if (card.zone === 'championZone' && pl.championZone === card) pl.championZone = null;
  }
  function resetCard(card) {
    card.damage = 0; card.buffed = false; card.stunned = false; card.mods = []; card.attacking = false; card.defending = false; card.exhausted = false; card.faceDown = false;
    if (card.unitGear) delete card.unitGear; if (card.buffExtra) card.buffExtra = 0; if (card.moves) card.moves = 0; if (card.damageKill) card.damageKill = false; if (card.showed) delete card.showed; if (card.playUntil) delete card.playUntil; if (card.lastDmg) card.lastDmg = null; if (card.deathPending) card.deathPending = false; if (card.empowered) delete card.empowered; if (card.ctlUntil) card.ctlUntil = null; if (card.mighty !== undefined) delete card.mighty; if (card.attachedTo) delete card.attachedTo; if (card.copyGear !== undefined) { if (!card.token && card.copyOf) card.defId = card.copyOf; delete card.copyGear; if (!card.token) delete card.copyOf; } if (card.named) delete card.named; if (card.mightHi !== undefined) delete card.mightHi; if (card.hiddenAt) { card.hiddenAt = null; card.hiddenTurn = 0; } if (card.hiddenFrom) delete card.hiddenFrom;
  }
  // Karte in eine neue Zone verschieben (Zonenwechsel entfernt Schaden/Buff/Mods/Stun). Token verschwinden.
  // def.replaceTrash(state, src, p, card, from) -> bool: "wuerde eine Karte von p aus einer anderen Zone als dem Main Deck in den Trash gehen, verbanne sie stattdessen" (Endless Riches)
  function trashDest(state, card, from) {
    if (!RB.Cards.flags.replaceTrash || from === 'deck') return 'trash';
    for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.replaceTrash && sd.replaceTrash(state, src, card.owner, card, from)) { staticEffect(state, src, /banish/i, [card.id]); return 'banished'; } }
    return 'trash';
  }
  function moveCardTo(state, card, zone, o) {
    if (zone === 'trash' && !card.token) zone = trashDest(state, card, card.zone);
    const from = card.zone, ctrl = card.controller, wasBoard = isBoardZone(from) && !(o && o.silent);
    if (isBoardZone(from)) { if (isUnitCard(card)) releaseEquipment(state, card); else if (card.attachedTo) unattach(state, card); }
    detach(state, card);
    resetCard(card);
    if (isBoardZone(from) && !isBoardZone(zone)) newObject(card);
    if (card.token && zone !== 'base' && !isBfId(zone)) { card.zone = 'void'; if (wasBoard) fire(state, { type: 'leave', player: ctrl, cardId: card.id, from, to: zone, ctype: defs[card.defId].type, token: true }, card); return; }
    card.zone = zone; card.controller = card.owner;
    const arr = containerOf(state, card);
    if (arr) { if (o && o.top) arr.unshift(card); else arr.push(card); }
    if (wasBoard) fire(state, { type: 'leave', player: ctrl, cardId: card.id, from, to: zone, ctype: defs[card.defId].type }, card);
    if (zone === 'banished') fire(state, { type: 'banished', player: card.owner, cardId: card.id, from });   // "When you banish a card you own" (Zed, Master of Shadows)
  }
  function unitsOnBoard(state) {
    const out = [];
    for (let p = 0; p < state.players.length; p++) for (const c of state.players[p].base) if (isUnitCard(c)) out.push(c);
    for (const b of state.battlefields) for (const c of b.units) out.push(c);
    return out;
  }
  const gearOnBoard = state => { const out = []; for (let p = 0; p < state.players.length; p++) for (const c of state.players[p].base) if (isGearObj(c)) out.push(c); for (const b of state.battlefields) { for (const c of (b.gear || [])) out.push(c); for (const c of b.units) if (isGearObj(c)) out.push(c); } return out; };   // Unit-Gear (b.units) zaehlt auch als Gear
  const gearAtZone = (state, zone) => zone === 'base' ? allBase(state).filter(isGearObj) : ((getBf(state, zone) || {}).gear || []).concat(((getBf(state, zone) || {}).units || []).filter(isGearObj));   // alle Gear (auch fremdes) an einem Ort
  // Alle Permanents (Einheiten + Gear), die Faehigkeiten haben koennen (ohne Legenden/Battlefields)
  const permanents = state => unitsOnBoard(state).concat(gearOnBoard(state).filter(g => !g.unitGear && !isDualUnitGear(g)));   // Unit-Gear nur einmal (als Einheit)
  const hiddenCards = state => { const out = []; for (const b of state.battlefields) for (const h of (b.hidden || [])) out.push(h); return out; };
  const unitsAtBf = state => unitsOnBoard(state).filter(u => u.zone !== 'base');
  function unitsAtZone(state, zone) {
    if (zone === 'base') return allBase(state).filter(isUnitCard);
    const b = getBf(state, zone); return b ? b.units.slice() : [];
  }
  function sourceCards(state) {
    const out = state.players.map(q => q.legend);
    for (const pl of state.players) for (const x of (pl.extraLegends || [])) out.push(x);
    for (let p = 0; p < state.players.length; p++) for (const c of state.players[p].base) if (!c.attachedTo) out.push(c);   // angelegtes Gear: Regeltext inaktiv
    for (const b of state.battlefields) { out.push(b.card); for (const u of b.units) out.push(u); for (const g of (b.gear || [])) out.push(g); }
    if (RB.Cards.flags.copyText) for (const u of copyUnits(state)) out.push(u);   // Svellsongur: der Text der Einheit gilt noch einmal (statische Effekte doppelt)
    return out;
  }
  // Einheiten, deren Text kopiert wird (je angelegtem Equipment mit def.copyText einmal)
  function copyUnits(state) {
    const out = [];
    for (let q = 0; q < state.players.length; q++) for (const g of state.players[q].base) if (g.attachedTo && defs[g.defId].copyText) { const u = getCard(state, g.attachedTo); if (u && isUnitCard(u) && isBoardZone(u.zone)) out.push(u); }
    return out;
  }
  // Anzahl angelegter Equipment mit def.copyText ("copy that unit's text"): der Text der Einheit zaehlt so oft zusaetzlich
  function copyCount(state, unit) { let n = 0; for (const g of equipmentOf(state, unit)) if (defs[g.defId].copyText) n++; return n; }
  // Kontrolleur einer statischen Quelle: bei Battlefield-Karten der kontrollierende Spieler (oder null), sonst der Kontrolleur der Karte
  function ctrlOfSource(state, src) { for (const b of state.battlefields) if (b.card === src) return b.controller; return src.controller; }
  function otherUnit(state, id) { return getCard(state, id); }

  // ============================ 2. Macht & Schluesselwoerter ============================
  function inCombat(state) { return !!(state.showdown && state.showdown.combat); }
  const NUMERIC_KWS = { Assault: 1, Shield: 1, Deflect: 1, Hunt: 1, Disarm: 1 };   // mehrfach verliehenes [Assault] ohne Zahl zaehlt addiert (Ancient Warmonger, Lucian)
  let grantDepth = 0;
  // Von statischen Quellen (def.grants) verliehene Schluesselwoerter; Rekursion (Mighty/Macht <-> Schluesselwoerter) wird abgeschnitten.
  function grantedKws(state, card) {
    if (!RB.Cards.flags.grants || grantDepth > 0 || !state) return [];
    const out = []; grantDepth++;
    try { for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.grants) { const g = sd.grants(state, src, card); if (g) for (const k of g) out.push(k); } } } finally { grantDepth--; }
    return out;
  }
  function kwValue(state, card, kw) {
    const v = defs[card.defId].keywords[kw]; let tot = v === true ? 1 : (v || 0); let isNum = typeof v === 'number';
    const add = s => { const parts = s.split(' '); if (parts[0] === kw) { tot += parts[1] ? +parts[1] : 1; if (parts[1]) isNum = true; } };
    for (const m of card.mods) if (m.keywords) for (const s of m.keywords) add(s);
    if (isBoardZone(card.zone)) { for (const s of grantedKws(state, card)) add(s); for (const s of equipKws(state, card)) add(s); if (card.empowered && defs[card.defId].empoweredKws) for (const s of defs[card.defId].empoweredKws) add(s); }   // [Empowered][>] I have [Kw]
    if (tot && v && RB.Cards.flags.copyText && isBoardZone(card.zone) && isUnitCard(card)) tot += (v === true ? 1 : v) * copyCount(state, card);   // Svellsongur: aufgedruckte Schluesselwoerter zaehlen noch einmal (Zahlen addieren sich)
    if (!tot) return false; return (isNum || (tot > 1 && NUMERIC_KWS[kw])) ? tot : true;
  }
  function hasKeyword(state, card, kw) { return kwValue(state, card, kw); }
  const isMighty = (state, card) => getMight(state, card) >= 5;
  function getMight(state, card) {
    const d = defs[card.defId]; let m = card.unitGear ? card.unitGear.might : (d.might || 0);
    for (let i = card.mods.length - 1; i >= 0; i--) if (card.mods[i].baseMight !== undefined) { m = card.mods[i].baseMight; break; }   // "my base Might becomes N this turn" (letzte Angabe gilt)
    if (card.buffed) { m += 1 + (card.buffExtra || 0); if (card.controller !== undefined && plMods(state, card.controller, 'buffBonus').length) m += plMods(state, card.controller, 'buffBonus').reduce((s, x) => s + x.n, 0); }
    if (state && isBoardZone(card.zone) && isUnitCard(card)) m += equipBonus(state, card);
    if (card.empowered && defs[card.defId].empoweredMight && isBoardZone(card.zone)) m += defs[card.defId].empoweredMight;   // [Empowered][>] I have +N [S]
    let floor = 0;
    for (const mod of card.mods) { if (mod.might) m += mod.might; if (mod.floor) floor = Math.max(floor, mod.floor); }
    if (inCombat(state)) {
      if (card.attacking) { const a = kwValue(state, card, 'Assault'); if (a) m += (a === true ? 1 : a); }
      if (card.defending) { const s = kwValue(state, card, 'Shield'); if (s) m += (s === true ? 1 : s); }
    }
    if (isBoardZone(card.zone)) for (const src of sourceCards(state)) {
      const sd = defs[src.defId];
      if (sd.mightMod) { const r = sd.mightMod(state, src, card); if (r && typeof r === 'object') { m += r.delta || 0; if (r.floor) floor = Math.max(floor, r.floor); } else if (r) m += r; }
    }
    if (floor && m < floor) m = floor;
    if (m < 0) m = 0;   // Macht ist nie negativ (Anzeige/Kampfschaden)
    return m;
  }
  // "Einheiten koennen nicht in die Basis ziehen": Battlefield-Karte (gilt fuer Einheiten dort) oder Einheit/Gear auf dem Brett (gilt fuer ALLE Einheiten beider Spieler, Minotaur Reckoner)
  function blocksMoveToBase(state, card) {
    if (!card || !isBfId(card.zone)) return false;
    if (defs[card.defId].cantMoveToBase) return true;   // "I can't move to base" (nur die Einheit selbst, Determined Sentry)
    const b = getBf(state, card.zone); if (b && defs[b.card.defId].blocksMoveToBase) return true;
    for (const x of unitsOnBoard(state)) if (defs[x.defId].blocksMoveToBase) return true;
    for (const x of gearOnBoard(state)) if (!x.attachedTo && defs[x.defId].blocksMoveToBase) return true;
    return false;
  }
  // Ersatzeffekte fuer Zauber/Faehigkeiten, die `card` WAEHLEN: def.replaceEffect(state, src, card, kind 'stun'|'mightDown'|'returnToHand', by) -> true (entfaellt) | Mod-Objekt (wird stattdessen angewandt)  (Gangplank, Naval)
  // def.mightPenaltyBonus(state, src, {controller, by, target}) -> n: negative Macht-Mods des Zaubers/der Faehigkeit sind n staerker (Mel, Newly Awakened)
  function taskChooses(card) { const t = CUR_TASK; if (!t || !t.choices) return false; for (const k in t.choices) if (k[0] !== '_' && t.choices[k].indexOf(card.id) >= 0) return true; return false; }
  function replacedEffect(state, card, kind) {
    if (!RB.Cards.flags.replaceEffect || !CUR_TASK || !CAUSE || !taskChooses(card)) return false;
    for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (!sd.replaceEffect) continue; const r = sd.replaceEffect(state, src, card, kind, CAUSE.by); if (r) { staticEffect(state, src, /instead|would|can't|cannot|choose/i, [card.id]); if (r !== true) card.mods.push(Object.assign({}, r)); return true; } }
    return false;
  }
  function addMod(card, mod) {
    if (CUR_TASK && CUR_STATE && CAUSE && mod.might < 0 && taskChooses(card)) {
      const st = CUR_STATE;
      if (replacedEffect(st, card, 'mightDown')) return;
      if (RB.Cards.flags.mightPenaltyBonus) { let extra = 0; for (const src of sourceCards(st)) { const sd = defs[src.defId]; if (sd.mightPenaltyBonus) extra += sd.mightPenaltyBonus(st, src, { controller: CAUSE.ctrl, by: CAUSE.by, target: card }) || 0; } if (extra) mod = Object.assign({}, mod, { might: mod.might - extra }); }
    }
    card.mods.push(Object.assign(CUR_TASK && CUR_TASK.defId ? { srcDef: CUR_TASK.defId, srcId: CUR_TASK.cardId || null } : {}, mod));
    if (CUR_STATE && mod.might && isBoardZone(card.zone)) EV(CUR_STATE, { type: 'mightChange', player: card.controller, sourceId: CUR_TASK && CUR_TASK.cardId || null, sourceName: CUR_TASK && CUR_TASK.defId ? defs[CUR_TASK.defId].name : null, targetIds: [card.id], amount: mod.might, cardName: defs[card.defId].name, until: mod.until || null });
    if (CUR_STATE && mod.might < 0 && isBoardZone(card.zone) && isUnitCard(card)) fire(CUR_STATE, { type: 'mightReduced', player: CAUSE && CAUSE.ctrl !== undefined ? CAUSE.ctrl : card.controller, by: CAUSE && CAUSE.ctrl !== undefined ? CAUSE.ctrl : null, cardId: card.id, targetCtrl: card.controller, bf: card.zone, n: -mod.might });   // Ereignis mightReduced (Ahri, Confident)
  }
  // ---- Equipment / Attach (Spiritforged). Modell: angelegtes Gear bleibt in der Basis seines Kontrolleurs (zone 'base') und traegt gear.attachedTo = id der Einheit.
  // Es teilt den Ort der Einheit, gibt ihr den Might-Bonus (def.might) und def.gives (Schluesselwoerter) und def.equipTriggers; sein eigener Regeltext ist inaktiv.
  // Verlaesst die Einheit das Brett, loest sich das Gear (bleibt in der Basis, unangelegt). Gear in fremder Basis/auf Battlefields gibt es in diesem Modell nicht.
  const isEquipment = c => isGearCard(c) && !!(defs[c.defId].equip || defs[c.defId].tags.indexOf('Equipment') >= 0);
  function equipmentOf(state, unit) {
    const out = []; for (let p = 0; p < state.players.length; p++) for (const c of state.players[p].base) if (c.attachedTo === unit.id) out.push(c); return out;
  }
  function equipBonus(state, unit) {
    const eq = equipmentOf(state, unit); if (!eq.length) return 0;
    let n = 0; for (const g of eq) { const gd = defs[g.defId]; n += gd.might || 0; if (gd.equipMightExtra) n += gd.equipMightExtra(state, g, unit) || 0; }   // equipMightExtra: bedingter Zusatz-Might (Brutalizer, Hand Hammer, Soul Sword)
    const ud = defs[unit.defId]; if (ud.equipBonusMult) n *= ud.equipBonusMult(state, unit) || 1;   // Gearhead: doppelter Bonus
    return n;
  }
  function equipKws(state, unit) {
    const out = []; if (!isUnitCard(unit)) return out;
    for (const g of equipmentOf(state, unit)) { const gv = defs[g.defId].gives; if (gv) for (const k of gv) out.push(k); }
    if (RB.Cards.flags.givesHere) for (let p = 0; p < state.players.length; p++) for (const g of state.players[p].base) {   // givesHere (Shurelya's Requiem): "Your units here have ..." - Einheiten des Gear-Kontrolleurs am Ort der angelegten Einheit
      const gh = g.attachedTo && defs[g.defId].givesHere; if (!gh || g.controller !== unit.controller) continue;
      const host = getCard(state, g.attachedTo); if (host && host.zone === unit.zone && isBoardZone(host.zone)) for (const k of gh) out.push(k); }
    return out;
  }
  function releaseEquipment(state, unit) { for (const g of equipmentOf(state, unit)) unattach(state, g); }
  function unattach(state, gear) {
    if (!gear.attachedTo) return false;
    const uid = gear.attachedTo; delete gear.attachedTo;
    { const hu = getCard(state, uid); if (hu && hu.copyGear === gear.id) { if (hu.copyOf) hu.defId = hu.copyOf; delete hu.copyOf; delete hu.copyGear; } }   // die Kopie (setCopy) endet mit dem Anlegen
    fire(state, { type: 'detach', player: gear.controller, cardId: uid, gearId: gear.id });
    return true;
  }
  // gear an unit anlegen (loest ein vorher angelegtes Gear erst). Einheit und Gear muessen auf dem Brett sein; Gear liegt in einer Basis.
  function attach(state, gear, unit, by) {
    if (!gear || !unit || !isGearCard(gear) || !isUnitCard(unit) || gear.zone !== 'base' || !isBoardZone(unit.zone)) return false;
    if (gear.attachedTo === unit.id) return false;
    if (gear.attachedTo) unattach(state, gear);
    gear.attachedTo = unit.id; gear.attachTurn = state.turn;
    L(state, gear.controller, cardName(gear) + ' is attached to ' + cardName(unit) + '.', { kind: 'effect' });
    fire(state, { type: 'attach', player: by === undefined ? gear.controller : by, cardId: unit.id, gearId: gear.id });
    return true;
  }
  // Equip-Kosten eines Gears als Zahlungsobjekt ({energy, power, domains, any, recycleTrash?, sacUnit?}); null, wenn das Gear keine Equip-Kosten hat
  function equipCost(state, p, gear, o) {
    const eq = defs[gear.defId].equip; if (!eq) return null; o = o || {};
    const c = { energy: eq.energy || 0, power: eq.power || 0, any: eq.any || 0, domains: eq.power ? defs[gear.defId].domains.slice() : [] };
    if (eq.recycleTrash) c.recycleTrash = eq.recycleTrash; if (eq.sacUnit) c.sacUnit = true; if (eq.xp) c.xp = eq.xp;
    for (let i = 0; i < (o.reduceAny || 0); i++) { if (c.power > 0) c.power--; else if (c.any > 0) c.any--; }
    return c;
  }
  // [Quick-Draw]: eigenes Schluesselwort oder von einer Quelle fuer Karten in der Hand verliehen (def.handGrants)
  function hasQuickDraw(state, p, card) {
    if (kwValue(state, card, 'QuickDraw')) return true;
    if (!RB.Cards.flags.handGrants || card.zone !== 'hand') return false;
    return sourceCards(state).some(src => src.controller === p && defs[src.defId].handGrants && (defs[src.defId].handGrants(state, src, card) || []).indexOf('QuickDraw') >= 0);
  }
  // def.handGrants(state, src, card) -> ['QuickDraw' | 'Reaction' | 'Action']: Schluesselwoerter fuer Karten in der Hand des Kontrolleurs der Quelle
  function handGrant(state, p, card) {
    if (!RB.Cards.flags.handGrants || card.zone !== 'hand') return null;
    let r = null; for (const src of sourceCards(state)) { if (src.controller !== p || !defs[src.defId].handGrants) continue; for (const k of (defs[src.defId].handGrants(state, src, card) || [])) (r = r || {})[k] = true; }
    return r;
  }
  // Spieler-Modifikatoren (z.B. "der naechste Zauber kostet 5 weniger"): pl.mods = [{type, ...}], werden am Zugende geleert
  function plMods(state, p, type) { const pl = state.players[p]; return pl.mods ? pl.mods.filter(m => m.type === type) : []; }
  function addPlMod(state, p, mod) { const pl = state.players[p]; (pl.mods = pl.mods || []).push(Object.assign({}, mod)); }
  function consumePlMod(state, p, mod) { const pl = state.players[p]; const i = pl.mods ? pl.mods.indexOf(mod) : -1; if (i >= 0) pl.mods.splice(i, 1); }
  const turnFlag = (state, k) => !!(state.turnFlags && state.turnFlags[k]);
  function setTurnFlag(state, k, v) { state.turnFlags = state.turnFlags || {}; state.turnFlags[k] = v === undefined ? 1 : v; }
  // Gesamt-Siegpunktzahl (Standard 8, Aspirant's Climb +1)
  function winScore(state) {
    let n = isTeam(state) ? 11 : WIN; for (const b of state.battlefields) { const d = defs[b.card.defId]; if (d.winScoreMod) n += d.winScoreMod(state, b.card); }
    for (const c of sourceCards(state)) { const d = defs[c.defId]; if (d.winScoreMod && c.zone !== 'bf0' && c.zone !== 'bf1' && c.zone !== 'bf2') n += d.winScoreMod(state, c); }
    return n;
  }
  const spellDiscount = (state, p) => {
    let n = 0; for (const u of state.players[p].base.concat(...state.battlefields.map(b => b.units))) { if (u.controller !== p) continue; const d = defs[u.defId]; if (d.spellDiscount) n += d.spellDiscount(state, u); } return n;
  };

  // ============================ 3. Kosten & Auto-Pay ============================
  // cost = {energy, power, domains:[..], any}   power: Power einer der Domaenen; any: Power beliebiger Domaene
  // opts (4. Parameter, oder boolean = accelerate): {accelerate, extra, hidden, ignoreEnergy, ignorePower, reduceEnergy, reducePower, nextSpell}
  function costCtx(state, p, card, o) {
    return { state, E, controller: p, oppIdx: nextP(state, p), me: state.players[p], opp: state.players[nextP(state, p)], card, defId: card.defId, def: defs[card.defId], paid: !!(o && o.extra), legion: state.players[p].playedThisTurn >= 1 };
  }
  function costOf(state, p, card, o) {
    if (typeof o === 'boolean') o = { accelerate: o }; o = o || {};
    const d = defs[card.defId];
    if (o.hidden) {   // Hidden-Karten kosten nichts; Kostenauren fuer beide Spieler (Mystic Vortex: Reaction-Karten, auch Hidden) gelten trotzdem
      let any = 0;
      if (RB.Cards.flags.allCostAura) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.allCostAura) { const r = sd.allCostAura(state, src, p, card, o); if (r && r.any > 0) any += r.any; } }
      let energy = 0, power = 0, xp = 0;   // optionale Zusatzkosten (Accelerate, Repeat/extra) bleiben auch beim Spielen aus Hidden bezahlbar
      if (o.accelerate) { energy += 1; power += 1; }
      if (o.extra) { const ec = extraCostOf(state, p, card); if (ec) { energy += ec.energy; power += ec.power; any += ec.any; xp += ec.xp || 0; } }
      return { energy, power, domains: d.domains.slice(), any, xp };
    }
    let energy = d.energy || 0, power = d.power || 0, any = 0, xp = 0, once = null;
    if (o.alt) { energy = o.alt.energy || 0; power = o.alt.power || 0; any = o.alt.any || 0; }   // Alternativkosten (def.altCost): ersetzen die aufgedruckten Kosten (Jhin, Undying Legion)
    let addE = 0, addP = 0;
    if (o.accelerate) { energy += 1; power += 1; addE += 1; addP += 1; }
    if (o.xAny) any += o.xAny;   // frei gewaehlte Zusatzkosten X (Chronobreak, Curtain Call)
    if (o.xEnergy) energy += o.xEnergy;
    if (o.auraAny) any += o.auraAny;   // Zusatzkosten eines Battlefields (Dragon Roost)
    if (o.extra) { const ec = extraCostOf(state, p, card); if (ec) { energy += ec.energy; power += ec.power; any += ec.any; xp += ec.xp || 0; addE += ec.energy; addP += ec.power; } }
    if (d.costMod) { const r = d.costMod(costCtx(state, p, card, o)); if (r) { energy = Math.max(0, energy + (r.energy || 0)); power = Math.max(0, power + (r.power || 0)); } }
    if (d.targetCostMod && o.targets && o.targets.length) { const r = d.targetCostMod(state, p, card, o.targets.slice()); if (r) { energy = Math.max(0, energy + (r.energy || 0)); power = Math.max(0, power + (r.power || 0)); } }   // Kosten haengen von den gewaehlten Zielen ab (Undying Loyalty)
    if (d.type === 'spell') { const disc = spellDiscount(state, p); if (disc && energy >= 1) energy = Math.max(1, energy - disc); }
    // Auren: costAura (eigene Quellen, Energie und [A]), enemyCostAura (Quellen des Gegners: "enemy spells cost more"), targetCostAura (haengt von den gewaehlten Zielen ab, o.targets)
    const either = n => { for (let i = 0; i < n; i++) { if (energy > 0) energy--; else if (power > 0) power--; } };
    if (RB.Cards.flags.costAura || RB.Cards.flags.enemyCostAura || RB.Cards.flags.targetCostAura || RB.Cards.flags.allCostAura || RB.Cards.flags.allTargetCostAura) for (const src of sourceCards(state)) {
      const sd = defs[src.defId], cs = ctrlOfSource(state, src);
      if (sd.costAura && cs === p) {
        const r = (r0 => (r0 && r0.oncePerTurn && turnFlag(state, 'costOnce:' + src.id)) ? null : r0)(sd.costAura(state, src, p, card, o));   // oncePerTurn: nur einmal je Zug, verbraucht beim tatsaechlichen Spielen (finalizePlay)
        if (r) { const e0 = energy, p0 = power, a0 = any; if (r.energy && energy >= 1) energy = Math.max(r.min === undefined ? 1 : r.min, energy + r.energy); if (r.any) { if (r.any > 0) any += r.any; else power = Math.max(0, power + r.any); }
          if (r.oncePerTurn && (energy < e0 || power < p0 || any < a0)) (once = once || []).push(src.id); }
      }
      if (sd.enemyCostAura && foe(cs, p)) {
        const r = sd.enemyCostAura(state, src, p, card, o);
        if (r) { if (r.energy) energy = Math.max(0, energy + r.energy); if (r.any) { if (r.any > 0) any += r.any; else power = Math.max(0, power + r.any); } }
      }
      if (sd.targetCostAura && cs === p && o.targets && o.targets.length) {
        const r = sd.targetCostAura(state, src, p, card, o.targets.slice());
        if (r) { if (r.energy) energy = Math.max(0, energy + r.energy); if (r.either) either(r.either); }
      }
      if (sd.allCostAura) {   // gilt fuer BEIDE Spieler unabhaengig vom Kontrolleur (Mystic Vortex: +[A] fuer Reaction-Karten in Showdowns hier)
        const r = sd.allCostAura(state, src, p, card, o);
        if (r) { if (r.energy) energy = Math.max(0, energy + r.energy); if (r.any) { if (r.any > 0) any += r.any; else power = Math.max(0, power + r.any); } }
      }
      if (sd.allTargetCostAura && o.targets && o.targets.length) {   // wie targetCostAura fuer beide Spieler, auch mit `any` (Sandswept Tomb)
        const r = sd.allTargetCostAura(state, src, p, card, o.targets.slice());
        if (r) { if (r.energy) energy = Math.max(0, energy + r.energy); if (r.either) either(r.either); if (r.any) { if (r.any > 0) any += r.any; else power = Math.max(0, power + r.any); } }
      }
    }
    if (d.type === 'spell') for (const m of plMods(state, p, 'spellDiscount')) energy = Math.max(0, energy - m.n);
    { const nd = plMods(state, p, 'nextCardDiscount')[0]; if (nd && !o.noNext) { energy = Math.max(0, energy - (nd.reduceEnergy || 0)); power = Math.max(0, power - (nd.reducePower || 0)); } }   // "your next card costs [2][A][A] less": naechste Karte aus JEDER Zone (Astral Heron)
    if (d.type === 'unit' && !card.token) for (const m of plMods(state, p, 'unitCostUp')) energy += m.n;   // "your non-token units cost [1] more this turn" (Vaults of Helia)
    // Zugweite einmalige Spielerlaubnis mit Ermaessigung (Jayce): nur fuer Karten aus der Hand
    { const pd = playDiscountFor(state, p, card); if (pd) { if (pd.ignoreEnergy) energy = 0; else energy = Math.max(0, energy - (pd.reduceEnergy || 0)); if (pd.ignorePower) power = 0; else power = Math.max(0, power - (pd.reducePower || 0)); } }
    energy = Math.max(0, energy - (o.reduceEnergy || 0)); power = Math.max(0, power - (o.reducePower || 0));
    // "Ignoring its cost" betrifft nur die Grundkosten: optionale Zusatzkosten (Accelerate [1][A], Repeat/extra) bleiben zu zahlen
    if (o.ignoreEnergy) energy = Math.min(energy, addE); if (o.ignorePower) power = Math.min(power, addP);
    return { energy, power, domains: d.domains.slice(), any, xp, once };
  }
  // Spielermodifikator 'playDiscount' ({ctype, maxEnergy, ignoreEnergy, ignorePower, reduceEnergy, reducePower, zone: 'hand'}): "this turn, you may play a gear with Energy cost <= 7 from hand, ignoring its Energy cost".
  // Gilt einmal (wird beim Spielen verbraucht) und nur, wenn die Karte dadurch wirklich billiger wird.
  function playDiscountFor(state, p, card) {
    const d = defs[card.defId], pl = state.players[p]; if (!pl.mods || !pl.mods.length) return null;
    for (const m of pl.mods) {
      if (m.type !== 'playDiscount' || (m.zone || 'hand') !== card.zone) continue;
      if (m.ctype && m.ctype !== d.type) continue; if (m.maxEnergy !== undefined && (d.energy || 0) > m.maxEnergy) continue;
      if (!((m.ignoreEnergy && (d.energy || 0) > 0) || m.reduceEnergy || (m.ignorePower && (d.power || 0) > 0) || m.reducePower)) continue;
      return m;
    }
    return null;
  }
  // Optionale Zusatzkosten (def.extraCost, [Repeat]; Temporal Portal: Repeat gleich den eigenen Kosten) nach Auren (def.extraCostAura). null, wenn es keine gibt.
  // def.grantsRepeat(state, src, p, card) -> {energy, power, any} | null: statisch verliehenes [Repeat] mit eigenen Kosten (Syndra, Transcendent)
  function grantedRepeatCost(state, p, card) {
    const d = defs[card.defId]; if (d.type !== 'spell' || d.repeat || d.extraCost || !RB.Cards.flags.grantsRepeat) return null;
    for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.grantsRepeat && ctrlOfSource(state, src) === p) { const r = sd.grantsRepeat(state, src, p, card); if (r) return r; } }
    return null;
  }
  function repeatGranted(state, p, card) { const d = defs[card.defId]; return d.type === 'spell' && !d.repeat && !d.extraCost && (plMods(state, p, 'grantRepeat').length > 0 || !!grantedRepeatCost(state, p, card)); }
  function extraCostOf(state, p, card) {
    const d = defs[card.defId]; let ec = null;
    if (d.extraCost) { if (d.extraCostOk && !d.extraCostOk(state, p, card)) return null; ec = { energy: d.extraCost.energy || 0, power: d.extraCost.power || 0, any: d.extraCost.any || 0, xp: d.extraCost.xp || 0 }; }   // extraCostOk: Zusatzkosten nur anbieten, wenn wahr (Crescent Guardian)
    else if (repeatGranted(state, p, card)) { const gr = plMods(state, p, 'grantRepeat').length ? null : grantedRepeatCost(state, p, card); ec = gr ? { energy: gr.energy || 0, power: gr.power || 0, any: gr.any || 0 } : { energy: d.energy || 0, power: d.power || 0, any: 0 }; }
    if (!ec) return null;
    if (RB.Cards.flags.extraCostAura) for (const src of sourceCards(state)) {
      const sd = defs[src.defId]; if (!sd.extraCostAura || ctrlOfSource(state, src) !== p) continue;
      const r = sd.extraCostAura(state, src, p, card, { repeat: !!(d.repeat || repeatGranted(state, p, card)) }); if (!r) continue;
      if (r.energy) ec.energy = Math.max(0, ec.energy + r.energy);
      if (r.any) ec.any = Math.max(0, ec.any + r.any);
      if (r.either) { for (let i = 0; i < r.either; i++) { if (ec.energy > 0) ec.energy--; else if (ec.any > 0) ec.any--; else if (ec.power > 0) ec.power--; } }
    }
    return ec;
  }
  // Faehigkeiten einer Karte (eigene + von Heimerdinger kopierte [T]-Faehigkeiten). idx = Index in dieser Liste (Aktion.ability)
  // Faehigkeit anhand (defId, hookIdx): hookIdx >= 2000 = von einer statischen Quelle verliehene Faehigkeit (def.grantsActivated.abilities[hookIdx - 2000])
  const abilityOf = (defId, idx) => idx >= 4000 ? defs[defId].modActivated[idx - 4000] : idx >= 2000 ? defs[defId].grantsActivated.abilities[idx - 2000] : defs[defId].activated[idx];
  // Quellen mit def.grantsActivated = { to(state, src, host) -> bool, abilities: [aktivierte Faehigkeit ...] } ("friendly legends have '[T]: ...'")
  function grantedAbilities(state, card, out) {
    const chk = src => { const g = defs[src.defId].grantsActivated; if (g && g.to(state, src, card)) g.abilities.forEach((ab, i) => out.push({ ab, defId: src.defId, hookIdx: 2000 + i, idx: out.length, granted: true })); };
    for (let q = 0; q < state.players.length; q++) { chk(state.players[q].legend); for (const c of state.players[q].base) if (!c.attachedTo) chk(c); }
    for (const b of state.battlefields) { chk(b.card); for (const u of b.units) chk(u); for (const g of (b.gear || [])) chk(g); }
  }
  function abilitiesOf(state, card) {
    const d = defs[card.defId], out = [];
    if (card.attachedTo) return out;   // angelegtes Gear: Regeltext (auch Faehigkeiten) inaktiv
    (d.activated || []).forEach((ab, i) => out.push({ ab, defId: card.defId, hookIdx: i, idx: out.length }));
    if (RB.Cards.flags.copyText && isUnitCard(card) && isBoardZone(card.zone)) for (let k = copyCount(state, card); k > 0; k--) (d.activated || []).forEach((ab, i) => out.push({ ab, defId: card.defId, hookIdx: i, idx: out.length, dup: true }));   // Svellsongur: Text der Einheit noch einmal
    if (RB.Cards.flags.grantsActivated) grantedAbilities(state, card, out);
    if (isBoardZone(card.zone)) for (const m of card.mods) if (m.act) out.push({ ab: defs[m.act.defId].modActivated[m.act.idx], defId: m.act.defId, hookIdx: 4000 + m.act.idx, idx: out.length });   // bis Zugende verliehene Faehigkeit: E.addMod(unit, {act: {defId, idx}, until}) + def.modActivated (Dominus)
    if (d.copyActivated && isBoardZone(card.zone)) {
      const srcs = [state.players[card.controller].legend].concat(permanents(state).filter(c => c.controller === card.controller && c !== card)).sort((a, b) => a.id < b.id ? -1 : 1);
      for (const s of srcs) (defs[s.defId].activated || []).forEach((ab, i) => { if (ab.cost && ab.cost.exhaust) out.push({ ab, defId: s.defId, hookIdx: i, idx: out.length, copied: true }); });
    }
    return out;
  }
  function abilityHost(state, p) { const out = [state.players[p].legend].concat(state.players[p].extraLegends || []); for (const c of permanents(state)) if (c.controller === p && !c.attachedTo) out.push(c); return out; }
  const costKeys = c => Object.keys(c || {}).filter(k => c[k]);
  // Mana-Quellen (Seals, Energy Conduit, Lux, Legenden): nur reine Erschoepfen-Faehigkeiten ohne weitere Kosten; werden bei Bedarf automatisch benutzt
  // Mana-Ertrag einer Faehigkeit inkl. statischer Zusaetze (def.manaBonus(state, src, hostCard, mana) -> {energy, power}: "your Gold [Add] an additional [1]")
  function manaOf(state, host, ab) {
    const m = Object.assign({}, ab.mana);
    if (RB.Cards.flags.manaBonus) for (const src of sourceCards(state)) {
      const sd = defs[src.defId]; if (!sd.manaBonus || ctrlOfSource(state, src) !== host.controller) continue;
      const r = sd.manaBonus(state, src, host, m); if (r) { if (r.energy) m.energy = (m.energy || 0) + r.energy; if (r.power) m.power = (m.power || 0) + r.power; }
    }
    return m;
  }
  // kind: true = Zauber, 'gear' = Gear spielen / Gear-Faehigkeit, false = sonst (zweckgebundenes Mana: mana.spellsOnly, mana.gearOnly)
  const payKind = card => { const t = defs[card.defId].type; return t === 'spell' ? true : t === 'gear' ? 'gear' : t === 'unit' ? 'unit' : false; };
  const abilityKind = host => { const k = payKind(host); return k === 'gear' || k === 'unit' ? k : false; };   // Zahlungsart fuer Faehigkeiten (zweckgebundenes Mana: gearOnly, unitsOnly)
  function manaSources(state, p, isSpell) {
    const out = [];
    for (const u of abilityHost(state, p)) {
      if (u.exhausted) continue;
      abilitiesOf(state, u).forEach(a => {
        const ab = a.ab; if (!ab.mana || ab.mana.noAuto) return;
        const ck = costKeys(ab.cost); if (ck.indexOf('exhaust') < 0 || ck.some(k => k !== 'exhaust' && k !== 'killSelf')) return;
        if (ab.mana.spellsOnly && isSpell !== true) return;
        if (ab.mana.gearOnly && isSpell !== 'gear') return;
        if (ab.mana.unitsOnly && isSpell !== 'unit') return;
        if (ab.mana.showdownOnly && !state.showdown) return;
        if (ab.condition) { const ctx = makeCtx(state, { controller: p, defId: a.defId, cardId: u.id, kind: 'ability' }); if (!ab.condition(ctx)) return; }
        const dd = defs[a.defId], dom = ab.mana.domain || (dd.domains.length === 1 ? dd.domains[0] : 'any');
        out.push({ card: u, idx: a.idx, mana: manaOf(state, u, ab), dom: ab.mana.gearOnly ? 'gear' : dom, kill: !!ab.cost.killSelf });
      });
    }
    return out;
  }
  const runeDomain = r => defs[r.defId].domains[0];
  // Zahlungsplan; null wenn nicht bezahlbar. Reihenfolge: Pool, Runen (Energie), Quellen / Runen (Power).
  // Quellen, die sich verbrauchen (Gold: "Kill this"), kommen erst DANACH dran, wenn die Runen nicht reichen (sonst nur durch ausdrueckliches Aktivieren: die Power liegt dann im Pool).
  // isSpell: true = Zauber, 'gear' = Gear spielen/Gear-Faehigkeit (zweckgebundenes Mana), false = sonst.
  const goldPayOn = (state, p) => !(state.goldOff && state.goldOff[p]);
  function setGoldPay(state, p, v) { state.goldOff = state.goldOff || [false, false]; state.goldOff[p] = !v; return false; }
  function planPay(state, p, cost, isSpell) {
    const pl = state.players[p], srcs = manaSources(state, p, isSpell), used = [], spell = isSpell === true, gearOk = isSpell === 'gear';
    const free = srcs.filter(s => !s.kill), costly = srcs.filter(s => s.kill);
    if ((cost.xp || 0) > (pl.xp || 0)) return null;   // XP-Kosten ("Spend N XP")
    const plan = { xp: cost.xp || 0, energy: cost.energy || 0, poolE: 0, poolSE: 0, poolUE: 0, poolSD: 0, runesE: 0, srcE: [], poolP: {}, srcP: [], runesDom: 0, runesAny: 0 };
    let e = plan.energy;
    plan.poolE = Math.min(pl.pool.energy, e); e -= plan.poolE;
    if (spell) { plan.poolSE = Math.min(pl.pool.spellEnergy || 0, e); e -= plan.poolSE; }
    if (isSpell === 'unit') { plan.poolUE = Math.min(pl.pool.unitEnergy || 0, e); e -= plan.poolUE; }   // Energie "nur fuer Einheiten und deren Faehigkeiten" (Renekton, Butcher of the Sands)
    if (state.showdown) { plan.poolSD = Math.min(pl.pool.showdownEnergy || 0, e); e -= plan.poolSD; }   // Energie "nur in Showdowns" (Diana, Scorn of the Moon)
    const readyRunes = pl.runes.filter(r => !r.exhausted).length;
    plan.runesE = Math.min(readyRunes, e); e -= plan.runesE;
    for (const s of free.concat(costly)) { if (e <= 0) break; if (!s.mana.energy) continue; plan.srcE.push(s); used.push(s); e -= s.mana.energy; }
    if (e > 0) return null;
    const pw = cost.power || 0, any = cost.any || 0; if (pw + any === 0) return plan;
    const doms = cost.domains || [];
    const pu = {}; for (const d of DOMS.concat('any')) pu[d] = pl.pool.power[d] || 0; pu.gear = gearOk ? (pl.pool.power.gear || 0) : 0; pu.ug = (gearOk || isSpell === 'unit') ? (pl.pool.power.ug || 0) : 0;   // gear: nur Gear; ug: nur Einheiten ODER Gear (Mordekaiser, Iron Revenant)
    const domAllowed = ['gear', 'ug'].concat(doms, 'any'), allAllowed = ['gear', 'ug'].concat(DOMS, 'any');
    const take = (n, allowed) => { let got = 0; for (const d of allowed) { const t = Math.min(pu[d] || 0, n - got); pu[d] -= t; plan.poolP[d] = (plan.poolP[d] || 0) + t; got += t; if (got >= n) break; } return got; };
    let needDom = pw; needDom -= take(needDom, domAllowed);
    const addSrc = s => { used.push(s); plan.srcP.push(s); pu[s.dom] = (pu[s.dom] || 0) + (s.mana.power || 0); };
    const okDom = s => s.dom === 'any' || s.dom === 'gear' || doms.indexOf(s.dom) >= 0;
    const goldFirst = goldPayOn(state, p) ? costly.filter(s => s.card.defId === 'gold' && !s.mana.energy) : [];   // Setting "Auto-use Gold for Power" (Standard an): bereites Gold vor dem Recyceln von Runen
    for (const s of free.concat(goldFirst)) { if (needDom <= 0) break; if (used.indexOf(s) >= 0 || !s.mana.power || !okDom(s)) continue; addSrc(s); needDom -= take(needDom, domAllowed); }
    // verbleibende Menge der Quellen-Power wird dem Pool gutgeschrieben (siehe pay); sie zaehlt hier schon als genommen
    const runesDomAvail = pl.runes.filter(r => doms.indexOf(runeDomain(r)) >= 0).length;
    plan.runesDom = Math.min(Math.max(0, needDom), runesDomAvail); needDom -= plan.runesDom;
    for (const s of costly) { if (needDom <= 0) break; if (used.indexOf(s) >= 0 || !s.mana.power || !okDom(s)) continue; addSrc(s); needDom -= take(needDom, domAllowed); }
    if (needDom > 0) return null;
    let needAny = any; needAny -= take(needAny, allAllowed);
    for (const s of free.concat(goldFirst)) { if (needAny <= 0) break; if (used.indexOf(s) >= 0 || !s.mana.power) continue; addSrc(s); needAny -= take(needAny, allAllowed); }
    plan.runesAny = Math.min(Math.max(0, needAny), pl.runes.length - plan.runesDom); needAny -= plan.runesAny;
    for (const s of costly) { if (needAny <= 0) break; if (used.indexOf(s) >= 0 || !s.mana.power) continue; addSrc(s); needAny -= take(needAny, allAllowed); }
    if (needAny > 0) return null;
    return plan;
  }
  function canPay(state, p, cost, isSpell) { return !!planPay(state, p, cost, isSpell); }
  // ---- manualPay: Spieler waehlt selbst, welche Runen erschoepft (Energie) / recycelt (Power) und welche Quellen (Gold, Seals ...) benutzt werden
  const isDomOk = (cost, dom) => dom === 'any' || dom === 'gear' || (cost.domains || []).indexOf(dom) >= 0;
  // Was nach dem Pool noch zu bezahlen ist: E (Energie), D (Power der Kartendomaenen), A (beliebige Power); plus die Pool-Anteile
  function poolPart(state, p, cost, isSpell) {
    const pl = state.players[p], spell = isSpell === true, gearOk = isSpell === 'gear', r = { poolE: 0, poolSE: 0, poolUE: 0, poolSD: 0, poolP: {}, E: 0, D: 0, A: 0 };
    let e = cost.energy || 0; r.poolE = Math.min(pl.pool.energy, e); e -= r.poolE;
    if (spell) { r.poolSE = Math.min(pl.pool.spellEnergy || 0, e); e -= r.poolSE; }
    if (isSpell === 'unit') { r.poolUE = Math.min(pl.pool.unitEnergy || 0, e); e -= r.poolUE; }
    if (state.showdown) { r.poolSD = Math.min(pl.pool.showdownEnergy || 0, e); e -= r.poolSD; }
    r.E = e;
    const doms = cost.domains || [], pu = {}; for (const d of DOMS.concat('any')) pu[d] = pl.pool.power[d] || 0; pu.gear = gearOk ? (pl.pool.power.gear || 0) : 0; pu.ug = (gearOk || isSpell === 'unit') ? (pl.pool.power.ug || 0) : 0;
    const domAllowed = ['gear', 'ug'].concat(doms, 'any'), allAllowed = ['gear', 'ug'].concat(DOMS, 'any');
    const take = (n, allowed) => { let got = 0; for (const d of allowed) { const t = Math.min(pu[d] || 0, n - got); pu[d] -= t; r.poolP[d] = (r.poolP[d] || 0) + t; got += t; if (got >= n) break; } return got; };
    r.D = Math.max(0, (cost.power || 0) - take(cost.power || 0, domAllowed)); r.A = Math.max(0, (cost.any || 0) - take(cost.any || 0, allAllowed));
    return r;
  }
  // Prueft eine Spielerwahl {exhaust: [runeIds], recycle: [runeIds], srcs: [kartenIds]}; Fehlertext oder null
  function payHintError(state, p, cost, isSpell, h) {
    if (!h || !Array.isArray(h.exhaust) || !Array.isArray(h.recycle) || !Array.isArray(h.srcs)) return 'Invalid payment.';
    const pl = state.players[p], uniq = a => new Set(a).size === a.length;
    if (!uniq(h.exhaust) || !uniq(h.recycle) || !uniq(h.srcs)) return 'Invalid payment (duplicate selection).';
    for (const id of h.exhaust) { const r = pl.runes.find(x => x.id === id); if (!r || r.exhausted) return 'Only ready Runes can be exhausted for Energy.'; }
    for (const id of h.recycle) if (!pl.runes.some(x => x.id === id)) return 'Only your own Runes can be recycled.';
    const srcs = manaSources(state, p, isSpell), chosen = [];
    for (const id of h.srcs) { const x = srcs.find(y => y.card.id === id); if (!x) return 'This source cannot be used.'; chosen.push(x); }
    const part = poolPart(state, p, cost, isSpell), doms = cost.domains || [];
    const srcE = chosen.reduce((n, x) => n + (x.mana.energy || 0), 0), srcPall = chosen.reduce((n, x) => n + (x.mana.power || 0), 0), srcPdom = chosen.reduce((n, x) => n + (isDomOk(cost, x.dom) ? (x.mana.power || 0) : 0), 0);
    if (h.exhaust.length + srcE < part.E) return 'Not enough Energy chosen (' + part.E + ' needed).';
    if (h.exhaust.length > Math.max(0, part.E - srcE)) return 'More Runes were exhausted than needed.';
    const recDom = h.recycle.filter(id => doms.indexOf(runeDomain(pl.runes.find(x => x.id === id))) >= 0).length;
    if (recDom + srcPdom < part.D) return 'Not enough Power of a matching domain chosen (' + part.D + ' needed).';
    if (h.recycle.length + srcPall < part.D + part.A) return 'Not enough Power chosen (' + (part.D + part.A) + ' needed).';
    if (h.recycle.length > Math.max(0, part.D + part.A - srcPall)) return 'More Runes were recycled than needed.';
    return null;
  }
  // Automatischer Vorschlag (was pay() waehlen wuerde), als Ids
  function suggestPay(state, p, cost, isSpell) {
    const c = JSON.parse(JSON.stringify(Object.assign({}, state, { log: [], events: [], undo: undefined, chain: state.chain.map(x => Object.assign({}, x, { card: undefined })) }))); delete c.payHint;
    const out = { exhaust: [], recycle: [], srcs: [] }, before = state.players[p];
    try { pay(c, p, cost, isSpell); } catch (e) { return out; }
    const after = c.players[p];
    for (const r of before.runes) { const a = after.runes.find(x => x.id === r.id); if (!a) out.recycle.push(r.id); }
    const plan = planPay(state, p, cost, isSpell), ready = before.runes.filter(r => !r.exhausted);   // wie pay(): bereite Runen, die ohnehin recycelt werden, liefern zuerst die Energie (erschoepfen, dann recyceln)
    out.exhaust = ready.filter(r => out.recycle.indexOf(r.id) >= 0).concat(ready.filter(r => out.recycle.indexOf(r.id) < 0)).slice(0, plan ? plan.runesE : 0).map(r => r.id);
    for (const x of manaSources(state, p, isSpell)) { const k = getCard(c, x.card.id); if (!k || k.exhausted || k.zone !== x.card.zone) out.srcs.push(x.card.id); }
    return out;
  }
  // Braucht dieser Zahlvorgang eine Spielerentscheidung? (manualPay an, keine Hinweise vorhanden, Runen/Quellen werden gebraucht)
  function manualPayNeeded(state, p, cost, isSpell) {
    if (!state.manualPay || !state.manualPay[p] || state.payHint) return false;
    const part = poolPart(state, p, cost, isSpell); return part.E + part.D + part.A > 0;
  }
  function askPay(state, p, cost, isSpell, cont, what) {
    const pl = state.players[p], part = poolPart(state, p, cost, isSpell), srcs = manaSources(state, p, isSpell);
    state.decision = { player: p, kind: 'pay', prompt: 'Pay: ' + what, canCancel: true, forCard: cont.sel && cont.sel.cardId || null,
      cost: { energy: cost.energy || 0, power: cost.power || 0, domains: (cost.domains || []).slice(), any: cost.any || 0 },
      needs: { energy: part.E, power: part.D, any: part.A }, fromPool: { energy: part.poolE + part.poolSE + part.poolUE + part.poolSD, power: Object.keys(part.poolP).reduce((n, k) => n + part.poolP[k], 0) },
      runes: pl.runes.map(r => ({ id: r.id, domain: runeDomain(r), exhausted: !!r.exhausted })),
      sources: srcs.map(x => ({ id: x.card.id, name: cardName(x.card), energy: x.mana.energy || 0, power: x.mana.power || 0, domain: x.dom, kill: !!x.kill })),
      suggested: suggestPay(state, p, cost, isSpell), cont };
    state.decision.cont.cost = { energy: cost.energy || 0, power: cost.power || 0, any: cost.any || 0, domains: (cost.domains || []).slice(), xp: cost.xp || 0 }; state.decision.cont.isSpell = isSpell;
  }
  function handlePay(state, p, a) {
    const d = state.decision, c = d.cont;
    if (a.type === 'cancel') { state.decision = null; state.pendingSel = null; L(state, p, pn(state, p) + ' cancels paying.', { kind: 'cost' }); return null; }
    if (a.type !== 'pay') return 'Choose Runes, pay automatically or cancel.';
    const cost = c.cost;
    const hint = a.auto ? suggestPay(state, p, cost, c.isSpell) : { exhaust: a.exhaust || [], recycle: a.recycle || [], srcs: a.srcs || [] };
    const err = payHintError(state, p, cost, c.isSpell, hint); if (err) return err;
    state.decision = null; state.payHint = hint;
    if (c.what === 'play') finalizePlay(state, c.sel); else if (c.what === 'activate') finalizeActivate(state, c.sel);
    delete state.payHint; return null;
  }
  function setManualPay(state, p, v) {
    state.manualPay = state.manualPay || [false, false]; state.manualPay[p] = !!v;
    const d = state.decision;
    if (!v && d && d.kind === 'pay' && d.player === p) { state.decision = null; state.payHint = suggestPay(state, p, d.cont.cost, d.cont.isSpell); const c = d.cont; if (c.what === 'play') finalizePlay(state, c.sel); else finalizeActivate(state, c.sel); delete state.payHint; run(state); return true; }
    return false;
  }
  // Bezahlt automatisch. Gibt Kurztext fuers Log zurueck. Annahme: canPay war true.
  function pay(state, p, cost, isSpell) {
    const pl = state.players[p], plan = planPay(state, p, cost, isSpell); if (!plan) throw new Error('pay: resources missing');
    const spell = isSpell === true;
    // manualPay: vom Spieler gewaehlte Runen/Quellen (state.payHint, einmalig verbraucht; nur wenn gueltig)
    const hint = state.payHint; delete state.payHint; let hrec = null, hexh = null;
    if (hint && !payHintError(state, p, cost, isSpell, hint)) {
      const part = poolPart(state, p, cost, isSpell), srcs = manaSources(state, p, isSpell), chosen = hint.srcs.map(id => srcs.find(x => x.card.id === id));
      hrec = hint.recycle.map(id => getCard(state, id)); hexh = hint.exhaust.map(id => getCard(state, id));
      plan.poolE = part.poolE; plan.poolSE = part.poolSE; plan.poolUE = part.poolUE; plan.poolSD = part.poolSD; plan.runesE = hexh.length; plan.runesDom = 0; plan.runesAny = 0;
      plan.srcE = chosen.filter(x => x.mana.energy); plan.srcP = chosen.filter(x => !x.mana.energy && x.mana.power);
      plan.poolP = Object.assign({}, part.poolP);
      let rest = Math.max(0, part.D + part.A - hrec.length);   // Power, die die gewaehlten Quellen liefern muessen (Quellen-Power wird dem Pool gutgeschrieben und hier abgebucht)
      for (const x of chosen.slice().sort((a, b) => (isDomOk(cost, b.dom) ? 1 : 0) - (isDomOk(cost, a.dom) ? 1 : 0))) { const t = Math.min(rest, x.mana.power || 0); if (t) { plan.poolP[x.dom] = (plan.poolP[x.dom] || 0) + t; rest -= t; } }
    }
    const order = rs => rs.slice().sort((a, b) => (b.exhausted ? 1 : 0) - (a.exhausted ? 1 : 0));  // erschoepfte zuerst (stabil)
    const recycle = [], luxUsed = [], doms = cost.domains || [], killList = [], killAfter = s => { if (s.kill && killList.indexOf(s.card) < 0) killList.push(s.card); };
    if (hrec) for (const r of hrec) recycle.push(r);
    if (plan.runesDom > 0) for (const r of order(pl.runes.filter(r => doms.indexOf(runeDomain(r)) >= 0)).slice(0, plan.runesDom)) recycle.push(r);
    if (plan.runesAny > 0) for (const r of order(pl.runes.filter(r => recycle.indexOf(r) < 0)).slice(0, plan.runesAny)) recycle.push(r);
    pl.pool.energy -= plan.poolE; if (plan.poolUE) pl.pool.unitEnergy -= plan.poolUE; if (spell) pl.pool.spellEnergy = (pl.pool.spellEnergy || 0) - plan.poolSE; if (plan.poolSD) pl.pool.showdownEnergy -= plan.poolSD;
    if (plan.runesE > 0) {
      const ready = pl.runes.filter(r => !r.exhausted), pref = hexh || ready.filter(r => recycle.indexOf(r) >= 0).concat(ready.filter(r => recycle.indexOf(r) < 0));
      for (const r of pref.slice(0, plan.runesE)) r.exhausted = true;
    }
    for (const s of plan.srcE) {
      s.card.exhausted = true; killAfter(s); luxUsed.push(cardName(s.card));
      if (s.mana.showdownOnly) pl.pool.showdownEnergy = (pl.pool.showdownEnergy || 0) + s.mana.energy; else if (s.mana.spellsOnly) pl.pool.spellEnergy = (pl.pool.spellEnergy || 0) + s.mana.energy; else if (s.mana.unitsOnly) pl.pool.unitEnergy = (pl.pool.unitEnergy || 0) + s.mana.energy; else pl.pool.energy += s.mana.energy;
      if (s.mana.power) pl.pool.power[s.dom] = (pl.pool.power[s.dom] || 0) + s.mana.power;   // Power der Quelle, die nicht gebraucht wird, bleibt im Pool
    }
    // Energie aus Quellen sofort verbrauchen (Ueberschuss bleibt im Pool)
    let need = plan.energy - plan.poolE - plan.poolSE - plan.poolSD - plan.poolUE - plan.runesE;
    if (need > 0 && state.showdown) { const t0 = Math.min(pl.pool.showdownEnergy || 0, need); if (t0) { pl.pool.showdownEnergy -= t0; need -= t0; } }
    if (need > 0) { let t = spell ? Math.min(pl.pool.spellEnergy || 0, need) : 0; if (t) { pl.pool.spellEnergy -= t; need -= t; } if (isSpell === 'unit') { t = Math.min(pl.pool.unitEnergy || 0, need); if (t) { pl.pool.unitEnergy -= t; need -= t; } } t = Math.min(pl.pool.energy, need); pl.pool.energy -= t; need -= t; }
    // Power aus Quellen zuerst dem Pool gutschreiben, dann verbrauchen (Ueberschuss bleibt im Pool)
    for (const s of plan.srcP) {
      if (!s.card.exhausted) { s.card.exhausted = true; killAfter(s); luxUsed.push(cardName(s.card)); }
      pl.pool.power[s.dom] = (pl.pool.power[s.dom] || 0) + (s.mana.power || 0);
      if (s.mana.energy) pl.pool.energy += s.mana.energy;   // Zusatzertrag (manaBonus): Energie bleibt im Pool
    }
    for (const d in plan.poolP) pl.pool.power[d] = (pl.pool.power[d] || 0) - plan.poolP[d];
    const names = [];
    for (const r of recycle) { names.push(runeDomain(r)); detach(state, r); resetCard(r); r.zone = 'runeDeck'; pl.runeDeck.push(r); }
    const ppTot = Object.keys(plan.poolP).reduce((a, k) => a + plan.poolP[k], 0) + recycle.length + plan.srcP.reduce((a, s2) => a + (s2.mana.power || 0), 0);
    if (ppTot) pl.spentPower = (pl.spentPower || 0) + ppTot;   // "in diesem Zug ausgegebene Power"
    if (plan.xp) spendXP(state, p, plan.xp);
    for (const k of killList) killUnit(state, k);              // Gold: "Kill this, [T]"
    for (const r of recycle) fire(state, { type: 'runeRecycled', player: p, cardId: r.id, cost: true });   // "When you recycle a rune" (Sivir)
    LAST_PAY = { energy: plan.energy, recycled: names.slice(), pool: Object.keys(plan.poolP).reduce((a, k) => a + plan.poolP[k], 0), gold: luxUsed.filter(n => n === 'Gold').length, sources: luxUsed.filter(n => n !== 'Gold'), xp: plan.xp || 0 };   // playinfo
    let txt = plan.energy + ' Energy'; if (plan.xp) txt += ', ' + plan.xp + ' XP';
    if (recycle.length) txt += ', ' + recycle.length + ' Power (' + names.join('/') + ' recycled)';
    const pp = Object.keys(plan.poolP).reduce((a, k) => a + plan.poolP[k], 0); if (pp) txt += ', ' + pp + ' Power from the pool';
    const goldN = luxUsed.filter(n => n === 'Gold').length, otherU = luxUsed.filter(n => n !== 'Gold');
    if (goldN) txt += ', pays [A]' + (goldN > 1 ? 'x' + goldN : '') + ' with Gold (killed)';
    if (otherU.length) txt += ', ' + otherU.join(', ') + ' activated';
    return txt;
  }
  // srcCard: die Karte, die die Zielwahl bezahlt (Zauber/Faehigkeit): def.ignoreDeflect (Decree of Insight) oder def.ignoreDeflect(state, src, target, p) einer Quelle (Heisho: Ziele an seinem Ort) hebt Deflect auf
  function deflectFor(state, id, controller, srcCard) {
    const c = getCard(state, id); if (!c || !isUnitCard(c) || !isBoardZone(c.zone) || ally(c.controller, controller)) return 0;
    if (srcCard && defs[srcCard.defId].ignoreDeflect === true) return 0;
    if (RB.Cards.flags.ignoreDeflect && sourceCards(state).some(src => typeof defs[src.defId].ignoreDeflect === 'function' && defs[src.defId].ignoreDeflect(state, src, c, controller))) return 0;
    const v = kwValue(state, c, 'Deflect'); return v === true ? 1 : (v || 0);
  }

  // ============================ 4. Ereignisse / Trigger ============================
  // who: 'self' (ev.cardId ist die Karte selbst), 'you' (ev.player ist der Kontrolleur), 'opp' (ev.player ist ein Gegner), 'any'.
  // Standard: self fuer play/attack/defend/move/death/discard/leave, sonst you.
  const SELF_EVENTS = { play: 1, attack: 1, defend: 1, move: 1, death: 1, discard: 1, leave: 1, winCombat: 1, mighty: 1, empowered: 1, disempowered: 1, combatEnd: 1, mightReached: 1, exhausted: 1 };
  const DEAD_EVENTS = { death: 1, discard: 1, leave: 1 };
  // Loest ein Ereignis aus: alle passenden Trigger kommen in state.pendingTriggers und werden spaeter
  // (wenn keine Aufloesung mehr laeuft) nacheinander auf die Kette gelegt (siehe placeTrigger).
  // deadCard: eine Karte, die das Brett/die Hand schon verlassen hat und deren eigene (who:'self') Trigger noch ausloesen (Tod, Abwurf, Verlassen).
  function selfScoped(d, type) { const k = '_self_' + type; if (d[k] === undefined) d[k] = d.type === 'unit' && new RegExp('When I ' + type + '\\b', 'i').test(d.text || '') && !new RegExp('When you ' + type + '\\b', 'i').test(d.text || ''); return d[k]; }
  function fire(state, ev, deadCard) {
    const first = state.pendingTriggers.length;
    fireAll(state, ev, deadCard);
    for (let i = first; i < state.pendingTriggers.length; i++) { const pe = state.pendingTriggers[i]; if (pe.srcId && pe.sz === undefined) pe.sz = sourceStamp(state, pe.srcId); }
  }
  // Object generation of an ability's source when it triggered/was activated (undefined: not on the board or in the trash - nothing to compare).
  function sourceStamp(state, id) { const c = getCard(state, id); return c && (isBoardZone(c.zone) || c.zone === 'trash') ? c.zc || 0 : undefined; }
  function fireAll(state, ev, deadCard) {
    const sources = [];
    for (let p = 0; p < state.players.length; p++) { sources.push({ card: state.players[p].legend, ctrl: p, kind: 'legend' }); for (const x of (state.players[p].extraLegends || [])) sources.push({ card: x, ctrl: p, kind: 'legend' }); }
    for (const u of permanents(state)) {
      if (u.attachedTo) continue;                                   // angelegtes Gear: Regeltext inaktiv
      sources.push({ card: u, ctrl: u.controller, kind: 'unit' });
      if (RB.Cards.flags.equipTriggers && isUnitCard(u)) for (const g of equipmentOf(state, u)) if (defs[g.defId].equipTriggers) sources.push({ card: u, ctrl: u.controller, kind: 'unit', trigDef: g.defId, trigSet: 'equipTriggers', tbase: 1000 });   // Effekttext des Equipments wirkt auf die Einheit
      if (RB.Cards.flags.modTriggers) for (const m of u.mods) if (m.trig) sources.push({ card: u, ctrl: u.controller, kind: 'unit', trigDef: m.trig.defId, trigSet: 'modTriggers', tbase: 3000, only: m.trig.idx });   // bis Zugende verliehener Trigger (E.grantTrigger)
    }
    for (const b of state.battlefields) sources.push({ card: b.card, ctrl: ev.player, kind: 'bf', bf: b });
    if (RB.Cards.flags.copyText) { const seen = {}; for (const u of copyUnits(state)) sources.push({ card: u, ctrl: u.controller, kind: 'unit', dup: seen[u.id] = (seen[u.id] || 0) + 1 }); }   // Svellsongur: der Text der Einheit gilt noch einmal
    if (RB.Cards.flags.zoneTriggers) {
      for (let p = 0; p < state.players.length; p++) for (const c of state.players[p].trash) if (defs[c.defId].triggers && defs[c.defId].zoneTriggers) sources.push({ card: c, ctrl: p, kind: 'zoned' });
      if (ev.type === 'looked') { const lc = getCard(state, ev.cardId); if (lc && lc.zone === 'deck' && defs[lc.defId].zoneTriggers) sources.push({ card: lc, ctrl: lc.owner, kind: 'zoned' }); }
    }
    if (deadCard && DEAD_EVENTS[ev.type]) sources.push({ card: deadCard, ctrl: ev.player !== undefined && ev.type !== 'discard' ? ev.player : deadCard.owner, kind: 'dead' });
    if (deadCard && ev.type === 'death' && ev.equipIds && RB.Cards.flags.equipTriggers) for (const gid of ev.equipIds) { const g = getCard(state, gid); if (g && defs[g.defId].equipTriggers) sources.push({ card: deadCard, ctrl: ev.player, kind: 'dead', trigDef: g.defId, trigSet: 'equipTriggers', tbase: 1000 }); }   // Deathknell des angelegten Equipments (The Zero Drive)
    if (ev.type === 'conquer' && ev.bf && !ev.synthetic) for (const u of unitsAtZone(state, ev.bf)) if (u.controller === ev.player && !u.attachedTo) u.conqTurn = state.turn;   // "Ich habe in diesem Zug erobert" (Blighted Battleaxe)
    for (const s of sources) {
      const d = defs[s.card.defId], trigs = s.trigDef ? defs[s.trigDef][s.trigSet] : d.triggers, tbase = s.trigDef ? s.tbase : 0; if (!trigs) continue;
      if (ev.onlyUnits && s.kind !== 'unit') continue;
      for (let ti = 0; ti < trigs.length; ti++) {
        if (s.only !== undefined && s.only !== ti) continue;
        const tr = trigs[ti], idx = tbase + ti;
        const alias = tr.on !== ev.type && s.kind === 'unit' && (ev.type === 'conquer' || ev.type === 'hold') && (tr.on === 'conquer' || tr.on === 'hold') && swapsHoldConquer(state, s.card);   // Skyfall of Areion: Halte-Effekte sind auch Eroberungs-Effekte und umgekehrt
        if (tr.on !== ev.type && !alias) continue;
        const who = tr.who || (SELF_EVENTS[ev.type] ? 'self' : ((ev.type === 'conquer' || ev.type === 'hold') && s.kind === 'unit' && selfScoped(d, alias ? tr.on : ev.type) ? 'self' : 'you'));   // "When I conquer/hold" (Einheiten): nur am eigenen Battlefield
        if (s.kind === 'dead' && who !== 'self') continue;
        if (s.kind === 'zoned' && tr.zone !== s.card.zone) continue;
        if (who === 'self') {
          if (s.kind === 'bf') continue;
          if (s.kind === 'zoned') { if (ev.cardId !== s.card.id) continue; }
          else if (ev.type === 'conquer' || ev.type === 'hold') { if (s.kind !== 'unit' || s.card.zone !== ev.bf || s.card.controller !== ev.player) continue; }
          else if (ev.cardId !== s.card.id) continue;
        } else if (who === 'you') { if (ev.player === undefined || ev.player !== s.ctrl) continue; }
        else if (who === 'opp') { if (ev.player === undefined || ally(ev.player, s.ctrl)) continue; }
        else if (who === 'ally') { if (ev.player === undefined || !ally(ev.player, s.ctrl)) continue; }   // "a friendly ..." / "you or an ally"
        if (tr.here) { const z = s.kind === 'bf' ? s.bf.id : s.card.zone; if (ev.bf !== z) continue; }
        if (tr.hereFrom) { const z = s.kind === 'bf' ? s.bf.id : s.card.zone; if (ev.from !== z) continue; }
        if (tr.zone && (s.kind === 'bf' || s.kind === 'dead') === false && s.card.zone !== tr.zone) continue;
        if (tr.condition) {
          const ctx = makeCtx(state, { controller: s.ctrl, defId: s.card.defId, cardId: s.card.id, ev, kind: 'trigger', hookIndex: idx });
          if (!tr.condition(ctx)) continue;
        }
        if (tr.oncePerTurn) { const k = 'once:' + s.card.id + ':' + idx + (s.dup ? ':d' + s.dup : '') + (tr.oncePerTurn === 'player' ? ':' + ev.player : ''); if (turnFlag(state, k)) continue; setTurnFlag(state, k); }
        let times = 1; const exWhy = [];   // exWhy: Begruendung je zusaetzlichem Ausloesen (Chain-Metadaten: item.extra)
        if ((ev.type === 'conquer' || ev.type === 'hold') && ev.bf && s.ctrl === ev.player) { const hk = ev.type === 'conquer' ? 'extraConquer' : 'extraHold', n0 = times; times += extraTimes(state, ev.type, ev.player, ev.bf); if (times > n0) for (const o of permanents(state)) if (!o.attachedTo && o.controller === s.ctrl && defs[o.defId][hk]) for (let q = defs[o.defId][hk](state, o, ev.player, ev.bf) || 0; q > 0; q--) exWhy.push('Additional trigger from ' + defs[o.defId].name); }   // Red Brambleback / Blue Sentinel
        if (tr.deathknell && s.kind === 'dead') { for (const o of permanents(state)) if (o.controller === s.ctrl && defs[o.defId].extraDeathknell) { const n = defs[o.defId].extraDeathknell(state, o, s.card, ev) || 0; times += n; for (let q = 0; q < n; q++) exWhy.push('Additional trigger from ' + defs[o.defId].name); } times += ev.copies || 0; for (let q = 0; q < (ev.copies || 0); q++) exWhy.push('Copy of this text (equipment copies ' + defs[s.card.defId].name + ')'); }   // ev.copies: Svellsongur-Kopien des Textes
        for (let k = 0; k < times; k++) { const pe = { srcId: s.card.id, defId: s.trigDef || s.card.defId, idx, controller: s.ctrl, ev: JSON.parse(JSON.stringify(ev)), text: tr.text || d.name, deathknell: !!(tr.deathknell && s.kind === 'dead'), srcKind: s.kind };
          if (k > 0) pe.extra = exWhy[k - 1] || 'Additional trigger'; else if (s.dup) pe.extra = 'Additional trigger: text copied by an attached equipment';
          if (s.trigDef && s.trigSet === 'equipTriggers') pe.viaEquip = s.trigDef; state.pendingTriggers.push(pe); }
      }
    }
    if (ev.type === 'play' && ev.cardId) {
      const pc = getCard(state, ev.cardId);
      const bt = idx => state.pendingTriggers.push({ srcId: pc.id, defId: pc.defId, idx, controller: pc.controller, ev: JSON.parse(JSON.stringify(ev)), text: BUILTIN[String(idx)].text });
      if (pc && isUnitCard(pc) && isBoardZone(pc.zone) && kwValue(state, pc, 'Vision') && !(defs[pc.defId].triggers || []).some(t => t.on === 'play' && t.vision)) bt(-1);
      if (pc && isUnitCard(pc) && isBoardZone(pc.zone) && kwValue(state, pc, 'Weaponmaster')) bt(-3);
      if (pc && ev.quickDraw && isGearCard(pc) && isBoardZone(pc.zone)) bt(-2);
    }
    if ((ev.type === 'conquer' || ev.type === 'hold') && ev.bf) for (const u of unitsAtZone(state, ev.bf)) if (u.controller === ev.player && !u.attachedTo && kwValue(state, u, 'Hunt')) {
      const n = 1 + extraTimes(state, ev.type, ev.player, ev.bf);
      for (let k = 0; k < n; k++) state.pendingTriggers.push({ srcId: u.id, defId: u.defId, idx: -4, controller: u.controller, ev: JSON.parse(JSON.stringify(ev)), text: BUILTIN['-4'].text });   // [Hunt N]: eingebauter Trigger
    }
    if (ev.type === 'attack' && ev.cardId) {   // [Disarm N]: eingebauter Angriffs-Trigger (mehrere Instanzen = ein Trigger mit der Summe)
      const u = getCard(state, ev.cardId);
      if (u && isUnitCard(u) && isBoardZone(u.zone) && !u.attachedTo && kwValue(state, u, 'Disarm')) state.pendingTriggers.push({ srcId: u.id, defId: u.defId, idx: -5, controller: u.controller, ev: JSON.parse(JSON.stringify(ev)), text: BUILTIN['-5'].text });
    }
    if (ev.type === 'hold' && state.delayed.length) {   // zustandsbasierte Verzoegerung "when they hold" (Ashe, Focused: Karte zurueck auf die Hand)
      const keep = [];
      for (const d of state.delayed) { if (d.at === 'hold' && d.player === ev.player) state.pendingTriggers.push({ delayed: d, controller: d.player, text: DELAYED_TEXT[d.kind] || 'Delayed effect' }); else keep.push(d); }
      state.delayed = keep;
    }
  }
  // Zusaetzliche Ausloesungen von Eroberungs-/Halte-Effekten des Spielers p am Battlefield bf (def.extraConquer / def.extraHold (state, src, p, bf) -> n)
  const swapsHoldConquer = (state, u) => isUnitCard(u) && equipmentOf(state, u).some(g => defs[g.defId].swapHoldConquer);
  function extraTimes(state, kind, p, bf) {
    const hk = kind === 'conquer' ? 'extraConquer' : 'extraHold'; if (!RB.Cards.flags[hk]) return 0;
    let n = 0; for (const o of permanents(state)) if (!o.attachedTo && o.controller === p && defs[o.defId][hk]) n += defs[o.defId][hk](state, o, p, bf) || 0;
    return n;
  }
  // Eingebaute Trigger (idx < 0): Vision gilt auch fuer verliehene Schluesselwoerter (Gemcraft Seer)
  const BUILTIN = {
    '-1': { on: 'play', text: 'Vision: look at the top card; you may recycle it.',
      steps: [c => {
        const top = c.E.peekTop(c.state, c.controller, 1)[0]; if (!top) return;   // Vision: ansehen (privat), nicht aufdecken
        fire(c.state, { type: 'looked', player: c.controller, cardId: top.id, from: 'deck' });
        c.mem.top = top.id;
        c.askOption({ key: 'rec', prompt: 'Vision: the top card is ' + c.E.cardName(top) + '. Recycle it?', options: ['Keep on top', 'Recycle (to the bottom of the deck)'], cards: [{ id: top.id, defId: top.defId }] });
      }, c => {
        if (c.mem.rec === 1 && c.mem.top) { const card = c.E.getCard(c.state, c.mem.top); if (card && card.zone === 'deck') { c.E.recycleCard(c.state, card); c.log('recycles the top card of their deck (Vision).'); } }
      }] }
  };
  // [Quick-Draw]: nach dem Spielen an eine eigene Einheit anlegen (Ziel, aufgeloest ueber die Kette)
  BUILTIN['-4'] = { on: 'conquer', text: 'Hunt: gain XP.', resolve(c) { if (!c.card) return; const n = c.E.hasKeyword(c.state, c.card, 'Hunt'); const k = n === true ? 1 : (n || 0); if (k > 0) c.E.gainXP(c.state, c.controller, k, 'Hunt'); } };
  BUILTIN['-2'] = { on: 'play', text: 'Quick-Draw: attach to a friendly unit.',
    targets: [{ key: 'unit', prompt: 'Quick-Draw: choose a friendly unit to attach to.', min: 1, max: 1, cand: c => unitsOnBoard(c.state).filter(u => u.controller === c.controller).map(u => u.id) }],
    resolve(c) { const u = c.tc('unit')[0], g = c.E.getCard(c.state, c.cardId); if (u && g && g.zone === 'base' && u.controller === c.controller) attach(c.state, g, u, c.controller); } };
  // [Disarm N]: "When I attack, give an enemy unit here -N [S] this turn."
  BUILTIN['-5'] = { on: 'attack', text: 'Disarm: an enemy unit here gets -Might this turn.',
    targets: [{ key: 'dis', prompt: 'Disarm: choose an enemy unit at this battlefield (it loses Might this turn).', min: 1, max: 1, cand: c => unitsAtZone(c.state, c.ev.bf).filter(x => x.controller !== c.controller).map(x => x.id) }],
    resolve(c) { const t = c.tc('dis')[0], me = c.card; if (!t || !me) return; const v = kwValue(c.state, me, 'Disarm'), n = v === true ? 1 : (v || 0); if (n <= 0) return;
      addMod(t, { might: -n, until: 'endOfTurn' }); c.log('Disarm: ' + cardName(t) + ' gets -' + n + ' Might this turn.'); fire(c.state, { type: 'disarmed', player: c.controller, cardId: t.id, src: me.id, n }); } };
  // [Weaponmaster]: beim Spielen darf ein eigenes Equipment (auch bereits angelegt) fuer [A] weniger an diese Einheit angelegt werden
  const wmCost = (state, p, g) => equipCost(state, p, g, { reduceAny: 1 });
  function wmAffordable(state, p, g, me) {
    const c = wmCost(state, p, g); if (!c) return false;
    if (c.recycleTrash && state.players[p].trash.length < c.recycleTrash) return false;
    if (c.sacUnit && !unitsOnBoard(state).some(u => ally(u.controller, p) && u.id !== me.id)) return false;
    return canPay(state, p, c, false);
  }
  BUILTIN['-3'] = { on: 'play', text: 'Weaponmaster: attach an Equipment for [A] less?',
    steps: [c => {
      const me = c.E.getCard(c.state, c.cardId); if (!me || !isBoardZone(me.zone)) return;
      const cands = c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller && isEquipment(g) && wmAffordable(c.state, c.controller, g, me)).map(g => g.id);
      if (cands.length) c.askCards({ key: 'wm', prompt: 'Weaponmaster: which Equipment do you attach to this unit for [A] less? (None = nothing)', candidates: cands, min: 0, max: 1 });
    }, c => {
      const g = c.E.getCard(c.state, (c.mem.wm || [])[0]), me = c.E.getCard(c.state, c.cardId); if (!g || !me || !isBoardZone(me.zone)) return;
      const cost = wmCost(c.state, c.controller, g); c.mem.sacNeeded = false;
      if (cost && cost.sacUnit) { const cands = unitsOnBoard(c.state).filter(u => ally(u.controller, c.controller) && u.id !== me.id).map(u => u.id); if (cands.length) { c.mem.sacNeeded = true; c.askCards({ key: 'wsac', prompt: 'Equip cost: kill a friendly unit.', candidates: cands, min: 1, max: 1 }); } }
    }, c => {
      const g = c.E.getCard(c.state, (c.mem.wm || [])[0]), me = c.E.getCard(c.state, c.cardId); if (!g || !me || !isBoardZone(me.zone) || g.zone !== 'base') return;
      const cost = wmCost(c.state, c.controller, g); if (!cost || !canPay(c.state, c.controller, cost, false)) return;
      if (cost.recycleTrash && c.me.trash.length < cost.recycleTrash) return;
      const sac = c.E.getCard(c.state, (c.mem.wsac || [])[0]); if (cost.sacUnit && (!sac || sac.id === me.id)) return;
      const paid = pay(c.state, c.controller, cost, false);
      for (let i = 0; i < (cost.recycleTrash || 0) && c.me.trash.length; i++) recycleCard(c.state, c.me.trash[c.me.trash.length - 1]);
      if (cost.sacUnit) killUnit(c.state, sac);
      c.log('attaches ' + cardName(g) + ' to ' + cardName(me) + ' with Weaponmaster (paid: ' + paid + ').'); attach(c.state, g, me, c.controller);
    }] };
  // Trigger-Index: < 0 eingebaut, 0.. def.triggers, 1000.. def.equipTriggers (Equipment), 3000.. def.modTriggers (verliehen bis Zugende, Mod { trig })
  const trigOf = (defId, idx) => idx < 0 ? BUILTIN[String(idx)] : idx >= 3000 ? defs[defId].modTriggers[idx - 3000] : idx >= 1000 ? defs[defId].equipTriggers[idx - 1000] : defs[defId].triggers[idx];

  // Ursprung eines Kettenelements/Spielereignisses fuer die UI: origin in {hand, trash, deck, champion, legend, battlefield, unit, gear, spell, rune},
  // originId (Karten-id der Quelle) und triggerKind in {play, hold, conquer, beginning, endOfTurn, death, attack, defend, activated, static, other}.
  const PLAY_ZONE_ORIGIN = { hand: 'hand', hidden: 'hand', trash: 'trash', banished: 'trash', deck: 'deck', championZone: 'champion', legend: 'legend', chain: 'spell' };
  const TRIGGER_KIND = { play: 'play', played: 'play', spellPlayed: 'play', tokenPlayed: 'play', hold: 'hold', conquer: 'conquer', beginning: 'beginning', startOfMain: 'beginning', startOfMainDelayed: 'beginning', endOfTurn: 'endOfTurn', death: 'death', attack: 'attack', attackAt: 'attack', defend: 'defend', defendAt: 'defend' };
  function sourceOrigin(state, card, ev) {
    if (!card) return 'spell';
    if (state.battlefields.some(b => b.card === card)) return 'battlefield';
    if (card.zone === 'legend') return 'legend';
    if (card.zone === 'championZone') return 'champion';
    const d = defs[card.defId], dead = ev && DEAD_EVENTS[ev.type];
    if (!dead) { if (card.zone === 'trash' || card.zone === 'banished') return 'trash'; if (card.zone === 'deck') return 'deck'; if (card.zone === 'hand' || card.zone === 'hidden') return 'hand'; }
    if (d.type === 'spell') return 'spell';
    if (d.type === 'gear' && !card.unitGear) return 'gear';
    if (d.type === 'rune') return 'rune';
    return 'unit';
  }
  function chainOrigin(state, item) {
    if (item.kind === 'spell') return { origin: PLAY_ZONE_ORIGIN[item.from] || 'hand', originId: item.cardId || null, triggerKind: 'play' };
    const sc = item.cardId ? getCard(state, item.cardId) : null;
    if (item.kind === 'ability') return { origin: sourceOrigin(state, sc, null), originId: item.cardId || null, triggerKind: 'activated' };
    if (item.delayed) { const at = item.delayed.at; return { origin: sc ? sourceOrigin(state, sc, null) : 'spell', originId: item.cardId || item.delayed.srcId || null, triggerKind: at === 'hold' ? 'hold' : at === 'startOfMain' ? 'beginning' : at === 'endOfTurn' ? 'endOfTurn' : 'other' }; }
    return { origin: sourceOrigin(state, sc, item.ev), originId: item.cardId || null, triggerKind: (item.ev && TRIGGER_KIND[item.ev.type]) || 'other' };
  }
  // ---- Chain-Metadaten fuer die UI (docs/AGENTS.md): trigger, why, extra, sourceId, sourceDefId
  const WHY_KIND = { play: 'play', played: 'play', spellPlayed: 'play', tokenPlayed: 'play', attack: 'attack', attackAt: 'attack', defend: 'defend', defendAt: 'defend', move: 'move', conquer: 'conquer', hold: 'hold', death: 'death' };
  function chainWhy(state, item, entry) {
    const ctl = item.controller, who = pn(state, ctl), sc = item.cardId ? getCard(state, item.cardId) : null;
    const nm = c => (!c ? 'A card' : (c.zone === 'hidden' ? 'A hidden card' : cardName(c)));
    const sname = item.defId ? defs[item.defId].name : 'An effect';
    if (item.kind === 'spell') return who + ' played ' + (sc && sc.zone === 'hidden' ? 'a hidden card' : sname) + '.';
    if (item.kind === 'ability') return who + ' activated ' + sname + '.';
    if (item.delayed) { const at = item.delayed.at; return 'Delayed effect' + (sc ? ' of ' + nm(sc) : '') + (at === 'hold' ? ' (when they hold).' : at === 'endOfTurn' ? ' (end of turn).' : at === 'startOfMain' ? ' (start of main phase).' : '.'); }
    const ev = item.ev || {}, ec = ev.cardId ? getCard(state, ev.cardId) : null, subj = ec ? nm(ec) : pn(state, ev.player === undefined ? ctl : ev.player);
    const bfn = id => (id && isBfId(id) ? ' at ' + bfName(state, id) : '');
    switch (ev.type) {
      case 'attack': return subj + ' attacked' + bfn(ev.bf) + '.';
      case 'attackAt': return subj + ' attacked' + bfn(ev.bf) + '.';
      case 'defend': return subj + ' defended' + bfn(ev.bf) + '.';
      case 'defendAt': return pn(state, ev.player) + ' defended' + bfn(ev.bf) + '.';
      case 'move': return subj + ' moved' + (ev.from ? ' from ' + (isBfId(ev.from) ? bfName(state, ev.from) : 'base') : '') + (ev.to ? ' to ' + (isBfId(ev.to) ? bfName(state, ev.to) : 'base') : '') + '.';
      case 'conquer': return pn(state, ev.player) + ' conquered ' + (ev.bf && isBfId(ev.bf) ? bfName(state, ev.bf) : 'a battlefield') + '.';
      case 'hold': return pn(state, ev.player) + ' held ' + (ev.bf && isBfId(ev.bf) ? bfName(state, ev.bf) : 'a battlefield') + '.';
      case 'death': return subj + ' died' + bfn(ev.bf || ev.from) + '.';
      case 'play': case 'played': case 'tokenPlayed': return subj + ' was played' + (ev.to && isBfId(ev.to) ? ' to ' + bfName(state, ev.to) : '') + '.';
      case 'spellPlayed': return pn(state, ev.player) + ' played a spell.';
      case 'beginning': case 'startOfMain': case 'startOfMainDelayed': return 'Start of ' + pn(state, ev.player === undefined ? ctl : ev.player) + "'s turn.";
      case 'endOfTurn': return 'End of turn.';
      case 'showdownStart': return 'A showdown began' + bfn(ev.bf) + '.';
      default: return nm(sc || ec) + ' triggered (' + (ev.type || 'event') + ').';
    }
  }
  function chainMeta(state, item, entry) {
    const sc = item.cardId ? getCard(state, item.cardId) : null, ev = item.ev || null;
    let trigger;
    if (item.kind === 'spell') trigger = 'spell'; else if (item.kind === 'ability') trigger = 'ability';
    else if (entry && entry.deathknell) trigger = 'deathknell';
    else if (sc && state.battlefields.some(b => b.card === sc)) trigger = 'battlefield';
    else if (sc && sc.zone === 'legend') trigger = 'legend';
    else if (item.delayed) trigger = 'delayed';
    else trigger = (ev && WHY_KIND[ev.type]) || (ev && ev.type) || 'other';
    const m = { trigger, why: chainWhy(state, item, entry), sourceId: item.cardId || null, sourceDefId: item.defId || (sc ? sc.defId : null) };
    if (entry && entry.extra) m.extra = entry.extra;
    return m;
  }
  // Vertrag: Auswahlen, die beim Spielen getroffen wurden (option-Specs, Modi), stehen am Kettenelement: dest (Zielort-Id), destName, mode (Modustext), choiceText ("Move X to Y")
  function choiceMeta(state, item) {
    const out = {}; if (!item.defId || !item.choices) return out;
    const d = defs[item.defId], ch = item.choices, src = item.kind === 'spell' ? d : (item.kind === 'ability' ? abilityOf(item.hookDef || item.defId, item.abilityIndex) : trigOf(item.defId, item.abilityIndex));
    const specs = (src && src.targets || []).concat(item.kind === 'spell' && d.modes && modeOf(ch) !== null && d.modes[modeOf(ch)] ? (d.modes[modeOf(ch)].targets || []) : []);
    if (item.kind === 'spell' && d.modes && modeOf(ch) !== null && d.modes[modeOf(ch)]) out.mode = d.modes[modeOf(ch)].text;
    const ctx = makeCtx(state, { controller: item.controller, defId: item.hookDef || item.defId, cardId: item.cardId, choices: ch, kind: item.kind === 'spell' ? 'spell' : (item.kind === 'ability' ? 'ability' : 'trigger'), ev: item.ev || null }), texts = [];
    for (const sp of specs) if (sp.option && ch[sp.key] && ch[sp.key].length) {
      const v = ch[sp.key][0]; let label = v; try { label = sp.label ? sp.label(v, ctx) : v; } catch (e) {}
      if (sp.key === '_dest' || sp.dest) { out.dest = v; out.destName = label; }
      let t = label; try { if (sp.describe) t = sp.describe(ctx, v, label); } catch (e) {} texts.push(t);
    }
    if (texts.length) out.choiceText = texts.join('; '); else if (out.mode) out.choiceText = out.mode;
    return out;
  }
  function putOnChain(state, item, entry) {
    item.id = 'i' + (state.nextId++);
    item.tz = targetStamps(state, item.targets || []);
    if (item.kind === 'trigger') { if (!state.grpOpen) { state.grpSeq = (state.grpSeq || 0) + 1; state.grpOpen = true; } item.grp = state.grpSeq; } else state.grpOpen = false;   // Trigger-Gruppe: gleichzeitig ausgeloeste Trigger (Reihenfolge-Wahl, reorderGroup)
    Object.assign(item, chainOrigin(state, item));
    Object.assign(item, chainMeta(state, item, entry));
    Object.assign(item, choiceMeta(state, item));
    { const sc = item.cardId ? getCard(state, item.cardId) : null, dn = item.defId ? defs[item.defId].name : null, hidden = !!(sc && sc.zone === 'hidden');
      EV(state, { type: 'chainAdd', player: item.controller, sourceId: item.cardId || null, targetIds: (item.targets || []).slice(), amount: state.chain.length + 1, from: item.kind, cardName: dn, defId: item.defId || null, text: item.text || null, itemId: item.id, origin: item.origin, originId: item.originId, triggerKind: item.triggerKind });
      if (item.kind === 'trigger') EV(state, { type: 'trigger', player: item.controller, sourceId: item.cardId || null, targetIds: (item.targets || []).slice(), cardName: dn, text: item.text || null, itemId: item.id, origin: item.origin, originId: item.originId, triggerKind: item.triggerKind }); }
    state.chain.push(item); state.passes = 0; state.priority = nextP(state, item.controller);
    if (isTeam(state)) { state.invited = null; state.inviteUsed = false; }
    if (state.showdown) state.showdown.passes = 0;
  }
  // Legt den naechsten wartenden Trigger auf die Kette (aktiver Spieler zuerst); Ziele werden dabei gewaehlt.
  function placeTrigger(state) {
    const pt = state.pendingTriggers;
    let i = pt.findIndex(x => x.controller === state.active); if (i < 0) i = 0;
    if (isTeam(state)) {   // CR 383.3.d.1: turn order from the Turn Player; CR 466.2.d.1: at a showdown the attacker first, the defender last
      const sd = state.showdown, rank = c => sd && sd.combat && c === sd.defender ? 9 : sd && c === sd.attacker ? -1 : (c - state.active + 4) % 4;
      for (let k = 0; k < pt.length; k++) if (rank(pt[k].controller) < rank(pt[i].controller) || (k < i && rank(pt[k].controller) === rank(pt[i].controller))) i = k;
    }
    const entry = pt.splice(i, 1)[0];
    if (entry.delayed) {
      putOnChain(state, { kind: 'trigger', cardId: null, defId: null, delayed: entry.delayed, controller: entry.controller, abilityIndex: 0, targets: [], choices: {}, text: entry.text }, entry);
      return;
    }
    const tr = trigOf(entry.defId, entry.idx);
    if (tr.targets && tr.targets.length) {
      startSelection(state, { kind: 'trigger', hookKind: 'trigger', player: entry.controller, defId: entry.defId, hookIndex: entry.idx, cardId: entry.srcId, entry, idx: 0, chosen: {}, ev: entry.ev });
      return;
    }
    putTrigger(state, entry, {});
  }
  function putTrigger(state, entry, chosen) {
    let extra = 0; const specs = trigOf(entry.defId, entry.idx).targets || [];
    for (const sp of specs) if (!sp.cost) for (const id of (chosen[sp.key] || [])) extra += deflectFor(state, id, entry.controller, getCard(state, entry.srcId));
    if (extra > 0) { pay(state, entry.controller, { energy: 0, power: 0, domains: [], any: extra }, false); L(state, entry.controller, pn(state, entry.controller) + ' pays ' + extra + ' Power for Deflect.', { kind: 'cost' }); }
    const flat = []; for (const k in chosen) if (k[0] !== '_') for (const id of chosen[k]) flat.push(id);
    putOnChain(state, { kind: 'trigger', cardId: entry.srcId, defId: entry.defId, controller: entry.controller, abilityIndex: entry.idx, sz: entry.sz, targets: flat, choices: chosen, text: entry.text, ev: entry.ev }, entry);
    { const it = state.chain[state.chain.length - 1]; L(state, entry.controller, 'Ability of ' + defs[entry.defId].name + ' (' + entry.text + ') goes on the chain' + (it && it.why ? ' - ' + it.why.replace(/\.$/, '') : '') + (it && it.extra ? ' [' + it.extra + ']' : '') + '.', { kind: 'trigger' }); }
    if (flat.length) fireChosen(state, entry.controller, flat, 'ability', getCard(state, entry.srcId));
  }

  // ============================ 5. Kontext, Zielauswahl, Aufloesung ============================
  // "Choose an opponent" (def.chooseOpp): the pick is stored on the effect task (mem.__opp); otherwise the next opponent in turn order
  const oppOf = (state, p, o) => { const m = o.task && o.task.mem; return isTeam(state) && m && m.__opp !== undefined ? foesOf(state, p)[m.__opp] : nextP(state, p); };
  function makeCtx(state, o) {
    const controller = o.controller;
    const src = o.cardId ? getCard(state, o.cardId) : null;
    // Rules 124 / 359.3.f: the source left and came back since the ability triggered - "me" is not that new object (referents return null).
    const stale = o.stale !== undefined ? o.stale : !!(src && o.sz !== undefined && (src.zc || 0) !== o.sz);
    let card = stale ? null : src;
    if (card && o.kind === 'trigger' && !(isBoardZone(src.zone) || src.zone === 'legend') && !(o.ev && DEAD_EVENTS[o.ev.type]) && !(defs[src.defId].zoneTriggers && (src.zone === 'trash' || src.zone === 'deck'))) card = null;
    const ctx = {
      state, E: stale ? Object.assign(Object.create(E), { getCard: (s, id) => (id === o.cardId ? null : getCard(s, id)) }) : E,
      controller, oppIdx: oppOf(state, controller, o), me: state.players[controller], opp: state.players[oppOf(state, controller, o)],
      stale, defId: o.defId, def: defs[o.defId], cardId: o.cardId, card, src: stale ? Object.assign({}, src, { zone: 'gone', attacking: false, defending: false, mods: [] }) : src, ev: o.ev || null, mem: o.mem || {}, choices: o.choices || {}, kind: o.kind, task: o.task || null
    };
    // HIDDEN-SCOPE (Regel 811.1.d / 355.6): aus Hidden gespielt -> alle Zielwahlen dieser Karte nur an dem Battlefield, an dem sie gespielt wird
    ctx.hiddenBf = o.hiddenBf || (o.ev && o.ev.type === 'play' && o.ev.fromHidden && o.ev.hiddenAt && o.ev.cardId === o.cardId ? o.ev.hiddenAt : null)
      || (o.kind === 'spell' && src ? (src.zone === 'hidden' ? src.hiddenAt : (src.zone === 'chain' && src.hiddenFrom ? src.hiddenFrom : null)) : null) || null;
    ctx.mode = modeOf(ctx.choices);                         // "Choose one": Index des gewaehlten Modus (null = keiner)
    ctx.t = k => ctx.choices[k] || [];
    ctx.tc = k => ctx.t(k).map(id => getCard(state, id)).filter(Boolean);
    ctx.log = (text, opts) => {
      const last = state.log[state.log.length - 1], me = pn(state, controller);
      if (/^plays an? /.test(text) && last && last.kind === 'play' && last.player === controller && last.text.indexOf(me + ' plays a') === 0) return;   // createToken already logged "plays a X token": no duplicate line from the card
      L(state, controller, me + ' ' + text, Object.assign({ kind: 'effect' }, opts || {}));
    };
    ctx.damage = (c, n) => dealDamage(state, c, n, { controller, kind: o.kind === 'spell' ? 'spell' : 'ability', source: o.cardId, sourceDef: o.defId, bonus: o.bonus || 0 });
    ctx.draw = n => draw(state, controller, n);
    // Legion: "in diesem Zug wurde bereits eine andere Karte gespielt" (beim Spielen der Karte selbst vorberechnet in ev.legion / task.legion)
    ctx.legion = () => (o.legion !== undefined ? !!o.legion : (o.ev && o.ev.legion !== undefined ? !!o.ev.legion : state.players[controller].playedThisTurn >= 1));
    ctx.paid = !!(o.paid || (o.ev && o.ev.extra));        // Zusatzkosten (def.extraCost) wurden bezahlt
    ctx.repeating = !!o.repeating;                          // [Repeat]: zweiter Durchlauf des Zaubereffekts
    ctx.playedFrom = o.from || null;                        // Zone, aus der der Zauber gespielt wurde ('hand' | 'hidden' | 'trash' | 'championZone' ...)
    ctx.to = o.to;                                          // beim Auswaehlen: gewaehlter Zielort der Einheit (bei play-Selektionen)
    ctx.showed = () => ((o.ev && o.ev.show) || (ctx.choices && ctx.choices._show) || (ctx.card && ctx.card.showed) || []).slice();   // [Show Off]: festgehaltene Werte der gezeigten Objekte ([] = nicht gezeigt)
    ctx.paidCost = key => ((o.ev && o.ev.costs && o.ev.costs[key]) || ctx.choices[key] || []).slice();   // Kostenwahl ("as an additional cost, kill a gear"): gewaehlte ids, [] = nicht bezahlt
    ctx.askCards = spec => askCards(state, ctx, spec);
    ctx.askOption = spec => askOption(state, ctx, spec);
    ctx.askMay = spec => askOption(state, ctx, Object.assign({ options: ['Yes', 'No'] }, spec));   // mem[key] === 0: ja
    ctx.yes = key => ctx.mem[key] === 0;
    // "Choose a battlefield": askBf({key, prompt, candidates?}) fragt per Option-Entscheidung; bfPick(key) liefert die Battlefield-id (null = keine Wahl moeglich)
    ctx.askBf = spec => { let cands = (spec.candidates || state.battlefields.map(b => b.id)).slice(); if (ctx.hiddenBf && !spec.anyLoc && !(ctx.def && ctx.def.hiddenAnyLoc)) cands = cands.filter(id => id === ctx.hiddenBf); ctx.mem[spec.key + '_c'] = cands; if (!cands.length) { ctx.mem[spec.key] = -1; return; } askOption(state, ctx, { key: spec.key, prompt: spec.prompt, options: cands.map(id => bfName(state, id)) }); };
    ctx.bfPick = key => (ctx.mem[key + '_c'] || [])[ctx.mem[key]] || ((ctx.choices || {})['_' + key] || [])[0] || null;   // Wahl beim Spielen (H.pickBf, Schluessel '_bf') hat Vorrang vor der Wahl bei der Aufloesung
    ctx.canPay = cost => canPay(state, controller, Object.assign({ energy: 0, power: 0, domains: [], any: 0 }, cost), false);
    ctx.pay = cost => { const c = Object.assign({ energy: 0, power: 0, domains: [], any: 0 }, cost); if (!canPay(state, controller, c, false)) return false; pay(state, controller, c, false); return true; };
    // Regel 811.1.d.5: spielt ein verdeckter Zauber / Play-Effekt eine Einheit (ohne Ortsangabe), dann dort, wo er verdeckt lag
    const hb = () => (ctx.hiddenBf && !(ctx.def && ctx.def.hiddenAnyLoc)) ? ctx.hiddenBf : null;
    const scoped = (c, opts) => { const o = opts || {}; return hb() && !o.to && defs[c.defId].type === 'unit' ? Object.assign({}, o, { only: [hb()], alsoTo: hb() }) : o; };
    ctx.playFree = (c, opts) => playCardEffect(state, opts && opts.player !== undefined ? opts.player : controller, c, scoped(c, opts));   // opts.player: ein anderer Spieler spielt (z. B. der Besitzer)
    ctx.playTokens = (defId, n, o) => playTokens(state, o && o.player !== undefined ? o.player : controller, defId, n === undefined ? 1 : n, o, hb());
    ctx.canPlay = (c, opts) => !!playCheck(state, opts && opts.player !== undefined ? opts.player : controller, c, scoped(c, opts));
    ctx.winScore = () => winScore(state);
    ctx.nearWin = (p, n) => state.players[p].points >= winScore(state) - (n === undefined ? 3 : n);
    return ctx;
  }
  const hookDefOf = o => defs[o.hookDef || o.defId];
  function hookOf(def, kind, idx) { if (kind === 'spell') return def; if (kind === 'trigger') return trigOf(def.id, idx); return abilityOf(def.id, idx); }
  // "Choose one" (def.modes = [{text, targets?, resolve|steps}]): Moduswahl beim Spielen. Die Wahl steht als choices._mode = ['<index>'] an Auswahl und Kette.
  // specsFor(d, chosen): gemeinsame Zielspecs (d.targets) + Zielspecs des gewaehlten Modus.
  const MODE_SPEC = { key: '_mode', mode: true, min: 1, max: 1 };
  const X_SPEC = { key: '_x', xPower: true, min: 1, max: 1 };   // def.xPower = {max(state, p, card) -> n}: frei waehlbare Zusatzkosten "pay any amount of Power" (Chronobreak); Wahl in choices._x = ['<X>'], Kosten +X [A]
  const modeOf = chosen => (chosen && chosen._mode && chosen._mode.length ? Number(chosen._mode[0]) : null);
  function specsFor(d, chosen) {
    const base = d.targets || []; if (!d.modes) return base;
    const m = modeOf(chosen); return m === null || !d.modes[m] ? base : base.concat(d.modes[m].targets || []);
  }
  // Wirksamer Hook eines Zaubers mit Modi: Karte + gewaehlter Modus (resolve/steps des Modus ersetzen die der Karte)
  function spellHook(def, choices) {
    if (!def.modes) return def; const m = modeOf(choices); if (m === null || !def.modes[m]) return def;
    const md = def.modes[m], h = Object.assign({}, def, { targets: specsFor(def, choices) }); delete h.resolve; delete h.steps;
    if (md.resolve) h.resolve = md.resolve; if (md.steps) h.steps = md.steps; return h;
  }
  // Ist Modus i spielbar (alle Pflichtziele des Modus haben legale Kandidaten)?
  function modeAvailable(state, sel, i) {
    const d = defs[sel.defId], md = d.modes[i];
    const ch = Object.assign({}, sel.chosen, { _mode: [String(i)] });
    if (md.condition && !md.condition(makeCtx(state, { controller: sel.player, defId: sel.defId, cardId: sel.cardId, choices: ch, kind: 'spell', paid: sel.extra }))) return false;
    for (const sp of (md.targets || [])) {
      if (sp.cost) continue;
      const ctx = makeCtx(state, { controller: sel.player, defId: sel.defId, cardId: sel.cardId, choices: ch, kind: 'spell', paid: sel.extra, to: sel.to });
      const cands = filterChoosable(state, sel.player, sp.cand(ctx), ctx, sp).filter(id => selCanPay(state, sel, selExtra(state, sel, [id]), withChoice({ chosen: ch }, sp.key, [id])));
      if (cands.length < sp.min) return false;
    }
    return true;
  }
  // def.grantsExtraCost(state, src, p, card) -> Kostenwahl-Spec | null: eine Quelle (Legende) bietet dem Spieler beim Spielen eines ZAUBERS optionale Zusatzkosten (Seraphine, Starry-Eyed Songstress).
  // Rueckgabe: { key, prompt, max, cand, valid?, reduce }; cost:true und min:0 setzt die Engine. Die Specs werden an die Zielwahl des Zaubers angehaengt.
  function extraCostSpecs(state, p, card) {
    if (!RB.Cards.flags.grantsExtraCost || !card || defs[card.defId].type !== 'spell') return [];
    const out = []; for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (!sd.grantsExtraCost || ctrlOfSource(state, src) !== p) continue; const sp = sd.grantsExtraCost(state, src, p, card); if (sp) out.push(Object.assign({ costAction: 'exhaust' }, sp, { cost: true, min: 0 })); }
    return out;
  }
  const DEST_SPEC = { key: '_to', option: true, prompt: 'Where do you play the unit?', cand: c => c.state.pendingSel.dests, label: (v, c) => v === 'base' ? 'Base' : bfName(c.state, v) };
  function selSpecs(sel, state) {
    const specs = baseSelSpecs(sel, state);
    return sel.dests && sel.dests.length > 1 ? [DEST_SPEC].concat(specs) : specs;
  }
  function baseSelSpecs(sel, state) {
    if (sel.hookKind === 'spell') { const d = defs[sel.defId], xs = state && sel.kind === 'play' ? extraCostSpecs(state, sel.player, getCard(state, sel.cardId)) : [], xp = d.xPower && sel.kind === 'play' ? [X_SPEC] : [];
      if (!d.modes) return xp.concat(d.targets || [], xs); const m = modeOf(sel.chosen); return xp.concat(d.targets || [], [MODE_SPEC], m === null ? [] : (d.modes[m].targets || []), xs); }
    if (sel.hookKind === 'trigger') return trigOf(sel.defId, sel.hookIndex).targets || [];
    return abilityOf(sel.hookDef || sel.defId, sel.hookIndex).targets || [];
  }
  // Wirkung der Kostenwahl auf die Kosten: spec.reduce ({energy,power} | Zahl je gewaehltem Objekt), spec.free (Kosten ignorieren)
  // spec.reduce darf eine Funktion der gewaehlten Karte sein: reduce(card) -> Zahl | {energy, power} (Atakhan: Kosten der getoeteten Einheit)
  function specEffects(specs, chosen, state) {
    const o = { reduceEnergy: 0, reducePower: 0, free: false };
    for (const sp of specs) {
      if (!sp.cost) continue; const ids = chosen[sp.key] || []; if (!ids.length) continue;
      if (sp.free) o.free = true;
      if (sp.reduce) for (const id of ids) {
        const rd = typeof sp.reduce === 'function' ? sp.reduce(getCard(state, id), state) : sp.reduce; if (!rd) continue;
        if (typeof rd === 'number') o.reduceEnergy += rd; else { o.reduceEnergy += rd.energy || 0; o.reducePower += rd.power || 0; }
      }
    }
    return o;
  }
  function playOpts(state, sel, chosen) {
    const d = defs[sel.defId], ch = chosen || sel.chosen, sps = specsFor(d, ch).concat(sel.kind === 'play' ? extraCostSpecs(state, sel.player, getCard(state, sel.cardId)) : []), fx = specEffects(sps, ch, state), targets = [];
    for (const sp of sps) if (!sp.cost) for (const id of (ch[sp.key] || [])) targets.push(id);   // gewaehlte Ziele (targetCostAura: "spells that choose me cost less")
    let xAny = 0, xEnergy = 0;
    if (ch._x && ch._x.length) { const xi = Number(ch._x[0]); if (d.xPower && d.xPower.options) { const op = d.xPower.options[xi]; if (op) { xAny = op.any || 0; xEnergy = op.energy || 0; } } else xAny = xi; }   // X-Zusatzkosten: Zahl (xPower.max) oder Auswahl aus xPower.options [{label, energy, any, n}]
    return { xAny, xEnergy, to: sel.to || null, targets, auraAny: sel.auraAny || 0, alt: sel.alt || null, accelerate: !!sel.accelerate, extra: !!sel.extra, hidden: !!sel.hidden, ignoreEnergy: !!sel.ignoreEnergy || fx.free, ignorePower: !!sel.ignorePower || fx.free,
      reduceEnergy: (sel.reduceEnergy || 0) + fx.reduceEnergy, reducePower: (sel.reducePower || 0) + fx.reducePower };
  }
  // Kosten einer Faehigkeit (ab.cost: exhaust, energy, any (Power), recycleTrash, discard, spendBuff, killSelf) als Zahlungsobjekt
  const abilityPay = ab => ({ xp: (ab.cost && ab.cost.xp) || 0, energy: (ab.cost && ab.cost.energy) || 0, power: (ab.cost && ab.cost.power) || 0, domains: (ab.cost && ab.cost.domains) ? ab.cost.domains.slice() : [], any: (ab.cost && ab.cost.any) || 0 });

  // --- Zielauswahl beim Spielen (kind:'play'), bei Faehigkeiten (kind:'activate') und beim Auslegen eines Triggers (kind:'trigger') ---
  function startSelection(state, sel) { state.pendingSel = sel; advanceSelection(state); }
  function selExtra(state, sel, newIds) {
    let n = 0;
    for (const sp of selSpecs(sel, state)) { if (sp.cost || sp.mode) continue; for (const id of (sel.chosen[sp.key] || [])) n += deflectFor(state, id, sel.player, getCard(state, sel.cardId)); }
    for (const id of newIds) n += deflectFor(state, id, sel.player, getCard(state, sel.cardId));
    return n;
  }
  const withChoice = (sel, key, ids) => { const ch = Object.assign({}, sel.chosen); ch[key] = ids; return ch; };
  // "Can't be chosen by enemy spells and abilities" (def.cantBeChosen(state, src, byPlayer, target)): Kandidaten fuer Zielwahlen von Zaubern/Faehigkeiten/Triggern filtern (nicht bei Kostenwahlen)
  // Hidden-Scope: nur Objekte an diesem Battlefield (Einheiten/Gear/verdeckte Karten/Battlefield selbst); Karten ausserhalb des Bretts (Trash, Hand ...) und Spec.anyLoc bleiben
  function hiddenScopeFilter(state, ids, ctx, spec) {
    const bf = ctx && ctx.hiddenBf; if (!bf || (spec && spec.anyLoc) || (ctx.def && ctx.def.hiddenAnyLoc)) return ids;
    return ids.filter(id => {
      if (id === bf) return true; if (isBfId(id)) return false;
      const t = getCard(state, id); if (!t) return true;
      let z = t.zone; if (z === 'hidden') z = t.hiddenAt;
      if (t.attachedTo) { const u = getCard(state, t.attachedTo); if (u) z = u.zone; }
      return z === bf || !(z === 'base' || isBfId(z));
    });
  }
  // "Choose a battlefield" beim Spielen (H.pickBf: option+indep+dest): aus Hidden nur das eigene Battlefield (Zielorte von Bewegungen/pickDest bleiben frei)
  const hiddenBfVals = (ctx, spec, vals) => (ctx && ctx.hiddenBf && spec && spec.option && spec.indep && spec.dest && !spec.anyLoc && !(ctx.def && ctx.def.hiddenAnyLoc)) ? vals.filter(v => v === ctx.hiddenBf) : vals;
  function filterChoosable(state, p, ids, ctx, spec) {
    if (ctx && ctx.hiddenBf) ids = hiddenScopeFilter(state, ids, ctx, spec);
    ids = ids.filter(id => { const t = getCard(state, id); return !(t && foe(t.controller, p) && t.mods.some(m => m.cantBeChosen)); });   // Mod "kann nicht von gegnerischen Zaubern/Faehigkeiten gewaehlt werden" (Twilight Shroud)
    if (!RB.Cards.flags.cantBeChosen) return ids;
    const srcs = sourceCards(state).filter(src => defs[src.defId].cantBeChosen); if (!srcs.length) return ids;
    return ids.filter(id => { const t = getCard(state, id); return !t || !srcs.some(src => defs[src.defId].cantBeChosen(state, src, p, t)); });
  }
  // ab.costMod(state, host, targetIds) -> {energy: -n}: Faehigkeitskosten haengen von der Zielwahl ab (Hextech Gauntlets: Equip-Energie um die Macht der Einheit verringert)
  // def.abilityCostAura(state, src, p, host, ab) -> {energy, any, either}: aendert die Kosten aktivierter Faehigkeiten von host (Piltovan Forge, Risen Altar: ab.empower)
  function abilityAura(state, p, host, ab, c) {
    if (!RB.Cards.flags.abilityCostAura || ab.mana) return;
    for (const src of sourceCards(state)) {
      const sd = defs[src.defId]; if (!sd.abilityCostAura) continue; const r = sd.abilityCostAura(state, src, p, host, ab); if (!r) continue;
      if (r.energy) c.energy = Math.max(0, c.energy + r.energy);
      if (r.any) c.any = Math.max(0, c.any + r.any);
      if (r.either) for (let i = 0; i < r.either; i++) { if (c.energy > 0) c.energy--; else if (c.any > 0) c.any--; else if (c.power > 0) c.power--; }
    }
  }
  function abilityCostMod(state, host, ab, c, chosen) {
    if (!ab.costMod) return; const ids = [];
    for (const sp of (ab.targets || [])) if (!sp.cost) for (const id of (chosen[sp.key] || [])) ids.push(id);
    if (!ids.length) return; const r = ab.costMod(state, host, ids); if (r) c.energy = Math.max(0, c.energy + (r.energy || 0));
  }
  // Ermaessigung durch ab.costDyn (Empower: "kostet [1] weniger je Rune"), gemeinsam fuer Pruefung, Zielwahl und Bezahlung
  function abilityDyn(state, host, ab, c) { if (ab.costDyn) { const r = ab.costDyn(state, host); if (r) c.energy = Math.max(0, c.energy + (r.energy || 0)); } }
  function selCanPay(state, sel, extra, chosen) {
    if (sel.kind === 'play') {
      const card = getCard(state, sel.cardId); const c = costOf(state, sel.player, card, playOpts(state, sel, chosen)); c.any += extra;
      return canPay(state, sel.player, c, payKind(card));
    }
    if (sel.kind === 'activate') {
      const ab = abilityOf(sel.hookDef || sel.defId, sel.hookIndex), c = abilityPay(ab); c.any += extra; abilityCostMod(state, getCard(state, sel.cardId), ab, c, chosen); abilityDyn(state, getCard(state, sel.cardId), ab, c); abilityAura(state, sel.player, getCard(state, sel.cardId), ab, c);
      return canPay(state, sel.player, c, abilityKind(getCard(state, sel.cardId)));
    }
    return canPay(state, sel.player, { energy: 0, power: 0, domains: [], any: extra }, false);
  }
  function advanceSelection(state) {
    const sel = state.pendingSel;
    while (sel.idx < selSpecs(sel, state).length) {
      const spec = selSpecs(sel, state)[sel.idx];
      if (spec.mode) {   // Moduswahl ("Choose one"): nur Modi mit legalen Zielen
        const d0 = defs[sel.defId], av = []; for (let i = 0; i < d0.modes.length; i++) if (modeAvailable(state, sel, i)) av.push(i);
        if (!av.length) { state.pendingSel = null; if (sel.kind === 'repeat') repeatFizzle(state, sel); return; }
        if (av.length === 1) { sel.chosen._mode = [String(av[0])]; sel.idx++; continue; }
        state.decision = { player: sel.player, kind: 'option', prompt: d0.name + ': Choose one.', options: av.map(i => d0.modes[i].text), map: av, canCancel: (sel.kind === 'play' || sel.kind === 'activate') && !sel.effect, forCard: sel.cardId, key: '_mode', cont: { t: 'sel' } };
        return;
      }
      if (spec.xPower) {   // X-Zusatzkosten: Zahl (hoechstens so viel, wie sich bezahlen laesst) oder Auswahl aus festen Kostenoptionen
        const d0 = defs[sel.defId], card0 = getCard(state, sel.cardId), ops = d0.xPower.options;
        const okFor = x => selCanPay(state, sel, selExtra(state, sel, []), Object.assign({}, sel.chosen, { _x: [String(x)] }));
        let av = [], labels = [];
        if (ops) { for (let i = 0; i < ops.length; i++) if (okFor(i)) { av.push(i); labels.push(ops[i].label); } }
        else { const mx = d0.xPower.max ? d0.xPower.max(state, sel.player, card0) : 10; let ok = 0; for (let x = 1; x <= mx; x++) if (okFor(x)) ok = x; else break; for (let x = 0; x <= ok; x++) { av.push(x); labels.push(String(x)); } }
        if (av.length <= 1) { sel.chosen._x = [String(av.length ? av[0] : 0)]; sel.idx++; continue; }
        state.decision = { player: sel.player, kind: 'option', prompt: d0.name + (ops ? ': Which additional cost (Repeat) do you pay?' : ': How much extra Power do you pay (X)?'), options: labels, map: av, canCancel: (sel.kind === 'play' || sel.kind === 'activate') && !sel.effect, forCard: sel.cardId, key: '_x', cont: { t: 'sel' } };
        return;
      }
      const ctx = makeCtx(state, { controller: sel.player, defId: sel.hookDef || sel.defId, cardId: sel.cardId, choices: sel.chosen, ev: sel.ev, kind: sel.hookKind === 'spell' ? 'spell' : (sel.hookKind === 'activated' ? 'ability' : 'trigger'), hookIndex: sel.hookIndex, paid: sel.extra, to: sel.to });
      if (spec.option) {   // Auswahl bei Spielen/Aktivieren/Triggern (Ziel, Zielort, Modus ...): spec.cand(ctx) -> Werte (Strings), spec.label(value, ctx) -> Anzeigetext. Wert steht in choices[key] = [value] (key mit '_': kein Ziel-Id)
        const vals = hiddenBfVals(ctx, spec, spec.cand(ctx) || []);
        if (!vals.length) { if (spec.min === 0 || spec.skipIfNone) { sel.chosen[spec.key] = []; sel.idx++; continue; } state.pendingSel = null; if (sel.kind === 'repeat') repeatFizzle(state, sel); return; }
        if (vals.length === 1) { sel.chosen[spec.key] = [String(vals[0])]; sel.idx++; continue; }
        state.decision = { player: sel.player, kind: 'option', prompt: spec.prompt, options: vals.map(v => spec.label ? spec.label(v, ctx) : String(v)), values: vals.map(String), map: vals.map((v, i) => i), canCancel: (sel.kind === 'play' || sel.kind === 'activate') && !sel.effect, forCard: sel.cardId, key: spec.key, cont: { t: 'sel' } };
        return;
      }
      let cands = spec.cand(ctx);
      if (!spec.cost) { cands = filterChoosable(state, sel.player, cands, ctx, spec); cands = cands.filter(id => selCanPay(state, sel, selExtra(state, sel, [id]), withChoice(sel, spec.key, [id]))); }
      if (sel.kind === 'repeat' && spec.cost) { sel.idx++; continue; }
      if (cands.length === 0 && spec.min === 0) { sel.chosen[spec.key] = []; sel.idx++; continue; }
      if (cands.length < spec.min && spec.skipIfNone) { sel.chosen[spec.key] = []; sel.idx++; continue; }   // skipIfNone: Spec ohne Kandidaten ueberspringen, Trigger bleibt
      if (cands.length < spec.min) { state.pendingSel = null; if (sel.kind === 'repeat') repeatFizzle(state, sel); return; }   // Trigger ohne legales Ziel wird nicht auf die Kette gelegt
      if (spec.min > 0 && cands.length <= spec.min) { sel.chosen[spec.key] = cands.slice(); sel.idx++; continue; }
      // Kostenwahl mit reduce/free: mindestens so viele Objekte verlangen, dass die Karte danach bezahlbar ist
      let need = spec.min;
      if (spec.cost && (spec.reduce || spec.free)) { const cap = Math.min(spec.max, cands.length); while (need < cap) { const ch = Object.assign({}, sel.chosen); ch[spec.key] = cands.slice(0, need); if (selCanPay(state, sel, selExtra(state, sel, []), ch)) break; need++; } }
      let maxN = Math.min(spec.max, cands.length), validSizes = null;
      if (spec.valid) {   // Mengenbedingung (valid): min/max der Entscheidung duerfen nur Groessen bewerben, fuer die es eine erlaubte Wahl gibt (sonst zeigt die UI einen Button, der abgelehnt wird)
        const okSizes = []; let budget = 4000;
        const tryCombo = (n, start, cur) => { if (budget <= 0) return true; if (cur.length === n) { budget--; return !!spec.valid(ctx, cur.slice()) && (!spec.cost || !(spec.reduce || spec.free) || selCanPay(state, sel, selExtra(state, sel, []), withChoice(sel, spec.key, cur))); }
          for (let i = start; i < cands.length; i++) { cur.push(cands[i]); const ok = tryCombo(n, i + 1, cur); cur.pop(); if (ok) return true; } return false; };
        for (let n = need; n <= maxN; n++) if (tryCombo(n, 0, [])) okSizes.push(n);
        if (okSizes.length) { need = okSizes[0]; maxN = okSizes[okSizes.length - 1]; if (okSizes.length < maxN - need + 1) validSizes = okSizes; }   // validSizes: Luecken (Seraphine: 0 oder 4)
      }
      state.decision = { player: sel.player, kind: 'targets', prompt: spec.prompt, candidates: cands, min: need, max: maxN,
        canCancel: (sel.kind === 'play' || sel.kind === 'activate') && !sel.effect, forCard: sel.cardId, key: spec.key, cont: { t: 'sel' } };
      if (validSizes) state.decision.sizes = validSizes;   // nur diese Anzahlen sind erlaubt (UI: Bestaetigen nur dann aktivieren)
      if (spec.cost) state.decision.isCost = true;
      return;
    }
    const done = state.pendingSel; state.pendingSel = null;
    if (done.kind === 'play') finalizePlay(state, done); else if (done.kind === 'activate') finalizeActivate(state, done); else if (done.kind === 'repeat') repeatChosen(state, done); else putTrigger(state, done.entry, done.chosen);
  }
  // [Repeat] mit neuer Zielwahl ("may make different choices"): die Wahl laeuft als Auswahl der Art 'repeat', danach geht der Effekt-Task weiter
  function repeatTask(state, sel) { return state.tasks.find(t => t.t === 'effect' && t.kind === 'spell' && t.cardId === sel.cardId && t.repeated); }
  function repeatFizzle(state, sel) {
    const task = repeatTask(state, sel); if (!task) return;
    L(state, task.controller, 'The repeat of ' + defs[task.defId].name + ' fizzles (no valid target).', { kind: 'effect' }); finishTask(state, task);
  }
  function repeatChosen(state, sel) {
    const task = repeatTask(state, sel); if (!task) return;
    const extra = selExtra(state, sel, []); if (extra > 0) pay(state, sel.player, { energy: 0, power: 0, domains: [], any: extra }, false);
    task.choices = sel.chosen;
    const flat = []; for (const k in sel.chosen) if (k[0] !== '_') for (const id of sel.chosen[k]) flat.push(id);
    task.tz = targetStamps(state, flat);
    L(state, task.controller, 'The effect of ' + defs[task.defId].name + ' is repeated (Repeat) - new choice.', { kind: 'effect' });
    if (flat.length) fireChosen(state, task.controller, flat, 'spell', getCard(state, task.cardId));
  }
  function answerSelection(state, p, action) {
    const d = state.decision, sel = state.pendingSel;
    if (action.type === 'cancel') {
      if (!d.canCancel) return 'You cannot cancel here.';
      state.pendingSel = null; state.decision = null; return null;
    }
    if (d.kind === 'option' && d.key === '_x') {
      if (action.type !== 'option' || !Number.isInteger(action.index) || action.index < 0 || action.index >= d.options.length) return 'Invalid option.';
      sel.chosen._x = [String(d.map ? d.map[action.index] : action.index)]; sel.idx++; state.decision = null; advanceSelection(state); return null;
    }
    if (d.kind === 'option' && d.key === '_mode') {
      if (action.type !== 'option' || !Number.isInteger(action.index) || action.index < 0 || action.index >= d.map.length) return 'Invalid option.';
      sel.chosen._mode = [String(d.map[action.index])]; sel.idx++; state.decision = null; advanceSelection(state); return null;
    }
    if (d.kind === 'option' && d.values) {   // option-Spec (play-time Zielort/Modus)
      if (action.type !== 'option' || !Number.isInteger(action.index) || action.index < 0 || action.index >= d.values.length) return 'Invalid option.';
      sel.chosen[d.key] = [d.values[action.index]]; sel.idx++; state.decision = null; advanceSelection(state); return null;
    }
    if (action.type !== 'choose') return 'Please choose targets.';
    const err = checkChoice(d, action.ids); if (err) return err;
    const spec = selSpecs(sel, state)[sel.idx];
    if (spec.valid && !spec.valid(makeCtx(state, { controller: sel.player, defId: sel.hookDef || sel.defId, cardId: sel.cardId, choices: sel.chosen, ev: sel.ev, kind: sel.hookKind === 'spell' ? 'spell' : (sel.hookKind === 'activated' ? 'ability' : 'trigger'), paid: sel.extra, to: sel.to }), action.ids)) return 'This choice is not allowed.';   // spec.valid(c, ids): Mengenbedingung (Tricksy Tentacles: Gesamtmacht)
    if (!spec.cost) { if (!selCanPay(state, sel, selExtra(state, sel, action.ids), withChoice(sel, spec.key, action.ids))) return 'Not enough resources for the additional Deflect cost.'; }
    else { const ch = Object.assign({}, sel.chosen); ch[spec.key] = action.ids; if (!selCanPay(state, sel, selExtra(state, sel, []), ch)) return 'Not enough resources for this cost choice.'; }
    sel.chosen[spec.key] = action.ids.slice(); sel.idx++; state.decision = null;
    advanceSelection(state); return null;
  }
  function checkChoice(d, ids) {
    if (!Array.isArray(ids)) return 'Invalid selection.';
    const seen = {};
    for (const id of ids) { if (typeof id !== 'string' || seen[id] || d.candidates.indexOf(id) < 0) return 'Invalid selection.'; seen[id] = 1; }
    if (ids.length < d.min || ids.length > d.max) return 'Wrong number of targets chosen (' + d.min + (d.max !== d.min ? '–' + d.max : '') + ').';
    return null;
  }

  // --- Entscheidungen waehrend einer Aufloesung (aus Karten-Schritten) ---
  // spec: {key, prompt, candidates, min, max, cards?, player?}   player: wer entscheidet (Standard: Kontrolleur)
  function askCards(state, ctx, spec) {
    // "Can't be chosen" (Twilight Shroud, Stealth-artige Karten) gilt auch fuer Wahlen bei der Aufloesung: Objekte auf dem Brett, die ein Gegner des Effekt-Kontrolleurs nicht waehlen darf, sind keine Kandidaten.
    // (Nicht betroffen: Effekte ohne Wahl wie "each"/"all"/"random" - die laufen nicht ueber askCards.)
    const onBoardIds = spec.candidates.filter(id => { const t = getCard(state, id); return t && isBoardZone(t.zone) && (isUnitCard(t) || isGearCard(t)); });
    const allowed = onBoardIds.length ? new Set(filterChoosable(state, ctx.controller, onBoardIds)) : null;
    let scoped = spec.candidates; if (ctx.hiddenBf && !spec.anyLoc) { const ok = new Set(hiddenScopeFilter(state, spec.candidates, ctx, spec)); scoped = spec.candidates.filter(id => ok.has(id)); }
    const cands = scoped.filter(id => !allowed || onBoardIds.indexOf(id) < 0 || allowed.has(id));
    // Angesehene Karten (spec.cards) muessen dem Spieler gezeigt werden, auch wenn nichts waehlbar ist (Fate Weaver ohne passenden Zauber): Bestaetigungs-Entscheidung (info: true, keine Kandidaten)
    const shown = spec.cards && spec.cards.length > cands.length && spec.min === 0 && !spec.noInfo;
    if (cands.length === 0 && !shown) { ctx.mem[spec.key] = []; return; }
    if (cands.length <= spec.min && !shown) { ctx.mem[spec.key] = cands; return; }
    state.decision = { player: spec.player !== undefined ? spec.player : ctx.controller, kind: 'targets', prompt: spec.prompt, candidates: cands, min: spec.min, max: Math.min(spec.max, cands.length),
      canCancel: false, forCard: ctx.cardId, key: spec.key, cont: { t: 'effect', key: spec.key } };
    if (spec.cards) state.decision.cards = spec.cards;
    if (shown && !cands.length) state.decision.info = true;
  }
  function askOption(state, ctx, spec) {
    if (spec.options.length <= 1) { ctx.mem[spec.key] = 0; return; }
    state.decision = { player: spec.player !== undefined ? spec.player : ctx.controller, kind: 'option', prompt: spec.prompt, options: spec.options.slice(), canCancel: false, forCard: ctx.cardId, key: spec.key, cont: { t: 'effect', key: spec.key } };
    if (spec.cards) state.decision.cards = spec.cards;
  }
  function answerEffect(state, p, action) {
    const d = state.decision, task = state.tasks[state.tasks.length - 1];
    if (!task || task.t !== 'effect') throw new Error('answerEffect without an effect task');
    if (d.kind === 'targets') {
      if (action.type !== 'choose') return 'Please make a selection.';
      const err = checkChoice(d, action.ids); if (err) return err;
      task.mem[d.key] = action.ids.slice();
    } else {
      if (action.type !== 'option' || !Number.isInteger(action.index) || action.index < 0 || action.index >= d.options.length) return 'Invalid option.';
      task.mem[d.key] = action.index;
    }
    state.decision = null; return null;
  }

  // --- Effekt-Task: fuehrt Schritte eines Hooks aus; pausiert bei Entscheidungen ---
  function pushEffect(state, o) {
    state.tasks.push(Object.assign({ t: 'effect', step: 0, mem: {}, validated: false, choices: {} }, o));
  }
  const taskCtx = (state, task) => makeCtx(state, { stale: task.stale, sz: task.sz, controller: task.controller, defId: task.hookDef || task.defId, cardId: task.cardId, choices: task.choices, ev: task.ev, kind: task.kind, mem: task.mem, task, legion: task.legion, paid: task.extra, bonus: task.bonus, repeating: !!task.repeated, from: task.from });
  function validateTargets(state, task, hook) {
    const specs = hook.targets || []; if (!specs.length) return true;
    const ctx = taskCtx(state, task);
    let mandatory = false, left = false, lost = false;
    for (const sp of specs) {
      if (sp.cost) continue;
      const cands = sp.cand(ctx); const valid = (task.choices[sp.key] || []).filter(id => cands.indexOf(id) >= 0 && sameObject(state, task.tz, id));
      if (valid.length < (task.choices[sp.key] || []).length) lost = true;
      task.choices[sp.key] = valid;
      if (sp.min >= 1) mandatory = true;
      if (valid.length) left = true;
    }
    if (!mandatory || left) return true;
    // Rules 359.3.e: the spell/ability still resolves; only instructions about illegal targets are ignored.
    // hook.partial = it has instructions that don't depend on a target (its steps must cope with empty target lists).
    if (hook.partial && lost) L(state, task.controller, 'Illegal target of ' + defs[task.defId].name + ' is ignored; the rest still happens.', { kind: 'effect' });
    return !!hook.partial;
  }
  function finishTask(state, task) {
    if (task.kind === 'spell' && task.card && task.card.zone === 'chain') {
      const c = task.card; task.card = null; resetCard(c); newObject(c); c.controller = c.owner;
      if (task.toZone === 'banished') { c.zone = 'banished'; state.players[c.owner].banished.push(c); fire(state, { type: 'banished', player: c.owner, cardId: c.id, from: 'chain' }); }
      else if (task.toZone === 'recycle') { c.zone = 'deck'; state.players[c.owner].deck.push(c); L(state, c.owner, cardName(c) + ' is recycled.', { kind: 'effect' }); fire(state, { type: 'recycled', player: c.owner, cardId: c.id, from: 'chain' }); batchAdd(state, 'recycled', c.owner, c.id); }
      else if (trashDest(state, c, 'chain') === 'banished') { c.zone = 'banished'; state.players[c.owner].banished.push(c); fire(state, { type: 'banished', player: c.owner, cardId: c.id, from: 'chain' }); }
      else { c.zone = 'trash'; state.players[c.owner].trash.push(c); }
      // task.replay = {player, cost: {energy, power, any}, prompt}: nach dem Aufloesen darf `player` den Zauber aus dem Trash erneut spielen (Death from Below, Dancing Grenade)
      if (task.replay && c.zone === 'trash') pushEffect(state, { kind: 'replay', defId: c.defId, cardId: c.id, controller: task.replay.player, player: task.replay.player, cost: task.replay.cost, prompt: task.replay.prompt, validated: true });
    }
    const i = state.tasks.indexOf(task); if (i >= 0) state.tasks.splice(i, 1);
  }
  function runReplay(state, task) {
    const card = getCard(state, task.cardId), p = task.player;
    if (task.step === 0) {
      if (!card || card.zone !== 'trash' || !playCheck(state, p, card, { altCost: task.cost })) { finishTask(state, task); return; }
      task.step = 1;
      state.decision = { player: p, kind: 'option', prompt: task.prompt, options: ['Yes', 'No'], canCancel: false, forCard: task.cardId, key: 'r', cont: { t: 'effect', key: 'r' }, cards: [{ id: card.id, defId: card.defId }] };
      return;
    }
    finishTask(state, task);
    if (task.mem.r === 0 && card && card.zone === 'trash') playCardEffect(state, p, card, { altCost: task.cost });
  }
  function runReplace(state, task) {
    const card = getCard(state, task.cardId);
    if (task.step === 0) {
      if (!card || !isBoardZone(card.zone)) { if (card) card.deathPending = false; finishTask(state, task); return; }
      task.step = 1;
      state.decision = { player: task.controller, kind: 'option', prompt: task.prompt, options: ['Yes', 'No'], canCancel: false, forCard: task.cardId, key: 'r', cont: { t: 'effect', key: 'r' }, cards: [{ id: card.id, defId: card.defId }] };
      return;
    }
    if (card && isBoardZone(card.zone) && task.mem.r === 0 && task.askCards && task.mem.c === undefined) {   // replaceDeath {askCards}: zusaetzliche Kartenwahl (Mordekaiser: welche eigene Einheit wird getoetet)
      const ac = task.askCards, cands = ac.candidates.filter(id => { const x = getCard(state, id); return x && isBoardZone(x.zone); });
      if (cands.length < (ac.min === undefined ? 1 : ac.min)) task.mem.c = [];
      else if (cands.length <= (ac.min === undefined ? 1 : ac.min)) task.mem.c = cands;
      else { state.decision = { player: task.controller, kind: 'targets', prompt: ac.prompt, candidates: cands, min: ac.min === undefined ? 1 : ac.min, max: Math.min(ac.max || 1, cands.length), canCancel: false, forCard: task.cardId, key: 'c', cont: { t: 'effect', key: 'c' } }; return; }
    }
    if (card) card.deathPending = false;
    if (card && isBoardZone(card.zone)) {
      let saved = false;
      if (task.mem.r === 0) {
        if (task.rep.t === 'mod') {
          const i = card.mods.findIndex(m => m.replaceDeath && m.pay);
          if (i >= 0 && canPay(state, card.controller, { energy: 0, power: 0, domains: [], any: task.rep.pay }, false)) { pay(state, card.controller, { energy: 0, power: 0, domains: [], any: task.rep.pay }, false); card.mods.splice(i, 1); saveFromDeath(state, card, task.rep.why); saved = true; }
        } else { const src = getCard(state, task.rep.srcId); if (src && defs[src.defId].replaceDeath(state, src, card, 'apply', task.mem.c || []) === true) saved = true; }
      }
      if (!saved) { const i = card.mods.findIndex(m => m.replaceDeath && m.pay); if (i >= 0 && task.mem.r !== 0) card.mods.splice(i, 1); killUnit(state, card, Object.assign({ noReplace: true }, task.cause || {})); }
    }
    finishTask(state, task);
  }
  // Rueckfrage mitten in einer Engine-Funktion, die ein Karten-Schritt aufruft (revealTop, playFree): Frage stellen, den Schritt abbrechen und nach der Antwort NEU ausfuehren.
  // Die Antwort (Optionsindex) liegt dann in task.mem; nur fuer Entscheidungen am Anfang eines Schritts sinnvoll (Zustandsaenderungen davor wuerden sich wiederholen). Ohne Effekt-Task: null (kein Ersatz).
  class RetryStep extends Error {}
  let CUR_TASK = null, CUR_STATE = null;
  function askRetry(state, o) {
    const task = CUR_TASK; if (!task) return null;
    const k = '__a' + task.step + ':' + o.key;
    if (task.mem[k] !== undefined) return task.mem[k];
    state.decision = { player: o.player, kind: 'option', prompt: o.prompt, options: o.options.slice(), canCancel: false, forCard: task.cardId, key: k, cont: { t: 'effect', key: k } };
    if (o.cards) state.decision.cards = o.cards;
    throw new RetryStep();
  }
  function runEffect(state, task) {
    if (task.kind === 'replace') { runReplace(state, task); return; }
    if (task.kind === 'replay') { runReplay(state, task); return; }
    if (task.kind === 'delayed') { DELAYED[task.delayed.kind](state, task.delayed); finishTask(state, task); return; }
    const def = hookDefOf(task);
    let hook = task.kind === 'spell' ? spellHook(def, task.choices) : hookOf(def, task.kind, task.hookIndex);
    if (!task.validated) {
      task.validated = true;
      // decided once, when resolution starts: what the effect itself does to its source afterwards is not affected
      { const c = task.sz !== undefined && task.cardId ? getCard(state, task.cardId) : null; task.stale = !!c && (c.zc || 0) !== task.sz; }
      let ok = validateTargets(state, task, hook);
      if (ok && task.kind === 'trigger' && hook.condition && !task.stale) {   // stale source: the condition was met when it triggered
        const c0 = taskCtx(state, task);
        try { ok = !!hook.condition(c0); } catch (e) { if (c0.src) throw e; ok = true; }   // Quelle (z. B. ein Token) ist schon verschwunden: die Bedingung wurde beim Ausloesen geprueft
      }
      if (!ok) {
        EV(state, { type: 'fizzle', player: task.controller, sourceId: task.cardId || null, targetIds: [], cardName: def.name, itemId: task.id });
        L(state, task.controller, (task.kind === 'spell' ? def.name + ' fizzles' : 'Ability of ' + def.name + ' fizzles') + ' (target no longer valid).', { kind: 'effect' });
        finishTask(state, task); return;
      }
    }
    if (isTeam(state) && def.chooseOpp && task.step === 0 && task.mem.__opp === undefined && task.controller !== undefined) {
      state.decision = { player: task.controller, kind: 'option', prompt: def.name + ': choose an opponent.', options: foesOf(state, task.controller).map(q => pn(state, q)), values: foesOf(state, task.controller), canCancel: false, forCard: task.cardId, key: '__opp', cont: { t: 'effect', key: '__opp' } };
      return;
    }
    let steps = hook.steps || [hook.resolve || (() => {})];
    let guard = 0;
    for (;;) {
      while (task.step < steps.length) {
        if (++guard > 500) throw new Error('Endless effect loop: ' + task.defId);
        const ctx = taskCtx(state, task);
        const fn = steps[task.step]; task.step++;
        CAUSE = { by: task.kind === 'spell' ? 'spell' : 'ability', ctrl: task.controller };
        let r; CUR_TASK = task; CUR_STATE = state;
        try { r = fn(ctx); } catch (e) { if (e instanceof RetryStep) { task.step--; return; } throw e; } finally { CAUSE = null; CUR_TASK = null; CUR_STATE = null; }
        if (r === 'repeat') task.step--;
        if (state.decision) return;
      }
      // [Repeat]: bezahlte Zusatzkosten -> Effekt ein zweites Mal ausfuehren (gleiche Ziele; ungueltig gewordene entfallen; ctx.repeating = true)
      if (task.kind === 'spell' && task.repeat && !task.repeated) {
        task.repeated = true; task.step = 0; task.mem = {};
        if (def.modes || (hook.targets || []).some(sp => !sp.cost)) {   // neue Zielwahl (bei Modi auch neue Moduswahl) (Auswahl-Art 'repeat'; Kostenwahlen entfallen)
          const sel = { kind: 'repeat', hookKind: 'spell', hookIndex: 0, player: task.controller, defId: task.defId, cardId: task.cardId, idx: 0, chosen: {}, ev: null, effect: true };
          task.choices = {}; startSelection(state, sel);
          if (state.decision || state.pendingSel) return;                  // Spieler waehlt
          if (state.tasks.indexOf(task) < 0) return;                       // keine Ziele: verpufft
          hook = spellHook(def, task.choices); steps = hook.steps || [hook.resolve || (() => {})];
          continue;
        }
        if (validateTargets(state, task, hook)) { L(state, task.controller, 'The effect of ' + def.name + ' is repeated (Repeat).', { kind: 'effect' }); continue; }
        L(state, task.controller, 'The repeat of ' + def.name + ' fizzles (target no longer valid).', { kind: 'effect' });
      }
      break;
    }
    finishTask(state, task);
  }
  const DELAYED_TEXT = { readyRunes: 'Delayed effect (ready Runes)', returnControl: 'Delayed effect (return control)', playGold: 'A unit died: play a Gold token', returnBanished: 'Banished card returns to hand', empower: 'Delayed effect (Empower at end of turn)', disempower: 'Delayed effect (Disempower at end of turn)' };
  const DELAYED = {
    // Temporary (CR 816): stirbt, wenn es noch dasselbe Objekt ist und Temporary noch hat (Reaktionen koennen es retten/aendern)
    temporary(state, d) {
      const u = getCard(state, d.unitId); if (!u || !isBoardZone(u.zone) || !sameObject(state, d.tz, d.unitId) || u.controller !== d.player || !kwValue(state, u, 'Temporary') || temporarySuppressed(state, u)) return;
      L(state, u.controller, cardName(u) + ' (Temporary) dies.', { kind: 'death' }); killUnit(state, u);
    },
    // Hostile Takeover: am Zugende verliert der Spieler die Kontrolle ueber die Einheit; sie kommt in die Basis ihres Besitzers (d.unitId)
    returnControl(state, d) {
      const u = getCard(state, d.unitId); if (!u || !isBoardZone(u.zone) || u.controller === d.to || !sameObject(state, d.tz, d.unitId)) return;
      if (isUnitCard(u)) { const ctrl = u.controller; takeControl(state, u, d.to); u.exhausted = !!d.exhausted; L(state, ctrl, 'Control of ' + cardName(u) + ' ends.', { kind: 'effect' }); }
    },
    // Sanction: Empower/Disempower am Zugende (d.unitId)
    empower(state, d) { const u = getCard(state, d.unitId); if (u && isBoardZone(u.zone) && sameObject(state, d.tz, d.unitId)) empower(state, u, d.player); },
    disempower(state, d) { const u = getCard(state, d.unitId); if (u && isBoardZone(u.zone) && sameObject(state, d.tz, d.unitId)) disempower(state, u, d.player); },
    playGold(state, d) { playGold(state, d.player, 1); },
    // Ashe, Focused: die verbannte Karte kehrt auf die Hand ihres Besitzers zurueck
    returnBanished(state, d) {
      const c = getCard(state, d.cardId); if (!c || c.zone !== 'banished' || !sameObject(state, d.tz, d.cardId)) return;
      moveCardTo(state, c, 'hand'); L(state, d.player, cardName(c) + ' returns to the hand of ' + pn(state, d.player) + '.', { kind: 'effect' });
    },
    readyRunes(state, d) {
      const pl = state.players[d.player]; let n = 0;
      for (const r of pl.runes) if (n < d.n && r.exhausted) { r.exhausted = false; n++; }
      L(state, d.player, pn(state, d.player) + ' readies ' + n + ' Rune(s) (delayed effect).', { kind: 'effect' });
    }
  };

  // ============================ 6. Engine-Helfer fuer Karteneffekte (E.*) ============================
  // o: {controller, kind: 'spell'|'ability'|'unit'|'combat', bonus (zusaetzlicher Bonusschaden, z.B. Ravenborn Tome)}
  // >>> UI-ADDITIVE (fxstory): a card effect can name what its number counts: {ids|count, per, label, from, isBonus}; consumed by the next damage
  let NEXT_TALLY = null;
  function tallyNext(t) { NEXT_TALLY = t; }
  // <<< UI-ADDITIVE
  function dealDamage(state, target, amount, o) {
    if (amount <= 0 || !target || !isBoardZone(target.zone) || !isUnitCard(target)) return 0;
    if (o.kind !== 'combat') {
      if (turnFlag(state, 'preventSpellDamage')) { L(state, o.controller, 'Damage to ' + cardName(target) + ' is prevented.', { kind: 'damage' }); return 0; }
    }
    const td = defs[target.defId];
    if (td.preventDamage && td.preventDamage(state, target, o)) { L(state, o.controller, 'Damage to ' + cardName(target) + ' is prevented.', { kind: 'damage' }); return 0; }
    { const pi = target.mods.findIndex(m => m.preventNext); if (pi >= 0) { target.mods.splice(pi, 1); L(state, o.controller, 'The next damage to ' + cardName(target) + ' is prevented.', { kind: 'damage' }); return 0; } }   // einmalige Schadensverhinderung (Counter Strike), auch Kampfschaden
    let bonus = o.bonus || 0;
    if (o.kind !== 'combat') for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.bonusDamage) bonus += sd.bonusDamage(state, src, { controller: o.controller, kind: o.kind, target, source: o.source || null, sourceDef: o.sourceDef || null }); }
    if (o.kind !== 'combat') for (let p = 0; p < state.players.length; p++) for (const g of state.players[p].base) { const gd = g.attachedTo && defs[g.defId].equipBonusDamage; if (gd) bonus += gd(state, g, { controller: o.controller, kind: o.kind, target, source: o.source || null, sourceDef: o.sourceDef || null }) || 0; }   // angelegtes Gear (Rabadon's Deathcrown)
    // >>> UI-ADDITIVE (fxstory): why is the number what it is (no rule effect)
    const tally = o.tally || NEXT_TALLY; NEXT_TALLY = null;
    const bonusParts = [];
    if (o.kind !== 'combat' && bonus !== (o.bonus || 0)) {
      const info = { controller: o.controller, kind: o.kind, target, source: o.source || null, sourceDef: o.sourceDef || null };
      for (const src of sourceCards(state)) { const sd = defs[src.defId]; const n = sd.bonusDamage ? sd.bonusDamage(state, src, info) : 0; if (n) bonusParts.push({ id: src.id, n }); }
      for (let p = 0; p < state.players.length; p++) for (const g of state.players[p].base) { const gd = g.attachedTo && defs[g.defId].equipBonusDamage; const n = gd ? gd(state, g, info) || 0 : 0; if (n) bonusParts.push({ id: g.id, n }); }
    }
    // <<< UI-ADDITIVE
    let total = amount + bonus; let mult = 1; for (const m of target.mods) if (m.damageMult) mult *= m.damageMult;   // Mod damageMult (Lotus Trap: doppelter Schaden bis Zugende)
    total *= mult;
    for (const m of target.mods) if (m.preventAmount > 0 && total > 0) { const cut = Math.min(m.preventAmount, total); m.preventAmount -= cut; total -= cut; L(state, o.controller, cut + ' damage to ' + cardName(target) + ' is prevented.', { kind: 'damage' }); }   // "Prevent the next N damage" (Ki Barrier)
    if (total <= 0) return 0;
    target.damagedTurn = state.turn; target.damage += total; target.lastDmg = { by: o.kind, ctrl: o.controller };
    EV(state, Object.assign({ type: 'damage', player: o.controller, targetIds: [target.id], amount: total, cardName: cardName(target), from: o.kind, to: target.zone }, o.kind === 'combat' ? { sourceIds: o.sourceIds || [] , sourceId: (o.sourceIds || [])[0] || null } : { sourceId: o.source || curSrc(), sourceName: nameOfId(state, o.source || curSrc()), base: amount, cardBonus: o.bonus || 0, bonusParts, mult, tally: tally || null }));
    L(state, o.controller, cardName(target) + ' takes ' + total + ' damage' + (bonus ? ' (incl. ' + bonus + ' bonus damage)' : '') + (mult !== 1 ? ' (x' + mult + ')' : '') + '.', { kind: 'damage' });
    if (turnFlag(state, 'killOnDamage') || target.mods.some(m => m.killOnDamage) || killsOnAnyDamage(state, o.controller, target)) target.damageKill = true;
    return total;
  }
  // def.damageKills(state, src, target, {controller}) -> bool: "any amount of your damage is enough to kill enemy units" (Elder Dragon)
  function killsOnAnyDamage(state, p, target) {
    if (!RB.Cards.flags.damageKills || p === undefined || p === null) return false;
    return sourceCards(state).some(src => defs[src.defId].damageKills && defs[src.defId].damageKills(state, src, target, { controller: p }));
  }
  // "Wuerde sterben" -> heilen, erschoepfen, zurueckrufen
  // Erschoepft eine Karte; war sie bereit, feuert 'exhausted' ("When I become exhausted", Selbst-Ereignis)
  function exhaustCard(state, card) {
    if (card.exhausted) return false; card.exhausted = true;
    EV(state, { type: 'exhaust', player: card.controller, sourceId: curSrc(), targetIds: [card.id], cardName: cardName(card) });
    if (isBoardZone(card.zone) || card.zone === 'legend') fire(state, { type: 'exhausted', player: card.controller, cardId: card.id });
    if (isBoardZone(card.zone) && isUnitCard(card)) batchAdd(state, 'exhausted', card.controller, card.id);   // Ereignis exhaustedBatch ("du erschoepfst mehrere Einheiten gleichzeitig")
    return true;
  }
  function saveFromDeath(state, card, why) {
    card.damage = 0; card.exhausted = true; card.damageKill = false; recall(state, card);
    L(state, card.controller, cardName(card) + ' is healed, exhausted and recalled to base by ' + why + '.', { kind: 'effect' });
  }
  // Ursache des gerade laufenden Effekts (fuer death-Ereignisse: by/killer). Wird in runEffect gesetzt, nie im State gespeichert.
  let CAUSE = null;
  // "Wuerde sterben"-Ersatz: Pflicht-Ersatz (Highlander, Zhonya) wirkt sofort; optionale (Sett, Unlicensed Armory: "darfst [C] zahlen") fragen den Spieler ueber einen Task.
  function queueReplace(state, card, rep, prompt, o, askCards) {
    card.deathPending = true;
    state.tasks.push({ t: 'effect', kind: 'replace', step: 0, mem: {}, choices: {}, validated: true, cardId: card.id, defId: card.defId, controller: card.controller, rep, prompt, askCards: askCards || null, cause: o || CAUSE || card.lastDmg || null });
  }
  function killUnit(state, card, o) {
    if (!isBoardZone(card.zone)) return false;
    if (card.deathPending) return false;
    const noRep = !!(o && o.noReplace);
    const i = card.mods.findIndex(m => m.replaceDeath);
    if (i >= 0 && isUnitCard(card)) {
      const m = card.mods[i];
      if (!m.pay) { card.mods.splice(i, 1); saveFromDeath(state, card, m.why || 'Highlander'); return false; }
      if (!noRep && canPay(state, card.controller, { energy: 0, power: 0, domains: [], any: m.pay }, false)) {
        queueReplace(state, card, { t: 'mod', why: m.why || 'Replacement', pay: m.pay }, (m.why || 'Replacement') + ': ' + m.pay + ' Power to keep ' + cardName(card) + ' from dying (heal, exhaust, recall)?', o); return false;
      }
    }
    if (isUnitCard(card) && !noRep) for (const g of equipmentOf(state, card)) {   // Equipment-Text gilt fuer die angelegte Einheit (Guardian Angel: "If I would die, kill Guardian Angel instead. Heal, exhaust, recall.")
      const gd = defs[g.defId]; if (!gd.equipReplaceDeath || !gd.equipReplaceDeath(state, g, card)) continue;
      killUnit(state, g, { noReplace: true }); saveFromDeath(state, card, gd.name); return false;
    }
    if (isUnitCard(card) && RB.Cards.flags.replaceDeath) for (const src of sourceCards(state)) {
      const sd = defs[src.defId]; if (!sd.replaceDeath || (src === card && !sd.replaceDeathSelf)) continue;   // replaceDeathSelf: true = Ersatz fuer den eigenen Tod (Mordekaiser)
      const r = sd.replaceDeath(state, src, card);
      if (r === true) { staticEffect(state, src, /die|would|instead/i, [card.id]); return false; }
      if (r && r.ask && !noRep) { queueReplace(state, card, { t: 'hook', srcId: src.id }, r.ask, o, r.askCards || null); return false; }
    }
    if (isUnitCard(card) && card.mods.some(m => m.banishOnDeath)) {   // Smite: "wuerde sie sterben, verbanne sie stattdessen" (kein Tod, kein Deathknell)
      L(state, card.controller, cardName(card) + ' is banished instead.', { kind: 'effect' }); banish(state, card); return true;
    }
    const watchers = card.mods.filter(m => m.watchDeath);   // Deadly Flourish: Beobachter fuer den Tod dieser Einheit (Zugende)
    const ctype = defs[card.defId].type, buffed = !!card.buffed, ctrl = card.controller, from = card.zone;
    const cause = o || CAUSE || card.lastDmg || null;
    const isU = ctype === 'unit' || ctype === 'token', wasMight = isU ? getMight(state, card) : (defs[card.defId].might || 0);
    const ev = { type: 'death', player: ctrl, cardId: card.id, defId: card.defId, zone: from, ctype, token: !!card.token, buffed, chosen: !!card.chosen, stunned: !!card.stunned,
      by: cause ? cause.by : null, killer: cause && cause.ctrl !== undefined ? cause.ctrl : null,
      // Zustand zum Zeitpunkt des Todes (Deathknell-Bedingungen): Might, Mighty, allein (keine andere eigene Einheit am selben Ort), im Kampf, Anzahl Equipment
      might: wasMight, wasMighty: isU && wasMight >= 5, alone: isU && !unitsAtZone(state, from).some(u => u !== card && u.controller === ctrl), inCombat: !!(state.showdown && state.showdown.combat && state.showdown.bf === from),
      bf: isBfId(from) ? from : null, empowered: card.empowered || 0, equipment: isU ? equipmentOf(state, card).length : 0, equipIds: isU ? equipmentOf(state, card).map(g => g.id) : [], copies: isU ? copyCount(state, card) : 0,
      beginning: state.phase === 'beginning' && state.active === ctrl };   // gestorben waehrend der Beginning Phase des Kontrolleurs (Temporary-Tod)
    if (ctype === 'unit' || ctype === 'token') setTurnFlag(state, 'died:' + ctrl, 1);
    setTurnFlag(state, 'diedAny:' + ctrl, 1);   // Einheit, Token ODER Gear (Lingering Animus)
    if (ev.beginning && (ctype === 'unit' || ctype === 'token')) setTurnFlag(state, 'diedBeginning:' + ctrl, 1);   // Shadow Watcher
    L(state, ctrl, cardName(card) + ' (' + pn(state, ctrl) + ') dies.', { kind: 'death' });
    EV(state, { type: 'death', player: ctrl, sourceId: (cause && cause.src) || curSrc(), targetIds: [card.id], from, cardName: cardName(card), by: cause ? cause.by : null });
    moveCardTo(state, card, 'trash');
    fire(state, ev, card); if (isU) batchAdd(state, 'died', ctrl, card.id);
    for (const w of watchers) state.pendingTriggers.push({ delayed: { kind: w.watchDeath.kind, player: w.watchDeath.player }, controller: w.watchDeath.player, text: DELAYED_TEXT[w.watchDeath.kind] || 'Delayed effect' });   // "wenn eine oder mehrere Einheiten sterben" (diedBatch, player = Kontrolleur der Gestorbenen)
    return true;
  }
  // Unit-Gear (Orianna, Lady of Clockwork): ein eigenes Gear wird bis auf Weiteres auch zur Einheit mit Macht = might (Energiekosten). Angelegtes Equipment wird abgelegt; ein Deploy-Gear am Battlefield wechselt dabei in b.units.
  function makeUnitGear(state, gear, might, srcId) {
    if (!isGearCard(gear) || gear.unitGear || !isBoardZone(gear.zone)) return false;
    if (gear.attachedTo) unattach(state, gear);
    detach(state, gear); gear.unitGear = { might: might || 0, src: srcId || null };
    if (isBfId(gear.zone) && bfClosed(state, gear.controller, gear.zone)) gear.zone = 'base';   // CR 449.2 / 464: no second team member's unit there -> base
    if (isBfId(gear.zone)) getBf(state, gear.zone).units.push(gear); else state.players[gear.controller].base.push(gear);
    L(state, gear.controller, cardName(gear) + ' becomes a unit gear (Might ' + (might || 0) + ').', { kind: 'effect' });
    if (isBfId(gear.zone)) stageContest(state, gear, gear.zone);   // 190.3.a: Gear wird am Battlefield zur Einheit -> umkaempft (Showdown/Eroberung nach der Aufloesung)
    return true;
  }
  function revertUnitGear(state, gear) {
    if (!gear.unitGear) return false;
    releaseEquipment(state, gear); detach(state, gear); delete gear.unitGear; gear.damage = 0; gear.attacking = false; gear.defending = false;
    if (isBfId(gear.zone) && defs[gear.defId].keywords.Deploy) { const b = getBf(state, gear.zone); (b.gear = b.gear || []).push(gear); }
    else { gear.zone = 'base'; state.players[gear.controller].base.push(gear); }   // Gear ohne Deploy darf nicht an einem Battlefield liegen: zurueck in die Basis (QA E-002)
    L(state, gear.controller, cardName(gear) + ' is no longer a unit.', { kind: 'effect' });
    return true;
  }
  // [Deploy]-Gear an ein anderes Battlefield bewegen (Command: Attack)
  function moveGear(state, card, to) {
    if (!isGearCard(card) || !defs[card.defId].keywords.Deploy || !isBoardZone(card.zone) || !isBfId(to) || card.zone === to || !getBf(state, to)) return false;
    const from = card.zone; detach(state, card); card.zone = to; const b = getBf(state, to); (b.gear = b.gear || []).push(card);
    L(state, card.controller, cardName(card) + ' is moved to ' + bfName(state, to) + '.', { kind: 'move' }); fire(state, { type: 'gearMoved', player: card.controller, cardId: card.id, from, to });
    return true;
  }
  function recall(state, card) {
    if (!isBfId(card.zone)) return false;
    detach(state, card); card.zone = 'base'; card.attacking = false; card.defending = false;
    state.players[card.controller].base.push(card); return true;
  }
  function moveUnit(state, card, to, o) {
    const from = card.zone; if (from === to) return false;
    if (to === 'base' && blocksMoveToBase(state, card)) return false;
    { const by0 = (o && o.by !== undefined) ? o.by : (CAUSE ? CAUSE.ctrl : null); if (by0 !== null && by0 !== undefined && by0 !== card.controller && isUnitCard(card) && equipmentOf(state, card).some(g => defs[g.defId].cantBeMovedByEnemy)) { L(state, card.controller, cardName(card) + ' cannot be moved by enemy spells and abilities.', { kind: 'effect' }); return false; } }   // Jagged Cutlass
    if (isUnitCard(card) && bfClosed(state, card.controller, to)) {   // CR 449.2.c / 464.2: recalled to base instead
      L(state, card.controller, cardName(card) + ' cannot move to ' + bfName(state, to) + ' and is recalled to base instead.', { kind: 'effect' });
      return from === 'base' ? false : recall(state, card);
    }
    detach(state, card); card.zone = to; card.attacking = false; card.defending = false;
    if (to === 'base') state.players[card.controller].base.push(card); else getBf(state, to).units.push(card);
    card.moves = (card.moves || 0) + 1;
    EV(state, { type: 'move', player: card.controller, sourceId: card.id, targetIds: [card.id], from, to, cardName: cardName(card) });
    fire(state, { type: 'move', player: card.controller, cardId: card.id, from, to, moves: card.moves, by: (o && o.by !== undefined) ? o.by : (CAUSE ? CAUSE.ctrl : null) });   // by: Spieler, dessen Effekt die Einheit bewegt (null: normale Bewegung)
    // Zentrale Regel (Core Rules 190.3.a): Wer eine Einheit zu einem Battlefield bewegt, das er nicht kontrolliert, macht es "umkaempft" -> nach der Aufloesung
    // (Cleanup, neutral/offen) beginnt ein Showdown; stehen dort gegnerische Einheiten, ist es ein Kampf. Angreifer = Kontrolleur der bewegten Einheit
    // (Blitzcrank: der Besitzer der herangezogenen Einheit greift an, der Blitzcrank-Spieler verteidigt). Die normale Bewegungsaktion (o.standard) startet ihren Showdown selbst.
    if (!(o && o.standard)) stageContest(state, card, to);
    return true;
  }
  // Umkaempft-Status vormerken; der Showdown beginnt in run(), sobald keine Kette/kein Showdown/keine Rueckfrage mehr offen ist.
  function stageContest(state, u, bfId) {
    if (!isBfId(bfId) || !isUnitCard(u) || u.zone !== bfId) return false;
    const bf = getBf(state, bfId); if (!bf || bf.controller === u.controller) return false;
    { const sd = state.showdown;
      if (sd && sd.bf === bfId) { if (u.controller !== sd.attacker) { if (!sd.combat) upgradeToCombat(state); else joinDefense(state, u); } return false; } }   // bereits umkaempft (laufender Showdown); Einheit des Verteidigers kommt dazu (Blitzcrank)
    const st = state.staged = state.staged || [];
    let e = st.find(x => x.bf === bfId);
    if (e && e.attacker !== u.controller) return false;               // schon von der Gegenseite umkaempft
    if (!e) { e = { bf: bfId, attacker: u.controller, movers: [] }; st.push(e); }
    if (e.movers.indexOf(u.id) < 0) e.movers.push(u.id);
    bf.contested = true; return true;
  }
  // Beginnt den naechsten gueltigen vorgemerkten Showdown. true, wenn einer gestartet wurde.
  function startStaged(state) {
    const st = state.staged; if (!st || !st.length) return false;
    while (st.length) {
      const e = st.shift(), bf = getBf(state, e.bf); if (!bf) continue;
      const movers = e.movers.map(id => getCard(state, id)).filter(u => u && isUnitCard(u) && u.zone === e.bf && u.controller === e.attacker);
      if (!movers.length || bf.controller === e.attacker) { if (!st.some(x => x.bf === e.bf)) bf.contested = false; continue; }   // 190.3.b.1: kein Einheit des Verursachers mehr da
      startShowdown(state, e.attacker, e.bf, movers); return true;
    }
    return false;
  }
  // Eine Einheit schliesst sich einem laufenden Showdown ihres Spielers am selben Battlefield als Angreifer an (Stealthy Pursuer)
  function joinAttack(state, card) {
    const sd = state.showdown;
    if (!sd || sd.bf !== card.zone || sd.attacker !== card.controller || card.attacking) return false;
    if (sd.combat) { card.attacking = true; designate(state, card); } return true;
  }
  // Attacker/Defender designation (rules 383.4.e/f): attack/defend triggers fire the FIRST time an object gains it in this combat.
  // sd.des: {cardId: object generation} - a replayed card (rule 124) is a new object and may trigger again.
  function markDesignated(sd, card) { (sd.des = sd.des || {})[card.id] = card.zc || 0; }
  function designate(state, u) {
    const sd = state.showdown, side = u.controller === sd.attacker ? 'attack' : (u.controller === sd.defender ? 'defend' : null); if (!side) return false;
    u[side === 'attack' ? 'attacking' : 'defending'] = true;
    if (sd.des && sd.des[u.id] === (u.zc || 0)) return false;
    markDesignated(sd, u); fire(state, { type: side, player: u.controller, cardId: u.id, bf: sd.bf }); return true;
  }
  // Rules 323.2 / 464.2.c.3.a: in every Cleanup during a combat, units that arrived gain the designation, units that left lose it.
  function syncDesignations(state) {
    const sd = state.showdown; if (!sd || !sd.combat || sd.stage !== 'focus') return;
    for (const u of unitsOnBoard(state)) { if (u.zone !== sd.bf) { u.attacking = false; u.defending = false; } else designate(state, u); }
  }
  function draw(state, p, n) {
    TAINT = true;
    const pl = state.players[p]; const names = [];
    for (let i = 0; i < n; i++) {
      if (!pl.deck.length) { burnOut(state, p); if (!pl.deck.length) continue; }
      const c = pl.deck.shift(); c.zone = 'hand'; pl.hand.push(c); names.push(cardName(c));
      if (state.phase !== 'mulligan') pl.drawnThisTurn = (pl.drawnThisTurn || 0) + 1;
      if (state.phase !== 'mulligan') fire(state, { type: 'draw', player: p, cardId: c.id, n: pl.drawnThisTurn });   // "wenn du deine zweite Karte ziehst" (Frigid Jewel)
    }
    if (names.length) {
      const k = names.length, pub = pn(state, p) + ' draws ' + k + ' card' + (k > 1 ? 's' : '') + '.';
      L(state, p, pn(state, p) + ' draws ' + names.join(', ') + '.', { kind: 'draw', private: p, publicText: pub });
      EV(state, { type: 'draw', player: p, amount: k, targetIds: pl.hand.slice(-k).map(c => c.id), to: 'hand', sourceId: curSrc() }, { private: p, pub: { type: 'draw', player: p, amount: k, targetIds: [], to: 'hand' } });
    }
    return names.length;
  }
  function burnOut(state, p) {
    const pl = state.players[p], o = nextP(state, p);
    if (pl.trash.length) {
      const t = pl.trash.splice(0); shuffle(state, t);
      for (const c of t) { resetCard(c); c.zone = 'deck'; pl.deck.push(c); }
    }
    addTeamPoints(state, o, 1);
    EV(state, { type: 'score', player: o, amount: 1, from: 'burnOut' });
    L(state, p, 'Burn Out: ' + pn(state, p) + ' has no cards in their deck' + (pl.deck.length ? ' - the trash is shuffled into the deck' : '') + '. ' + pn(state, o) + ' gains 1 point.', { kind: 'score' });
  }
  // Oeffentliches Ereignis: BEIDE Spieler sehen die aufgedeckten Karten (view.events: type 'reveal', cards [{id, defId, name}], from 'deck'|'hand'); dazu eine Logzeile mit Namen.
  // Fuer Karten, die selbst Karten aus dem Deck aufdecken (nicht ueber revealTop), z. B. Dazzling Aurora.
  function announceReveal(state, p, cards, from) {
    if (!cards.length) return;
    EV(state, { type: 'reveal', player: p, from: from || 'deck', targetIds: cards.map(c => c.id), amount: cards.length, cardName: cards.map(cardName).join(', '), sourceId: curSrc(), cards: cards.map(c => ({ id: c.id, defId: c.defId, name: cardName(c) })) });
    L(state, p, pn(state, p) + ' reveals: ' + cards.map(cardName).join(', ') + '.', { kind: 'effect' });
  }
  // >>> UI-ADDITIVE (reveal-count): marks the latest 'reveal' event with the cards that count, so the UI can show reveal -> +1 per card -> effect
  function tagReveal(state, info) {
    const evs = state.events || [];
    for (let i = evs.length - 1; i >= 0; i--) if (evs[i].type === 'reveal') { evs[i].count = { ids: info.ids.slice(), per: info.per || 1, label: info.label || '', targetId: info.targetId || null }; return; }
  }
  // <<< UI-ADDITIVE
  function revealTop(state, p, n) {
    TAINT = true;
    const pl = state.players[p]; if (!pl.deck.length) burnOut(state, p);
    // Ersatzeffekt "wuerde aufdecken": def.replaceReveal(state, src, p) -> true (Void Hatchling: erst die oberste Karte ansehen, darf sie recyceln)
    if (RB.Cards.flags.replaceReveal && pl.deck.length) for (const src of sourceCards(state)) {
      const sd = defs[src.defId]; if (!sd.replaceReveal || !sd.replaceReveal(state, src, p)) continue;
      const topc = pl.deck[0]; if (!topc) break;
      const a = askRetry(state, { key: 'rv' + src.id + ':' + p, player: ctrlOfSource(state, src), prompt: sd.name + ': Look at the top card - recycle it before it is revealed?', options: ['Recycle', 'Keep'], cards: [{ id: topc.id, defId: topc.defId }] });
      if (a === 0) { L(state, ctrlOfSource(state, src), 'recycles the top card (' + sd.name + ').', { kind: 'effect' }); recycleCard(state, topc); }
    }
    const top = pl.deck.slice(0, n);
    announceReveal(state, p, top, 'deck');
    for (const c of top) fire(state, { type: 'looked', player: p, cardId: c.id, from: 'deck' });
    return top;
  }
  // "Look at the top N cards of your Main Deck": privates Ansehen (look-Ereignis, Gegner sieht nur die Anzahl), kein oeffentliches Aufdecken. Leeres Deck: Burn Out wie beim Aufdecken. Loest 'looked' aus (Zonen-Trigger).
  function lookTop(state, p, n) {
    TAINT = true; const pl = state.players[p]; if (!pl.deck.length) burnOut(state, p);
    const top = pl.deck.slice(0, n); announceLook(state, p, top, 'deck');
    for (const c of top) fire(state, { type: 'looked', player: p, cardId: c.id, from: 'deck' });
    return top;
  }
  // Unter das Hauptdeck (recyceln). Loest "recycled" aus (Karma); Runen werden nicht ueber diese Funktion recycelt.
  // Gebuendelte Ereignisse ("eine oder mehrere Karten"): je Aufloesung/Aktion und Spieler ein Ereignis (recycledBatch, discardedBatch), ausgeloest in run()
  function batchAdd(state, key, p, id) { const b = state.batch = state.batch || {}; ((b[key] = b[key] || {})[p] = (b[key][p] || [])).push(id); }
  function flushBatches(state) {
    const b = state.batch; if (!b) return false; state.batch = null; let any = false;
    for (const key in b) for (const p in b[key]) { fire(state, { type: key + 'Batch', player: +p, cardIds: b[key][p], n: b[key][p].length }); any = true; }
    return any;
  }
  function recycleCard(state, card) {
    const from = card.zone, ctrl = card.owner; const wasBoard = isBoardZone(from);
    if (wasBoard) { if (isUnitCard(card)) releaseEquipment(state, card); else if (card.attachedTo) unattach(state, card); }
    detach(state, card); if (wasBoard) { resetCard(card); newObject(card); }
    if (card.token) { card.zone = 'void'; return; }
    card.zone = 'deck'; state.players[card.owner].deck.push(card);
    fire(state, { type: 'recycled', player: ctrl, cardId: card.id, from }); batchAdd(state, 'recycled', ctrl, card.id);
  }
  function discard(state, p, id) {
    const c = getCard(state, id); if (!c || c.zone !== 'hand') return false;
    moveCardTo(state, c, 'trash'); L(state, p, pn(state, p) + ' discards ' + cardName(c) + '.', { kind: 'effect' });
    state.players[p].discardedThisTurn = (state.players[p].discardedThisTurn || 0) + 1;
    fire(state, { type: 'discard', player: p, cardId: c.id, ctype: defs[c.defId].type }, c); batchAdd(state, 'discarded', p, c.id);
    return true;
  }
  function moveToHand(state, card) { moveCardTo(state, card, 'hand'); }
  function returnToHand(state, card) { if (isUnitCard(card) && isBoardZone(card.zone) && replacedEffect(state, card, 'returnToHand')) return; moveCardTo(state, card, 'hand'); }
  // Banish: Karte aus beliebiger Zone in die Verbannung (Tokens verschwinden)
  // "Banish the top card of your Main Deck. Until your next Ending Phase, you may play that card." (Runeblade Anvil, Akali, Brash ...): playUntil = {player, turn}; verfaellt im Cleanup der Ending Phase dieses Zuges
  function banishTopPlayable(state, p) {
    const c = state.players[p].deck[0]; if (!c) return null; banish(state, c);
    c.playUntil = { player: p, turn: state.turn + (state.active === p && state.phase !== 'ending' ? 0 : 1) };
    L(state, p, pn(state, p) + ' banishes ' + cardName(c) + ' (playable until your next Ending Phase).', { kind: 'effect' });
    return c;
  }
  function banish(state, card) { if (card.zone === 'banished') return false; moveCardTo(state, card, 'banished'); return true; }
  function channel(state, p, n, exhausted) {
    const pl = state.players[p]; let k = 0, extra = 0;
    if (RB.Cards.flags.channelExtra && n > 0) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.channelExtra) { const r = sd.channelExtra(state, src, p, n, !!exhausted); if (r && r.extraExhausted) { extra += r.extraExhausted; staticEffect(state, src, /channel|rune/i, []); } } }   // Ersatz "wuerde Runen channeln": n Runen plus extra erschoepfte (Seraphic Wyvern)
    for (let i = 0; i < n && pl.runeDeck.length; i++) { const r = pl.runeDeck.shift(); r.zone = 'runes'; r.exhausted = !!exhausted; pl.runes.push(r); k++; }
    for (let i = 0; i < extra && pl.runeDeck.length; i++) { const r = pl.runeDeck.shift(); r.zone = 'runes'; r.exhausted = true; pl.runes.push(r); k++; }
    if (k) EV(state, { type: 'channel', player: p, amount: k, targetIds: pl.runes.slice(-k).map(r => r.id), sourceId: curSrc() });
    if (k) L(state, p, pn(state, p) + ' channels ' + k + ' Rune' + (k > 1 ? 's' : '') + (exhausted ? ' (exhausted)' : '') + '.', { kind: 'channel' });
    return k;
  }
  // Kommt eine Karte/ein Token des Spielers p bereit ins Spiel? (Karten: def.enterReady / def.entersReady, Auren, Spielermodifikatoren)
  function entersReady(state, p, card, extraReady) {
    const d = defs[card.defId], pl = state.players[p];
    if (extraReady || d.enterReady || pl.enterReady) return true;
    if (d.entersReady && d.entersReady(state, p, card)) return true;
    if (plMods(state, p, 'enterReady').length) return true;
    if (RB.Cards.flags.enterReadyAura) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.enterReadyAura && src.controller === p && src !== card && sd.enterReadyAura(state, src, card)) { staticEffect(state, src, /ready/i, [card.id]); return true; } }
    if (RB.Cards.flags.enterReadyAuraAll) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.enterReadyAuraAll && src !== card && sd.enterReadyAuraAll(state, src, card, p)) { staticEffect(state, src, /ready/i, [card.id]); return true; } }   // gilt fuer ALLE Spieler (Firebrand Raider)
    return false;
  }
  function consumeEnterReady(state, p) { const m = plMods(state, p, 'enterReady').find(x => x.next); if (m) consumePlMod(state, p, m); }
  // Regel 355.2: ein Effekt ohne Ortsangabe spielt Token-Einheiten in die Basis oder auf ein eigenes Battlefield (Wahl des Spielers)
  function tokenDestinations(state, p, defId) {
    const fake = { id: null, defId, owner: p, controller: p, zone: 'deck', mods: [] };
    return state.battlefields.filter(b => b.controller === p && !bfClosed(state, p, b.id) && !(RB.Cards.flags.playBlock && sourceCards(state).some(src => defs[src.defId].playBlock && defs[src.defId].playBlock(state, src, p, fake, b.id)))).map(b => b.id).concat(['base']);
  }
  // Alle Orte werden VOR dem ersten Token erfragt (askRetry fuehrt den Schritt neu aus: davor darf der Schritt nichts veraendern)
  function playTokens(state, p, defId, n, o, only) {
    const dests = only && !bfClosed(state, p, only) ? [only] : tokenDestinations(state, p, defId), locs = [];
    for (let i = 0; i < n; i++) {
      let a = 0;
      if (dests.length > 1) a = askRetry(state, { key: 'tok' + p + ':' + i, player: p, prompt: defs[defId].name + ' token' + (n > 1 ? ' ' + (i + 1) + '/' + n : '') + ': Where to?', options: dests.map(z => z === 'base' ? 'Base' : bfName(state, z)) });
      locs.push(dests[a === null ? dests.length - 1 : a]);
    }
    return locs.map(loc => createToken(state, p, defId, loc, Object.assign({ played: true }, o))).filter(Boolean);
  }
  function createToken(state, p, defId, loc, o) {
    const pl = state.players[p];
    if (loc !== 'base' && !isBfId(loc)) return null;
    // Ersatz "wuerde eine Token-Einheit spielen" (def.replaceToken(state, src, p, defId, loc) -> Frage | null; Zilean: zusaetzliche Kopie, einmal je Zug; Flag 'repTok:<src.id>' setzt die Engine)
    let copies = 0;
    if (RB.Cards.flags.replaceToken && defs[defId].type === 'token' && !(defs[defId].might === null || defs[defId].might === undefined) && !(o && (o.noReplace || o.played === false))) {
      for (const src of sourceCards(state)) {
        const sd = defs[src.defId]; if (!sd.replaceToken || ctrlOfSource(state, src) !== p || turnFlag(state, 'repTok:' + src.id)) continue;
        const q0 = sd.replaceToken(state, src, p, defId, loc); if (!q0) continue;
        const q = typeof q0 === 'string' ? q0 : q0.ask, repl = typeof q0 === 'object' && q0.defId ? q0.defId : null;   // Rueckgabe {ask, defId}: stattdessen DIESER Token (Heimerdinger: 3-Macht-Mech), kein Einmal-je-Zug-Limit
        const a = askRetry(state, { key: 'rt' + src.id + ':' + defId, player: p, prompt: q, options: ['Yes', 'No'] });
        if (a === 0) { if (repl) { defId = repl; o = Object.assign({}, o, { noReplace: true }); break; } setTurnFlag(state, 'repTok:' + src.id); copies++; break; }
      }
    }
    const c = createTokenOne(state, p, defId, loc, o);
    for (let i = 0; i < copies; i++) createTokenOne(state, p, defId, loc, Object.assign({}, o, { noReplace: true }));
    return c;
  }
  function createTokenOne(state, p, defId, loc, o) {
    const pl = state.players[p];
    if (defs[defId].type === 'token' && defs[defId].might !== null && bfClosed(state, p, loc)) loc = 'base';
    const c = newCard(state, defId, p, loc); c.token = true; c.playedTurn = state.turn;
    if (state.phase === 'beginning') c.beginTurn = state.turn;   // Temporary-Token aus der Beginning Phase: Tod erst in der naechsten (Sprite Queen)
    c.exhausted = (o && o.exhausted) ? true : !((o && (o.played === false || o.ready)) || entersReady(state, p, c));   // o.exhausted: "... exhausted" (Gold)
    if (o && o.mods) for (const m of o.mods) addMod(c, m);
    consumeEnterReady(state, p);
    if (loc === 'base') pl.base.push(c); else if (isGearCard(c)) (getBf(state, loc).gear = getBf(state, loc).gear || []).push(c); else getBf(state, loc).units.push(c);
    if (loc !== 'base' && isUnitCard(c) && !(o && o.noContest)) stageContest(state, c, loc);   // Token-Einheit auf einem fremden/unkontrollierten Battlefield: umkaempft
    L(state, p, pn(state, p) + ' plays a ' + defs[defId].name + ' token (' + (loc === 'base' ? 'Base' : bfName(state, loc)) + ').', { kind: 'play' });
    if (isUnitCard(c) && !(o && o.played === false)) fire(state, { type: 'tokenPlayed', player: p, cardId: c.id, ctype: 'unit', token: true });   // "When you play a token unit" (Lillia). Tokens sind keine Karten: kein 'played' ("when you play a card") und kein Zaehler
    return c;
  }
  // Neeko, Blending In: drei verschiedene Legenden zusaetzlich zur Startlegende (dk.neekoLegends, sonst deterministisch die ersten passenden)
  function neekoLegends(dk) {
    const names = [defs[dk.legend].name], out = [];
    const ok = id => defs[id] && defs[id].type === 'legend' && !defs[id].todo && !defs[id].test && names.indexOf(defs[id].name) < 0;
    for (const id of (dk.neekoLegends || [])) if (ok(id)) { out.push(id); names.push(defs[id].name); }
    for (const d of Object.values(defs).filter(d => d.type === 'legend' && !d.todo && !d.test).sort((a, b) => (a.code || a.id) < (b.code || b.id) ? -1 : 1)) { if (out.length >= 3) break; if (ok(d.id)) { out.push(d.id); names.push(d.name); } }
    return out.slice(0, 3);
  }
  function addExtraLegend(state, p, defId, addedBy) {
    const pl = state.players[p]; const c = newCard(state, defId, p, 'legend'); c.addedBy = addedBy || null; (pl.extraLegends = pl.extraLegends || []).push(c);
    L(state, p, pn(state, p) + ' puts ' + defs[defId].name + ' into the Legend Zone.', { kind: 'effect' }); return c;
  }
  function removeExtraLegends(state, addedBy) {
    for (const pl of state.players) if (pl.extraLegends) { const gone = pl.extraLegends.filter(x => x.addedBy === addedBy); pl.extraLegends = pl.extraLegends.filter(x => x.addedBy !== addedBy); for (const x of gone) L(state, x.owner, defs[x.defId].name + ' leaves the Legend Zone.', { kind: 'effect' }); }
  }
  function addDelayed(state, d) { const id = d.unitId || d.cardId; if (id) d.tz = targetStamps(state, [id]); state.delayed.push(d); }   // tz: applies only to this object (rule 124)
  function winGame(state, p) {
    if (state.phase === 'gameover') return;
    if (isTeam(state)) state.winnerTeam = p & 1;   // CR 491.6.a: teammates win and lose together
    state.winner = p; state.phase = 'gameover'; state.decision = null; state.priority = null;
    L(state, p, (isTeam(state) ? pn(state, p) + ' and ' + pn(state, mateOf(state, p)) + ' win' : pn(state, p) + ' wins') + ' the game!', { kind: 'gameover' });
  }
  function addPoints(state, p, n, why) {   // 2v2: team total
    if (state.phase === 'gameover' || state.players[p].points >= winScore(state)) return;
    if (!canScore(state, p, null)) { L(state, p, pn(state, p) + ' cannot gain points.', { kind: 'score' }); return; }
    addTeamPoints(state, p, n);
    EV(state, { type: 'score', player: p, amount: n, from: 'effect', sourceId: curSrc() });
    L(state, p, pn(state, p) + ' gains ' + n + ' point' + (n === 1 ? '' : 's') + (why ? ' (' + why + ')' : '') + ' (' + state.players[p].points + '/' + winScore(state) + ').', { kind: 'score' });
    fire(state, { type: 'scored', player: p, bf: null, n, how: 'effect' });   // "When an opponent scores" (Sumpworks Map)
  }
  // Buff: +1 Macht-Marker (max. 1; Lee Sin, Ascetic: beliebig viele). Loest "buff" aus.
  function buffCard(state, card, by) {
    if (!isUnitCard(card) || !isBoardZone(card.zone)) return false;
    if (!card.buffed) card.buffed = true; else if (defs[card.defId].multiBuff) card.buffExtra = (card.buffExtra || 0) + 1; else return false;
    EV(state, { type: 'buff', player: by === undefined ? card.controller : by, sourceId: curSrc(), sourceName: nameOfId(state, curSrc()), targetIds: [card.id], amount: 1, cardName: cardName(card) });
    fire(state, { type: 'buff', player: by === undefined ? card.controller : by, cardId: card.id, targetCtrl: card.controller });
    return true;
  }
  function spendBuff(state, card) {
    if (!card.buffed) return false;
    if (card.buffExtra) card.buffExtra--; else card.buffed = false;
    fire(state, { type: 'spendBuff', player: card.controller, cardId: card.id });
    return true;
  }
  const buffCount = card => card.buffed ? 1 + (card.buffExtra || 0) : 0;
  function stunCard(state, card, by) {
    if (!isUnitCard(card) || !isBoardZone(card.zone)) return false;
    if (replacedEffect(state, card, 'stun')) return false;
    card.stunned = true;
    fire(state, { type: 'stun', player: by === undefined ? nextP(state, card.controller) : by, cardId: card.id, targetCtrl: card.controller, bf: card.zone });
    return true;
  }
  // Bereit machen durch Zauber/Faehigkeit; by = verursachender Spieler (Mageseeker Warden: Gegner koennen nicht bereit machen)
  function readyCard(state, card, by) {
    if (!card.exhausted) return false;
    if (defs[card.defId].cantBeReadied) return false;   // "I can't be readied" (Maduli)
    if (by !== undefined && by !== card.controller && RB.Cards.flags.cantReady) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.cantReady && sd.cantReady(state, src, card, by)) return false; }
    card.exhausted = false;
    EV(state, { type: 'ready', player: card.controller, sourceId: curSrc(), targetIds: [card.id], cardName: cardName(card) });
    fire(state, { type: 'ready', player: card.controller, cardId: card.id });
    return true;
  }
  function healCard(state, card) { if (card.damage > 0) EV(state, { type: 'heal', player: card.controller, sourceId: curSrc(), sourceName: nameOfId(state, curSrc()), targetIds: [card.id], amount: card.damage, cardName: cardName(card) }); card.damage = 0; }
  // Kontrolle uebernehmen (Possession): die Einheit kommt in die Basis des neuen Kontrolleurs
  // o.stay: die Einheit bleibt am Battlefield (nur der Kontrolleur wechselt; Hostile Takeover); angelegtes fremdes Gear loest sich
  function takeControl(state, card, p, o) {
    if (!isBoardZone(card.zone) || card.controller === p) return false;
    if (card.attachedTo) unattach(state, card);
    if (o && o.stay && isBfId(card.zone) && isUnitCard(card)) {
      for (const g of equipmentOf(state, card)) if (g.controller !== p) unattach(state, g);
      const from = card.controller; card.controller = p; card.attacking = false; card.defending = false;
      L(state, p, pn(state, p) + ' takes control of ' + cardName(card) + ' (stays at ' + bfName(state, card.zone) + ').', { kind: 'effect' });
      const bf = getBf(state, card.zone); if (bf.controller === from && !bf.units.some(u => u.controller === from)) { bf.controller = null; }
      stageContest(state, card, card.zone);   // 190.3.a.2: Kontrollwechsel auf einem Battlefield
      return true;
    }
    detach(state, card); card.controller = p; card.zone = 'base'; card.attacking = false; card.defending = false;
    state.players[p].base.push(card); L(state, p, pn(state, p) + ' takes control of ' + cardName(card) + '.', { kind: 'effect' });
    return true;
  }
  // Kontrolle bis die Quelle das Brett verlaesst (Akshan, Mischievous): card.ctlUntil = {src, to}; cleanup gibt die Karte zurueck
  function controlUntilLeave(state, card, srcCard, p) {
    const prev = card.controller; if (!takeControl(state, card, p)) return false;
    card.ctlUntil = { src: srcCard.id, to: prev }; return true;
  }
  // Die (gerade uebernommene, bereite) Einheit greift an ihrem Battlefield an: Showdown mit Kampf, wenn dort Gegner stehen, sonst Eroberung (Hostile Takeover)
  function beginAttackAt(state, card) {
    if (!isBfId(card.zone) || !isUnitCard(card)) return false;
    const sd = state.showdown;
    if (sd) { if (sd.bf !== card.zone) return false; if (sd.attacker === card.controller) joinAttack(state, card); else if (sd.combat) joinDefense(state, card); return true; }
    startShowdown(state, card.controller, card.zone, [card]); return true;
  }
  // Zauber auf der Kette
  const spellItems = state => state.chain.filter(it => it.kind === 'spell' && it.card);
  // Unkonterbar: Kartenflag d.uncounterable (Decree of Rage) oder def.cantBeCountered(state, src, item) -> bool einer Quelle auf dem Brett/Legende (Mel, Newly Awakened: "your spells and abilities can't be countered")
  function cantBeCountered(state, it) {
    const d = it.defId ? defs[it.defId] : null; if (d && d.uncounterable && it.kind === 'spell') return true;
    if (!RB.Cards.flags.cantBeCountered) return false;
    return sourceCards(state).some(src => defs[src.defId].cantBeCountered && defs[src.defId].cantBeCountered(state, src, it));
  }
  function counterSpell(state, cardId) {
    const i = state.chain.findIndex(it => it.kind === 'spell' && it.cardId === cardId); if (i < 0) return false;
    const it0 = state.chain[i]; if (cantBeCountered(state, it0)) { L(state, it0.controller, defs[it0.defId].name + ' cannot be countered.', { kind: 'effect' }); return false; }
    const it = state.chain.splice(i, 1)[0], c = it.card; resetCard(c); newObject(c); c.controller = c.owner; if (it.toZone === 'banished' || trashDest(state, c, 'chain') === 'banished') { c.zone = 'banished'; state.players[c.owner].banished.push(c); fire(state, { type: 'banished', player: c.owner, cardId: c.id, from: 'chain' }); } else { c.zone = 'trash'; state.players[c.owner].trash.push(c); }
    state.passes = 0; EV(state, { type: 'counter', player: c.owner, sourceId: curSrc(), targetIds: [c.id], cardName: cardName(c), itemId: it.id }); L(state, c.owner, cardName(c) + ' is countered.', { kind: 'effect' }); return true;
  }
  function gainControlOfSpell(state, cardId, p) {
    const it = state.chain.find(x => x.kind === 'spell' && x.cardId === cardId); if (!it) return false;
    it.controller = p; it.card.controller = p; L(state, p, pn(state, p) + ' takes over ' + cardName(it.card) + '.', { kind: 'effect' }); return true;
  }
  // Neue Zielwahl fuer einen Zauber auf der Kette (Mystic Reversal): Kandidaten einer Ziel-Spec aus Sicht des neuen Kontrolleurs, Ziele setzen
  function chainSpell(state, cardId) { return state.chain.find(x => x.kind === 'spell' && x.cardId === cardId) || null; }
  function chainSpecs(state, cardId) { const it = chainSpell(state, cardId); return it ? (defs[it.defId].targets || []).filter(sp => !sp.cost) : []; }
  function chainSpecCands(state, cardId, spec) { const it = chainSpell(state, cardId); return it ? spec.cand(makeCtx(state, { controller: it.controller, defId: it.defId, cardId: it.cardId, choices: it.choices || {}, kind: 'spell' })) : []; }
  function setChainChoice(state, cardId, key, ids) {
    const it = chainSpell(state, cardId); if (!it) return false; it.choices = it.choices || {}; it.choices[key] = ids.slice(); it.tz = Object.assign(it.tz || {}, targetStamps(state, ids));
    const flat = []; for (const k in it.choices) if (k[0] !== '_') for (const id of it.choices[k]) flat.push(id); it.targets = flat; return true;
  }
  function extraTurn(state, p) { state.extraTurns = state.extraTurns || []; state.extraTurns.push(p); }
  function toChampionZone(state, card) {
    const pl = state.players[card.owner]; if (pl.championZone) return false;
    if (isBoardZone(card.zone)) newObject(card);
    detach(state, card); resetCard(card); card.zone = 'championZone'; card.controller = card.owner; pl.championZone = card; return true;
  }
  // Eine eigene Rune recyceln (erschoepfte zuerst); gibt die Rune zurueck
  // Eine BESTIMMTE eigene Rune recyceln (Divine Judgment): in das Runendeck, bereit, ohne Karten-Ereignisse
  function recycleRuneCard(state, r) {
    const pl = state.players[r.owner]; if (r.zone !== 'runes') return false;
    detach(state, r); resetCard(r); r.zone = 'runeDeck'; pl.runeDeck.push(r); L(state, r.owner, pn(state, r.owner) + ' recycles a Rune.', { kind: 'channel' });
    fire(state, { type: 'runeRecycled', player: r.owner, cardId: r.id }); return true;
  }
  function recycleRune(state, p) {
    const pl = state.players[p]; const r = pl.runes.find(x => x.exhausted) || pl.runes[0]; if (!r) return null;
    detach(state, r); resetCard(r); r.zone = 'runeDeck'; pl.runeDeck.push(r); L(state, p, pn(state, p) + ' recycles a Rune.', { kind: 'channel' });
    fire(state, { type: 'runeRecycled', player: p, cardId: r.id }); return r;
  }
  // Conquer-Effekte der eigenen Einheiten an einem Battlefield noch einmal ausloesen (Reckoner's Arena)
  const fireConquerEffects = (state, p, bfId) => fire(state, { type: 'conquer', player: p, bf: bfId, onlyUnits: true, synthetic: true });
  const hiddenCount = (state, bfId, p) => (getBf(state, bfId).hidden || []).filter(h => h.owner === p).length;
  // Anzahl Wahlvorgaenge dieses Zuges: o = {enemy: true|false (Standard: egal ... enemy:true = gegnerische Ziele), by: ['spell', 'unit ability']}
  function chosenThisTurn(state, p, o) {
    o = o || {}; const side = o.enemy === false ? 'own' : 'enemy', kinds = o.by && o.by.length ? o.by : ['any']; let n = 0;
    for (const k of kinds) n += (state.turnFlags && state.turnFlags['chosen:' + p + ':' + side + ':' + k]) || 0;
    return n;
  }
  // ---- Unleashed (UNL): XP, Level, Hunt, Predict, Token-Battlefields, Kopien (docs/RULES_UNL.md)
  // XP gehoert dem Spieler (players[p].xp, Standard 0; kein Maximum, nicht zurueckgesetzt). "Level N" ist aktiv, solange der Kontrolleur mindestens N XP hat.
  function gainXP(state, p, n, why) {
    if (!(n > 0)) return 0; const pl = state.players[p]; pl.xp = (pl.xp || 0) + n; pl.xpGained = (pl.xpGained || 0) + n;
    L(state, p, pn(state, p) + ' gains ' + n + ' XP' + (why ? ' (' + why + ')' : '') + ' - now ' + pl.xp + ' XP.', { kind: 'effect' });
    fire(state, { type: 'xp', player: p, n, total: pl.xp }); return n;
  }
  function spendXP(state, p, n) {
    const pl = state.players[p]; if (!(n > 0)) return true; if ((pl.xp || 0) < n) return false;
    pl.xp -= n; L(state, p, pn(state, p) + ' spends ' + n + ' XP (' + pl.xp + ' left).', { kind: 'effect' });
    fire(state, { type: 'xpSpent', player: p, n }); return true;
  }
  const hasLevel = (state, p, n) => ((state.players[p].xp || 0) >= n);
  // Predict N: die obersten N Karten des Hauptdecks ansehen (ohne aufzudecken), beliebig viele recyceln, den Rest in beliebiger Reihenfolge zurueck.
  // Ereignis 'look' (UI: "Opponent looks at 3 cards"): Spieler p sieht sich Karten an (zone 'deck' | 'hand' | 'trash' ...). Der Betrachter bekommt cardIds/cards,
  // der Gegner nur zone/count. Nicht fuer oeffentliches Aufdecken (dafuer 'reveal').
  function announceLook(state, p, cards, zone) {
    if (!cards || !cards.length) return; zone = zone || 'deck';
    const n = cards.length, who = pn(state, p), pub = { type: 'look', player: p, from: zone, zone, amount: n, count: n, targetIds: [], cardIds: [], sourceId: curSrc() };
    EV(state, { type: 'look', player: p, from: zone, zone, amount: n, count: n, targetIds: cards.map(c => c.id), cardIds: cards.map(c => c.id), cardName: cards.map(cardName).join(', '), sourceId: curSrc(), cards: cards.map(c => ({ id: c.id, defId: c.defId, name: cardName(c) })) }, { private: p, pub });
    L(state, p, who + ' looks at ' + cards.map(cardName).join(', ') + '.', { kind: 'effect', private: p, publicText: who + ' looks at ' + n + ' card' + (n > 1 ? 's' : '') + ' (' + ({ deck: 'deck', hand: 'hand', trash: 'trash' }[zone] || zone) + ').' });
  }
  const peekTop = (state, p, n) => { TAINT = true; const cs = state.players[p].deck.slice(0, n); announceLook(state, p, cs, 'deck'); return cs; };   // Ansehen verborgener Karten: Rueckgaengig danach nicht mehr moeglich
  function putOnTop(state, p, cardIds) {   // cardIds: Reihenfolge von oben nach unten; die Karten liegen schon im Deck
    const pl = state.players[p], cards = cardIds.map(id => pl.deck.find(c => c.id === id)).filter(Boolean);
    for (const c of cards) pl.deck.splice(pl.deck.indexOf(c), 1);
    pl.deck.unshift(...cards);
  }
  // Token-Battlefields: Brush ersetzt ein Battlefield (b.replaced = die ersetzte Karte, "swap back" moeglich); Baron Pit kommt als zusaetzliches Battlefield dazu
  function replaceBattlefield(state, bfId, tokenDefId) {
    const b = getBf(state, bfId); if (!b || b.replaced) return false;
    const nc = newCard(state, tokenDefId, b.card.owner, bfId); nc.token = true; b.replaced = b.card; b.card = nc;
    L(state, b.card.owner, bfName(state, bfId) + ' is replaced by ' + defs[tokenDefId].name + '.', { kind: 'effect' }); return true;
  }
  function swapBackBattlefield(state, bfId) {
    const b = getBf(state, bfId); if (!b || !b.replaced) return false;
    const name = defs[b.card.defId].name; b.card = b.replaced; b.replaced = null;
    L(state, b.card.owner, name + ' is replaced by ' + defs[b.card.defId].name + ' (swapped back).', { kind: 'effect' }); return true;
  }
  function addBattlefieldToken(state, tokenDefId, owner) {
    if (state.battlefields.some(b => b.card.defId === tokenDefId)) return null;
    const id = 'bf' + state.battlefields.length; if (!isBfId(id)) return null;
    const nc = newCard(state, tokenDefId, owner, id); nc.token = true;
    const b = { id, card: nc, controller: null, contested: false, units: [], gear: [], hidden: [] }; state.battlefields.push(b);
    L(state, owner, defs[tokenDefId].name + ' enters play.', { kind: 'effect' }); return b;
  }
  // Kopie-Token (Reflection): der Token wird zu einer Kopie von `src` (kopierbar: aufgedruckte Werte/Text; Buffs, Schaden, Mods nicht); Play-Effekte gibt es nicht
  // Reversible Kopie einer (Nicht-Token-)Einheit: unit wird zur Kopie von srcDefId, solange das Gear gearId angelegt ist (Shady Spectacles); Schaden/Buffs/Mods bleiben
  function setCopy(state, unit, srcDefId, gearId) {
    if (!unit || !isUnitCard(unit) || !defs[srcDefId]) return false;
    if (unit.copyOf === undefined) unit.copyOf = unit.defId; unit.defId = srcDefId; unit.copyGear = gearId; return true;
  }
  function becomeCopy(state, token, src) {
    if (!token || !src || !token.token) return false; token.copyOf = token.copyOf || token.defId; token.defId = src.defId; return true;
  }
  const playerChoices = (state, p) => isTeam(state) ? [0, 1, 2, 3].map(k => k === 0 ? 'You' : pn(state, (p + k) % 4) + (k === 2 ? ' (teammate)' : '')) : ['You', 'Opponent'];
  // "Each opponent reveals the top card ... choose one": 1v1 = that card (mem.id); 2v2 = reveal both, the controller picks (mem.pick), the others are recycled
  function revealFoeTops(c) {
    const tops = []; for (const o of foesOf(c.state, c.controller)) { const t = revealTop(c.state, o, 1)[0]; if (t) tops.push(t); }
    if (!tops.length) return; c.mem.id = tops[0].id;
    if (c.def.code === 'ogn-025') c.log('reveals ' + cardName(tops[0]) + ' from the opponent' + (tops.length > 1 ? ' (and ' + tops.slice(1).map(cardName).join(', ') + ')' : '') + '.');
    if (tops.length > 1) { c.mem.tops = tops.map(t => t.id); c.askCards({ key: 'pick', prompt: 'Choose one of the revealed cards.', candidates: c.mem.tops, min: 1, max: 1, cards: tops.map(t => ({ id: t.id, defId: t.defId })) }); }
  }
  function foeTopPick(c) {
    const id = c.mem.pick && c.mem.pick[0] ? c.mem.pick[0] : c.mem.id;
    for (const other of (c.mem.tops || [])) if (other !== id) { const x = getCard(c.state, other); if (x && x.zone === 'deck') recycleCard(c.state, x); }
    return getCard(c.state, id);
  }
  const E = { deflectFor, ally, foe, foes: foesOf, mateOf, isTeam, playerChoices, revealFoeTops, foeTopPick, bfClosed, friends: c => unitsOnBoard(c.state).filter(u => ally(u.controller, c.controller)), markSpellBanished, addExtraLegend, removeExtraLegends, makeUnitGear, revertUnitGear, playedToBf: (state, p, bf) => turnFlag(state, 'playedBf:' + p + (bf ? ':' + bf : '')) || 0, banishTopPlayable, exhaustCard, showOffCandidates, gearAtZone, moveGear, setCopy, damagedThisTurn: (state, c) => c.damagedTurn === state.turn, gainXP, spendXP, hasLevel, xpGainedThisTurn: (state, p) => state.players[p].xpGained || 0, peekTop, announceLook, putOnTop, replaceBattlefield, swapBackBattlefield, addBattlefieldToken, becomeCopy, chosenThisTurn, joinAttack: (s, c) => joinAttack(s, c), unitsOnBoard, unitsAtBf, unitsAtZone, gearOnBoard, permanents, hiddenCards, getCard, getBf, getMight, hasKeyword: (s, c, k) => kwValue(s, c, k), cardName, bfName, dealDamage, kill: killUnit, draw, discard, moveToHand, returnToHand,
    moveUnit, recall, addMod, channel, createToken, recycleCard, revealTop, lookTop, announceReveal, tagReveal, tallyNext, addDelayed, winGame, blocksMoveToBase, banish, addPoints, buffCard, spendBuff, buffCount, stunCard, readyCard, healCard,
    takeControl, controlUntilLeave, beginAttackAt, spellItems, counterSpell, gainControlOfSpell, extraTurn, recycleRuneCard, chainSpecs, chainSpecCands, setChainChoice, isMighty, winScore, addPlMod, plMods, consumePlMod, setTurnFlag, turnFlag, hiddenCount, shuffle, rand,
    isUnit: isUnitCard, isGear: isGearCard, isGearObj, isDualUnitGear, saveFromDeath, toChampionZone, recycleRune, fireConquerEffects, fire, moveCardTo,
    ready(c) { c.exhausted = false; }, exhaust(c) { c.exhausted = true; }, buff(c) { c.buffed = true; }, stun(c) { c.stunned = true; } };
  // ---- Neu fuer Spiritforged (siehe docs/CARD_AUTHORING.md)
  const mightyUnits = (state, p) => unitsOnBoard(state).filter(u => u.controller === p && getMight(state, u) >= 5);
  // Zahlungen fuer einen BELIEBIGEN Spieler (Hard Bargain: "es sei denn, ihr Kontrolleur zahlt [2]"): cost = {energy, power, domains, any}
  const normCost = cost => Object.assign({ energy: 0, power: 0, domains: [], any: 0 }, cost);
  const canPayFor = (state, p, cost) => canPay(state, p, normCost(cost), false);
  function payFor(state, p, cost) { const c = normCost(cost); if (!canPay(state, p, c, false)) return false; pay(state, p, c, false); return true; }
  // Ressourcen direkt in den Pool: {energy, spellEnergy, any, Fury, Calm, ...}
  function addMana(state, p, o) {
    const pool = state.players[p].pool; if (o.energy) pool.energy += o.energy; if (o.spellEnergy) pool.spellEnergy = (pool.spellEnergy || 0) + o.spellEnergy; if (o.unitEnergy) pool.unitEnergy = (pool.unitEnergy || 0) + o.unitEnergy;
    for (const k of DOMS.concat('any')) if (o[k]) pool.power[k] = (pool.power[k] || 0) + o[k];
  }
  // [Burn]: oberste n Karten des Hauptdecks in den Trash
  // ---- Vendetta: [Empower] / [Empowered] ----
  // card.empowered = Anzahl (0/fehlt = nicht Empowered; Standard-Maximum 1, def.empowerMax fuer "bis zu dreimal"). Gilt fuer Einheiten, Gear und Legenden; Zonenwechsel (resetCard) entfernt es.
  // Ereignisse: empowered {cardId, player (wer empowert), count, first}, disempowered {cardId, player}.
  const isEmpowered = card => !!(card && card.empowered > 0);
  const canEmpower = card => !!card && (card.empowered || 0) < (defs[card.defId].empowerMax || 1) && (isBoardZone(card.zone) || card.zone === 'legend');
  function empower(state, card, by) {
    if (!canEmpower(card)) return false;
    card.empowered = (card.empowered || 0) + 1;
    L(state, card.controller, cardName(card) + ' becomes Empowered' + ((defs[card.defId].empowerMax || 1) > 1 ? ' (' + card.empowered + '×)' : '') + '.', { kind: 'effect' });
    fire(state, { type: 'empowered', player: by === undefined ? card.controller : by, cardId: card.id, ctype: defs[card.defId].type, count: card.empowered, first: card.empowered === 1 });
    return true;
  }
  function disempower(state, card, by) {
    if (!isEmpowered(card)) return false;
    delete card.empowered;
    L(state, card.controller, cardName(card) + ' is no longer Empowered.', { kind: 'effect' });
    fire(state, { type: 'disempowered', player: by === undefined ? card.controller : by, cardId: card.id, ctype: defs[card.defId].type });
    return true;
  }
  const runeCount = (state, p) => state.players[p].runes.length;
  function burn(state, p, n) {
    const pl = state.players[p]; const cards = pl.deck.slice(0, n); const info = cards.map(c => ({ id: c.id, defId: c.defId, ctype: defs[c.defId].type, might: defs[c.defId].might || 0 })); for (const c of cards) moveCardTo(state, c, 'trash');
    if (cards.length) { L(state, p, pn(state, p) + ' puts the top ' + cards.length + ' card(s) of the deck into the trash.', { kind: 'effect' }); fire(state, { type: 'burned', player: p, n: cards.length, cards: info }); }   // [Burn N]: so viele wie moeglich, kein Burn-Out
    return cards;
  }
  // "Spielt ein Gold-Token erschoepft" (n Stueck, Basis von p)
  const playGold = (state, p, n) => { const out = []; for (let i = 0; i < (n === undefined ? 1 : n); i++) { const g = createToken(state, p, 'gold', 'base', { exhausted: true }); if (g) out.push(g); } return out; };
  // Eine Einheit schliesst sich einem laufenden Showdown ihres Spielers am selben Battlefield als Verteidiger an (Loyal Pup)
  function joinDefense(state, card) {
    const sd = state.showdown; if (!sd || !sd.combat || sd.bf !== card.zone || sd.defender !== card.controller || card.defending) return false;
    designate(state, card); return true;
  }
  // Elemente der Kette (Zauber, aktivierte Faehigkeiten, Trigger): {id, kind, cardId, defId, controller, targets}; counterItem kontert Faehigkeiten und Zauber
  // Zauber auf der Kette: nach der Aufloesung verbannt statt im Trash (Jhin, Virtuoso)
  function markSpellBanished(state, cardId) { const it = state.chain.find(x => x.kind === 'spell' && x.cardId === cardId); if (!it) return false; it.toZone = 'banished'; return true; }
  const chainItems = state => state.chain.map(it => ({ id: it.id, kind: it.kind, cardId: it.cardId || null, defId: it.defId || null, controller: it.controller, targets: (it.targets || []).slice() }));
  function counterItem(state, itemId) {
    const i = state.chain.findIndex(x => x.id === itemId); if (i < 0) return false;
    const it = state.chain[i]; if (it.kind === 'spell') return counterSpell(state, it.cardId);
    if (cantBeCountered(state, it)) { L(state, it.controller, 'An ability of ' + (it.defId ? defs[it.defId].name : '?') + ' cannot be countered.', { kind: 'effect' }); return false; }
    state.chain.splice(i, 1); state.passes = 0; EV(state, { type: 'counter', player: it.controller, sourceId: curSrc(), targetIds: [], cardName: it.defId ? defs[it.defId].name : null, itemId: it.id }); L(state, it.controller, 'An ability of ' + (it.defId ? defs[it.defId].name : '?') + ' is countered.', { kind: 'effect' }); return true;
  }
  const chainChooses = (state, it, pred) => (it.targets || []).some(id => { const c = getCard(state, id); return !!c && pred(c); });
  Object.assign(E, { attach, detach: unattach, equipmentOf, equipBonus, isEquipment, equipCost, isAttached: g => !!g.attachedTo, attachedUnit: (state, g) => (g.attachedTo ? getCard(state, g.attachedTo) : null), hasQuickDraw,
    ctrlOfSource, isEmpowered, canEmpower, empower, disempower, runeCount, mightyUnits, canPayFor, payFor, addMana, burn, playGold, joinDefense, chainItems, counterItem, chainChooses, canScore,
    pay: (state, p, cost, isSpell) => pay(state, p, cost, !!isSpell) });
  // ---- Neu fuer Unleashed-Abschluss (siehe docs/CARD_AUTHORING.md, Abschnitt "Hooks aus dem UNL-Abschluss")
  // Tags einer Karte inklusive per Mod verliehener Tags (addMod(card, {tag: 'Bird'}); Ivern)
  const cardTags = (state, card) => { const t = defs[card.defId].tags.slice(); for (const m of (card.mods || [])) if (m.tag && t.indexOf(m.tag) < 0) t.push(m.tag);
    if (state && RB.Cards.flags.grantTags) for (const src of sourceCards(state)) { const g = defs[src.defId].grantTags; if (g) for (const x of (g(state, src, card) || [])) if (t.indexOf(x) < 0) t.push(x); }   // Dauerhafte Tag-Verleihung (def.grantTags(state, src, card) -> [tags])
    return t; };
  // "They reveal their hand": die Handkarten von `target` werden oeffentlich (Logzeile mit Kartennamen)
  function revealHand(state, viewer, target) {
    TAINT = true;
    const names = state.players[target].hand.map(cardName);
    L(state, target, pn(state, target) + ' shows their hand: ' + (names.length ? names.join(', ') : 'no cards') + '.', { kind: 'effect' });
    EV(state, { type: 'reveal', player: target, from: 'hand', targetIds: state.players[target].hand.map(c => c.id), amount: names.length, cardName: names.join(', '), sourceId: curSrc(), cards: state.players[target].hand.map(c => ({ id: c.id, defId: c.defId, name: cardName(c) })) });
    return state.players[target].hand.slice();
  }
  Object.assign(E, { cardTags, tagsOf: cardTags, revealHand, spentOnSpellThisTurn: (state, p) => (state.turnFlags && state.turnFlags['spellSpent:' + p]) || 0, unitDestinations: (state, p, card) => unitDestinations(state, p, card, defs[card.defId]),
    killsOnAnyDamage, altCostOf, playCheck: (state, p, card, o) => !!playCheck(state, p, card, o || {}) });

  // ============================ 7. Showdown, Kampf, Punkte, Cleanup ============================
  function startShowdown(state, attacker, bfId, movers) {
    const bf = getBf(state, bfId); bf.contested = true;
    if (state.staged) state.staged = state.staged.filter(x => x.bf !== bfId);
    const enemies = bf.units.filter(u => foe(u.controller, attacker));
    const combat = enemies.length > 0, defender = combat ? enemies[0].controller : null;
    state.showdown = { bf: bfId, attacker, defender, combat, focus: attacker, passes: 0, stage: 'focus' };
    EV(state, { type: 'showdown', player: attacker, to: bfId, targetIds: movers.map(u => u.id), cardName: bfName(state, bfId), combat });
    fire(state, { type: 'showdownStart', player: attacker, bf: bfId, combat });   // "When a showdown begins here" (Diana, Lunari)
    // Rules 383.4.e/f, 740.2.c: Attacker/Defender designations (and their triggers) exist only in combat; a non-combat showdown has none.
    if (combat) { for (const u of movers) u.attacking = true; for (const u of enemies) u.defending = true; for (const u of movers.concat(enemies)) markDesignated(state.showdown, u); }
    L(state, attacker, 'Showdown at ' + bfName(state, bfId) + ': ' + pn(state, attacker) + (combat ? ' attacks (combat).' : ' claims the battlefield (no combat).'), { kind: 'showdown' });
    if (combat) { for (const u of movers) fire(state, { type: 'attack', player: attacker, cardId: u.id, bf: bfId }); if (movers.length) fire(state, { type: 'attackAt', player: attacker, bf: bfId }); }
    if (combat) { for (const u of enemies) fire(state, { type: 'defend', player: defender, cardId: u.id, bf: bfId }); fire(state, { type: 'defendAt', player: defender, bf: bfId }); }
    state.priority = attacker; state.passes = 0;
  }
  function clearShowdown(state) {
    const sd = state.showdown; if (!sd) return;
    const bf = getBf(state, sd.bf); bf.contested = false;
    for (const u of unitsOnBoard(state)) { u.attacking = false; u.defending = false; u.mods = u.mods.filter(m => m.until !== 'combat'); }
    state.showdown = null; state.passes = 0;
    for (const q of state.players) q.pool.showdownEnergy = 0;   // Energie "nur in Showdowns" verfaellt
  }
  // Core Rules 316.8.b.1.a: Ein Showdown ohne Kampf wird zum Kampf-Showdown, wenn Einheiten des anderen Spielers am Battlefield eintreffen.
  function upgradeToCombat(state) {
    const sd = state.showdown; if (!sd || sd.combat) return false;
    const bf0 = getBf(state, sd.bf), foes = bf0.units.filter(u => foe(u.controller, sd.attacker)), mine0 = bf0.units.filter(u => u.controller === sd.attacker);
    if (!foes.length || !mine0.length) return false;
    sd.combat = true; sd.defender = foes.length ? foes[0].controller : nextP(state, sd.attacker); 
    L(state, sd.attacker, 'Enemy units are at the showdown location - the showdown becomes combat.', { kind: 'showdown' });
    for (const u of mine0) designate(state, u);   // the units already there become Attackers now: "When I attack" triggers here (383.4.e)
    fire(state, { type: 'attackAt', player: sd.attacker, bf: sd.bf });
    for (const u of foes) designate(state, u);
    fire(state, { type: 'defendAt', player: sd.defender, bf: sd.bf });
    return true;
  }
  function endShowdown(state) {
    const sd = state.showdown;
    if (!sd.combat) upgradeToCombat(state);
    if (sd.combat) { sd.stage = 'damage'; state.tasks.push({ t: 'combat', mem: { stage: 0 } }); return; }
    const bf = getBf(state, sd.bf);
    const mine = bf.units.filter(u => u.controller === sd.attacker), theirs = bf.units.filter(u => foe(u.controller, sd.attacker));
    L(state, sd.attacker, 'Showdown at ' + bfName(state, sd.bf) + ' ends.', { kind: 'showdown' });
    clearShowdown(state);
    if (mine.length && !theirs.length && bf.controller !== sd.attacker) conquer(state, sd.attacker, bf, { attack: true, open: !sd.combat });
  }
  // "Spieler p kann nicht punkten" (Tianna, Forgotten Monument): def.cantScore(state, src, p, bfId|null)
  function canScore(state, p, bfId) {
    if (!RB.Cards.flags.cantScore) return true;
    const blk = sourceCards(state).find(src => defs[src.defId].cantScore && defs[src.defId].cantScore(state, src, p, bfId));
    if (blk) staticEffect(state, blk, /score|point/i, []);
    return !blk;
  }
  // def.replaceScore(state, src, p, {how: 'conquer'|'hold', bf}) -> 'draw' | null: statt des Punktes zieht p 1 Karte (Otterpus)
  function replaceScoreFor(state, p, how, bfId) {
    if (!RB.Cards.flags.replaceScore) return null;
    for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.replaceScore) { const r = sd.replaceScore(state, src, p, { how, bf: bfId }); if (r) { staticEffect(state, src, /score|point|draw/i, []); return r; } } }
    return null;
  }
  function scoreConquer(state, p, bf) {
    const pl = state.players[p];
    if (state.phase === 'gameover' || pl.points >= winScore(state)) return;   // Sieg steht fest (wird im Cleanup gewertet): keine weiteren Punkte
    if (!canScore(state, p, bf.id)) { L(state, p, pn(state, p) + ' cannot score at ' + bfName(state, bf.id) + '.', { kind: 'score' }); return; }
    if (teamScored(state, p, bf.id) || mateHeld(state, p, bf.id)) { L(state, p, pn(state, p) + ' has already scored ' + bfName(state, bf.id) + ' this turn - no point.', { kind: 'score' }); return; }
    if (replaceScoreFor(state, p, 'conquer', bf.id) === 'draw') { L(state, p, pn(state, p) + ' would score by conquering ' + bfName(state, bf.id) + ' - draws 1 card instead.', { kind: 'score' }); draw(state, p, 1); return; }
    pl.scoredThisTurn.push(bf.id);
    // Letzter-Punkt-Regel: ein Conquer-Punkt auf 8 zaehlt nur, wenn in diesem Zug jedes Battlefield gepunktet wurde.
    if (pl.points + 1 >= winScore(state) && !state.battlefields.every(b => teamScored(state, p, b.id) || (ally(state.active, p) && mateHeld(state, p, b.id)))) {   // CR 491.8.g.1: not the ones the ally occupied in this turn's Scoring Step (own team's turns only)
      L(state, p, pn(state, p) + ' would conquer the final point without having scored every battlefield - draws 1 card instead.', { kind: 'score' });
      draw(state, p, 1); return;
    }
    addTeamPoints(state, p, 1);
    EV(state, { type: 'score', player: p, amount: 1, from: 'conquer', to: bf.id });
    L(state, p, pn(state, p) + ' scores by conquering ' + bfName(state, bf.id) + ' (' + pl.points + '/' + winScore(state) + ').', { kind: 'score' });
    fire(state, { type: 'scored', player: p, bf: bf.id, n: 1, how: 'conquer' });
  }
  function conquer(state, p, bf, info) {
    bf.controller = p;
    { const pl = state.players[p]; (pl.conquered = pl.conquered || []).push(bf.id); }   // in diesem Zug eroberte Battlefields
    L(state, p, pn(state, p) + ' conquers ' + bfName(state, bf.id) + '.', { kind: 'score' });
    EV(state, { type: 'conquer', player: p, to: bf.id, cardName: bfName(state, bf.id), targetIds: [bf.card.id] });
    scoreConquer(state, p, bf);
    fire(state, { type: 'conquer', player: p, bf: bf.id, excess: (info && info.excess) || 0, attack: !!(info && info.attack), open: !!(info && info.open) });   // open: kein Kampf (offenes Battlefield, Yone)
  }
  // [Deploy]: "When an opponent holds here, kill this."
  function deployKill(state, p, bf) { for (const g of (bf.gear || []).concat(bf.units.filter(isGearCard))) if (foe(g.controller, p) && g.zone === bf.id && defs[g.defId].keywords.Deploy) { L(state, g.controller, cardName(g) + ' is killed (' + pn(state, p) + ' holds ' + bfName(state, bf.id) + ').', { kind: 'death' }); killUnit(state, g, { by: 'rule', ctrl: p }); } }
  function scoreHold(state, p, bf) {
    const pl = state.players[p];
    if (state.phase === 'gameover' || pl.points >= winScore(state)) return;   // Sieg steht fest: kein weiterer Hold-Punkt (sonst 9/8)
    deployKill(state, p, bf);
    EV(state, { type: 'hold', player: p, to: bf.id, cardName: bfName(state, bf.id), targetIds: [bf.card.id] });
    if (!canScore(state, p, bf.id)) { L(state, p, pn(state, p) + ' cannot score at ' + bfName(state, bf.id) + '.', { kind: 'score' }); fire(state, { type: 'hold', player: p, bf: bf.id }); return; }
    if (replaceScoreFor(state, p, 'hold', bf.id) === 'draw') { L(state, p, pn(state, p) + ' would score by holding ' + bfName(state, bf.id) + ' - draws 1 card instead.', { kind: 'score' }); draw(state, p, 1); fire(state, { type: 'hold', player: p, bf: bf.id }); return; }
    pl.heldThisTurn = (pl.heldThisTurn || 0) + 1;
    pl.scoredThisTurn.push(bf.id); addTeamPoints(state, p, 1);
    EV(state, { type: 'score', player: p, amount: 1, from: 'hold', to: bf.id });
    L(state, p, pn(state, p) + ' scores by holding ' + bfName(state, bf.id) + ' (' + pl.points + '/' + winScore(state) + ').', { kind: 'score' });
    fire(state, { type: 'scored', player: p, bf: bf.id, n: 1, how: 'hold' });
    fire(state, { type: 'hold', player: p, bf: bf.id });
  }

  // --- Kampfschaden-Verteilung ---
  // Reihenfolge: Tank (Stufe 0), normale Einheiten (1), "muss zuletzt Schaden erhalten" (def.assignLast, Stufe 2). Je Stufe darf der Angreifer frei waehlen.
  // def.ignoreTank(state, src, unit, p) -> bool: p ignoriert Tank von `unit` beim Verteilen von Kampfschaden (Dune Surfer)
  const ignoresTank = (state, u, p) => p !== null && !!RB.Cards.flags.ignoreTank && sourceCards(state).some(src => defs[src.defId].ignoreTank && defs[src.defId].ignoreTank(state, src, u, p));
  const tierOf = (state, u, dk) => (kwValue(state, u, 'Tank') && !ignoresTank(state, u, dk === undefined ? null : dk)) ? 0 : ((defs[u.defId].assignLast || kwValue(state, u, 'Backline')) ? 2 : 1);   // Backline: Schaden erst nach allen anderen Einheiten ohne Backline
  // def.suppressCombatDamage(state, src, unit) -> bool: "enemy units here with less Might than me don't deal combat damage" (Vilemaw)
  const suppressedCombat = (state, u) => !!RB.Cards.flags.suppressCombatDamage && sourceCards(state).some(src => defs[src.defId].suppressCombatDamage && defs[src.defId].suppressCombatDamage(state, src, u));
  function sideInfo(state, units, foes) {
    const total = units.reduce((s, u) => s + (u.stunned || defs[u.defId].noCombatDamage || suppressedCombat(state, u) ? 0 : Math.max(0, getMight(state, u))), 0);
    const dk0 = units.length ? units[0].controller : null;
    const ordered = foes.map((u, i) => ({ u, i, t: tierOf(state, u, dk0) })).sort((a, b) => a.t - b.t || a.i - b.i).map(x => x.u);
    const dk = units.length ? units[0].controller : null;
    const list = ordered.map(u => ({ id: u.id, lethal: (dk !== null && killsOnAnyDamage(state, dk, u)) ? 1 : Math.max(1, getMight(state, u) - u.damage) + u.mods.reduce((s, m) => s + (m.preventAmount > 0 ? m.preventAmount : 0), 0), tank: tierOf(state, u, dk) === 0, tier: tierOf(state, u, dk) }));   // verhinderter Schaden (Ki Barrier) darf zusaetzlich zugewiesen werden
    return { total, units: list, suggested: suggestAssign(list, total), choice: hasAssignChoice(list, total) };
  }
  function suggestAssign(list, total) {
    const m = {}; let rest = total, last = null;
    for (const u of list) { const d = Math.min(u.lethal, rest); if (d > 0) { m[u.id] = d; rest -= d; last = u; } }
    if (rest > 0 && list.length) { const lu = list[list.length - 1]; m[lu.id] = (m[lu.id] || 0) + rest; }
    return m;
  }
  const tiersOf = list => { const t = {}; for (const u of list) (t[u.tier === undefined ? (u.tank ? 0 : 1) : u.tier] = t[u.tier === undefined ? (u.tank ? 0 : 1) : u.tier] || []).push(u); return Object.keys(t).map(Number).sort((a, b) => a - b).map(k => t[k]); };
  function hasAssignChoice(list, total) {
    if (total <= 0 || list.length <= 1) return false;
    const tiers = tiersOf(list); let rem = total;
    for (let i = 0; i < tiers.length; i++) {
      const g = tiers[i], sum = g.reduce((s, u) => s + u.lethal, 0), isLast = i === tiers.length - 1;
      if (rem < sum) return g.length >= 2 && rem > 0;
      if (isLast) return g.length >= 2 && rem !== sum;
      rem -= sum; if (rem === 0) return false;
    }
    return false;
  }
  // Gueltige Verteilung: Stufen der Reihe nach (Tank zuerst), jede Einheit erst toedlich, Ueberschuss nur auf der letzten Stufe.
  function validAssign(side, map) {
    const list = side.units; let sum = 0;
    for (const k in map) { if (!list.some(u => u.id === k) || !Number.isInteger(map[k]) || map[k] < 0) return false; sum += map[k]; }
    if (sum !== side.total) return false;
    const dmg = u => map[u.id] || 0, tier = u => (u.tier === undefined ? (u.tank ? 0 : 1) : u.tier);
    const D = list.filter(u => dmg(u) > 0);
    const off = D.filter(u => dmg(u) !== u.lethal);
    if (off.length > 1) return false;
    for (const u of D) if (list.some(v => tier(v) < tier(u) && dmg(v) < v.lethal)) return false;
    const over = D.filter(u => dmg(u) > u.lethal);
    if (over.length) { if (D.length !== list.length) return false; if (tier(over[0]) !== Math.max(...list.map(tier))) return false; }
    return true;
  }
  function runCombat(state, task) {
    const sd = state.showdown, bf = getBf(state, sd.bf), m = task.mem;
    if (m.stage === 0) {
      const att = bf.units.filter(u => u.controller === sd.attacker), dfn = bf.units.filter(u => u.controller === sd.defender);
      m.att = sideInfo(state, att, dfn); m.def = sideInfo(state, dfn, att); m.involved = att.concat(dfn).map(u => u.id);
      L(state, sd.attacker, 'Combat at ' + bfName(state, sd.bf) + ': ' + pn(state, sd.attacker) + ' (' + m.att.total + ' damage) vs ' + pn(state, sd.defender) + ' (' + m.def.total + ' damage).', { kind: 'combat' });
      m.stage = 1;
    }
    for (const side of ['att', 'def']) {
      const stageNo = side === 'att' ? 1 : 2;
      if (m.stage === stageNo) {
        const s = m[side], who = side === 'att' ? sd.attacker : sd.defender;
        if (s.choice && !s.map) {
          state.decision = { player: who, kind: 'assign', prompt: 'Assign ' + s.total + ' combat damage among the enemy units (Tank first, each unit must take lethal first).',
            bf: sd.bf, total: s.total, units: s.units.map(u => ({ id: u.id, lethal: u.lethal, tank: u.tank, tier: u.tier })), suggested: s.suggested, cont: { t: 'assign', side } };
          return;
        }
        if (!s.map) s.map = s.suggested;
        m.stage = stageNo + 1;
      }
    }
    if (!m.dmgDone) {
      // Ueberschuss (Schaden ueber "toedlich" hinaus) des Angreifers, fuer Conquer-Effekte (Tryndamere)
      m.excess = 0; for (const u of m.att.units) m.excess += Math.max(0, ((m.att.map || {})[u.id] || 0) - u.lethal);
      // >>> UI-ADDITIVE (fxstory): both sides' Might, unit by unit, for the tally before the clash
      EV(state, { type: 'combatTotals', player: sd.attacker, to: sd.bf, targetIds: m.involved.slice(), sides: ['att', 'def'].map(k => { const p = k === 'att' ? sd.attacker : sd.defender; return { player: p, total: m[k].total, units: bf.units.filter(u => u.controller === p).map(u => ({ id: u.id, might: u.stunned || defs[u.defId].noCombatDamage || suppressedCombat(state, u) ? 0 : Math.max(0, getMight(state, u)) })) }; }) });
      // <<< UI-ADDITIVE
      // Schaden gleichzeitig anwenden
      for (const side of ['att', 'def']) for (const id in m[side].map) {
        const c = getCard(state, id); if (c) dealDamage(state, c, m[side].map[id], { controller: side === 'att' ? sd.attacker : sd.defender, kind: 'combat', sourceIds: (m[side === 'att' ? 'def' : 'att'].units || []).map(x => x.id) });
      }
      m.dmgDone = true;
    }
    cleanup(state);
    if (state.tasks[state.tasks.length - 1] !== task) return;   // offene Rueckfrage zu "wuerde sterben"-Ersatz: danach geht der Kampf hier weiter
    state.tasks.pop(); const excess = m.excess;
    const atts = bf.units.filter(u => u.controller === sd.attacker), defs_ = bf.units.filter(u => u.controller === sd.defender);
    const survivors = bf.units.slice();
    if (atts.length && !defs_.length) {
      for (const u of survivors) u.damage = 0;
      clearShowdown(state); conquer(state, sd.attacker, bf, { excess, attack: true });
      fireCombatWon(state, sd.attacker, sd, atts);
    } else if (atts.length && defs_.length) {
      const all = RB.Cards.flags.recallAllOnTie && sourceCards(state).some(src => defs[src.defId].recallAllOnTie && defs[src.defId].recallAllOnTie(state, src, sd.attacker));
      if (all) { L(state, sd.attacker, 'Tie - ALL units are recalled to base.', { kind: 'combat' }); for (const u of bf.units.slice()) recall(state, u); }
      else { L(state, sd.attacker, 'Both sides survive - the attackers are recalled to base.', { kind: 'combat' }); for (const u of atts) recall(state, u); }
      for (const u of survivors) u.damage = 0;
      bf.controller = sd.defender; clearShowdown(state);
    } else if (defs_.length) {
      for (const u of survivors) u.damage = 0;
      L(state, sd.defender, pn(state, sd.defender) + ' keeps ' + bfName(state, sd.bf) + '.', { kind: 'combat' });
      bf.controller = sd.defender; clearShowdown(state);
      fireCombatWon(state, sd.defender, sd, defs_);
    } else {
      L(state, sd.attacker, 'All units died - nobody controls ' + bfName(state, sd.bf) + '.', { kind: 'combat' });
      bf.controller = null; clearShowdown(state);
    }
    // "When a combat that I was in ends": je beteiligter, noch lebender Einheit (Schaden ist hier schon geheilt; E.damagedThisTurn)
    for (const id of (m.involved || [])) { const u = getCard(state, id); if (u && isUnitCard(u) && isBoardZone(u.zone)) fire(state, { type: 'combatEnd', player: u.controller, cardId: u.id, bf: bf.id }); }
  }
  // Kampf gewonnen: Seite, die ueberlebt, waehrend die andere keine Einheit mehr hat. 'combatWon' einmal je Spieler, 'winCombat' je ueberlebender Einheit.
  function fireCombatWon(state, p, sd, units) {
    fire(state, { type: 'combatWon', player: p, bf: sd.bf, attacker: p === sd.attacker, cardIds: units.map(u => u.id) });
    for (const u of units) fire(state, { type: 'winCombat', player: p, cardId: u.id, bf: sd.bf, attacker: p === sd.attacker });
  }
  function answerAssign(state, p, action) {
    const d = state.decision, task = state.tasks[state.tasks.length - 1];
    if (action.type !== 'assign' || !action.map || typeof action.map !== 'object') return 'Please assign damage.';
    const side = task.mem[d.cont.side];
    if (!validAssign(side, action.map)) return 'Invalid damage assignment (Tank first, each unit must take lethal first, excess only on the last).';
    const map = {}; for (const k in action.map) if (action.map[k] > 0) map[k] = action.map[k];
    side.map = map; state.decision = null; return null;
  }

  // --- Cleanup: Sieg pruefen, Einheiten mit Schaden >= Macht sterben, Kontrolle pruefen ---
  function cleanup(state) {
    let changed = false, ctlFix = false;
    for (let guard = 0; guard < 60; guard++) {
      if (state.phase === 'gameover') return changed;
      const ws = winScore(state);
      for (const p of [state.active, nextP(state, state.active)]) if (state.players[p].points >= ws) { winGame(state, p); return true; }
      let died = false;
      syncDesignations(state);
      for (const u of unitsOnBoard(state)) {
        if (!isBoardZone(u.zone)) continue;
        const mt = getMight(state, u);
        if ((u.damage > 0 && u.damage >= mt) || (u.damageKill && u.damage > 0)) { if (killUnit(state, u)) died = true; continue; }
        // [Mighty]: eine Einheit "wird Mighty", wenn ihre Might von unter 5 auf 5+ steigt (Eintritt mit aufgedruckter Might 5+ zaehlt nicht)
        if (u.mighty === undefined) u.mighty = (defs[u.defId].might || 0) >= 5;
        { const th = defs[u.defId].mightTrigger; if (th) { const hi = mt >= th; if (u.mightHi === undefined) u.mightHi = (defs[u.defId].might || 0) >= th; if (hi && !u.mightHi) { u.mightHi = true; fire(state, { type: 'mightReached', player: u.controller, cardId: u.id, bf: u.zone, threshold: th }); } else if (!hi && u.mightHi) u.mightHi = false; } }   // "When my Might becomes N or more" (def.mightTrigger = N, Renekton, Brute)
        const m5 = mt >= 5;
        if (m5 && !u.mighty) { u.mighty = true; fire(state, { type: 'mighty', player: u.controller, cardId: u.id, bf: u.zone }); } else if (!m5 && u.mighty) u.mighty = false;
      }
      // Gear, dessen Einheit nicht mehr auf dem Brett ist, loest sich
      for (let q = 0; q < state.players.length; q++) for (const g of state.players[q].base) if (g.attachedTo) { const ho = getCard(state, g.attachedTo); if (!ho || !isUnitCard(ho) || !isBoardZone(ho.zone)) { unattach(state, g); ctlFix = true; } }
      for (let q = 0; q < state.players.length; q++) for (const g of state.players[q].base.slice()) if (g.ctlUntil) { const sc = getCard(state, g.ctlUntil.src); if (!sc || !isBoardZone(sc.zone)) { const to = g.ctlUntil.to; g.ctlUntil = null; takeControl(state, g, to); ctlFix = true; } }
      for (const b of state.battlefields) for (const u of b.units.slice()) if (u.ctlUntil) { const sc = getCard(state, u.ctlUntil.src); if (!sc || !isBoardZone(sc.zone)) { const to = u.ctlUntil.to; u.ctlUntil = null; takeControl(state, u, to); ctlFix = true; } }
      let ctl = false;
      for (const b of state.battlefields) if (b.controller !== null && !b.units.some(u => u.controller === b.controller)) {
        b.controller = null; ctl = true; L(state, 0, 'Nobody controls ' + bfName(state, b.id) + ' any more.', { kind: 'control' });
      }
      // Verdeckte Karten gehen verloren, wenn der Besitzer das Battlefield nicht mehr kontrolliert
      for (const b of state.battlefields) for (const h of (b.hidden || []).slice()) if (b.controller !== h.owner) {
        L(state, h.owner, 'Hidden card (' + cardName(h) + ') at ' + bfName(state, b.id) + ' is lost (control lost).', { kind: 'control', private: h.owner, publicText: 'A hidden card at ' + bfName(state, b.id) + ' is lost (control lost).' });
        moveCardTo(state, h, 'trash'); ctl = true;
      }
      if (!died && !ctl && !ctlFix) return changed;
      ctlFix = false; changed = true;
    }
    throw new Error('cleanup: no stabilisation');
  }

  // ============================ 8. Zugablauf ============================
  function resetPool(q) { q.pool.energy = 0; q.pool.spellEnergy = 0; q.pool.unitEnergy = 0; q.pool.showdownEnergy = 0; for (const d of DOMS) q.pool.power[d] = 0; q.pool.power.any = 0; }
  // In der Beginning Phase (Stufe 0) gespielte Temporary-Karten sterben erst in der naechsten (u.beginTurn); def.suppressTemporary(state, src, card) -> bool (LeBlanc, Everywhere at Once)
  const temporarySuppressed = (state, u) => !!RB.Cards.flags.suppressTemporary && sourceCards(state).some(src => defs[src.defId].suppressTemporary && defs[src.defId].suppressTemporary(state, src, u));
  function advancePhase(state) {
    const p = state.active, pl = state.players[p];
    switch (state.phase) {
      case 'awaken': {
        L(state, p, 'Turn ' + state.turn + ' – ' + pn(state, p) + ': Awaken.', { kind: 'phase' });
        pl.turnCount = (pl.turnCount || 0) + 1;   // wievielter eigener Zug (zusaetzliche Zuege zaehlen mit)
        const wasEx = []; for (const u of permanents(state)) if (u.controller === p && !defs[u.defId].cantBeReadied && !(RB.Cards.flags.noAwakenReady && isUnitCard(u) && sourceCards(state).some(src => defs[src.defId].noAwakenReady && defs[src.defId].noAwakenReady(state, src, u)))) { if (u.exhausted) wasEx.push(u); u.exhausted = false; }   // noAwakenReady: Einheiten werden in der Awaken-Phase nicht bereit (Firebrand Raider)
        if (pl.legend.exhausted) wasEx.push(pl.legend); pl.legend.exhausted = false;
        for (const x of (pl.extraLegends || [])) { if (x.exhausted) wasEx.push(x); x.exhausted = false; }
        if (wasEx.length) EV(state, { type: 'ready', player: p, targetIds: wasEx.map(u => u.id), amount: wasEx.length, from: 'awaken' });
        for (const u of wasEx) fire(state, { type: 'ready', player: p, cardId: u.id });   // "When I become ready" gilt auch fuer die Awaken-Phase (nach dem Bereitmachen aller)
        for (const q of state.players) q.drawnThisTurn = 0;   // Zaehler fuer das Ereignis 'draw' (je Zug)
        for (const r of pl.runes) r.exhausted = false;
        state.phase = 'beginning'; state.beginStage = 0; break;
      }
      case 'beginning': {
        if (!state.beginStage) {
          // Stufe 0: "zu Beginn deiner Beginning Phase"-Trigger (loesen sich vor dem Punkten auf)
          L(state, p, pn(state, p) + ': Beginning Phase.', { kind: 'phase' });
          fire(state, { type: 'beginning', player: p, first: !pl.firstTurnDone });
          // CR 816.1: Temporary ist eine ausgeloeste Faehigkeit ("At the start of ... Beginning Phase, before scoring, kill this") -> je Einheit ein Trigger auf der Kette, beide Spieler duerfen darauf reagieren
          for (const u of permanents(state)) if (u.controller === p && kwValue(state, u, 'Temporary') && isBoardZone(u.zone) && u.beginTurn !== state.turn && !(defs[u.defId].temporaryUnattached && u.attachedTo) && !temporarySuppressed(state, u))
            state.pendingTriggers.push({ delayed: { kind: 'temporary', at: 'beginning', player: p, unitId: u.id, srcId: u.id, tz: targetStamps(state, [u.id]) }, controller: p, text: cardName(u) + ' (Temporary): kill this' });
          state.beginStage = 1; break;
        }
        // Stufe 1: Temporary-Karten sterben, dann Hold-Punkte
        // (Temporary-Tode laufen seit v34 als Trigger ueber die Kette, siehe Stufe 0 / DELAYED.temporary)
        if (isTeam(state)) { const m = mateOf(state, p); state.allyHeld = { team: p & 1, bfs: state.battlefields.filter(b => b.controller === m).map(b => b.id) }; }
        for (const b of state.battlefields) if (b.controller === p && b.units.some(u => u.controller === p)) scoreHold(state, p, b);   // Kontrolle ist nach dem Tod von Temporary-Einheiten evtl. noch nicht neu bestimmt: ohne eigene Einheit kein Hold-Punkt
        state.beginStage = 0; state.phase = 'channel'; break;
      }
      case 'channel': {
        let n = 2 + ((!pl.firstTurnDone && p === prevP(state, state.firstPlayer)) ? 1 : 0);
        if (RB.Cards.flags.channelCount) for (const src of sourceCards(state)) if (defs[src.defId].channelCount) { const n0 = n; n = defs[src.defId].channelCount(state, src, p, n); if (n !== n0) staticEffect(state, src, /channel|rune/i, []); }   // Sandstone Chimera: nur 1 Rune
        channel(state, p, n, false); pl.firstTurnDone = true;
        state.phase = 'draw'; break;
      }
      case 'draw': {
        const skipSrc = RB.Cards.flags.skipDraw ? sourceCards(state).find(src => defs[src.defId].skipDraw && defs[src.defId].skipDraw(state, src, p)) : null;
        if (skipSrc) { staticEffect(state, skipSrc, /draw/i, []); L(state, p, pn(state, p) + ' skips the Draw Phase.', { kind: 'phase' }); } else if (!(isTeam(state) && p === state.firstPlayer && pl.turnCount === 1)) draw(state, p, 1);   // Endless Riches; CR 491.7: 2v2 first player skips the first draw
        for (const q of state.players) resetPool(q);
        L(state, p, pn(state, p) + ': Main Phase.', { kind: 'phase' });
        state.phase = 'main';
        fire(state, { type: 'startOfMain', player: p });   // "At the start of your Main Phase" (Bottled Constellation)
        if (state.delayed.length) {   // E.addDelayed({at: 'startOfMain', player, ...}): "at the start of your next Main Phase" (Iascylla, Blue Sentinel); mit defId/idx = Trigger der Karte, sonst kind aus DELAYED
          const keep = [];
          for (const d of state.delayed) {
            if (d.at !== 'startOfMain' || d.player !== p) { keep.push(d); continue; }
            if (d.defId) state.pendingTriggers.push({ srcId: d.srcId, defId: d.defId, idx: d.idx, controller: p, ev: d.ev || {}, text: d.text || defs[d.defId].name });
            else state.pendingTriggers.push({ delayed: d, controller: p, text: DELAYED_TEXT[d.kind] || 'Delayed effect' });
          }
          state.delayed = keep;
        }
        break;
      }
      case 'ending': {
        if (state.endStage === 0) {
          L(state, p, pn(state, p) + ': End of turn.', { kind: 'phase' });
          fire(state, { type: 'endOfTurn', player: p });
          const keep = [];
          for (const d of state.delayed) {
            if (d.at === 'endOfTurn' && d.turn === state.turn) state.pendingTriggers.push({ delayed: d, controller: d.player, text: DELAYED_TEXT[d.kind] || 'Delayed effect' }); else keep.push(d);
          }
          state.delayed = keep; state.endStage = 1; break;
        }
        // Aufraeumen am Zugende
        for (const u of permanents(state)) { u.damage = 0; u.stunned = false; u.attacking = false; u.defending = false; u.damageKill = false; u.moves = 0; u.mods = u.mods.filter(m => m.until === 'permanent'); }
        for (const q of state.players) { resetPool(q); q.playedThisTurn = 0; q.scoredThisTurn = []; q.enterReady = false; q.discardedThisTurn = 0; q.xpGained = 0; q.mods = []; q.heldThisTurn = 0; q.spentPower = 0; q.conquered = []; q.playedBy = { unit: 0, spell: 0, gear: 0, equipment: 0, token: 0 }; }
        for (const q of state.players) for (const c of q.banished) if (c.playUntil && c.playUntil.turn <= state.turn) delete c.playUntil;   // "until your next Ending Phase"
        state.turnFlags = {};
        for (const b of state.battlefields) b.contested = false;
        const nxt = state.extraTurns && state.extraTurns.length ? state.extraTurns.shift() : nextP(state, p);
        delete state.allyHeld; if (isTeam(state)) { state.invited = null; state.inviteUsed = false; }
        if (nxt === p) L(state, p, pn(state, p) + ' takes an extra turn.', { kind: 'phase' });
        state.active = nxt; state.turn += 1; state.phase = 'awaken'; state.endStage = 0; state.passes = 0; break;
      }
      default: throw new Error('advancePhase: Phase ' + state.phase);
    }
  }


  // ============================ Zonenwechsel-Ereignisse ============================
  // Jede Kartenbewegung erzeugt ein Ereignis {type: 'zone', cardId, from, to, player (Besitzer), reason, sourceId, cardName/defId (nur wenn fuer den Betrachter sichtbar)}.
  // Umgesetzt als Differenz zur zuletzt gemerkten Zonenkarte (state.zmap), abgeglichen vor jedem Schritt der Hauptschleife (run) - so wird auch jede kuenftige Bewegung erfasst.
  // Zonennamen: hand, deck, trash, banished, base, bf0.., hidden, chain, runes, runeDeck, legend, championZone, void (Token/nicht existent).
  const PUBLIC_ZONES = { trash: 1, banished: 1, base: 1, chain: 1, runes: 1, runeDeck: 1, legend: 1, championZone: 1 };
  const isPubZone = z => !!PUBLIC_ZONES[z] || /^bf[0-9]$/.test(z);
  function buildZoneMap(state) {
    const m = {};
    for (let p = 0; p < state.players.length; p++) {
      const pl = state.players[p];
      m[pl.legend.id] = 'legend'; for (const x of (pl.extraLegends || [])) m[x.id] = 'legend';
      if (pl.championZone) m[pl.championZone.id] = 'championZone';
      for (const z of ['hand', 'deck', 'trash', 'banished', 'base', 'runes', 'runeDeck']) for (const c of pl[z]) m[c.id] = z;
    }
    for (const b of state.battlefields) { for (const u of b.units) m[u.id] = b.id; for (const g of (b.gear || [])) m[g.id] = b.id; for (const h of (b.hidden || [])) m[h.id] = 'hidden'; }
    for (const it of state.chain) if (it.card) m[it.card.id] = 'chain';
    for (const t of state.tasks) if (t.card) m[t.card.id] = 'chain';
    return m;
  }
  function zoneReason(from, to) {
    const board = z => z === 'base' || /^bf[0-9]$/.test(z);
    if (from === 'void') return 'create'; if (to === 'void') return 'remove';
    if (to === 'runes') return 'channel'; if (from === 'runes' && to === 'runeDeck') return 'recycleRune';
    if (from === 'deck' && to === 'hand') return 'draw';
    if (to === 'hidden') return 'hide';
    if (to === 'chain' || (board(to) && !board(from))) return 'play';
    if (to === 'banished') return 'banish';
    if (to === 'deck') return 'recycle';
    if (to === 'trash') return from === 'chain' ? 'resolve' : board(from) ? 'die' : from === 'deck' ? 'burn' : 'discard';
    if (to === 'hand') return board(from) ? 'return' : 'move';
    return 'move';
  }
  let ZSRC = null;
  // ---- Ursachen sichtbar machen: Ereignis 'statChange' (Macht/Schluesselwerte einer Einheit aendern sich) und 'effect' (statischer/Ersatzeffekt ohne Kettenelement)
  // Kurzform des ORIGINALEN englischen Kartentextes (Erinnerungstext in Klammern entfernt, Klammern um Schluesselwoerter weg); hint waehlt den passenden Satz.
  function textExcerpt(d, hint) {
    const raw = String((d && (d.text || '')) || ''); if (!raw) return '';
    const clean = raw.replace(/\([^)]*\)/g, ' ').replace(/\[S\]/g, 'Might').replace(/\[([^\]]*)\]/g, '$1').replace(/[ \t]+/g, ' ').replace(/ ([.,;:!?])/g, '$1');
    const parts = clean.split(/\n|(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
    let hit = hint ? parts.find(x => hint.test(x)) : null; if (!hit) hit = parts[0] || '';
    return hit.length > 160 ? hit.slice(0, 157) + '...' : hit;
  }
  // Ereignis 'effect': Quelle (Karte/Legende/Battlefield), englischer Kartentext-Auszug, betroffene Karten.
  function staticEffect(state, src, hint, targetIds, text) {
    if (!src || state.simZ) return;
    const d = defs[src.defId]; if (!d) return;
    EV(state, { type: 'effect', player: src.controller === undefined ? null : src.controller, sourceId: src.id, sourceName: d.name, text: text || textExcerpt(d, hint) || d.name, targetIds: (targetIds || []).slice(), cardName: d.name });
  }
  const kwMapOf = (state, c) => { const o = {}; for (const k of kwList(state, c)) { const i = k.indexOf(' '); if (i < 0) o[k] = 1; else o[k.slice(0, i)] = Number(k.slice(i + 1)) || 1; } return o; };
  const exKey = e => e[0] + '|' + e[1] + '|' + e[2] + '|' + e[3];
  function statSync(state, srcId) {
    if (state.simZ) return;
    const old = state.smap || null, cur = {};
    for (const u of unitsOnBoard(state)) {
      let m, k; try { m = getMight(state, u); k = kwMapOf(state, u); } catch (e) { continue; }
      const prev = old && old[u.id];
      if (prev && prev.m === m && JSON.stringify(prev.k) === JSON.stringify(k)) { cur[u.id] = prev; continue; }
      let e = []; try { e = explainFor(state, u, u.controller).filter(x => x.kind === 'might' || x.kind === 'keyword').map(x => [x.kind, x.text, x.value === null ? 0 : x.value, x.sourceId || '', x.source || '']); } catch (err) { /* ignore */ }
      cur[u.id] = { m, k, e };
      if (prev) statChanges(state, u, prev, cur[u.id], srcId);
    }
    state.smap = cur;
  }
  function statChanges(state, u, prev, now, srcId) {
    const pe = {}, ne = {}; for (const x of prev.e) pe[exKey(x)] = x; for (const x of now.e) ne[exKey(x)] = x;
    const added = now.e.filter(x => !pe[exKey(x)]), removed = prev.e.filter(x => !ne[exKey(x)]);
    const emit = (stat, from, to, ent, ended) => {
      const sid = ent ? (ent[3] || null) : (srcId || null), sc = sid ? getCard(state, sid) : null;
      const sname = ent ? (ent[4] || (sc ? cardName(sc) : null)) : (sc ? cardName(sc) : null);
      const hint = stat === 'might' ? /Might|\+\d|-\d/i : new RegExp(stat, 'i');
      let reason = ent ? ent[1] : (stat + ' changed');
      const ex = sc ? textExcerpt(defs[sc.defId], hint) : '';
      if (ex && sc && sc.id !== u.id) reason = ex; else if (ex && sc) reason = ex;
      if (ended) reason = 'Ended: ' + reason;
      EV(state, { type: 'statChange', player: u.controller, cardId: u.id, targetIds: [u.id], stat, from, to, delta: to - from, amount: to - from, sourceId: sid, sourceName: sname, reason, cardName: cardName(u) });
    };
    if (prev.m !== now.m) {
      const d = now.m - prev.m, mv = x => (typeof x[2] === 'number' ? x[2] : 0);
      const cands = added.filter(x => x[0] === 'might').map(x => ({ x, c: mv(x), ended: false })).concat(removed.filter(x => x[0] === 'might').map(x => ({ x, c: -mv(x), ended: true })));
      const dir = cands.filter(o => o.c * d > 0).sort((a, b) => Math.abs(b.c) - Math.abs(a.c))[0] || cands.sort((a, b) => Math.abs(b.c) - Math.abs(a.c))[0];
      emit('might', prev.m, now.m, dir ? dir.x : null, dir ? dir.ended : false);
    }
    const names = {}; for (const n in prev.k) names[n] = 1; for (const n in now.k) names[n] = 1;
    for (const n in names) {
      const a = prev.k[n] || 0, b = now.k[n] || 0; if (a === b) continue;
      const m = x => x[0] === 'keyword' && x[1].indexOf(n) >= 0;
      const ad = added.find(m), rm = removed.find(m);
      emit(n, a, b, b > a ? (ad || null) : (rm || null), b < a && !!rm);
    }
  }
  function zoneSync(state, srcId) { zoneSync0(state, srcId); statSync(state, srcId); }
  function zoneSync0(state, srcId) {
    if (state.simZ) return;
    ZSRC = srcId || null;
    const old = state.zmap, cur = buildZoneMap(state);
    state.zmap = cur;
    if (!old) return;
    for (const id in cur) {
      const to = cur[id], from = old[id] === undefined ? 'void' : old[id];
      if (from === to) continue;
      zoneEvent(state, id, from, to);
    }
    for (const id in old) if (cur[id] === undefined && old[id] !== 'void') zoneEvent(state, id, old[id], 'void');
  }
  function zoneEvent(state, id, from, to) {
    const c = getCard(state, id), owner = c ? c.owner : null;
    const ev = { type: 'zone', player: owner, cardId: id, from, to, reason: zoneReason(from, to), sourceId: ZSRC || curSrc(), targetIds: [id], cardName: null, defId: null };
    const visible = !c || isPubZone(from) || isPubZone(to) || /^bf[0-9]$/.test(from) || /^bf[0-9]$/.test(to);
    if (c) { ev.cardName = cardName(c); ev.defId = c.defId; }
    if (visible || from === 'void') EV(state, ev);
    else { EV(state, ev, { private: owner, pub: { type: 'zone', player: owner, cardId: id, from, to, reason: ev.reason, sourceId: null, targetIds: [id] } }); }
  }

  // ============================ 9. Aktionen, legalActions, Hauptschleife ============================
  function timingOk(state, p, d, fromHidden, card) {
    const has = k => card ? !!kwValue(state, card, k) : !!d.keywords[k];   // effektive Schluesselwoerter (verliehen/Mods), nicht nur aufgedruckte
    const invited = state.invited === p && !state.chain.length && !state.showdown && state.phase === 'main';   // 316.5.b.1: invited teammate may play spells, also without Action/Reaction
    if (invited) return d.type === 'spell';
    const neutral = !state.chain.length && !state.showdown && state.phase === 'main' && state.active === p;
    const sdOpen = !state.chain.length && !!state.showdown && state.showdown.stage === 'focus';
    const hg = card ? handGrant(state, p, card) : null;   // handGrants: 'Reaction' / 'Action' fuer Handkarten (Kai'Sa, Rebel; Jarvan IV)
    if (has('Reaction') || fromHidden || (card && d.type === 'gear' && hasQuickDraw(state, p, card)) || (hg && hg.Reaction)) return neutral || sdOpen || state.chain.length > 0;
    if (has('Action') || (hg && hg.Action)) return neutral || sdOpen;
    return neutral;
  }
  // Mindest-Zusatzkosten (Deflect) fuer die billigste legale Zielwahl; -1 wenn keine legale Zielwahl (oder Kostenwahl) existiert
  function minExtra(state, p, card, d, kind, hookDef, hookIndex, out, paid) {
    if (kind !== 'activate' && d.modes) {   // "Choose one": guenstigster spielbarer Modus
      let best = -1, bo = null;
      for (let i = 0; i < d.modes.length; i++) { const o = {}, r = minExtraSpecs(state, p, card, d, kind, hookDef, hookIndex, o, paid, specsFor(d, { _mode: [String(i)] }).concat(extraCostSpecs(state, p, card))); if (r >= 0 && (best < 0 || r < best)) { best = r; bo = o; } }
      if (out && bo) out.fx = bo.fx; return best;
    }
    return minExtraSpecs(state, p, card, d, kind, hookDef, hookIndex, out, paid, kind === 'activate' ? (abilityOf(hookDef, hookIndex).targets || []) : (d.targets || []).concat(extraCostSpecs(state, p, card)));
  }
  function minExtraSpecs(state, p, card, d, kind, hookDef, hookIndex, out, paid, specs) {
    if (!specs.length) return 0;
    const ctx = makeCtx(state, { controller: p, defId: hookDef || d.id, cardId: card.id, choices: {}, kind: kind === 'activate' ? 'ability' : 'spell', paid: !!paid });
    let total = 0; const best = {};
    for (const sp of specs) {
      if (sp.option) { if (sp.indep && sp.min >= 1 && !hiddenBfVals(ctx, sp, sp.cand(ctx)).length) return -1; continue; }   // option-Specs ohne indep haengen von frueheren Wahlen ab (siehe Machbarkeitspruefung unten)
      let cands = sp.cand(ctx); if (!sp.cost) cands = filterChoosable(state, p, cands, ctx, sp); if (cands.length < sp.min) return -1;
      if (sp.cost) {
        const n = (sp.reduce || sp.free) ? Math.min(sp.max, cands.length) : sp.min; let pick = cands;
        if (typeof sp.reduce === 'function') { const val = id => { const r = sp.reduce(getCard(state, id), state); return !r ? 0 : (typeof r === 'number' ? r : (r.energy || 0) + (r.power || 0)); }; pick = cands.slice().sort((a, b) => val(b) - val(a)); }
        if (n > 0) best[sp.key] = pick.slice(0, n); continue;
      }
      const ds = cands.map(id => deflectFor(state, id, p, card)).sort((a, b) => a - b);
      for (let i = 0; i < sp.min; i++) total += ds[i];
    }
    // abhaengige Ziele ("another friendly unit", "enemy unit with less Might than it"): es muss eine Wahlfolge existieren, bei der JEDES Ziel waehlbar ist (sonst ist der Zauber nicht spielbar, QA E-001)
    const tspecs = specs.filter(sp => !sp.cost);
    if (tspecs.length > 1 && tspecs.some((sp, i) => i > 0 && (sp.option || (sp._dep === undefined ? (sp._dep = /choices/.test(String(sp.cand))) : sp._dep)))) {
      const feasible = (i, ch) => {
        if (i >= tspecs.length) return true; const sp = tspecs[i];
        const fctx = makeCtx(state, { controller: p, defId: hookDef || d.id, cardId: card.id, choices: ch, kind: kind === 'activate' ? 'ability' : 'spell', paid: !!paid });
        const cands = filterChoosable(state, p, sp.cand(fctx), fctx, sp);
        if (cands.length < sp.min) return false; if (sp.min === 0) return feasible(i + 1, ch);
        if (sp.min > 1) return feasible(i + 1, Object.assign({}, ch, { [sp.key]: cands.slice(0, sp.min) }));
        return cands.some(id => feasible(i + 1, Object.assign({}, ch, { [sp.key]: [id] })));
      };
      if (!feasible(0, {})) return -1;
    }
    // out.fx: guenstigste legale Kostenwahl (free/reduce) - damit legalActions auch dann exakt ist, wenn nur MIT Kostenwahl bezahlbar
    if (out) out.fx = specEffects(specs, best, state);
    return total;
  }
  function unitDestinations(state, p, card, d) {
    const out = ['base'], anyBf = plMods(state, p, 'nextUnitAnyBf').length > 0;   // Spielermod nextUnitAnyBf (Last Caress): die naechste Einheit darf auf jedes Battlefield, auch aus Hidden
    if (card.zone === 'hidden') return anyBf ? state.battlefields.map(b => b.id) : (card.hiddenAt ? [card.hiddenAt] : []);
    if (anyBf) for (const b of state.battlefields) out.push(b.id);
    const aura = RB.Cards.flags.openAura ? sourceCards(state).some(src => src.controller === p && defs[src.defId].openAura && defs[src.defId].openAura(state, src, card)) : false;
    for (const b of state.battlefields) {
      if (b.controller === p) out.push(b.id);
      else if ((d.openBattlefield || aura) && b.controller === null && !b.units.some(u => u.controller !== p)) out.push(b.id);
      else if (d.playEnemyBf && b.units.some(u => foe(u.controller, p))) out.push(b.id);
    }
    if (d.extraDest) for (const to of (d.extraDest(state, p, card) || [])) if (out.indexOf(to) < 0 && getBf(state, to)) out.push(to);   // z.B. Rengar: Battlefield, das du angreifst
    if (RB.Cards.flags.playDestAura) for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.playDestAura && ctrlOfSource(state, src) === p) for (const to of (sd.playDestAura(state, src, p, card) || [])) if (out.indexOf(to) < 0 && getBf(state, to)) out.push(to); }   // Arachnoid Horror
    let res = out.filter((x, i) => out.indexOf(x) === i && !bfClosed(state, p, x));
    if (d.destOk) res = res.filter(to => d.destOk(state, p, card, to));                                                              // z.B. Perched Grimwyrm: nur ein in diesem Zug erobertes Battlefield
    if (RB.Cards.flags.playRestrict) res = res.filter(to => !sourceCards(state).some(src => foe(src.controller, p) && defs[src.defId].playRestrict && defs[src.defId].playRestrict(state, src, p, card, to)));
    if (RB.Cards.flags.playBlock) res = res.filter(to => !sourceCards(state).some(src => defs[src.defId].playBlock && defs[src.defId].playBlock(state, src, p, card, to)));   // gilt fuer alle Spieler (Rockfall Path)
    return res;
  }
  // [Show Off]: Kandidaten = Karten in der Hand (ausser der spielenden Karte selbst) und eigene Objekte auf dem Brett (Karten und Token), die zur Beschreibung passen
  function showOffMatch(state, o, spec) {
    const d = defs[o.defId], t = d.type === 'token' ? 'unit' : d.type;
    if (spec.noun === 'card') { if (t !== 'unit' && t !== 'spell' && t !== 'gear') return false; }
    else if (['unit', 'gear', 'spell'].indexOf(spec.noun) >= 0) { if (t !== spec.noun) return false; }
    else if (cardTags(state, o).indexOf(spec.noun) < 0 && !(d.name === spec.noun)) return false;
    if (spec.minEnergy && !((d.energy || 0) >= spec.minEnergy)) return false;
    if (spec.kw && !d.keywords[spec.kw] && !(isBoardZone(o.zone) && kwValue(state, o, spec.kw))) return false;
    return true;
  }
  function showOffCandidates(state, p, selfId, spec) {
    const pl = state.players[p], out = [];
    for (const c of pl.hand) if (c.id !== selfId && showOffMatch(state, c, spec)) out.push(c.id);
    for (const c of permanents(state)) if (c.controller === p && c.id !== selfId && !c.faceDown && showOffMatch(state, c, spec)) out.push(c.id);
    return out;
  }
  const showSnapshot = (state, o) => { const d = defs[o.defId]; return { id: o.id, defId: o.defId, type: d.type, energy: d.energy || 0, power: d.power || 0, might: isUnitCard(o) && isBoardZone(o.zone) ? getMight(state, o) : (d.might || 0), tags: cardTags(state, o) }; };
  // [Deploy]: "Play this only to a battlefield" - jedes Battlefield (gegnerisch besetzt, eigen oder unkontrolliert)
  function deployDestinations(state, p, card, d) {
    let res = state.battlefields.map(b => b.id);
    if (d.destOk) res = res.filter(to => d.destOk(state, p, card, to));
    if (RB.Cards.flags.playBlock) res = res.filter(to => !sourceCards(state).some(src => defs[src.defId].playBlock && defs[src.defId].playBlock(state, src, p, card, to)));
    return res;
  }
  // Verdeckte Karte darf nicht aufgedeckt werden (Noxus Saboteur)
  function hiddenBlocked(state, card) {
    if (!RB.Cards.flags.blocksReveal) return false;
    return sourceCards(state).some(src => foe(src.controller, card.owner) && isBoardZone(src.zone) && defs[src.defId].blocksReveal && defs[src.defId].blocksReveal(state, src, card.hiddenAt, card.owner));
  }
  // def.playGrants(state, src, card) -> ['Accelerate']: Schluesselwoerter fuer Karten, die NICHT aus der Hand gespielt werden (Rek'Sai, Breacher: Champion-Zone, Effekte)
  function grantsAccelerate(state, p, card) {
    if (defs[card.defId].type === 'unit' && plMods(state, p, 'grantAccelerate').length) return true;   // Spielermod grantAccelerate (next): die naechste Einheit hat Accelerate, auch aus der Hand (Firelights' Hideout)
    if (!RB.Cards.flags.playGrants || card.zone === 'hand') return false;
    return sourceCards(state).some(src => src.controller === p && defs[src.defId].playGrants && (defs[src.defId].playGrants(state, src, card) || []).indexOf('Accelerate') >= 0);
  }
  // def.altCost(state, p, card) -> {energy, power, any} | null: Alternativkosten dieser Karte (in der Hand oder, wenn die Karte so spielbar ist, im Trash)
  // Spielermod {type: 'grantFlow', cardId, until: 'endOfTurn'}: der Zauber im Trash hat [Flow] gleich seinen Kosten (Kennen, Storm of Shuriken)
  const grantedFlow = (state, p, card) => card.zone === 'trash' && defs[card.defId].type === 'spell' && plMods(state, p, 'grantFlow').some(m => m.cardId === card.id);
  function altCostOf(state, p, card) { const d = defs[card.defId];
    const own = d.altCost ? (r => r ? { energy: r.energy || 0, power: r.power || 0, any: r.any || 0, flow: !!r.flow } : null)(d.altCost(state, p, card)) : null;
    if (grantedFlow(state, p, card)) {   // verliehenes Flow = die Kosten der Karte (Kennen); hat sie eigenes Flow/Alternativkosten, gilt die guenstigere Option
      const g = { energy: d.energy || 0, power: d.power || 0, any: 0, flow: true };
      return (own && own.energy + own.power + own.any < g.energy + g.power + g.any) ? own : g;
    }
    return own; }
  // def.extraPlayAura(state, bfCard, p, card) -> {any: n} | null: Battlefield-Karte bietet jedem Spieler OPTIONALE Zusatzkosten, um diese Einheit genau dorthin zu spielen (Dragon Roost)
  function auraDests(state, p, card) {
    const out = []; if (!RB.Cards.flags.extraPlayAura || defs[card.defId].type !== 'unit') return out;
    for (const b of state.battlefields) { const sd = defs[b.card.defId]; if (!sd.extraPlayAura) continue; const r = sd.extraPlayAura(state, b.card, p, card); if (r) out.push({ to: b.id, any: r.any || 0 }); }
    return out;
  }
  function playOptions(state, p, card) {
    const d = defs[card.defId], out = [];
    if (d.type !== 'unit' && d.type !== 'spell' && d.type !== 'gear') return out;
    if (plMods(state, p, 'noPlay').some(m => !m.ctype || m.ctype === d.type)) return out;   // noPlay {ctype}: "can't play spells this turn" (Lilting Lullaby)
    const fromHidden = card.zone === 'hidden';
    const alt = (!fromHidden && (d.altCost || grantedFlow(state, p, card))) ? altCostOf(state, p, card) : null, fromTrash = card.zone === 'trash';   // Alternativkosten / Spielen aus dem Trash (Undying Legion, Jhin)
    if (RB.Cards.flags.playBlockCard && sourceCards(state).some(src => defs[src.defId].playBlockCard && defs[src.defId].playBlockCard(state, src, p, card))) return out;   // "opponents can't play spells with that name" (Fallen Feline)
    const tp = fromTrash && card.owner === p && !!RB.Cards.flags.trashPlay && sourceCards(state).some(src => defs[src.defId].trashPlay && defs[src.defId].trashPlay(state, src, p, card));   // "You may play cards from your trash" (Endless Riches)
    if (fromTrash && ((!alt && !tp) || card.owner !== p)) return out;
    if (fromHidden && (card.owner !== p || !(state.turn > card.hiddenTurn) || hiddenBlocked(state, card))) return out;
    // [Ambush]: darf als Reaction auf ein Battlefield gespielt werden, auf dem man bereits Einheiten hat (auch ein gegnerisch kontrolliertes / umkaempftes)
    const timingNormal = timingOk(state, p, d, fromHidden, card);
    const ambush = d.type === 'unit' && !fromHidden && !!kwValue(state, card, 'Ambush');
    const reactionOk = state.invited === p && !state.showdown && !state.chain.length ? false : !state.chain.length ? (!state.showdown ? (state.phase === 'main' && state.active === p) : state.showdown.stage === 'focus') : true;
    if (!timingNormal && !(ambush && reactionOk)) return out;
    const alts = alt ? (fromTrash ? (tp ? [false, true] : [true]) : [false, true]) : (tp ? [false] : [false]);
    const accs = ((kwValue(state, card, 'Accelerate') || grantsAccelerate(state, p, card)) && d.type === 'unit') ? [false, true] : [false];
    const exts = (extraCostOf(state, p, card)) ? [false, true] : [false];
    const deploy = d.type === 'gear' && !!d.keywords.Deploy;
    let dests = d.type === 'unit' ? unitDestinations(state, p, card, d) : deploy ? deployDestinations(state, p, card, d) : null;
    if (ambush) {
      const amb = state.battlefields.filter(b => b.units.some(u => u.controller === p)).map(b => b.id).filter(id => !bfClosed(state, p, id) && !(RB.Cards.flags.playBlock && sourceCards(state).some(src => defs[src.defId].playBlock && defs[src.defId].playBlock(state, src, p, card, id))));
      dests = timingNormal ? dests.concat(amb.filter(id => dests.indexOf(id) < 0)) : amb;
    }
    for (const al of alts) for (const acc of accs) for (const ext of exts) {
      const mo = {}; const ex = minExtra(state, p, card, d, undefined, undefined, undefined, mo, ext); if (ex < 0) continue;
      const fx = mo.fx || { reduceEnergy: 0, reducePower: 0, free: false };
      const costTo = to => { const c0 = costOf(state, p, card, { to: to || null, alt: al ? alt : null, accelerate: acc, extra: ext, hidden: fromHidden, ignoreEnergy: fx.free, ignorePower: fx.free, reduceEnergy: fx.reduceEnergy, reducePower: fx.reducePower }); c0.any += ex; return c0; };   // Kosten je Spielort (Hunters' Circle: o.to)
      const cost = costTo(null);
      const ok0 = canPay(state, p, cost, payKind(card));
      const base = { type: 'play', cardId: card.id, accelerate: acc }; if (ext) base.extra = true; if (al) base.alt = true;
      if (d.type === 'unit' || deploy) { for (const to of dests) if (canPay(state, p, costTo(to), payKind(card))) out.push(Object.assign({ to }, base)); } else if (ok0) out.push(base);
      if (d.type === 'unit' && !fromHidden) for (const au of auraDests(state, p, card)) {   // Dragon Roost: [A][A] mehr, dann genau dorthin
        const c2 = Object.assign({}, costTo(au.to), { any: costTo(au.to).any + au.any }); if (!canPay(state, p, c2, payKind(card))) continue;
        out.push(Object.assign({ to: au.to, aura: true }, base));
      }
    }
    return out;
  }
  function playActions(state, p) {
    const pl = state.players[p], out = [];
    for (const c of pl.hand) for (const a of playOptions(state, p, c)) out.push(a);
    if (pl.championZone) for (const a of playOptions(state, p, pl.championZone)) out.push(a);
    for (const b of state.battlefields) for (const h of (b.hidden || [])) if (h.owner === p) for (const a of playOptions(state, p, h)) out.push(a);
    const trashAll = !!RB.Cards.flags.trashPlay && sourceCards(state).some(src => defs[src.defId].trashPlay && src.controller === p);
    for (const c of pl.banished) if (c.playUntil && c.playUntil.player === p) for (const a of playOptions(state, p, c)) out.push(a);   // "Banish the top card ... until your next Ending Phase, you may play that card"
    for (const c of pl.trash) if (trashAll || defs[c.defId].altCost || grantedFlow(state, p, c)) for (const a of playOptions(state, p, c)) out.push(a);   // Karten, die aus dem Trash gespielt werden duerfen (Alternativkosten, Flow, Endless Riches)
    return out;
  }
  // --- Hide (Hidden): verdeckt an ein kontrolliertes Battlefield legen ---
  function hideCosts(state, p, card) {
    const out = [], free = plMods(state, p, 'hideFree').length > 0;
    if (free) return [{ energy: 0, power: 0, domains: [], any: 0 }];
    const lg = state.players[p].legend, ld = defs[lg.defId];
    if (ld.hideCost) { const c = ld.hideCost(state, p, card); if (c) out.push(Object.assign({ energy: 0, power: 0, domains: [], any: 0 }, c)); }
    out.push({ energy: 0, power: 0, domains: [], any: 1 });
    return out;
  }
  function hideActions(state, p) {
    const out = [];
    if (!(!state.chain.length && !state.showdown && state.phase === 'main' && state.active === p)) return out;
    if (plMods(state, p, 'noHide').length) return out;
    const pl = state.players[p];
    for (const c of pl.hand.concat(pl.championZone ? [pl.championZone] : [])) {   // Hide geht auch direkt aus der Champion Zone (Regel 811.1.b)
      if (!kwValue(state, c, 'Hidden')) continue;
      if (!hideCosts(state, p, c).some(k => canPay(state, p, k, false))) continue;
      for (const b of state.battlefields) {
        if (b.controller !== p) continue;
        let cap = 1; for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.extraHide) cap += sd.extraHide(state, src, b, p) || 0; }
        if (hiddenCount(state, b.id, p) < cap) out.push({ type: 'hide', cardId: c.id, bf: b.id });
      }
    }
    return out;
  }
  function doHide(state, p, a) {
    const ok = hideActions(state, p).find(x => x.cardId === a.cardId && x.bf === a.bf); if (!ok) return 'This card cannot be hidden there.';
    const card = getCard(state, a.cardId), b = getBf(state, a.bf);
    const cost = hideCosts(state, p, card).find(k => canPay(state, p, k, false));
    state.decision = null; const paid = pay(state, p, cost, false);
    detach(state, card); card.zone = 'hidden'; card.hiddenAt = b.id; card.hiddenTurn = state.turn; card.faceDown = true; card.controller = p;
    (b.hidden = b.hidden || []).push(card);
    EV(state, { type: 'hide', player: p, to: b.id, cardName: bfName(state, b.id) });   // playinfo: oeffentlich nur der Ort, nie die Karte
    L(state, p, pn(state, p) + ' puts ' + cardName(card) + ' hidden at ' + bfName(state, b.id) + ' - paid: ' + paid + '.', { kind: 'play', private: p, publicText: pn(state, p) + ' hides a card at ' + bfName(state, b.id) + '.' });
    fire(state, { type: 'hide', player: p, cardId: card.id, bf: b.id });
    return null;
  }
  function canMoveUnit(state, p, u, to) {
    if (!u || u.controller !== p || u.exhausted || !isUnitCard(u)) return false;
    if (u.mods.some(m => m.cantMove)) return false;   // "they can't move it this turn" (Vex, Apathetic)
    if (!isBoardZone(u.zone) || u.zone === to) return false;
    if (to === 'base') return isBfId(u.zone) && !blocksMoveToBase(state, u);
    if (!isBfId(to) || bfClosed(state, p, to)) return false;
    if (u.zone === 'base') return true;
    if (getBf(state, to) && defs[getBf(state, to).card.defId].moveHereFromAnywhere) return true;   // Baron Pit: "Units can move here from anywhere"
    return !!kwValue(state, u, 'Ganking');
  }
  function moveActions(state, p) {
    const out = [];
    for (const u of unitsOnBoard(state)) {
      if (u.controller !== p || u.exhausted) continue;
      for (const to of ['base'].concat(state.battlefields.map(b => b.id))) if (canMoveUnit(state, p, u, to) && (() => { const mc = moveExtraCost(state, p, [u.id], to); return !mc || canPay(state, p, mc, false); })()) out.push({ type: 'move', unitIds: [u.id], to });
    }
    return out;
  }
  // --- Aktivierte Faehigkeiten ---
  function abilityTimingOk(state, p, ab) {
    if (ab.mana) return true;
    if (state.invited === p && !state.chain.length && !state.showdown && state.phase === 'main') return true;
    const neutral = !state.chain.length && !state.showdown && state.phase === 'main' && state.active === p;
    const sdOpen = !state.chain.length && !!state.showdown && state.showdown.stage === 'focus';
    if (ab.timing === 'reaction') return neutral || sdOpen || state.chain.length > 0;
    if (ab.timing === 'main') return neutral;   // keine Schluesselwoerter: nur im eigenen Zug in der Main Phase bei leerer Kette und ohne Showdown
    return neutral || sdOpen;                    // 'action' (und verliehene Faehigkeiten ohne Angabe)
  }
  function canActivate(state, p, host, a) {
    const ab = a.ab, cost = ab.cost || {};
    if (!abilityTimingOk(state, p, ab)) return false;
    if (cost.exhaust && host.exhausted) return false;
    if (cost.spendBuff && !host.buffed) return false;
    if (cost.disempower && !isEmpowered(host)) return false;
    if (ab.oncePerTurn && turnFlag(state, 'act:' + host.id + ':' + a.idx)) return false;
    if (cost.recycleTrash && state.players[p].trash.length < cost.recycleTrash) return false;
    if (cost.discard && state.players[p].hand.length < cost.discard) return false;
    if (ab.condition) { const ctx = makeCtx(state, { controller: p, defId: a.defId, cardId: host.id, kind: 'ability' }); if (!ab.condition(ctx)) return false; }
    const ex = minExtra(state, p, host, defs[a.defId], 'activate', a.defId, a.hookIdx); if (ex < 0) return false;
    const pc = abilityPay(ab); pc.any += ex; if (ab.costDyn) { const r = ab.costDyn(state, host); if (r) pc.energy = Math.max(0, pc.energy + (r.energy || 0)); }
    abilityAura(state, p, host, ab, pc);
    if (ab.costMod) { const sp = (ab.targets || []).find(s => !s.cost); if (sp) { const cands = sp.cand(makeCtx(state, { controller: p, defId: a.defId, cardId: host.id, choices: {}, kind: 'ability' })); let best = pc.energy; for (const id of cands) { const q = Object.assign({}, pc); abilityCostMod(state, host, ab, q, { [sp.key]: [id] }); if (q.energy < best) best = q.energy; } pc.energy = best; } }   // bestmoegliche Zielwahl (Kosten werden nach der Zielwahl bestimmt)
    // eigene Mana-Quelle nicht zur Bezahlung der eigenen Faehigkeit verwenden
    if ((pc.energy || pc.any || pc.power || pc.xp) && !canPay(state, p, pc, abilityKind(host))) return false;
    return true;
  }
  function activateActions(state, p) {
    const out = [];
    for (const host of abilityHost(state, p)) for (const a of abilitiesOf(state, host)) if (canActivate(state, p, host, a)) out.push({ type: 'activate', cardId: host.id, ability: a.idx });
    return out;
  }
  const isManaActivation = (state, a) => { const c = getCard(state, a.cardId); if (!c) return false; const x = abilitiesOf(state, c)[a.ability]; return !!(x && x.ab.mana); };
  // Runen selbst nutzen (Floating Mana, Core Rules 163/166: "[T]: Add [1]" und "Recycle this: Add [C]" sind Reaction-Faehigkeiten, die nicht auf die Kette gehen):
  // tapRune {runeId}: bereite Rune erschoepfen -> +1 Energie im Pool; recycleRune {runeId}: Rune recyceln -> +1 Power ihrer Domaene im Pool.
  // Der Pool verfaellt nach der Draw-Phase und am Zugende (resetPool).
  function runeActions(state, p) {
    const out = [], pl = state.players[p];
    for (const r of pl.runes) { if (!r.exhausted) out.push({ type: 'tapRune', runeId: r.id }); out.push({ type: 'recycleRune', runeId: r.id }); }
    return out;
  }
  function doRuneMana(state, p, a) {
    const pl = state.players[p], r = pl.runes.find(x => x.id === a.runeId); if (!r) return 'That rune is not available.';
    const dom = runeDomain(r), nm = pn(state, p);
    if (a.type === 'tapRune') {
      if (r.exhausted) return 'Only a ready Rune can be exhausted for Energy.';
      r.exhausted = true; pl.pool.energy += 1;
      L(state, p, nm + ' exhausts a ' + dom + ' Rune: +1 Energy (pool).', { kind: 'cost' });
      EV(state, { type: 'runeMana', player: p, sourceId: r.id, targetIds: [r.id], mode: 'exhaust', energy: 1, power: 0, domain: dom, amount: 1, cardName: cardName(r) });
      return null;
    }
    detach(state, r); resetCard(r); r.zone = 'runeDeck'; pl.runeDeck.push(r);
    pl.pool.power[dom] = (pl.pool.power[dom] || 0) + 1;
    L(state, p, nm + ' recycles a ' + dom + ' Rune: +1 ' + dom + ' Power (pool).', { kind: 'cost' });
    EV(state, { type: 'runeMana', player: p, sourceId: r.id, targetIds: [r.id], mode: 'recycle', energy: 0, power: 1, domain: dom, amount: 1, cardName: cardName(r) });
    fire(state, { type: 'runeRecycled', player: p, cardId: r.id, cost: true });
    return null;
  }
  // ---- Trigger-Reihenfolge: eigene gleichzeitig ausgeloeste Trigger duerfen umsortiert werden, solange die Gruppe oben auf der Kette liegt,
  // nichts davon aufgeloest wurde und kein anderes Element darueber liegt. Rueckgabe: ids in Aufloesungsreihenfolge (oberstes zuerst) oder null.
  function reorderIds(state, p, pre) {   // pre: vor dem Setzen der Entscheidung (makePriority)
    if ((!pre && !state.decision) || state.phase === 'gameover' || state.pendingTriggers.length || state.tasks.length || !state.chain.length) return null;
    const top = state.chain[state.chain.length - 1]; if (top.kind !== 'trigger' || !top.grp) return null;
    const ids = []; for (let i = state.chain.length - 1; i >= 0; i--) { const it = state.chain[i]; if (it.grp !== top.grp) break; if (it.grpLocked) return null; if (it.controller === p) ids.push(it.id); }
    if (ids.length < 2) return null;
    if (pre) { const key = id => { const it = state.chain.find(x => x.id === id); return JSON.stringify([it.defId, it.abilityIndex, it.text, it.targets, it.choices, it.delayed || null]); }; const k0 = key(ids[0]); if (ids.every(id => key(id) === k0)) return null; }   // identische Kopien: Reihenfolge egal, Auto-Pass wie bisher
    return ids;
  }
  function reorderInfo(state, me) {
    for (let k = 0; k < state.players.length; k++) { const q = (me + k) % state.players.length, ids = reorderIds(state, q); if (ids) return { player: q, ids }; }
    return null;
  }
  function reorderActions(state, p) { const ids = reorderIds(state, p); return ids ? [{ type: 'reorder', order: ids.slice().reverse() }] : []; }   // Vorlage: aktuelle Reihenfolge umgekehrt; jede Permutation der ids ist erlaubt
  function doReorder(state, p, a) {
    const ids = reorderIds(state, p); if (!ids) return 'There is nothing of yours to reorder now.';
    if (!Array.isArray(a.order) || a.order.length !== ids.length || new Set(a.order).size !== ids.length || !a.order.every(id => ids.indexOf(id) >= 0)) return 'Invalid order: list each of your simultaneous abilities exactly once.';
    const slots = []; state.chain.forEach((it, i) => { if (ids.indexOf(it.id) >= 0) slots.push(i); });   // Positionen aufsteigend (unten -> oben)
    const byId = {}; for (const it of state.chain) byId[it.id] = it;
    const bottomUp = a.order.slice().reverse();   // order = Aufloesungsreihenfolge (oberstes zuerst)
    slots.forEach((pos, k) => { state.chain[pos] = byId[bottomUp[k]]; });
    L(state, p, pn(state, p) + ' puts the simultaneous abilities in a new order.', { kind: 'trigger' });
    return null;
  }
  function legalFor(state, p, kind, d) {
    switch (kind) {
      case 'mulligan': return d.min === 0 ? [{ type: 'choose', ids: [] }] : [];
      case 'targets': { const o = []; if (d.min === 0) o.push({ type: 'choose', ids: [] }); if (d.canCancel) o.push({ type: 'cancel' }); return o; }
      case 'option': { const o = d.options.map((_, i) => ({ type: 'option', index: i })); if (d.canCancel) o.push({ type: 'cancel' }); return o; }
      case 'assign': return [{ type: 'assign', map: Object.assign({}, d.suggested) }];
      case 'pay': return [{ type: 'pay', auto: true }, { type: 'cancel' }];
      case 'main': return playActions(state, p).concat(moveActions(state, p), hideActions(state, p), activateActions(state, p), runeActions(state, p), isTeam(state) && !state.inviteUsed ? [{ type: 'invite' }] : [], [{ type: 'endTurn' }, { type: 'concede' }]);
      case 'priority': return playActions(state, p).concat(activateActions(state, p), runeActions(state, p), reorderActions(state, p), [{ type: 'pass' }, { type: 'concede' }]);
    }
    return [];
  }
  function legalActions(state, p) {
    const d = state.decision;
    if (d && d.player !== p && state.phase !== 'gameover') return reorderActions(state, p);   // Reorder darf auch der Spieler ohne Prioritaet (Gruppenbesitzer)
    if (!d || d.player !== p || state.phase === 'gameover') return [];
    return legalFor(state, p, d.kind, d);
  }
  function canPayHand(state, p, card) { return playOptions(state, p, card).length > 0; }
  const canAffordPublic = (state, p, cost) => canPay(state, p, Object.assign({ power: 0, domains: [], any: 0 }, cost), !!(cost && cost.spell));

  // --- Spielen ---
  // Zielwahl beim Spielen: Zauber immer; Einheiten/Gear nur fuer Kostenwahlen (cost-Specs)
  function hasPlaySpecs(d) { return !!(d.xPower && d.type === 'spell') || !!(d.modes && d.type === 'spell') || !!(d.targets && d.targets.length && (d.type === 'spell' || d.targets.some(sp => sp.cost))); }
  function beginPlay(state, p, card, a) {
    const d = defs[card.defId];
    const sel = { kind: 'play', hookKind: 'spell', hookIndex: 0, player: p, defId: d.id, cardId: card.id, accelerate: !!a.accelerate, extra: !!a.extra, hidden: card.zone === 'hidden', to: a.to || null, idx: 0, chosen: {}, ev: null, alt: a.alt ? altCostOf(state, p, card) : null };
    if (a.aura) { const au = auraDests(state, p, card).find(x => x.to === a.to); if (au) sel.auraAny = au.any; }
    if (card.zone === 'hidden') sel.to = d.type === 'unit' ? (plMods(state, p, 'nextUnitAnyBf').length && a.to ? a.to : card.hiddenAt) : null;
    if (hasPlaySpecs(d) || extraCostSpecs(state, p, card).length) startSelection(state, sel); else finalizePlay(state, sel);
  }
  // Karte durch einen Effekt spielen (aus Trash/Verbannung/Deck/Hand): o = {to, ignoreEnergy, ignorePower, reduceEnergy, reducePower, ready}. Gibt false zurueck, wenn nicht spielbar.
  // Regel 355.2 / 420.3.b: nennt ein Effekt keinen Ort, gelten beim Spielen die normalen gueltigen Orte: Basis, eigene Battlefields und was die Karte selbst erlaubt
  // ([Ambush] 822.1.c, "open/occupied enemy battlefield", Auren). o.alsoTo: zusaetzlich erlaubter Ort ("you may play it here"); o.only: Text schraenkt auf diese Orte ein.
  function effectDestinations(state, p, card, d, o) {
    const open = id => !bfClosed(state, p, id) && !(RB.Cards.flags.playBlock && sourceCards(state).some(src => defs[src.defId].playBlock && defs[src.defId].playBlock(state, src, p, card, id)));
    let res = d.type === 'unit' ? unitDestinations(state, p, card, d) : deployDestinations(state, p, card, d);
    if (d.type === 'unit' && kwValue(state, card, 'Ambush')) for (const b of state.battlefields) if (res.indexOf(b.id) < 0 && b.units.some(u => u.controller === p) && open(b.id)) res.push(b.id);
    for (const a of auraDests(state, p, card)) if (res.indexOf(a.to) < 0 && open(a.to)) res.push(a.to);
    if (o.alsoTo && isBfId(o.alsoTo) && res.indexOf(o.alsoTo) < 0 && open(o.alsoTo)) res.push(o.alsoTo);
    if (o.only) res = res.filter(x => o.only.indexOf(x) >= 0);
    // Reihenfolge = Vorschlag: zuerst ein laufender Kampf / Showdown, dann Battlefields, dann die Basis
    const rank = id => id === 'base' ? 2 : ((state.showdown && state.showdown.bf === id) || getBf(state, id).contested ? 0 : 1);
    return res.sort((a, b) => rank(a) - rank(b));
  }
  function playCheck(state, p, card, o) {
    const d0 = defs[card.defId];
    if (!o.to && card.zone !== 'hidden' && (d0.type === 'unit' || (d0.type === 'gear' && d0.keywords.Deploy))) {   // kein Ort vorgegeben: Spieler waehlt (Auswahl '_to')
      const basic = unitOrGear => effectDestinations(state, p, card, unitOrGear, o);
      const ok = [], aura = {};
      for (const to of basic(d0)) {
        const normal = d0.type !== 'unit' || unitDestinations(state, p, card, d0).indexOf(to) >= 0 || kwValue(state, card, 'Ambush') || to === o.alsoTo;
        const au = !normal && auraDests(state, p, card).find(x => x.to === to);
        if (playCheck(state, p, card, Object.assign({}, o, { to, auraAny: au ? au.any : 0 }))) { ok.push(to); if (au) aura[to] = au.any; }
      }
      if (!ok.length) return null;
      const sel = playCheck(state, p, card, Object.assign({}, o, { to: ok[0], auraAny: aura[ok[0]] || 0 }));
      sel.dests = ok; sel.destAura = aura; return sel;
    }
    const d = defs[card.defId]; if (d.type !== 'unit' && d.type !== 'spell' && d.type !== 'gear') return null;
    if (RB.Cards.flags.playBlockCard && sourceCards(state).some(src => defs[src.defId].playBlockCard && defs[src.defId].playBlockCard(state, src, p, card))) return null;
    const sel = { kind: 'play', hookKind: 'spell', hookIndex: 0, player: p, defId: d.id, cardId: card.id, accelerate: !!o.accelerate && d.type === 'unit', extra: !!o.extra, hidden: false, to: d.type === 'unit' ? (o.to || 'base') : (d.type === 'gear' && d.keywords.Deploy ? (o.to || null) : null), idx: 0, chosen: {}, ev: null,
      alt: o.altCost || null, auraAny: o.auraAny || 0, effect: true, recycleAfter: !!o.recycleAfter, ignoreEnergy: !!o.ignoreEnergy, ignorePower: !!o.ignorePower, reduceEnergy: o.reduceEnergy || 0, reducePower: o.reducePower || 0, ready: !!o.ready, fromZone: card.zone };
    if (d.type === 'unit' && sel.to !== 'base' && !isBfId(sel.to)) return null;
    if (d.type === 'gear' && d.keywords.Deploy && !(isBfId(sel.to) && deployDestinations(state, p, card, d).indexOf(sel.to) >= 0)) return null;
    const out = {}; const ex = minExtra(state, p, card, d, undefined, undefined, undefined, out, !!o.extra); if (ex < 0) return null;
    const po = playOpts(state, sel, {}), fx = out.fx || { reduceEnergy: 0, reducePower: 0, free: false };
    const cost = costOf(state, p, card, Object.assign(po, { ignoreEnergy: po.ignoreEnergy || fx.free, ignorePower: po.ignorePower || fx.free, reduceEnergy: po.reduceEnergy + fx.reduceEnergy, reducePower: po.reducePower + fx.reducePower })); cost.any += ex + (sel.auraAny || 0);
    if (!canPay(state, p, cost, payKind(card))) return null;
    return sel;
  }
  function playCardEffect(state, p, card, o) {
    // Optionale Spielentscheidungen wie aus der Hand: [Accelerate] (eigenes oder verliehenes, Rek'Sai) und Zusatzkosten/[Repeat] darf der Spieler auch bei Effekt-Spielen bezahlen
    const d0 = defs[card.defId];
    if (d0.type === 'unit' && o.accelerate === undefined && (kwValue(state, card, 'Accelerate') || grantsAccelerate(state, p, card)) && playCheck(state, p, card, Object.assign({}, o, { accelerate: true }))) {
      const a = askRetry(state, { key: 'acc' + card.id, player: p, prompt: d0.name + ': Pay Accelerate (enter ready)?', options: ['Yes', 'No'] });
      o = Object.assign({}, o, { accelerate: a === 0 });
    }
    if (!o.extra && o.extraAsk !== false && extraCostOf(state, p, card) && playCheck(state, p, card, Object.assign({}, o, { extra: true }))) {
      const a = askRetry(state, { key: 'ext' + card.id, player: p, prompt: d0.name + ': Pay the additional cost' + (d0.type === 'spell' ? ' (Repeat)' : '') + '?', options: ['Yes', 'No'] });
      if (a === 0) o = Object.assign({}, o, { extra: true });
    }
    const sel = playCheck(state, p, card, o); if (!sel) return false;
    const d = defs[card.defId];
    if (hasPlaySpecs(d) || extraCostSpecs(state, p, card).length || (sel.dests && sel.dests.length > 1)) startSelection(state, sel); else finalizePlay(state, sel);
    return true;
  }
  // "Wenn du ... waehlst": Ereignis 'chosen' je gewaehlter Einheit/Gear (by: 'spell' | 'ability'; src/srcType: Quelle). Tokens/Gear mit ctype.
  function fireChosen(state, p, ids, by, host) {
    // Zaehler "in diesem Zug gewaehlt" (E.chosenThisTurn): je Wahlvorgang (Zauber/Faehigkeit) einmal, getrennt nach Gegner-/eigenen Zielen und Quelle (Zauber, Einheiten-Faehigkeit, sonstige)
    { const cs = ids.map(id => getCard(state, id)).filter(t => t && isBoardZone(t.zone) && (isUnitCard(t) || isGearCard(t)));
      const srcKind = by === 'spell' ? 'spell' : (host && isUnitCard(host) ? 'unit ability' : 'other');
      const add = (k) => { state.turnFlags = state.turnFlags || {}; state.turnFlags[k] = (state.turnFlags[k] || 0) + 1; };
      if (cs.some(t => foe(t.controller, p))) { add('chosen:' + p + ':enemy:' + srcKind); add('chosen:' + p + ':enemy:any'); }
      if (cs.some(t => t.controller === p)) { add('chosen:' + p + ':own:' + srcKind); add('chosen:' + p + ':own:any'); } }
    for (const id of ids) {
      const t = getCard(state, id); if (!t || !isBoardZone(t.zone) || !(isUnitCard(t) || isGearCard(t))) continue;
      fire(state, { type: 'chosen', player: p, cardId: t.id, targetCtrl: t.controller, bf: t.zone, by, ctype: defs[t.defId].type, src: host ? host.id : null, srcType: host ? defs[host.defId].type : null });
    }
  }
  // Wendet die Kosten-Aktionen der gewaehlten Objekte an (exhaust, kill, discard, recycle, spendBuff, banish)
  function applyCostSpecs(state, p, specs, chosen) {
    for (const sp of specs) {
      if (!sp.cost) continue;
      for (const id of (chosen[sp.key] || [])) {
        const u = getCard(state, id); if (!u) continue;
        switch (sp.costAction || 'exhaust') {
          case 'exhaust': exhaustCard(state, u); break;
          case 'kill': killUnit(state, u); break;
          case 'discard': discard(state, p, id); break;
          case 'recycle': recycleCard(state, u); break;
          case 'spendBuff': spendBuff(state, u); break;
          case 'banish': banish(state, u); break;
          case 'show': L(state, p, pn(state, p) + ' shows ' + cardName(u) + ' (Show Off).', { kind: 'effect' }); break;
          case 'returnToHand': returnToHand(state, u); break;
        }
      }
    }
  }
  function finalizePlay(state, sel) {
    const p = sel.player, card = getCard(state, sel.cardId), d = defs[card.defId], pl = state.players[p];
    if (sel.dests && sel.chosen._to && sel.chosen._to.length) { sel.to = sel.chosen._to[0]; sel.auraAny = sel.destAura[sel.to] || 0; }
    const isSpell = d.type === 'spell';
    if (card.link) delete card.link;   // Gear: Merkliste verbannter Einheiten (The Zero Drive) gilt nur fuer die vorige Verwendung
    const flowPlay = isSpell && card.zone === 'trash' && !!(sel.alt && sel.alt.flow);   // [Flow]: aus dem Trash gespielt -> danach verbannt statt Trash
    const cost = costOf(state, p, card, playOpts(state, sel));
    const allSpecs = specsFor(d, sel.chosen).concat(extraCostSpecs(state, p, card));
    let extra = 0; for (const sp of allSpecs) if (!sp.cost) for (const id of (sel.chosen[sp.key] || [])) extra += deflectFor(state, id, p, card);
    cost.any += extra;
    if (!sel.effect && manualPayNeeded(state, p, cost, payKind(card))) { askPay(state, p, cost, payKind(card), { t: 'pay', what: 'play', sel }, d.name + ' - play'); return; }   // manualPay: Spieler waehlt die Runen
    for (const id of (cost.once || [])) setTurnFlag(state, 'costOnce:' + id);   // costAura {oncePerTurn: true} verbraucht (Orianna, Mechanical Marvel)
    { const pd = playDiscountFor(state, p, card); if (pd) consumePlMod(state, p, pd); }   // einmalige Spielerlaubnis (Jayce) verbraucht
    const paid = pay(state, p, cost, payKind(card));
    const howPaid = LAST_PAY, howExtra = howCosts(state, allSpecs, sel.chosen);   // playinfo
    if (isSpell && (cost.energy || 0) > ((state.turnFlags && state.turnFlags['spellSpent:' + p]) || 0)) setTurnFlag(state, 'spellSpent:' + p, cost.energy);   // teuerster Zauber dieses Zuges (E.spentOnSpellThisTurn)
    applyCostSpecs(state, p, allSpecs, sel.chosen);
    let bonus = 0;
    if (isSpell) for (const m of plMods(state, p, 'bonusDamageNext').slice()) { bonus += m.n; consumePlMod(state, p, m); }
    if (isSpell) for (const m of plMods(state, p, 'spellDiscount').slice()) if (m.next) consumePlMod(state, p, m);
    for (const m of plMods(state, p, 'nextCardDiscount').slice()) consumePlMod(state, p, m);
    const fromHidden = card.zone === 'hidden', hiddenAt = fromHidden ? card.hiddenAt : null, qd = d.type === 'gear' && hasQuickDraw(state, p, card);
    const rbc = isSpell && d.repeatByCost && (sel.chosen[d.repeatByCost] || []).length > 0;   // [Repeat] mit Kostenwahl ("Repeat - Discard 1"): Kostenwahl getroffen = Repeat bezahlt
    const repeatNow = isSpell && ((!!sel.extra && (d.repeat || repeatGranted(state, p, card))) || !!rbc);
    if (isSpell) for (const m of plMods(state, p, 'grantRepeat').slice()) consumePlMod(state, p, m);   // Temporal Portal: der naechste Zauber
    L(state, p, pn(state, p) + ' plays ' + d.name + (sel.to ? ' (' + (sel.to === 'base' ? 'Base' : bfName(state, sel.to)) + ')' : '') + (fromHidden ? ' from Hidden' : '') + (flowPlay ? ' via Flow from the trash' : '') + ' - paid: ' + paid + '.', { kind: 'play' });
    const from = card.zone;
    detach(state, card); card.faceDown = false; delete card.playUntil; if (fromHidden) { card.hiddenAt = null; TAINT = true; }
    pl.playedThisTurn += 1;
    if (isBfId(sel.to) && (d.type === 'unit' || d.type === 'gear')) { const k1 = 'playedBf:' + p, k2 = k1 + ':' + sel.to; setTurnFlag(state, k1, (turnFlag(state, k1) || 0) + 1); setTurnFlag(state, k2, (turnFlag(state, k2) || 0) + 1); }   // Zaehler "Einheit/Gear an ein (dieses) Battlefield gespielt" (E.playedToBf; Hold 'Em, Hunters' Circle)
    { const pb = pl.playedBy = pl.playedBy || { unit: 0, spell: 0, gear: 0, equipment: 0, token: 0 }; pb[d.type] = (pb[d.type] || 0) + 1; if (d.alsoGear && d.type !== 'gear') pb.gear = (pb.gear || 0) + 1; if (isEquipment(card)) pb.equipment++; }
    const legion = pl.playedThisTurn >= 2;
    const costs = {}; for (const sp of allSpecs) if (sp.cost) costs[sp.key] = (sel.chosen[sp.key] || []).slice();   // gewaehlte Kostenobjekte (ev.costs)
    const show = (sel.chosen.show || []).map(id => getCard(state, id)).filter(Boolean).map(o => showSnapshot(state, o));   // [Show Off]: Werte zum Zeitpunkt des Zeigens (festgehalten)
    if (show.length) { sel.chosen._show = show; card.showed = show;
      const shownHand = (sel.chosen.show || []).map(id => getCard(state, id)).filter(o => o && (o.zone === 'hand' || o.zone === 'hidden' || o.zone === 'championZone'));
      if (shownHand.length) announceReveal(state, p, shownHand, 'hand'); }   // [Show Off] "reveal a card from hand": fuer BEIDE Spieler sichtbar (reveal-Ereignis + Log)
    const pev = { type: 'played', player: p, cardId: card.id, ctype: d.type, n: pl.playedThisTurn, energyCost: d.energy || 0, powerCost: d.power || 0, legion, fromHidden, from, turnPlayer: state.active, extra: !!sel.extra, costs, show };
    const howEv = EV(state, { type: 'play', player: p, sourceId: card.id, targetIds: [], from, to: d.type === 'spell' ? 'chain' : (d.type === 'gear' && !(d.keywords.Deploy && isBfId(sel.to)) ? 'base' : sel.to), cardName: d.name, ctype: d.type, origin: PLAY_ZONE_ORIGIN[from] || 'hand', originId: card.id, triggerKind: 'play' });
    if (d.type === 'unit' && d.asPlay) { const r = d.asPlay(state, p, card, sel.to); if (r && r.to) sel.to = r.to; }   // "As you play me ..." (Baron Nashor: Zielort aendern)
    if (d.type === 'unit') {
      card.zone = sel.to; card.controller = p; card.playedTurn = state.turn;
      card.exhausted = !entersReady(state, p, card, sel.accelerate || sel.ready || (d.readyIfExtra && sel.extra));
      consumeEnterReady(state, p);
      if (state.phase === 'beginning') card.beginTurn = state.turn;   // Temporary-Karten, die waehrend der Beginning Phase gespielt werden, sterben erst in der naechsten
      { const eb = plMods(state, p, 'enterBuff').find(x => x.next); if (eb) { consumePlMod(state, p, eb); card.pendingBuff = true; } }   // Nami: "ready it and Buff it" (Buff nach dem Platzieren)
      if (bfClosed(state, p, sel.to)) { L(state, p, cardName(card) + ' cannot be played to ' + bfName(state, sel.to) + ' and is played to base instead.', { kind: 'effect' }); sel.to = 'base'; card.zone = 'base'; }   // CR 464.2.a
      if (sel.to === 'base') pl.base.push(card); else getBf(state, sel.to).units.push(card);
      const sdOn = state.showdown && state.showdown.bf === sel.to;   // in einen laufenden Showdown dieses Battlefields gespielt (Reaction/Ambush): schliesst sich der Seite des Spielers an
      const sdSide = sdOn && state.showdown.combat ? (state.showdown.attacker === p ? 'attack' : 'defend') : null;   // no designation in a non-combat showdown
      if (sdSide === 'attack') card.attacking = true; else if (sdSide === 'defend') card.defending = true;
      
      if (card.pendingBuff) { delete card.pendingBuff; buffCard(state, card, p); }
      fire(state, { type: 'play', player: p, cardId: card.id, to: sel.to, legion, extra: !!sel.extra, fromHidden, hiddenAt, accelerate: !!sel.accelerate, n: pl.playedThisTurn, costs, show });
      fire(state, pev);
      if (sdSide) fire(state, { type: sdSide, player: p, cardId: card.id, bf: sel.to });   // Ambush/Reaction in laufenden Kampf: wird Angreifer/Verteidiger, "When I attack/defend" loest aus
      for (const m of plMods(state, p, 'nextUnitAnyBf').slice()) { consumePlMod(state, p, m); if (m.buff) buffCard(state, card, p); }   // Last Caress: "when you play it, Buff it"
      for (const m of plMods(state, p, 'grantAccelerate').slice()) if (m.next) consumePlMod(state, p, m);
      for (const m of plMods(state, p, 'unitPlayDraw').slice()) { draw(state, p, 1); m.n--; if (m.n <= 0) consumePlMod(state, p, m); }   // Fanfare: die naechsten n Male, wenn du eine Einheit spielst, ziehe 1
      if (isBfId(sel.to) && getBf(state, sel.to).controller !== p && !state.showdown) startShowdown(state, p, sel.to, []);
    } else if (d.type === 'gear') {
      const dep = !!d.keywords.Deploy && isBfId(sel.to);   // [Deploy]-Gear liegt an einem Battlefield
      card.zone = dep ? sel.to : 'base'; card.controller = p; card.playedTurn = state.turn; card.exhausted = !!d.entersExhausted;
      if (dep) { const bb = getBf(state, sel.to); (bb.gear = bb.gear || []).push(card); } else pl.base.push(card);
      fire(state, { type: 'play', player: p, cardId: card.id, to: dep ? sel.to : 'base', legion, fromHidden, hiddenAt, quickDraw: qd, n: pl.playedThisTurn, costs, show });
      fire(state, pev);
    } else {
      const flat = []; for (const k in sel.chosen) if (k[0] !== '_') for (const id of sel.chosen[k]) flat.push(id);
      card.zone = 'chain'; card.controller = p; if (fromHidden) card.hiddenFrom = hiddenAt;
      putOnChain(state, { kind: 'spell', cardId: card.id, defId: card.defId, controller: p, abilityIndex: 0, targets: flat, choices: sel.chosen, text: d.name, card, legion, paidExtra: !!sel.extra || !!rbc, bonus, repeat: repeatNow, toZone: sel.recycleAfter ? 'recycle' : (flowPlay ? 'banished' : null), from });
      fire(state, { type: 'spellPlayed', player: p, cardId: card.id, cost: d.energy || 0, spent: cost.energy || 0, legion, fromHidden });   // spent: tatsaechlich bezahlte Energie ("if you spent [4] or more")
      fire(state, pev);
      fireChosen(state, p, flat, 'spell', card);
    }
    howEv.how = howPlay(state, p, card, sel, { from, fromHidden, repeat: repeatNow, extra: howExtra, paid: howPaid, legion,   // playinfo
      targets: isSpell ? Object.keys(sel.chosen).filter(k => k[0] !== '_' && !allSpecs.some(sp => sp.cost && sp.key === k)).reduce((a, k) => a.concat(sel.chosen[k]), []) : [] });
  }
  // >>> playinfo
  function howPlay(state, p, card, sel, x) {
    const d = defs[card.defId], isUnit = d.type === 'unit', onBf = isBfId(sel.to) && d.type !== 'spell';
    const printed = (d.energy || 0) + (d.power || 0), spent = x.paid ? x.paid.energy + x.paid.recycled.length + x.paid.pool + x.paid.gold + x.paid.xp + x.paid.sources.length : 0;
    const xo = sel.chosen._x ? +sel.chosen._x[0] : 0, ops = d.xPower && d.xPower.options;
    return Object.assign({ kind: 'play', cardId: card.id, defId: d.id, name: d.name, player: p, ctype: d.type,
      accelerated: isUnit && !!sel.accelerate, ready: isUnit && !card.exhausted, fromHidden: x.fromHidden, fromZone: x.from, viaEffect: !!sel.effect,
      dest: d.type === 'spell' ? null : (onBf ? sel.to : 'base'), destName: d.type === 'spell' ? null : (onBf ? bfName(state, sel.to) : 'Base'),
      ambush: onBf && isUnit && !!kwValue(state, card, 'Ambush') && (state.active !== p || !!state.showdown || state.chain.length > 0),
      repeat: x.repeat ? 2 : 0, extraPaid: !!sel.extra && !x.repeat && !!d.extraCost, extraCosts: x.extra, paid: x.paid, free: printed > 0 && spent === 0,
      x: ops ? (ops[xo] && ops[xo].label) : (d.xPower && xo ? 'X = ' + xo : null), legion: x.legion && !!kwValue(state, card, 'Legion'), targets: x.targets }, howChoice(state, d, sel.chosen));
  }
  // <<< playinfo
  // Faehigkeit aktivieren: Zielwahl, dann Kosten zahlen und auf die Kette legen (Mana-Faehigkeiten wirken sofort)
  function beginActivate(state, p, host, a) {
    const sel = { kind: 'activate', hookKind: 'activated', hookIndex: a.hookIdx, hookDef: a.defId, abilityIdx: a.idx, player: p, defId: host.defId, cardId: host.id, idx: 0, chosen: {}, ev: null };
    if (a.ab.targets && a.ab.targets.length) startSelection(state, sel); else finalizeActivate(state, sel);
  }
  function finalizeActivate(state, sel) {
    const p = sel.player, host = getCard(state, sel.cardId), ab = abilityOf(sel.hookDef, sel.hookIndex), cost = ab.cost || {};
    const pc = abilityPay(ab); let extra = 0; for (const sp of (ab.targets || [])) if (!sp.cost) for (const id of (sel.chosen[sp.key] || [])) extra += deflectFor(state, id, p, host); pc.any += extra;
    abilityCostMod(state, host, ab, pc, sel.chosen);
    if (ab.costDyn) { const r = ab.costDyn(state, host); if (r) pc.energy = Math.max(0, pc.energy + (r.energy || 0)); }   // dynamische Ermaessigung (Empower: Runen)
    abilityAura(state, p, host, ab, pc);
    if (!ab.mana && manualPayNeeded(state, p, pc, abilityKind(host))) { askPay(state, p, pc, abilityKind(host), { t: 'pay', what: 'activate', sel }, defs[host.defId].name + (ab.text ? ' (' + ab.text + ')' : '')); return; }
    LAST_PAY = null;   // playinfo
    let paid = ''; if (pc.energy || pc.any || pc.power || pc.xp) paid = ' - paid: ' + pay(state, p, pc, abilityKind(host));
    const howPaid = LAST_PAY, howExtra = howCosts(state, ab.targets || [], sel.chosen);   // playinfo
    if (cost.exhaust) howExtra.unshift({ action: 'exhaustSelf', id: host.id, text: 'Exhausted itself' });
    if (cost.killSelf) howExtra.unshift({ action: 'killSelf', id: host.id, text: 'Killed itself' });
    if (cost.banishSelf) howExtra.unshift({ action: 'banishSelf', id: host.id, text: 'Banished itself' });
    if (cost.spendBuff) howExtra.push({ action: 'spendBuff', id: host.id, text: 'Spent its buff' });
    if (cost.recycleTrash) howExtra.push({ action: 'recycleTrash', text: 'Recycled ' + cost.recycleTrash + ' from trash' });
    if (cost.exhaust) exhaustCard(state, host);
    const pl = state.players[p];
    if (cost.recycleTrash) for (let i = 0; i < cost.recycleTrash && pl.trash.length; i++) recycleCard(state, pl.trash[pl.trash.length - 1]);
    if (cost.spendBuff) spendBuff(state, host);
    if (cost.disempower) disempower(state, host, p);   // "Disempower this, [1], [T]: ..."
    applyCostSpecs(state, p, ab.targets || [], sel.chosen);
    L(state, p, pn(state, p) + ' activates ' + defs[host.defId].name + (ab.text ? ' (' + ab.text + ')' : '') + paid + '.', { kind: 'play' });
    if (ab.oncePerTurn) setTurnFlag(state, 'act:' + host.id + ':' + sel.abilityIdx);
    const hostType = defs[host.defId].type;
    if (!ab.mana) { const k = 'act:' + p + ':' + hostType; setTurnFlag(state, k, ((state.turnFlags && state.turnFlags[k]) || 0) + 1); }   // Zaehler "aktivierte Faehigkeiten dieses Zuges" je Kartenart (Piltovan Forge)
    if (cost.killSelf) killUnit(state, host);
    if (cost.banishSelf) banish(state, host);   // "..., Banish this:" (The Zero Drive)
    const flat = []; for (const k in sel.chosen) if (k[0] !== '_') for (const id of sel.chosen[k]) flat.push(id);
    if (!ab.mana) {   // playinfo: eigenes Ereignis 'activate' (Mana-Faehigkeiten sind kein Spielzug)
      const tg = flat.filter(id => !howExtra.some(x => x.id === id));
      EV(state, { type: 'activate', player: p, sourceId: host.id, targetIds: tg, cardName: defs[host.defId].name }).how = Object.assign({ kind: 'activate', cardId: host.id, defId: host.defId, name: defs[host.defId].name, player: p, ability: ab.text || (ab.equip ? 'Equip' : 'Ability'), extraCosts: howExtra, paid: howPaid, targets: tg }, howChoice(state, defs[sel.hookDef], sel.chosen));
    }
    fire(state, { type: 'activated', player: p, cardId: host.id, ctype: hostType, ability: sel.abilityIdx, mana: !!ab.mana, equip: !!ab.equip });
    if (flat.length) fireChosen(state, p, flat.filter(id => !((ab.targets || []).some(sp => sp.cost && (sel.chosen[sp.key] || []).indexOf(id) >= 0))), 'ability', host);
    const dom = ab.mana && (ab.mana.gearOnly ? 'gear' : (ab.mana.domain || (defs[sel.hookDef].domains.length === 1 ? defs[sel.hookDef].domains[0] : 'any')));
    if (ab.mana && !ab.resolve && !ab.steps) {
      const m = manaOf(state, host, ab);
      if (m.energy) { if (m.showdownOnly) pl.pool.showdownEnergy = (pl.pool.showdownEnergy || 0) + m.energy; else if (m.spellsOnly) pl.pool.spellEnergy = (pl.pool.spellEnergy || 0) + m.energy; else if (m.unitsOnly) pl.pool.unitEnergy = (pl.pool.unitEnergy || 0) + m.energy; else pl.pool.energy += m.energy; }
      if (m.power) pl.pool.power[dom] = (pl.pool.power[dom] || 0) + m.power;
      if (m.any) { const k = ab.mana.gearOnly ? 'gear' : ab.mana.unitsOrGearOnly ? 'ug' : 'any'; pl.pool.power[k] = (pl.pool.power[k] || 0) + m.any; }
      return;
    }
    if (ab.mana) { pushEffect(state, { kind: 'ability', defId: host.defId, hookDef: sel.hookDef, hookIndex: sel.hookIndex, cardId: host.id, controller: p, choices: sel.chosen, ev: null }); return; }
    putOnChain(state, { kind: 'ability', cardId: host.id, defId: host.defId, hookDef: sel.hookDef, controller: p, abilityIndex: sel.hookIndex, targets: flat, choices: sel.chosen, text: ab.text || defs[host.defId].name });
  }
  function moveExtraCost(state, p, unitIds, to) {
    if (!RB.Cards.flags.moveCostAura) return null;
    let any = 0, energy = 0; for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.moveCostAura) { const r = sd.moveCostAura(state, src, p, unitIds.slice(), to); if (r) { any += r.any || 0; energy += r.energy || 0; } } }
    return any || energy ? { energy, power: 0, domains: [], any } : null;
  }
  function doMove(state, p, a) {
    if (!Array.isArray(a.unitIds) || !a.unitIds.length || new Set(a.unitIds).size !== a.unitIds.length) return 'No units chosen.';
    const units = a.unitIds.map(id => getCard(state, id));
    for (const u of units) if (!canMoveUnit(state, p, u, a.to)) return 'This move is not allowed.';
    // def.moveCostAura(state, src, p, unitIds, to) -> {any: n, energy: n}: Zusatzkosten fuer eine Bewegungsaktion (einmal je Aktion, nicht je Einheit; Mageseeker Investigator, Gravity Field)
    { const c = moveExtraCost(state, p, a.unitIds, a.to);
      if (c) { if (!canPay(state, p, c, false)) return 'Additional cost for the move (' + (c.energy ? c.energy + ' Energy' : '') + (c.energy && c.any ? ' + ' : '') + (c.any ? c.any + ' Power' : '') + ') cannot be paid.'; pay(state, p, c, false); L(state, p, pn(state, p) + ' pays the additional cost for the move.', { kind: 'cost' }); } }
    state.decision = null;
    for (const u of units) exhaustCard(state, u);
    L(state, p, pn(state, p) + ' moves ' + units.map(cardName).join(', ') + ' to ' + (a.to === 'base' ? 'Base' : bfName(state, a.to)) + '.', { kind: 'move' });
    const fromZ = units.map(u => u.zone);
    for (const u of units) moveUnit(state, u, a.to, { standard: true });
    fire(state, { type: 'movedGroup', player: p, unitIds: units.map(u => u.id), from: fromZ, to: a.to });
    if (isBfId(a.to) && getBf(state, a.to).controller !== p) startShowdown(state, p, a.to, units);
    return null;
  }

  // --- Aktions-Handler je Entscheidungsart ---
  function handleCommon(state, p, a, inMain) {
    switch (a.type) {
      case 'play': {
        const card = getCard(state, a.cardId);
        if (!card || card.owner !== p || (card.zone !== 'hand' && card.zone !== 'championZone' && card.zone !== 'hidden' && card.zone !== 'trash' && !(card.zone === 'banished' && card.playUntil))) return 'This card cannot be played.';
        const d = defs[card.defId];
        if (!timingOk(state, p, d, card.zone === 'hidden', card) && !(d.type === 'unit' && kwValue(state, card, 'Ambush'))) return 'This card cannot be played now (timing).';   // Ambush: Timing haengt vom Zielort ab (playOptions)
        const opts = playOptions(state, p, card);
        const m = opts.find(o => !!o.accelerate === !!a.accelerate && !!o.extra === !!a.extra && !!o.alt === !!a.alt && !!o.aura === !!a.aura && (o.to === undefined ? !a.to : o.to === a.to));
        if (!m) return d.type === 'unit' && !a.to ? 'Please specify a destination.' : 'Not enough resources or no legal target.';
        state.decision = null; beginPlay(state, p, card, a); return null;
      }
      case 'activate': {
        const ok = activateActions(state, p).find(x => x.cardId === a.cardId && x.ability === a.ability);
        if (!ok) return 'This ability cannot be activated.';
        const card = getCard(state, a.cardId), ab = abilitiesOf(state, card)[a.ability];
        state.decision = null; beginActivate(state, p, card, ab);
        return null;
      }
      case 'tapRune': case 'recycleRune': return doRuneMana(state, p, a);   // Entscheidung bleibt offen (keine Kette, kein Prioritaetswechsel)
      case 'hide': if (!inMain) return 'Hiding is not allowed now.'; return doHide(state, p, a);
      case 'move': if (!inMain) return 'Moving is not allowed now.'; return doMove(state, p, a);
      case 'endTurn':
        if (!inMain) return 'You cannot end the turn now.';
        state.decision = null; state.phase = 'ending'; state.endStage = 0; return null;
      case 'reorder': return doReorder(state, p, a);
      case 'invite':
        if (!inMain || !isTeam(state) || state.inviteUsed) return 'You cannot invite your teammate now.';
        state.decision = null; state.invited = mateOf(state, p); L(state, p, pn(state, p) + ' invites ' + pn(state, state.invited) + ' to act.', { kind: 'phase' }); return null;
      case 'pass':
        if (inMain) return 'You cannot pass here.';
        state.decision = null; passFor(state, p); return null;
    }
    return 'This action is not allowed now.';
  }
  function handleMulligan(state, p, a) {
    const d = state.decision;
    if (a.type !== 'choose' || !Array.isArray(a.ids)) return 'Choose cards to swap (or none).';
    const err = checkChoice(d, a.ids); if (err) return err;
    state.decision = null;
    const pl = state.players[p], n = a.ids.length;
    if (n) {
      const chosen = a.ids.map(id => getCard(state, id));
      for (const c of chosen) detach(state, c);
      draw(state, p, n);
      for (const c of chosen) { c.zone = 'deck'; pl.deck.push(c); }
    }
    L(state, p, pn(state, p) + ' swaps ' + n + ' card' + (n === 1 ? '' : 's') + ' (Mulligan).', { kind: 'phase' });
    state.mulligan.next += 1;
    return null;
  }
  function passFor(state, p) {
    if (state.chain.length) { state.passes += 1; state.priority = nextP(state, p); }
    else if (!state.showdown) { state.invited = null; state.inviteUsed = true; }   // teammate declines the invitation
    else { const sd = state.showdown; sd.passes += 1; sd.focus = nextP(state, p); state.priority = sd.focus; }
  }
  // confirmAlways (state.confirm[p]): der Spieler bestaetigt Fenster auch ohne spielbare Karte, wenn der Gegner etwas auf die Kette legt, ein Trigger auf die Kette geht
  // oder ein Showdown beginnt. Liefert die Fensterbeschreibung (fuer die UI) oder null.
  function confirmWindow(state, p, context) {
    const on = !!(state.confirm && state.confirm[p]);
    if (context === 'chain') {
      const top = state.chain[state.chain.length - 1]; if (!top) return null;
      const sc = top.cardId ? getCard(state, top.cardId) : null, nm = top.defId ? defs[top.defId].name : (top.text || 'Effekt');
      const src = sc && state.battlefields.some(b => b.card === sc) ? 'battlefield' : (sc && sc.zone === 'legend' ? 'legend' : 'card');
      const w = { kind: 'chain', itemId: top.id, itemKind: top.kind, sourceId: top.cardId || null, sourceName: nm, source: src, text: top.text || null, controller: top.controller, targetIds: (top.targets || []).slice(), phase: state.phase };
      w.prompt = (top.controller === p ? 'Your' : ally(top.controller, p) ? 'Teammate\'s' : 'Opponent\'s') + ' ' + (top.kind === 'trigger' ? 'Ability' : top.kind === 'spell' ? 'Spell' : 'Ability') + ' on the chain: ' + nm + (top.text && top.kind === 'trigger' ? ' – ' + top.text : '') + '.';
      return on && (top.controller !== p || top.kind === 'trigger') ? w : null;
    }
    const sd = state.showdown; if (!sd || !on) return null;
    sd.cf = sd.cf || [false, false]; if (sd.cf[p]) return null; sd.cf[p] = true;
    return { kind: 'showdown', itemId: null, itemKind: null, sourceId: null, sourceName: bfName(state, sd.bf), source: 'battlefield', text: null, controller: sd.attacker, targetIds: [], bf: sd.bf, combat: !!sd.combat, phase: state.phase,
      prompt: 'Showdown at ' + bfName(state, sd.bf) + (sd.combat ? ' (combat)' : '') + ' begins.' };
  }
  // Einstellung: Spieler p bestaetigt Fenster immer (UI-Schalter). Schliesst ein offenes reines Bestaetigungsfenster, wenn ausgeschaltet.
  function setConfirm(state, p, v) {
    state.confirm = state.confirm || [false, false]; state.confirm[p] = !!v;
    const d = state.decision;
    if (!v && d && d.player === p && d.kind === 'priority' && d.confirmOnly && state.phase !== 'gameover') { state.decision = null; passFor(state, p); run(state); return true; }
    return false;
  }
  function makePriority(state, p, context) {
    const acts = legalFor(state, p, 'priority');
    const meaningful = acts.some(a => a.type === 'play' || (a.type === 'activate' && !isManaActivation(state, a)));   // (auch Hidden-Karten: a.type === 'play')
    const win = confirmWindow(state, p, context);
    const canReorder = context === 'chain' && !!reorderIds(state, p, true);   // Auto-Pass ueberspringt den Besitzer einer umsortierbaren Gruppe nicht
    if (!meaningful && !win && !canReorder) { passFor(state, p); return; }
    state.decision = { player: p, kind: 'priority', context, prompt: context === 'chain' ? 'Respond to the chain? (Play a Reaction or pass)' : 'Showdown: play an Action/Reaction or pass.' };
    if (win) { state.decision.window = win; if (!meaningful && !canReorder) { state.decision.confirmOnly = true; state.decision.prompt = win.prompt; } }
  }
  function resolveTop(state) {
    const item = state.chain.pop(); state.passes = 0;
    if (item.grp) for (const o of state.chain) if (o.grp === item.grp) o.grpLocked = true;   // die Gruppe wird abgearbeitet: keine Umsortierung mehr
    if (state.chain.length) state.priority = state.chain[state.chain.length - 1].controller;
    else if (state.showdown) {   // Regeln 346/347: ist die Kette leer, geht der Fokus an den naechsten Spieler - ausser die Kette wurde von einem Trigger eroeffnet (346.1): dann bleibt Fokus (und Passzaehler) unveraendert
      const sd = state.showdown;
      if (item.kind === 'trigger') { sd.passes = sd.passes || 0; state.priority = sd.focus; } else { sd.focus = nextP(state, sd.focus); sd.passes = 0; state.priority = sd.focus; }
    }
    else state.priority = state.active;
    if (item.delayed) { pushEffect(state, { kind: 'delayed', defId: null, delayed: item.delayed, controller: item.controller }); return; }
    EV(state, { type: 'chainResolve', player: item.controller, sourceId: item.cardId || null, targetIds: (item.targets || []).slice(), from: item.kind, defId: item.defId || null, cardName: item.defId ? defs[item.defId].name : null, itemId: item.id, origin: item.origin, originId: item.originId, triggerKind: item.triggerKind });
    L(state, item.controller, (item.kind === 'spell' ? defs[item.defId].name + ' resolves.' : 'Ability of ' + defs[item.defId].name + ' resolves.'), { kind: 'resolve' });
    pushEffect(state, { kind: item.kind, defId: item.defId, hookDef: item.hookDef || null, hookIndex: item.abilityIndex, sz: item.sz, cardId: item.cardId, controller: item.controller, choices: item.choices, tz: item.tz || null, ev: item.ev, card: item.card || null,
      legion: item.legion, extra: item.paidExtra, bonus: item.bonus || 0, repeat: !!item.repeat, toZone: item.toZone || null, from: item.from || null });
  }
  function stepTask(state) {
    const t = state.tasks[state.tasks.length - 1];
    if (t.t === 'effect') { runEffect(state, t); zoneSync(state, t.cardId); }   // Bewegungen dieses Schritts der Quelle zuordnen
    else if (t.t === 'combat') runCombat(state, t);
    else throw new Error('Unknown task ' + t.t);
  }
  function mulliganStep(state) {
    if (state.mulligan.next >= nPl(state)) {
      state.phase = 'awaken'; state.active = state.firstPlayer;
      EV(state, { type: 'phase', player: state.firstPlayer, from: 'mulligan', to: 'awaken', amount: state.turn });
      L(state, state.firstPlayer, 'The game begins. ' + pn(state, state.firstPlayer) + ' takes the first turn.', { kind: 'phase' });
      return;
    }
    const p = (state.firstPlayer + state.mulligan.next) % nPl(state);   // Mulligan in Zugreihenfolge (Regel 117)
    state.decision = { player: p, kind: 'mulligan', prompt: 'Mulligan: choose up to 2 cards in hand to put under your deck and replace.', candidates: state.players[p].hand.map(c => c.id), min: 0, max: 2, cont: { t: 'mulligan' } };
  }
  const addBf = (state, defId, p, id) => { const c = newCard(state, defId, p, id); state.battlefields.push({ id, card: c, controller: null, contested: false, units: [], gear: [], hidden: [] }); return c; };
  function revealBfs(state) {
    L(state, 0, 'Battlefields revealed: ' + state.battlefields.map(b => bfName(state, b.id) + ' (' + pn(state, b.card.owner) + ')').join(', ') + '.', { kind: 'phase' });
    for (const b of state.battlefields) EV(state, { type: 'bfChosen', player: b.card.owner, to: b.id, cardName: bfName(state, b.id), targetIds: [b.card.id] });
  }
  // ---- Spielstart (offizielle Reihenfolge): Wuerfeln (W20, bei Gleichstand neu) -> Gewinner entscheidet ueber den Start -> verdeckte Battlefield-Wahl -> Mulligan
  function setupStep(state) {
    const su = state.setup;
    if (su.stage === 'dice') {
      state.dice = { rolls: [], winner: null };
      for (let g = 0; g < 50; g++) {
        const r = [1 + randInt(state, 20), 1 + randInt(state, 20)]; state.dice.rolls.push(r);
        L(state, 0, 'Dice roll (d20): ' + pn(state, 0) + ' rolls ' + r[0] + ', ' + pn(state, 1) + ' rolls ' + r[1] + (r[0] === r[1] ? ' - tie, rolling again.' : '.'), { kind: 'phase' });
        EV(state, { type: 'dice', player: null, amount: null, rolls: r.slice(), targetIds: [] });
        if (r[0] !== r[1]) { state.dice.winner = r[0] > r[1] ? 0 : 1; break; }
      }
      if (state.dice.winner === null) state.dice.winner = randInt(state, 2);
      su.winner = state.dice.winner; su.stage = 'first';
      L(state, su.winner, pn(state, su.winner) + (isTeam(state) ? '\'s team' : '') + ' wins the roll and decides who goes first.', { kind: 'phase' });
    }
    if (su.stage === 'first') {
      state.decision = { player: su.winner, kind: 'option', setupStep: 'first', prompt: 'You won the roll: do you want to go first?', options: isTeam(state) ? [0, 1, 2, 3].map(k => k === 0 ? 'I go first' : pn(state, (su.winner + k) % 4) + (k === 2 ? ' (teammate)' : '') + ' goes first') : ['I go first', 'The opponent goes first'], cont: { t: 'setup' } };
      return;
    }
    if (su.stage === 'bf' && isTeam(state)) {   // CR 491.5.a/b: everyone but the first player keeps one of their three at random; the first player removes theirs
      for (let k = 1; k < 4; k++) { const p = (state.firstPlayer + k) % 4, opts = su.options[p]; addBf(state, opts[randInt(state, opts.length)], p, 'bf' + (k - 1)); }
      revealBfs(state); state.setup = null; return;
    }
    if (su.stage === 'bf') {
      for (let p = 0; p < state.players.length; p++) {
        if (su.choice[p] !== null) continue;
        const opts = su.options[p];
        if (opts.length < 2) { su.choice[p] = opts[0]; L(state, p, pn(state, p) + ' has only one battlefield to choose from (chosen automatically, hidden).', { kind: 'phase' }); continue; }
        state.decision = { player: p, kind: 'option', setupStep: 'battlefield', prompt: 'Choose your battlefield (hidden; revealed once both players have chosen).', options: opts.map(id => defs[id].name), defIds: opts.slice(), cards: opts.map((id, i) => ({ id: 'bfopt' + i, defId: id })), cont: { t: 'setup' } };
        return;
      }
      // beide gewaehlt: aufdecken
      const bfCards = [];
      for (let p = 0; p < state.players.length; p++) { const c = newCard(state, su.choice[p], p, 'bf' + p); bfCards.push(c); state.battlefields.push({ id: 'bf' + p, card: c, controller: null, contested: false, units: [], gear: [], hidden: [] }); }
      L(state, 0, 'Battlefields revealed: ' + bfName(state, 'bf0') + ' (' + pn(state, 0) + ') and ' + bfName(state, 'bf1') + ' (' + pn(state, 1) + ').', { kind: 'phase' });
      for (let p = 0; p < state.players.length; p++) EV(state, { type: 'bfChosen', player: p, to: 'bf' + p, cardName: bfName(state, 'bf' + p), targetIds: [bfCards[p].id] });
      state.setup = null;
    }
  }
  function handleSetup(state, p, a) {
    const d = state.decision, su = state.setup;
    if (a.type !== 'option' || !Number.isInteger(a.index) || a.index < 0 || a.index >= d.options.length) return 'Please choose an option.';
    state.decision = null;
    if (d.setupStep === 'first') {
      const first = (p + a.index) % nPl(state);
      state.firstPlayer = first; state.active = first; su.stage = 'bf';
      L(state, p, pn(state, p) + ' decides: ' + pn(state, first) + ' goes first.', { kind: 'phase' });
    } else { su.choice[p] = su.options[p][a.index]; L(state, p, pn(state, p) + ' has chosen a battlefield (hidden).', { kind: 'phase' }); }
    return null;
  }
  function run(state) {
    for (let guard = 0; ; guard++) {
      if (guard > 30000) throw new Error('run: endless loop');
      zoneSync(state);
      if (state.phase === 'gameover') { state.decision = null; return; }
      if (state.decision) return;
      if (state.tasks.length) { stepTask(state); continue; }
      if (cleanup(state) || state.tasks.length) continue;
      if (state.phase === 'gameover') continue;
      if (flushBatches(state)) continue;
      if (state.pendingTriggers.length) { placeTrigger(state); continue; }
      if (state.setup) { setupStep(state); continue; }
      if (state.phase === 'mulligan') { mulliganStep(state); continue; }
      if (state.chain.length) { state.grpOpen = false; if (state.passes >= nPl(state)) resolveTop(state); else makePriority(state, state.priority, 'chain'); continue; }
      if (state.showdown) {
        const sd = state.showdown;
        if (sd.stage === 'damage') throw new Error('Showdown in damage step without a task');
        if (sd.passes >= nPl(state)) { endShowdown(state); continue; }
        state.priority = sd.focus; makePriority(state, sd.focus, 'showdown'); continue;
      }
      if (state.staged && state.staged.length && !state.holdStaged && startStaged(state)) continue;   // Showdown durch Effekt-Bewegung (neutral/offen: Kette leer, kein Showdown)
      if (state.phase !== 'main') { const ph0 = state.phase, tu0 = state.turn; advancePhase(state); if (state.phase !== ph0 || state.turn !== tu0) EV(state, { type: 'phase', player: state.active, from: ph0, to: state.phase, amount: state.turn }); continue; }
      if (isTeam(state) && state.invited !== null && state.invited !== undefined) {
        const m = state.invited;
        if (legalFor(state, m, 'priority').some(a => (a.type === 'play') || (a.type === 'activate' && !isManaActivation(state, a)))) {
          state.priority = m; state.decision = { player: m, kind: 'priority', context: 'invite', prompt: pn(state, state.active) + ' invites you: play a spell / use an ability, or pass.' }; return;
        }
        L(state, m, pn(state, m) + ' passes the invitation.', { kind: 'phase' }); state.invited = null; state.inviteUsed = true;
      }
      state.priority = state.active;
      state.decision = { player: state.active, kind: 'main', prompt: 'Your turn: play a card, move units or end the turn.' };
    }
  }

  // ============================ applyAction ============================
  const fail = error => ({ ok: false, error });
  function applyAction(state, p, action) {
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') return fail('Invalid action.');
    if (!(Number.isInteger(p) && p >= 0 && p < state.players.length)) return fail('Invalid player.');
    if (state.phase === 'gameover') return fail('The game is already over.');
    if (action.type === 'concede') {
      L(state, p, pn(state, p) + ' concedes.', { kind: 'gameover' });
      winGame(state, nextP(state, p)); return { ok: true };
    }
    if (action.type === 'shareHand') { if (!isTeam(state)) return fail('No teammate.'); setShareHand(state, p, action.on !== false); return { ok: true }; }
    const d = state.decision;
    if (!d) return fail('No decision pending.');
    if (action.type === 'reorder' && d.player !== p) { const e0 = doReorder(state, p, action); return e0 ? fail(e0) : { ok: true }; }   // ohne Prioritaet, kein Undo-Eintrag
    if (d.player !== p) return fail('It is not your turn.');
    let err;
    if (action.type === 'undo') return doUndo(state, p);
    const un = state.undo && state.undo.p === p ? state.undo : { p, snaps: [] };
    const noSnap = action.type === 'endTurn' || action.type === 'pass' || d.kind === 'mulligan' || (d.cont && d.cont.t === 'setup');
    const snap = noSnap ? null : takeSnap(state), selBase = state.pendingSel ? state.pendingSel.undoBase : undefined, prevTaint = TAINT;
    TAINT = false;
    const rollback = () => { if (!snap) return false; const keep = { undo: state.undo, undoWhy: state.undoWhy, log: state.log, events: state.events, evSeq: state.evSeq }; const old = JSON.parse(snap.j); for (const k of Object.keys(state)) delete state[k]; Object.assign(state, old, keep); return true; };   // a rejected/crashed action never leaves a half-changed state
    try {
    switch (d.kind) {
      case 'mulligan': err = handleMulligan(state, p, action); break;
      case 'pay': err = handlePay(state, p, action); break;
      case 'main': err = handleCommon(state, p, action, true); break;
      case 'priority': err = handleCommon(state, p, action, false); break;
      case 'targets': case 'option':
        if (action.type === 'cancel' && !d.canCancel) err = 'You cannot cancel here.';
        else err = d.cont.t === 'setup' ? handleSetup(state, p, action) : d.cont.t === 'sel' ? answerSelection(state, p, action) : answerEffect(state, p, action);
        break;
      case 'assign': err = answerAssign(state, p, action); break;
      default: err = 'Unknown decision.';
    }
    if (err && state.decision !== d && snap) rollback();   // rejected after partial mutation: restore
    if (err) { TAINT = prevTaint; return fail(err); }
    run(state);
    } catch (ex) { TAINT = prevTaint; if (!rollback()) throw ex; return fail('Internal error: action rolled back.'); }
    // Undo-Stapel: nur wenn nichts Verdecktes/Zufälliges passiert ist und der Spieler weiter entscheidet
    // Grund, warum Rueckgaengig nicht (mehr) geht: state.undoWhy = {p, code} (nicht im Undo-Snapshot; viewFor macht daraus undoReason auf Deutsch)
    const why = (code) => { const w = state.undoWhy = state.undoWhy || {}; w[p] = code; if (action.type === 'endTurn') for (let q = 0; q < state.players.length; q++) if (q !== p) w[q] = 'none'; };
    if (TAINT || d.kind === 'mulligan' || (d.cont && d.cont.t === 'setup') || state.phase === 'gameover' || !state.decision || state.decision.player !== p) {
      const code = state.phase === 'gameover' ? 'gameover' : (d.kind === 'mulligan' || (d.cont && d.cont.t === 'setup')) ? 'setup' : TAINT ? 'hidden' : (state.decision && state.decision.player !== p) ? 'opponent' : 'turn';
      delete state.undo; why(code);
    }
    else if (action.type === 'cancel') { if (typeof selBase === 'number') un.snaps.length = Math.min(un.snaps.length, selBase); else un.snaps.pop(); if (un.snaps.length) state.undo = un; else { delete state.undo; why('none'); } }
    else if (noSnap) { delete state.undo; why(action.type === 'pass' ? 'pass' : 'turn'); }
    else { if (state.pendingSel && state.pendingSel.undoBase === undefined) state.pendingSel.undoBase = un.snaps.length; un.snaps.push(snap); if (!state.pendingSel) while (un.snaps.length > 10) un.snaps.shift(); state.undo = un; if (state.undoWhy) delete state.undoWhy[p]; }
    TAINT = false;
    return { ok: true };
  }
  // Snapshot ohne Undo-Stapel und ohne Log (das Log waechst nur; beim Zuruecknehmen werden spaetere Eintraege abgeschnitten)
  function takeSnap(state) {
    const lg = state.log, ln = lg.length ? lg[lg.length - 1].n : 0;
    return { j: JSON.stringify(state, function (k, v) { return this === state && (k === 'undo' || k === 'undoWhy' || k === 'log' || k === 'events' || k === 'evSeq') ? undefined : v; }), ln };
  }
  // Deutscher Grund, warum Rueckgaengig gerade nicht geht (null, wenn es geht)
  const UNDO_TEXT = {
    hidden: 'Not possible: hidden information was revealed (draw, reveal or randomness).',
    opponent: 'Not possible: the opponent is acting or has already responded.',
    turn: 'Not possible: the turn has ended.',
    pass: 'Not possible: you passed priority.',
    none: 'There is no action of yours left to undo.',
    setup: 'Nothing can be undone during game setup.',
    gameover: 'The game is over.'
  };
  function undoReason(state, p) {
    if (canUndo(state, p)) return null;
    if (state.phase === 'gameover') return UNDO_TEXT.gameover;
    if (!state.decision || state.decision.player !== p) return UNDO_TEXT.opponent;
    const code = state.undoWhy && state.undoWhy[p];
    if (code && UNDO_TEXT[code]) return UNDO_TEXT[code];
    return UNDO_TEXT.none;
  }
  function canUndo(state, p) { return !!(state.undo && state.undo.p === p && state.undo.snaps.length && state.phase !== 'gameover' && state.decision && state.decision.player === p); }
  function doUndo(state, p) {
    if (!canUndo(state, p)) return fail('Undo is not possible.');
    const un = state.undo, snap = un.snaps.pop();
    const old = JSON.parse(snap.j), log = state.log.filter(e => e.n <= snap.ln), evs = state.events || [], evSeq = state.evSeq || 0; const goldOff = state.goldOff;
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, old); if (goldOff) state.goldOff = goldOff; else delete state.goldOff; state.log = log; state.events = evs; state.evSeq = evSeq; EV(state, { type: 'undo', player: p });
    if (un.snaps.length) state.undo = un; else (state.undoWhy = state.undoWhy || {})[p] = 'none';
    L(state, p, pn(state, p) + ' undoes the last action.');
    return { ok: true };
  }

  // ============================ Spielaufbau ============================
  function createGame(opts) {
    const seed = opts.seed == null ? 1 : opts.seed;
    const N = opts.players.length === 4 ? 4 : 2, seats = opts.players.slice(0, N).map((x, i) => i);
    const flag = (a, v) => seats.map(p => !!(a && (v === undefined ? a[p] : a[p] === v)));
    const state = { version: 1, seed, rng: seed | 0, turn: 1, active: 0, firstPlayer: 0, phase: 'mulligan', winner: null, players: [], battlefields: [], chain: [],
      showdown: null, priority: null, passes: 0, decision: null, log: [], nextId: 1, tasks: [], pendingTriggers: [], pendingSel: null, delayed: [], mulligan: { next: 0 }, endStage: 0, beginStage: 0, turnFlags: {}, extraTurns: [], events: [], evSeq: 0, confirm: flag(opts.confirmAlways), setup: null, dice: null, goldOff: flag(opts.goldPay, false), manualPay: flag(opts.manualPay) };
    if (N === 4) { state.mode = '2v2'; state.invited = null; state.inviteUsed = false; if (!opts.skipValidation) { const e = teamDeckErrors(opts.players.map(po => po.deck || decks[po.deckId])); if (e.length) throw new Error('Invalid 2v2 decks: ' + e.join(' | ')); } }
    // Spielstart: Standard = offizielle Reihenfolge (Wuerfeln, Startspieler-Entscheidung, Battlefield-Wahl, Mulligan). quickStart (oder feste firstPlayer): zufaellig wie frueher.
    const fixedFirst = seats.indexOf(opts.firstPlayer) >= 0;
    const quick = !!opts.quickStart || fixedFirst;
    state.firstPlayer = fixedFirst ? opts.firstPlayer : (quick ? randInt(state, N) : 0);
    state.active = state.firstPlayer;
    const bfCards = [];
    for (let p = 0; p < N; p++) {
      const po = opts.players[p], dk = po.deck || decks[po.deckId];
      if (!dk) throw new Error('Unknown deck: ' + po.deckId);
      if (po.deck && !opts.skipValidation) { const v = RB.Cards.validateDeck(po.deck, { allowTodo: !!opts.allowTodo }); if (!v.ok) throw new Error('Invalid deck (' + (po.name || 'Player ' + (p + 1)) + '): ' + v.errors.join(' | ')); }
      const pl = { name: po.name || ('Player ' + (p + 1)), deckId: po.deckId || dk.id || 'custom', deckName: dk.name || '', points: 0, legend: null, championZone: null, hand: [], deck: [], trash: [], banished: [], runeDeck: [], runes: [], base: [],
        pool: { energy: 0, spellEnergy: 0, power: { Fury: 0, Calm: 0, Mind: 0, Body: 0, Chaos: 0, Order: 0, any: 0 } }, playedThisTurn: 0, scoredThisTurn: [], firstTurnDone: false, enterReady: false, discardedThisTurn: 0, xp: 0, xpGained: 0, mods: [],
        turnCount: 0, heldThisTurn: 0, spentPower: 0, conquered: [], playedBy: { unit: 0, spell: 0, gear: 0, equipment: 0, token: 0 } };
      pl.legend = newCard(state, dk.legend, p, 'legend');
      if (dk.main.some(m => defs[m.defId] && defs[m.defId].neeko)) pl.neeko = neekoLegends(dk);   // Neeko im Deck: drei weitere, verschiedene Legenden ("Different means none match names")
      let champDone = false;
      for (const m of dk.main) for (let i = 0; i < m.qty; i++) {
        if (!champDone && m.defId === dk.champion) { pl.championZone = newCard(state, m.defId, p, 'championZone'); pl.championZone.chosen = true; champDone = true; }
        else pl.deck.push(newCard(state, m.defId, p, 'deck'));
      }
      for (const dom of DOMS) for (let i = 0; i < (dk.runes[dom] || 0); i++) pl.runeDeck.push(newCard(state, 'rune_' + dom.toLowerCase(), p, 'runeDeck'));
      shuffle(state, pl.deck); shuffle(state, pl.runeDeck);
      if (quick) { if (!(N === 4 && p === state.firstPlayer)) { const pick = dk.battlefields[randInt(state, dk.battlefields.length)], at = N === 4 ? (p - state.firstPlayer + 3) % 4 : p; bfCards[at] = newCard(state, pick, p, 'bf' + at); } }
      else { (state.bfOptions = state.bfOptions || [])[p] = dk.battlefields.slice(); }
      state.players.push(pl);
    }
    // Karten-IDs zufaellig umnummerieren, damit die ID verdeckter Karten (Deck/Hand des Gegners) nichts ueber die Kartenart verraet
    const all = [];
    for (const pl of state.players) all.push(pl.legend, pl.championZone, ...pl.deck, ...pl.runeDeck);
    all.push(...bfCards);
    const perm = shuffle(state, all.map((_, i) => i + 1));
    all.forEach((c, i) => { c.id = 'c' + perm[i]; });
    state.nextId = all.length + 1;
    if (quick) for (let i = 0; i < bfCards.length; i++) state.battlefields.push({ id: 'bf' + i, card: bfCards[i], controller: null, contested: false, units: [], gear: [], hidden: [] });
    for (let p = 0; p < state.players.length; p++) { const pl = state.players[p]; for (let i = 0; i < 4; i++) { const c = pl.deck.shift(); c.zone = 'hand'; pl.hand.push(c); } }
    L(state, state.firstPlayer, 'Game created: ' + state.players.map((q, p) => pn(state, p) + ' (' + (q.deckName || q.deckId) + ')').join(N === 4 ? ', ' : ' vs ') + (N === 4 ? ' - 2v2 (' + pn(state, 0) + ' & ' + pn(state, 2) + ' vs ' + pn(state, 1) + ' & ' + pn(state, 3) + ').' : '.'), { kind: 'phase' });
    if (quick) {
      L(state, 0, 'Battlefields: ' + state.battlefields.map(b => bfName(state, b.id)).join(' and ') + '.', { kind: 'phase' });
      for (let i = 0; i < bfCards.length; i++) EV(state, { type: 'bfChosen', player: bfCards[i].owner, to: 'bf' + i, cardName: bfName(state, 'bf' + i), targetIds: [bfCards[i].id] });
    } else state.setup = { stage: 'dice', winner: null, choice: seats.map(() => null), options: state.bfOptions };
    delete state.bfOptions;
    run(state);
    return state;
  }

  // ============================ 10. View, cardInfo, Invarianten ============================
  function kwNames(state, card) {
    const names = Object.keys(defs[card.defId].keywords);
    for (const m of (card.mods || [])) if (m.keywords) for (const s of m.keywords) { const n = s.split(' ')[0]; if (names.indexOf(n) < 0) names.push(n); }
    if (state && isBoardZone(card.zone)) for (const s of grantedKws(state, card).concat(equipKws(state, card))) { const n = s.split(' ')[0]; if (names.indexOf(n) < 0) names.push(n); }
    return names;
  }
  function kwList(state, card) {
    const out = [];
    for (const n of kwNames(state, card)) { const v = kwValue(state, card, n); if (!v) continue; out.push(typeof v === 'number' && v > 1 ? n + ' ' + v : n); }
    return out;
  }

  // ---- Zustands-Erklaerung (explain): Liste {kind: 'might'|'keyword'|'cost'|'status'|'attached'|'counter', text, value, source, sourceId, until}
  const untilLabel = u => u === 'endOfTurn' ? 'End of turn' : u === 'combat' ? 'End of combat' : (!u || u === 'permanent') ? 'permanent' : String(u);
  function explainFor(state, card, me) {
    const out = [], d = defs[card.defId], board = isBoardZone(card.zone), unit = isUnitCard(card);
    const add = (kind, text, value, source, until, sourceId) => out.push({ kind, text, value: value === undefined ? null : value, source: source || null, until: until || null, sourceId: sourceId || null });
    const sgn = n => (n > 0 ? '+' : '') + n;
    const dmod = m => m.srcDef && defs[m.srcDef] ? defs[m.srcDef].name : null;
    if (board && unit) {
      // --- Macht
      for (let i = card.mods.length - 1; i >= 0; i--) if (card.mods[i].baseMight !== undefined) { add('might', 'Base Might becomes ' + card.mods[i].baseMight, card.mods[i].baseMight - (d.might || 0), dmod(card.mods[i]), untilLabel(card.mods[i].until), card.mods[i].srcId); break; }
      if (card.buffed) { let n = 1 + (card.buffExtra || 0); if (plMods(state, card.controller, 'buffBonus').length) n += plMods(state, card.controller, 'buffBonus').reduce((a, x) => a + x.n, 0); add('might', 'Buff: +' + n + ' Might', n, 'Buff', 'permanent'); }
      for (const g of equipmentOf(state, card)) { const n = defs[g.defId].might || 0; if (n) add('might', 'Equipment ' + defs[g.defId].name + ': ' + sgn(n) + ' Might', n * ((defs[card.defId].equipBonusMult && defs[card.defId].equipBonusMult(state, card)) || 1), defs[g.defId].name, 'permanent', g.id); }
      if (card.empowered && d.empoweredMight) add('might', 'Empower: +' + d.empoweredMight + ' Might', d.empoweredMight, 'Empower', 'permanent');
      for (const m of card.mods) { if (m.might) add('might', (m.might > 0 ? 'Bonus ' : 'Penalty ') + sgn(m.might) + ' Might', m.might, dmod(m) || 'Effect', untilLabel(m.until), m.srcId); if (m.floor) add('might', 'Minimum Might ' + m.floor, m.floor, dmod(m) || 'Effect', untilLabel(m.until), m.srcId); }
      if (inCombat(state)) {
        if (card.attacking) { const a = kwValue(state, card, 'Assault'); if (a) add('might', 'Assault (attacking): +' + (a === true ? 1 : a) + ' Might', a === true ? 1 : a, 'Assault', 'End of combat'); }
        if (card.defending) { const sh = kwValue(state, card, 'Shield'); if (sh) add('might', 'Shield (defending): +' + (sh === true ? 1 : sh) + ' Might', sh === true ? 1 : sh, 'Shield', 'End of combat'); }
      }
      for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (!sd.mightMod) continue; const r = sd.mightMod(state, src, card); const v = r && typeof r === 'object' ? (r.delta || 0) : (r || 0); if (v) add('might', (src === card ? 'Own ability' : 'Aura') + ': ' + sgn(v) + ' Might', v, sd.name, 'while active', src.id); }
      // --- Schluesselwoerter
      for (const m of card.mods) if (m.keywords) for (const k of m.keywords) add('keyword', 'Gains ' + k, null, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
      for (const g of equipmentOf(state, card)) { const gv = defs[g.defId].gives; if (gv) for (const k of gv) add('keyword', 'Gains ' + k + ' (Equipment)', null, defs[g.defId].name, 'permanent', g.id); }
      if (RB.Cards.flags.givesHere && isUnitCard(card)) for (const k of equipKws(state, card)) { if (!(equipmentOf(state, card).some(g => (defs[g.defId].gives || []).indexOf(k) >= 0))) add('keyword', 'Gains ' + k + ' (Equipment here)', null, null, 'permanent', null); }
      if (card.empowered && d.empoweredKws) for (const k of d.empoweredKws) add('keyword', 'Gains ' + k + ' (Empower)', null, 'Empower', 'permanent');
      if (RB.Cards.flags.grants && grantDepth === 0) { grantDepth++; try { for (const src of sourceCards(state)) { const sd = defs[src.defId]; if (sd.grants) { const gr = sd.grants(state, src, card); if (gr) for (const k of gr) add('keyword', 'Gains ' + k, null, sd.name, 'while active', src.id); } } } finally { grantDepth--; } }
      // --- Zustaende
      if (card.exhausted) add('status', 'Exhausted', null, null, null);
      if (card.stunned) add('status', 'Stunned: deals no combat damage', null, null, 'End of turn');
      if (getMight(state, card) >= 5) add('status', 'Mighty (Might 5 or more)', null, null, 'while active');
      if (card.attacking) add('status', 'Attacker', null, null, 'End of combat'); if (card.defending) add('status', 'Defender', null, null, 'End of combat');
      if (d.cantMoveToBase) add('status', 'Cannot move to base', null, d.name, 'permanent', card.id);
      for (const m of card.mods) {
        if (m.cantMove) add('status', 'Cannot be moved', null, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
        if (m.damageMult) add('status', 'Takes x' + m.damageMult + ' damage', m.damageMult, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
        if (m.preventNext) add('status', 'The next damage is prevented', null, dmod(m) || 'Effect', 'until next damage', m.srcId);
        if (m.preventAmount > 0) add('status', m.preventAmount + ' damage is prevented', m.preventAmount, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
        if (m.banishOnDeath) add('status', 'If it would die, it is banished instead', null, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
        if (m.killOnDamage) add('status', 'Dies to any damage', null, dmod(m) || 'Effect', untilLabel(m.until), m.srcId);
      }
      if (card.attachedTo) { const h = getCard(state, card.attachedTo); add('attached', 'Attached to ' + (h ? cardName(h) : '?'), null, h ? cardName(h) : null, 'permanent', card.attachedTo); }
      for (const g of equipmentOf(state, card)) add('attached', 'Attached: ' + defs[g.defId].name, null, defs[g.defId].name, 'permanent', g.id);
      // --- Zaehler
      if (card.damage > 0) add('counter', 'Damage: ' + card.damage + ' of ' + getMight(state, card), card.damage, null, 'End of turn');
      if (card.buffed) add('counter', 'Buff counter' + (card.buffExtra ? ' x' + (1 + card.buffExtra) : ''), 1 + (card.buffExtra || 0), 'Buff', 'permanent');
      if (card.empowered) add('counter', 'Empowered' + (card.empowered > 1 ? ' x' + card.empowered : ''), card.empowered, 'Empower', 'permanent');
    } else if (board && isGearCard(card)) {
      if (card.exhausted) add('status', 'Exhausted', null, null, null);
      if (card.attachedTo) { const h = getCard(state, card.attachedTo); add('attached', 'Attached to ' + (h ? cardName(h) : '?'), null, h ? cardName(h) : null, 'permanent', card.attachedTo); const n = d.might || 0; if (n) add('might', 'Gives the unit ' + sgn(n) + ' Might', n, d.name, 'permanent', card.id); if (d.gives) for (const k of d.gives) add('keyword', 'Gives the unit ' + k, null, d.name, 'permanent', card.id); }
      else if (isEquipment(card)) add('status', 'Not attached', null, null, null);
    } else if (card.zone === 'legend' || card.zone === 'championZone') {
      if (card.exhausted) add('status', 'Exhausted', null, null, null);
    } else if (card.zone === 'hand' && card.controller === me && (d.type === 'unit' || d.type === 'spell' || d.type === 'gear')) {
      // --- Kosten der Handkarte: Aufgedrucktes gegen tatsaechliche Kosten, einzelne Quellen soweit bekannt
      const cs = costOf(state, me, card, false), be = d.energy || 0, bp = d.power || 0; let de = cs.energy - be, dp = cs.power - bp, da = cs.any, att = { e: 0, p: 0, a: 0 };
      const push = (r, name, until, id) => { if (!r) return; const e = r.energy || 0, a = r.any || 0, pw = r.power || 0; if (e) { add('cost', 'Energy cost ' + sgn(e), e, name, until, id); att.e += e; } if (pw) { add('cost', 'Power cost ' + sgn(pw), pw, name, until, id); att.p += pw; } if (a) { add('cost', (a > 0 ? 'Additional ' : '') + sgn(a) + ' [A] Power', a, name, until, id); att.a += a; } };
      if (d.costMod) { try { push(d.costMod(costCtx(state, me, card, {})), d.name, 'permanent', card.id); } catch (e) { /* ignore */ } }
      for (const src of sourceCards(state)) {
        const sd = defs[src.defId], cs2 = ctrlOfSource(state, src); try {
          if (sd.costAura && cs2 === me) { const r = sd.costAura(state, src, me, card, {}); if (r && !r.oncePerTurn || (r && !turnFlag(state, 'costOnce:' + src.id))) push(r, sd.name, 'while active', src.id); }
          if (sd.enemyCostAura && foe(cs2, me)) push(sd.enemyCostAura(state, src, me, card, {}), sd.name, 'while active', src.id);
          if (sd.allCostAura) push(sd.allCostAura(state, src, me, card, {}), sd.name, 'while active', src.id);
        } catch (e) { /* Aura braucht Kontext */ }
      }
      const disc = d.type === 'spell' ? spellDiscount(state, me) : 0; if (disc && be >= 1 && !att.e) { add('cost', 'Spells cost ' + disc + ' less', -disc, 'Effect', 'while active'); att.e -= disc; }
      const rest = { e: de - att.e, p: dp - att.p, a: da - att.a };
      if (rest.e || rest.p || rest.a) add('cost', 'Other cost change (Energy ' + sgn(rest.e) + ', Power ' + sgn(rest.p + rest.a) + ')', rest.e + rest.p + rest.a, 'Effect', null);
    }
    if (card.controller === me && (board || card.zone === 'legend')) {   // aktuelle Kosten aktivierter Faehigkeiten (Empower: "kostet [1] weniger je Rune")
      try { abilitiesOf(state, card).forEach(a => { const ab = a.ab; if (!ab || !ab.cost || (!ab.costDyn && !ab.empower)) return; const base = abilityPay(ab), now = abilityPay(ab); abilityDyn(state, card, ab, now); abilityAura(state, me, card, ab, now);
          const de = now.energy - base.energy, da = now.any - base.any; if (de || da) add('cost', (ab.text || 'Ability') + ' now costs ' + now.energy + ' Energy' + (now.any ? ' + ' + now.any + ' Power of any domain' : '') + ' (base cost ' + base.energy + ')', de + da, 'Effect', 'while active'); }); } catch (e) { /* ignore */ }
    }
    return out;
  }
  function cardInfo(defId, o) {
    const d = defs[defId]; if (!d) return null;
    const kws = []; for (const n in d.keywords) { const v = d.keywords[n]; if (v) kws.push(typeof v === 'number' && v > 1 ? n + ' ' + v : n); }
    if (d.enterReady) kws.push('Enter Ready');
    const printed = kws.slice();
    // Mit Spielzustand (cardInfo(defId, {state, cardId})): die tatsaechlichen Schluesselwoerter der Karte jetzt (aufgedruckt + verliehen durch Gear/Auren/Mods/Equipment/Empowered)
    if (o && o.state && o.cardId) { const lc = getCard(o.state, o.cardId); if (lc && lc.defId === defId) { try { const live = kwList(o.state, lc); for (const k of kws) if (!live.some(x => x.split(' ')[0] === k.split(' ')[0])) live.push(k); kws.length = 0; kws.push(...live); } catch (e) { /* aufgedruckte behalten */ } } }
    return { id: d.id, printedKeywords: printed, name: d.name, type: d.type, supertypes: d.supertypes.slice(), domains: d.domains.slice(), energy: d.energy, power: d.power, might: d.might, keywords: kws, textDe: d.text || (d.type === 'unit' ? 'No ability.' : ''), tags: d.tags.slice(),
      code: d.code || null, set: d.set || null, text: d.text || '', rarity: d.rarity || null, imageUrl: d.imageUrl || null, todo: !!d.todo,
      isEquipment: d.type === 'gear' && !!(d.equip || d.tags.indexOf('Equipment') >= 0), mightBonus: d.type === 'gear' ? (d.might || 0) : null, equip: d.equip ? Object.assign({}, d.equip) : null, repeat: !!d.repeat, extraCost: d.extraCost ? Object.assign({}, d.extraCost) : null,
      explain: o && o.state && o.cardId ? explainCard(o.state, o.cardId, o.me === undefined ? 0 : o.me) : [] };   // cardInfo(defId, {state, cardId, me}): Zustandserklaerung dieser Karte im Spiel
  }
  function explainCard(state, cardId, me) {
    const c = getCard(state, cardId); if (!c) return [];
    const hid = (c.zone === 'hand' || c.zone === 'deck') && c.controller !== me; if (hid) return [];
    try { return explainFor(state, c, me); } catch (e) { return []; }
  }
  function viewFor(state, me) {
    const rest = {}; for (const k of Object.keys(state)) if (['tasks', 'pendingTriggers', 'pendingSel', 'delayed', 'rng', 'seed', 'decision', 'mulligan', 'undo', 'undoWhy', 'setup', 'events', 'zmap', 'smap', 'simZ'].indexOf(k) < 0) rest[k] = state[k];
    const v = JSON.parse(JSON.stringify(rest));
    const hid = c => ({ id: c.id, hidden: true, owner: c.owner });
    v.winScore = winScore(state);
    // Spielstart: nur die eigenen Battlefield-Optionen; die Wahl des Gegners ist bis zum Aufdecken nicht sichtbar (state.setup == null danach)
    v.dice = state.dice ? JSON.parse(JSON.stringify(state.dice)) : null;
    v.setup = state.setup ? { stage: state.setup.stage, winner: state.setup.winner, chosen: state.setup.choice.map(x => x !== null), options: state.setup.options[me].slice() } : null;
    // Vor dem Wuerfeln/Battlefield-Wahl: Gegner-Infos (Legende, Champion, Domaenen sind oeffentlich; Hand/Deck/Battlefield-Optionen nicht)
    v.opponentInfo = null;
    if (isTeam(state)) { v.mate = mateOf(state, me); v.opponents = foesOf(state, me); }
    if (state.setup) { const oi = nextP(state, me), op = state.players[oi], ld = op.legend && defs[op.legend.defId], ch = op.championZone && defs[op.championZone.defId];
      v.opponentInfo = { player: oi, name: op.name, deckName: op.deckName || null, deckId: op.deckId || null,
        legend: ld ? { defId: op.legend.defId, name: ld.name } : null, champion: ch ? { defId: op.championZone.defId, name: ch.name } : null,
        domains: ld ? ld.domains.slice() : [] }; }
    v.confirm = (state.confirm || [false, false]).slice(); v.manualPay = (state.manualPay || [false, false]).slice(); v.goldPay = state.players.map((q, p) => goldPayOn(state, p));
    v.events = (state.events || []).filter(e => e.private === undefined || e.private === me || e.pub).map(e => { if (e.private === undefined) return e; const o = e.private === me ? Object.assign({}, e) : Object.assign({ n: e.n, turn: e.turn }, e.pub); delete o.private; delete o.pub; return o; }).map(e => JSON.parse(JSON.stringify(e)));
    v.eventSeq = state.evSeq || 0;
    v.reorderable = reorderInfo(state, me);
    v.canUndo = canUndo(state, me); v.undoReason = undoReason(state, me); delete v.undoWhy;
    const sees = plMods(state, me, 'seeFacedown').length > 0;   // Mod seeFacedown (Scuttle Crab): verdeckte Karten des Gegners sind in diesem Zug sichtbar
    const shown = q => q === me || (ally(q, me) && !!state.players[q].shareHand);   // 2v2: hands are private unless the teammate shows them (CR 491.8.f)
    for (const b of v.battlefields) b.hidden = (b.hidden || []).map(h => (shown(h.owner) || sees) ? h : hid(h));
    for (let i = 0; i < v.players.length; i++) {
      const pl = v.players[i];
      pl.handCount = pl.hand.length; pl.deckCount = pl.deck.length; pl.runeDeckCount = pl.runeDeck.length;
      if (!shown(i)) pl.hand = pl.hand.map(hid);
      if (i !== me) delete pl.neeko;   // Neeko: die drei gewaehlten Legenden sind privat
      pl.deck = pl.deck.map(hid); pl.runeDeck = pl.runeDeck.map(hid);
    }
    v.log = v.log.map(e => {
      if (e.private === undefined) return e;
      const o = Object.assign({}, e); if (e.private !== me) o.text = e.publicText; delete o.private; delete o.publicText; return o;
    });
    v.chain = (v.chain || []).map(it => { const sc = it.cardId ? getCard(state, it.cardId) : null; return Object.assign(it, { sourceName: it.defId && defs[it.defId] ? defs[it.defId].name : (it.text || null), source: sc && state.battlefields.some(b => b.card === sc) ? 'battlefield' : (sc && sc.zone === 'legend' ? 'legend' : 'card') }); });
    v.me = me;
    const dcs = state.decision;
    if (dcs) { if (dcs.player === me) { const dd = JSON.parse(JSON.stringify(dcs)); delete dd.cont; v.decision = dd; } else v.decision = { player: dcs.player, kind: dcs.kind, waiting: true }; } else v.decision = null;
    v.legal = legalActions(state, me);
    // ---- v22 (additiv, nur Anzeige): playCosts[cardId][to] = {energy, power, any, base:{energy,power,any}, ok} - Kosten je Spielort inkl. Ortsrabatte (Hunters' Circle) und ob bezahlbar. Aendert keine Regeln.
    // ---- v24.4 (additiv, nur Anzeige): handCosts[cardId] = aktuelle Energie-/Power-Kosten der Handkarten inkl. costMod/Auren (Find Your Center, Rabatte)
    v.handCosts = {}; try { for (const card of state.players[me].hand) { const c0 = costOf(state, me, card, {}); v.handCosts[card.id] = { energy: c0.energy || 0, power: c0.power || 0 }; } } catch (e) { v.handCosts = {}; }
    v.playCosts = {};
    try { const pl0 = state.players[me]; if (state.active === me && state.phase === 'main' && !state.chain.length && !state.showdown) for (const card of pl0.hand.concat(pl0.championZone ? [pl0.championZone] : [])) {
      const d = defs[card.defId]; const deploy = d.type === 'gear' && !!d.keywords.Deploy; if (d.type !== 'unit' && !deploy) continue;
      const dests = d.type === 'unit' ? unitDestinations(state, me, card, d) : deployDestinations(state, me, card, d); if (!dests || !dests.length) continue;
      const mo = {}; const ex = minExtra(state, me, card, d, undefined, undefined, undefined, mo, false); if (ex < 0) continue; const fx = mo.fx || { reduceEnergy: 0, reducePower: 0, free: false };
      const cf = to => { const c0 = costOf(state, me, card, { to: to || null, accelerate: false, extra: false, hidden: false, ignoreEnergy: fx.free, ignorePower: fx.free, reduceEnergy: fx.reduceEnergy, reducePower: fx.reducePower }); c0.any += ex; return c0; };
      const pick = c => ({ energy: c.energy || 0, power: c.power || 0, any: c.any || 0 }); const base = pick(cf(null)); const m = {};
      for (const to of dests) { const c = cf(to); m[to] = Object.assign(pick(c), { base: base, ok: canPay(state, me, c, payKind(card)), short: 0 }); }
      v.playCosts[card.id] = m; } } catch (e) { v.playCosts = {}; }
    const playIds = new Set(v.legal.filter(a => a.type === 'play').map(a => a.cardId)), moveIds = new Set();
    for (const a of v.legal) if (a.type === 'move') for (const id of a.unitIds) moveIds.add(id);
    const comp = {};
    const add = (c, isHandLike) => {
      const d = defs[c.defId];
      const e = { might: (isUnitCard(c) && (c.zone === 'base' || isBfId(c.zone))) ? getMight(state, c) : (d.might || 0), keywords: kwList(state, c), canPlay: playIds.has(c.id), canMove: moveIds.has(c.id) };
      if (isUnitCard(c) && (c.zone === 'base' || isBfId(c.zone))) { const eq = equipmentOf(state, c); e.mighty = e.might >= 5; e.equipment = eq.map(g => g.id); e.equipBonus = equipBonus(state, c); if (c.unitGear) e.unitGear = true; }
      if (isHandLike && (d.type === 'unit' || d.type === 'spell' || d.type === 'gear')) { const cs = costOf(state, me, c, false); e.cost = { energy: cs.energy, power: cs.power }; }
      comp[c.id] = e;
    };
    for (const u of unitsOnBoard(state)) add(u, false);
    for (const g of gearOnBoard(state)) if (!g.unitGear && !isDualUnitGear(g)) comp[g.id] = { might: 0, keywords: kwList(state, g), canPlay: false, canMove: false, isEquipment: isEquipment(g), attachedTo: g.attachedTo || null, mightBonus: defs[g.defId].might || 0 };
    for (const b of state.battlefields) for (const h of (b.hidden || [])) if (h.owner === me) comp[h.id] = { might: defs[h.defId].might || 0, keywords: kwList(state, h), canPlay: playIds.has(h.id), canMove: false };
    for (const c of state.players[me].hand) add(c, true);
    for (const c of state.players[me].trash) if (playIds.has(c.id)) {   // aus dem Trash spielbar (Flow, verliehenes Flow, Alternativkosten): tatsaechliche Kosten dieser Spielweise
      const al = altCostOf(state, me, c); if (!al) continue; const cs = costOf(state, me, c, { alt: al }); comp[c.id] = Object.assign(comp[c.id] || { might: defs[c.defId].might || 0, keywords: kwList(state, c), canPlay: true, canMove: false }, { cost: { energy: cs.energy, power: cs.power + cs.any }, flow: !!al.flow });
    }
    if (state.players[me].championZone) add(state.players[me].championZone, true);
    for (let q = 0; q < state.players.length; q++) if (q !== me && state.players[q].championZone) add(state.players[q].championZone, false);
    // explain je Karte (Brett, Gear, eigene Hand, Legenden, Champion)
    const exp = (c, create) => { if (!c) return; let ex; try { ex = explainFor(state, c, me); } catch (e) { ex = []; } if (comp[c.id]) comp[c.id].explain = ex; else if (create && ex.length) comp[c.id] = { explain: ex }; };
    for (const id of Object.keys(comp)) exp(getCard(state, id), false);
    for (let i = 0; i < state.players.length; i++) { exp(state.players[i].legend, true); for (const x of (state.players[i].extraLegends || [])) exp(x, true); }
    for (const b of state.battlefields) for (const g of (b.gear || [])) exp(g, true);
    // Aktuelle Kosten aktivierter Faehigkeiten eigener Karten (nach costDyn/Auren): computed[id].abilityCost = [{idx, energy, power, any}] (nur Faehigkeiten mit Kosten)
    for (const c of [].concat(unitsOnBoard(state), gearOnBoard(state), [state.players[me].legend], state.players[me].extraLegends || [])) {
      if (!c || c.controller !== me) continue; let list = null;
      try { list = abilitiesOf(state, c).map(a => { const ab = a.ab, pc = ab && ab.cost ? abilityPay(ab) : null; if (!pc) return null; abilityDyn(state, c, ab, pc); abilityAura(state, me, c, ab, pc); return { idx: a.idx, energy: pc.energy, power: pc.power, any: pc.any }; }).filter(Boolean); } catch (e) { list = null; }
      if (list && list.length) (comp[c.id] = comp[c.id] || {}).abilityCost = list;
      // Zusaetzliche Faehigkeiten (verliehen / kopiert / dupliziert / bis Zugende): computed[id].abilityExtra = [{idx, text, src}], idx wie in legalActions ({ability})
      try { const nb = ((defs[c.defId] || {}).activated || []).length, all = abilitiesOf(state, c); if (all.length > nb) (comp[c.id] = comp[c.id] || {}).abilityExtra = all.slice(nb).map(a => ({ idx: a.idx, text: String((a.ab && a.ab.text) || ''), src: a.defId, equip: !!(a.ab && /^\s*equip/i.test(String(a.ab.text || ''))) })); } catch (e) { /* ignorieren */ }
    }
    v.computed = comp;
    return v;
  }
  // Invarianten-Pruefung (fuer Tests): liefert Liste von Fehlertexten
  function checkInvariants(state) {
    const errs = []; const seen = new Map();
    const reg = (c, where) => { if (seen.has(c.id)) errs.push('Card ' + c.id + ' duplicated: ' + seen.get(c.id) + ' and ' + where); else seen.set(c.id, where); };
    for (let p = 0; p < state.players.length; p++) {
      const pl = state.players[p]; let main = 0, runes = 0; if (p === 0) for (const q of state.players) q._main = 0;
      reg(pl.legend, 'legend' + p); for (const x of (pl.extraLegends || [])) { reg(x, 'extraLegend' + p); if (x.zone !== 'legend') errs.push('Zusatzlegende falsche Zone ' + x.id); }
      if (pl.championZone) { reg(pl.championZone, 'championZone' + p); main++; if (pl.championZone.zone !== 'championZone') errs.push('championZone-Zone falsch'); }
      for (const z of ['hand', 'deck', 'trash', 'banished', 'base', 'runes', 'runeDeck']) for (const c of pl[z]) {
        reg(c, z + p);
        if (c.zone !== z) errs.push('Zone ' + c.zone + ' != Container ' + z + ' (' + c.id + ')');
        if (z === 'runes' || z === 'runeDeck') runes++; else if (!c.token) { if (z === 'base') state.players[c.owner]._main = (state.players[c.owner]._main || 0) + 1; else main++; }   // Basis: nach Besitzer zaehlen (Kontrollwechsel)
        if (c.token && z !== 'base') errs.push('Token in ' + z);
        if (z === 'base' && c.controller !== p) errs.push('Base card with wrong controller');
        if (c.owner !== p && !c.token && z !== 'base') errs.push('Besitzer falsch in ' + z);
      }
      if (pl.points < 0) errs.push('negative points');
      if (runes !== 12) errs.push('Rune count ' + runes + ' (player ' + p + ')');
      pl._main = (pl._main || 0) + main;
    }
    for (const b of state.battlefields) {
      reg(b.card, 'bfcard' + b.id);
      for (const u of b.units) { reg(u, b.id); if (u.zone !== b.id) errs.push('bf-Zone falsch ' + u.id); if (u.owner !== undefined && !u.token) state.players[u.owner]._main++; }
      for (const g of (b.gear || [])) { reg(g, b.id); if (g.zone !== b.id || !isGearCard(g)) errs.push('bf gear zone wrong ' + g.id); if (!g.token) state.players[g.owner]._main++; if (!defs[g.defId].keywords.Deploy) errs.push('Gear without Deploy at a battlefield ' + g.id); }
      for (const h of (b.hidden || [])) { reg(h, 'hidden' + b.id); if (h.zone !== 'hidden' || h.hiddenAt !== b.id) errs.push('Hidden-Zone falsch ' + h.id); if (h.controller !== h.owner) errs.push('Hidden-Controller'); if (b.controller !== h.owner) errs.push('Hidden bei fremdem Battlefield ' + h.id); state.players[h.owner]._main++; }
    }
    for (const it of state.chain) if (it.card) { reg(it.card, 'chain'); if (!it.card.token) state.players[it.card.owner]._main++; }
    for (const t of state.tasks) if (t.card) { reg(t.card, 'task'); state.players[t.card.owner]._main++; }
    for (let p = 0; p < state.players.length; p++) { if (state.players[p]._main !== 40) errs.push('Main deck cards player ' + p + ': ' + state.players[p]._main); delete state.players[p]._main; }
    for (let p = 0; p < state.players.length; p++) for (const g of state.players[p].base) if (g.attachedTo) {
      const ho = getCard(state, g.attachedTo);
      if (!isGearCard(g)) errs.push('attachedTo on non-gear ' + g.id); else if (!ho || !isUnitCard(ho) || !isBoardZone(ho.zone)) errs.push('Gear ' + g.id + ' is attached to a unit that is not on the board (' + g.attachedTo + ')');
    }
    for (let p = 0; p < state.players.length; p++) for (const z of ['hand', 'trash', 'deck', 'banished']) for (const c of state.players[p][z]) if (c.attachedTo) errs.push('attachedTo outside the board: ' + c.id);
    if (state.phase !== 'gameover' && !state.decision) errs.push('No decision pending');
    if (state.phase === 'gameover' && state.decision) errs.push('Entscheidung trotz Spielende');
    for (const b of state.battlefields) for (const u of b.units) if (b.controller !== null && !(b.controller >= 0 && b.controller < state.players.length)) errs.push('controller');
    if (isTeam(state)) {
      for (let p = 0; p < 2; p++) if (state.players[p].points !== state.players[p + 2].points) errs.push('team points differ');
      for (const b of state.battlefields) { const who = b.units.map(u => u.controller); if (who.some(q => who.some(r => q !== r && ally(q, r)))) errs.push('units of teammates at ' + b.id); }
    }
    return errs;
  }

  function setShareHand(state, p, v) { state.players[p].shareHand = !!v; EV(state, { type: 'shareHand', player: p, on: !!v }); }
  // 2v2 deck rules: CR 491.8.h (no shared Champion Legend), 491.8.i (no shared battlefields), Tournament ban list (Standard + Master Yi, Wuju Bladesman)
  const BANNED_2V2 = /^Master Yi, Wuju Bladesman$/i;
  function teamDeckErrors(dks) {
    const errs = [];
    dks.forEach((dk, p) => { if (!dk) return; const l = defs[dk.legend]; if (l && BANNED_2V2.test(l.name)) errs.push('Player ' + (p + 1) + ': ' + l.name + ' is banned in 2v2.'); });
    for (const [a, b] of [[0, 2], [1, 3]]) {
      const x = dks[a], y = dks[b]; if (!x || !y) continue;
      const nm = id => (defs[id] || {}).name || id;
      if (nm(x.legend) === nm(y.legend)) errs.push('Teammates ' + (a + 1) + ' and ' + (b + 1) + ' may not use the same Legend (' + nm(x.legend) + ').');
      const dup = x.battlefields.map(nm).filter(n => y.battlefields.map(nm).indexOf(n) >= 0);
      if (dup.length) errs.push('Teammates ' + (a + 1) + ' and ' + (b + 1) + ' may not use the same battlefields (' + dup.join(', ') + ').');
    }
    return errs;
  }
  const Engine = {
    teamDeckErrors, setShareHand,
    createGame, applyAction, canUndo, legalActions, viewFor, clone, setConfirmAlways: setConfirm, setManualPay, setGoldPay, explainCard, getMight: (s, c) => getMight(s, c), hasKeyword: (s, c, k) => kwValue(s, c, k), cardInfo,
    canAfford: (s, p, cost) => canAffordPublic(s, p, cost), checkInvariants, WIN, winScore,
    // Interna fuer Tests/Werkzeuge
    _: { run, resolveTop, cleanup, newCard, getCard, unitsOnBoard, draw, fire, L, costOf, canPay, planPay, pay, playOptions, validAssign, hasAssignChoice, suggestAssign, E, rand, shuffle, kwList, getBf, conquer, startShowdown, killUnit, abilityTimingOk, spellDiscount,
      kwValue, abilitiesOf, buildZoneMapForTests: buildZoneMap, grantsAccelerate, altCostOf, activateActions, hideActions, playCardEffect, effectDestinations, tokenDestinations, winScore, grantedKws, tierOf, sideInfo, resetPool }
  };
  RB.Engine = Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);

