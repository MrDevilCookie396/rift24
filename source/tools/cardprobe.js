#!/usr/bin/env node
// Automated per-card playtest for Riftbound Arena.
//   node tools/cardprobe.js <defId|code> [--verbose]
//   node tools/cardprobe.js --set <rad|ven|unl|sfd|ogn|ogs> --list     (or --list alone: all sets)
//   node tools/cardprobe.js --all-errors [--set X] [--out file.md]      (only cards that throw / violate invariants / hang)
// Exit code 0 unless the engine throws while probing a single card (then stack + exit 1).
const path = require('path');
const RB = require(path.join(__dirname, '../test/load'));
const E = RB.Engine, I = E._, defs = RB.Cards.defs;

const ALL_DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
const SEED = 5;

// ---------------------------------------------------------------- scene
const pickDefs = (pred, n) => Object.values(defs).filter(pred).slice(0, n).map(d => d.id);
const FILL = {
  unit: (pickDefs(d => d.type === 'unit' && !d.text && (d.might || 0) >= 2 && (d.might || 0) <= 4, 4)).concat(['shipyard_skulker']).filter(id => defs[id]),
  gear: ['seal_of_strength', 'seal_of_focus'].filter(id => defs[id]),
  spell: ['gust', 'incinerate', 'flash'].filter(id => defs[id]),
};
const fillUnit = i => FILL.unit[i % FILL.unit.length];

function swapIn(s, p, defId, zone, o) {   // takes a donor card from the deck (keeps deck counts legal), turns it into defId and places it
  o = o || {}; const pl = s.players[p];
  const donor = o.donor || pl.deck.pop(); if (!donor) throw new Error('scene: deck empty');
  const c = I.newCard(s, defId, p, zone); c.id = donor.id; c.controller = p; c.playedTurn = 0;
  c.exhausted = !!o.exhausted; c.damage = o.damage || 0; c.buffed = !!o.buffed; c.mods = [];
  if (zone === 'base') pl.base.push(c); else if (/^bf/.test(zone)) { const b = I.getBf(s, zone); (defs[defId].type === 'gear' ? b.gear : b.units).push(c); }
  else pl[zone].push(c);
  return c;
}
function relocate(s, c, zone) {
  const pl = s.players[c.controller];
  const rm = arr => { const i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); };
  rm(pl.base); for (const b of s.battlefields) { rm(b.units); rm(b.gear); }
  c.zone = zone; if (zone === 'base') pl.base.push(c); else I.getBf(s, zone).units.push(c);
}
function clearBf(s, bfId) {   // enemy units of a battlefield go back to their base, battlefield uncontrolled
  const b = I.getBf(s, bfId);
  for (const u of b.units.slice()) relocate(s, u, 'base');
  b.controller = null; b.contested = false;
}
function fund(s, p) { const pl = s.players[p]; pl.pool.energy = 12; for (const k of ALL_DOMS) pl.pool.power[k] = 4; }

