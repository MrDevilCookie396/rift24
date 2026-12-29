(function (root) { const RB = root.RB = root.RB || {};
  if (!RB.Engine && typeof require === 'function') { try { require('./engine.js'); } catch (e) { /* Browser: engine.js wird vorher geladen */ } }
  // Aufbau dieser Datei: (1) RB.AI.legacy = eingefrorene KI v1 (unveraenderte Referenz fuer Staerketests), (2) RB.AI = KI v2 (Level leicht | normal | schwer).
  const legacy = (function () {
  // RB.AI - Computergegner.
  //   RB.AI.chooseAction(state, p, level)   -> action   (state-basiert; 'leicht' | 'normal'; 1-Ply-Lookahead auf Klonen)
  //   RB.AI.chooseFromView(view, level, rejected) -> action|null   (reine View-Heuristik, z.B. fuer Online-Gast / Tipps)
  //   RB.AI.stats = {decisions, fallbacks, ms}, RB.AI.resetStats(), RB.AI.seed(n)
  // Verdeckte Informationen: Die Bewertung nutzt nur oeffentliche Infos (Brett, Punkte, Handkartenzahl des Gegners)
  // und die eigene Hand. Die Engine laeuft nur zur Simulation der EIGENEN Aktion (Gegner passt in der Simulation immer).
  const AI = {};
  const E = () => RB.Engine;
  const NOT_RUNE = a => a.type !== 'tapRune' && a.type !== 'recycleRune' && a.type !== 'reorder';   // die KI nutzt Floating Mana nicht (Zahlung nimmt Runen selbst)
  const legalAI = (s, p) => E().legalActions(s, p).filter(NOT_RUNE);
  const D = () => RB.Cards.defs;
  const other = p => 1 - p;
  const isBf = z => z === 'bf0' || z === 'bf1';

  // ---------------------------------------------------------------- Zufall / Statistik / Zaehler
  let rs = (Date.now() ^ 0x9e3779b9) | 0;
  function rnd() { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const pick = a => a[Math.floor(rnd() * a.length)];
  AI.seed = n => { rs = n | 0; };
  AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0 };
  AI.resetStats = () => { AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0 }; };
  AI.lastError = null;
  const counters = [{ key: '', n: 0, acts: new Set(), cancelled: new Set() }, { key: '', n: 0, acts: new Set(), cancelled: new Set() }];
  function mem(p, key) { const c = counters[p]; if (c.key !== key) { c.key = key; c.n = 0; c.acts = new Set(); c.cancelled = new Set(); } return c; }
  function bump(p, key) { return ++mem(p, key).n; }
  const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  // Zeitbudget: weiche Grenze (Suche abbrechen) und harte Grenze
  let deadline = Infinity;
  const SOFT_MS = 700;
  const over = () => now() > deadline;

  // ---------------------------------------------------------------- Engine-Helfer
  function cloneFast(s) {            // ohne Log und Undo-Snapshots (schnell)
    const lg = s.log, un = s.undo; s.log = []; if (un !== undefined) delete s.undo;
    try { const c = JSON.parse(JSON.stringify(s)); c.simZ = true; return c; } finally { s.log = lg; if (un !== undefined) s.undo = un; }
  }
  function trySim(s, p, a) {         // Klon + Aktion; null wenn abgelehnt
    const c = cloneFast(s);
    let r; try { r = E().applyAction(c, p, a); } catch (e) { return null; }
    return r && r.ok ? c : null;
  }
  const accepts = (s, p, a) => !!trySim(s, p, a);
  const findCard = (s, id) => {
    for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.id === id) return h;
    for (const pl of s.players) {
      for (const z of ['hand', 'base', 'trash', 'runes', 'banished', 'deck']) for (const c of pl[z]) if (c.id === id) return c;
      if (pl.championZone && pl.championZone.id === id) return pl.championZone;
    }
    for (const b of s.battlefields) for (const c of b.units) if (c.id === id) return c;
    return null;
  };
  const energyOf = defId => { const d = D()[defId]; return d && d.energy != null ? d.energy : 0; };

  // ---------------------------------------------------------------- Bewertung
  const W_POINT = 50, W_MIGHT = 4, W_BF = 20;
  const typeOf = defId => { const d = D()[defId]; return d ? d.type : 'unit'; };
  function cardVal(defId) {
    const d = D()[defId]; if (!d) return 3;
    if (d.type === 'unit') return 3 + 0.5 * (d.energy || 0);
    if (d.type === 'spell') return 2.5 + 0.4 * (d.energy || 0);
    if (d.type === 'gear') return 3 + 0.4 * (d.energy || 0);
    return 2;
  }
  function unitVal(s, c) {
    const E_ = E(), t = typeOf(c.defId);
    if (t === 'gear') return 3.5 + 0.5 * (D()[c.defId].energy || 0);        // Ausruestung: Wert ~ Kosten (+Faehigkeit)
    let m = Math.max(0, E_.getMight(s, c));
    if (c.stunned) m *= 0.6;
    let v = m * W_MIGHT + 2;
    if (E_.hasKeyword(s, c, 'Tank')) v += 2;
    if (E_.hasKeyword(s, c, 'Ganking')) v += 2;
    const d = D()[c.defId];
    if (d && (d.activated && d.activated.length || d.triggers && d.triggers.length)) v += 1;   // Faehigkeiten haben Wert
    return v;
  }
  const isUnitC = c => { const t = typeOf(c.defId); return t === 'unit' || t === 'token'; };
  function hiddenCount(s, pi) { let n = 0; for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.owner === pi) n++; return n; }
  function evaluate(s, me) {
    if (s.phase === 'gameover') return s.winner === me ? 1e6 : (s.winner === other(me) ? -1e6 : 0);
    const opp = other(me), A = s.players[me], B = s.players[opp];
    const ws = (E().winScore ? E().winScore(s) : 8) || 8;
    let v = (A.points - B.points) * W_POINT + 1.5 * (A.points * A.points - B.points * B.points);
    if (A.points >= ws - 1) v += 12 * (A.scoredThisTurn || []).length;
    const board = pi => {
      let t = 0; const pl = s.players[pi];
      for (const c of pl.base) t += unitVal(s, c);
      for (const bf of s.battlefields) for (const c of bf.units) if (c.controller === pi) t += unitVal(s, c);
      return t;
    };
    v += board(me) - board(opp);
    // Hand: eigene Karten bekannt, gegnerische nur gezaehlt (verdeckt)
    let hv = 0; for (const c of A.hand) hv += cardVal(c.defId);
    if (A.championZone) hv += cardVal(A.championZone.defId);
    v += hv - (B.hand.length + (B.championZone ? 1 : 0)) * 3.4;
    // Verdeckte Karten (Hidden): eigene bekannt, gegnerische nur gezaehlt
    for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.owner === me) v += cardVal(h.defId) + 6;
    v -= hiddenCount(s, opp) * (3.4 + 6);
    // Runen (Rune recyceln kostet Runen) + bereite Runen (Tempo)
    v += (A.runes.length - B.runes.length) * 3.5;
    let ready = 0; for (const r of A.runes) if (!r.exhausted) ready++;
    v += ready * 1.0;
    // Battlefields
    const ahead = A.points > B.points;
    for (const bf of s.battlefields) {
      if (bf.controller === me) {
        v += W_BF;
        let def = 0; for (const c of bf.units) if (c.controller === me) def += Math.max(0, E().getMight(s, c));
        let thr = 0;
        for (const c of B.base) if (isUnitC(c)) thr += Math.max(0, E().getMight(s, c));
        for (const b2 of s.battlefields) if (b2 !== bf) for (const c of b2.units) if (c.controller === opp && E().hasKeyword(s, c, 'Ganking')) thr += Math.max(0, E().getMight(s, c));
        if (thr > def) v -= (ahead ? 15 : 12) * Math.min(1, (thr - def + 1) / 4);
      } else if (bf.controller === opp) v -= W_BF;
    }
    return v;
  }
  AI.evaluate = evaluate;

  // ---------------------------------------------------------------- Simulation
  function quickReply(s, who, me, depth) {
    const d = s.decision;
    switch (d.kind) {
      case 'priority': return { type: 'pass' };
      case 'mulligan': return { type: 'choose', ids: [] };
      case 'targets':
        if (who === me && depth < 1 && !over()) { try { const a = pickTargets(s, who, d, depth + 1); if (a) return a; } catch (e) { /* default */ } }
        return { type: 'choose', ids: (d.candidates || []).slice(0, d.min) };
      case 'option':
        if (who === me && depth < 1 && !over()) { try { const a = pickOption(s, who, d, depth + 1); if (a) return a; } catch (e) { /* default */ } }
        return { type: 'option', index: 0 };
      case 'assign': return { type: 'assign', map: Object.assign({}, d.suggested) };
    }
    const f = fallbackCandidates(s, who); return f.length ? f[0] : { type: 'pass' };
  }
  function settle(s, me, depth) {
    for (let i = 0; i < 40; i++) {
      if (s.phase === 'gameover') return s;
      const d = s.decision; if (!d || d.kind === 'main') return s;
      const a = quickReply(s, d.player, me, depth);
      let r; try { r = E().applyAction(s, d.player, a); } catch (e) { return s; }
      if (!r.ok) {
        let done = false;
        for (const f of fallbackCandidates(s, d.player)) { const c = trySim(s, d.player, f); if (c) { r = E().applyAction(s, d.player, f); done = !!r.ok; break; } }
        if (!done) return s;
      }
    }
    return s;
  }
  function sim(s, p, a, depth) {      // -> {s, score} | null
    const c = trySim(s, p, a); if (!c) return null;
    settle(c, p, depth || 0);
    return { s: c, score: evaluate(c, p) };
  }

  // ---------------------------------------------------------------- Zielwahl (generisch per Lookahead)
  function combos(arr, k, cap) {
    const out = [], cur = [];
    (function rec(i) {
      if (out.length >= cap) return;
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let j = i; j < arr.length; j++) { cur.push(arr[j]); rec(j + 1); cur.pop(); if (out.length >= cap) return; }
    })(0);
    return out;
  }
  const RECYCLE_RE = /recycel|recycl/i;
  function revealedChoice(s, p, d) {       // Karten, die nur der Entscheider sieht (Vision / Candlelit)
    const runes = s.players[p].runes.length;
    const bad = d.cards.filter(c => energyOf(c.defId) >= runes + 3).map(c => c.id);
    const ids = bad.filter(id => d.candidates.indexOf(id) >= 0).slice(0, d.max);
    while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
    return { type: 'choose', ids };
  }
  function pickTargets(s, p, d, depth, real) {
    if (d.cards && d.cards.length && RECYCLE_RE.test(d.prompt || '')) return revealedChoice(s, p, d);
    const cands = d.candidates || [], n = cands.length, min = d.min, max = Math.min(d.max, n);
    if (min > max) return { type: 'choose', ids: cands.slice(0, min) };
    let sets = [];
    if (min <= 1) {
      if (min === 0) sets.push([]);
      sets = sets.concat(cands.slice(0, 14).map(id => [id]));
    } else sets = combos(cands.slice(0, 8), min, 30);
    let best = null; const scored = [];
    for (const set of sets) {
      if (set.length < min || set.length > max) continue;
      if (best && over()) break;
      const r = sim(s, p, { type: 'choose', ids: set }, depth); if (!r) continue;
      scored.push({ set, score: r.score });
      if (!best || r.score > best.score) best = { a: { type: 'choose', ids: set }, score: r.score };
    }
    if (max >= 2 && min <= 1 && !over()) {      // Paare / Tripel aus den besten Einzelzielen
      const top = scored.filter(x => x.set.length === 1).sort((a, b) => b.score - a.score).slice(0, 4).map(x => x.set[0]);
      const extra = [];
      for (let k = 2; k <= Math.min(max, 3, top.length); k++) for (const c of combos(top, k, 8)) extra.push(c);
      for (const set of extra) { if (over()) break; const r = sim(s, p, { type: 'choose', ids: set }, depth); if (r && (!best || r.score > best.score + 0.01)) best = { a: { type: 'choose', ids: set }, score: r.score }; }
    }
    if (d.canCancel && !over()) {
      const r = sim(s, p, { type: 'cancel' }, depth);
      if (r && (!best || r.score > best.score + 0.5)) { if (real && d.forCard) mem(p, memKey(s, p)).cancelled.add(d.forCard); return { type: 'cancel' }; }
    }
    return best ? best.a : null;
  }
  function pickOption(s, p, d, depth) {
    if (d.cards && d.cards.length && d.options.length === 2 && d.options.some(o => RECYCLE_RE.test(o))) {      // Vision: Recyceln?
      const runes = s.players[p].runes.length;
      const rec = d.options.findIndex(o => RECYCLE_RE.test(o));
      const keep = rec === 0 ? 1 : 0;
      return { type: 'option', index: energyOf(d.cards[0].defId) >= runes + 3 ? rec : keep };
    }
    if (d.cards && d.cards.length > 1 && d.options.length === d.cards.length) {      // Reihenfolge: billigste zuerst oben
      let bi = 0, bc = Infinity; d.cards.forEach((c, i) => { const e = energyOf(c.defId); if (e < bc) { bc = e; bi = i; } });
      return { type: 'option', index: bi };
    }
    let best = null;
    for (let i = 0; i < d.options.length; i++) {
      if (best && over()) break;
      const r = sim(s, p, { type: 'option', index: i }, depth); if (!r) continue;
      if (!best || r.score > best.score + 0.01) best = { a: { type: 'option', index: i }, score: r.score };
    }
    if (d.canCancel && !over()) { const r = sim(s, p, { type: 'cancel' }, depth); if (r && best && r.score > best.score + 0.5) return { type: 'cancel' }; }
    return best ? best.a : null;
  }

  // ---------------------------------------------------------------- Mulligan
  function mulliganChoice(s, p, d) {
    const hand = s.players[p].hand;
    const ids = d.candidates.map(id => hand.find(c => c.id === id)).filter(Boolean).filter(c => energyOf(c.defId) >= 6)
      .sort((a, b) => energyOf(b.defId) - energyOf(a.defId)).slice(0, Math.min(2, d.max)).map(c => c.id);
    while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
    return { type: 'choose', ids };
  }

  // ---------------------------------------------------------------- Kandidaten (Hauptphase / Prioritaet)
  const memKey = (s, p) => s.seed + '|' + s.turn + '|' + p;
  function isMana(s, a) {
    try { const c = findCard(s, a.cardId); if (!c) return false; const x = E()._.abilitiesOf(s, c)[a.ability]; return !!(x && x.ab && x.ab.mana); } catch (e) { return false; }
  }
  function playCandidates(s, p, legal, cancelled) {
    const seen = {}, out = [];
    for (const a of legal) {
      if (a.type !== 'play') continue;
      if (cancelled && cancelled.has(a.cardId)) continue;
      const c = findCard(s, a.cardId);
      const k = (c ? c.defId : a.cardId) + '|' + (a.to || '') + '|' + (a.accelerate ? 1 : 0) + '|' + (a.extra ? 1 : 0) + '|' + (c && c.zone === 'hidden' ? 'h' + c.id : '');
      if (seen[k]) continue; seen[k] = 1; out.push(a);
    }
    return out;
  }
  function activateCandidates(s, p, legal, m) {
    const out = [];
    for (const a of legal) {
      if (a.type !== 'activate') continue;
      if (m.acts.has(a.cardId + ':' + a.ability)) continue;
      if (isMana(s, a)) continue;
      out.push(a);
    }
    return out;
  }
  function hideCandidates(legal) {
    const seen = {}, out = [];
    for (const a of legal) if (a.type === 'hide') { const k = a.cardId; if (seen[k]) continue; seen[k] = 1; out.push(a); }
    return out;
  }
  function moveCandidates(s, p, legal) {
    const by = {};
    for (const a of legal) if (a.type === 'move' && a.to !== 'base') (by[a.to] = by[a.to] || []).push(a.unitIds[0]);
    const out = [];
    const mt = id => { const c = findCard(s, id); return c ? E().getMight(s, c) : 0; };
    for (const to of Object.keys(by)) {
      const ids = by[to].slice().sort((x, y) => mt(y) - mt(x));
      for (const id of ids) out.push({ type: 'move', unitIds: [id], to });
      for (let k = 2; k <= Math.min(4, ids.length); k++) out.push({ type: 'move', unitIds: ids.slice(0, k), to });
      if (ids.length > 4) out.push({ type: 'move', unitIds: ids, to });
    }
    return out;
  }
  function mainChoice(s, p, d, legal) {
    const m = mem(p, memKey(s, p));
    if (++m.n > 30) return { type: 'endTurn' };
    const base = evaluate(s, p);
    let best = null;
    const cands = moveCandidates(s, p, legal).concat(playCandidates(s, p, legal, m.cancelled), activateCandidates(s, p, legal, m), hideCandidates(legal));
    for (const a of cands) {
      if (best && over()) break;
      const r = sim(s, p, a, 0); if (!r) continue;
      if (!best || r.score > best.score) best = { a, score: r.score };
    }
    if (best && best.score > base + 0.5) { if (best.a.type === 'activate') m.acts.add(best.a.cardId + ':' + best.a.ability); return best.a; }
    return { type: 'endTurn' };
  }
  function priorityChoice(s, p, d, legal) {
    const m = mem(p, memKey(s, p));
    const plays = playCandidates(s, p, legal, m.cancelled).concat(activateCandidates(s, p, legal, m));
    if (!plays.length) return { type: 'pass' };
    if (++m.n > 60) return { type: 'pass' };
    const b = sim(s, p, { type: 'pass' }, 0);
    const base = b ? b.score : evaluate(s, p);
    let best = null;
    for (const a of plays) { if (best && over()) break; const r = sim(s, p, a, 0); if (r && (!best || r.score > best.score)) best = { a, score: r.score }; }
    if (best && best.score > base + 1.5) { if (best.a.type === 'activate') m.acts.add(best.a.cardId + ':' + best.a.ability); return best.a; }
    return { type: 'pass' };
  }
  function normal(s, p) {
    const d = s.decision, legal = legalAI(s, p);
    switch (d.kind) {
      case 'mulligan': return mulliganChoice(s, p, d);
      case 'main': return mainChoice(s, p, d, legal);
      case 'priority': return priorityChoice(s, p, d, legal);
      case 'targets': return pickTargets(s, p, d, 1, true);
      case 'option': return pickOption(s, p, d, 1);
      case 'assign': return { type: 'assign', map: Object.assign({}, d.suggested) };
    }
    const f = fallbackCandidates(s, p); return f.length ? f[0] : null;
  }

  // ---------------------------------------------------------------- 'leicht'
  function leicht(s, p) {
    const d = s.decision, legal = legalAI(s, p);
    switch (d.kind) {
      case 'mulligan': {
        const hand = s.players[p].hand;
        const ids = d.candidates.filter(id => { const c = hand.find(x => x.id === id); return c && energyOf(c.defId) >= 7; }).slice(0, 2);
        while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
        return { type: 'choose', ids };
      }
      case 'main': {
        const m = mem(p, memKey(s, p));
        if (++m.n > 14) return { type: 'endTurn' };
        const plays = legal.filter(a => a.type === 'play' && !a.accelerate);
        const units = plays.filter(a => a.to !== undefined), spells = plays.filter(a => a.to === undefined);
        const moves = legal.filter(a => a.type === 'move' && a.to !== 'base');
        const acts = activateCandidates(s, p, legal, m), hides = hideCandidates(legal);
        if (units.length && rnd() < 0.8) return pick(units);
        if (moves.length && rnd() < 0.4) return pick(moves);
        if (spells.length && rnd() < 0.3) return pick(spells);
        if (hides.length && rnd() < 0.3) return pick(hides);
        if (acts.length && rnd() < 0.25) { const a = pick(acts); m.acts.add(a.cardId + ':' + a.ability); return a; }
        return { type: 'endTurn' };
      }
      case 'priority': {
        const m = mem(p, memKey(s, p));
        const plays = legal.filter(a => a.type === 'play');
        if (plays.length && rnd() < 0.15 && ++m.n < 40) return pick(plays);
        return { type: 'pass' };
      }
      case 'targets': {
        if (d.canCancel && rnd() < 0.05) return { type: 'cancel' };
        const n = d.candidates.length, hi = Math.min(d.max, n), k = d.min + Math.floor(rnd() * (hi - d.min + 1));
        const c = d.candidates.slice(), ids = [];
        while (ids.length < k && c.length) ids.push(c.splice(Math.floor(rnd() * c.length), 1)[0]);
        return { type: 'choose', ids };
      }
      case 'option': return { type: 'option', index: Math.floor(rnd() * d.options.length) };
      case 'assign': return { type: 'assign', map: Object.assign({}, d.suggested) };
    }
    const f = fallbackCandidates(s, p); return f.length ? f[0] : null;
  }

  // ---------------------------------------------------------------- Rueckfall-Kette
  function fallbackCandidates(s, p) {
    const d = s.decision, out = [];
    if (!d || s.phase === 'gameover') return [{ type: 'pass' }];
    switch (d.kind) {
      case 'mulligan': out.push({ type: 'choose', ids: (d.candidates || []).slice(0, d.min || 0) }, { type: 'choose', ids: [] }); break;
      case 'main': out.push({ type: 'endTurn' }); for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a); break;
      case 'priority': out.push({ type: 'pass' }); for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a); break;
      case 'targets': {
        const c = d.candidates || [], hi = Math.min(d.max, c.length);
        let budget = 3000;
        for (let k = d.min; k <= hi && budget > 0; k++) for (const set of combos(c, k, Math.min(budget, 600))) { out.push({ type: 'choose', ids: set }); budget--; }
        if (d.canCancel) out.push({ type: 'cancel' });
        break;
      }
      case 'option': for (let i = 0; i < (d.options || []).length; i++) out.push({ type: 'option', index: i }); if (d.canCancel) out.push({ type: 'cancel' }); break;
      case 'assign': out.push({ type: 'assign', map: Object.assign({}, d.suggested) }); break;
      default: for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a);
    }
    return out;
  }
  // Spielstart: Startspieler-Entscheidung (anfangen) und Battlefield-Wahl (einfache Heuristik: bevorzugt Hold/Conquer-Effekte, sonst die erste Option)
  function setupChoice(d) {
    if (!d || d.kind !== 'option' || !d.setupStep) return null;
    if (d.setupStep === 'first') return { type: 'option', index: 0 };
    let best = 0, bs = -1; (d.defIds || []).forEach((id, i) => { const dd = D()[id], t = dd ? String(dd.text || '') : ''; const sc = (/\b(Hold|Conquer)\b/i.test(t) ? 2 : 0) + (/can't|cannot/i.test(t) ? -1 : 0) + 1; if (sc > bs) { bs = sc; best = i; } });
    return { type: 'option', index: best };
  }
  function chooseAction(state, p, level) {
    const t0 = now();
    deadline = t0 + SOFT_MS;
    AI.stats.decisions++;
    const d = state && state.decision;
    if (!d || d.player !== p || state.phase === 'gameover') return { type: d && d.kind === 'main' ? 'endTurn' : 'pass' };
    let a = null;
    try { a = setupChoice(d) || (level === 'leicht' ? leicht(state, p) : normal(state, p)); } catch (e) { AI.lastError = e; AI.stats.errors++; a = null; }
    if (!(a && accepts(state, p, a))) {
      AI.stats.fallbacks++;
      a = null;
      for (const f of fallbackCandidates(state, p)) if (accepts(state, p, f)) { a = f; break; }
      if (!a) { const fc = fallbackCandidates(state, p); a = fc.length ? fc[0] : { type: 'pass' }; }
    }
    const dt = now() - t0; AI.stats.ms += dt; if (dt > AI.stats.maxMs) AI.stats.maxMs = dt;
    deadline = Infinity;
    return a;
  }
  AI.chooseAction = chooseAction;

  // ================================================================ View-Policy (ohne Engine-Zustand)
  const DMG_RE = /(\d+)\s*Schaden/;
  function viewIndex(view) {
    const idx = {}, loc = {};
    const add = (c, where) => { if (c && !c.hidden) { idx[c.id] = c; loc[c.id] = where; } };
    view.players.forEach((pl, i) => {
      pl.hand.forEach(c => add(c, 'hand')); add(pl.championZone, 'championZone'); add(pl.legend, 'legend');
      pl.base.forEach(c => add(c, 'base')); pl.trash.forEach(c => add(c, 'trash')); pl.runes.forEach(c => add(c, 'runes'));
    });
    view.battlefields.forEach(b => { b.units.forEach(c => add(c, b.id)); (b.hidden || []).forEach(c => add(c, 'hidden')); });
    return { idx, loc };
  }
  const vMight = (view, id) => { const c = view.computed && view.computed[id]; return c ? c.might : 0; };
  const vKw = (view, id, kw) => { const c = view.computed && view.computed[id]; if (!c) return 0; for (const k of c.keywords || []) { const m = /^(\w+)(?: (\d+))?$/.exec(k); if (m && m[1] === kw) return m[2] ? +m[2] : 1; } return 0; };
  function viewTargets(view, d, VI, level) {
    const me = view.me, out = [], c = d.candidates || [], n = c.length, hi = Math.min(d.max, n);
    if (d.cards && d.cards.length && RECYCLE_RE.test(d.prompt || '')) {
      const runes = view.players[me].runes.length;
      const bad = d.cards.filter(x => energyOf(x.defId) >= runes + 3).map(x => x.id).filter(id => c.indexOf(id) >= 0).slice(0, hi);
      while (bad.length < d.min) { const x = c.find(id => bad.indexOf(id) < 0); if (x === undefined) break; bad.push(x); }
      out.push({ type: 'choose', ids: bad });
    } else if (level === 'leicht') {
      const cc = c.slice(), k = d.min + Math.floor(rnd() * (hi - d.min + 1)), ids = [];
      while (ids.length < k && cc.length) ids.push(cc.splice(Math.floor(rnd() * cc.length), 1)[0]);
      out.push({ type: 'choose', ids });
    } else {
      const forCard = d.forCard && VI.idx[d.forCard], def = forCard ? D()[forCard.defId] : null;
      const m = def && DMG_RE.exec(def.textDe || ''), dmg = m ? +m[1] : 0;
      const isMine = id => VI.idx[id] && VI.idx[id].controller === me && (VI.loc[id] === 'base' || isBf(VI.loc[id]));
      const isFoe = id => VI.idx[id] && VI.idx[id].controller !== me && isBf(VI.loc[id]);
      let want = 'foe';
      const txt = (def ? def.textDe : '') + ' ' + (d.prompt || '');
      if (/eigene|friendly|your own/i.test(d.prompt || '') && !/gegner|enemy|opponent/i.test(d.prompt || '')) want = 'mine';
      if (def && /\+\d+ Macht|Macht diesen Zug|bereit/.test(def.textDe || '') && !dmg) want = 'mine';
      if (/abwerf|discard/i.test(txt)) want = 'cheap';
      let ranked;
      if (want === 'cheap') ranked = c.slice().sort((a, b) => energyOf((VI.idx[a] || {}).defId) - energyOf((VI.idx[b] || {}).defId));
      else if (want === 'mine') ranked = c.slice().sort((a, b) => (isMine(b) - isMine(a)) || (vMight(view, b) - vMight(view, a)));
      else {
        ranked = c.slice().sort((a, b) => {
          const ka = dmg ? (vMight(view, a) <= dmg ? 1 : 0) : 0, kb = dmg ? (vMight(view, b) <= dmg ? 1 : 0) : 0;
          return (isFoe(b) - isFoe(a)) || (kb - ka) || (vMight(view, b) - vMight(view, a));
        });
        if (dmg && d.canCancel && !(ranked.length && isFoe(ranked[0]) && vMight(view, ranked[0]) <= dmg)) { out.push({ type: 'cancel' }); if (d.forCard) mem(me, 'v' + view.turn).cancelled.add(d.forCard); }
      }
      const k = Math.max(d.min, Math.min(hi, 1));
      out.push({ type: 'choose', ids: ranked.slice(0, k) });
    }
    for (let k = d.min; k <= hi && out.length < 400; k++) for (const set of combos(c, k, 150)) out.push({ type: 'choose', ids: set });
    if (d.canCancel) out.push({ type: 'cancel' });
    return out;
  }
  function viewCandidates(view, level) {
    const me = view.me, d = view.decision, legal = (view.legal || []).filter(NOT_RUNE), VI = viewIndex(view), out = [];
    const runes = view.players[me].runes.length;
    const hand = view.players[me].hand.concat(view.players[me].championZone ? [view.players[me].championZone] : []);
    const cardOf = id => VI.idx[id];
    switch (d.kind) {
      case 'mulligan': {
        const bad = (d.candidates || []).map(id => cardOf(id)).filter(c => c && energyOf(c.defId) >= (level === 'leicht' ? 7 : 6)).sort((a, b) => energyOf(b.defId) - energyOf(a.defId)).slice(0, Math.min(2, d.max)).map(c => c.id);
        while (bad.length < d.min) { const x = (d.candidates || []).find(id => bad.indexOf(id) < 0); if (x === undefined) break; bad.push(x); }
        out.push({ type: 'choose', ids: bad }, { type: 'choose', ids: [] });
        break;
      }
      case 'priority': out.push({ type: 'pass' }); break;
      case 'targets': return viewTargets(view, d, VI, level);
      case 'option': {
        if (d.cards && d.cards.length === 1 && d.options.length === 2 && d.options.some(o => RECYCLE_RE.test(o))) {
          const rec = d.options.findIndex(o => RECYCLE_RE.test(o));
          out.push({ type: 'option', index: energyOf(d.cards[0].defId) >= runes + 3 ? rec : 1 - rec });
        } else if (d.cards && d.cards.length > 1 && d.cards.length === d.options.length) {
          let bi = 0, bc = Infinity; d.cards.forEach((c, i) => { const e = energyOf(c.defId); if (e < bc) { bc = e; bi = i; } }); out.push({ type: 'option', index: bi });
        }
        if (level === 'leicht') out.unshift({ type: 'option', index: Math.floor(rnd() * d.options.length) });
        for (let i = 0; i < d.options.length; i++) out.push({ type: 'option', index: i });
        if (d.canCancel) out.push({ type: 'cancel' });
        break;
      }
      case 'assign': out.push({ type: 'assign', map: Object.assign({}, d.suggested) }); break;
      default: for (const a of legal) if (a.type !== 'concede') out.push(a); break;
      case 'main': {
        if (level === 'leicht') {
          if (bump(me, 'v' + view.turn) > 14) { out.push({ type: 'endTurn' }); break; }
          const plays = legal.filter(a => a.type === 'play' && !a.accelerate);
          const units = plays.filter(a => a.to !== undefined), spells = plays.filter(a => a.to === undefined);
          const moves = legal.filter(a => a.type === 'move' && a.to !== 'base');
          if (units.length && rnd() < 0.8) out.push(pick(units));
          else if (moves.length && rnd() < 0.4) out.push(pick(moves));
          else if (spells.length && rnd() < 0.3) out.push(pick(spells));
          out.push({ type: 'endTurn' });
          break;
        }
        const vm = mem(me, 'v' + view.turn), vcancel = vm.cancelled;
        if (++vm.n > 30) { out.push({ type: 'endTurn' }); break; }
        const foeUnits = [];
        view.battlefields.forEach(b => b.units.forEach(u => { if (u.controller !== me) foeUnits.push(u); }));
        // 1. Schadenszauber, die eine gegnerische Einheit toeten
        const kills = [];
        for (const a of legal) {
          if (a.type !== 'play' || a.to !== undefined || vcancel.has(a.cardId)) continue;
          const c = cardOf(a.cardId), def = c && D()[c.defId], m = def && def.type === 'spell' && DMG_RE.exec(def.textDe || '');
          if (!m || !/Action|Reaction/.test(def.textDe || '') && !(def.keywords && (def.keywords.Action || def.keywords.Reaction))) continue;
          if (/Trash|Hand/.test((def.textDe || '').split(':')[1] || '')) continue;
          const dmg = +m[1];
          const victim = foeUnits.filter(u => vMight(view, u.id) - u.damage <= dmg).sort((x, y) => vMight(view, y.id) - vMight(view, x.id))[0];
          if (victim) kills.push({ a, v: vMight(view, victim.id) - (energyOf(c.defId)) * 0.5 });
        }
        kills.sort((x, y) => y.v - x.v); if (kills.length && kills[0].v > 0) out.push(kills[0].a);
        // 2. Angriffe / Eroberungen
        const moversTo = {};
        for (const a of legal) if (a.type === 'move' && a.to !== 'base' && a.unitIds.length === 1 && VI.loc[a.unitIds[0]] === 'base') (moversTo[a.to] = moversTo[a.to] || []).push(a.unitIds[0]);
        const attacks = [];
        for (const bf of view.battlefields) {
          const movers = (moversTo[bf.id] || []).slice().sort((x, y) => vMight(view, y) - vMight(view, x));
          if (!movers.length || bf.controller === me) continue;
          const foes = bf.units.filter(u => u.controller !== me);
          if (!foes.length) { attacks.push({ a: { type: 'move', unitIds: [movers[movers.length - 1]], to: bf.id }, v: 100 }); continue; }
          let foeSum = 0; foes.forEach(u => { foeSum += vMight(view, u.id) + vKw(view, u.id, 'Shield'); });
          const ids = []; let sum = 0;
          for (const id of movers) { ids.push(id); sum += vMight(view, id) + vKw(view, id, 'Assault'); if (sum >= foeSum + 1) break; }
          if (sum >= foeSum + 1) attacks.push({ a: { type: 'move', unitIds: ids, to: bf.id }, v: 50 - ids.length });
        }
        attacks.sort((x, y) => y.v - x.v); attacks.forEach(x => out.push(x.a));
        // 3. Einheiten ausspielen (teuerste zuerst), Spezialfall: offenes Battlefield
        const ctrl = id => { const b = view.battlefields.find(x => x.id === id); return b ? b.controller : null; };
        const plays = [];
        for (const a of legal) {
          if (a.type !== 'play' || a.accelerate || vcancel.has(a.cardId)) continue;
          const c = cardOf(a.cardId); if (!c) continue;
          const def = D()[c.defId];
          if (a.to === undefined) { if (def.type === 'gear') plays.push({ a, v: energyOf(c.defId) + 1 }); continue; }
          let v = energyOf(c.defId) * 2 + (def.might || 0);
          if (a.to === 'base') v += 0.5;
          else if (ctrl(a.to) !== me) v += 200;               // offenes Battlefield (Sneaky Deckhand / Sai Scout)
          else { const b = view.battlefields.find(x => x.id === a.to); if (b && !b.units.some(u => u.controller === me)) v += 1; else v -= 5; }
          plays.push({ a, v });
        }
        plays.sort((x, y) => y.v - x.v); plays.forEach(x => out.push(x.a));
        out.push({ type: 'endTurn' });
        break;
      }
    }
    return out;
  }
  function chooseFromView(view, level, rejected) {
    level = level === 'leicht' ? 'leicht' : 'normal';
    const d = view && view.decision;
    if (!d || d.waiting || view.phase === 'gameover') return null;
    let cands; try { const sc = setupChoice(d); cands = sc ? [sc] : viewCandidates(view, level); } catch (e) { AI.lastError = e; cands = []; }
    const rej = new Set((rejected || []).map(x => typeof x === 'string' ? x : JSON.stringify(x)));
    const tail = d.kind === 'main' ? [{ type: 'endTurn' }] : d.kind === 'priority' ? [{ type: 'pass' }] : [];
    for (const a of cands.concat(tail)) if (!rej.has(JSON.stringify(a))) return a;
    for (const a of (view.legal || []).filter(NOT_RUNE)) if (a.type !== 'concede' && !rej.has(JSON.stringify(a))) return a;
    return cands.length ? cands[cands.length - 1] : { type: 'pass' };
  }
  AI.chooseFromView = chooseFromView;

  return AI; })();
  // =====================================================================================================================
  // RB.AI - Computergegner v2.
  //   RB.AI.chooseAction(state, p, level)   -> action   (state-basiert; 'leicht' | 'normal' | 'schwer' (UI: Hard) | 'expert')
  //   RB.AI.chooseActionAsync(...)          -> Promise<action>, rechnet in Scheiben
  //   RB.AI.legacy                          -> eingefrorene KI v1 (gleiche Schnittstelle, Referenz fuer test/ai.strength.test.js)
  //   RB.AI.chooseFromView(view, level, rejected) -> action|null   (reine View-Heuristik, z.B. fuer Online-Gast / Tipps)
  //   RB.AI.stats = {decisions, fallbacks, ms}, RB.AI.resetStats(), RB.AI.seed(n)
  // Verdeckte Informationen: Jede Entscheidung laeuft auf einer ausgewuerfelten Welt (determinize) - kein Spicken.
  const AI = {};
  const E = () => RB.Engine;
  const NOT_RUNE = a => a.type !== 'tapRune' && a.type !== 'recycleRune' && a.type !== 'reorder';   // die KI nutzt Floating Mana nicht (Zahlung nimmt Runen selbst)
  const legalAI = (s, p) => E().legalActions(s, p).filter(NOT_RUNE);
  const D = () => RB.Cards.defs;
  const isBf = z => typeof z === 'string' && /^bf\d$/.test(z);
  // Teams (2v2: Sitze 0+2 gegen 1+3). In 1v1 ist ally(a,b) === (a === b). AI.teamAware = false nur fuer den Vergleichstest (naive KI).
  AI.teamAware = true;
  const ally = (a, b) => a != null && b != null && (AI.teamAware ? (a % 2) === (b % 2) : a === b);
  const foe = (a, b) => a != null && b != null && !ally(a, b);
  const isTeam = s => s.players.length === 4;
  const seatsOf = (s, p) => s.players.map((_, i) => i).filter(i => ally(i, p));        // eigenes Team
  const foesOf = (s, p) => !AI.teamAware ? [(p + 1) % s.players.length] : s.players.map((_, i) => i).filter(i => foe(i, p));

  // ---------------------------------------------------------------- Zufall / Statistik / Zaehler
  let rs = (Date.now() ^ 0x9e3779b9) | 0;
  function rnd() { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const pick = a => a[Math.floor(rnd() * a.length)];
  AI.seed = n => { rs = n | 0; aiSeed = n | 0; legacy.seed(n); };
  AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0, sims: 0 };
  AI.resetStats = () => { AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0, sims: 0 }; };
  AI.lastError = null;
  let counters = [0, 1, 2, 3].map(() => ({ key: '', n: 0, acts: new Set(), cancelled: new Set() }));
  function mem(p, key) { const c = counters[p]; if (c.key !== key) { c.key = key; c.n = 0; c.acts = new Set(); c.cancelled = new Set(); } return c; }
  function bump(p, key) { return ++mem(p, key).n; }
  const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  // Budget je Entscheidung: Suchknoten (deterministisch, Hauptgrenze) und Zeit (Notbremse fuer langsame Geraete, Handy)
  let deadline = Infinity, nodesLeft = Infinity;
  const CFG = { leicht: { ms: 120, nodes: 0, depth: 0, beam: 0 }, normal: { ms: 150, nodes: 300, depth: 3, beam: 5 }, schwer: { ms: 600, nodes: 1100, depth: 4, beam: 6 } };
  const over = () => now() > deadline;                   // Zeitgrenze (auch fuer verschachtelte Zielwahl)
  const outOfNodes = () => nodesLeft <= 0 || now() > deadline;

  // ---------------------------------------------------------------- Engine-Helfer
  function copy(o) {                 // schnelle Tiefenkopie (~2,5x schneller als JSON)
    if (o === null || typeof o !== 'object') return o;
    if (Array.isArray(o)) { const a = new Array(o.length); for (let i = 0; i < o.length; i++) a[i] = copy(o[i]); return a; }
    const r = {}; for (const k in o) { const v = o[k]; if (v !== undefined) r[k] = copy(v); } return r;
  }
  function cloneFast(s) {            // ohne Log und Undo-Snapshots (schnell)
    const lg = s.log, un = s.undo, ev = s.events; s.log = []; s.events = []; if (un !== undefined) delete s.undo;      // Protokoll/Ereignisse: fuer die Suche unnoetig (spart >50 % der Klonzeit)
    try { const c = copy(s); c.simZ = true; return c; } finally { s.log = lg; s.events = ev; if (un !== undefined) s.undo = un; }
  }
  function trySim(s, p, a) {         // Klon + Aktion; null wenn abgelehnt
    AI.stats.sims++;
    const c = cloneFast(s);
    let r; try { r = E().applyAction(c, p, a); } catch (e) { return null; }
    return r && r.ok ? c : null;
  }
  const accepts = (s, p, a) => !!trySim(s, p, a);
  const findCard = (s, id) => {
    for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.id === id) return h;
    for (const pl of s.players) {
      for (const z of ['hand', 'base', 'trash', 'runes', 'banished', 'deck']) for (const c of pl[z]) if (c.id === id) return c;
      if (pl.championZone && pl.championZone.id === id) return pl.championZone;
    }
    for (const b of s.battlefields) for (const c of b.units) if (c.id === id) return c;
    return null;
  };
  const energyOf = defId => { const d = D()[defId]; return d && d.energy != null ? d.energy : 0; };

  // ---------------------------------------------------------------- Bewertung
  const W = AI.W = { point: 50, might: 4, bf: 20, unit: 2, hand: 1, oppHand: 3.4, rune: 3.5, ready: 1.0, quad: 1.5, thr: 1, instant: 0, bfo: 0, cliff: 300, hold: 0, ctrlMight: 0 };
  const W_POINT = 50, W_BF = 20;
  const typeOf = defId => { const d = D()[defId]; return d ? d.type : 'unit'; };
  function cardVal(defId) {
    const d = D()[defId]; if (!d) return 3;
    if (d.type === 'unit') return 3 + 0.5 * (d.energy || 0);
    if (d.type === 'spell') return 2.5 + 0.4 * (d.energy || 0);
    if (d.type === 'gear') return 3 + 0.4 * (d.energy || 0);
    return 2;
  }
  // Zeitweilige Might-Boni (Mods mit 'until') zaehlen nicht als Brettwert.
  function tempMight(c) { let t = 0; for (const m of (c.mods || [])) if (m.might > 0 && m.until) t += m.might; return t; }
  // Klassifikation nach Kartentext: reiner zeitweiliger Kampf-Buff (+N Might / Assault / Shield / Tank / Ganking 'this turn') ohne Schaden/Entfernung/Bewegung.
  const BUFF_RE = /(\+\d+\s*\[S\]|\[(Assault|Shield|Tank|Ganking|Deflect)[^\]]*\]|Double [^.]*Might)[^.]*this turn/i;
  const NOT_PURE_RE = /deal |damage|kill|stun|-\d+\s*\[S\]|move |banish|ready |recycle|counter|channel|play (two|a |an )/i;
  const tempBuffCache = {};
  function isTempBuff(defId) {
    if (defId in tempBuffCache) return tempBuffCache[defId];
    const d = D()[defId]; let r = false;
    if (d && d.type === 'spell') { const t = (d.text || '').replace(/\([^)]*\)/g, ''); r = BUFF_RE.test(t) && !NOT_PURE_RE.test(t); }
    return (tempBuffCache[defId] = r);
  }
  AI.isTempBuff = isTempBuff;
  function unitVal(s, c) {
    const E_ = E(), t = typeOf(c.defId);
    if (t === 'gear') return 3.5 + 0.5 * (D()[c.defId].energy || 0);        // Ausruestung: Wert ~ Kosten (+Faehigkeit)
    let m = Math.max(0, E_.getMight(s, c) - tempMight(c));      // zeitweilige Boni zaehlen nicht als Brettwert
    if (c.stunned) m *= 0.6;
    let v = m * W.might + W.unit;
    if (E_.hasKeyword(s, c, 'Tank')) v += 2;
    if (E_.hasKeyword(s, c, 'Ganking')) v += 2;
    const d = D()[c.defId];
    if (d && (d.activated && d.activated.length || d.triggers && d.triggers.length)) v += 1;   // Faehigkeiten haben Wert
    return v;
  }
  const isUnitC = c => { const t = typeOf(c.defId); return t === 'unit' || t === 'token'; };
  function hiddenCount(s, pi) { let n = 0; for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.owner === pi) n++; return n; }
  function evaluate(s, me) {
    const foes = foesOf(s, me), mine = seatsOf(s, me);
    if (s.phase === 'gameover') return ally(s.winner, me) ? 1e6 : (foe(s.winner, me) ? -1e6 : 0);
    const A = s.players[me], B = s.players[foes[0]];             // Punkte sind im Team gemeinsam
    const ws = (E().winScore ? E().winScore(s) : 8) || 8;
    let v = (A.points - B.points) * W.point + W.quad * (A.points * A.points - B.points * B.points);
    if (A.points >= ws - 1) { let k = 0; for (const q of mine) k += (s.players[q].scoredThisTurn || []).length; v += 12 * k; }
    const board = pi => {
      let t = 0; const pl = s.players[pi];
      for (const c of pl.base) t += unitVal(s, c);
      for (const bf of s.battlefields) for (const c of bf.units) if (c.controller === pi) t += unitVal(s, c);
      return t;
    };
    let own = 0; for (const q of mine) own += board(q);
    let their = 0; for (const q of foes) their += board(q);
    v += own - their;
    // Hand: eigene Karten bekannt, alle anderen nur gezaehlt (verdeckt)
    let hv = 0; for (const c of A.hand) hv += cardVal(c.defId);
    if (A.championZone) hv += cardVal(A.championZone.defId);
    const handN = q => s.players[q].hand.length + (s.players[q].championZone ? 1 : 0);
    let fh = 0; for (const q of foes) fh += handN(q);
    v += W.hand * hv - fh * W.oppHand;
    for (const q of mine) if (q !== me) v += handN(q) * W.oppHand;
    // Verdeckte Karten (Hidden): eigene bekannt, andere nur gezaehlt
    for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.owner === me) v += cardVal(h.defId) + 6;
    for (const q of mine) if (q !== me) v += hiddenCount(s, q) * (3.4 + 6);
    for (const q of foes) v -= hiddenCount(s, q) * (3.4 + 6);
    // Runen (Rune recyceln kostet Runen) + bereite Runen (Tempo)
    let ru = 0; for (const q of mine) ru += s.players[q].runes.length; for (const q of foes) ru -= s.players[q].runes.length;
    v += ru * W.rune;
    let ready = 0; for (const r of A.runes) if (!r.exhausted) ready++;
    v += ready * W.ready;
    if (W.instant) { let k = 0; for (const c of A.hand) { const d = D()[c.defId]; if (d && d.type === 'spell' && d.keywords && (d.keywords.Reaction || d.keywords.Action) && (d.energy || 0) <= ready) k++; } v += k * W.instant; }
    if (W.cliff && s.phase !== 'gameover') v += holdCliff(s, me);
    // Battlefields
    const ahead = A.points > B.points;
    for (const bf of s.battlefields) {
      if (ally(bf.controller, me)) {
        v += W.bf + (!ally(s.active, me) ? W.bfo : 0);
        let def = 0; for (const c of bf.units) if (ally(c.controller, me)) def += Math.max(0, E().getMight(s, c));
        let thr = 0;
        for (const q of foes) {                                    // staerkste Bedrohung eines einzelnen Gegners (nur einer ist am Zug)
          let t = 0;
          for (const c of s.players[q].base) if (isUnitC(c)) t += Math.max(0, E().getMight(s, c));
          for (const b2 of s.battlefields) if (b2 !== bf) for (const c of b2.units) if (c.controller === q && E().hasKeyword(s, c, 'Ganking')) t += Math.max(0, E().getMight(s, c));
          thr = Math.max(thr, t);
        }
        if (thr > def) v -= (ahead ? 15 : 12) * W.thr * Math.min(1, (thr - def + 1) / 4);
      } else if (foe(bf.controller, me)) v -= W.bf + (ally(s.active, me) ? W.bfo : 0);
    }
    return v;
  }
  // Hold-Punkte werden zu Beginn des eigenen Zuges gewertet: Wer am Zugende ein Battlefield haelt, punktet als Naechster. Reicht das zum Sieg, ist das ein Abgrund.
  function holdCliff(s, me) {
    const ws = (E().winScore ? E().winScore(s) : 8) || 8, nextP = (s.active + 1) % s.players.length, A = s.players[nextP];
    let n = 0; for (const bf of s.battlefields) if (bf.controller === nextP) n++;
    if (!n || A.points + n < ws) return 0;
    return ally(nextP, me) ? W.cliff : -W.cliff;
  }
  AI.evaluate = evaluate;

  // ---------------------------------------------------------------- Simulation
  // 2v2: Schadet der Uebergang before -> after dem Mitspieler (Einheit weg/beschaedigt/betaeubt/schwaecher/erschoepft/verschoben, Handkarte weg)?
  function harmsMate(before, after, p) {
    if (!isTeam(before) || !AI.teamAware || after.phase === 'gameover') return false;
    for (const q of seatsOf(before, p)) {
      if (q === p) continue;
      const where = s => { const m = new Map(); for (const c of s.players[q].base) if (c.controller === q) m.set(c.id, { c, z: 'base' }); for (const b of s.battlefields) for (const c of b.units.concat(b.gear || [])) if (c.controller === q) m.set(c.id, { c, z: b.id }); return m; };
      const x = where(before), y = where(after);
      // Kaempft der Mitspieler gerade selbst (Showdown), sind seine Verluste dort Kampfschaden, kein Friendly Fire.
      const sd = before.showdown && [...x.values()].some(o => o.z === before.showdown.bf) ? before.showdown.bf : null;
      for (const [id, o] of x) {
        const n = y.get(id);
        if (o.z === sd) { if (n && ((n.c.stunned && !o.c.stunned) || E().getMight(after, n.c) < E().getMight(before, o.c))) return true; continue; }
        if (!n || n.z !== o.z || n.c.damage > o.c.damage || (n.c.stunned && !o.c.stunned) || (n.c.exhausted && !o.c.exhausted) || E().getMight(after, n.c) < E().getMight(before, o.c)) return true;
      }
      if (after.players[q].hand.length < before.players[q].hand.length) return true;
    }
    return false;
  }
  AI.harmsMate = harmsMate;
  const mateCard = (s, p, id) => { const c = findCard(s, id); return !!c && c.controller !== p && ally(c.controller, p); };
  function quickReply(s, who, me, depth) {
    const d = s.decision;
    switch (d.kind) {
      case 'priority': return { type: 'pass' };
      case 'mulligan': return { type: 'choose', ids: [] };
      case 'targets':
        if (who === me && depth < 1 && !over()) { try { const a = pickTargets(s, who, d, depth + 1); if (a) return a; } catch (e) { /* default */ } }
        return { type: 'choose', ids: (isTeam(s) ? (d.candidates || []).slice().sort((a, b) => mateCard(s, who, a) - mateCard(s, who, b)) : (d.candidates || [])).slice(0, d.min) };
      case 'option':
        if (who === me && depth < 1 && !over()) { try { const a = pickOption(s, who, d, depth + 1); if (a) return a; } catch (e) { /* default */ } }
        return { type: 'option', index: 0 };
      case 'assign': return assignChoice(s, who, d, me, depth);
    }
    const f = fallbackCandidates(s, who); return f.length ? f[0] : { type: 'pass' };
  }
  function settle(s, me, depth) {
    for (let i = 0; i < 40; i++) {
      if (s.phase === 'gameover') return s;
      const d = s.decision; if (!d || d.kind === 'main') return s;
      const a = quickReply(s, d.player, me, depth);
      let r; try { r = E().applyAction(s, d.player, a); } catch (e) { return s; }
      if (!r.ok) {
        let done = false;
        for (const f of fallbackCandidates(s, d.player)) { const c = trySim(s, d.player, f); if (c) { r = E().applyAction(s, d.player, f); done = !!r.ok; break; } }
        if (!done) return s;
      }
    }
    return s;
  }
  function sim(s, p, a, depth) {      // -> {s, score} | null
    const c = trySim(s, p, a); if (!c) return null;
    settle(c, p, depth || 0);
    const harm = harmsMate(s, c, p);
    return { s: c, score: evaluate(c, p) - (harm ? 1000 : 0), harm };
  }
  // ---------------------------------------------------------------- Zielwahl (generisch per Lookahead)
  function combos(arr, k, cap) {
    const out = [], cur = [];
    (function rec(i) {
      if (out.length >= cap) return;
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let j = i; j < arr.length; j++) { cur.push(arr[j]); rec(j + 1); cur.pop(); if (out.length >= cap) return; }
    })(0);
    return out;
  }
  const RECYCLE_RE = /recycel|recycl/i;
  function revealedChoice(s, p, d) {       // Karten, die nur der Entscheider sieht (Vision / Candlelit)
    const runes = s.players[p].runes.length;
    const bad = d.cards.filter(c => energyOf(c.defId) >= runes + 3).map(c => c.id);
    const ids = bad.filter(id => d.candidates.indexOf(id) >= 0).slice(0, d.max);
    while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
    return { type: 'choose', ids };
  }
  function pickTargets(s, p, d, depth, real) {
    if (d.cards && d.cards.length && RECYCLE_RE.test(d.prompt || '')) return revealedChoice(s, p, d);
    const cands = d.candidates || [], n = cands.length, min = d.min, max = Math.min(d.max, n);
    if (min > max) return { type: 'choose', ids: cands.slice(0, min) };
    let sets = [];
    if (min <= 1) {
      if (min === 0) sets.push([]);
      sets = sets.concat(cands.slice(0, 14).map(id => [id]));
    } else sets = combos(cands.slice(0, 8), min, 30);
    let best = null; const scored = [];
    for (const set of sets) {
      if (set.length < min || set.length > max) continue;
      if (best && over()) break;
      const r = sim(s, p, { type: 'choose', ids: set }, depth); if (!r) continue;
      scored.push({ set, score: r.score });
      if (!best || r.score > best.score) best = { a: { type: 'choose', ids: set }, score: r.score };
    }
    if (max >= 2 && min <= 1 && !over()) {      // Paare / Tripel aus den besten Einzelzielen
      const top = scored.filter(x => x.set.length === 1).sort((a, b) => b.score - a.score).slice(0, 4).map(x => x.set[0]);
      const extra = [];
      for (let k = 2; k <= Math.min(max, 3, top.length); k++) for (const c of combos(top, k, 8)) extra.push(c);
      for (const set of extra) { if (over()) break; const r = sim(s, p, { type: 'choose', ids: set }, depth); if (r && (!best || r.score > best.score + 0.01)) best = { a: { type: 'choose', ids: set }, score: r.score }; }
    }
    if (d.canCancel && !over()) {
      const r = sim(s, p, { type: 'cancel' }, depth);
      if (r && (!best || r.score > best.score + 0.5)) { if (real && d.forCard) mem(p, memKey(s, p)).cancelled.add(d.forCard); return { type: 'cancel' }; }
    }
    return best ? best.a : null;
  }
  function pickOption(s, p, d, depth) {
    if (d.cards && d.cards.length && d.options.length === 2 && d.options.some(o => RECYCLE_RE.test(o))) {      // Vision: Recyceln?
      const runes = s.players[p].runes.length;
      const rec = d.options.findIndex(o => RECYCLE_RE.test(o));
      const keep = rec === 0 ? 1 : 0;
      return { type: 'option', index: energyOf(d.cards[0].defId) >= runes + 3 ? rec : keep };
    }
    if (d.cards && d.cards.length > 1 && d.options.length === d.cards.length) {      // Reihenfolge: billigste zuerst oben
      let bi = 0, bc = Infinity; d.cards.forEach((c, i) => { const e = energyOf(c.defId); if (e < bc) { bc = e; bi = i; } });
      return { type: 'option', index: bi };
    }
    let best = null;
    for (let i = 0; i < d.options.length; i++) {
      if (best && over()) break;
      const r = sim(s, p, { type: 'option', index: i }, depth); if (!r) continue;
      if (!best || r.score > best.score + 0.01) best = { a: { type: 'option', index: i }, score: r.score };
    }
    if (d.canCancel && !over()) { const r = sim(s, p, { type: 'cancel' }, depth); if (r && best && r.score > best.score + 0.5) return { type: 'cancel' }; }
    return best ? best.a : null;
  }

  // ---------------------------------------------------------------- Mulligan
  function mulliganChoice(s, p, d) {
    const hand = s.players[p].hand;
    const ids = d.candidates.map(id => hand.find(c => c.id === id)).filter(Boolean).filter(c => energyOf(c.defId) >= 6)
      .sort((a, b) => energyOf(b.defId) - energyOf(a.defId)).slice(0, Math.min(2, d.max)).map(c => c.id);
    while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
    return { type: 'choose', ids };
  }

  // ---------------------------------------------------------------- Kandidaten (Hauptphase / Prioritaet)
  const memKey = (s, p) => s.seed + '|' + s.turn + '|' + p;
  function isMana(s, a) {
    try { const c = findCard(s, a.cardId); if (!c) return false; const x = E()._.abilitiesOf(s, c)[a.ability]; return !!(x && x.ab && x.ab.mana); } catch (e) { return false; }
  }
  function playCandidates(s, p, legal, cancelled, noBuffs) {
    const seen = {}, out = [];
    for (const a of legal) {
      if (a.type !== 'play') continue;
      if (cancelled && cancelled.has(a.cardId)) continue;
      if (noBuffs) { const bc = findCard(s, a.cardId); if (bc && bc.zone !== 'hidden' && isTempBuff(bc.defId)) continue; }
      const c = findCard(s, a.cardId);
      const k = (c ? c.defId : a.cardId) + '|' + (a.to || '') + '|' + (a.accelerate ? 1 : 0) + '|' + (a.extra ? 1 : 0) + '|' + (c && c.zone === 'hidden' ? 'h' + c.id : '');
      if (seen[k]) continue; seen[k] = 1; out.push(a);
    }
    return out;
  }
  function activateCandidates(s, p, legal, m) {
    const out = [];
    for (const a of legal) {
      if (a.type !== 'activate') continue;
      if (m.acts.has(a.cardId + ':' + a.ability)) continue;
      if (isMana(s, a)) continue;
      out.push(a);
    }
    return out;
  }
  function hideCandidates(legal) {
    const seen = {}, out = [];
    for (const a of legal) if (a.type === 'hide') { const k = a.cardId; if (seen[k]) continue; seen[k] = 1; out.push(a); }
    return out;
  }
  function moveCandidates(s, p, legal) {
    const by = {};
    const closed = to => isTeam(s) && AI.teamAware && s.battlefields.some(b => b.id === to && b.units.some(u => u.controller !== p && ally(u.controller, p)));
    for (const a of legal) if (a.type === 'move' && a.to !== 'base' && !closed(a.to)) (by[a.to] = by[a.to] || []).push(a.unitIds[0]);
    const out = [];
    const mt = id => { const c = findCard(s, id); return c ? E().getMight(s, c) : 0; };
    for (const to of Object.keys(by)) {
      const ids = by[to].slice().sort((x, y) => mt(y) - mt(x));
      for (const id of ids) out.push({ type: 'move', unitIds: [id], to });
      for (let k = 2; k <= Math.min(4, ids.length); k++) out.push({ type: 'move', unitIds: ids.slice(0, k), to });
      if (ids.length > 4) out.push({ type: 'move', unitIds: ids, to });
    }
    return out;
  }
  // ---- Kampfschaden: den wertvollsten Gegner zuerst toeten (nur wenn der Spieler frei verteilen darf)
  function assignChoice(s, who, d, me, depth) {
    const sug = { type: 'assign', map: Object.assign({}, d.suggested) };
    if (who !== me || !d.units || d.units.length < 2 || !d.total) return sug;
    try {
      const val = id => { const c = findCard(s, id); return c ? unitVal(s, c) : 1; };
      const tier = u => (u.tier === undefined ? (u.tank ? 0 : 1) : u.tier);
      const build = order => {          // Reihenfolge -> Verteilung (Tank-Stufen zuerst, Rest auf die letzte Einheit)
        const m = {}; let rest = d.total;
        for (const u of order) { const x = Math.min(u.lethal, rest); if (x > 0) { m[u.id] = x; rest -= x; } }
        if (rest > 0) { const lu = order[order.length - 1]; m[lu.id] = (m[lu.id] || 0) + rest; }
        return m;
      };
      const killed = m => { let v = 0; for (const u of d.units) if ((m[u.id] || 0) >= u.lethal) v += val(u.id); return v; };
      const orders = [
        d.units.slice().sort((a, b) => tier(a) - tier(b) || val(b.id) - val(a.id)),
        d.units.slice().sort((a, b) => tier(a) - tier(b) || val(b.id) / b.lethal - val(a.id) / a.lethal),
        d.units.slice().sort((a, b) => tier(a) - tier(b) || a.lethal - b.lethal)
      ];
      let best = sug, bv = killed(sug.map);
      for (const o of orders) {
        const m = build(o), v = killed(m);
        if (v > bv + 1e-9 && accepts(s, who, { type: 'assign', map: m })) { best = { type: 'assign', map: m }; bv = v; }
      }
      return best;
    } catch (e) { return sug; }
  }

  // ---- Hauptphase: Kandidaten + Suche (Tiefe/Breite je Level), bewertet ueber Engine-Klone
  function mainCands(s, p, legal, m, used) {
    const acts = used ? { has: k => m.acts.has(k) || used.has(k) } : m.acts;
    const mm = { acts, cancelled: m.cancelled };
    // Abwechselnd aus den Kategorien (Zuege, Spielen, Faehigkeiten, Hide) - bei knappem Zeit-/Knotenbudget (langsame Geraete) werden so alle Arten probiert, nicht nur die ersten Zuege
    const lists = [moveCandidates(s, p, legal), playCandidates(s, p, legal, mm.cancelled, true), activateCandidates(s, p, legal, mm), hideCandidates(legal)], out = [];
    for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
    return out;
  }
  const actKey = a => a.type === 'activate' ? a.cardId + ':' + a.ability : null;
  function lineValue(s, p, m, depth, beam, used, sc0) {      // bester erreichbarer Wert, wenn ich in s weiterspiele (oder aufhoere)
    let best = sc0;
    if (depth <= 0 || outOfNodes() || !s.decision || s.decision.kind !== 'main' || s.decision.player !== p || s.phase === 'gameover') return best;
    let legal; try { legal = legalAI(s, p); } catch (e) { return best; }
    const kids = [];
    for (const a of mainCands(s, p, legal, m, used)) {
      if (kids.length >= 14 || outOfNodes()) break;
      nodesLeft--; const r = sim(s, p, a, 1); if (r && !r.harm) kids.push({ a, r });
    }
    kids.sort((x, y) => y.r.score - x.r.score);
    for (const k of kids.slice(0, beam)) {
      if (k.r.score > best) best = k.r.score;
      const k2 = actKey(k.a), u2 = k2 ? new Set(used).add(k2) : used;
      const v = lineValue(k.r.s, p, m, depth - 1, Math.max(2, beam - 2), u2, k.r.score); if (v > best) best = v;
      if (outOfNodes()) break;
    }
    return best;
  }
  function mainChoice(s, p, d, legal, cfg) {
    const m = mem(p, memKey(s, p));
    if (++m.n > 30) return { type: 'endTurn' };
    const base = evaluate(s, p), kids = [];
    for (const a of mainCands(s, p, legal, m, null)) {
      if (kids.length >= 10 && outOfNodes()) break;   // mindestens 10 Kandidaten bewerten, auch wenn das Zeitbudget knapp ist (Last/langsames Geraet)
      nodesLeft--; const r = sim(s, p, a, 0); if (r && !r.harm) kids.push({ a, r, v: r.score });
      if (cfg.cap && kids.length >= cfg.cap) break;
    }
    kids.sort((x, y) => y.r.score - x.r.score);
    if (cfg.depth > 1) {
      const used = new Set(), top = kids.slice(0, cfg.beam);
      for (const k of top) {
        if (outOfNodes()) break;
        const k2 = actKey(k.a), u2 = k2 ? new Set(used).add(k2) : used;
        k.v = Math.max(k.v, lineValue(k.r.s, p, m, cfg.depth - 1, cfg.beam - 1, u2, k.r.score));
      }
    }
    let best = null;
    for (const k of kids) if (!best || k.v > best.v + 1e-9 || (Math.abs(k.v - best.v) <= 1e-9 && k.r.score > best.r.score)) best = k;
    if (cfg.out) { cfg.out.base = base; cfg.out.kids = kids; }
    if (best && best.v > base + 0.5 && best.r.score > base - 8) { if (best.a.type === 'activate') m.acts.add(best.a.cardId + ':' + best.a.ability); return best.a; }
    return { type: 'endTurn' };
  }

  // ---- Reaktionen: nur mit messbarem Nutzen (Einheit gerettet/getoetet, Kampf gedreht, Zauber gekontert, Punkt, Kontrolle).
  // Taktisches Mass: Punkte, Battlefield-Kontrolle und der Wert der Einheiten, die schon VOR der Entscheidung auf dem Brett lagen
  // (neu gespielte Einheiten zaehlen nicht - eine Reaktion nur zum Ausspielen bringt nichts, das geht in der Hauptphase billiger).
  function boardIds(s) {
    const ids = new Set();
    for (const pl of s.players) for (const c of pl.base) ids.add(c.id);
    for (const b of s.battlefields) for (const c of b.units) ids.add(c.id);
    return ids;
  }
  function tactical(s, me, ids) {
    if (s.phase === 'gameover') return ally(s.winner, me) ? 1e5 : (foe(s.winner, me) ? -1e5 : 0);
    const A = s.players[me], B = s.players[foesOf(s, me)[0]];
    let v = (A.points - B.points) * W_POINT;
    if (W.cliff) v += holdCliff(s, me);
    for (const bf of s.battlefields) v += ally(bf.controller, me) ? W_BF : (foe(bf.controller, me) ? -W_BF : 0);
    const add = (c, sign) => { if (ids.has(c.id) && isUnitC(c)) v += sign * unitVal(s, c); };
    for (const pl of s.players) for (const c of pl.base) add(c, ally(c.controller, me) ? 1 : -1);
    for (const b of s.battlefields) for (const c of b.units) add(c, ally(c.controller, me) ? 1 : -1);
    return v;
  }
  AI.tactical = tactical; AI.boardIds = boardIds;
  function reactionChoice(s, p, d, legal, minNet, costF) {
    const m = mem(p, memKey(s, p));
    const plays = playCandidates(s, p, legal, m.cancelled, !(s.showdown || (s.chain && s.chain.some(x => foe(x.controller, p))))).concat(activateCandidates(s, p, legal, m));
    if (!plays.length) return { type: 'pass' };
    if (++m.n > 60) return { type: 'pass' };
    const ids = boardIds(s), b = sim(s, p, { type: 'pass' }, 0);
    if (!b) return { type: 'pass' };
    const t0 = tactical(b.s, p, ids);
    let best = null;
    for (const a of plays) {
      if (best && over()) break;
      const r = sim(s, p, a, 0); if (!r || (r.harm && !b.harm)) continue;
      let cost = 0;
      if (a.type === 'play') { const c = findCard(s, a.cardId); cost = c ? (cardVal(c.defId) * 0.9 + 0.3 * energyOf(c.defId)) * (costF || 1) : 3; }
      else cost = 1.2;
      let net = tactical(r.s, p, ids) - t0 - cost;
      if (a.type === 'play') net += counterValue(s, p, a, r.s);
      if (!best || net > best.net) best = { a, net };
    }
    if (best && best.net > minNet) { if (best.a.type === 'activate') m.acts.add(best.a.cardId + ':' + best.a.ability); return best.a; }
    return { type: 'pass' };
  }
  // Konter: den Wert des verhinderten gegnerischen Zaubers anrechnen (billige Sprueche sind keinen Konter wert).
  function counterValue(s, p, a, after) {
    const c = findCard(s, a.cardId); if (!c || !/\bcounter\b/i.test((D()[c.defId] || {}).text || '')) return 0;
    let v = 0;
    for (const it of (s.chain || [])) if (foe(it.controller, p) && it.card && typeOf(it.card.defId) === 'spell' && !(after.chain || []).some(x => x.id === it.id)
      && after.players[it.controller].trash.some(x => x.id === it.card.id)) v = Math.max(v, 2 * energyOf(it.card.defId) - 1);
    return v;
  }
  function normal(s, p, cfg) {
    const d = s.decision, legal = legalAI(s, p);
    switch (d.kind) {
      case 'mulligan': return mulliganChoice(s, p, d);
      case 'main': return mainChoice(s, p, d, legal, cfg);
      case 'priority': return reactionChoice(s, p, d, legal, 2);
      case 'targets': return pickTargets(s, p, d, 1, true);
      case 'option': return pickOption(s, p, d, 1);
      case 'assign': return assignChoice(s, p, d, p, 1);
    }
    const f = fallbackCandidates(s, p); return f.length ? f[0] : null;
  }

  // ================================================================ Faire Information (kein Spicken)
  // ALLE Stufen entscheiden auf einer "Welt": Klon, in dem jede verdeckte Zone (Gegnerhand/-deck/-runendeck, verdeckte
  // Karten des Gegners, Reihenfolge der eigenen Decks, Zufallsgenerator) neu gewuerfelt ist. Gezogen wird aus dem, was nach
  // OEFFENTLICHER Information moeglich ist (Legende -> bekannte Decklisten bzw. Domaenen, minus sichtbare Karten).
  let aiSeed = (Date.now() ^ 0x51f15e) | 0;
  function mkRand(n) { let x = n | 0; return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h | 0; }
  const shuffled = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  const playable = d => d && (d.type === 'unit' || d.type === 'spell' || d.type === 'gear') && !d.token;
  const poolCache = {};
  function basePool(legendDef) {        // moegliche Hauptdeck-Karten zu einer Legende (nur oeffentliches Wissen)
    if (poolCache[legendDef]) return poolCache[legendDef];
    const decks = Object.values(RB.Cards.decks).filter(d => d.legend === legendDef && !d.custom && d.main);
    const meta = decks.filter(d => d.group === 'Meta'), use = meta.length ? meta : decks;
    let pool = [];
    if (use.length) { const q = {}; for (const d of use) for (const m of d.main) q[m.defId] = Math.max(q[m.defId] || 0, m.qty); for (const id of Object.keys(q).sort()) for (let i = 0; i < q[id]; i++) if (playable(D()[id])) pool.push(id); }
    if (pool.length < 30) {
      const doms = (D()[legendDef] || {}).domains || [];
      for (const id of Object.keys(D()).sort()) { const d = D()[id]; if (playable(d) && d.domains && d.domains.length && d.domains.every(x => doms.indexOf(x) >= 0)) pool.push(id); }
    }
    return (poolCache[legendDef] = pool);
  }
  function determinize(state, p, salt) {
    const w = cloneFast(state), d = w.decision || {};
    const r = mkRand(hashStr(aiSeed + '|' + w.turn + '|' + p + '|' + (d.kind || '') + '|' + (salt || 0)));
    const known = new Set();                               // Karten, die dem Entscheider gezeigt werden (Vision, "reveal")
    if (d.player === p) for (const c of (d.cards || [])) known.add(c.id);
    const sees = (w.players[p].mods || []).some(m => m.type === 'seeFacedown');
    w.rng = Math.floor(r() * 0x7fffffff);
    for (let q = 0; q < w.players.length; q++) {
      const pl = w.players[q], shown = q !== p && ally(q, p) && !!pl.shareHand;     // 2v2: Mitspieler zeigt seine Hand (CR 491.8.f)
      const runeZone = (pl.runeDeck || []).filter(c => !known.has(c.id));
      if (q === p) {                                         // eigene Decks: Inhalt bekannt, Reihenfolge nicht
        for (const zone of [pl.deck.filter(c => !known.has(c.id)), runeZone]) {
          const ids = shuffled(zone.map(c => c.defId).sort(), r); zone.forEach((c, i) => { c.defId = ids[i]; });
        }
        continue;
      }
      const legend = pl.legend && pl.legend.defId, pool = basePool(legend);
      const seen = [];
      for (const c of pl.base.concat(pl.trash, pl.banished || [], pl.championZone ? [pl.championZone] : [])) seen.push(c.defId);
      for (const b of w.battlefields) for (const c of b.units.concat(b.gear || [])) if (c.owner === q) seen.push(c.defId);
      for (const it of (w.chain || [])) if (it.card && it.card.owner === q) seen.push(it.card.defId);
      if (shown) for (const c of pl.hand) seen.push(c.defId);
      const rest = pool.slice(); for (const id of seen) { const i = rest.indexOf(id); if (i >= 0) rest.splice(i, 1); }
      let bag = shuffled(rest, r);
      const draw = ok => {
        let i = bag.findIndex(id => !ok || ok(D()[id]));
        if (i < 0) { const extra = shuffled(pool.filter(id => !ok || ok(D()[id])), r); return extra.length ? extra[0] : null; }
        return bag.splice(i, 1)[0];
      };
      const set = (c, id) => { if (!id) return; c.defId = id; c.mods = []; };
      for (const b of w.battlefields) for (const h of (b.hidden || [])) if (h.owner === q && !sees && !shown && !known.has(h.id)) set(h, draw(x => !!(x.keywords && x.keywords.Hidden)));
      if (!shown) for (const c of pl.hand) if (!known.has(c.id)) set(c, draw());
      for (const c of pl.deck) if (!known.has(c.id)) set(c, draw() || pool[0]);
      const doms = (D()[legend] || {}).domains || [];
      if (doms.length) { const ids = shuffled(runeZone.map((_, i) => 'rune_' + String(doms[i % doms.length]).toLowerCase()), r); runeZone.forEach((c, i) => { if (D()[ids[i]]) c.defId = ids[i]; }); }
    }
    return w;
  }
  AI.determinize = determinize;

  // ================================================================ Gelernte Stellungsbewertung (Stufe 'expert')
  // Merkmale nur aus oeffentlicher Information + eigener Hand; Netz per Selbstspiel trainiert (test/ai.gen.js, test/ai.train.js).
  const REMOVAL_RE = /\bdeals? |\bkill|\bstun|-\d+ \[S\]|\bbanish|return [^.]*unit/i;
  function features(s, me) {
    const E_ = E(), ws = (E_.winScore ? E_.winScore(s) : 8) || 8, mine = seatsOf(s, me), foes = foesOf(s, me);
    const might = c => Math.max(0, E_.getMight(s, c) - tempMight(c));
    const side = seats => {
      const o = { pts: s.players[seats[0]].points, base: 0, ready: 0, nb: 0, nbf: 0, bfm: 0, gank: 0, gear: 0, hand: 0, runes: 0, rr: 0, hid: 0, champ: 0, legend: 0, deck: 0 };
      for (const q of seats) {
        const pl = s.players[q];
        for (const c of pl.base) if (isUnitC(c)) { const m = might(c); o.base += m; o.nb++; if (!c.exhausted) o.ready += m; } else o.gear++;
        o.hand += pl.hand.length; o.runes += pl.runes.length; for (const r of pl.runes) if (!r.exhausted) o.rr++;
        if (pl.championZone) o.champ++; if (pl.legend && !pl.legend.exhausted) o.legend++; o.deck += pl.deck.length; o.hid += hiddenCount(s, q);
      }
      return o;
    };
    const a = side(mine), b = side(foes), bfs = [];
    for (const bf of s.battlefields) {
      let am = 0, bm = 0, an = 0, bn = 0, ag = 0, bg = 0;
      for (const c of bf.units) {
        const m = might(c), g = E_.hasKeyword(s, c, 'Ganking');
        if (ally(c.controller, me)) { am += m; an++; if (g) ag += m; } else { bm += m; bn++; if (g) bg += m; }
      }
      a.bfm += am; b.bfm += bm; a.nbf += an; b.nbf += bn; a.gank += ag; b.gank += bg;
      const ctl = ally(bf.controller, me) ? 1 : foe(bf.controller, me) ? -1 : 0;
      bfs.push({ ctl, am, bm, an, bn, ag, bg });
    }
    bfs.sort((x, y) => (y.ctl * 100 + y.am - y.bm) - (x.ctl * 100 + x.am - x.bm));
    const myTurn = ally(s.active, me) ? 1 : 0;
    const held = bfs.filter(x => x.ctl > 0).length, theirs = bfs.filter(x => x.ctl < 0).length;
    let safe = 0, open = 0, take = 0, lose = 0;
    for (const x of bfs) {
      const threat = b.base + (b.gank - x.bg), reach = a.base + (a.gank - x.ag);
      if (x.ctl > 0) { if (threat <= x.am) safe++; else lose += Math.min(1, (threat - x.am) / 4); }
      else if (reach > x.bm) { take++; open += Math.min(1, (reach - x.bm) / 4); }
    }
    // eigene Hand
    const A = s.players[me]; let hu = 0, hcheap = 0, hplay = 0, hreact = 0, hrem = 0, he = 0, hbig = 0;
    const next = A.runes.length + 2;
    for (const c of A.hand.concat(A.championZone || [])) {
      const d = D()[c.defId]; if (!d) continue; const e = d.energy || 0; he += e;
      if (d.type === 'unit') { hu++; if (e <= 3) hcheap++; if (e <= next) hplay += e; }
      if (e >= 6) hbig++;
      if (d.type === 'spell') { if (d.keywords && (d.keywords.Reaction || d.keywords.Action) && e <= Math.max(a.rr, 0)) hreact++; if (REMOVAL_RE.test(d.text || '')) hrem++; }
    }
    const na = ws - a.pts, nb = ws - b.pts;
    const f = [
      a.pts / ws, b.pts / ws, (a.pts - b.pts) / 4, Math.max(0, 4 - na) / 3, Math.max(0, 4 - nb) / 3, myTurn,
      held / 2, theirs / 2,
      // Sieg durch Halten in Reichweite (beim naechsten Zugbeginn)
      (!myTurn && a.pts + held >= ws) ? 1 : 0, (myTurn && b.pts + theirs >= ws) ? 1 : 0,
      a.base / 10, b.base / 10, a.ready / 10, b.ready / 10, a.nb / 4, b.nb / 4, a.bfm / 10, b.bfm / 10, a.nbf / 3, b.nbf / 3,
      (a.base + a.bfm - b.base - b.bfm) / 8, a.gank / 6, b.gank / 6, a.gear / 3, b.gear / 3,
      a.hand / 5, b.hand / 5, a.runes / 10, b.runes / 10, a.rr / 6, b.rr / 6, a.hid / 2, b.hid / 2, a.champ, b.champ, a.legend, b.legend, a.deck / 30, b.deck / 30,
      safe / 2, lose / 2, take / 2, open / 2,
      hu / 4, hcheap / 3, hplay / 10, hreact / 2, hrem / 2, he / 20, hbig / 2,
      Math.min(30, s.turn) / 20
    ];
    for (const x of bfs) f.push(x.ctl, x.am / 8, x.bm / 8, Math.max(-1, Math.min(1, (x.am - x.bm) / 4)), x.an / 3, x.bn / 3);
    while (f.length < 63) f.push(0);
    f.length = 63;
    return f;
  }
  AI.features = features;

  // ================================================================ Stufe 'schwer' (Hard)
  // Zugplanung: Beam-Suche ueber Aktionsfolgen der eigenen Hauptphase; die besten Endstellungen werden mit einem simulierten
  // Gegnerzug (Angriffe/Eroberungen, Ausspielen) bis zum eigenen Zugbeginn weitergerechnet (Hold-Punkte, Verluste inklusive).
  const EXP = AI.expert = { depth: 6, beam: 5, rootCap: 40, childCap: 14, leaves: 14, roll: 0.65, risk: 0.6, oppSteps: 6, icost: 0.3, rcost: 1.4, rmin: 3, W: { thr: 0, might: 2.5, bf: 10 } };
  const isMain = (s, p) => s.phase !== 'gameover' && s.decision && s.decision.kind === 'main' && s.decision.player === p;
  function stateKey(s) {
    let k = '';
    const u = c => c.defId + (c.exhausted ? 'x' : '') + c.damage + (c.buffed ? 'b' : '') + c.controller + (c.mods && c.mods.length || '') + ',';
    for (const pl of s.players) { k += pl.points + ':' + pl.hand.map(c => c.id).sort().join() + ':' + pl.base.map(u).sort().join('') + ':' + pl.runes.map(c => c.exhausted ? 1 : 0).join('') + ';'; }
    for (const b of s.battlefields) k += b.controller + ':' + b.units.map(u).sort().join('') + (b.gear || []).length + ':' + (b.hidden || []).length + ';';
    return k + (s.decision ? s.decision.kind : '');
  }
  function oppAction(s, o, left) {                // schlichtes, aber angriffslustiges Gegnermodell
    let legal; try { legal = legalAI(s, o); } catch (e) { return { type: 'endTurn' }; }
    if (left <= 0) return { type: 'endTurn' };
    const plays = legal.filter(a => a.type === 'play' && a.to === 'base' && !a.accelerate);
    let unit = null, ue = -1;
    for (const a of plays) { const c = findCard(s, a.cardId); if (c && typeOf(c.defId) === 'unit' && energyOf(c.defId) > ue) { ue = energyOf(c.defId); unit = a; } }
    const moves = moveCandidates(s, o, legal);
    if (moves.length) {
      let best = null; const base = evaluate(s, o);
      for (const a of moves.slice(0, 10)) { const r = sim(s, o, a, 1); if (r && (!best || r.score > best.score)) best = { a, score: r.score }; }
      if (best && best.score > base + 1) return best.a;
    }
    return unit || { type: 'endTurn' };
  }
  function rollout(s, p) {                        // Rest meines Zuges beenden, Gegnerzug spielen, bis ich wieder dran bin
    if (s.phase === 'gameover') return clampWin(evaluate(s, p));
    const c = cloneFast(s); let left = EXP.oppSteps, turn = c.turn;
    for (let i = 0; i < 60 * s.players.length && c.phase !== 'gameover'; i++) {
      const d = c.decision; if (!d) break;
      if (c.turn !== turn) { turn = c.turn; left = EXP.oppSteps; }
      let a;
      if (d.kind === 'main') {
        if (d.player === p) { if (c.turn !== s.turn) break; a = { type: 'endTurn' }; }
        else a = oppAction(c, d.player, left--);
      } else a = quickReply(c, d.player, p, 1);
      let r; try { r = E().applyAction(c, d.player, a); } catch (e) { break; }
      if (!r.ok) {
        const f = d.kind === 'main' ? { type: 'endTurn' } : fallbackCandidates(c, d.player)[0];
        try { if (!f || !E().applyAction(c, d.player, f).ok) break; } catch (e) { break; }
      }
    }
    return clampWin(evaluate(c, p));
  }
  const clampWin = v => Math.max(-4000, Math.min(4000, v));
  // Am Zugende: ungenutzte Runen trotz spielbarer Einheit kosten, bezahlbare Reaktionen/Konter in der Hand zaehlen.
  function idleTerm(s, p) {
    if (!isMain(s, p)) return 0;
    const pl = s.players[p]; let v = 0, big = -1;
    let legal; try { legal = legalAI(s, p); } catch (e) { return 0; }
    for (const a of legal) if (a.type === 'play' && a.to === 'base' && !a.accelerate) { const c = findCard(s, a.cardId); if (c && typeOf(c.defId) !== 'spell') big = Math.max(big, energyOf(c.defId)); }
    if (big >= 0) v -= 1.5 + 0.8 * big;
    let ready = 0; for (const r of pl.runes) if (!r.exhausted) ready++;
    let k = 0; for (const c of pl.hand) { const d = D()[c.defId]; if (d && d.type === 'spell' && d.keywords && d.keywords.Reaction && (d.energy || 0) <= ready) k++; }
    return v + Math.min(2, k) * 1.5;
  }
  const isInstant = d => !!(d && d.type === 'spell' && d.keywords && (d.keywords.Reaction || d.keywords.Action));
  function stepCost(s, a) {                       // kleine Kosten je Aktion (keine sinnlosen Zuege); Reaktionen nicht ohne Not in der Hauptphase verpulvern
    if (a.type !== 'play') return 0.4;
    const c = findCard(s, a.cardId); return c && isInstant(D()[c.defId]) ? EXP.icost : 0.2;
  }
  const hitsDefenders = (s, p, a) => a.type === 'move' && s.battlefields.some(b => b.id === a.to && b.units.some(u => foe(u.controller, p)));

  function* expertMain(s, p, run) {
    const m = mem(p, memKey(s, p));
    if (++m.n > 30) return { type: 'endTurn' };
    const root = { s, first: null, imm: evaluate(s, p), cost: 0, used: new Set() };
    const seen = new Set([stateKey(s)]), all = [];
    let frontier = [root];
    for (let depth = 0; depth < EXP.depth && frontier.length; depth++) {
      const next = [];
      for (const node of frontier) {
        if (!isMain(node.s, p)) continue;
        if (depth > 0 && run.frac() > 0.55) break;
        let legal; try { legal = legalAI(node.s, p); } catch (e) { continue; }
        const cap = depth ? EXP.childCap : EXP.rootCap; let n = 0;
        for (const a of mainCands(node.s, p, legal, m, node.used)) {
          if (n >= cap || (run.frac() > (depth ? 0.55 : 0.75) && (depth || n >= 10))) break;
          run.nodes++;
          const r = sim(node.s, p, a, 1); if (!r || r.harm) continue;
          n++;
          const first = node.first || a;
          if (r.s.phase === 'gameover' && r.s.winner === p) return first;
          const key = stateKey(r.s); if (seen.has(key)) continue; seen.add(key);
          const cost = node.cost + stepCost(node.s, a), ak = actKey(a);
          next.push({ s: r.s, first, cost, imm: r.score - cost, used: ak ? new Set(node.used).add(ak) : node.used });
          yield;
        }
      }
      next.sort((x, y) => y.imm - x.imm);
      const per = new Map(); frontier = [];
      for (const k of next) { const c = per.get(k.first) || 0; if (c >= 2) continue; per.set(k.first, c + 1); frontier.push(k); if (frontier.length >= EXP.beam) break; }
      all.push(...next);
    }
    // Endstellungen: je erster Aktion zuerst die beste, danach die uebrigen nach Sofortwert
    all.sort((x, y) => y.imm - x.imm);
    const firsts = new Set(), prim = [], sec = [];
    for (const k of all) { if (firsts.has(k.first)) sec.push(k); else { firsts.add(k.first); prim.push(k); } }
    const leaves = [root].concat(prim.slice(0, EXP.leaves - 1), sec.slice(0, 8));
    let n = 0;
    for (const k of leaves) {
      if (n >= 4 && run.frac() > 0.9) break;
      run.nodes += 8; n++;
      k.v = EXP.roll * (rollout(k.s, p) - k.cost) + (1 - EXP.roll) * k.imm + idleTerm(k.s, p);
      yield;
    }
    const scored = leaves.slice(0, n).sort((x, y) => y.v - x.v);
    // Kampfrisiko: Angriffe in weiteren Welten nachspielen, in denen der Gegner reagiert
    const risked = new Map();
    for (const k of scored.slice(0, 4)) {
      if (!k.first || !hitsDefenders(s, p, k.first)) continue;
      if (!risked.has(k.first)) {
        let sum = 0, cnt = 0;
        for (let w = 1; w <= 2; w++) {
          if (run.frac() > 1) break;
          const world = determinize(s, p, w), plain = sim(world, p, k.first, 1), react = simReact(world, p, k.first);
          if (plain && react) { sum += Math.min(0, evaluate(react, p) - plain.score); cnt++; }
          yield;
        }
        risked.set(k.first, cnt ? sum / cnt : 0);
      }
      k.v += EXP.risk * risked.get(k.first);
    }
    let best = null;
    for (const k of scored) if (!best || k.v > best.v + 1e-9) best = k;
    if (best && best.first && best.v > (root.v === undefined ? -Infinity : root.v) + 0.3) {
      if (best.first.type === 'activate') m.acts.add(actKey(best.first));
      return best.first;
    }
    return { type: 'endTurn' };
  }
  function simReact(s, p, a) {                     // wie sim, aber der Gegner darf mit seiner (ausgewuerfelten) Hand reagieren
    const c = trySim(s, p, a); if (!c) return null;
    let used = 0;
    for (let i = 0; i < 40 && c.phase !== 'gameover'; i++) {
      const d = c.decision; if (!d || d.kind === 'main') break;
      let act = null;
      if (d.kind === 'priority' && foe(d.player, p) && used < 2) { act = reactionChoice(c, d.player, d, legalAI(c, d.player), 2); if (act.type !== 'pass') used++; }
      if (!act) act = quickReply(c, d.player, p, 1);
      let r; try { r = E().applyAction(c, d.player, act); } catch (e) { break; }
      if (!r.ok) { const f = fallbackCandidates(c, d.player)[0]; if (!f || !E().applyAction(c, d.player, f).ok) break; }
    }
    return c;
  }
  // Mulligan: Kurve halten (billige Einheiten behalten), Teures und doppelte Sprueche weg.
  function expertMulligan(s, p, d) {
    const hand = s.players[p].hand, cand = d.candidates.map(id => hand.find(c => c.id === id)).filter(Boolean);
    const cheap = hand.filter(c => typeOf(c.defId) === 'unit' && energyOf(c.defId) <= 3).length;
    const seen = {};
    const scored = cand.map(c => {
      const def = D()[c.defId], e = energyOf(c.defId), dup = seen[c.defId] || 0; seen[c.defId] = dup + 1;
      let bad = e >= 6 ? 10 : e === 5 ? 6 : e === 4 ? (cheap ? 1 : 4) : 0;
      if (def.type === 'unit' && e >= 2 && e <= 3) bad -= 3;
      if (def.type !== 'unit' && !cheap) bad += 3;
      if (dup && (def.type !== 'unit' || e >= 4)) bad += 3;
      return { id: c.id, bad, e };
    }).sort((a, b) => b.bad - a.bad || b.e - a.e);
    const ids = scored.filter(x => x.bad >= 3).slice(0, d.max).map(x => x.id);
    while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
    return { type: 'choose', ids };
  }

  // ================================================================ Stufe 'expert' (1v1): Monte-Carlo ueber die Kandidaten der Normal-KI
  // Die besten Zuege der Normal-KI werden in mehreren ausgewuerfelten Welten (gleiche Welten fuer alle Kandidaten) bis zum eigenen
  // naechsten Zug ausgespielt (beide Seiten mit der Normal-Politik, Gegner reagiert). Bewertet wird die Stellung am Ende mit einem
  // per Selbstspiel gelernten Netz (test/ai.gen.js, ai.train.js, ai.embed.js) plus der Heuristik.
  AI.NET = {"n":63,"H":24,"w":[0.016,-0.003,-0.069,-0.149,0.255,0.038,0.148,0.16,-0.366,0.256,-0.242,0.066,0.112,-0.133,-0.047,0.042,-0.219,0.116,0.153,0.137,-0.074,-0.112,0.107,-0.177,-0.075,0.168,-0.074,0.045,0.032,-0.238,0.212,-0.303,0.351,0.123,0.095,-0.043,-0.102,-0.059,-0.109,-0.035,0.095,-0.076,0.021,-0.145,0.256,-0.073,0.073,0.042,0,0.052,-0.055,0.136,-0.011,0.076,0.086,0.031,0.079,0.034,-0.16,-0.128,0.041,-0.026,-0.026,0.019,-0.06,-0.394,0.48,0.55,-1.045,-0.106,-0.311,0.111,0.511,-0.811,0.069,-0.28,-0.042,0.124,-0.256,-0.019,0.124,0.01,-0.102,0.322,0.237,-0.073,-0.142,0.196,0.028,-0.009,-0.109,0.246,-0.441,-0.18,0.078,0.384,-0.335,-0.021,0.03,-0.186,-0.191,-0.003,0.061,-0.079,-0.65,-0.136,-0.37,0.237,-0.39,0.03,0.056,0.197,0.187,0.236,-0.196,-0.475,0.066,0.057,-0.285,0.025,0.418,0.027,0.094,0.373,-0.185,-0.189,0.333,-0.048,0.012,-0.141,0.752,0.23,-0.225,-0.009,-0.017,-0.093,0.214,-0.455,-0.197,0.348,-0.389,0.229,-0.333,0.028,-0.2,-0.107,0.233,-0.287,-0.371,-0.202,0.607,-0.448,-0.51,0.031,0.123,-0.346,0.459,-0.4,0.205,0.092,-0.343,0.12,0.228,0.193,0.011,0.114,0.112,-0.323,0.258,0.124,0.033,-0.244,0.355,-0.188,-0.169,0.253,-0.066,-0.661,0.096,-0.002,-0.381,0.281,-0.127,0.201,0.169,-0.05,-0.438,-0.436,0.218,-0.067,-0.352,0.078,-0.141,-0.088,0.133,0.361,-0.12,-0.103,0.058,-0.386,0.172,-0.54,-0.031,-0.507,0.197,-0.337,0.027,-0.363,-0.198,-0.472,-0.249,-0.121,0.212,0.423,-0.084,-0.242,-0.061,0.04,-0.023,0.31,-0.273,0.136,-0.181,0.048,-0.436,0.257,0.256,0.127,-0.272,0.191,0.186,-0.088,-0.261,0.011,0.065,0.081,0.243,0.119,0.275,0.031,0.159,-0.23,-0.231,0.082,-0.024,-0.122,0.1,0.129,-0.013,0.214,0.155,-0.321,0.209,-0.228,0.03,0.056,0.107,0.214,-0.111,-0.611,0.524,0.013,0.089,-0.15,0.055,0.217,-0.018,0.294,-0.179,-0.023,-0.144,-0.037,-0.204,-0.007,-0.096,-0.054,-0.049,-0.072,0.272,-0.149,0.178,-0.088,0.21,-0.304,0.312,0.061,-0.127,-0.39,0.192,-0.146,-0.04,-0.103,0.059,0.164,0.015,-0.046,0.213,0.07,0.106,-0.127,0.134,-0.234,-0.165,0.01,0.065,0.122,-0.125,-0.097,0.071,0.225,0.127,0.103,-0.064,-0.162,-0.187,0.06,0.121,0.092,0.014,0.012,0.006,-0.414,0.669,0.908,-1.143,-0.272,0.032,0.027,0.937,-1.221,-0.027,-0.205,-0.176,0.282,-0.185,0.396,-0.1,-0.007,0.188,0.177,0.087,0.236,-0.028,0.137,-0.096,0.148,-0.102,0.247,-0.487,-0.181,0.329,0.592,-0.095,0.023,-0.141,0.098,-0.048,0.253,0.06,-0.058,0.598,-0.041,-0.23,0.311,-0.292,0.063,-0.047,0.056,0.243,-0.17,-0.053,0.159,-0.032,-0.501,0.046,-0.087,-0.36,0.115,0.334,-0.114,-0.166,0.407,0.057,-0.007,0.291,0.485,-0.344,0.241,0.12,-0.344,-0.02,0.223,-0.048,-0.3,-0.073,0.072,-0.12,0.527,0.116,-0.262,0.106,0.3,-0.044,0.056,-0.236,-0.46,0.095,0.18,0.364,-0.314,0.249,-0.263,0.156,-0.159,0.109,-0.75,0.464,0.024,-0.428,-0.459,0.002,-0.272,-0.17,-0.376,0.415,-0.22,-0.332,-0.142,-0.071,-0.292,-0.542,0.017,0.122,0.527,0.252,0.046,0.204,0.21,0.038,-0.006,0.104,-0.282,-0.112,0.439,0.139,0.071,0.08,-0.067,0.12,0.228,-0.03,0.039,0.547,-0.044,0.201,0.215,0.172,-0.088,0.128,0.163,-0.172,0.013,0.032,-0.027,0.093,0.393,0.103,0.176,-0.536,0.102,-0.083,-0.033,0.008,-0.335,0.148,-0.269,0.587,0.156,0.22,-0.51,0.363,-0.224,-0.215,-0.326,-0.029,-0.051,-0.25,-0.304,0.166,-0.215,-0.012,0.014,-0.039,-0.04,-0.213,-0.046,0.002,0.39,0.221,0.068,-0.25,-0.189,-0.184,-0.044,-0.141,0.076,-0.084,0.542,0.134,0.167,0.161,-0.062,0.113,0.253,0.175,0.5,-0.448,-0.275,-0.049,-0.203,-0.104,-0.273,-0.147,-0.407,0.145,-0.203,0.162,-0.054,0.045,-0.365,-0.267,-0.015,0.386,0.003,-0.445,-0.368,-0.46,0.16,0.195,0.264,-0.657,0.007,-0.344,0.231,0.065,0.238,-0.226,0.045,-0.339,-0.008,-0.02,0.074,-0.19,0.012,-0.173,0.106,-0.001,0.104,0.184,-0.481,-0.007,0.016,0.049,0.206,-0.026,-0.162,-0.121,0.065,-0.292,-0.074,0.356,-0.278,0.05,-0.224,-0.145,-0.042,-0.164,0.156,-0.143,-0.358,0.341,0.132,-0.006,0.175,-0.07,0.387,0.085,0.12,0.055,0.015,-0.136,-0.151,-0.221,-0.029,0.093,-0.006,-0.221,0.067,0.262,-0.091,-0.046,-0.118,0.256,-0.139,0.049,0.006,0.063,-0.437,0.278,0.021,-0.025,-0.158,0.01,-0.006,-0.008,-0.203,-0.035,-0.018,-0.147,-0.114,0.111,-0.057,-0.079,0.111,-0.052,0.092,0.097,0.204,0.066,-0.035,0.055,-0.066,0.098,0.07,0.029,-0.2,-0.067,-0.028,-0.216,0.038,0.013,0.226,-0.112,-0.566,0.602,0.14,0.131,-0.112,-0.319,0.204,-0.29,0.419,-0.062,0.324,0.182,0.117,-0.08,-0.122,0.167,-0.139,-0.32,-0.234,0.227,-0.039,0.246,-0.148,0.141,-0.433,0.169,-0.036,-0.078,-0.259,0.296,-0.09,0.134,-0.007,0.046,0.107,0.014,-0.233,0.244,-0.133,0.026,0.024,0.071,-0.066,-0.075,0.025,-0.105,0.153,0.105,-0.085,0.174,0.024,0.238,0.182,-0.055,0.068,-0.001,-0.026,-0.026,-0.077,-0.223,0.011,0.262,0.042,0.327,0.775,-0.514,-0.03,0.231,-0.009,1.21,-0.398,0.444,0.159,0.182,0.268,0.097,0.08,-0.16,-0.013,-0.069,-0.097,0.253,0.302,0.024,0.05,0.154,0.058,-0.269,0.465,-0.358,-0.217,0.06,0.34,-0.353,0.07,-0.244,0.311,0.006,0.064,-0.076,-0.17,0.366,0.244,0.17,0.315,-0.07,0.472,-0.124,0.051,0.106,-0.194,-0.131,-0.047,-0.323,-0.121,0.172,-0.246,-0.068,-0.144,0.328,0.099,-0.141,-0.17,-0.088,0.094,0.267,-0.044,0.116,0.141,-0.281,0.238,0.226,0.048,-0.448,-0.148,0.429,-0.039,0.248,-0.179,0.291,0.107,0.432,0.14,0.152,0.259,0.538,-0.299,-0.576,0.143,0.149,0.052,-0.38,0.52,-0.081,0.484,-0.158,0.339,-0.117,-0.44,-0.286,0.083,-0.2,-0.241,-0.315,0.472,0.068,-0.034,0.005,-0.518,0.16,-0.383,-0.11,-0.082,-0.187,0.523,0.088,0.122,0.414,0.121,0.121,0.16,0.197,0.121,0.063,0.207,-0.055,-0.018,-0.059,-0.082,-0.081,-0.006,0.079,-0.516,0.346,0.24,-0.123,0.038,-0.58,0.441,-0.116,0.182,-0.037,-0.166,-0.144,-0.016,-0.059,0.064,-0.171,0.127,-0.218,-0.193,0.233,0.002,0.129,-0.107,0.19,-0.38,0.227,-0.138,0.107,-0.24,0.208,0.156,0.07,-0.053,-0.016,-0.043,0.075,0.118,-0.204,0.076,-0.113,-0.15,0.133,-0.031,-0.004,-0.011,-0.241,-0.02,0.129,-0.087,-0.218,0.131,0.121,-0.162,-0.188,-0.035,-0.038,0.258,-0.13,0.218,0.004,-0.024,0.068,-0.176,0.249,-0.57,0.007,0.424,-0.344,-0.09,-0.222,-0.053,-0.65,0.103,-0.668,-0.073,-0.249,0.267,-0.417,-0.096,-0.417,-0.276,-0.622,-0.34,-0.026,-1.088,-0.41,-0.023,-0.041,-0.301,0.589,-0.264,-0.145,0.031,-0.763,-0.191,0.336,0.111,0.046,-0.135,-0.112,0.224,-0.558,0.138,-0.076,-0.771,0.02,-0.557,0.574,-0.067,0.071,0.264,-0.045,-0.119,-0.333,0.039,0.338,0.005,-0.064,-0.207,-0.661,-0.206,0.186,-0.43,-0.31,0.02,0.213,0.087,0.381,0.572,-0.549,-0.017,0.003,0.214,0.454,-0.396,0.573,-0.077,0.249,0.163,0.212,0.264,-0.224,-0.022,-0.344,0.085,0.39,0.068,-0.033,0.456,0.059,-0.008,-0.355,0.513,-0.395,0.091,0.018,0.164,-0.011,-0.134,-0.124,0.03,-0.097,-0.007,-0.246,0.319,-0.131,0.169,-0.044,-0.175,0.099,-0.118,-0.209,-0.162,0.172,0.02,0.105,-0.084,-0.196,-0.332,0.036,-0.268,0.001,-0.355,0.189,0.249,-0.239,-0.369,0.05,-0.062,-0.054,-0.148,0.356,-0.455,-0.179,0.164,0.243,0.086,-0.081,-0.343,-0.39,0.191,0.149,0.056,0.019,-0.336,-0.152,0.1,0.281,-0.027,-0.501,0.113,0.221,-0.499,-0.212,-0.2,0.349,-0.639,0.564,-0.227,0.151,-0.101,0.229,-0.028,0.318,0.077,0.145,-0.007,0.054,-0.186,0.094,-0.114,0.145,-0.186,0.18,-0.121,-0.246,0.05,-0.063,-0.458,-0.163,-0.073,-0.128,0.24,0.021,0.074,-0.201,0.275,-0.133,-0.301,0.05,0.201,-0.266,0.06,0.215,0.15,0.668,0.264,-0.257,0.166,0.058,0,0.036,-0.302,0.343,-0.012,0.503,-0.316,0.283,0.187,-0.109,0.118,0.027,0.13,0.112,0.128,-0.266,0.21,-0.082,0.113,-0.6,0.348,-0.078,0.034,0.088,0.677,-0.876,-0.271,-0.25,-0.171,-0.419,-0.337,-0.184,0.143,-0.19,0.126,-0.08,-0.289,0.263,0.098,0.202,-0.428,-0.111,0.204,0.066,-0.074,0.017,-0.071,-0.037,0.077,0.193,0.11,0.058,0.07,0.021,-0.238,0.092,-0.136,-0.071,-0.068,0.583,0.765,-0.318,0.213,-0.082,0.144,1.355,0.231,0.018,0.195,-0.055,0.18,-0.326,0.446,0.009,-0.333,0.184,0.04,-0.14,0.571,-0.429,0.06,-0.407,0.35,-0.305,-0.074,-0.198,-0.334,0.22,0.59,-0.911,0.372,0.275,0.275,0.107,0.084,0.09,0.092,0.414,0.25,0.256,-0.231,-0.129,0.019,-0.065,0.028,0.77,1.541,-0.038,0.115,-0.29,-0.262,0.019,0.095,-0.076,-0.032,0.476,-0.053,0.136,0.655,-0.217,0.024,0.25,-0.225,0.396,0.388,0.348,0.027,-0.009,-0.123,0.674,-0.113,-0.379,0.322,-0.172,-0.069,0,0.006,0.03,0.538,0.275,0.062,-0.51,-0.384,-0.18,0.136,0.232,-0.061,0.138,-0.346,0.726,-0.329,0.421,-0.063,0.283,-0.111,-0.02,-0.224,-0.124,0.023,-0.256,0.106,-0.464,-0.124,-0.147,-0.277,0.018,-0.048,0.274,-0.092,-0.11,0.287,0.267,0.084,0.188,-0.071,0.228,0.058,0.042,0.103,-0.263,0.535,0.05,0.066,-0.037,-0.032,0.145,-0.296,1.008,-0.102,-0.094,0.369,0.047,-0.036,0.147,-0.448,-0.292,0.467,-0.005,0.108,0.007,0.69,0.223,0.442,0.123,-0.165,-0.668,-0.559,0.337,0.45,0.495,-0.186,-0.031,-0.475,0.742,-0.223,0.26,0.4,0.045,-0.096,0.256,-0.096,-0.038,-0.188,0.018,-0.183,0.236,0.135,-0.052,-0.54,0.3,-0.163,0.185,0.058,0.02,0.388,0.263,-0.051,0.413,0.279,0.213,0.552,-0.028,0.098,-0.544,0.454,-0.064,-0.106,-0.063,-0.023,-0.361,-0.27,-0.064,-0.534,0.104,0.232,-0.159,0.13,-0.765,0.52,-0.126,0.171,0.013,-0.054,-0.038,-0.266,-0.209,0.217,-0.221,0.331,-0.116,0.07,0.268,-0.114,-0.094,0.081,0.5,-0.131,0.362,0.194,-0.091,-0.393,0.841,0.017,0.252,-0.243,0.046,0.227,-0.016,-0.163,-0.292,-0.184,0.052,0.033,-0.21,0.145,-0.244,0.6,0.091,0.073,-0.004,-0.047,-0.14,0.262,-0.251,-0.194,0.154,-0.136,0.126,0.171,-0.112,0.325,0.184,0.096,-0.196,-0.269,0.254,0.778,-0.933,-0.142,-0.181,-0.245,0.196,-1.405,-0.006,-0.433,-0.29,0.069,-0.105,0.014,0.221,-0.034,-0.007,0.154,0.035,0.02,0.083,0.131,-0.169,-0.047,-0.233,0.314,-0.592,-0.103,-0.004,0.425,-0.639,0.109,0.066,0.004,-0.055,0.064,-0.084,0.035,-0.108,-0.085,-0.307,0.395,-0.286,0.426,0.142,0.222,0.036,-0.078,-0.154,0.104,0.154,-0.065,-0.309,0.053,0.008,0.081,0.14,0.292,0.024,-0.254,0.145,-0.04,-0.077,0.088,-0.692,0.737,0.613,-0.228,-0.125,-0.113,-0.137,1.26,-0.197,-0.484,-0.135,-0.04,-0.432,0.056,0.529,0.009,-0.1,0.096,0.25,0.045,-0.139,0.026,0.05,-0.046,-0.092,0.369,-0.474,0.347,-0.006,0.181,-0.232,0.137,-0.246,-0.004,-0.084,-0.21,0.065,0.136,0.067,0.065,-0.136,-0.073,-0.297,0.08,0.035,0.351,0.497,1.663,0.003,-0.252,0.494,-0.024,-0.17,-0.225,-0.079,-0.033,0.249,-0.099,-0.168,0.055,-0.116,-0.067,-0.006,0.154,-0.247,0.191,0.002,0.414,-0.224,-0.252,0.236,-0.001,-0.005,0.306,0.553,0.003,-0.546,0.156,-0.245,0.319,0.365,-0.493,-0.534,-0.221,0.23,0.447,0.151,-0.196,0.535,0.543,-0.662,-0.094,-0.012,-0.098,0.227,-0.345,0.157,-0.148,0.096,-0.101,-0.038,0.076,0.081,-0.099,0.027,-0.048,0.226,0.204,-0.233,0.174,-0.098,0.146,-0.328,0.239,-0.304,-0.025,-0.042,0.436,-0.443,-0.033,-0.047,0.028,-0.067,0.011,-0.022,0.174,-0.053,0.119,0.046,0.089,-0.032,0.055,0.165,-0.034,0.053,-0.148,-0.051,0.013,0.051,-0.232,-0.028,0.051,0.023,0.059,0.227,0,-0.022,-0.1,-0.039,-0.028]};   // NET-WEIGHTS
  const XP = AI.xp = { top: 4, slack: 20, mcw: 40, shrink: 2, prior: 1, margin: 0.01, heur: 0.25, fast: { depth: 1, beam: 0, cap: 8 }, cfg: { depth: 3, beam: 5 }, W: { thr: 0 } };
  function netZ(s, me) {
    const N = AI.NET, x = features(s, me), n = N.n, H = N.H, w = N.w, OV = H * (n + 1), OU = OV + H;
    let z = w[w.length - 1];
    for (let i = 0; i < n; i++) z += w[OU + i] * x[i];
    for (let j = 0; j < H; j++) { const o = j * (n + 1); let a = w[o + n]; for (let i = 0; i < n; i++) a += w[o + i] * x[i]; z += w[OV + j] * Math.tanh(a); }
    return z;
  }
  // ---- Monte-Carlo-Modus: Kandidaten der Normal-KI in ausgewuerfelten Welten ausspielen (gleiche Welten fuer alle Kandidaten)
  function freshCounters() { return [0, 1, 2, 3].map(() => ({ key: '', n: 0, acts: new Set(), cancelled: new Set() })); }
  function playoutStep(c, d) {                 // Aktion der schnellen Ausspiel-Politik
    const q = d.player;
    if (d.kind === 'main') return mainChoice(c, q, d, legalAI(c, q), XP.fast);
    if (d.kind === 'priority') return reactionChoice(c, q, d, legalAI(c, q), 2);
    return quickReply(c, q, q, 0);
  }
  function* mcPlayout(world, p, first) {       // gibt nach jeder Aktion ab, damit die Oberflaeche nicht ruckelt
    let c = trySim(world, p, first); if (!c) return null;
    const own = freshCounters();               // Zug-Zaehler der Ausspielwelt getrennt von den echten
    let turns = 0, turn = c.turn;
    for (let i = 0; i < 160 && c.phase !== 'gameover'; i++) {
      const d = c.decision; if (!d) break;
      if (c.turn !== turn) { turn = c.turn; turns++; }
      if (d.kind === 'main' && d.player === p && turns >= 1) break;
      const keep = counters; counters = own;
      try {
        const a = playoutStep(c, d);
        if (c.undo) delete c.undo;             // Undo-Stapel der Ausspielwelt nicht mitschleppen (Speicher)
        let r; try { r = E().applyAction(c, d.player, a); } catch (e) { break; }
        if (!r.ok) {
          const f = d.kind === 'main' ? { type: 'endTurn' } : fallbackCandidates(c, d.player)[0];
          try { if (!f || !E().applyAction(c, d.player, f).ok) break; } catch (e) { break; }
        }
      } finally { counters = keep; }
      yield;
    }
    return c.phase === 'gameover' ? (ally(c.winner, p) ? 8 : -8) : netZ(c, p) + XP.heur * Math.max(-600, Math.min(600, evaluate(c, p))) / 100;
  }
  function* mcMain(s, p, run) {
    const out = {}, m = mem(p, memKey(s, p)), before = new Set(m.acts);
    const cfg = Object.assign({ out }, XP.cfg);
    const pick0 = mainChoice(s, p, s.decision, legalAI(s, p), cfg);
    m.acts = before;
    if (!out.kids) return pick0;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const ranked = out.kids.slice().sort((x, y) => y.v - x.v || y.r.score - x.r.score);
    let cands = [];
    for (const k of ranked) if (cands.length < XP.top && k.v > out.base - XP.slack) cands.push({ a: k.a, prior: k.v });
    if (!cands.some(c => same(c.a, pick0))) cands.push({ a: pick0, prior: out.base });
    if (pick0.type !== 'endTurn') cands.push({ a: { type: 'endTurn' }, prior: out.base });
    else cands.find(c => same(c.a, pick0)).prior = out.base + 1;
    for (const c of cands) { c.sum = 0; c.cnt = 0; c.diff = 0; if (same(c.a, pick0)) c.base = true; }
    const base = cands.find(c => c.base);
    const val = c => (c.cnt ? c.diff / c.cnt : 0) * c.cnt / (c.cnt + XP.shrink) + XP.prior * Math.max(-60, Math.min(60, c.prior - base.prior)) / 100;
    let alive = cands, w = 0;
    while (alive.length > 1 && w < XP.mcw && run.frac() < 0.95) {
      const world = determinize(s, p, 'mc' + w), vals = new Map();
      let complete = true;
      for (const c of [base].concat(alive.filter(x => x !== base))) {
        if (run.frac() > 1 && (w > 0 || vals.size >= 2)) { complete = false; break; }   // Zeitgrenze (auch langsame Geraete)
        const v = yield* mcPlayout(world, p, c.a); run.nodes += 60;
        if (v != null) vals.set(c, v);
      }
      if (vals.has(base)) for (const [c, v] of vals) { c.diff += v - vals.get(base); c.cnt++; }
      w++;
      if (!complete) break;
      if (w >= 2) { const top = alive.slice().sort((x, y) => val(y) - val(x)); alive = top.slice(0, Math.max(2, Math.ceil(top.length * 0.7))); if (!alive.includes(base)) alive.push(base); }
    }
    let best = base;
    for (const c of cands) if (c.cnt && val(c) > val(best) + XP.margin) best = c;
    if (best.a.type === 'activate') m.acts.add(actKey(best.a));
    return best.a;
  }

  // Generator: die Suche gibt zwischendurch ab, damit chooseActionAsync in Scheiben rechnen kann.
  function* expert(s, p, run) {
    const d = s.decision;
    if (d.kind === 'mulligan') return expertMulligan(s, p, d);
    if (run.level === 'expert' && AI.NET && s.players.length === 2) {
      if (d.kind === 'main') return yield* mcMain(s, p, run);
      return normal(s, p, XP.cfg);
    }
    if (d.kind === 'main') return yield* expertMain(s, p, run);
    if (d.kind === 'priority') return reactionChoice(s, p, d, legalAI(s, p), EXP.rmin, EXP.rcost);
    return normal(s, p, CFG.normal);
  }

  // ---------------------------------------------------------------- 'leicht'
  function leicht(s, p) {
    const d = s.decision, legal = legalAI(s, p);
    switch (d.kind) {
      case 'mulligan': {
        const hand = s.players[p].hand;
        const ids = d.candidates.filter(id => { const c = hand.find(x => x.id === id); return c && energyOf(c.defId) >= 7; }).slice(0, 2);
        while (ids.length < d.min) { const x = d.candidates.find(id => ids.indexOf(id) < 0); if (x === undefined) break; ids.push(x); }
        return { type: 'choose', ids };
      }
      case 'main': {
        const m = mem(p, memKey(s, p));
        if (++m.n > 14) return { type: 'endTurn' };
        const plays = legal.filter(a => a.type === 'play' && !a.accelerate);
        const units = plays.filter(a => a.to !== undefined), spells = plays.filter(a => a.to === undefined);
        const moves = legal.filter(a => a.type === 'move' && a.to !== 'base');
        const acts = activateCandidates(s, p, legal, m), hides = hideCandidates(legal);
        if (units.length && rnd() < 0.8) return pick(units);
        if (moves.length && rnd() < 0.4) return pick(moves);
        if (spells.length && rnd() < 0.3) return pick(spells);
        if (hides.length && rnd() < 0.3) return pick(hides);
        if (acts.length && rnd() < 0.25) { const a = pick(acts); m.acts.add(a.cardId + ':' + a.ability); return a; }
        return { type: 'endTurn' };
      }
      case 'priority': {
        const m = mem(p, memKey(s, p));
        if (rnd() < 0.5) return reactionChoice(s, p, d, legal, 1);      // wie frueher zufaellig, aber nie ohne Nutzen
        return { type: 'pass' };
      }
      case 'targets': {
        if (d.canCancel && rnd() < 0.05) return { type: 'cancel' };
        const n = d.candidates.length, hi = Math.min(d.max, n), k = d.min + Math.floor(rnd() * (hi - d.min + 1));
        const c = d.candidates.slice(), ids = [];
        while (ids.length < k && c.length) ids.push(c.splice(Math.floor(rnd() * c.length), 1)[0]);
        return { type: 'choose', ids };
      }
      case 'option': return { type: 'option', index: Math.floor(rnd() * d.options.length) };
      case 'assign': return { type: 'assign', map: Object.assign({}, d.suggested) };
    }
    const f = fallbackCandidates(s, p); return f.length ? f[0] : null;
  }

  // ---------------------------------------------------------------- Rueckfall-Kette
  function fallbackCandidates(s, p) {
    const d = s.decision, out = [];
    if (!d || s.phase === 'gameover') return [{ type: 'pass' }];
    switch (d.kind) {
      case 'mulligan': out.push({ type: 'choose', ids: (d.candidates || []).slice(0, d.min || 0) }, { type: 'choose', ids: [] }); break;
      case 'main': out.push({ type: 'endTurn' }); for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a); break;
      case 'priority': out.push({ type: 'pass' }); for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a); break;
      case 'targets': {
        const c = d.candidates || [], hi = Math.min(d.max, c.length);
        let budget = 3000;
        for (let k = d.min; k <= hi && budget > 0; k++) for (const set of combos(c, k, Math.min(budget, 600))) { out.push({ type: 'choose', ids: set }); budget--; }
        if (d.canCancel) out.push({ type: 'cancel' });
        break;
      }
      case 'option': for (let i = 0; i < (d.options || []).length; i++) out.push({ type: 'option', index: i }); if (d.canCancel) out.push({ type: 'cancel' }); break;
      case 'assign': out.push({ type: 'assign', map: Object.assign({}, d.suggested) }); break;
      default: for (const a of legalAI(s, p)) if (a.type !== 'concede') out.push(a);
    }
    return out;
  }
  // Spielstart: Startspieler-Entscheidung (anfangen) und Battlefield-Wahl (einfache Heuristik: bevorzugt Hold/Conquer-Effekte, sonst die erste Option)
  function setupChoice(d) {
    if (!d || d.kind !== 'option' || !d.setupStep) return null;
    if (d.setupStep === 'first') return { type: 'option', index: 0 };
    let best = 0, bs = -1; (d.defIds || []).forEach((id, i) => { const dd = D()[id], t = dd ? String(dd.text || '') : ''; const sc = (/\b(Hold|Conquer)\b/i.test(t) ? 2 : 0) + (/can't|cannot/i.test(t) ? -1 : 0) + 1; if (sc > bs) { bs = sc; best = i; } });
    return { type: 'option', index: best };
  }
  // Zeitbudget je Entscheidung (ms Rechenzeit). Expert: Desktop 1500, Handy 600; schwer: 600 / 300. AI.limits ueberschreibt (Tests: {ms: Infinity, nodes: n}).
  const isMobile = () => { try { return typeof navigator !== 'undefined' && (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '') || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)); } catch (e) { return false; } };
  AI.limits = { ms: null, nodes: null };
  const normLevel = l => l === 'leicht' || l === 'schwer' || l === 'expert' ? l : 'normal';
  // 2v2 Einladung: einmal je Zug, wenn der Mitspieler helfen koennte (sichtbare Hand: nur wenn er auch etwas taete; sonst Karten + bereite Runen).
  function wantsInvite(w, p) {
    if (!isTeam(w) || !AI.teamAware || w.inviteUsed) return false;
    const m = mem(p, memKey(w, p)); if (m.invited) return false;
    if (!legalAI(w, p).some(a => a.type === 'invite')) return false;
    const q = (p + 2) % 4, mate = w.players[q];
    if (!mate.hand.length || !mate.runes.some(r => !r.exhausted)) return false;
    if (mate.shareHand) {
      const c = trySim(w, p, { type: 'invite' });
      if (!c || !c.decision || c.decision.player !== q) return false;
      if (reactionChoice(c, q, c.decision, legalAI(c, q), 2).type === 'pass') return false;
    }
    m.invited = true; return true;
  }
  const HARM_RE = /\bdeals? |\bdamage\b|\bkill|\bstun|-\d+ \[S\]|\bbanish/i;
  // 2v2 Sicherheitsnetz: eine Aktion/Zielwahl, die dem Mitspieler schadet, wird durch eine harmlose ersetzt (falls es eine gibt).
  function noFriendlyFire(w, p, a) {
    const d = w.decision;
    if (!isTeam(w) || !AI.teamAware || !a) return a;
    if (a.type === 'play' || a.type === 'activate') {             // z.B. "exhaust a friendly unit" als Zusatzkosten
      const r = sim(w, p, a, 0); if (!r || !r.harm) return a;
      if (d.kind !== 'priority') return { type: 'endTurn' };
      const b = sim(w, p, { type: 'pass' }, 0); return b && b.harm ? a : { type: 'pass' };
    }
    if (d.kind !== 'targets' && d.kind !== 'option') return a;
    // Schadenswirkungen nie direkt auf Karten des Mitspielers (auch wenn der laufende Kampf die Folge verdecken wuerde)
    const src = d.forCard && findCard(w, d.forCard), hurts = !!src && HARM_RE.test(String((D()[src.defId] || {}).text || '').replace(/\([^)]*\)/g, ''));
    const direct = x => hurts && x.type === 'choose' && x.ids.some(id => mateCard(w, p, id));
    const r = sim(w, p, a, 1); if (!direct(a) && (!r || !r.harm)) return a;
    let best = null, n = 0;
    for (const f of (d.canCancel && !w.showdown ? [{ type: 'cancel' }] : []).concat(fallbackCandidates(w, p).filter(x => x.type !== 'cancel'))) {
      if (++n > 60) break;
      if (direct(f)) continue;
      const x = sim(w, p, f, 1); if (x && !x.harm && (!best || x.score > best.score)) best = { a: f, score: x.score };
    }
    if (best && best.a.type === 'cancel' && d.forCard) mem(p, memKey(w, p)).cancelled.add(d.forCard);
    return best ? best.a : a;
  }
  function* think(state, p, level, run) {
    const cfg = CFG[level];
    const d = state && state.decision;
    if (!d || d.player !== p || state.phase === 'gameover') return { type: d && d.kind === 'main' ? 'endTurn' : 'pass' };
    let a = null;
    try {
      const w = determinize(state, p, 0);
      a = setupChoice(w.decision) || (level === 'leicht' ? leicht(w, p) : level === 'schwer' || level === 'expert' ? yield* expert(w, p, run) : normal(w, p, cfg));
      if (d.kind === 'main' && a && a.type === 'endTurn' && wantsInvite(w, p)) a = { type: 'invite' };
      a = noFriendlyFire(w, p, a);
    } catch (e) { AI.lastError = e; AI.stats.errors++; a = null; }
    if (!(a && accepts(state, p, a))) {
      AI.stats.fallbacks++;
      a = null;
      for (const f of fallbackCandidates(state, p)) if (accepts(state, p, f)) { a = f; break; }
      if (!a) { const fc = fallbackCandidates(state, p); a = fc.length ? fc[0] : { type: 'pass' }; }
    }
    return a;
  }
  function startRun(state, p, level) {
    level = normLevel(level);
    const cfg = CFG[level];
    const ms = AI.limits.ms != null ? AI.limits.ms : level === 'expert' ? (isMobile() ? 600 : 1500) : level === 'schwer' ? (isMobile() ? 300 : 600) : cfg.ms;
    const nodes = AI.limits.nodes != null ? AI.limits.nodes : level === 'expert' ? (isMobile() ? 2500 : 6000) : level === 'schwer' ? (isMobile() ? 900 : 2000) : cfg.nodes;
    const run = { level, team: !!(state.players && state.players.length > 2), ms, max: nodes, nodes: 0, used: 0, t0: now(), left: nodes, deadline: 0 };
    run.frac = () => Math.max(run.nodes / run.max, (run.used + now() - run.t0) / run.ms);
    AI.stats.decisions++;
    run.gen = think(state, p, level, run);
    return run;
  }
  function slice(run, sliceMs) {                  // rechnet hoechstens ~sliceMs; -> {done, value}
    run.t0 = now();
    deadline = run.t0 + Math.max(0, run.ms - run.used); nodesLeft = run.left;
    let st; const keep = Object.assign({}, W);
    if (run.level === 'schwer' || (run.level === 'expert' && run.team)) Object.assign(W, EXP.W);
    else if (run.level === 'expert') Object.assign(W, XP.W);
    try { do st = run.gen.next(); while (!st.done && now() - run.t0 < sliceMs); } finally { Object.assign(W, keep); }
    run.left = nodesLeft; run.used += now() - run.t0;
    deadline = Infinity; nodesLeft = Infinity;
    if (st.done) { AI.stats.ms += run.used; if (run.used > AI.stats.maxMs) AI.stats.maxMs = run.used; }
    return st;
  }
  function chooseAction(state, p, level) { return slice(startRun(state, p, level), Infinity).value; }
  AI.chooseAction = chooseAction;
  // Ohne Einfrieren der Oberflaeche: RB.AI.chooseActionAsync(state, p, level).then(action => ...). Der Zustand darf sich waehrenddessen nicht aendern.
  AI.chooseActionAsync = function (state, p, level) {
    const run = startRun(state, p, level);
    return new Promise((resolve, reject) => {
      const step = () => { try { const st = slice(run, 12); if (st.done) resolve(st.value); else setTimeout(step, 0); } catch (e) { reject(e); } };
      setTimeout(step, 0);
    });
  };

  // ================================================================ View-Policy (ohne Engine-Zustand)
  const DMG_RE = /(\d+)\s*Schaden/;
  function viewIndex(view) {
    const idx = {}, loc = {};
    const add = (c, where) => { if (c && !c.hidden) { idx[c.id] = c; loc[c.id] = where; } };
    view.players.forEach((pl, i) => {
      pl.hand.forEach(c => add(c, 'hand')); add(pl.championZone, 'championZone'); add(pl.legend, 'legend');
      pl.base.forEach(c => add(c, 'base')); pl.trash.forEach(c => add(c, 'trash')); pl.runes.forEach(c => add(c, 'runes'));
    });
    view.battlefields.forEach(b => { b.units.forEach(c => add(c, b.id)); (b.hidden || []).forEach(c => add(c, 'hidden')); });
    return { idx, loc };
  }
  const vMight = (view, id) => { const c = view.computed && view.computed[id]; return c ? c.might : 0; };
  const vKw = (view, id, kw) => { const c = view.computed && view.computed[id]; if (!c) return 0; for (const k of c.keywords || []) { const m = /^(\w+)(?: (\d+))?$/.exec(k); if (m && m[1] === kw) return m[2] ? +m[2] : 1; } return 0; };
  function viewTargets(view, d, VI, level) {
    const me = view.me, out = [], c = d.candidates || [], n = c.length, hi = Math.min(d.max, n);
    if (d.cards && d.cards.length && RECYCLE_RE.test(d.prompt || '')) {
      const runes = view.players[me].runes.length;
      const bad = d.cards.filter(x => energyOf(x.defId) >= runes + 3).map(x => x.id).filter(id => c.indexOf(id) >= 0).slice(0, hi);
      while (bad.length < d.min) { const x = c.find(id => bad.indexOf(id) < 0); if (x === undefined) break; bad.push(x); }
      out.push({ type: 'choose', ids: bad });
    } else if (level === 'leicht') {
      const cc = c.slice(), k = d.min + Math.floor(rnd() * (hi - d.min + 1)), ids = [];
      while (ids.length < k && cc.length) ids.push(cc.splice(Math.floor(rnd() * cc.length), 1)[0]);
      out.push({ type: 'choose', ids });
    } else {
      const forCard = d.forCard && VI.idx[d.forCard], def = forCard ? D()[forCard.defId] : null;
      const m = def && DMG_RE.exec(def.textDe || ''), dmg = m ? +m[1] : 0;
      const isMine = id => VI.idx[id] && VI.idx[id].controller === me && (VI.loc[id] === 'base' || isBf(VI.loc[id]));
      const isFoe = id => VI.idx[id] && foe(VI.idx[id].controller, me) && isBf(VI.loc[id]);
      let want = 'foe';
      const txt = (def ? def.textDe : '') + ' ' + (d.prompt || '');
      if (/eigene|friendly|your own/i.test(d.prompt || '') && !/gegner|enemy|opponent/i.test(d.prompt || '')) want = 'mine';
      if (def && /\+\d+ Macht|Macht diesen Zug|bereit/.test(def.textDe || '') && !dmg) want = 'mine';
      if (/abwerf|discard/i.test(txt)) want = 'cheap';
      let ranked;
      if (want === 'cheap') ranked = c.slice().sort((a, b) => energyOf((VI.idx[a] || {}).defId) - energyOf((VI.idx[b] || {}).defId));
      else if (want === 'mine') ranked = c.slice().sort((a, b) => (isMine(b) - isMine(a)) || (vMight(view, b) - vMight(view, a)));
      else {
        ranked = c.slice().sort((a, b) => {
          const ka = dmg ? (vMight(view, a) <= dmg ? 1 : 0) : 0, kb = dmg ? (vMight(view, b) <= dmg ? 1 : 0) : 0;
          return (isFoe(b) - isFoe(a)) || (kb - ka) || (vMight(view, b) - vMight(view, a));
        });
        if (dmg && d.canCancel && !(ranked.length && isFoe(ranked[0]) && vMight(view, ranked[0]) <= dmg)) { out.push({ type: 'cancel' }); if (d.forCard) mem(me, 'v' + view.turn).cancelled.add(d.forCard); }
      }
      const k = Math.max(d.min, Math.min(hi, 1));
      out.push({ type: 'choose', ids: ranked.slice(0, k) });
    }
    for (let k = d.min; k <= hi && out.length < 400; k++) for (const set of combos(c, k, 150)) out.push({ type: 'choose', ids: set });
    if (d.canCancel) out.push({ type: 'cancel' });
    return out;
  }
  function viewCandidates(view, level) {
    const me = view.me, d = view.decision, legal = (view.legal || []).filter(NOT_RUNE), VI = viewIndex(view), out = [];
    const runes = view.players[me].runes.length;
    const hand = view.players[me].hand.concat(view.players[me].championZone ? [view.players[me].championZone] : []);
    const cardOf = id => VI.idx[id];
    switch (d.kind) {
      case 'mulligan': {
        const bad = (d.candidates || []).map(id => cardOf(id)).filter(c => c && energyOf(c.defId) >= (level === 'leicht' ? 7 : 6)).sort((a, b) => energyOf(b.defId) - energyOf(a.defId)).slice(0, Math.min(2, d.max)).map(c => c.id);
        while (bad.length < d.min) { const x = (d.candidates || []).find(id => bad.indexOf(id) < 0); if (x === undefined) break; bad.push(x); }
        out.push({ type: 'choose', ids: bad }, { type: 'choose', ids: [] });
        break;
      }
      case 'priority': out.push({ type: 'pass' }); break;
      case 'targets': return viewTargets(view, d, VI, level);
      case 'option': {
        if (d.cards && d.cards.length === 1 && d.options.length === 2 && d.options.some(o => RECYCLE_RE.test(o))) {
          const rec = d.options.findIndex(o => RECYCLE_RE.test(o));
          out.push({ type: 'option', index: energyOf(d.cards[0].defId) >= runes + 3 ? rec : 1 - rec });
        } else if (d.cards && d.cards.length > 1 && d.cards.length === d.options.length) {
          let bi = 0, bc = Infinity; d.cards.forEach((c, i) => { const e = energyOf(c.defId); if (e < bc) { bc = e; bi = i; } }); out.push({ type: 'option', index: bi });
        }
        if (level === 'leicht') out.unshift({ type: 'option', index: Math.floor(rnd() * d.options.length) });
        for (let i = 0; i < d.options.length; i++) out.push({ type: 'option', index: i });
        if (d.canCancel) out.push({ type: 'cancel' });
        break;
      }
      case 'assign': out.push({ type: 'assign', map: Object.assign({}, d.suggested) }); break;
      default: for (const a of legal) if (a.type !== 'concede') out.push(a); break;
      case 'main': {
        if (level === 'leicht') {
          if (bump(me, 'v' + view.turn) > 14) { out.push({ type: 'endTurn' }); break; }
          const plays = legal.filter(a => a.type === 'play' && !a.accelerate);
          const units = plays.filter(a => a.to !== undefined), spells = plays.filter(a => a.to === undefined);
          const moves = legal.filter(a => a.type === 'move' && a.to !== 'base');
          if (units.length && rnd() < 0.8) out.push(pick(units));
          else if (moves.length && rnd() < 0.4) out.push(pick(moves));
          else if (spells.length && rnd() < 0.3) out.push(pick(spells));
          out.push({ type: 'endTurn' });
          break;
        }
        const vm = mem(me, 'v' + view.turn), vcancel = vm.cancelled;
        if (++vm.n > 30) { out.push({ type: 'endTurn' }); break; }
        const foeUnits = [];
        view.battlefields.forEach(b => b.units.forEach(u => { if (foe(u.controller, me)) foeUnits.push(u); }));
        // 1. Schadenszauber, die eine gegnerische Einheit toeten
        const kills = [];
        for (const a of legal) {
          if (a.type !== 'play' || a.to !== undefined || vcancel.has(a.cardId)) continue;
          const c = cardOf(a.cardId), def = c && D()[c.defId], m = def && def.type === 'spell' && DMG_RE.exec(def.textDe || '');
          if (!m || !/Action|Reaction/.test(def.textDe || '') && !(def.keywords && (def.keywords.Action || def.keywords.Reaction))) continue;
          if (/Trash|Hand/.test((def.textDe || '').split(':')[1] || '')) continue;
          const dmg = +m[1];
          const victim = foeUnits.filter(u => vMight(view, u.id) - u.damage <= dmg).sort((x, y) => vMight(view, y.id) - vMight(view, x.id))[0];
          if (victim) kills.push({ a, v: vMight(view, victim.id) - (energyOf(c.defId)) * 0.5 });
        }
        kills.sort((x, y) => y.v - x.v); if (kills.length && kills[0].v > 0) out.push(kills[0].a);
        // 2. Angriffe / Eroberungen
        const moversTo = {};
        for (const a of legal) if (a.type === 'move' && a.to !== 'base' && a.unitIds.length === 1 && VI.loc[a.unitIds[0]] === 'base') (moversTo[a.to] = moversTo[a.to] || []).push(a.unitIds[0]);
        const attacks = [];
        for (const bf of view.battlefields) {
          const movers = (moversTo[bf.id] || []).slice().sort((x, y) => vMight(view, y) - vMight(view, x));
          if (!movers.length || ally(bf.controller, me) || bf.units.some(u => u.controller !== me && ally(u.controller, me))) continue;
          const foes = bf.units.filter(u => foe(u.controller, me));
          if (!foes.length) { attacks.push({ a: { type: 'move', unitIds: [movers[movers.length - 1]], to: bf.id }, v: 100 }); continue; }
          let foeSum = 0; foes.forEach(u => { foeSum += vMight(view, u.id) + vKw(view, u.id, 'Shield'); });
          const ids = []; let sum = 0;
          for (const id of movers) { ids.push(id); sum += vMight(view, id) + vKw(view, id, 'Assault'); if (sum >= foeSum + 1) break; }
          if (sum >= foeSum + 1) attacks.push({ a: { type: 'move', unitIds: ids, to: bf.id }, v: 50 - ids.length });
        }
        attacks.sort((x, y) => y.v - x.v); attacks.forEach(x => out.push(x.a));
        // 3. Einheiten ausspielen (teuerste zuerst), Spezialfall: offenes Battlefield
        const ctrl = id => { const b = view.battlefields.find(x => x.id === id); return b ? b.controller : null; };
        const plays = [];
        for (const a of legal) {
          if (a.type !== 'play' || a.accelerate || vcancel.has(a.cardId)) continue;
          const c = cardOf(a.cardId); if (!c) continue;
          const def = D()[c.defId];
          if (a.to === undefined) { if (def.type === 'gear') plays.push({ a, v: energyOf(c.defId) + 1 }); continue; }
          let v = energyOf(c.defId) * 2 + (def.might || 0);
          if (a.to === 'base') v += 0.5;
          else if (ctrl(a.to) !== me) v += 200;               // offenes Battlefield (Sneaky Deckhand / Sai Scout)
          else { const b = view.battlefields.find(x => x.id === a.to); if (b && !b.units.some(u => u.controller === me)) v += 1; else v -= 5; }
          plays.push({ a, v });
        }
        plays.sort((x, y) => y.v - x.v); plays.forEach(x => out.push(x.a));
        out.push({ type: 'endTurn' });
        break;
      }
    }
    return out;
  }
  function chooseFromView(view, level, rejected) {
    level = level === 'leicht' ? 'leicht' : 'normal';      // View-Policy kennt nur zwei Stufen ('schwer' wie 'normal')
    const d = view && view.decision;
    if (!d || d.waiting || view.phase === 'gameover') return null;
    let cands; try { const sc = setupChoice(d); cands = sc ? [sc] : viewCandidates(view, level); } catch (e) { AI.lastError = e; cands = []; }
    const rej = new Set((rejected || []).map(x => typeof x === 'string' ? x : JSON.stringify(x)));
    const tail = d.kind === 'main' ? [{ type: 'endTurn' }] : d.kind === 'priority' ? [{ type: 'pass' }] : [];
    for (const a of cands.concat(tail)) if (!rej.has(JSON.stringify(a))) return a;
    for (const a of (view.legal || []).filter(NOT_RUNE)) if (a.type !== 'concede' && !rej.has(JSON.stringify(a))) return a;
    return cands.length ? cands[cands.length - 1] : { type: 'pass' };
  }
  AI.chooseFromView = chooseFromView;


  AI.simulate = (s, p, a) => { const r = sim(s, p, a, 0); return r ? r.s : null; };
  AI.legacy = legacy;

  RB.AI = AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
