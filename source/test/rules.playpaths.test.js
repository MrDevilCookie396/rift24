// Spielwege: dieselben optionalen Spielentscheidungen (Accelerate, Zusatzkosten/Repeat) muessen auf JEDEM Weg moeglich sein.
// Lauf: node test/rules.playpaths.test.js
const U = require('./rules.util'); const { E, I, assert } = U;
const tests = []; const test = (n, f) => tests.push([n, f]);
const sumPow = p => Object.keys(p.power).reduce((a, k) => a + (p.power[k] || 0), 0);
const fund = (s, p) => { const pl = s.players[p]; pl.pool.energy = 12; for (const k of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) pl.pool.power[k] = 4; };
const spent = (s, p, f) => { const pl = s.players[p], e = pl.pool.energy, w = sumPow(pl.pool); f(); return { e: e - pl.pool.energy, p: w - sumPow(pl.pool) }; };
const plays = (s, p, id) => E.legalActions(s, p).filter(a => a.type === 'play' && a.cardId === id);
// beantwortet Rueckfragen: pick(d) -> Aktion oder undefined (dann Standard: erste Option / leere Auswahl)
function answer(s, pick) {
  for (let i = 0; i < 40 && s.decision && s.decision.kind !== 'main' && s.decision.kind !== 'priority'; i++) {
    const d = s.decision, la = E.legalActions(s, d.player);
    const a = (pick && pick(d, la)) || la.find(x => x.type === 'choose' && x.ids && x.ids.length) || la[0];
    const r = E.applyAction(s, d.player, a); if (!r.ok) console.log(JSON.stringify(d).slice(0,300), JSON.stringify(la), JSON.stringify(a)); assert(r.ok, 'answer ' + d.prompt + ': ' + r.error);
  }
}
const yesFor = rx => (d, la) => (d.kind === 'option' && rx.test(d.prompt)) ? { type: 'option', index: 0 } : (d.kind === 'option' ? { type: 'option', index: la.length > 1 ? 1 : 0 } : undefined);
const noFor = rx => (d, la) => (d.kind === 'option' && rx.test(d.prompt)) ? { type: 'option', index: 1 } : (d.kind === 'option' ? { type: 'option', index: 1 } : undefined);
const rek = (s, A) => { s.players[A].legend = I.newCard(s, 'reksai_void_burrower', A, 'legend'); };
function conquerAndPlay(s, A, card, pick) {   // Rek'Sai-Legende: erobern -> oberste Karte spielen
  s.players[A].deck.unshift(card, I.newCard(s, 'mystic_poro', A, 'deck')); s.decision = null; I.conquer(s, A, s.battlefields[0], {}); I.run(s);
  answer(s, (d, la) => /Exhaust Rek/.test(d.prompt || '') ? { type: 'option', index: 0 } : (d.kind === 'targets' && /Rek.Sai/.test(d.prompt) ? { type: 'choose', ids: [card.id] } : (pick && pick(d, la)) || (d.kind === 'option' ? { type: 'option', index: la.length - 1 } : undefined)));
}

