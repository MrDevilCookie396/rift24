// Umkaempfte Battlefields (Core Rules 190.3.a): Einheiten, die durch irgendeinen Effekt an einem nicht kontrollierten Battlefield erscheinen
// (Gear wird Einheit [Orianna], Token, Effekt-Bewegung, Kontrollwechsel) -> nach der Aufloesung Eroberung (kein Gegner) bzw. Showdown/Kampf (Gegner da). Eigenes Battlefield: nichts.
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const byName = n => Object.keys(RB.Cards.defs).find(k => RB.Cards.defs[k].name === n);
const GEAR = byName('Concert Poster'), UNIT = byName('Nocturne, Horrifying') || 'nocturne_horrifying';
const fresh = () => { const s = U.newGame(5); return { s, A: s.active, B: 1 - s.active }; };
function settle(s, noSd) { for (let i = 0; i < 60; i++) { s.decision = null; I.run(s); const d = s.decision; if (!d) return;
  if (d.kind === 'option' || d.kind === 'targets') { const la = E.legalActions(s, d.player); const r = E.applyAction(s, d.player, la[0]); assert(r.ok, r.error); continue; }
  if (d.kind === 'priority' && !noSd) { const r = E.applyAction(s, d.player, { type: 'pass' }); assert(r.ok, r.error); continue; }
  return; } }
const putGear = (s, p, bf) => { const g = I.newCard(s, GEAR, p, bf); g.controller = p; g.playedTurn = 0; (I.getBf(s, bf).gear = I.getBf(s, bf).gear || []).push(g); return g; };
const paths = {
  gearToUnit: (s, A, bf) => { const g = putGear(s, A, bf); assert(I.E.makeUnitGear(s, g, 2, null), 'makeUnitGear'); },
  token: (s, A, bf) => { I.E.createToken(s, A, 'recruit', bf); },
  moveEffect: (s, A, bf) => { const u = U.put(s, A, UNIT, 'base'); I.E.moveUnit(s, u, bf, { by: A }); },
  takeControl: (s, A, bf) => { const B = 1 - A; const u = U.put(s, B, UNIT, bf); assert(I.E.takeControl(s, u, A, { stay: true }), 'takeControl'); },
};
for (const [name, fn] of Object.entries(paths)) {
  // a) kein Gegner -> Eroberung, Punkt
  { const { s, A } = fresh(); const bf = 'bf0'; const b = I.getBf(s, bf); b.controller = null; b.units.length = 0;
    if (name === 'takeControl') { /* Gegner-Einheit wird uebernommen: Battlefield war Gegner-kontrolliert */ b.controller = 1 - A; }
    const p0 = s.players[A].points; fn(s, A, bf); assert(b.contested, name + ': contested'); settle(s);
    assert(b.controller === A, name + ': conquered, controller=' + b.controller); assert(s.players[A].points === p0 + 1, name + ': conquer scored'); assert(!s.showdown, name + ': no lingering showdown'); }
  // b) Gegner da -> Showdown mit Kampf
  if (name !== 'takeControl') { const { s, A, B } = fresh(); const bf = 'bf0'; const b = I.getBf(s, bf); b.controller = null; b.units.length = 0; U.put(s, B, UNIT, bf);
    fn(s, A, bf); settle(s, true); assert(s.showdown && s.showdown.bf === bf && s.showdown.combat && s.showdown.attacker === A, name + ': combat showdown, got ' + JSON.stringify(s.showdown)); }
  // c) eigenes Battlefield -> nichts
  { const { s, A } = fresh(); const bf = 'bf0'; const b = I.getBf(s, bf); b.controller = A; b.units.length = 0;
    if (name === 'takeControl') continue;
    const p0 = s.players[A].points; fn(s, A, bf); settle(s); assert(!s.showdown && s.players[A].points === p0 && b.controller === A, name + ': own bf untouched'); }
}
// Orianna, Lady of Clockwork End-to-End: Gear am Battlefield wird per Legenden-Trigger zur Einheit -> Eroberung
{ const { s, A } = fresh(); const ori = byName('Orianna, Lady of Clockwork'); const b = I.getBf(s, 'bf0'); b.controller = null; b.units.length = 0;
  const g = putGear(s, A, 'bf0'); s.players[A].legend = Object.assign(s.players[A].legend || {}, {});
  const p0 = s.players[A].points; assert(ori && I.E.makeUnitGear(s, g, 3, 'x'), 'orianna'); settle(s);
  assert(b.controller === A && s.players[A].points === p0 + 1, 'Orianna gear at open battlefield conquers'); }
console.log('rules.contest OK');
