// RULES3: Hide aus der Champion Zone, verliehene Schluesselwoerter, Trigger-Reihenfolge. Lauf: node test/rules.rules3.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const fs = require('fs'), path = require('path');
const tests = []; const test = (name, fn) => tests.push([name, fn]);
const IE = I.E;
function ready(s, p) { s.players[p].pool.energy = 12; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 3; }
function setup(seed) { const s = U.newGame(seed || 5); const A = s.active; s.phase = 'main'; return { s, A, B: 1 - A }; }

// ---- 1. Hide aus der Champion Zone
test('Hidden champion can be hidden from the Champion Zone (cost, timing, play for free later as Reaction)', () => {
  const { s, A } = setup(); const pl = s.players[A];
  U.put(s, A, 'mystic_poro', 'bf0'); s.battlefields[0].controller = A;
  const ev = I.newCard(s, 'evelynn_entrancing', A, 'championZone'); ev.controller = A; ev.chosen = true; pl.championZone = ev;
  ready(s, A); I.run(s);
  const hide = E.legalActions(s, A).find(a => a.type === 'hide' && a.cardId === ev.id && a.bf === 'bf0');
  assert(hide, 'hide from champion zone is legal');
  const before = pl.pool.energy + Object.values(pl.pool.power).reduce((a, b) => a + b, 0) + pl.runes.filter(r => !r.exhausted).length;
  const r = U.act(s, A, hide); assert(r.ok, 'hide: ' + r.error);
  assert(ev.zone === 'hidden' && ev.hiddenAt === 'bf0' && pl.championZone === null, 'card is hidden, champion zone empty');
  assert(!E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === ev.id), 'not playable the same turn');
  const v = E.viewFor(s, A); assert(v.battlefields[0].hidden.some(h => h.id === ev.id), 'view shows my hidden card');
  s.turn += 1; I.run(s); s.active = A; s.phase = 'main'; s.decision = null; I.run(s);
  assert(E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === ev.id), 'playable later from hidden');
});
test('Cannot hide the champion without control of a battlefield / when not Hidden', () => {
  const { s, A } = setup(); const pl = s.players[A];
  const c = I.newCard(s, 'vi_peacekeeper', A, 'championZone'); c.controller = A; pl.championZone = c; s.battlefields[0].controller = A; ready(s, A); I.run(s);
  assert(!E.legalActions(s, A).some(a => a.type === 'hide' && a.cardId === c.id), 'no [Hidden], no hide');
});

