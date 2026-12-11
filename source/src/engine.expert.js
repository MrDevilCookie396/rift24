(function (root) { const RB = root.RB = root.RB || {};
  if (!RB.Engine && typeof require === 'function') { try { require('./engine.js'); } catch (e) { /* Browser: vorher geladen */ } }
  if (!RB.Session && typeof require === 'function') { try { require('./session.js'); } catch (e) { /* ignore */ } }
  if (RB.Expert) return;
  // RB.Expert - Experten-Modus: manuelle Korrekturen bei Regelfehlern, mehr Rueckgaengig (Zeitleiste), Zustand speichern/laden.
  //
  //  * Aktion {type:'expert', op:'move'|'ready'|'damage'|'mod'|'unmod'|'kw'|'counter'|'points'|'pool'|'bfControl'|'chainRemove'|'chainMove'|'turn'|'create'|'shuffle'|'reveal'|'abort'|'endShowdown'|'jump'|'load', ...}
  //    laeuft durch Engine.applyAction (Undo-Snapshot, rotes Log "Experte: ...", Online-Sync ueber die normale View). Aktion {type:'expertMode', on} schaltet den Modus.
  //    Online muessen beide Spieler zustimmen (Zustimmung = eigenes expertMode on; Modus gilt erst, wenn beide zugestimmt haben); Ausschalten gilt sofort.
  //  * Zeitleiste: jede Aktion eines getrackten Spiels (Engine.createGame) wird ausserhalb des Zustands protokolliert (WeakMap). Ein Snapshot alle SNAP_N Eintraege,
  //    der Zustand an Stelle k = naechster Snapshot + deterministischer Replay. "Zurueck zu hier" haengt einen 'restore'-Eintrag an (nichts geht verloren, auch Vorwaerts geht).
  //  * view.expert = {on, consent, online, me, len, list:[{i,p,t,lbl,k}], deck, runeDeck}
  const Engine = RB.Engine, defs = RB.Cards.defs, I = Engine._, E = I.E;
  const SNAP_N = 30, MAX_ENTRIES = 8000, ZONES = ['hand', 'deck', 'trash', 'banished', 'base', 'runes', 'runeDeck', 'championZone'];
  const origApply = Engine.applyAction, origCreate = Engine.createGame, origView = Engine.viewFor, origInv = Engine.checkInvariants, origConf = Engine.setConfirmAlways, origMan = Engine.setManualPay;
  const H = new WeakMap(), CTX = { online: false };
  const fail = error => ({ ok: false, error });
  const other = p => 1 - p;
  const isBf = z => typeof z === 'string' && /^bf[0-9]$/.test(z);
  const isBoard = z => z === 'base' || isBf(z);
  const pn = (state, p) => state.players[p].name;
  const nm = c => defs[c.defId].name;
  const clone = x => JSON.parse(JSON.stringify(x));
  const snapJSON = state => JSON.stringify(state, function (k, v) { return this === state && (k === 'events' || k === 'evSeq') ? undefined : v; });
  const lastN = state => state.log.length ? state.log[state.log.length - 1].n : 0;
  const int = (x, lo, hi) => (typeof x === 'number' && isFinite(x) && Math.floor(x) === x && x >= lo && x <= hi);
  const ZN = { hand: 'Hand', deck: 'Deck', trash: 'Trash', banished: 'Banished', base: 'Base', runes: 'Runes', runeDeck: 'Rune deck', championZone: 'Champion Zone', legend: 'Legend', hidden: 'hidden', chain: 'Chain', void: 'out of the game' };
  const bfName = (state, id) => { const b = I.getBf(state, id); return b ? nm(b.card) : id; };
  const zl = (state, z) => isBf(z) ? bfName(state, z) : (ZN[z] || z);
  const HIDDEN_Z = z => z === 'hand' || z === 'deck' || z === 'runeDeck' || z === 'hidden';
  const UNTIL = { endOfTurn: 'until end of turn', combat: 'until end of combat', permanent: 'permanent' };

  // ------------------------------------------------------------ Verfolgung (Zeitleiste)
  function track(state, opts) {
    const h = { entries: [], snaps: { 0: snapJSON(state) }, mode: { on: false, consent: [false, false] }, online: !!(opts && opts.online !== undefined ? opts.online : CTX.online), busy: false };
    H.set(state, h); return h;
  }
  function rebase(state) { const h = H.get(state) || track(state); h.entries = []; h.snaps = { 0: snapJSON(state) }; return h; }
  function record(state, h, e) {
    if (h.entries.length >= MAX_ENTRIES) { const m = h.mode, o = h.online; rebase(state); h = H.get(state); h.mode = m; h.online = o; }
    h.entries.push(e); const i = h.entries.length;
    if (e.k === 'restore' || i % SNAP_N === 0) h.snaps[i] = snapJSON(state);
  }
  function labelFor(state, p, a, nb) {
    const out = [];
    for (let i = state.log.length - 1; i >= 0 && state.log[i].n > nb; i--) { const e = state.log[i]; const t = e.private !== undefined ? e.publicText : e.text; if (t) out.unshift(t); }
    if (out.length) { let s = out.slice(0, 2).join(' · '); if (out.length > 2) s += ' …'; return s.length > 110 ? s.slice(0, 107) + '…' : s; }
    return ({ endTurn: 'Turn ended', pass: 'Pass', undo: 'Undo', choose: 'Selection', option: 'Option chosen', cancel: 'Cancel', move: 'Unit moved', play: 'Card played', activate: 'Ability' })[a.type] || String(a.type);
  }
  // Zustand vor Eintrag k rekonstruieren (naechster Snapshot <= k + Replay)
  function stateAt(h, k) {
    let s = 0; for (const key of Object.keys(h.snaps)) { const n = +key; if (n <= k && n > s) s = n; }
    const tmp = JSON.parse(h.snaps[s]); h.busy = true;
    try {
      for (let i = s; i < k; i++) { const r = applyEntry(tmp, h.entries[i]); if (r && r.ok === false) throw new Error('Replay bei Schritt ' + (i + 1) + ' fehlgeschlagen: ' + r.error); }
    } finally { h.busy = false; }
    return tmp;
  }
  function applyEntry(state, e) {
    if (e.k === 'restore') { loadInto(state, JSON.parse(e.json), e.p, e.msg); return { ok: true }; }
    if (e.k === 'sys') { (e.fn === 'confirm' ? origConf : origMan)(state, e.p, e.v); return { ok: true }; }
    if (e.a.type === 'expert') return expertApply(state, e.p, e.a);
    return origApply(state, e.p, e.a);
  }
  function replaceState(state, parsed, keep) {
    for (const k of Object.keys(state)) delete state[k];
    Object.assign(state, parsed);
    state.events = keep.events || []; state.evSeq = keep.evSeq || 0;
    if (keep.names) parsed.players.forEach((pl, i) => { if (keep.names[i]) pl.name = keep.names[i]; });
    if (keep.confirm) state.confirm = keep.confirm; if (keep.manualPay) state.manualPay = keep.manualPay;
  }
  function loadInto(state, parsed, p, msg) {
    const keep = { events: state.events, evSeq: state.evSeq, names: state.players.map(x => x.name), confirm: state.confirm, manualPay: state.manualPay };
    replaceState(state, parsed, keep);
    state.evSeq = (state.evSeq || 0) + 1; state.events.push({ n: state.evSeq, turn: state.turn, type: 'undo', player: p, sourceId: null, targetIds: [], amount: null, from: null, to: null, cardName: null }); if (state.events.length > 400) state.events.splice(0, 100);
    I.L(state, p, 'Expert: ' + msg + ' (' + pn(state, p) + ')', { kind: 'expert' });
  }

  // ------------------------------------------------------------ Karten finden / verschieben (ohne Ausloeser)
  function* allCards(state) {
    for (let p = 0; p < 2; p++) {
      const pl = state.players[p];
      yield pl.legend; for (const x of (pl.extraLegends || [])) yield x; if (pl.championZone) yield pl.championZone;
      for (const z of ['hand', 'base', 'trash', 'runes', 'deck', 'banished', 'runeDeck']) for (const c of pl[z]) yield c;
    }
    for (const b of state.battlefields) { yield b.card; for (const u of b.units) yield u; for (const g of (b.gear || [])) yield g; for (const h of (b.hidden || [])) yield h; }
    for (const it of state.chain) if (it.card) yield it.card;
    for (const t of state.tasks) if (t.card) yield t.card;
  }
  function locate(state, card) {
    const z = card.zone; let arr = null;
    if (isBf(z)) { const b = I.getBf(state, z); if (b) arr = (defs[card.defId].type === 'gear' && !card.unitGear) ? (b.gear || []) : b.units; }
    else if (z === 'hidden') { const b = I.getBf(state, card.hiddenAt); if (b) arr = b.hidden; }
    else if (z === 'base') arr = state.players[card.controller].base;
    else if (z === 'hand' || z === 'deck' || z === 'trash' || z === 'banished' || z === 'runes' || z === 'runeDeck') arr = state.players[card.owner][z];
    else if (z === 'championZone') return state.players[card.owner].championZone === card ? { single: true } : null;
    if (arr && arr.indexOf(card) >= 0) return { arr };
    return null;
  }
  function resetCard(card) {   // wie Engine.resetCard (Zonenwechsel)
    card.damage = 0; card.buffed = false; card.stunned = false; card.mods = []; card.attacking = false; card.defending = false; card.exhausted = false; card.faceDown = false;
    if (card.unitGear) delete card.unitGear; if (card.buffExtra) card.buffExtra = 0; if (card.moves) card.moves = 0; if (card.damageKill) card.damageKill = false; if (card.showed) delete card.showed; if (card.playUntil) delete card.playUntil; if (card.lastDmg) card.lastDmg = null; if (card.deathPending) card.deathPending = false; if (card.empowered) delete card.empowered; if (card.ctlUntil) card.ctlUntil = null; if (card.mighty !== undefined) delete card.mighty; if (card.attachedTo) delete card.attachedTo;
    if (card.copyGear !== undefined) { if (!card.token && card.copyOf) card.defId = card.copyOf; delete card.copyGear; if (!card.token) delete card.copyOf; }
    if (card.named) delete card.named; if (card.mightHi !== undefined) delete card.mightHi; if (card.hiddenAt) { card.hiddenAt = null; card.hiddenTurn = 0; }
  }
  function quietUnattach(state, gear) {
    if (!gear.attachedTo) return; const uid = gear.attachedTo; delete gear.attachedTo;
    const hu = I.getCard(state, uid); if (hu && hu.copyGear === gear.id) { if (hu.copyOf) hu.defId = hu.copyOf; delete hu.copyOf; delete hu.copyGear; }
  }
  function releaseAll(state, unit) { for (let q = 0; q < 2; q++) for (const g of state.players[q].base) if (g.attachedTo === unit.id) quietUnattach(state, g); }
  const isUnitC = c => { const t = defs[c.defId].type; return t === 'unit' || t === 'token' || !!c.unitGear; };

  // Pruefung eines Zonenziels; liefert Fehlertext oder null
  function checkDest(state, card, d, fresh) {
    const z = d.zone, t = defs[card.defId].type;
    if (!fresh) { if (!locate(state, card)) return 'This card cannot be moved (' + (ZN[card.zone] || card.zone) + ').'; if (card.zone === 'legend') return 'Legends cannot be moved.'; }
    if (t === 'legend' || t === 'battlefield') return 'Legends and battlefields cannot be moved.';
    if (z === 'void') return (card.token || card.exp) ? null : 'Only tokens and created cards can be removed.';
    if (ZONES.indexOf(z) < 0 && !(isBf(z) && I.getBf(state, z))) return 'Unbekannte Zone.';
    if (d.ctrl !== undefined && d.ctrl !== 0 && d.ctrl !== 1) return 'Invalid controller.';
    if (t === 'rune') return (z === 'runes' || z === 'runeDeck') ? null : 'Runes belong only in the runes or the rune deck.';
    if (z === 'runes' || z === 'runeDeck') return 'Only runes belong in the runes or the rune deck.';
    if (card.token) return isBoard(z) ? null : 'Tokens exist only on the board (or they are removed).';
    if (z === 'championZone') { const pl = state.players[card.owner]; if (t !== 'unit') return 'Only a unit belongs in the Champion Zone.'; if (pl.championZone && pl.championZone !== card) return 'The Champion Zone is occupied.'; return null; }
    if (isBoard(z)) {
      if (t === 'spell') return 'Spells cannot go onto the board.';
      if (t === 'gear' && isBf(z) && !defs[card.defId].keywords.Deploy) return 'Gear can only be at a battlefield with [Deploy].';
    }
    return null;
  }
  // Karte ohne Ausloeser in eine Zone legen. d: {zone, pos:'top'|'bottom'|'random', ctrl, exhausted}
  function place(state, card, d, fresh) {
    const z = d.zone, wasBoard = !fresh && isBoard(card.zone);
    if (!fresh) {
      if (wasBoard && isBoard(z)) { /* Brett -> Brett: Schaden/Buff/Anlegen bleiben */ }
      else { if (wasBoard) { if (isUnitC(card)) releaseAll(state, card); else quietUnattach(state, card); } }
      const loc = locate(state, card);
      if (loc.arr) loc.arr.splice(loc.arr.indexOf(card), 1); else if (loc.single) state.players[card.owner].championZone = null;
      if (!(wasBoard && isBoard(z))) resetCard(card);
    } else resetCard(card);
    if (z === 'void') { card.zone = 'void'; return; }
    const pl = state.players[card.owner];
    card.zone = z;
    if (z === 'base') { const c = d.ctrl !== undefined ? d.ctrl : (wasBoard ? card.controller : card.owner); card.controller = c; state.players[c].base.push(card); }
    else if (isBf(z)) {
      const c = d.ctrl !== undefined ? d.ctrl : (wasBoard ? card.controller : card.owner), b = I.getBf(state, z); card.controller = c;
      (defs[card.defId].type === 'gear' && !card.unitGear ? (b.gear = b.gear || []) : b.units).push(card);
      if (b.controller === null && isUnitC(card) && !b.units.some(u => u.controller !== c)) b.controller = c;   // Einheit ohne Kontrolleur am Battlefield: Kontrolle folgt
    } else if (z === 'championZone') { card.controller = card.owner; pl.championZone = card; }
    else {
      card.controller = card.owner;
      if (z === 'deck' || z === 'runeDeck') { const arr = pl[z], pos = d.pos || 'top'; if (pos === 'bottom') arr.push(card); else if (pos === 'random') arr.splice(Math.floor(E.rand(state) * (arr.length + 1)), 0, card); else arr.unshift(card); }
      else pl[z].push(card);
    }
    if (d.exhausted !== undefined) card.exhausted = !!d.exhausted;
  }

  // ------------------------------------------------------------ Operationen: Rueckgabe {text, hide} oder {err}
  const OPS = {};
  const err = text => ({ err: text });
  const needCard = (state, a) => { const c = typeof a.id === 'string' ? I.getCard(state, a.id) : null; return c || null; };
  const KWSET = () => { const o = {}; for (const k in defs) { const kw = defs[k].keywords; if (kw) for (const x in kw) o[x] = 1; } return Object.keys(o).sort(); };

  OPS.move = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.');
    if (c.zone === 'chain') return err('Edit cards on the chain via "Chain: remove item".');
    const d = { zone: a.zone, pos: a.pos, ctrl: a.ctrl, exhausted: a.exhausted };
    const e = checkDest(state, c, d, false); if (e) return err(e);
    const from = c.zone, fromOwner = c.owner;
    place(state, c, d, false);
    const to = c.zone;
    const where = zl(state, from) + ' → ' + zl(state, to) + (to === 'deck' || to === 'runeDeck' ? ' (' + ({ top: 'top', bottom: 'bottom', random: 'random' }[d.pos || 'top'] || 'top') + ')' : '') + (isBoard(to) && c.controller !== c.owner ? ' (control: ' + pn(state, c.controller) + ')' : '');
    const priv = HIDDEN_Z(from) && HIDDEN_Z(to);
    return { text: (priv ? 'Card' : nm(c)) + ' moved from ' + where, hide: priv ? 'A card (' + where + ') was moved' : null, owner: fromOwner };
  };
  OPS.ready = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.');
    if (['hand', 'deck', 'trash', 'banished', 'runeDeck', 'chain', 'void'].indexOf(c.zone) >= 0) return err('Only cards in play can be ready/exhausted.');
    c.exhausted = !!a.exhausted; return { text: nm(c) + ' is set to ' + (c.exhausted ? 'exhausted' : 'ready') };
  };
  OPS.damage = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (!isBoard(c.zone)) return err('Damage exists only on the board.');
    if (!int(a.n, 0, 99)) return err('Invalid damage.'); const old = c.damage || 0; c.damage = a.n; return { text: 'Damage of ' + nm(c) + ': ' + old + ' → ' + a.n };
  };
  OPS.mod = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (!isBoard(c.zone)) return err('Modifiers only on the board.');
    const until = a.until || 'endOfTurn'; if (!UNTIL[until]) return err('Invalid duration.');
    const m = { until, exp: true };
    if (a.might !== undefined && a.might !== 0) { if (!int(a.might, -30, 30)) return err('Invalid Might.'); m.might = a.might; }
    if (a.keywords) { const ks = KWSET(); if (!Array.isArray(a.keywords) || !a.keywords.length || a.keywords.some(k => typeof k !== 'string' || ks.indexOf(k.split(' ')[0]) < 0)) return err('Unknown keyword.'); m.keywords = a.keywords.slice(0, 4); }
    if (m.might === undefined && !m.keywords) return err('Nothing to change.');
    c.mods.push(m);
    return { text: nm(c) + ': ' + (m.might ? (m.might > 0 ? '+' : '') + m.might + ' Might ' : '') + (m.keywords ? m.keywords.join(', ') + ' ' : '') + '(' + UNTIL[until] + ')' };
  };
  OPS.unmod = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (!int(a.index, 0, c.mods.length - 1)) return err('Modifier not found.');
    const m = c.mods.splice(a.index, 1)[0]; return { text: 'Modifier ' + (m.might ? (m.might > 0 ? '+' : '') + m.might + ' Might' : m.keywords ? m.keywords.join(', ') : 'Effect') + ' of ' + nm(c) + ' removed' };
  };
  OPS.kw = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (!isBoard(c.zone)) return err('Keywords only on the board.');
    if (KWSET().indexOf(a.kw) < 0) return err('Unknown keyword.');
    const until = a.until || 'permanent'; if (!UNTIL[until]) return err('Invalid duration.');
    if (a.give) { c.mods.push({ keywords: [a.kw], until, exp: true }); return { text: nm(c) + ' gains [' + a.kw + '] (' + UNTIL[until] + ')' }; }
    const v = E.hasKeyword(state, c, a.kw); if (!v) return err(nm(c) + ' does not have [' + a.kw + '].');
    c.mods.push({ keywords: [a.kw + ' -' + (v === true ? 1 : v)], until, exp: true }); return { text: nm(c) + ' loses [' + a.kw + '] (' + UNTIL[until] + ')' };
  };
  OPS.counter = (state, p, a) => {
    if (a.kind === 'xp') {
      if (a.player !== 0 && a.player !== 1) return err('Invalid player.'); if (!int(a.n, 0, 99)) return err('Invalid value.');
      const pl = state.players[a.player], old = pl.xp || 0; pl.xp = a.n; return { text: 'XP of ' + pn(state, a.player) + ': ' + old + ' → ' + a.n };
    }
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (!isBoard(c.zone)) return err('Counters only on the board.');
    if (a.kind === 'buff') { if (!int(a.n, 0, 9)) return err('Invalid value.'); const old = c.buffed ? 1 + (c.buffExtra || 0) : 0; c.buffed = a.n > 0; c.buffExtra = a.n > 1 ? a.n - 1 : 0; return { text: 'Buff of ' + nm(c) + ': ' + old + ' → ' + a.n }; }
    if (a.kind === 'stun') { c.stunned = !!a.n; return { text: nm(c) + (c.stunned ? ' is stunned' : ' is no longer stunned') }; }
    return err('Unknown counter.');
  };
  OPS.points = (state, p, a) => {
    if (a.player !== 0 && a.player !== 1) return err('Invalid player.'); if (!int(a.n, 0, 99)) return err('Invalid score.');
    const pl = state.players[a.player], old = pl.points; pl.points = a.n; return { text: 'Points of ' + pl.name + ': ' + old + ' → ' + a.n };
  };
  OPS.pool = (state, p, a) => {
    if (a.player !== 0 && a.player !== 1) return err('Invalid player.'); if (!int(a.n, 0, 99)) return err('Invalid value.');
    const pool = state.players[a.player].pool, k = a.key, doms = RB.Cards.DOMAINS.concat('any');
    if (k === 'energy' || k === 'spellEnergy' || k === 'unitEnergy') { const old = pool[k] || 0; pool[k] = a.n; return { text: (k === 'energy' ? 'Energy' : k === 'spellEnergy' ? 'Spell energy' : 'Unit energy') + ' of ' + pn(state, a.player) + ': ' + old + ' → ' + a.n }; }
    if (doms.indexOf(k) >= 0) { const old = pool.power[k] || 0; pool.power[k] = a.n; return { text: 'Power (' + (k === 'any' ? 'any' : k) + ') of ' + pn(state, a.player) + ': ' + old + ' → ' + a.n }; }
    return err('Unbekannter Pool.');
  };
  OPS.bfControl = (state, p, a) => {
    const b = I.getBf(state, a.bf); if (!b) return err('Battlefield not found.');
    if (a.ctrl !== null && a.ctrl !== 0 && a.ctrl !== 1) return err('Invalid controller.');
    b.controller = a.ctrl; if (a.ctrl === null) b.contested = false;
    return { text: 'Control of ' + nm(b.card) + ': ' + (a.ctrl === null ? 'nobody' : pn(state, a.ctrl)) };
  };
  OPS.chainRemove = (state, p, a) => {
    const i = state.chain.findIndex(x => x.id === a.itemId); if (i < 0) return err('Chain item not found.');
    const it = state.chain[i], to = a.to || 'trash'; if (['trash', 'hand', 'banished', 'deck'].indexOf(to) < 0) return err('Invalid target.');
    if (it.card) { const c = it.card, d = { zone: c.token ? 'void' : to, pos: 'top' }; const e = checkDest(state, c, d, true); if (e) return err(e); place(state, c, d, true); }
    state.chain.splice(i, 1); state.passes = 0;
    state.priority = state.chain.length ? state.chain[state.chain.length - 1].controller : (state.showdown ? state.showdown.focus : state.active);
    return { text: 'Chain item ' + (it.defId ? nm({ defId: it.defId }) : (it.text || 'Ability')) + ' removed' + (it.card ? ' (card → ' + zl(state, it.card.zone) + ')' : '') };
  };
  OPS.chainMove = (state, p, a) => {
    const i = state.chain.findIndex(x => x.id === a.itemId); if (i < 0) return err('Chain item not found.');
    if (!int(a.to, 0, state.chain.length - 1)) return err('Invalid position.'); if (a.to === i) return err('Schon an dieser Stelle.');
    const it = state.chain.splice(i, 1)[0]; state.chain.splice(a.to, 0, it); state.passes = 0; state.priority = other(state.chain[state.chain.length - 1].controller);
    return { text: 'Chain reordered: ' + (it.defId ? nm({ defId: it.defId }) : (it.text || 'Ability')) + ' to position ' + (a.to + 1) + ' of ' + state.chain.length };
  };
  const PHASES = { awaken: 'Erwachen', beginning: 'Beginn', channel: 'Kanalisieren', draw: 'Ziehen', main: 'Hauptphase', ending: 'Ende' };
  OPS.turn = (state, p, a) => {
    if (a.active !== 0 && a.active !== 1) return err('Invalid player.');
    const ph = a.phase || 'main'; if (!PHASES[ph]) return err('Invalid phase.');
    if (a.turn !== undefined && !int(a.turn, 1, 999)) return err('Invalid turn number.');
    if (state.showdown || state.chain.length) return err('End the chain and showdown first (Chain: remove item / End showdown).');
    const d = state.decision; if (d && d.kind !== 'main' && d.kind !== 'priority') return err('Erst die offene Entscheidung abbrechen („Effekt abbrechen“).');
    state.active = a.active; state.phase = ph; if (a.turn !== undefined) state.turn = a.turn; state.beginStage = 0; state.endStage = 0; state.passes = 0; state.priority = a.active; state.decision = null;
    return { text: 'Turn ' + state.turn + ': ' + pn(state, a.active) + '\'s turn (' + PHASES[ph] + ')' };
  };
  OPS.create = (state, p, a) => {
    const d0 = typeof a.defId === 'string' ? defs[a.defId] : null; if (!d0) return err('Card not in the database.');
    if (a.owner !== 0 && a.owner !== 1) return err('Invalid owner.');
    if (d0.type === 'legend' || d0.type === 'battlefield') return err('Legends and battlefields cannot be created.');
    const c = I.newCard(state, a.defId, a.owner, a.zone); if (d0.type === 'token' || (d0.supertypes || []).indexOf('Token') >= 0) c.token = true; else c.exp = true;
    const dst = { zone: a.zone, pos: a.pos, ctrl: a.ctrl, exhausted: a.exhausted }; const e = checkDest(state, c, dst, true);
    if (e) { state.nextId--; return err(e); }
    if (a.zone === 'void') { state.nextId--; return err('Invalid zone.'); }
    place(state, c, dst, true);
    const priv = HIDDEN_Z(a.zone);
    return { text: nm(c) + ' created (' + zl(state, c.zone) + ' of ' + pn(state, a.owner) + ')', hide: priv ? 'A card created (' + zl(state, c.zone) + ' of ' + pn(state, a.owner) + ')' : null, owner: a.owner };
  };
  OPS.shuffle = (state, p, a) => {
    if (a.player !== 0 && a.player !== 1) return err('Invalid player.'); if (a.zone !== 'deck' && a.zone !== 'runeDeck') return err('Only deck or rune deck.');
    E.shuffle(state, state.players[a.player][a.zone]); return { text: zl(state, a.zone) + ' of ' + pn(state, a.player) + ' shuffled' };
  };
  OPS.reveal = (state, p, a) => {
    const c = needCard(state, a); if (!c) return err('Card not found.'); if (c.zone === 'void' || c.zone === 'chain') return err('This card cannot be revealed.');
    E.announceReveal(state, c.owner, [c], c.zone === 'deck' ? 'deck' : 'hand'); return { text: nm(c) + ' aufgedeckt (' + zl(state, c.zone) + ')' };
  };
  function endShowdownQuiet(state) {
    for (const u of I.unitsOnBoard(state)) { u.attacking = false; u.defending = false; u.mods = u.mods.filter(m => m.until !== 'combat'); }
    state.showdown = null; state.staged = []; state.passes = 0;
  }
  OPS.endShowdown = (state) => {
    if (!state.showdown) return err('Kein Showdown offen.');
    state.tasks = state.tasks.filter(t => t.t !== 'combat'); state.pendingSel = null; endShowdownQuiet(state); state.decision = null;
    return { text: 'Showdown beendet' };
  };
  OPS.abort = (state) => {
    const d = state.decision; if (!d) return err('Keine Entscheidung offen.');
    state.tasks = []; state.pendingSel = null; state.decision = null; if (state.showdown && state.showdown.stage === 'damage') endShowdownQuiet(state);
    return { text: 'Offene Entscheidung/Effekt abgebrochen' };
  };

  function settle(state) {
    if (state.phase === 'gameover') return;
    const d = state.decision;
    if (!d) { I.run(state); return; }
    if (d.kind === 'main' || d.kind === 'priority') { state.decision = null; I.run(state); }
  }
  function takeSnap(state) {
    const lg = state.log, ln = lg.length ? lg[lg.length - 1].n : 0;
    return { j: JSON.stringify(state, function (k, v) { return this === state && (k === 'undo' || k === 'undoWhy' || k === 'log' || k === 'events' || k === 'evSeq') ? undefined : v; }), ln };
  }
  // Fuehrt eine Experten-Operation aus (ohne Berechtigungspruefung; auch fuer Replay)
  function expertApply(state, p, a) {
    const fn = OPS[a.op]; if (!fn) return fail('Unknown expert action.');
    if (state.phase === 'gameover') return fail('The game is over - only a time jump is possible.');
    if (state.setup || state.phase === 'mulligan') return fail('Expert actions are only possible after the game has started.');
    const pre = snapJSON(state), snap = takeSnap(state);
    let r;
    try {
      r = fn(state, p, a);
      if (r.err) return fail(r.err);   // Operationen aendern bei Fehlern nichts
      const d = state.decision;
      if (d && d.player === p && !state.pendingSel) { const un = state.undo && state.undo.p === p ? state.undo : { p, snaps: [] }; un.snaps.push(snap); while (un.snaps.length > 10) un.snaps.shift(); state.undo = un; if (state.undoWhy) delete state.undoWhy[p]; }
      const full = 'Expert: ' + r.text + ' (' + pn(state, p) + ').';
      if (r.hide) I.L(state, p, full, { kind: 'expert', private: r.owner !== undefined ? r.owner : p, publicText: 'Expert: ' + r.hide + ' (' + pn(state, p) + ').' }); else I.L(state, p, full, { kind: 'expert' });
      settle(state);
    } catch (e) { rollback(state, pre); return fail('Expert action failed: ' + (e && e.message ? e.message : e)); }
    return { ok: true, text: r.text };
  }
  function rollback(state, pre) { replaceState(state, JSON.parse(pre), { events: state.events, evSeq: state.evSeq }); }

  // ------------------------------------------------------------ Zustand speichern / laden
  const FORMAT = 'riftbound-arena-state';
  function exportState(state, extra) { return Object.assign({ format: FORMAT, v: 1, savedAt: Date.now() }, extra || {}, { state: JSON.parse(snapJSON(state)) }); }
  function validateImport(obj) {
    if (!obj || typeof obj !== 'object' || obj.format !== FORMAT || !obj.state) return 'Not a valid state file (format).';
    const S = obj.state;
    if (S.version !== 1 || !Array.isArray(S.players) || S.players.length !== 2 || !Array.isArray(S.battlefields) || typeof S.phase !== 'string' || !Array.isArray(S.chain) || !Array.isArray(S.log) || !Array.isArray(S.tasks)) return 'Not a valid state file (structure).';
    try { for (const c of allCards(S)) if (!defs[c.defId]) return 'Unknown card in the file: ' + c.defId; } catch (e) { return 'Corrupt state file.'; }
    if (S.phase !== 'gameover' && !S.decision) return 'State without an open decision.';
    S.events = []; S.evSeq = 0;
    let errs; try { errs = checkInvariants(S); } catch (e) { return 'Corrupt state file.'; }
    if (errs.length) return 'Zustand verletzt Invarianten: ' + errs.slice(0, 2).join('; ');
    return null;
  }
  function flagged(state) {
    const f = [{ main: 0, runes: 0 }, { main: 0, runes: 0 }];
    for (const c of allCards(state)) if (c.exp && !c.token && c.zone !== 'void') { if (defs[c.defId].type === 'rune') f[c.owner].runes++; else f[c.owner].main++; }
    return f;
  }
  function checkInvariants(state) {
    const errs = origInv(state), f = flagged(state);
    return errs.filter(e => { let m = /^Hauptdeck-Karten Spieler (\d): (\d+)$/.exec(e); if (m) return +m[2] !== 40 + f[+m[1]].main; m = /^Runenzahl (\d+) \(Spieler (\d)\)$/.exec(e); if (m) return +m[1] !== 12 + f[+m[2]].runes; return true; });
  }

  // ------------------------------------------------------------ Modus, Aktionen
  function setMode(state, h, p, a) {
    if (p !== 0 && p !== 1) return fail('Invalid player.');
    if (!a.on) { h.mode.on = false; h.mode.consent = [false, false]; return { ok: true }; }
    if (!h.online) { h.mode.consent = [true, true]; h.mode.on = true; return { ok: true }; }
    h.mode.consent[p] = true; h.mode.on = !!(h.mode.consent[0] && h.mode.consent[1]); return { ok: true };
  }
  function doExpert(state, h, p, a) {
    if (!h.mode.on) return fail('Expert mode is off' + (h.online && h.mode.consent[p] ? ' (the opponent has not agreed yet).' : '.'));
    if (a.op === 'jump') {
      const k = a.to, n = h.entries.length;
      if (!int(k, 0, n)) return fail('Invalid point in time.'); if (k === n) return fail('Du bist schon an diesem Punkt.');
      let tmp; try { tmp = stateAt(h, k); } catch (e) { return fail('Time jump not possible: ' + e.message); }
      const e = { k: 'restore', p, t: state.turn, json: snapJSON(tmp), msg: k === 0 ? 'Back to the start of the game' : 'Back to step ' + k + ' (' + (h.entries[k - 1].lbl || '').slice(0, 60) + ')', lbl: '' };
      e.lbl = 'Expert: ' + e.msg; const pre = snapJSON(state);
      try { applyEntry(state, e); } catch (x) { rollback(state, pre); return fail('Zeitsprung fehlgeschlagen: ' + x.message); }
      record(state, h, e); return { ok: true };
    }
    if (a.op === 'load') {
      if (h.online) return fail('Loading states is not possible in online games.');
      const e0 = validateImport(a.data); if (e0) return fail(e0);
      const st = a.data.state; const e = { k: 'restore', p, t: state.turn, json: JSON.stringify(st), msg: 'Zustand geladen', lbl: 'Experte: Zustand geladen' }; const pre = snapJSON(state);
      try { applyEntry(state, e); } catch (x) { rollback(state, pre); return fail('Laden fehlgeschlagen: ' + x.message); }
      record(state, h, e); return { ok: true };
    }
    const turn = state.turn, clean = clone(a), r = expertApply(state, p, a);
    if (!r.ok) return r;
    record(state, h, { k: 'act', p, a: clean, t: turn, lbl: 'Expert: ' + r.text });
    return { ok: true };
  }
  Engine.applyAction = function (state, p, a) {
    const h = a && typeof a === 'object' ? H.get(state) : null;
    if (!h || h.busy) {
      if (!h && a && typeof a === 'object' && (a.type === 'expert' || a.type === 'expertMode')) return fail('Expert mode is not available here.');
      return origApply(state, p, a);
    }
    if (a.type === 'expertMode') return setMode(state, h, p, a);
    if (a.type === 'expert') { if (p !== 0 && p !== 1) return fail('Invalid player.'); return doExpert(state, h, p, a); }
    const nb = lastN(state), turn = state.turn, r = origApply(state, p, a);
    if (r.ok) record(state, h, { k: 'act', p, a: clone(a), t: turn, lbl: labelFor(state, p, a, nb) });
    return r;
  };
  Engine.createGame = function () { const st = origCreate.apply(Engine, arguments); try { track(st); } catch (e) { /* ignore */ } return st; };
  function sys(fn, orig) {
    return function (state, p, v) {
      const h = H.get(state), r = orig(state, p, v);
      if (h && !h.busy) record(state, h, { k: 'sys', fn, p, v: !!v, t: state.turn, lbl: 'Einstellung' });
      return r;
    };
  }
  Engine.setConfirmAlways = sys('confirm', origConf); Engine.setManualPay = sys('manual', origMan);
  Engine.checkInvariants = checkInvariants;
  Engine.viewFor = function (state, me) {
    const v = origView(state, me), h = H.get(state); if (!h) return v;
    const on = h.mode.on, n = h.entries.length, from = Math.max(0, n - 150);
    v.expert = { on, consent: h.mode.consent.slice(), online: h.online, me, len: n,
      list: on ? h.entries.slice(from).map((e, i) => ({ i: from + i, p: e.p, t: e.t, lbl: e.lbl, k: e.k === 'restore' ? 'restore' : e.k === 'sys' ? 'sys' : e.a.type === 'expert' ? 'expert' : 'act' })) : [],
      deck: on ? state.players[me].deck.map(c => ({ id: c.id, defId: c.defId })) : [], runeDeck: on ? state.players[me].runeDeck.map(c => ({ id: c.id, defId: c.defId })) : [] };
    return v;
  };

  // Kartensuche fuer "Karte erschaffen"
  function searchCards(q, max) {
    q = String(q || '').trim().toLowerCase(); max = max || 40; const out = [];
    for (const id in defs) {
      const d = defs[id]; if (d.type === 'legend' || d.type === 'battlefield') continue;
      const name = String(d.name || '').toLowerCase(), code = String(d.code || '').toLowerCase();
      if (q && name.indexOf(q) < 0 && code.indexOf(q) < 0 && id.indexOf(q) < 0) continue;
      out.push({ defId: id, name: d.name, type: d.type, code: d.code || null, rank: name.indexOf(q) === 0 ? 0 : 1 });
    }
    out.sort((a, b) => a.rank - b.rank || String(a.name).localeCompare(String(b.name))); return out.slice(0, max);
  }
  // Fehlerbericht: letzte Log-Eintraege + Zustand (nur wenn nicht online) bzw. eigene Ansicht
  function bugReport(state, view, note) {
    const h = state ? H.get(state) : null, online = h ? h.online : !state;
    const log = (view ? view.log : state.log).slice(-50).map(e => ({ n: e.n, turn: e.turn, player: e.player, kind: e.kind, text: e.text }));
    const rep = { format: 'riftbound-arena-bugreport', v: 1, createdAt: new Date().toISOString(), note: note || '', online, log, history: h ? h.entries.slice(-30).map((e, i) => ({ i: h.entries.length - Math.min(30, h.entries.length) + i + 1, p: e.p, k: e.k, a: e.a || null, lbl: e.lbl })) : null };
    if (state && !online) rep.state = exportState(state).state; else rep.view = view ? clone(Object.assign({}, view, { log: [], legal: [], events: [] })) : null;
    return rep;
  }

  // ------------------------------------------------------------ Sitzungen erweitern
  function augment(s, mode) {
    const send = s.send; let _view = s.view;
    s.send = function (a) {
      if (a && (a.type === 'expert' || a.type === 'expertMode') && s.status === 'gameover') {   // Zeitsprung aus dem Spielende heraus
        s.status = 'playing';
        try { send.call(s, a); } finally { if (s.view && s.view.phase === 'gameover') s.status = 'gameover'; else s._overSent = false; }
        return;
      }
      return send.call(s, a);
    };
    s.expertAvailable = true;
    s.setExpert = on => s.send({ type: 'expertMode', on: !!on });
    s.expertDo = a => s.send(Object.assign({}, a, { type: 'expert' }));
    s.expertJump = k => s.expertDo({ op: 'jump', to: k });
    Object.defineProperty(s, 'expert', { get() { return (s.view && s.view.expert) || null; }, enumerable: true });
    s.expertExport = () => { const st = s._state && s._state(); const h = st && H.get(st); return st && h && !h.online ? exportState(st, { names: st.players.map(p => p.name) }) : null; };
    s.expertLoad = obj => s.expertDo({ op: 'load', data: obj });
    s.expertReport = note => { const st = s._state && s._state(); return bugReport(st && H.get(st) && !H.get(st).online ? st : null, s.view, note); };
    if (mode === 'hotseat') {   // Sichtschutz: keine Decklisten im Uebergabebildschirm
      Object.defineProperty(s, 'view', { configurable: true, enumerable: true, get() { return _view; }, set(v) { if (v && v.expert && s.handover) v = Object.assign({}, v, { expert: Object.assign({}, v.expert, { deck: [], runeDeck: [] }) }); _view = v; } });
    }
    if (mode === 'host') {
      const wrapPeer = () => {
        const p = s.peer; if (!p || p.__xw === p.onMessage) return; const o = p.onMessage; if (typeof o !== 'function') return;
        const w = function (m) {
          const x = m && m.t === 'action' && m.action && (m.action.type === 'expert' || m.action.type === 'expertMode'), was = s.status;
          if (x && was === 'gameover') s.status = 'playing';
          const oc = CTX.online; CTX.online = true;
          try { o.call(this, m); } finally { CTX.online = oc; if (x && was === 'gameover') { if (s.view && s.view.phase === 'gameover') s.status = 'gameover'; else s._overSent = false; } }
        };
        p.onMessage = w; p.__xw = w;
      };
      wrapPeer();
      const rc = s.reconnect; if (rc) s.reconnect = function () { const r = rc.apply(this, arguments); wrapPeer(); return r; };
      const rm = s.rematch; s.rematch = function () { const oc = CTX.online; CTX.online = true; try { return rm.apply(this, arguments); } finally { CTX.online = oc; } };
    }
  }
  if (RB.Session) {
    const S = RB.Session, wrap = (name, mode) => { const f = S[name]; S[name] = function () { const oc = CTX.online; CTX.online = mode === 'host'; let s; try { s = f.apply(S, arguments); } finally { CTX.online = oc; } augment(s, mode); if (name === 'resumeHost') { const st = s._state(); if (st) { const h = rebase(st); h.online = true; } } return s; }; };
    wrap('createAI', 'ai'); wrap('createHotseat', 'hotseat'); wrap('createHost', 'host'); wrap('createGuest', 'guest'); wrap('resumeHost', 'host');
  }

  RB.Expert = { ZONES, PHASES, track, rebase, stateAt: (state, k) => stateAt(H.get(state), k), history: state => { const h = H.get(state); return h ? { len: h.entries.length, snaps: Object.keys(h.snaps).length, entries: h.entries, mode: h.mode, online: h.online } : null; },
    setOnline: (state, on) => { const h = H.get(state) || track(state); h.online = !!on; }, exportState, validateImport, checkInvariants, searchCards, keywords: KWSET, bugReport, allCards, SNAP_N };
})(typeof globalThis !== 'undefined' ? globalThis : this);
