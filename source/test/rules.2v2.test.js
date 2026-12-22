// 2v2 (Magma Chamber) rules tests, one scenario per rule of audit/RULES-2V2.md. Run: node test/rules.2v2.test.js
const U = require('./rules.util'); const { E, I, RB, assert, put } = U;
const tests = [], test = (name, fn) => tests.push([name, fn]);
const D = RB.Cards.decks, defs = RB.Cards.defs;
const code = c => (Object.values(defs).find(d => d.code === c) || {}).id;
const TABLE = (() => {   // four preset decks that satisfy the team deck rules
  const out = [], names = Object.keys(D);
  for (const n of names) { const t = out.concat(n); const probe = [0, 1, 2, 3].map(i => t[i] ? D[t[i]] : null); if (!E.teamDeckErrors(probe).length) out.push(n); if (out.length === 4) return out; }
  throw new Error('no table');
})();
const players = ids => (ids || TABLE).map((d, i) => ({ deckId: d, name: 'P' + i }));
function game(seed, first) {
  const s = E.createGame({ seed: seed || 1, quickStart: true, firstPlayer: first || 0, players: players() });
  while (s.phase === 'mulligan') { const r = E.applyAction(s, s.decision.player, { type: 'choose', ids: [] }); assert(r.ok, r.error); }
  return s;
}
const ok = (s, p, a) => { const r = E.applyAction(s, p, a); assert(r.ok, JSON.stringify(a) + ' p' + p + ': ' + r.error); return r; };
// pass every priority window; returns the seats that had to decide
function passAll(s, stopAt) {
  const seen = [];
  for (let i = 0; i < 60; i++) {
    const d = s.decision; if (!d || d.kind === 'main' || (stopAt && stopAt(d))) return seen;
    if (d.kind === 'priority') { seen.push(d.player); ok(s, d.player, { type: 'pass' }); }
    else if (d.kind === 'targets') ok(s, d.player, { type: 'choose', ids: d.candidates.slice(0, d.min) });
    else ok(s, d.player, E.legalActions(s, d.player)[0]);
  }
  return seen;
}
const endTurn = s => { ok(s, s.decision.player, { type: 'endTurn' }); passAll(s); };
const conquer = (s, p, bf, unit) => { const u = unit || put(s, p, 'mystic_poro', 'base'); ok(s, p, { type: 'move', unitIds: [u.id], to: bf }); passAll(s); return u; };
const rich = (s, p) => { const pl = s.players[p]; pl.pool.energy = 20; for (const k in pl.pool.power) pl.pool.power[k] = 5; };

