// Rule 124 / 359.3.e: a target that changes zones to or from a Non-Board Zone is a new object -> illegal on resolution.
// Run: node test/rules.newobject.test.js
'use strict';
const U = require('./rules.util'); const { E, I, assert, put } = U;
const X = I.E;
const fund = (s, p) => { s.players[p].pool.energy = 14; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 4; };
let pass = 0, fail = 0;
const test = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } };
// A = turn player (casts first), B = responder who owns the unit at bf0
function setup(unitDef) {
  const s = U.newGame(5), A = s.active, B = 1 - A; s.phase = 'main'; s.turn = Math.max(s.turn, 3); fund(s, A); fund(s, B);
  s.battlefields[0].controller = B;
  const t = put(s, B, unitDef, 'bf0'); put(s, B, 'mystic_poro', 'bf0');
  return { s, A, B, t };
}
const ok = r => assert(r.ok, r.error);
function cast(s, p, card, targetId) {
  const a = E.legalActions(s, p).find(x => x.type === 'play' && x.cardId === card.id); assert(a, 'not playable: ' + card.defId);
  ok(E.applyAction(s, p, a));
  for (let i = 0; i < 20 && s.decision && s.decision.kind !== 'priority' && s.decision.kind !== 'main'; i++) {
    const d = s.decision; ok(E.applyAction(s, d.player, d.kind === 'targets' ? { type: 'choose', ids: [d.candidates.indexOf(targetId) >= 0 ? targetId : d.candidates[0]] } : E.legalActions(s, d.player)[0]));
  }
}
function drain(s) { for (let i = 0; i < 60; i++) { const d = s.decision; if (!d || (d.kind === 'main' && !s.chain.length)) return; const la = E.legalActions(s, d.player); ok(E.applyAction(s, d.player, la.find(x => x.type === 'pass') || la[0])); } throw new Error('not drained'); }
function hand(s, p, id) { const c = put(s, p, id, 'hand'); I.run(s); return c; }
function toResponder(s, B) { for (let i = 0; i < 5 && s.decision && s.decision.player !== B; i++) ok(E.applyAction(s, s.decision.player, { type: 'pass' })); assert(s.decision && s.decision.player === B, 'no priority for responder'); }
const fizzled = s => s.events.some(e => e.type === 'fizzle' && e.cardName === 'Gust') && s.log.some(l => /Gust fizzles/.test(l.text));

