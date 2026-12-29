(function (root) { const RB = root.RB = root.RB || {};
  if (!RB.Engine && typeof require === 'function') { try { require('./engine.js'); } catch (e) { /* Browser: vorher geladen */ } }
  // RB.Session - Spielsitzungen (SPEC 6): KI, Hotseat, Online-Host (autoritativ), Online-Gast (nur View).
  // Das UI benutzt ausschliesslich diese Schnittstelle. Tests koennen ueber opts.peer einen Fake-Peer einspeisen
  // (gleiche Schnittstelle wie RB.Net.createPeer) und ueber opts.aiDelay / opts.seed / opts.firstPlayer das Verhalten steuern.
  const MAX_CHAT = 300, MAX_NAME = 24;
  const E = () => RB.Engine;
  const log = (...a) => { try { if (typeof console !== 'undefined') console.error(...a); } catch (e) { /* ignore */ } };

  function randomSeed() {
    try {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] | 0; }
    } catch (e) { /* fallthrough */ }
    return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) | 0;
  }
  const cleanName = (n, dflt) => { const s = String(n == null ? '' : n).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_NAME); return s || dflt; };
  const cleanChat = t => typeof t === 'string' ? t.replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, MAX_CHAT) : '';
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const MAX_DECK_BYTES = 20000;
  // Deck-Argument: Deck-ID (fertiges Deck) oder Deck-Objekt (eigenes Deck, wird mit Cards.validateDeck geprueft). Gibt ID oder Kopie zurueck.
  function needDeck(d) {
    if (typeof d === 'string') {
      if (!RB.Cards || !RB.Cards.decks || !RB.Cards.decks[d]) throw new Error('Unbekanntes Deck: ' + d);
      return d;
    }
    if (!isObj(d)) throw new Error('Unbekanntes Deck: ' + d);
    let txt; try { txt = JSON.stringify(d); } catch (e) { throw new Error('Invalid deck.'); }
    if (txt.length > MAX_DECK_BYTES) throw new Error('Invalid deck: too large.');
    const v = RB.Cards && RB.Cards.validateDeck ? RB.Cards.validateDeck(d) : { ok: false, errors: ['Deck check not available.'] };
    if (!v.ok) throw new Error('Invalid deck: ' + v.errors.slice(0, 3).join(' | '));
    return JSON.parse(txt);
  }
  const deckSpec = (name, d) => typeof d === 'string' ? { name, deckId: d } : { name, deck: d };
  function summarize(pl) {
    if (!pl || !pl.legend) return null;
    const info = E().cardInfo ? E().cardInfo(pl.legend.defId) : null, dk = RB.Cards.decks[pl.deckId];
    return { id: pl.deckId, name: pl.deckName || (dk && dk.name) || String(pl.deckId), legend: info ? info.name : pl.legend.defId, custom: !dk };
  }
  const REASONS = { timeout: 'Timeout - no response from the opponent.', closed: 'The opponent ended the connection.', failed: 'The connection was interrupted.', disconnected: 'The connection was interrupted.', error: 'Connection error.', bye: 'The opponent left the game.' };

  // Sichtschutz-View fuer Hotseat: kein Blatt einer Hand, keine privaten Protokolltexte, keine Entscheidungsdetails.
  function curtainView(state, me) {
    const v = E().viewFor(state, me); v.canUndo = false; v.undoReason = 'Not possible during the hotseat privacy screen.';
    const hid = c => c.hidden ? c : { id: c.id, hidden: true, owner: c.owner };
    const handIds = {};
    v.players.forEach(pl => { pl.hand.forEach(c => { handIds[c.id] = 1; }); pl.hand = pl.hand.map(hid); });
    v.log = v.log.map((e, i) => { const se = state.log[i]; return se && se.private !== undefined ? Object.assign({}, e, { text: se.publicText }) : e; });
    const comp = {}; for (const id of Object.keys(v.computed || {})) if (!handIds[id]) comp[id] = v.computed[id];
    v.computed = comp; v.legal = []; v.events = []; if (v.setup) v.setup.options = [];
    const d = state.decision; v.decision = d ? { player: d.player, kind: d.kind, waiting: true } : null;
    return v;
  }

  // Pruefsumme (FNV-1a, 32 Bit) ueber den JSON-Text einer View
  function sumOf(v) { let h = 0x811c9dc5, t; try { t = JSON.stringify(v); } catch (e) { return 0; } for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
  const SAVE_KEY = 'rb.hostsave';
  function getStorage(st) {
    if (st) return st;
    try { if (typeof window !== 'undefined' && window.localStorage) return window.localStorage; } catch (e) { /* ignore */ }
    return null;
  }
  function readSave(st) {
    try {
      const sto = getStorage(st); if (!sto) return null;
      const raw = sto.getItem(SAVE_KEY); if (!raw) return null;
      const o = JSON.parse(raw), S = o && o.state;
      if (!isObj(o) || o.v !== 1 || typeof o.savedAt !== 'number') return null;
      if (!Array.isArray(o.names) || o.names.length !== 2 || o.names.some(n => typeof n !== 'string')) return null;
      if (!Array.isArray(o.decks) || o.decks.length !== 2) return null;
      try { o.decks = o.decks.map(needDeck); } catch (e) { return null; }
      if (!isObj(S) || S.version !== 1 || typeof S.turn !== 'number' || !Array.isArray(S.players) || S.players.length !== 2 || !Array.isArray(S.battlefields) || typeof S.phase !== 'string') return null;
      if (S.players.some(p => !isObj(p) || !Array.isArray(p.hand) || !Array.isArray(p.deck) || typeof p.points !== 'number')) return null;
      return o;
    } catch (e) { return null; }
  }

  function make(mode, opts) {
    opts = opts || {};
    const s = { mode, me: 0, view: null, status: 'lobby', handover: false, handoverTo: null, aiDelay: opts.aiDelay,
      onUpdate: null, onError: null, onChat: null, onStatus: null };
    // confirmAlways (Standard an; Hotseat aus, damit nicht jede Bestaetigung eine Geraeteuebergabe ausloest): Spieler bestaetigt Fenster auch ohne spielbare Karte
    const dflt = opts.confirmAlways === undefined ? mode !== 'hotseat' : !!opts.confirmAlways;
    const team = !!opts.team && (mode === 'ai' || mode === 'hotseat');   // 2 vs 2: seats 0..3 in turn order, seats 0+2 vs 1+3 (online is 1 vs 1 only)
    const N = team ? 4 : 2;
    s.team = team;
    const confirm = mode === 'guest' ? [false, dflt] : mode === 'host' ? [dflt, true] : mode === 'hotseat' ? (team ? [dflt, dflt, dflt, dflt] : [dflt, dflt]) : (team ? [dflt, false, false, false] : [dflt, false]);
    const myIdx = mode === 'guest' ? 1 : 0;
    // manualPay (Standard aus): beim Bezahlen waehlt der Spieler selbst Runen/Quellen (Entscheidung kind 'pay'); KI und Auto-Pay unveraendert
    const goldPay = confirm.map(() => opts.goldPay !== false); const manual = confirm.map(() => false); manual[myIdx] = !!opts.manualPay; if (mode === 'hotseat') manual.fill(!!opts.manualPay);
    const seats = confirm.map((_, i) => i);
    let state = null, destroyed = false, busy = false, aiTimer = null, aiFails = 0, lastDecider = null, firstGame = true;
    const queue = [], timers = []; let actionWatch = null;
    const emit = (fn, a, b) => { if (destroyed) return; try { if (typeof s[fn] === 'function') s[fn](a, b); } catch (e) { log(e); } };
    const later = (fn, ms) => { const t = setTimeout(() => { if (!destroyed) fn(); }, ms); timers.push(t); return t; };
    function setStatus(st, info) { if (s.status === st) return; s.status = st; emit('onStatus', st, info); }
    s._state = () => state;

    // ------------------------------------------------------------ Spielzustand
    const names = team ? [cleanName(opts.myName, 'Player'), 'Rival AI 1', 'Ally AI', 'Rival AI 2'] : [cleanName(opts.myName, 'Player'), 'Computer'];
    const decks = confirm.map(() => null);
    function newGame() {
      const o = { players: names.map((n, i) => deckSpec(n, decks[i])), seed: firstGame && opts.seed != null ? opts.seed : randomSeed() };
      if (firstGame && seats.indexOf(opts.firstPlayer) >= 0) o.firstPlayer = opts.firstPlayer;
      if (opts.quickStart) o.quickStart = true;   // Schnellstart: zufaellige Battlefields und zufaelliger Startspieler (Standard: Wuerfeln, Entscheidung, Battlefield-Wahl)
      o.confirmAlways = confirm.slice(); o.manualPay = manual.slice(); o.goldPay = goldPay.slice();
      firstGame = false;
      state = E().createGame(o);
      if (team && mode === 'ai') E().setShareHand(state, 2, true);   // the AI teammate shows you its hand (CR 491.8.f allows it)
      lastDecider = null; s.handover = false; s.handoverTo = null; s.me = 0;
    }
    function refreshView() {
      if (!state) return;
      if (mode === 'hotseat') {
        if (state.phase !== 'gameover' && state.decision) {
          const dp = state.decision.player;
          if (dp !== lastDecider) {
            lastDecider = dp; s.me = dp; s.handover = true; s.handoverTo = state.players[dp].name;
            s.view = curtainView(state, dp); return;
          }
          if (s.handover) { s.view = curtainView(state, s.me); return; }
        }
        s.view = E().viewFor(state, s.me); return;
      }
      s.me = 0; s.view = E().viewFor(state, 0);
    }
    function afterChange() {
      const over = state.phase === 'gameover';
      if (over && s.status === 'playing') s.status = 'gameover';
      refreshView();
      emit('onUpdate', s.view);
      if (over && s.status === 'gameover' && !s._overSent) { s._overSent = true; emit('onStatus', 'gameover', { winner: state.winner }); }
      if (mode === 'host') { save(); sendGuestView(); }
      if (mode === 'ai') scheduleAI();
    }
    function startGame() {
      s._overSent = false;
      newGame();
      if (s.status !== 'playing') { s.status = 'playing'; }
      if (mode === 'host') { guestSend({ t: 'start', names: [names[0], names[1]] }); }
      refreshView();
      emit('onStatus', 'playing', null);
      emit('onUpdate', s.view);
      if (mode === 'host') { save(); sendGuestView(); }
      if (mode === 'ai') scheduleAI();
    }

    // ------------------------------------------------------------ Aktionsverarbeitung (Queue, nie re-entrant)
    const TR = (k, d) => { try { if (typeof window !== 'undefined' && window.RB && RB.trace) RB.trace(k, d); } catch (e) { /* ignore */ } };
    const dk = () => state && state.decision ? state.decision.kind + ':' + state.decision.player + ':' + String(state.decision.prompt || '').slice(0, 40) : '-';
    function drain() {
      if (busy) return; busy = true;
      try {
        while (queue.length && !destroyed) {
          const it = queue.shift();
          if (!state || s.status !== 'playing') {
            const txt = s.status === 'gameover' ? 'The game has already ended.' : (s.status === 'disconnected' || s.status === 'reconnecting') ? 'No connection to the opponent.' : 'The game is not running.';
            if (it.who === 'guest') guestSend({ t: 'error', text: txt }); else if (it.who === 'local') emit('onError', txt);
            continue;
          }
          let p;
          if (it.who === 'guest') p = 1; else if (it.who === 'ai') p = team ? it.p : 1; else p = mode === 'hotseat' ? s.me : 0;
          if (mode === 'hotseat' && s.handover && it.who === 'local') { emit('onError', 'Please hand over the device first.'); continue; }
          let r;
          const d0 = dk();
          try { r = E().applyAction(state, p, it.action); } catch (e) { log(e); r = { ok: false, error: 'Internal error during the action.' }; }
          TR('apply', { who: it.who, p, a: JSON.stringify(it.action).slice(0, 120), ok: !!(r && r.ok), err: r && r.error, d0, d1: dk() });
          if (!r.ok) {
            if (it.who === 'guest') guestSend({ t: 'error', text: String(r.error || 'Action rejected.').slice(0, 300) });
            else if (it.who === 'ai') { aiFails++; if (team && aiFails >= 3) { const d = state.decision; queue.push({ who: 'ai', p: it.p, action: { type: d && d.kind === 'main' ? 'endTurn' : 'pass' } }); if (aiFails > 4) emit('onError', 'The computer player is stuck.'); else continue; } else if (!team && aiFails >= 3 && state.phase !== 'gameover') { try { E().applyAction(state, 1, { type: 'concede' }); afterChange(); } catch (e) { log(e); } } else scheduleAI(); }
            else emit('onError', r.error || 'Action rejected.');
            continue;
          }
          if (it.who === 'ai') aiFails = 0;
          afterChange();
        }
      } finally { busy = false; }
    }
    s.send = function (action) {
      TR('send', { a: JSON.stringify(action).slice(0, 120), busy, q: queue.length, destroyed, st: s.status });
      if (destroyed) return;
      if (mode === 'guest') {
        if (s.status !== 'playing') { emit('onError', 'No connection to the host.'); return; }
        if (!isObj(action)) { emit('onError', 'Invalid action.'); return; }
        peerSend({ t: 'action', action });
        if (!actionWatch) actionWatch = later(() => { actionWatch = null; if (s.status === 'playing') { emit('onError', 'The host is not responding - requesting the game state again.'); requestResync('no response to action'); } }, 8000);   // Timeout: Antwort (View) ausgeblieben
        return;
      }
      queue.push({ who: 'local', action }); drain();
    };
    s.undo = function () { s.send({ type: 'undo' }); };
    // Einstellung "immer bestaetigen" (Standard an): schaltet die UI ein/aus; wirkt sofort (auch auf ein offenes reines Bestaetigungsfenster)
    Object.defineProperty(s, 'confirmAlways', { get() { return confirm[myIdx]; }, enumerable: true });
    s.setConfirmAlways = function (v) {
      if (destroyed) return; v = !!v; confirm[myIdx] = v;
      if (mode === 'guest') { peerSend({ t: 'settings', confirmAlways: v }); return; }
      if (mode === 'hotseat' && team) confirm.fill(v);
      if (state && s.status === 'playing') { try { (mode === 'hotseat' && team ? seats : [myIdx]).forEach(i => E().setConfirmAlways(state, i, v)); } catch (e) { log(e); } afterChange(); }
    };
    s.setGoldPay = function (v) {
      if (destroyed) return; v = !!v; goldPay[myIdx] = v; if (mode === 'hotseat') goldPay.fill(v);
      if (mode === 'guest') { peerSend({ t: 'settings', goldPay: v }); return; }
      if (state && s.status === 'playing') { try { (mode === 'hotseat' ? seats : [myIdx]).forEach(i => E().setGoldPay(state, i, v)); } catch (e) { log(e); } afterChange(); }
    };
    Object.defineProperty(s, 'manualPay', { get() { return manual[myIdx]; }, enumerable: true });
    s.setManualPay = function (v) {
      if (destroyed) return; v = !!v; manual[myIdx] = v; if (mode === 'hotseat') manual.fill(v);
      if (mode === 'guest') { peerSend({ t: 'settings', manualPay: v }); return; }
      if (state && s.status === 'playing') { try { (mode === 'hotseat' ? seats : [myIdx]).forEach(i => E().setManualPay(state, i, v)); } catch (e) { log(e); } afterChange(); }
    };
    Object.defineProperty(s, 'canUndo', { get() { return !!(s.view && s.view.canUndo) && !s.handover; }, enumerable: true });
    Object.defineProperty(s, 'decks', { get() { const src = state || s.view; return src && src.players ? src.players.map(summarize) : null; }, enumerable: true });
    s.confirmHandover = function () {
      if (destroyed || mode !== 'hotseat' || !s.handover) return;
      s.handover = false; s.handoverTo = null;
      s.view = E().viewFor(state, s.me);
      emit('onUpdate', s.view);
    };
    s.destroy = function () {
      if (destroyed) return;
      if (storage && state && state.phase === 'gameover') { try { storage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }
      if (peer) { try { peer.send({ t: 'bye' }); } catch (e) { /* ignore */ } const pr = peer; setTimeout(() => { try { pr.close(); } catch (e) { /* ignore */ } }, 80); }
      try { if (root.RB && RB.Presence && RB.Presence.detach) RB.Presence.detach(s); } catch (e) { /* ignore */ }
      destroyed = true; timers.forEach(clearTimeout); if (aiTimer) clearTimeout(aiTimer); aiTimer = null;
    };

    // ------------------------------------------------------------ KI
    const normLevel = l => l === 'leicht' || l === 'schwer' || l === 'expert' ? l : 'normal';      // Option aiLevel: 'leicht' | 'normal' (Standard) | 'schwer' | 'expert'
    s.aiLevel = normLevel(opts.aiLevel);      // aenderbar waehrend des Spiels (wirkt ab der naechsten KI-Entscheidung)
    function scheduleAI() {
      if (mode !== 'ai' || destroyed || aiTimer || !state || state.phase === 'gameover') return;
      const d = state.decision; if (!d || d.player === 0) return;
      const ap = d.player;
      const delay = typeof s.aiDelay === 'number' ? s.aiDelay : 500 + Math.floor(Math.random() * 400);
      aiTimer = setTimeout(() => {
        aiTimer = null; if (destroyed || !state || state.phase === 'gameover') return;
        const d2 = state.decision; if (!d2 || d2.player !== ap) return;
        const level = normLevel(s.aiLevel), fallback = e => { log(e); return { type: d2.kind === 'main' ? 'endTurn' : 'pass' }; };
        const submit = a => { queue.push({ who: 'ai', p: ap, action: a }); drain(); };
        if (level !== 'expert' || !RB.AI.chooseActionAsync) {
          let a; try { a = RB.AI.chooseAction(state, ap, level); } catch (e) { a = fallback(e); }
          submit(a); return;
        }
        // Expert rechnet laenger: in Scheiben, damit die Oberflaeche bedienbar bleibt. aiTimer bleibt belegt, bis das Ergebnis da ist.
        const st = state, mark = () => JSON.stringify(st.decision) + '|' + st.phase + '|' + st.log.length, m0 = mark(), token = aiTimer = setTimeout(() => {}, 0);
        const done = a => {
          if (destroyed || aiTimer !== token) return;
          aiTimer = null;
          if (state !== st || mark() !== m0) { scheduleAI(); return; }     // Zustand hat sich inzwischen geaendert: neu rechnen
          submit(a);
        };
        RB.AI.chooseActionAsync(st, ap, level).then(done, e => done(fallback(e)));
      }, delay);
    }

    // ------------------------------------------------------------ Online
    let peer = null, guestJoined = false, hostWants = false, guestWants = false, firstPeer = true, hadGame = false;
    const storage = mode === 'host' ? getStorage(opts.storage) : null;
    const peerSend = m => { try { if (peer) peer.send(m); } catch (e) { log(e); } };
    const guestSend = m => { if (guestJoined) peerSend(m); };
    // Synchronisation: jede View traegt eine laufende Nummer (seq) und eine Pruefsumme (sum); einmal je Zug zusaetzlich 'sync' (Zug, seq, sum der letzten View).
    // Der Gast verlangt bei Luecke/Abweichung per 'resync' den vollstaendigen Zustand neu (Host antwortet mit einer frischen View).
    let seq = 0, lastSum = 0, lastTurnSent = -1;
    s.stats = { resyncs: 0, requested: 0, lastSeq: 0 };
    function sendGuestView() {
      if (!guestJoined || !state) return;
      const v = E().viewFor(state, 1); seq++; lastSum = sumOf(v);
      peerSend({ t: 'view', view: v, seq, sum: lastSum });
      if (state.turn !== lastTurnSent) { lastTurnSent = state.turn; peerSend({ t: 'sync', turn: state.turn, seq, sum: lastSum }); }
    }
    function save() {
      if (!storage || !state) return;
      try { storage.setItem(SAVE_KEY, JSON.stringify({ v: 1, savedAt: Date.now(), names: [names[0], names[1]], decks: [decks[0], decks[1]], state })); } catch (e) { /* ignore */ }
    }
    function onChatMsg(m) {
      const text = cleanChat(m.text); if (!text) return;
      emit('onChat', { from: cleanName(m.from, 'Opponent'), text });
    }
    function peerClosed(reason) {
      if (destroyed || s.status === 'disconnected') return;
      const game = mode === 'host' ? !!state : !!s.view;
      s.status = 'disconnected'; guestJoined = false;
      emit('onStatus', 'disconnected', { reason: String(reason || 'closed'), text: REASONS[reason] || REASONS.closed, canReconnect: reason !== 'bye' && game });
    }
    function hostResume() {
      guestJoined = true; hostWants = guestWants = false;
      guestSend({ t: 'start', resume: true, names: [names[0], names[1]] });
      sendGuestView();
      const over = state.phase === 'gameover';
      s.status = over ? 'gameover' : 'playing'; s._overSent = over;
      refreshView();
      emit('onStatus', s.status, over ? { winner: state.winner } : null);
      emit('onUpdate', s.view);
      if (!over) drain();
    }
    function hostMessage(m) {
      switch (m.t) {
        case 'hello': {
          if (state) {     // laufendes (oder beendetes) Spiel: fortsetzen, Deck des Gastes wird ignoriert
            if (typeof m.name === 'string' && cleanName(m.name, '') && cleanName(m.name, '') !== names[1]) { names[1] = cleanName(m.name, names[1]); state.players[1].name = names[1]; save(); }
            hostResume(); break;
          }
          let deck;
          try { deck = needDeck(m.deck !== undefined ? m.deck : m.deckId); }
          catch (e) { const txt = ("The guest's deck is invalid" + (e && e.message ? ': ' + e.message : '.')).slice(0, 300); peerSend({ t: 'error', text: txt }); emit('onError', txt); return; }
          names[1] = cleanName(m.name, 'Gast'); decks[1] = deck; guestJoined = true; if (typeof m.confirmAlways === 'boolean') confirm[1] = m.confirmAlways; if (typeof m.manualPay === 'boolean') manual[1] = m.manualPay; if (typeof m.goldPay === 'boolean') goldPay[1] = m.goldPay;
          hostWants = guestWants = false; startGame(); break;
        }
        case 'action': if (isObj(m.action) && typeof m.action.type === 'string') { queue.push({ who: 'guest', action: m.action }); drain(); } else guestSend({ t: 'error', text: 'Invalid action.' }); break;
        case 'chat': onChatMsg(Object.assign({}, m, { from: names[1] })); break;
        case 'resync': if (state) { s.stats.resyncs++; sendGuestView(); } break;
        case 'settings': if (typeof m.goldPay === 'boolean') { goldPay[1] = m.goldPay; if (state && s.status === 'playing') { try { E().setGoldPay(state, 1, m.goldPay); } catch (e) { log(e); } afterChange(); } } if (typeof m.manualPay === 'boolean') { manual[1] = m.manualPay; if (state && s.status === 'playing') { try { E().setManualPay(state, 1, m.manualPay); } catch (e) { log(e); } afterChange(); } }
          if (typeof m.confirmAlways === 'boolean') { confirm[1] = m.confirmAlways; if (state && s.status === 'playing') { try { E().setConfirmAlways(state, 1, m.confirmAlways); } catch (e) { log(e); } afterChange(); } } break;
        case 'rematch': if (s.status === 'gameover') { guestWants = true; if (hostWants) { hostWants = guestWants = false; startGame(); } } break;
        case 'bye': peerClosed('bye'); try { peer.close(); } catch (e) { /* ignore */ } break;
      }
    }
    let gSeq = null, gSum = null, lastResyncAt = 0;
    function requestResync(why) {
      const t = Date.now(); if (t - lastResyncAt < 500) return; lastResyncAt = t;   // nicht in Schleife anfordern
      s.stats.requested++; log('resync: ' + why); peerSend({ t: 'resync', why: String(why).slice(0, 80) });
    }
    function guestMessage(m) {
      switch (m.t) {
        case 'start':
          gSeq = null; gSum = null;
          if (Array.isArray(m.names)) { names[0] = cleanName(m.names[0], 'Host'); names[1] = cleanName(m.names[1], names[1]); }
          s._overSent = false; hostWants = guestWants = false;
          if (s.status !== 'playing') { s.status = 'playing'; emit('onStatus', 'playing', null); }
          break;
        case 'sync':   // Host meldet einmal je Zug Nummer und Pruefsumme der letzten View: Abweichung = verpasste Nachricht
          if (typeof m.seq === 'number' && (m.seq !== gSeq || (typeof m.sum === 'number' && m.sum !== gSum)) && gSeq !== null) requestResync('Deviation at turn ' + m.turn);
          break;
        case 'view': {
          const v = m.view; if (!isObj(v) || !Array.isArray(v.players) || v.players.length !== 2 || !Array.isArray(v.battlefields)) { requestResync('Invalid game view'); return; }
          if (typeof m.sum === 'number' && sumOf(v) !== m.sum) { requestResync('Game view checksum mismatch'); return; }
          if (typeof m.seq === 'number') { if (gSeq !== null && m.seq > gSeq + 1) requestResync('Nachricht verloren (Nr. ' + (gSeq + 1) + ')'); if (gSeq === null || m.seq > gSeq) { gSeq = m.seq; gSum = typeof m.sum === 'number' ? m.sum : sumOf(v); } else return; s.stats.lastSeq = gSeq; }
          if (actionWatch) { clearTimeout(actionWatch); actionWatch = null; }
          s.view = v; s.me = typeof v.me === 'number' ? v.me : 1; hadGame = true;
          const over = v.phase === 'gameover';
          if (over && s.status === 'playing') s.status = 'gameover';
          else if (!over && s.status !== 'playing' && s.status !== 'disconnected') { s.status = 'playing'; s._overSent = false; emit('onStatus', 'playing', null); }
          emit('onUpdate', v);
          if (over && s.status === 'gameover' && !s._overSent) { s._overSent = true; emit('onStatus', 'gameover', { winner: v.winner }); }
          break;
        }
        case 'error': {
          const t = typeof m.text === 'string' ? m.text.slice(0, 300) : 'Action rejected.'; emit('onError', t);
          if (!s.view && s.status !== 'disconnected') { s.status = 'disconnected'; emit('onStatus', 'disconnected', { reason: 'deck', text: t, canReconnect: false }); }   // Start vom Host abgelehnt (z. B. ungültiges Deck)
          break;
        }
        case 'chat': onChatMsg(Object.assign({}, m, { from: names[0] })); break;
        case 'rematch': break;
        case 'bye': peerClosed('bye'); try { peer.close(); } catch (e) { /* ignore */ } break;
      }
    }
    function makePeer() {
      let p = null;
      if (firstPeer && opts.peer) p = opts.peer;
      else if (opts.peerFactory) p = opts.peerFactory();
      else if (RB.Net && RB.Net.createPeer) p = RB.Net.createPeer({ role: mode });
      firstPeer = false;
      if (!p) throw new Error('Online game not available (RB.Net missing).');
      return p;
    }
    function bindPeer(p) {
      peer = p;
      p.onOpen = () => {
        if (destroyed || p !== peer) return;
        if (mode === 'guest') peerSend(Object.assign({ t: 'hello', name: names[1], resume: hadGame || !!s.view, confirmAlways: confirm[1], manualPay: manual[1], goldPay: goldPay[1] }, typeof decks[1] === 'string' ? { deckId: decks[1] } : { deck: decks[1] }));
      };
      p.onMessage = m => {
        if (destroyed || p !== peer || !isObj(m) || typeof m.t !== 'string') return;
        if (m.t === 'pres') { try { if (root.RB && RB.Presence && RB.Presence.incoming) RB.Presence.incoming(s, m); } catch (e) { /* Presence darf nie ein Spiel stoeren */ } return; }   // Nebenkanal (Cursor/Gesten/Critters): nie im Spielzustand
        try { if (mode === 'host') hostMessage(m); else guestMessage(m); } catch (e) { log(e); }
      };
      p.onClose = reason => { if (p === peer) peerClosed(reason); };
      s.peer = p;
    }
    function setupPeer() {
      bindPeer(makePeer());
      s.createInvite = async function () { return await peer.createInvite(); };
      s.acceptInvite = async function (code) { const a = await peer.acceptInvite(code); if (s.status === 'lobby') { s.status = 'connecting'; emit('onStatus', 'connecting', null); } return a; };
      s.acceptAnswer = async function (code) { await peer.acceptAnswer(code); if (s.status === 'lobby') { s.status = 'connecting'; emit('onStatus', 'connecting', null); } };
      s.sendChat = function (text) {
        const t = cleanChat(text); if (!t || destroyed) return;
        peerSend({ t: 'chat', from: names[mode === 'host' ? 0 : 1], text: t });
      };
      s.reconnect = function () {
        if (destroyed) return;
        const old = peer;
        if (old) { old.onOpen = old.onMessage = old.onClose = null; try { old.close(); } catch (e) { /* ignore */ } }
        guestJoined = false; hostWants = guestWants = false;
        bindPeer(makePeer());
        s.status = 'reconnecting'; emit('onStatus', 'reconnecting', {});
      };
    }
    s.sendChat = function () { /* nur online */ };
    // Presence-Nebenkanal: fluechtige Nachrichten {t:'pres', p:..}; nie gepuffert, nie im Spielzustand, alte Gegenstellen ignorieren unbekannte t.
    s.hasFastPresence = function () { return !!(peer && peer.sendFast && peer.state === 'open' && peer._fastOk !== false); };
    s.sendPresence = function (o, fast) {
      if (destroyed || !peer || !isObj(o) || (mode !== 'host' && mode !== 'guest')) return false;
      if (peer.state !== undefined && peer.state !== 'open') return false;
      if (fast && typeof peer.sendFast === 'function') { try { if (peer.sendFast(Object.assign({}, o, { t: 'pres' }))) return true; } catch (e) { /* ignore */ } }
      try { peer.send(Object.assign({}, o, { t: 'pres' })); return true; } catch (e) { return false; }
    };
    s.rematch = function () {
      if (destroyed) return;
      if (mode === 'ai' || mode === 'hotseat') { if (s.status === 'gameover') startGame(); return; }
      if (s.status !== 'gameover') return;
      if (mode === 'host') { hostWants = true; peerSend({ t: 'rematch' }); if (guestWants) { hostWants = guestWants = false; startGame(); } }
      else { guestWants = true; peerSend({ t: 'rematch' }); }
    };

    // ------------------------------------------------------------ Konstruktion je Modus
    if (mode === 'ai') {
      names[0] = cleanName(opts.myName, 'Player'); if (!team) names[1] = cleanName(opts.aiName, 'Computer');
      decks[0] = needDeck(opts.myDeck);
      if (team) { const ad = opts.aiDecks || []; [1, 2, 3].forEach(i => { decks[i] = needDeck(ad[i - 1]); }); }   // aiDecks: [rival (seat 1), ally (seat 2), rival (seat 3)]
      else decks[1] = needDeck(opts.aiDeck);
      s.status = 'playing'; s._overSent = false; newGame(); refreshView();
      later(() => { emit('onStatus', 'playing', null); emit('onUpdate', s.view); scheduleAI(); }, 0);
    } else if (mode === 'hotseat') {
      const nm = opts.names || [], dk = opts.decks || [];
      seats.forEach(i => { names[i] = cleanName(nm[i], 'Player ' + (i + 1)); decks[i] = needDeck(dk[i]); });
      s.status = 'playing'; s._overSent = false; newGame(); refreshView();
      later(() => { emit('onStatus', 'playing', null); emit('onUpdate', s.view); }, 0);
    } else if (mode === 'host') {
      if (opts._saved) {
        const sv = opts._saved; state = sv.state; firstGame = false;
        names[0] = cleanName(opts.myName, sv.names[0]); names[1] = sv.names[1]; decks[0] = sv.decks[0]; decks[1] = sv.decks[1];
        state.players[0].name = names[0]; s._overSent = state.phase === 'gameover'; state.confirm = confirm.slice(); state.manualPay = manual.slice(); state.goldOff = goldPay.map(x => !x);
      } else { names[0] = cleanName(opts.myName, 'Host'); decks[0] = needDeck(opts.myDeck); names[1] = 'Gast'; }
      setupPeer();
    } else if (mode === 'guest') {
      names[1] = cleanName(opts.myName, 'Gast'); names[0] = 'Host'; decks[1] = needDeck(opts.myDeck);
      setupPeer();
    }
    try { if ((mode === 'host' || mode === 'guest') && root.RB && RB.Presence && RB.Presence.attach) RB.Presence.attach(s, mode); } catch (e) { /* ignore */ }
    return s;
  }

  RB.Session = {
    getSavedHostGame: st => { const o = readSave(st); return o ? { savedAt: o.savedAt, names: o.names.slice(), turn: o.state.turn, points: [o.state.players[0].points, o.state.players[1].points] } : null; },
    clearSavedHostGame: st => { try { const sto = getStorage(st); if (sto) sto.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } },
    resumeHost: o => {
      o = o || {}; const sv = readSave(o.storage);
      if (!sv) throw new Error('No saved game found.');
      try { const errs = E().checkInvariants ? E().checkInvariants(sv.state) : []; if (errs.length) throw new Error('Saved game is corrupted.'); } catch (e) { throw new Error('Saved game is corrupted.'); }
      return make('host', Object.assign({}, o, { _saved: sv }));
    },
    createAI: o => make('ai', o),
    createHotseat: o => make('hotseat', o),
    createHost: o => make('host', o),
    createGuest: o => make('guest', o)
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