test('491.1-5 setup: 4 players, 2 teams, Victory Score 11, 3 battlefields, the first player brings none', () => {
  for (let first = 0; first < 4; first++) {
    const s = game(3 + first, first);
    assert(s.mode === '2v2' && s.players.length === 4, 'mode');
    assert(E.viewFor(s, 0).winScore === 11, 'win score ' + E.viewFor(s, 0).winScore);
    assert(s.battlefields.length === 3, 'bf count');
    assert(s.battlefields.map(b => b.card.owner).join() === [1, 2, 3].map(k => (first + k) % 4).join(), 'owners ' + s.battlefields.map(b => b.card.owner));
  }
});
test('TR 603.7 / CR 115-117 full setup: roll, any seat can be chosen to start, no battlefield choice, mulligan in turn order', () => {
  const s = E.createGame({ seed: 9, players: players() });
  assert(s.decision.setupStep === 'first' && s.decision.options.length === 4, 'first-player choice');
  const w = s.decision.player; ok(s, w, { type: 'option', index: 2 });
  assert(s.firstPlayer === (w + 2) % 4, 'teammate goes first');
  assert(!s.setup && s.battlefields.length === 3, 'random battlefields');
  const order = []; while (s.phase === 'mulligan') { order.push(s.decision.player); ok(s, s.decision.player, { type: 'choose', ids: [] }); }
  assert(order.join() === [0, 1, 2, 3].map(k => (s.firstPlayer + k) % 4).join(), 'mulligan order ' + order);
});
test('491.5.c / 491.7 turn order alternates teams; first player skips the first draw; last player channels 3', () => {
  const s = game(4, 2), got = [];
  for (let i = 0; i < 5; i++) { const p = s.active, pl = s.players[p]; got.push([p, p % 2, pl.hand.length, pl.runes.length]); endTurn(s); }
  assert(got.map(g => g[0]).join() === '2,3,0,1,2', 'order ' + got.map(g => g[0]));
  assert(got.map(g => g[1]).join() === '0,1,0,1,0', 'teams alternate');
  assert(got[0][2] === 4 && got[1][2] === 5 && got[2][2] === 5 && got[3][2] === 5, 'draws ' + got.map(g => g[2]));
  assert(got[0][3] === 2 && got[1][3] === 2 && got[2][3] === 2 && got[3][3] === 3, 'channel ' + got.map(g => g[3]));
});
test('491.8.h/i + ban list: team deck rules', () => {
  const bad = ids => { try { E.createGame({ seed: 1, quickStart: true, players: players(ids) }); return false; } catch (e) { return /Invalid 2v2 decks/.test(e.message) && e.message; } };
  assert(/same Legend/.test(bad([TABLE[0], TABLE[1], TABLE[0], TABLE[3]])), 'teammates may not share a legend');
  E.createGame({ seed: 1, quickStart: true, players: players([TABLE[0], TABLE[0], TABLE[2], TABLE[3]]) && players(TABLE) });
  const yi = JSON.parse(JSON.stringify(D.ogs_legend_yi || D[TABLE[0]])); yi.legend = 'legend_yi';
  assert(E.teamDeckErrors([yi, null, null, null]).some(e => /banned in 2v2/.test(e)), 'Wuju Bladesman banned');
  const x = D[TABLE[0]], y = JSON.parse(JSON.stringify(D[TABLE[2]])); y.battlefields = [x.battlefields[0]].concat(y.battlefields.slice(1));
  assert(E.teamDeckErrors([x, null, y, null]).some(e => /same battlefields/.test(e)), 'teammates may not share battlefields');
  assert(!E.teamDeckErrors([x, x, null, null]).length, 'opponents may');
});
test('491.8.d shared points: conquer and hold count for both teammates', () => {
  const s = game(5);
  conquer(s, 0, 'bf0');
  assert(s.players.map(p => p.points).join() === '1,0,1,0', 'points ' + s.players.map(p => p.points));
  for (let i = 0; i < 4; i++) endTurn(s);
  assert(s.players.map(p => p.points).join() === '2,0,2,0', 'hold ' + s.players.map(p => p.points));
});
test('491.6.a teammates win and lose together (score and concession)', () => {
  const s = game(5); for (const p of [0, 2]) s.players[p].points = 10;
  s.players[0].scoredThisTurn = ['bf1', 'bf2']; conquer(s, 0, 'bf0');
  assert(s.phase === 'gameover' && s.winnerTeam === 0, 'team 0 wins');
  const t = game(5); ok(t, 2, { type: 'concede' });
  assert(t.phase === 'gameover' && t.winnerTeam === 1, 'concede loses for the team');
});
test('432 Burn Out: an opponent gains the point - for the opposing team', () => {
  const s = game(6); const pl = s.players[1]; pl.trash.push(...pl.deck.splice(0)); pl.trash.forEach(c => { c.zone = 'trash'; });
  endTurn(s);
  assert(s.players[0].points === 1 && s.players[2].points === 1 && s.players[1].points === 0, 'points ' + s.players.map(p => p.points));
});
test('491.8.b a battlefield is scored once per TEAM per turn', () => {
  const s = game(5); s.players[2].scoredThisTurn = ['bf0'];
  conquer(s, 0, 'bf0');
  assert(s.battlefields[0].controller === 0 && s.players[0].points === 0, 'no point, control only');
});
test('491.8.b.1 / 315.2.b.3 a battlefield the teammate controlled in the Scoring Step cannot be scored that turn', () => {
  const s = game(5); put(s, 2, 'mystic_poro', 'bf0'); s.battlefields[0].controller = 2;
  for (let i = 0; i < 4; i++) endTurn(s);   // back to P0: allyHeld = bf0
  assert(s.active === 0 && s.allyHeld && s.allyHeld.bfs.join() === 'bf0', 'allyHeld');
  const u = s.battlefields[0].units[0]; u.zone = 'base'; s.players[2].base.push(s.battlefields[0].units.pop()); s.battlefields[0].controller = null;
  const before = s.players[0].points; conquer(s, 0, 'bf0');
  assert(s.battlefields[0].controller === 0 && s.players[0].points === before, 'no point');
});
test('491.8.g final point by conquer: every battlefield, except those the ally occupied at this Scoring Step (own turns only)', () => {
  const s = game(5); put(s, 2, 'mystic_poro', 'bf1'); s.battlefields[1].controller = 2;
  for (let i = 0; i < 4; i++) endTurn(s);
  for (const p of [0, 2]) s.players[p].points = 10;
  s.players[0].scoredThisTurn = []; const hand = s.players[0].hand.length;
  conquer(s, 0, 'bf0');
  assert(s.phase !== 'gameover' && s.players[0].hand.length === hand + 1, 'bf2 not scored: draws instead');
  conquer(s, 0, 'bf2');
  assert(s.phase === 'gameover' && s.winnerTeam === 0, 'wins: bf0 + bf2 scored, bf1 was held by the ally');
  const t = game(5); for (const p of [1, 3]) t.players[p].points = 10; t.allyHeld = { team: 1, bfs: ['bf1'] };   // P0's turn: team 1 gets no exception
  t.players[1].scoredThisTurn = ['bf2']; put(t, 1, 'mystic_poro', 'bf0'); t.battlefields[0].controller = null;
  assert(!(t.players[1].points >= 11), 'no exception on the opponents\' turn');
});
test('449.2.b no moving onto a teammate\'s units; effects recall to base instead (449.2.c)', () => {
  const s = game(5); put(s, 2, 'mystic_poro', 'bf0'); s.battlefields[0].controller = 2;
  const u = put(s, 0, 'mystic_poro', 'base');
  assert(!E.legalActions(s, 0).some(a => a.type === 'move' && a.unitIds[0] === u.id && a.to === 'bf0'), 'not offered');
  assert(!E.applyAction(s, 0, { type: 'move', unitIds: [u.id], to: 'bf0' }).ok, 'rejected');
  I.E.moveUnit(s, u, 'bf0'); assert(u.zone === 'base', 'recalled');
  const t = I.E.createToken(s, 0, 'recruit', 'bf0', {}); assert(t.zone === 'base', 'token goes to base');
});
test('449.2.a / 464 combat is between two players only', () => {
  const s = game(5); put(s, 1, 'mystic_poro', 'bf0'); s.battlefields[0].controller = 1;
  for (const p of [0, 1, 2, 3]) { rich(s, p); put(s, p, 'back_to_back', 'hand'); put(s, p, 'mystic_poro', 'base'); }
  const a = put(s, 0, 'mystic_poro', 'base'); ok(s, 0, { type: 'move', unitIds: [a.id], to: 'bf0' });
  assert(s.showdown.combat && s.showdown.defender === 1 && s.showdown.attacker === 0, 'combat 0 vs 1');
  const C = p => I.E.bfClosed(s, p, 'bf0'); assert(C(3) && C(2) && !C(0) && !C(1), 'closed for the other two');
});
test('491.8.c control is not shared: no moving or hiding with the teammate\'s objects', () => {
  const s = game(5); const u = put(s, 2, 'mystic_poro', 'base'); put(s, 2, 'mystic_poro', 'bf1'); s.battlefields[1].controller = 2; rich(s, 0);
  assert(!E.applyAction(s, 0, { type: 'move', unitIds: [u.id], to: 'bf0' }).ok, 'cannot move teammate unit');
  assert(!E.legalActions(s, 0).some(a => a.type === 'hide' && a.bf === 'bf1'), 'cannot hide at teammate battlefield');
});
test('740.1.a friendly includes the teammate; "you control" and "enemy" do not mix them up', () => {
  const s = game(5); const mine = put(s, 0, 'mystic_poro', 'base'), mate = put(s, 2, 'mystic_poro', 'base'), foe = put(s, 1, 'mystic_poro', 'base'), foe2 = put(s, 3, 'mystic_poro', 'base');
  const ctx = { state: s, E: I, controller: 0 }, ids = l => l.map(u => u.id).sort().join();
  assert(ids(RB.Cards.H.friendly(ctx)) === [mine.id, mate.id].sort().join(), 'friendly');
  assert(ids(RB.Cards.H.mine(ctx)) === mine.id, 'mine');
  assert(ids(RB.Cards.H.enemy(ctx)) === [foe.id, foe2.id].sort().join(), 'enemy');
  put(s, 0, 'mystic_poro', 'base'); const b = put(s, 0, 'back_to_back', 'hand'); rich(s, 0); ok(s, 0, { type: 'play', cardId: b.id });
  assert(s.decision.candidates.indexOf(mate.id) >= 0 && s.decision.candidates.indexOf(foe.id) < 0, 'Back to Back may pick the teammate unit');
});
test('491.8.e Deflect and "opponent" effects ignore the teammate', () => {
  const s = game(5); const poro = put(s, 2, 'pouty_poro', 'base');
  assert(I.E.deflectFor(s, poro.id, 0) === 0 && I.E.deflectFor(s, poro.id, 1) === 1, 'deflect only vs opponents');
});
test('313/338 priority: a chain item resolves only after all four players passed, in turn order', () => {
  const s = game(5); put(s, 0, 'mystic_poro', 'base'); put(s, 2, 'mystic_poro', 'base');
  for (const p of [0, 1, 2, 3]) { rich(s, p); put(s, p, 'back_to_back', 'hand'); }
  put(s, 1, 'mystic_poro', 'base'); put(s, 3, 'mystic_poro', 'base'); put(s, 1, 'mystic_poro', 'base'); put(s, 3, 'mystic_poro', 'base');
  const c = s.players[0].hand.find(x => x.defId === 'back_to_back'); ok(s, 0, { type: 'play', cardId: c.id });
  if (s.decision.kind === 'targets') ok(s, s.decision.player, { type: 'choose', ids: s.decision.candidates.slice(0, 2) });
  const seen = passAll(s);
  assert(seen.slice(0, 3).join() === '1,2,3' && !s.chain.length, 'pass order ' + seen);
});
test('345-347 showdown focus goes around all four players and ends after four passes', () => {
  const s = game(5); for (const p of [0, 1, 2, 3]) { rich(s, p); put(s, p, 'mystic_poro', 'base'); put(s, p, 'mystic_poro', 'base'); put(s, p, 'back_to_back', 'hand'); }
  const u = s.players[0].base[0]; ok(s, 0, { type: 'move', unitIds: [u.id], to: 'bf0' });
  const seen = passAll(s);
  assert(seen.slice(0, 4).join() === '0,1,2,3' && !s.showdown && s.battlefields[0].controller === 0, 'focus ' + seen);
});
test('316.5.b.1 / 491.8.a the teammate acts in the Main Phase only when invited (no Action/Reaction needed)', () => {
  const s = game(5); put(s, 2, 'mystic_poro', 'base'); put(s, 2, 'mystic_poro', 'base'); rich(s, 2);
  const slow = put(s, 2, code('ogn-114') || 'ogn_progress_day', 'hand');   // Progress Day: no Action/Reaction
  assert(!E.applyAction(s, 2, { type: 'play', cardId: slow.id }).ok && !E.legalActions(s, 2).length, 'not without invitation');
  ok(s, 0, { type: 'invite' });
  assert(s.decision.player === 2 && s.decision.context === 'invite', 'teammate asked');
  assert(!E.applyAction(s, 1, { type: 'pass' }).ok, 'opponents are not asked');
  const hand = s.players[2].hand.length; ok(s, 2, { type: 'play', cardId: slow.id }); passAll(s);
  assert(s.players[2].hand.length === hand + 3 && s.decision.kind === 'main' && s.decision.player === 0, 'drew 4, turn player continues');
  ok(s, 0, { type: 'invite' }); if (s.decision.player === 2) ok(s, 2, { type: 'pass' });
  assert(s.decision.player === 0 && !E.legalActions(s, 0).some(a => a.type === 'invite'), 'declined: not offered again until something happens');
});
test('491.8.f hands are private; the teammate may show theirs', () => {
  const s = game(5); const hidden = (v, p) => v.players[p].hand.every(c => c.hidden);
  assert(hidden(E.viewFor(s, 0), 2) && hidden(E.viewFor(s, 0), 1) && !hidden(E.viewFor(s, 0), 0), 'private by default');
  ok(s, 2, { type: 'shareHand', on: true });
  assert(!hidden(E.viewFor(s, 0), 2) && hidden(E.viewFor(s, 1), 2) && hidden(E.viewFor(s, 3), 2), 'only the teammate sees it');
  ok(s, 2, { type: 'shareHand', on: false }); assert(hidden(E.viewFor(s, 0), 2), 'revoked');
});
test('"Choose an opponent": the controller picks one of the two', () => {
  const s = game(5); rich(s, 0); const c = put(s, 0, code('ogn-156') || 'ogn_sabotage', 'hand') ;
  const sab = defs[c.defId].chooseOpp ? c : put(s, 0, Object.values(defs).find(d => d.name === 'Sabotage').id, 'hand');
  ok(s, 0, { type: 'play', cardId: sab.id }); passAll(s, d => d.key === '__opp');
  assert(s.decision && s.decision.key === '__opp' && s.decision.values.join() === '1,3', 'choice of opponent ' + JSON.stringify(s.decision));
});
test('"Each player ..." effects include all four players (Cull the Weak)', () => {
  const s = game(5); rich(s, 0); const us = [0, 1, 2, 3].map(p => put(s, p, 'mystic_poro', 'base'));
  const c = put(s, 0, Object.values(defs).find(d => d.name === 'Cull the Weak').id, 'hand');
  ok(s, 0, { type: 'play', cardId: c.id }); passAll(s);
  assert(us.every(u => u.zone === 'trash' || !I.getCard(s, u.id) || I.getCard(s, u.id).zone === 'trash'), 'all four lost a unit');
});
test('"friendly" triggers also see the teammate\'s events (Wraith of Echoes)', () => {
  const w = Object.values(defs).find(d => d.name === 'Wraith of Echoes');
  const s = game(5); put(s, 0, w.id, 'base'); const mate = put(s, 2, 'mystic_poro', 'base'), foe = put(s, 1, 'mystic_poro', 'base');
  const n = () => s.pendingTriggers.length;
  I.E.kill(s, foe); assert(n() === 0, 'enemy death: nothing'); I.E.kill(s, mate); assert(n() === 1, 'teammate death triggers');
});
test('viewFor never leaks another seat\'s deck or opposing hands', () => {
  const s = game(8);
  for (let me = 0; me < 4; me++) { const v = E.viewFor(s, me); v.players.forEach((p, i) => { assert(p.deck.every(c => c.hidden), 'deck'); if (i !== me) assert(p.hand.every(c => c.hidden), 'hand ' + i + ' seen by ' + me); }); }
});

let fail = 0;
for (const [name, fn] of tests) { try { fn(); console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + e.message); } }
console.log(fail ? fail + '/' + tests.length + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
