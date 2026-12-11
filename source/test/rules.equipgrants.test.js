// Equipment-Grants: gedruckte Schluesselwoerter, die Equipment der angelegten Einheit verleiht (def.gives / def.givesHere). Lauf: node test/rules.equipgrants.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U; const IE = I.E;
const tests = []; const test = (name, fn) => tests.push([name, fn]);
function ready(s, p) { s.players[p].pool.energy = 12; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 3; }
function setup() { const s = U.newGame(5); const A = s.active; s.phase = 'main'; return { s, A }; }
const GRANTS = { blade_of_the_exile: ['Ganking'], boots_of_swiftness: ['Ganking'], serrated_dirk: ['Assault 2'], dorans_shield: ['Tank'], cloth_armor: ['Shield 2'], hexdrinker: ['Deflect'], shurelyas_requiem: [] };
for (const id of Object.keys(GRANTS)) test('Equipment grants: ' + id, () => {
  const d = RB.Cards.defs[id]; const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); s.battlefields[0].controller = A;
  const g = U.put(s, A, id, 'base'); ready(s, A); I.run(s);
  const m0 = E.getMight(s, u); assert(IE.attach(s, g, u), 'attach'); I.run(s);
  assert(E.getMight(s, u) === m0 + (d.might || 0), id + ' might bonus ' + d.might);
  const kws = (d.gives || []).concat(d.givesHere || []); assert(kws.length === 1, id + ' has grants');
  const name = kws[0].split(' ')[0]; assert(E.hasKeyword(s, u, name), id + ' effective keyword ' + name);
  if (/ \d+$/.test(kws[0])) assert(E.hasKeyword(s, u, name) === +kws[0].split(' ')[1], id + ' keyword value');
  assert(E.viewFor(s, A).computed[u.id].keywords.some(k => k.indexOf(name) >= 0), id + ' view lists keyword');
  assert(new RegExp('\\[' + name).test(d.text), id + ' text shows [' + name + ']: ' + d.text);
  IE.detach(s, g); assert(!E.hasKeyword(s, u, name) || RB.Cards.defs.mystic_poro.keywords[name], id + ' keyword gone after detach');
});
test('Blade of the Exile: +3 Might and Ganking, unit moves battlefield -> battlefield', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'); s.battlefields[0].controller = A;
  const g = U.put(s, A, 'blade_of_the_exile', 'base'); ready(s, A); I.run(s);
  assert(!E.legalActions(s, A).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf1'), 'no gank before attach');
  const m0 = E.getMight(s, u); assert(IE.attach(s, g, u), 'attach'); I.run(s);
  assert(E.getMight(s, u) === m0 + 3, '+3 might'); assert(E.hasKeyword(s, u, 'Ganking'), 'Ganking');
  assert(E.legalActions(s, A).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf1'), 'move bf0->bf1 legal');
});
test("Shurelya's Requiem: all friendly units at the equipped unit's location get Ganking, others not", () => {
  const { s, A } = setup(); const u = U.put(s, A, 'mystic_poro', 'bf0'), w = U.put(s, A, 'mystic_poro', 'bf0'), x = U.put(s, A, 'mystic_poro', 'bf1'), e = U.put(s, 1 - A, 'mystic_poro', 'bf0');
  const g = U.put(s, A, 'shurelyas_requiem', 'base'); assert(IE.attach(s, g, u), 'attach'); I.run(s);
  assert(E.hasKeyword(s, u, 'Ganking') && E.hasKeyword(s, w, 'Ganking'), 'units here gank');
  assert(!E.hasKeyword(s, x, 'Ganking') && !E.hasKeyword(s, e, 'Ganking'), 'other place / enemy: no Ganking');
});
module.exports = { tests };
if (require.main === module) {
  let fail = 0;
  for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
}
