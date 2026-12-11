// Unit-Gear: Doppeltyp-Karten (Patched Porobot = Unit - Gear) und Orianna-Unit-Gear zaehlen als Gear (Kosten, Zaehlungen, Ziele) UND als Einheit (Kampf, Umkaempfung).
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const defs = RB.Cards.defs, byName = n => Object.keys(defs).find(k => defs[k].name === n);
const fresh = () => { const s = U.newGame(5); return { s, A: s.active, B: 1 - s.active }; };
const PORO = byName('Patched Porobot'), GEARDEF = byName('Concert Poster'), FORGE = byName("Ornn's Forge"), MARVEL = byName('Orianna, Mechanical Marvel'), RIG = byName('Assembly Rig');
const costE = (s, p, c) => I.costOf(s, p, c, false).energy;
const putBfGear = (s, p, bf, d) => { const g = I.newCard(s, d, p, bf); g.controller = p; g.playedTurn = 0; (I.getBf(s, bf).gear = I.getBf(s, bf).gear || []).push(g); return g; };
assert(defs[PORO].alsoGear && defs[PORO].type === 'unit', 'Porobot dual-typed');
// 1) Ornn's Forge: erstes nicht-Token-Gear pro Zug -1; Porobot zaehlt
{ const { s, A } = fresh(); const bf = I.getBf(s, 'bf0'); bf.controller = A; I.E.replaceBattlefield(s, 'bf0', FORGE);
  const por = U.put(s, A, PORO, 'hand'), gear = U.put(s, A, RIG, 'hand');
  const base = defs[PORO].energy; assert(costE(s, A, por) === Math.max(0, base - 1), 'Forge discounts Porobot: ' + costE(s, A, por));
  s.players[A].playedBy.gear = 1; assert(costE(s, A, por) === base, 'no discount after first gear played'); s.players[A].playedBy.gear = 0;
  assert(costE(s, A, gear) < defs[RIG].energy || defs[RIG].energy === 0, 'plain gear discounted too'); }
// 2) Porobot zaehlt als Gear fuer "3 or more other gear" und fuer gearOnBoard / Ziele
{ const { s, A, B } = fresh(); const p1 = U.put(s, A, PORO, 'base'); const p2 = U.put(s, B, PORO, 'bf0');
  const ids = I.E.gearOnBoard(s).map(g => g.id); assert(ids.indexOf(p1.id) >= 0 && ids.indexOf(p2.id) >= 0, 'dual units appear in gearOnBoard');
  assert(I.E.permanents(s).filter(x => x.id === p1.id).length === 1, 'permanents: counted once');
  assert(E.viewFor(s, A).computed[p1.id].might >= 0, 'still has unit computed data');
  // gear-removal: kill via engine on a dual unit works
  I.E.kill(s, p2); assert(p2.zone !== 'bf0', 'dual unit gear can be killed as gear target'); }
// 3) Orianna Marvel: -1 Energie auf Gear (auch Porobot), einmal pro Zug
{ const { s, A } = fresh(); U.put(s, A, MARVEL, 'bf1'); const g = U.put(s, A, GEARDEF, 'hand'), por = U.put(s, A, PORO, 'hand');
  const e0 = defs[GEARDEF].energy; assert(costE(s, A, g) === Math.max(0, e0 - 1), 'Marvel discounts gear'); assert(costE(s, A, por) === Math.max(0, defs[PORO].energy - 1), 'Marvel discounts Porobot'); }
// 4) Unit-Gears kaempfen / umkaempfen als Einheiten: Porobot als Einheit zaehlt fuer Kampf, Orianna-Unit-Gear ebenfalls
{ const { s, A, B } = fresh(); const b = I.getBf(s, 'bf0'); b.controller = null; b.units.length = 0; U.put(s, B, 'nocturne_horrifying', 'bf0');
  const por = U.put(s, A, PORO, 'base'); I.E.moveUnit(s, por, 'bf0', { by: A }); s.decision = null; I.run(s);
  assert(s.showdown && s.showdown.combat && por.attacking, 'Porobot contests as a unit (combat)'); assert(I.E.getMight(s, por) === defs[PORO].might, 'Porobot has might'); }
// 5) Orianna-Unit-Gear (echtes Gear) ist weiterhin Gear UND Einheit; Porobot kann nicht von Orianna gewaehlt werden
{ const { s, A } = fresh(); const g = putBfGear(s, A, 'bf0', GEARDEF); I.getBf(s, 'bf0').controller = A; assert(I.E.makeUnitGear(s, g, 2, 'x'), 'makeUnitGear');
  assert(I.E.gearOnBoard(s).indexOf(g) >= 0 && I.E.unitsOnBoard(s).indexOf(g) >= 0, 'unit gear is both');
  const por = U.put(s, A, PORO, 'base'); assert(!I.E.makeUnitGear(s, por, 2, 'x') && !por.unitGear, 'dual unit is not turned into a unit gear again'); }
console.log('rules.unitgear OK');