// ---- 2. Verliehene Schluesselwoerter
test('Boots of Swiftness grants Ganking (battlefield -> battlefield move)', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); s.battlefields[0].controller = A;
  const g = U.put(s, A, 'boots_of_swiftness', 'base'); ready(s, A); I.run(s);
  assert(!E.legalActions(s, A).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf1'), 'no gank without boots');
  assert(IE.attach(s, g, u), 'attach'); I.run(s);
  assert(E.hasKeyword(s, u, 'Ganking'), 'has Ganking');
  assert(E.legalActions(s, A).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf1'), 'move bf0->bf1 legal');
  assert(E.viewFor(s, A).computed[u.id].keywords.some(k => /Ganking/.test(k)), 'view lists Ganking');
});
function grant(s, c, kw) { IE.addMod(c, { keywords: [kw], until: 'endOfTurn' }); }
test('Granted Ganking via effect', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); s.battlefields[0].controller = A; grant(s, u, 'Ganking'); ready(s, A); I.run(s);
  assert(E.legalActions(s, A).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf1'), 'gank');
});
test('Granted Tank / Backline change damage assignment tier', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'), w = U.put(s, A, 'mystic_poro', 'bf0');
  assert(I.tierOf(s, u) === 1, 'default tier 1'); grant(s, u, 'Tank'); assert(I.tierOf(s, u) === 0, 'Tank tier 0'); grant(s, w, 'Backline'); assert(I.tierOf(s, w) === 2, 'Backline tier 2');
});
test('Granted Assault / Shield add Might in combat', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); const base = E.getMight(s, u);
  s.showdown = { combat: true, bf: 'bf0', stage: 'damage' }; u.attacking = true; grant(s, u, 'Assault 2'); assert(E.getMight(s, u) === base + 2, 'Assault 2 -> ' + E.getMight(s, u));
  u.attacking = false; u.defending = true; u.mods.length = 0; grant(s, u, 'Shield 3'); assert(E.getMight(s, u) === base + 3, 'Shield 3 -> ' + E.getMight(s, u));
});
test('Granted Deflect is counted', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); grant(s, u, 'Deflect'); assert(E.hasKeyword(s, u, 'Deflect'), 'Deflect'); assert(I.kwValue(s, u, 'Deflect') === true || I.kwValue(s, u, 'Deflect') >= 1, 'value');
});
test('Granted Accelerate offers the accelerate variant from hand', () => {
  const { s, A } = setup(); const c = U.put(s, A, 'pouty_poro', 'hand'); ready(s, A); I.run(s);
  assert(!E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id && a.accelerate), 'no accelerate before');
  grant(s, c, 'Accelerate');
  assert(E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id && a.accelerate), 'accelerate after grant');
});
test('Granted Hidden: a hand card can be hidden', () => {
  const { s, A } = setup(); const c = U.put(s, A, 'pouty_poro', 'hand'); s.battlefields[0].controller = A; ready(s, A); I.run(s);
  assert(!E.legalActions(s, A).some(a => a.type === 'hide' && a.cardId === c.id), 'not before'); grant(s, c, 'Hidden');
  assert(E.legalActions(s, A).some(a => a.type === 'hide' && a.cardId === c.id), 'hide after grant');
});
test('Granted Hunt / Vision / Temporary / Disarm are seen by kwValue', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'pouty_poro', 'bf0');
  for (const k of ['Hunt', 'Vision', 'Temporary', 'Disarm', 'Ambush', 'Backline', 'Tank', 'Ganking', 'Shield', 'Assault', 'Reaction', 'Action', 'QuickDraw']) { u.mods.length = 0; assert(!I.kwValue(s, u, k) || k === 'Deflect', k + ' absent'); grant(s, u, k); assert(I.kwValue(s, u, k), k + ' present'); }
});
test('Granted Ambush lets a hand unit be played as Reaction to a battlefield with own units', () => {
  const { s, A, B } = setup(); const mover = U.put(s, A, 'mystic_poro', 'base'); U.put(s, B, 'pouty_poro', 'bf0'); s.battlefields[0].controller = B;
  const c = U.put(s, A, 'pouty_poro', 'hand'); ready(s, A); I.run(s);
  assert(U.act(s, A, { type: 'move', unitIds: [mover.id], to: 'bf0' }).ok, 'move');
  U.drain(s, (d, la) => la.find(a => a.type === 'pass'));
  if (s.decision && s.decision.player !== A && s.showdown && s.decision.player === B) U.act(s, B, { type: 'pass' });
  assert(s.showdown && s.decision && s.decision.player === A, 'A has showdown priority');
  assert(!E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id), 'not without ambush');
  grant(s, c, 'Ambush');
  assert(E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id && a.to === 'bf0'), 'ambush play after grant');
});
test('Lint: engine never reads printed keywords of rule-relevant keywords', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8').split('\n'); const bad = [];
  const re = /(keywords|\bkw)\.(Ganking|Tank|Assault|Shield|Deflect|Accelerate|Backline|Hunt|Ambush|Hidden|Reaction|Action|QuickDraw|Temporary|Vision|Disarm|Legion|Repeat)\b/;
  src.forEach((l, i) => { if (re.test(l) && !/\/\/ printed-ok/.test(l)) bad.push((i + 1) + ': ' + l.trim().slice(0, 100)); });
  assert(!bad.length, 'printed keyword reads:\n' + bad.join('\n'));
});