for (const unit of ['teemo_strategist', 'teemo_scout']) {
  test('Gust vs hidden Temporal Breach, ' + unit, () => {
    const { s, A, B, t } = setup(unit);
    const gust = hand(s, A, 'gust');
    const br = I.newCard(s, 'temporal_breach', B, 'hidden'); br.hiddenAt = 'bf0'; br.hiddenTurn = 0; br.faceDown = true; s.battlefields[0].hidden.push(br);
    cast(s, A, gust, t.id); toResponder(s, B); cast(s, B, br, t.id);
    const view = JSON.parse(JSON.stringify(s)); drain(s);
    assert(I.getCard(s, t.id).zone === 'bf0', 'Teemo zone ' + I.getCard(s, t.id).zone);
    assert(fizzled(s), 'Gust did not fizzle');
    const at = re => s.log.findIndex(l => re.test(l.text)); assert(at(/Temporal Breach resolves/) >= 0 && at(/Temporal Breach resolves/) < at(/Gust resolves/), 'order');
    if (unit === 'teemo_scout') assert(E.getMight(s, I.getCard(s, t.id)) === 4, 'play trigger again');
    drain(view); assert(JSON.stringify(view.battlefields) === JSON.stringify(s.battlefields), 'determinism after JSON roundtrip');
  });
}
// Generic sweep: what happens to the target while Gust (at a battlefield) / En Garde-like (any unit) waits on the chain
const CASES = [
  ['banished and replayed', (s, c) => { X.banish(s, c); X.moveCardTo(s, c, 'bf0'); }, true],
  ['returned to hand and replayed', (s, c) => { X.returnToHand(s, c); X.moveCardTo(s, c, 'bf0'); }, true],
  ['killed and returned from trash', (s, c) => { X.moveCardTo(s, c, 'trash'); X.moveCardTo(s, c, 'bf0'); }, true],
  ['recycled and replayed', (s, c) => { X.recycleCard(s, c); X.moveCardTo(s, c, 'bf0'); }, true],
  ['moved to the other battlefield', (s, c) => { X.moveUnit(s, c, 'bf1'); }, false],
  ['moved away and back', (s, c) => { X.moveUnit(s, c, 'bf1'); X.moveUnit(s, c, 'bf0'); }, false],
  ['recalled to base and moved back', (s, c) => { X.recall(s, c); X.moveUnit(s, c, 'bf0'); }, false],
  ['recalled to base (requirement "at a battlefield" no longer met)', (s, c) => { X.recall(s, c); }, true],
];
for (const [name, change, illegal] of CASES) test('target ' + name, () => {
  const { s, A, t } = setup('teemo_strategist');
  const br = I.newCard(s, 'temporal_breach', 1 - A, 'hidden'); br.hiddenAt = 'bf0'; br.hiddenTurn = 0; br.faceDown = true; s.battlefields[0].hidden.push(br);   // keeps the chain open
  const gust = hand(s, A, 'gust'); cast(s, A, gust, t.id); assert(s.chain.length === 1, 'chain ' + s.chain.length);
  change(s, I.getCard(s, t.id)); drain(s);
  assert(fizzled(s) === illegal, 'fizzled=' + fizzled(s));
  assert((I.getCard(s, t.id).zone === 'hand') === !illegal, 'zone ' + I.getCard(s, t.id).zone);
});
test('delayed effect does not follow the new object', () => {
  const { s, B, t } = setup('teemo_strategist');
  X.addDelayed(s, { at: 'endOfTurn', turn: s.turn, player: B, kind: 'empower', unitId: t.id });
  assert(s.delayed[0].tz[t.id] === 0, 'stamp'); X.banish(s, t); X.moveCardTo(s, t, 'bf0'); assert(t.zc !== 0 && t.zc > 0, 'generation');
});
// Combat designation (rules 383.4.e/f, 464.2.c.3.a): late arrivals become attacker/defender in the next Cleanup and trigger once per combat.
function combat(teemoAt) {
  const s = U.newGame(5), A = s.active, B = 1 - A; s.phase = 'main'; s.turn = Math.max(s.turn, 3); fund(s, A); fund(s, B);
  s.battlefields[0].controller = B; s.battlefields[0].card.defId = 'bf_grove';
  put(s, B, 'mystic_poro', 'bf0'); const teemo = put(s, B, 'teemo_strategist', teemoAt); const atk = put(s, A, 'mystic_poro', 'base');
  const tt = I.newCard(s, 'tideturner', B, 'hidden'); tt.hiddenAt = 'bf0'; tt.hiddenTurn = 0; tt.faceDown = true; s.battlefields[0].hidden.push(tt); I.run(s);
  return { s, A, B, teemo, atk, tt };
}
const defends = s => s.log.filter(l => /Ability of Teemo, Strategist .* goes on the chain/.test(l.text)).length;
const move = (g, ids) => ok(E.applyAction(g.s, g.A, { type: 'move', unitIds: ids, to: 'bf0' }));
test('Teemo already at the battlefield when combat starts: defends, triggers once', () => {
  const g = combat('bf0'); move(g, [g.atk.id]); assert(defends(g.s) === 1, 'triggers ' + defends(g.s));
});
test('Tideturner brings Teemo into a running combat: Teemo is a defender and triggers', () => {
  const g = combat('base'), s = g.s; move(g, [g.atk.id]); assert(defends(s) === 0, 'too early'); toResponder(s, g.B);
  const a = E.legalActions(s, g.B).find(x => x.type === 'play' && x.cardId === g.tt.id); assert(a, 'Tideturner playable'); ok(E.applyAction(s, g.B, a));
  for (let i = 0; i < 40 && s.decision && !defends(s); i++) { const d = s.decision; const la = E.legalActions(s, d.player); ok(E.applyAction(s, d.player, d.kind === 'targets' ? { type: 'choose', ids: [d.candidates.indexOf(g.teemo.id) >= 0 ? g.teemo.id : d.candidates[0]] } : la.find(x => x.type === 'pass') || la[0])); }
  assert(defends(s) === 1, 'no defend trigger'); assert(I.getCard(s, g.teemo.id).zone === 'bf0', 'not swapped');
});
test('arrival is designated once; leaving removes it; coming back does not retrigger; a replayed (new) object does', () => {
  const g = combat('base'), s = g.s; move(g, [g.atk.id]);
  const t = () => I.getCard(s, g.teemo.id);
  const settle = () => { I.cleanup(s); };
  X.moveUnit(s, t(), 'bf0', { effect: true }); settle();
  const pend = () => s.pendingTriggers.filter(p => p.srcId === g.teemo.id).length;
  assert(t().defending && pend() === 1, 'defender ' + t().defending + ' ' + pend());
  X.moveUnit(s, t(), 'base', { effect: true }); settle(); assert(!t().defending, 'designation kept');
  X.moveUnit(s, t(), 'bf0', { effect: true }); settle(); assert(t().defending && pend() === 1, 'retriggered ' + pend());
  X.banish(s, t()); X.moveCardTo(s, t(), 'bf0'); settle(); assert(t().defending && pend() === 2, 'new object ' + pend());
});
test('joining as attacker gives no defend trigger', () => {
  const g = combat('base'), s = g.s; move(g, [g.atk.id]);
  const a = put(s, g.A, 'teemo_strategist', 'bf0'); I.cleanup(s); assert(a.attacking && !a.defending, 'attacker'); assert(!s.pendingTriggers.some(p => p.srcId === a.id), 'triggered');
});
console.log('rules.newobject: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
