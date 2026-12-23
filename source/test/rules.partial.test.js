// Rules 359.3.e (partial resolution), 124/359.3.f (source is a new object), 383.4.e (attack/defend only in combat).
// Run: node test/rules.partial.test.js
'use strict';
const U = require('./rules.util'); const { E, I, assert, put } = U;
const RB = require('./load'); const X = I.E, defs = RB.Cards.defs;
let pass = 0, fail = 0;
const test = (n, f) => { try { f(); pass++; } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } };
const ok = r => assert(r.ok, r.error);
function setup() {
  const s = U.newGame(5), A = s.active, B = 1 - A; s.phase = 'main'; s.turn = Math.max(s.turn, 3);
  for (const p of [A, B]) { s.players[p].pool.energy = 14; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 4; }
  return { s, A, B };
}
function hand(s, p, id) { const c = put(s, p, id, 'hand'); I.run(s); return c; }
function cast(s, p, card, ids) {
  const a = E.legalActions(s, p).find(x => x.type === 'play' && x.cardId === card.id); assert(a, 'not playable: ' + card.defId); ok(E.applyAction(s, p, a));
  for (let i = 0; i < 20 && s.decision && (s.decision.kind === 'targets' || s.decision.kind === 'option'); i++) {
    const d = s.decision; if (d.kind === 'option') ok(E.applyAction(s, d.player, { type: 'option', index: 0 }));
    else { const pick = (ids || []).filter(x => d.candidates.indexOf(x) >= 0).slice(0, d.max); ok(E.applyAction(s, d.player, { type: 'choose', ids: pick.length >= d.min ? pick.slice(0, Math.max(d.min, 1)) : d.candidates.slice(0, d.min) })); }
  }
}
function drain(s) { for (let i = 0; i < 60; i++) { const d = s.decision; if (!d || (d.kind === 'main' && !s.chain.length)) return; const la = E.legalActions(s, d.player); ok(E.applyAction(s, d.player, d.kind === 'targets' ? { type: 'choose', ids: d.candidates.slice(0, d.min) } : la.find(x => x.type === 'pass') || la[0])); } throw new Error('not drained'); }
const logged = (s, re) => s.log.some(l => re.test(l.text));
// cast `id` on the targets, then make them illegal before it resolves
function illegalSpell(id, opts) {
  const o = opts || {}; const { s, A, B } = setup(); s.battlefields[0].controller = B;
  const t = put(s, o.own ? A : B, 'mystic_poro', 'bf0'); put(s, B, 'mystic_poro', 'bf0');
  const br = I.newCard(s, 'temporal_breach', B, 'hidden'); br.hiddenAt = 'bf0'; br.hiddenTurn = 0; br.faceDown = true; s.battlefields[0].hidden.push(br);   // keeps the chain open
  const c = hand(s, A, id); const n = s.players[A].hand.length - 1;
  cast(s, A, c, [t.id]); assert(s.chain.length === 1, 'chain ' + s.chain.length); X.banish(s, t); drain(s);
  return { s, A, B, t, drawn: s.players[A].hand.length - n };
}
for (const [id, n] of [['void_seeker', 1], ['stupefy', 1], ['discipline', 1], ['supernova', 2]]) test(id + ' draws with an illegal target', () => {
  const r = illegalSpell(id); assert(r.drawn === n, 'drawn ' + r.drawn); assert(!logged(r.s, /fizzles/), 'fizzle logged');
});
test('shadows_call: Draw 2 is independent', () => { const r = illegalSpell('shadows_call', { own: true }); assert(r.drawn === 2, 'drawn ' + r.drawn); });
test('wages_of_pain: Gold still played', () => { const r = illegalSpell('wages_of_pain'); assert(X.gearOnBoard(r.s).some(g => g.controller === r.A && defs[g.defId].id === 'gold'), 'no gold'); });
test('mirror_image: token without copy', () => { const r = illegalSpell('mirror_image'); assert(r.s.players[r.A].base.some(u => u.defId === 'reflection'), 'no token'); });
for (const id of ['disintegrate', 'hidden_blade', 'sky_splitter']) test(id + ' fully dependent: fizzles', () => {
  const r = illegalSpell(id); assert(r.drawn === 0 && logged(r.s, /fizzles/), 'drawn ' + r.drawn);
});
test('every partial hook survives all targets illegal', () => {
  for (const d of Object.values(defs)) {
    if (d.type !== 'spell' || !d.partial) continue;
    const { s, A, B } = setup(); const c = I.newCard(s, d.id, A, 'chain');
    const task = { t: 'effect', kind: 'spell', defId: d.id, cardId: c.id, card: c, controller: A, choices: { _mode: ['0'] }, step: 0, mem: {}, validated: false, tz: {} };
    s.tasks.push(task); s.decision = null; try { I.run(s); drain(s); } catch (e) { throw new Error(d.id + ': ' + e.message); }
  }
});
test('piercing_light: optional second target still hit when the first is illegal', () => {
  const { s, A, B } = setup(); s.battlefields[0].controller = B;
  const t = put(s, B, 'mystic_poro', 'bf0'), o = put(s, B, 'mystic_poro', 'bf0');
  const c = hand(s, A, 'piercing_light');
  ok(E.applyAction(s, A, E.legalActions(s, A).find(x => x.type === 'play' && x.cardId === c.id)));
  for (let i = 0; i < 6 && s.decision.kind !== 'priority' && s.decision.kind !== 'main'; i++) { const d = s.decision; ok(E.applyAction(s, A, d.kind === 'option' ? { type: 'option', index: 0 } : { type: 'choose', ids: [d.key === 'unit' ? t.id : o.id] })); }
  X.banish(s, t); drain(s);
  assert(o.damage === 2 || o.zone !== 'bf0', 'second target untouched');
});
// --- source left and came back
test('pending trigger: "me" is not the replayed object', () => {
  for (const replay of [false, true]) {
    const { s, A, B } = setup(); s.battlefields[0].controller = B;
    const me = put(s, A, 'yasuo_remorseful', 'bf0'), foe = put(s, B, 'mystic_poro', 'bf0'); foe.mods.push({ might: 20, until: 'permanent' });
    s.pendingTriggers.length = 0;
    I.fire(s, { type: 'attack', player: A, cardId: me.id, bf: 'bf0' }); s.decision = null; I.run(s);
    if (s.decision && s.decision.kind === 'targets') ok(E.applyAction(s, A, { type: 'choose', ids: [foe.id] }));
    assert(s.chain.length === 1, 'chain ' + s.chain.length);
    if (replay) { X.banish(s, me); X.moveCardTo(s, me, 'bf0'); }
    drain(s);
    assert((foe.damage > 0) === !replay, 'replay=' + replay + ' damage ' + foe.damage);
  }
});
// --- combat designation
function moveIn(enemy) {
  const { s, A, B } = setup(); const bf = s.battlefields[0]; bf.controller = enemy ? B : null;
  if (enemy) put(s, B, 'mystic_poro', 'bf0');
  const me = put(s, A, 'vi_peacekeeper', 'base'); me.exhausted = false;
  const a = E.legalActions(s, A).find(x => x.type === 'move' && JSON.stringify(x).includes(me.id) && JSON.stringify(x).includes('bf0')); assert(a, 'no move');
  ok(E.applyAction(s, A, a));
  return { s, A, B, me };
}
const attacks = s => s.chain.filter(i => i.triggerKind === 'attack').length + (s.decision && s.decision.kind === 'targets' ? 1 : 0);
test('empty battlefield: no attacker, no "When I attack"', () => {
  const { s, me } = moveIn(false); assert(s.showdown && !s.showdown.combat, 'no non-combat showdown');
  assert(!me.attacking && attacks(s) === 0, 'attack in a non-combat showdown');
});
test('enemy present: attacks', () => { const { s, me } = moveIn(true); assert(me.attacking && attacks(s) === 1, 'no attack trigger ' + attacks(s)); });
test('enemy arrives: showdown becomes combat, "When I attack" triggers then', () => {
  const { s, B, me } = moveIn(false);
  const foe = put(s, B, 'mystic_poro', 'base'); s.decision = null; X.moveUnit(s, foe, 'bf0'); I.run(s);
  assert(s.showdown && s.showdown.combat, 'no combat'); assert(me.attacking && foe.defending, 'designations');
  assert(attacks(s) === 1, 'attack trigger ' + attacks(s));
});
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
