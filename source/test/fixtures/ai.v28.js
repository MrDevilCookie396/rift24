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
  //   RB.AI.chooseAction(state, p, level)   -> action   (state-basiert; 'leicht' | 'normal' | 'schwer'; Suche ueber Engine-Klone)
  //   RB.AI.legacy                          -> eingefrorene KI v1 (gleiche Schnittstelle, Referenz fuer test/ai.strength.test.js)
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
  AI.seed = n => { rs = n | 0; legacy.seed(n); };
  AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0, sims: 0 };
  AI.resetStats = () => { AI.stats = { decisions: 0, fallbacks: 0, ms: 0, errors: 0, maxMs: 0, sims: 0 }; };
  AI.lastError = null;
  const counters = [{ key: '', n: 0, acts: new Set(), cancelled: new Set() }, { key: '', n: 0, acts: new Set(), cancelled: new Set() }];
  function mem(p, key) { const c = counters[p]; if (c.key !== key) { c.key = key; c.n = 0; c.acts = new Set(); c.cancelled = new Set(); } return c; }
  function bump(p, key) { return ++mem(p, key).n; }
  const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  // Budget je Entscheidung: Suchknoten (deterministisch, Hauptgrenze) und Zeit (Notbremse fuer langsame Geraete, Handy)
  let deadline = Infinity, nodesLeft = Infinity;
  const CFG = { leicht: { ms: 120, nodes: 0, depth: 0, beam: 0 }, normal: { ms: 150, nodes: 300, depth: 3, beam: 5 }, schwer: { ms: 230, nodes: 900, depth: 4, beam: 6 } };
  const over = () => now() > deadline;                   // Zeitgrenze (auch fuer verschachtelte Zielwahl)
  const outOfNodes = () => nodesLeft <= 0 || now() > deadline;

  // ---------------------------------------------------------------- Engine-Helfer
  function cloneFast(s) {            // ohne Log und Undo-Snapshots (schnell)
    const lg = s.log, un = s.undo, ev = s.events; s.log = []; s.events = []; if (un !== undefined) delete s.undo;      // Protokoll/Ereignisse: fuer die Suche unnoetig (spart >50 % der Klonzeit)
    try { const c = JSON.parse(JSON.stringify(s)); c.simZ = true; return c; } finally { s.log = lg; s.events = ev; if (un !== undefined) s.undo = un; }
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
    if (s.phase === 'gameover') return s.winner === me ? 1e6 : (s.winner === other(me) ? -1e6 : 0);
    const opp = other(me), A = s.players[me], B = s.players[opp];
    const ws = (E().winScore ? E().winScore(s) : 8) || 8;
    let v = (A.points - B.points) * W.point + W.quad * (A.points * A.points - B.points * B.points);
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
    v += W.hand * hv - (B.hand.length + (B.championZone ? 1 : 0)) * W.oppHand;
    // Verdeckte Karten (Hidden): eigene bekannt, gegnerische nur gezaehlt
    for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h && h.owner === me) v += cardVal(h.defId) + 6;
    v -= hiddenCount(s, opp) * (3.4 + 6);
    // Runen (Rune recyceln kostet Runen) + bereite Runen (Tempo)
    v += (A.runes.length - B.runes.length) * W.rune;
    let ready = 0; for (const r of A.runes) if (!r.exhausted) ready++;
    v += ready * W.ready;
    if (W.instant) { let k = 0; for (const c of A.hand) { const d = D()[c.defId]; if (d && d.type === 'spell' && d.keywords && (d.keywords.Reaction || d.keywords.Action) && (d.energy || 0) <= ready) k++; } v += k * W.instant; }
    if (W.cliff && s.phase !== 'gameover') v += holdCliff(s, me);
    // Battlefields
    const ahead = A.points > B.points;
    for (const bf of s.battlefields) {
      if (bf.controller === me) {
        v += W.bf + (s.active !== me ? W.bfo : 0);
        let def = 0; for (const c of bf.units) if (c.controller === me) def += Math.max(0, E().getMight(s, c));
        let thr = 0;
        for (const c of B.base) if (isUnitC(c)) thr += Math.max(0, E().getMight(s, c));
        for (const b2 of s.battlefields) if (b2 !== bf) for (const c of b2.units) if (c.controller === opp && E().hasKeyword(s, c, 'Ganking')) thr += Math.max(0, E().getMight(s, c));
        if (thr > def) v -= (ahead ? 15 : 12) * W.thr * Math.min(1, (thr - def + 1) / 4);
      } else if (bf.controller === opp) v -= W.bf + (s.active === me ? W.bfo : 0);
    }
    return v;
  }
  // Hold-Punkte werden zu Beginn des eigenen Zuges gewertet: Wer am Zugende ein Battlefield haelt, punktet als Naechster. Reicht das zum Sieg, ist das ein Abgrund.
  function holdCliff(s, me) {
    const ws = (E().winScore ? E().winScore(s) : 8) || 8, nextP = other(s.active), A = s.players[nextP];
    let n = 0; for (const bf of s.battlefields) if (bf.controller === nextP) n++;
    if (!n || A.points + n < ws) return 0;
    return nextP === me ? W.cliff : -W.cliff;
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
      nodesLeft--; const r = sim(s, p, a, 1); if (r) kids.push({ a, r });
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
      nodesLeft--; const r = sim(s, p, a, 0); if (r) kids.push({ a, r, v: r.score });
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
    if (s.phase === 'gameover') return s.winner === me ? 1e5 : (s.winner === other(me) ? -1e5 : 0);
    const A = s.players[me], B = s.players[other(me)];
    let v = (A.points - B.points) * W_POINT;
    if (W.cliff) v += holdCliff(s, me);
    for (const bf of s.battlefields) v += bf.controller === me ? W_BF : (bf.controller === other(me) ? -W_BF : 0);
    const add = (c, sign) => { if (ids.has(c.id) && isUnitC(c)) v += sign * unitVal(s, c); };
    for (const pl of s.players) for (const c of pl.base) add(c, c.controller === me ? 1 : -1);
    for (const b of s.battlefields) for (const c of b.units) add(c, c.controller === me ? 1 : -1);
    return v;
  }
  AI.tactical = tactical; AI.boardIds = boardIds;
  function reactionChoice(s, p, d, legal, minNet) {
    const m = mem(p, memKey(s, p));
    const plays = playCandidates(s, p, legal, m.cancelled, !(s.showdown || (s.chain && s.chain.some(x => x.controller !== p)))).concat(activateCandidates(s, p, legal, m));
    if (!plays.length) return { type: 'pass' };
    if (++m.n > 60) return { type: 'pass' };
    const ids = boardIds(s), b = sim(s, p, { type: 'pass' }, 0);
    if (!b) return { type: 'pass' };
    const t0 = tactical(b.s, p, ids);
    let best = null;
    for (const a of plays) {
      if (best && over()) break;
      const r = sim(s, p, a, 0); if (!r) continue;
      let cost = 0;
      if (a.type === 'play') { const c = findCard(s, a.cardId); cost = c ? cardVal(c.defId) * 0.9 + 0.3 * energyOf(c.defId) : 3; }
      else cost = 1.2;
      const net = tactical(r.s, p, ids) - t0 - cost;
      if (!best || net > best.net) best = { a, net };
    }
    if (best && best.net > minNet) { if (best.a.type === 'activate') m.acts.add(best.a.cardId + ':' + best.a.ability); return best.a; }
    return { type: 'pass' };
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
  function chooseAction(state, p, level) {
    level = level === 'leicht' || level === 'schwer' ? level : 'normal';
    const cfg = CFG[level], t0 = now();
    deadline = t0 + cfg.ms; nodesLeft = cfg.nodes;
    AI.stats.decisions++;
    const d = state && state.decision;
    if (!d || d.player !== p || state.phase === 'gameover') return { type: d && d.kind === 'main' ? 'endTurn' : 'pass' };
    let a = null;
    try { a = setupChoice(d) || (level === 'leicht' ? leicht(state, p) : normal(state, p, cfg)); } catch (e) { AI.lastError = e; AI.stats.errors++; a = null; }
    if (!(a && accepts(state, p, a))) {
      AI.stats.fallbacks++;
      a = null;
      for (const f of fallbackCandidates(state, p)) if (accepts(state, p, f)) { a = f; break; }
      if (!a) { const fc = fallbackCandidates(state, p); a = fc.length ? fc[0] : { type: 'pass' }; }
    }
    const dt = now() - t0; AI.stats.ms += dt; if (dt > AI.stats.maxMs) AI.stats.maxMs = dt;
    deadline = Infinity; nodesLeft = Infinity;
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