// subject: {defId, as:'hand'|'legend'|'bf0'|'bf1'|'none'}
function buildScene(def, sub) {
  const ids = Object.keys(RB.Cards.decks);
  const s = E.createGame({ seed: SEED, quickStart: true, players: [{ deckId: ids[0] }, { deckId: ids[1] }] });
  for (let i = 0; i < 4 && s.phase === 'mulligan'; i++) { const r = E.applyAction(s, s.decision.player, { type: 'choose', ids: [] }); if (!r.ok) throw new Error('scene mulligan: ' + r.error); }
  const A = s.active, B = 1 - A; s.turn = 3;
  const doms = def.domains && def.domains.length ? def.domains.filter(d => ALL_DOMS.indexOf(d) >= 0) : [];
  for (const p of [A, B]) {
    const pl = s.players[p], rs = pl.runes.concat(pl.runeDeck), dd = p === A ? (doms.length ? doms : ['Fury', 'Calm']) : ['Chaos', 'Order', 'Mind'];
    rs.forEach((r, i) => { r.defId = 'rune_' + dd[i % dd.length].toLowerCase(); r.zone = 'runes'; r.exhausted = false; });
    pl.runes = rs; pl.runeDeck = [];
    for (const c of pl.hand.splice(0)) { c.zone = 'deck'; pl.deck.unshift(c); }   // hand slots become fillers / the subject
    fund(s, p);
  }
  // friendly: ready unit, exhausted unit, buffed unit at base; damaged unit at bf0 (A controls bf0); gear
  swapIn(s, A, fillUnit(0), 'base'); swapIn(s, A, fillUnit(1), 'base', { exhausted: true }); swapIn(s, A, fillUnit(2), 'base', { buffed: true });
  swapIn(s, A, fillUnit(3), 'bf0', { damage: 1 }); s.battlefields[0].controller = A;
  if (FILL.gear[0]) swapIn(s, A, FILL.gear[0], 'base');
  // enemy: two units at bf1 (one damaged, B controls), exhausted unit at base, gear
  swapIn(s, B, fillUnit(0), 'bf1'); swapIn(s, B, fillUnit(1), 'bf1', { damage: 1 }); s.battlefields[1].controller = B;
  swapIn(s, B, fillUnit(2), 'base', { exhausted: true }); if (FILL.gear[1]) swapIn(s, B, FILL.gear[1], 'base');
  // hand / trash fillers
  const F = [fillUnit(0), FILL.spell[0] || fillUnit(1), FILL.spell[1] || fillUnit(2)];
  let subj = null;
  if (sub.as === 'hand') subj = swapIn(s, A, def.id, 'hand');
  for (const d of F) { swapIn(s, A, d, 'hand'); swapIn(s, B, d, 'hand'); }
  for (const d of [fillUnit(1), FILL.spell[0] || fillUnit(2), fillUnit(3)]) { swapIn(s, A, d, 'trash'); } swapIn(s, B, fillUnit(0), 'trash'); swapIn(s, B, FILL.spell[0] || fillUnit(1), 'trash');
  if (sub.as === 'legend') { const nl = I.newCard(s, def.id, A, 'legend'); nl.id = s.players[A].legend.id; s.players[A].legend = nl; subj = nl; }
  if (sub.as === 'bf0' || sub.as === 'bf1') { const b = I.getBf(s, sub.as), nc = I.newCard(s, def.id, A, sub.as); nc.id = b.card.id; nc.owner = A; b.card = nc; subj = nc; }
  s.decision = s.decision; I.run(s);
  return { s, A, B, subj: subj && subj.id, scene: true };
}

// ---------------------------------------------------------------- snapshots / diff
const isRune = c => /^rune_/.test(c.defId);
const nm = c => { const d = defs[c.defId]; return (d ? d.name : c.defId) + (c.token ? '(token)' : '') + '#' + c.id.slice(1); };
const zlabel = c => {
  const z = c.zone; const p = (z === 'base' || /^bf/.test(z) || z === 'hidden') ? c.controller : c.owner;
  return z === 'legend' || z === 'championZone' ? 'P' + c.owner + ' ' + z : 'P' + p + ' ' + z;
};
function allCards(s) {
  const out = [];
  for (const pl of s.players) {
    if (pl.legend) out.push(pl.legend); if (pl.championZone) out.push(pl.championZone);
    for (const z of ['hand', 'deck', 'trash', 'banished', 'base']) for (const c of pl[z]) out.push(c);
  }
  for (const b of s.battlefields) { out.push(b.card); for (const c of b.units) out.push(c); for (const c of (b.gear || [])) out.push(c); for (const c of (b.hidden || [])) out.push(c); }
  for (const it of s.chain) if (it.card) out.push(it.card);
  for (const t of s.tasks) if (t.card) out.push(t.card);
  return out;
}
function snap(s) {
  const cards = new Map();
  for (const c of allCards(s)) {
    if (isRune(c)) continue; const d = defs[c.defId], board = c.zone === 'base' || /^bf/.test(c.zone);
    let m = null, kw = '';
    if (board && d && d.type === 'unit') { try { m = E.getMight(s, c); } catch (e) { m = null; } try { kw = I.kwList(s, c).join(','); } catch (e) { kw = ''; } }
    cards.set(c.id, { name: nm(c), z: zlabel(c), m, dmg: c.damage || 0, ex: !!c.exhausted, buf: !!c.buffed, stun: !!c.stunned, kw, att: !!c.attacking, def: !!c.defending, att2: c.attachedTo || null, tok: !!c.token });
  }
  const sc = {};
  s.players.forEach((pl, p) => {
    sc['P' + p + ' points'] = pl.points; sc['P' + p + ' energy'] = pl.pool.energy;
    sc['P' + p + ' power'] = ALL_DOMS.reduce((a, k) => a + (pl.pool.power[k] || 0), 0) + (pl.pool.power.any || 0);
    sc['P' + p + ' runes ready'] = pl.runes.filter(r => !r.exhausted).length + '/' + pl.runes.length;
    sc['P' + p + ' hand'] = pl.hand.length; sc['P' + p + ' deck'] = pl.deck.length; sc['P' + p + ' XP'] = pl.xp || 0;
  });
  s.battlefields.forEach(b => { sc[b.id + ' controller'] = b.controller === null ? '-' : 'P' + b.controller; });
  sc.chain = s.chain.length; sc.showdown = s.showdown ? (s.showdown.bf || s.showdown.bfId || 'on') : '-'; sc.turn = s.turn + ' P' + s.active; sc.winner = s.winner === null ? '-' : 'P' + s.winner;
  return { cards, sc };
}
function diff(a, b) {
  const out = [];
  for (const [id, y] of b.cards) {
    const x = a.cards.get(id);
    if (!x) { out.push('+' + y.name + ' -> ' + y.z); continue; }
    const l = [];
    if (x.z !== y.z) l.push(x.z + ' -> ' + y.z);
    if (x.m !== y.m && y.m !== null && x.m !== null) l.push('might ' + x.m + '->' + y.m);
    if (x.dmg !== y.dmg) l.push('dmg ' + x.dmg + '->' + y.dmg);
    if (x.ex !== y.ex) l.push(y.ex ? 'exhausted' : 'readied');
    if (x.buf !== y.buf) l.push(y.buf ? 'buffed' : 'unbuffed');
    if (x.stun !== y.stun) l.push(y.stun ? 'stunned' : 'unstunned');
    if (x.kw !== y.kw && x.m !== null) { const xs = x.kw.split(',').filter(Boolean), ys = y.kw.split(',').filter(Boolean); const add = ys.filter(k => xs.indexOf(k) < 0), rm = xs.filter(k => ys.indexOf(k) < 0); if (add.length) l.push('+kw ' + add.join('/')); if (rm.length) l.push('-kw ' + rm.join('/')); }
    if (x.att2 !== y.att2) l.push(y.att2 ? 'attached to #' + y.att2.slice(1) : 'detached');
    if (l.length) out.push(y.name + ': ' + l.join(', '));
  }
  for (const [id, x] of a.cards) if (!b.cards.has(id)) out.push('-' + x.name + ' (gone' + (x.tok ? ', token' : '') + ')');
  for (const k in b.sc) if (a.sc[k] !== b.sc[k]) { if (k === 'turn' || k === 'chain') { if (k === 'chain') continue; } out.push(k + ' ' + a.sc[k] + '->' + b.sc[k]); }
  return out;
}

