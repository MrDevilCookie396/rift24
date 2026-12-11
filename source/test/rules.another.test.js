// Bug class: "another"/"other friendly ..." conditions and targets must exclude the source card itself.
// For every unit/gear/legend whose text says "another"/"other", place it on bf0 (alone, and with a friendly+enemy filler), fire the usual events
// and verify that no pending decision, chain target or trigger candidate list ever contains the source card. Run: node test/rules.another.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U; const defs = RB.Cards.defs;
const fill = Object.values(defs).find(d => d.type === 'unit' && !d.token && d.code && d.might === 3 && !(d.text || '').trim());
const strip = t => (t || '').replace(/\([^)]*\)/g, '');
const cards = Object.values(defs).filter(d => (d.type === 'unit' || d.type === 'gear') && d.code && /\b(another|other)\b/i.test(strip(d.text)));
const EVENTS = [
  (A, c) => ({ type: 'play', player: A, cardId: c.id, to: c.zone }), (A, c) => ({ type: 'attack', player: A, cardId: c.id, bf: 'bf0' }),
  (A, c) => ({ type: 'defend', player: A, cardId: c.id, bf: 'bf0' }), (A, c) => ({ type: 'conquer', player: A, bf: 'bf0', excess: 5, attack: true }),
  (A, c) => ({ type: 'hold', player: A, bf: 'bf0' }), (A, c) => ({ type: 'move', player: A, cardId: c.id, from: 'base', to: 'bf0' }),
  (A, c) => ({ type: 'beginning', player: A }), (A, c) => ({ type: 'endOfTurn', player: A })];
let bad = [], n = 0, asked = 0;
// Instrument: wrap target candidate functions and askCards of the scanned defs (chain/decisions are resolved automatically, so we observe the candidate lists directly).
let cur = null, hit = null;
const note = (where, list) => { asked++; if (cur && list && list.indexOf(cur.id) >= 0 && !hit) hit = where; };
const wrapTargets = (arr, tag) => { for (const t of arr || []) if (t && typeof t.cand === 'function' && !t._w) { const f = t.cand; t._w = 1; t.cand = function (c) { const r = f.apply(this, arguments); if (c && c.cardId === (cur && cur.id)) note(tag + ' target ' + (t.key || ''), r); return r; }; } };
const wrapSteps = (arr, tag) => { if (!arr) return; for (let i = 0; i < arr.length; i++) { const f = arr[i]; if (typeof f !== 'function' || f._w) continue; const g = function (c) { if (c && c.askCards && !c._w) { const o = c.askCards; c._w = 1; c.askCards = spec => { if (c.cardId === (cur && cur.id)) note(tag + ' askCards ' + (spec.key || ''), spec.candidates); return o(spec); }; } return f.apply(this, arguments); }; g._w = 1; arr[i] = g; } };
for (const d of cards) {
  wrapTargets(d.targets, 'play'); wrapSteps(d.steps, 'play');
  for (const t of d.triggers || []) { wrapTargets(t.targets, t.on); wrapSteps(t.steps, t.on); }
  for (const a of d.activated || []) { wrapTargets(a.targets, 'activated'); wrapSteps(a.steps, 'activated'); }
}
for (const d of cards) for (const fillers of [0, 1]) for (let ei = 0; ei < EVENTS.length; ei++) {
  let s; try {
    s = U.newGame(5); const A = s.active; s.phase = 'main'; s.decision = null;
    I.getBf(s, 'bf0').controller = A;
    const c = U.put(s, A, d.id, d.type === 'gear' ? 'base' : 'bf0'); c.playedTurn = 0; cur = c; hit = null;
    if (fillers) { U.put(s, A, fill.id, 'bf0'); U.put(s, 1 - A, fill.id, 'bf0'); }
    s.players[A].hand.length = Math.min(s.players[A].hand.length, 3);
    I.fire(s, EVENTS[ei](A, c)); n++;
    for (let g = 0; g < 12; g++) {
      I.run(s); const dd = s.decision; if (!dd || dd.kind === 'main') break;
      if (dd.kind === 'targets' && dd.forCard === c.id) note('decision ' + dd.prompt, dd.candidates);
      const la = E.legalActions(s, dd.player); const r = E.applyAction(s, dd.player, la.find(a => a.type === 'pass') || la[0]); if (!r.ok) break;
    }
  } catch (e) { /* unplayable setup: other tests cover errors */ }
  if (hit) bad.push(d.id + ' ' + d.name + ' event#' + ei + ' fillers=' + fillers + ': ' + hit + ' lists the source card itself');
}
console.log('another-scan: ' + cards.length + ' cards, ' + n + ' event runs, ' + asked + ' candidate lists inspected, ' + bad.length + ' hits');
assert(asked > 20, 'scan too shallow: only ' + asked + ' candidate lists');
if (bad.length) { console.log([...new Set(bad)].join('\n')); process.exit(1); }
console.log('OK');
