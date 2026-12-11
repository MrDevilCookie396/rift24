// Test-Helfer fuer Regeln-Tests: Spiel aufbauen, Karten direkt platzieren.
const fs = require('fs'), path = require('path'); const RB = require('./load'); const E = RB.Engine, I = E._;
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m); }
function newGame(seed, d0, d1) {
  // Feste Fixture-Decks (Stuttgart-Riven/Kennen-Listen, test/fixtures-decks.json), unabhaengig von den aktuellen Preset-Decks (Meta-Update aendert Battlefields/Zugreihenfolge sonst Testergebnisse)
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures-decks.json'), 'utf8'));
  const s = E.createGame({ seed: seed || 1, quickStart: true, players: [d0 ? { deckId: d0 } : { deck: fx[0] }, d1 ? { deckId: d1 } : { deck: fx[1] }] });
  while (s.phase === 'mulligan') { const r = E.applyAction(s, s.decision.player, { type: 'choose', ids: [] }); assert(r.ok, 'mulligan ' + r.error); }
  return s;
}
// Karte direkt in eine Zone legen ('base' | 'bf0' | 'bf1' | 'hand' | 'trash' ...)
function put(s, p, defId, zone, o) {
  o = o || {}; const c = I.newCard(s, defId, p, zone); c.controller = p; c.playedTurn = 0; c.exhausted = !!o.exhausted;
  const pl = s.players[p];
  if (zone === 'base') pl.base.push(c); else if (/^bf/.test(zone)) I.getBf(s, zone).units.push(c); else pl[zone].push(c);
  if (o.empowered) c.empowered = 1;
  return c;
}
function act(s, p, a) { const r = E.applyAction(s, p, a); return r; }
function drain(s, pick) { // beantwortet Rueckfragen, bis wieder main/priority ohne offene Auswahl
  for (let i = 0; i < 60; i++) { const d = s.decision; if (!d) return; if (d.kind === 'main' || d.kind === 'priority') return;
    const la = E.legalActions(s, d.player); const a = (pick && pick(d, la)) || la[0]; const r = E.applyAction(s, d.player, a); if (!r.ok) throw new Error('drain: ' + r.error); }
}
module.exports = { RB, E, I, assert, newGame, put, act, drain };