// ---------------------------------------------------------------- driving the engine
function settle(s, mode, o) {   // answers decisions until a main decision (or game over). mode 0: first choice, mode 1: different choice
  o = o || {}; const notes = []; const A = o.A;
  for (let n = 0; n < 120; n++) {
    const d = s.decision; if (!d || s.phase === 'gameover') break;
    if (d.kind === 'main') {
      if (o.oppAuto && d.player !== A) { const r = E.applyAction(s, d.player, { type: 'endTurn' }); if (!r.ok) { notes.push('opp endTurn rejected: ' + r.error); break; } continue; }
      break;
    }
    if (o.stopAt && o.stopAt(s, d)) break;
    const la = E.legalActions(s, d.player); let a;
    switch (d.kind) {
      case 'priority': a = { type: 'pass' }; break;
      case 'pay': a = { type: 'pay', auto: true }; break;
      case 'mulligan': a = { type: 'choose', ids: [] }; break;
      case 'targets': {
        const cand = d.candidates || [], k = Math.min(cand.length, Math.max(d.min || 0, d.max ? 1 : 1));
        const ids = mode ? cand.slice(cand.length - k) : cand.slice(0, k);
        a = { type: 'choose', ids }; notes.push('targets "' + cut(d.prompt, 60) + '" -> ' + ids.map(i => { const c = I.getCard(s, i); return c ? nm(c) : i; }).join(',') + ' [' + cand.length + ' cand]'); break;
      }
      case 'option': { const idx = mode ? Math.min(1, d.options.length - 1) : 0; a = { type: 'option', index: idx }; notes.push('option "' + cut(d.prompt, 50) + '" -> ' + cut(String(d.options[idx]), 30) + ' [' + d.options.length + ']'); break; }
      case 'assign': a = la[0]; notes.push('assign damage'); break;
      default: a = la[0];
    }
    let r = E.applyAction(s, d.player, a);
    if (!r.ok && la.length) { const alt = la.find(x => x.type !== 'concede' && x.type !== 'cancel'); const r2 = alt ? E.applyAction(s, d.player, alt) : r; if (!r2.ok) { notes.push('STUCK ' + d.kind + ': ' + r.error); break; } }
  }
  return notes;
}
const cut = (t, n) => { t = String(t == null ? '' : t).replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const apply = (s, p, a) => { const r = E.applyAction(s, p, a); if (!r.ok) throw Object.assign(new Error('rejected: ' + r.error + ' ' + JSON.stringify(a)), { rejected: true }); };

// ---------------------------------------------------------------- the probe
function probe(def, o) {
  o = o || {};
  const lines = [], problems = [];   // lines: {t, kind}
  const P = (t) => lines.push(t);
  let stepNo = 0, baseline = null;
  const ctx = { A: 0 };
  const BORING = /^(Player \d) (plays .* - paid|moves |draws |passes|scores by holding)|^Showdown at .* (ends|: Player \d (attacks|claims))|^(Player \d) (exhausts|readies) |has priority/;
  const logFrom = (s, n0) => s.log.filter(l => l.n > n0 && l.kind !== 'phase' && (o.verbose || !BORING.test(l.text))).map(l => l.text);
  // one step: clone base, run fn(s) (may return notes), print
  function step(label, base, fn, mode) {
    const s = E.clone(base); const before = snap(s), n0 = s.log.length ? s.log[s.log.length - 1].n : 0; let notes = [], err = null;
    try { const r = fn(s); if (Array.isArray(r)) notes = r; } catch (e) { if (e.rejected) err = e.message; else { problems.push({ step: label, kind: 'throw', msg: e.stack || String(e) }); err = 'THROW ' + (e.message || e); if (o.throwFast) throw e; } }
    let inv = []; try { inv = E.checkInvariants(s).filter(x => !baseline || baseline.indexOf(x) < 0); } catch (e) { problems.push({ step: label, kind: 'throw', msg: 'checkInvariants: ' + (e.stack || e) }); }
    if (inv.length) problems.push({ step: label, kind: 'invariant', msg: inv.join('; ') });
    if (o.quiet) return s;
    const after = snap(s), d = diff(before, after), lg = logFrom(s, n0);
    const sig = d.join('|') + '||' + lg.join('|');
    stepNo++; const head = '[' + stepNo + '] ' + label + (mode ? '  (alt choices)' : '');
    P(head);
    if (err) P('   ! ' + (o.verbose ? err : cut(err, 160)));
    if (notes.length) P('   ? ' + (o.verbose ? notes.join(' ; ') : cut(notes.join(' ; '), 170)));
    if (inv.length) P('   !! INVARIANT: ' + cut(inv.join('; '), 220));
    if (!d.length && !lg.length && !err) P('   (no change)');
    else {
      if (d.length) P('   Δ ' + (o.verbose ? d.join(' ; ') : cut(d.join(' ; '), 200)));
      const maxLog = o.verbose ? 60 : 4; lg.slice(0, maxLog).forEach(t => P('   > ' + (o.verbose ? t : cut(t, 150))));
      if (lg.length > maxLog) P('   > … +' + (lg.length - maxLog) + ' more log lines');
    }
    s.__sig = sig; s.__notes = notes;
    return s;
  }
  // runs mode 0 and (if a choice was made) mode 1; returns the mode-0 end state
  function step2(label, base, fn) {
    const s0 = step(label, base, s => fn(s, 0), 0);
    if (s0.__notes && s0.__notes.length && !o.noAlt) {
      const sig0 = s0.__sig; const s1 = step(label, base, s => fn(s, 1), 1);
      if (!o.quiet && s1.__sig === sig0) { lines.pop(); while (lines.length && !/^\[\d+\]/.test(lines[lines.length - 1])) lines.pop(); lines.pop(); stepNo--; P('    (alt choices: same result)'); }
    }
    return s0;
  }
  const A0 = () => ctx.A;
  const doPlay = a => (s, mode) => { apply(s, ctx.A, a); return settle(s, mode, { A: ctx.A }); };
  const cycle = (s, mode) => { apply(s, ctx.A, { type: 'endTurn' }); return settle(s, mode || 0, { A: ctx.A, oppAuto: true }); };
  const actsFor = (s, id, type) => E.legalActions(s, ctx.A).filter(a => a.type === type && (a.cardId === id || (a.unitIds && a.unitIds.length === 1 && a.unitIds[0] === id)));
  const dest = to => to === undefined ? '' : (to === 'base' ? 'base' : to);
  const aLabel = a => (a.type === 'play' ? 'play' : a.type) + (a.to !== undefined ? ' -> ' + dest(a.to) : '') + (a.bf ? ' @' + a.bf : '') + (a.accelerate ? ' [accelerate]' : '') + (a.extra ? ' [extra]' : '') + (a.alt ? ' [alt cost]' : '') + (a.aura ? ' [aura]' : '') + (a.ability !== undefined ? ' #' + a.ability : '');

  // ---- header
  const info = E.cardInfo(def.id);
  P('== ' + (def.code || '?') + ' ' + def.name + ' (' + def.id + ')  ' + def.type + (def.supertypes && def.supertypes.length ? ' [' + def.supertypes.join('/') + ']' : '') + '  cost ' + (def.energy == null ? '-' : def.energy + 'E') + (def.power ? '+' + def.power + 'P' : '') + (def.might != null ? '  might ' + def.might : '') + '  ' + (def.domains || []).join('/') + (def.tags && def.tags.length ? '  tags ' + def.tags.join('/') : ''));
  P('   keywords: ' + ((info && info.keywords.length) ? info.keywords.join(', ') : '-') + (def.todo ? '   TODO-flag' : ''));
  P('   text: ' + (def.text || '').replace(/\n/g, ' / '));
  if (o.quiet) lines.length = 0;

  const t = def.type;
  if (t === 'rune' || t === 'token') {
    P('   (' + t + ': no probe; tokens/runes are exercised by the cards that create them)');
    return { lines, problems };
  }
  const mk = sub => { const sc = buildScene(def, sub); ctx.A = sc.A; if (!baseline) baseline = E.checkInvariants(sc.s); return sc; };

  if (t === 'unit' || t === 'spell' || t === 'gear') {
    const sc = mk({ as: 'hand' }), base = sc.s, id = sc.subj, A = sc.A;
    const acts = actsFor(base, id, 'play');
    const hides = actsFor(base, id, 'hide');
    if (!acts.length) {
      P('   ! no legal play action in the full test scene (' + (def.keywords && Object.keys(def.keywords).join(',')) + ')');
      problems.push({ step: 'scene', kind: 'unplayable', msg: 'no legal play action in test scene' });
    }
    let primary = null; const pri = acts.find(a => a.to === 'base' && !a.accelerate && !a.extra && !a.alt) || acts[0];
    const cap = o.verbose ? 12 : 4;
    const seen = acts.slice(0, cap); if (!o.verbose && pri && seen.indexOf(pri) < 0) seen[0] = pri;
    for (const a of seen) {
      const s = step2(aLabel(a), base, doPlay(a));
      if (a === pri) primary = s;
    }
    if (acts.length > cap) P('   … ' + (acts.length - cap) + ' more play variants not probed');
    if (!primary && acts.length) primary = step(aLabel(pri), base, doPlay(pri));
    for (const h of hides.slice(0, 2)) {
      const s1 = step('hide @' + h.bf, base, (s) => { apply(s, A, h); return settle(s, 0, { A }); });
      step('  next turn: play from hidden', s1, (s, mode) => { cycle(s); const pl = actsFor(s, id, 'play'); if (!pl.length) throw Object.assign(new Error('rejected: no legal play from hidden'), { rejected: true }); apply(s, A, pl[0]); return settle(s, 0, { A }); });
    }
    if (primary) {
      const live = () => I.getCard(primary, id);
      if (t === 'spell') {
        // spell inside a showdown (as Reaction/Action)
        const mvs = E.legalActions(base, A).filter(a => a.type === 'move' && a.to === 'bf1');
        if (mvs.length) step('play during showdown at bf1 (attacker side)', base, (s, mode) => {
          apply(s, A, mvs[0]);
          for (let i = 0; i < 6 && s.decision && s.phase !== 'gameover'; i++) {
            const pl = E.legalActions(s, s.decision.player).filter(a => a.type === 'play' && a.cardId === id);
            if (pl.length && s.decision.player === A) { apply(s, A, pl[0]); return settle(s, 0, { A }); }
            const r = E.applyAction(s, s.decision.player, { type: 'pass' }); if (!r.ok) break;
          }
          throw Object.assign(new Error('rejected: not playable during the showdown window'), { rejected: true });
        });
        step('next turn cycle (spell after effects)', primary, cycle);
      } else {
        const c0 = live();
        if (t === 'unit') {
          if (!c0 || !(c0.zone === 'base' || /^bf/.test(c0.zone))) P('   ! unit not on the board after the primary play (zone ' + (c0 && c0.zone) + ')');
          else {
            c0.exhausted = false; I.run && 0;
            const ready = E.clone(primary); I.getCard(ready, id).exhausted = false;
            for (const a of E.legalActions(ready, A).filter(x => x.type === 'activate' && x.cardId === id).slice(0, 4)) step2('activate ' + cut(abText(ready, id, a.ability), 50), ready, (s, mode) => { apply(s, A, a); return settle(s, mode, { A }); });
            for (const m of E.legalActions(ready, A).filter(x => x.type === 'move' && x.unitIds.length === 1 && x.unitIds[0] === id)) {
              const hostile = I.getBf(ready, m.to === 'base' ? 'bf0' : m.to).controller !== A && m.to !== 'base';
              step2('move -> ' + m.to + (hostile ? ' (attack into enemy-held bf)' : ''), ready, (s, mode) => { apply(s, A, m); return settle(s, mode, { A }); });
              if (hostile) step2('move -> ' + m.to + ' with +10 might (win combat)', ready, (s, mode) => { I.getCard(s, id).mods.push({ might: 10, until: 'permanent' }); apply(s, A, m); return settle(s, mode, { A }); });
            }
            const empt = E.legalActions(ready, A).find(x => x.type === 'move' && x.unitIds[0] === id && x.to === 'bf1');
            if (empt) step2('conquer: enemy bf1 emptied, then move -> bf1', ready, (s, mode) => { clearBf(s, 'bf1'); apply(s, A, empt); return settle(s, mode, { A }); });
            step('hold: unit at bf0, advance to next own turn', ready, (s, mode) => { relocate(s, I.getCard(s, id), 'bf0'); return cycle(s, mode); });
            step2('defend (enemy moves into bf0)', ready, (s, mode) => {
              relocate(s, I.getCard(s, id), 'bf0'); apply(s, A, { type: 'endTurn' });
              for (let i = 0; i < 30 && s.decision && s.phase !== 'gameover'; i++) {
                const d = s.decision; if (d.kind === 'main' && d.player === A) break;
                if (d.kind === 'main') { const mv = E.legalActions(s, d.player).find(x => x.type === 'move' && x.to === 'bf0'); if (mv) { apply(s, d.player, mv); return settle(s, mode, { A }); } apply(s, d.player, { type: 'endTurn' }); continue; }
                const nn = settle(s, mode, { A, stopAt: (st, dd) => false }); if (nn.length === 0 && s.decision === d) break;
              }
              throw Object.assign(new Error('rejected: enemy could not attack bf0'), { rejected: true });
            });
            step('kill the unit (deathknell)', ready, (s) => { I.killUnit(s, I.getCard(s, id), {}); I.run(s); return settle(s, 0, { A }); });
            step('end own turn + next turn start', ready, cycle);
          }
        } else {   // gear
          const ready = E.clone(primary); const g = I.getCard(ready, id); if (g) g.exhausted = false;
          for (const a of E.legalActions(ready, A).filter(x => x.type === 'activate' && x.cardId === id).slice(0, 4)) step2('activate ' + cut(abText(ready, id, a.ability), 50), ready, (s, mode) => { apply(s, A, a); return settle(s, mode, { A }); });
          step('host unit attacks bf1 (gear in play)', ready, (s) => { const mv = E.legalActions(s, A).find(x => x.type === 'move' && x.to === 'bf1'); if (!mv) throw Object.assign(new Error('rejected: no move to bf1'), { rejected: true }); apply(s, A, mv); return settle(s, 0, { A }); });
          step('kill friendly unit at base', ready, (s) => { const u = s.players[A].base.find(c => defs[c.defId].type === 'unit'); if (u) I.killUnit(s, u, {}); I.run(s); return settle(s, 0, { A }); });
          step('end own turn + next turn start', ready, cycle);
        }
      }
    }
  } else if (t === 'legend' || t === 'battlefield') {
    const bfs = t === 'battlefield' ? ['bf0', 'bf1'] : ['legend'];
    for (const where of bfs) {
      const sc = mk({ as: where }), base = sc.s, A = sc.A, id = sc.subj;
      if (t === 'battlefield') P('   -- scene: subject battlefield is ' + where + (where === 'bf0' ? ' (held by P' + A + ')' : ' (held by enemy)'));
      for (const a of E.legalActions(base, A).filter(x => x.type === 'activate' && x.cardId === id).slice(0, 4)) step2('activate ' + cut(abText(base, id, a.ability), 50), base, (s, mode) => { apply(s, A, a); return settle(s, mode, { A }); });
      const isB0 = where !== 'bf1';
      if (t === 'legend') {
        const unitPlay = E.legalActions(base, A).find(x => x.type === 'play' && x.to === 'base' && defs[I.getCard(base, x.cardId).defId].type === 'unit');
        if (unitPlay) step2('play a unit to base', base, doPlay(unitPlay));
        const spellPlay = E.legalActions(base, A).find(x => x.type === 'play' && defs[I.getCard(base, x.cardId).defId].type === 'spell');
        if (spellPlay) step2('play a spell', base, doPlay(spellPlay));
      }
      const f1 = base.players[A].base.find(c => !c.exhausted && defs[c.defId].type === 'unit');
      const mvF1 = a => E.legalActions(base, A).find(x => x.type === 'move' && x.unitIds[0] === f1.id && x.to === a);
      if (f1 && mvF1('bf1') && (t === 'legend' || !isB0)) {
        step2('attack enemy-held bf1 with a unit', base, (s, mode) => { apply(s, A, mvF1('bf1')); return settle(s, mode, { A }); });
        step2('attack bf1 with +10 might (win + conquer)', base, (s, mode) => { I.getCard(s, f1.id).mods.push({ might: 10, until: 'permanent' }); apply(s, A, mvF1('bf1')); return settle(s, mode, { A }); });
        step2('conquer an emptied bf1', base, (s, mode) => { clearBf(s, 'bf1'); apply(s, A, mvF1('bf1')); return settle(s, mode, { A }); });
      }
      if (t === 'legend' || isB0) {
        step('hold bf0 + start of next own turn', base, cycle);
        step('kill a friendly unit', base, (s) => { const u = s.players[A].base[0]; I.killUnit(s, u, {}); I.run(s); return settle(s, 0, { A }); });
        step2('enemy attacks bf0 (our units defend)', base, (s, mode) => {
          apply(s, A, { type: 'endTurn' });
          for (let i = 0; i < 30 && s.decision && s.phase !== 'gameover'; i++) {
            const d = s.decision; if (d.kind === 'main' && d.player === A) break;
            if (d.kind === 'main') { const mv = E.legalActions(s, d.player).find(x => x.type === 'move' && x.to === 'bf0'); if (mv) { apply(s, d.player, mv); return settle(s, mode, { A }); } apply(s, d.player, { type: 'endTurn' }); continue; }
            const nn = settle(s, mode, { A }); if (!nn.length && s.decision === d) break;
          }
          throw Object.assign(new Error('rejected: enemy could not attack bf0'), { rejected: true });
        });
      }
      if (t === 'legend') { const ex = E.clone(base); void ex; }
    }
  }
  return { lines, problems };
}
function abText(s, id, idx) { try { const c = I.getCard(s, id); const a = I.abilitiesOf(s, c)[idx]; return (a && (a.ab.text || a.text)) || ('ability ' + idx); } catch (e) { return 'ability ' + idx; } }

// ---------------------------------------------------------------- CLI
function findDef(q) {
  if (defs[q]) return defs[q];
  const lq = q.toLowerCase();
  return Object.values(defs).find(d => (d.code || '').toLowerCase() === lq) || Object.values(defs).find(d => d.name.toLowerCase() === lq) || null;
}
const setOf = d => (d.set || '').toLowerCase();
function listDefs(set) { return Object.values(defs).filter(d => !set || setOf(d) === set); }

function runOne(def, o) {
  const t0 = Date.now();
  let res;
  try { res = probe(def, o); }
  catch (e) { res = { lines: o.lines || [], problems: [{ step: 'probe', kind: 'throw', msg: e.stack || String(e) }] }; }
  res.ms = Date.now() - t0; return res;
}

function main() {
  const args = process.argv.slice(2);
  const flag = f => args.indexOf(f) >= 0;
  const val = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
  const set = val('--set'); const verbose = flag('--verbose') || flag('-v');
  if (set && ['rad', 'ven', 'unl', 'sfd', 'ogn', 'ogs'].indexOf(set.toLowerCase()) < 0) { console.error('unknown set ' + set); process.exit(2); }
  if (flag('--list')) { for (const d of listDefs(set && set.toLowerCase())) console.log(d.id + '\t' + (d.code || '-') + '\t' + d.name + '\t' + d.type); return; }
  if (flag('--worker')) {   // internal: --worker id1,id2,... prints one result line per card
    for (const id of val('--worker').split(',')) { console.log('BEGIN ' + id); const r = runOne(defs[id], { quiet: true }); console.log('RESULT ' + JSON.stringify({ id, ms: r.ms, problems: r.problems.filter(p => p.kind !== 'unplayable').map(p => ({ step: p.step, kind: p.kind, msg: cut(p.msg, 600) })), unplayable: r.problems.some(p => p.kind === 'unplayable') })); }
    return;
  }
  if (flag('--all-errors')) return allErrors(set && set.toLowerCase(), val('--out'));
  const q = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--set' && args[i - 1] !== '--out');
  if (!q) { console.error('usage: node tools/cardprobe.js <defId|code> [--verbose] | --set <rad|ven|unl|sfd|ogn|ogs> --list | --all-errors [--set X] [--out file]'); process.exit(2); }
  const def = findDef(q); if (!def) { console.error('unknown card: ' + q); process.exit(2); }
  const res = runOne(def, { verbose, throwFast: false });
  const thr = res.problems.filter(p => p.kind === 'throw');
  let out = res.lines;
  const cap = verbose ? 400 : 60;
  if (out.length > cap) out = out.slice(0, cap - 1).concat(['   … ' + (res.lines.length - cap + 1) + ' more lines (--verbose)']);
  console.log(out.join('\n'));
  const inv = res.problems.filter(p => p.kind === 'invariant');
  if (inv.length) console.log('INVARIANT VIOLATIONS: ' + inv.length + ' step(s)');
  if (thr.length) { console.log('ENGINE THROW:\n' + thr.map(p => 'in step "' + p.step + '": ' + p.msg).join('\n')); process.exitCode = 1; }
  if (verbose) console.log('(' + res.ms + ' ms)');
}

function allErrors(set, outFile) {
  const cp = require('child_process'), fs = require('fs');
  const ids = listDefs(set).filter(d => d.type !== 'rune' && d.type !== 'token').map(d => d.id);
  const results = []; const t0 = Date.now(); let idx = 0, unplay = [];
  function startWorker() {
    if (idx >= ids.length) return finish();
    const batch = ids.slice(idx);
    const ch = cp.spawn(process.execPath, [__filename, '--worker', batch.join(',')], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e9 });
    let buf = '', cur = null, timer = null, done = false;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if (done) return; done = true; ch.kill('SIGKILL'); results.push({ id: cur, problems: [{ step: 'probe', kind: 'hang', msg: 'no progress for 20 s (infinite loop in engine?)' }] }); idx = ids.indexOf(cur) + 1; startWorker(); }, 20000); };
    arm();
    ch.stdout.on('data', chunk => {
      buf += chunk; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const ln = buf.slice(0, i); buf = buf.slice(i + 1); arm();
        if (ln.startsWith('BEGIN ')) cur = ln.slice(6);
        else if (ln.startsWith('RESULT ')) { const r = JSON.parse(ln.slice(7)); results.push(r); if (r.unplayable) unplay.push(r.id); idx = ids.indexOf(r.id) + 1; }
      }
    });
    ch.on('exit', () => { clearTimeout(timer); if (done) return; done = true; if (idx < ids.length && cur && !results.some(r => r.id === cur)) { results.push({ id: cur, problems: [{ step: 'probe', kind: 'throw', msg: 'worker process died' }] }); idx = ids.indexOf(cur) + 1; } startWorker(); });
  }
  function finish() {
    const bad = results.filter(r => r.problems && r.problems.length);
    const L = ['# Probe errors (tools/cardprobe.js --all-errors' + (set ? ' --set ' + set : '') + ')', '', 'Cards probed: ' + ids.length + ', with throw/invariant/hang: ' + bad.length + ', no legal play action in scene: ' + unplay.length + ', total ' + Math.round((Date.now() - t0) / 1000) + ' s (' + Math.round((Date.now() - t0) / ids.length) + ' ms/card)', ''];
    for (const r of bad) {
      const d = defs[r.id]; L.push('## ' + (d.code || '') + ' ' + d.name + ' (`' + r.id + '`, ' + d.type + ')');
      const seenMsg = new Set();
      for (const p of r.problems) { const key = p.kind + p.msg.split('\n').slice(0, 2).join('|'); if (seenMsg.has(key)) continue; seenMsg.add(key); L.push('- ' + p.kind + ' in `' + p.step + '`: ' + (p.kind === 'throw' ? '`' + p.msg.split('\n').slice(0, 3).join(' | ').replace(/`/g, "'") + '`' : p.msg)); }
      L.push('');
    }
    if (unplay.length) { L.push('## Unplayable in the test scene (probably need special conditions)', '', unplay.map(id => '`' + id + '`').join(', '), ''); }
    const txt = L.join('\n');
    if (outFile) fs.writeFileSync(outFile, txt); else console.log(txt);
    console.error('done: ' + bad.length + ' of ' + ids.length + ' cards with problems');
  }
  startWorker();
}

if (require.main === module) {
  try { main(); } catch (e) { console.log(e.stack || String(e)); process.exit(1); }
}
module.exports = { probe, buildScene, snap, diff };