// ---- 3. Trigger-Reihenfolge
const DIFF = ['kaisa_survivor', 'kaisa_evolutionary', 'vayne_hunter'];
function twoTriggers(n, o) {
  o = o || {};
  const { s, A, B } = setup();

  if (!o.noConfirm) s.confirm = [true, true];
  const us = []; for (let i = 0; i < n; i++) us.push(U.put(s, A, o.same ? 'kaisa_survivor' : DIFF[i % 3], 'base'));
  for (const u of us) s.pendingTriggers.push({ srcId: u.id, defId: u.defId, idx: 0, controller: A, ev: { type: 'conquer', player: A, bf: 'bf0' }, text: 'I conquer: Draw 1.' });
  s.decision = null; I.run(s); return { s, A, B, us };
}
test('Default order unchanged; reorderable exposed for the owner', () => {
  const { s, A, B, us } = twoTriggers(2);
  assert(s.chain.length === 2 && s.chain[0].cardId === us[0].id && s.chain[1].cardId === us[1].id, 'default: first placed at the bottom');
  const v = E.viewFor(s, A); assert(v.reorderable && v.reorderable.player === A && v.reorderable.ids.length === 2, 'view.reorderable ' + JSON.stringify(v.reorderable));
  assert(v.reorderable.ids[0] === s.chain[1].id, 'ids are in resolution order (top first)');
  const la = E.legalActions(s, A).concat(E.legalActions(s, B)).filter(a => a.type === 'reorder'); assert(la.length >= 1, 'reorder legal for someone');
  assert(!E.legalActions(s, B).some(a => a.type === 'reorder'), 'not for the opponent');
});
test('Reorder changes resolution order, JSON/undo safe', () => {
  const { s, A, us } = twoTriggers(3);
  const ids = E.viewFor(s, A).reorderable.ids.slice(); const want = [ids[2], ids[0], ids[1]];
  const r = U.act(s, A, { type: 'reorder', order: want }); assert(r.ok, 'reorder: ' + r.error);
  const top = s.chain.slice().reverse().map(c => c.id); assert(JSON.stringify(top) === JSON.stringify(want), 'new order ' + top + ' vs ' + want);
  JSON.stringify(s); const c2 = E.clone(s); assert(c2.chain.map(c => c.id).join() === s.chain.map(c => c.id).join(), 'clone keeps order');
  const bad = U.act(s, A, { type: 'reorder', order: [ids[0], ids[0], ids[1]] }); assert(!bad.ok, 'invalid permutation rejected');
  const bad2 = U.act(s, A, { type: 'reorder', order: ids.slice(0, 2) }); assert(!bad2.ok, 'incomplete rejected');
  if (E.canUndo(s, A)) { assert(U.act(s, A, { type: 'undo' }).ok, 'undo'); assert(s.chain.slice().reverse().map(c => c.id).join() === ids.join(), 'undo restores order'); }
});
test('Reorder also possible when the owner does not hold priority (out of turn)', () => {
  const { s, A, B } = twoTriggers(2); const ids = E.viewFor(s, A).reorderable.ids.slice();
  assert(s.decision.player === B || s.decision.player === A, 'someone decides');
  const r = U.act(s, A, { type: 'reorder', order: ids.slice().reverse() }); assert(r.ok, 'reorder ' + r.error);
});
test('Not reorderable after the group started resolving, or by the opponent', () => {
  const { s, A, B } = twoTriggers(2); const ids = E.viewFor(s, A).reorderable.ids.slice();
  assert(!U.act(s, B, { type: 'reorder', order: ids.slice().reverse() }).ok, 'opponent cannot reorder');
  U.act(s, s.decision.player, { type: 'pass' }); if (s.decision) U.act(s, s.decision.player, { type: 'pass' });   // oberstes Element loest sich auf
  if (s.chain.length) { assert(!E.viewFor(s, A).reorderable, 'no reorderable once resolving started'); assert(!E.legalActions(s, s.decision.player).some(a => a.type === 'reorder'), 'no reorder action'); }
});
test('Single trigger: nothing to reorder', () => {
  const { s, A } = twoTriggers(1); assert(!E.viewFor(s, A).reorderable, 'none');
});
test('Auto-pass does not skip the owner of a reorderable group (no confirm setting)', () => {
  const { s, A, B } = twoTriggers(2, { noConfirm: true });
  assert(s.chain.length === 2 && s.decision, 'chain still unresolved, someone decides');
  const owner = [A, B].find(q => E.legalActions(s, q).some(a => a.type === 'reorder')); assert(owner === A, 'owner can reorder');
  if (s.decision.player !== A) { U.act(s, s.decision.player, { type: 'pass' }); }
  assert(s.decision && s.decision.player === A && s.decision.kind === 'priority', 'owner gets a priority decision');
  assert(E.legalActions(s, A).some(a => a.type === 'reorder') && E.legalActions(s, A).some(a => a.type === 'pass'), 'reorder + pass offered');
  assert(E.viewFor(s, A).reorderable && E.viewFor(s, A).reorderable.player === A, 'view.reorderable');
});
test('Identical copies: auto-pass as before (no window)', () => {
  const { s } = twoTriggers(2, { noConfirm: true, same: true });
  assert(s.chain.length < 2 || !s.decision || s.decision.kind !== 'priority', 'no reorder window for identical copies, chain=' + s.chain.length);
});
module.exports = { tests };
if (require.main === module) {
  let fail = 0;
  for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
}