for (const [path, mk] of [
  ['hand', (s, A, id) => U.put(s, A, id, 'hand')],
  ['championZone', (s, A, id) => { const c = I.newCard(s, id, A, 'championZone'); c.controller = A; s.players[A].championZone = c; return c; }],
]) {
  test(path + ': native [Accelerate] offers both variants; accelerated unit enters ready and costs [1]+1 Power more', () => {
    const s = U.newGame(5), A = s.active; fund(s, A);
    const k = mk(s, A, 'kraken_hunter');
    const v = plays(s, A, k.id); assert(v.some(a => a.accelerate) && v.some(a => !a.accelerate), 'both variants ' + JSON.stringify(v));
    const s2 = I.E.clone ? null : null;
    const plain = spent(s, A, () => { const c = E.clone(s); }), _ = plain;
    const sA = E.clone(s), sB = E.clone(s);
    const pa = spent(sA, A, () => assert(E.applyAction(sA, A, v.find(a => a.accelerate && a.to === 'base')).ok, 'apply acc'));
    const pb = spent(sB, A, () => assert(E.applyAction(sB, A, v.find(a => !a.accelerate && a.to === 'base')).ok, 'apply plain'));
    assert(!I.getCard(sA, k.id).exhausted, 'accelerated enters ready'); assert(I.getCard(sB, k.id).exhausted, 'plain enters exhausted');
    assert(pa.e === pb.e + 1 && pa.p === pb.p + 1, 'accelerate costs +1E +1P: ' + JSON.stringify([pa, pb]));
  });
}
test('hidden + friendly Rek\'Sai, Breacher: granted Accelerate is offered on Hidden plays, unit enters ready', () => {
  const s = U.newGame(5), A = s.active; fund(s, A);
  U.put(s, A, 'reksai_breacher', 'base');
  const c = I.newCard(s, 'pakaa_cub', A, 'hidden'); c.controller = A; c.hiddenAt = 'bf0'; c.hiddenTurn = 0; s.battlefields[0].hidden = (s.battlefields[0].hidden || []).concat([c]);
  s.turn = Math.max(s.turn, 2);
  const v = plays(s, A, c.id); assert(v.length && v.some(a => a.accelerate), 'accelerate variant from Hidden: ' + JSON.stringify(v));
  const r = U.act(s, A, v.find(a => a.accelerate)); assert(r.ok, 'apply ' + r.error); answer(s);
  assert(c.zone !== 'hidden' && !c.exhausted, 'entered ready: ' + c.zone + ' ' + c.exhausted);
});
test('banished playUntil + Rek\'Sai, Breacher: non-accelerate unit gets the Accelerate variant', () => {
  const s = U.newGame(5), A = s.active; fund(s, A);
  U.put(s, A, 'reksai_breacher', 'base');
  const c = U.put(s, A, 'mystic_poro', 'banished'); c.playUntil = { player: A };
  const v = plays(s, A, c.id); assert(v.some(a => a.accelerate), 'variants ' + JSON.stringify(v));
});
test('Rek\'Sai legend + Breacher on board: top-of-deck native-[Accelerate] unit can be played accelerated (user report)', () => {
  const s = U.newGame(5), A = s.active; fund(s, A); rek(s, A); U.put(s, A, 'reksai_breacher', 'base');
  const k = I.newCard(s, 'kraken_hunter', A, 'deck'); let asked = 0;
  const e0 = s.players[A].pool.energy;
  conquerAndPlay(s, A, k, (d, la) => { if (/Accelerate/.test(d.prompt)) { asked++; return { type: 'option', index: 0 }; } });
  assert(asked === 1, 'accelerate offered exactly once, asked=' + asked); assert(k.zone === 'base' && !k.exhausted, 'ready in base: ' + k.zone + ' ' + k.exhausted);
  assert(e0 - s.players[A].pool.energy === 4, 'paid 3+1 energy: ' + (e0 - s.players[A].pool.energy));
});
test('Rek\'Sai legend alone: native [Accelerate] still offered; declining enters exhausted', () => {
  const s = U.newGame(5), A = s.active; fund(s, A); rek(s, A);
  const k = I.newCard(s, 'kraken_hunter', A, 'deck'); let asked = 0;
  conquerAndPlay(s, A, k, (d) => { if (/Accelerate/.test(d.prompt)) { asked++; return { type: 'option', index: 1 }; } });
  assert(asked === 1 && k.zone === 'base' && k.exhausted, 'asked ' + asked + ' ' + k.zone + ' ' + k.exhausted);
});
test('Rek\'Sai legend + Breacher: non-native unit gets granted Accelerate from the deck', () => {
  const s = U.newGame(5), A = s.active; fund(s, A); rek(s, A); U.put(s, A, 'reksai_breacher', 'base');
  const k = I.newCard(s, 'mystic_poro', A, 'deck'); let asked = 0;
  conquerAndPlay(s, A, k, (d) => { if (/Accelerate/.test(d.prompt)) { asked++; return { type: 'option', index: 0 }; } });
  assert(asked === 1 && !k.exhausted, 'asked ' + asked + ' exhausted ' + k.exhausted);
});
test('Rek\'Sai legend without Breacher: non-native unit gets NO Accelerate offer', () => {
  const s = U.newGame(5), A = s.active; fund(s, A); rek(s, A);
  const k = I.newCard(s, 'mystic_poro', A, 'deck'); let asked = 0;
  conquerAndPlay(s, A, k, (d) => { if (/Accelerate/.test(d.prompt)) asked++; });
  assert(asked === 0 && k.zone === 'base', 'asked ' + asked);
});
test('Rek\'Sai legend: top-of-deck Repeat spell may pay Repeat (additional cost)', () => {
  const s = U.newGame(5), A = s.active; fund(s, A); rek(s, A);
  const k = I.newCard(s, 'double_trouble', A, 'deck'); let asked = 0; const e0 = s.players[A].pool.energy;
  conquerAndPlay(s, A, k, (d) => { if (/additional cost/.test(d.prompt)) { asked++; return { type: 'option', index: 0 }; } });
  assert(asked === 1, 'extra offered ' + asked);
  assert(e0 - s.players[A].pool.energy === 4, 'paid 2 + Repeat 2: ' + (e0 - s.players[A].pool.energy));
});
test('The Harrowing (ignore Energy): Accelerate still payable, base Energy ignored, enters ready', () => {
  const s = U.newGame(5), A = s.active; fund(s, A);
  const k = U.put(s, A, 'kraken_hunter', 'trash'), h = U.put(s, A, 'the_harrowing', 'hand');
  const pa = spent(s, A, () => { assert(U.act(s, A, plays(s, A, h.id)[0]).ok, 'cast'); answer(s, yesFor(/Accelerate/)); });
  assert(k.zone === 'base' && !k.exhausted, 'ready ' + k.zone + ' ' + k.exhausted);
  assert(pa.e === 6 + 1, 'Harrowing 6 + Accelerate 1 Energy (Kraken base 3 ignored): ' + pa.e);
});
test('The Harrowing: declining Accelerate -> exhausted, no Energy for the unit', () => {
  const s = U.newGame(5), A = s.active; fund(s, A);
  const k = U.put(s, A, 'kraken_hunter', 'trash'), h = U.put(s, A, 'the_harrowing', 'hand');
  const pa = spent(s, A, () => { assert(U.act(s, A, plays(s, A, h.id)[0]).ok, 'cast'); answer(s, noFor(/Accelerate/)); });
  assert(k.zone === 'base' && k.exhausted && pa.e === 6, 'exhausted ' + k.exhausted + ' e=' + pa.e);
});

let fail = 0;
for (const [n, f] of tests) { try { f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n     ', e.message); } }
console.log(fail ? fail + ' FAILED' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
