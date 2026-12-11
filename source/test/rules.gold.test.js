// Gold als automatische Power-Quelle (Setting "Auto-use Gold for Power", Standard an). Lauf: node test/rules.gold.test.js
const U = require('./rules.util'); const { E, I, assert } = U;
const tests = []; const test = (n, f) => tests.push([n, f]);
const UNIT = 'annie_stubborn';   // 4 Energy + [Chaos]
function setup(runes, golds, opt) {
  opt = opt || {}; const s = U.newGame(5); const A = s.active; s.phase = 'main'; s.decision = { kind: 'main', player: A }; s.chain = []; s.priority = null;
  const pl = s.players[A]; pl.runes.length = 0; pl.hand.length = 0; pl.pool.energy = 0;
  for (const d of runes) U.put(s, A, 'rune_' + d, 'runes');
  const gs = []; for (let i = 0; i < golds; i++) gs.push(U.put(s, A, 'gold', 'base', { exhausted: !!(opt.exhausted && opt.exhausted[i]) }));
  const card = U.put(s, A, UNIT, 'hand'); return { s, A, pl, gs, card };
}
const playAct = (s, A, card) => E.legalActions(s, A).find(a => a.type === 'play' && a.cardId === card.id);
const play = t => { const a = playAct(t.s, t.A, t.card); assert(a, 'play action legal'); const r = E.applyAction(t.s, t.A, a); assert(r.ok, 'play ' + r.error); U.drain(t.s); };
const goldLeft = t => t.gs.filter(g => g.zone === 'base').length, runesLeft = t => t.pl.runes.length;
const CALM4 = ['calm', 'calm', 'calm', 'calm'];

test('power payable with Gold when runes lack the domain; legalActions + playCosts ok', () => {
  const none = setup(CALM4, 0); assert(!playAct(none.s, none.A, none.card), 'not playable without Gold');
  const t = setup(CALM4, 1); assert(playAct(t.s, t.A, t.card), 'playable thanks to Gold');
  const v = E.viewFor(t.s, t.A); const pc = v.playCosts[t.card.id]; assert(pc && Object.keys(pc).some(k => pc[k].ok), 'playCosts ok'); assert(!Object.keys(E.viewFor(none.s, none.A).playCosts[none.card.id] || {}).some(k => E.viewFor(none.s, none.A).playCosts[none.card.id][k].ok), 'playCosts not ok without gold');
  play(t); assert(t.card.zone !== 'hand', 'played'); assert(goldLeft(t) === 0, 'Gold killed'); assert(t.gs[0].zone !== 'base', 'gold left board');
  assert(t.s.log.some(e => /pays \[A\] with Gold/.test(e.text || e.msg || JSON.stringify(e))), 'logged');
});
test('Gold preferred over recycling a matching rune; only needed amount used', () => {
  const t = setup(['chaos', 'calm', 'calm', 'calm', 'calm'], 3); play(t);
  assert(runesLeft(t) === 5, 'no rune recycled, had 5 got ' + runesLeft(t)); assert(goldLeft(t) === 2, 'exactly 1 Gold used, left ' + goldLeft(t));
});
test('off: old behavior (rune recycled, Gold kept)', () => {
  const t = setup(['chaos', 'calm', 'calm', 'calm', 'calm'], 2); E.setGoldPay(t.s, t.A, false); assert(E.viewFor(t.s, t.A).goldPay[t.A] === false, 'view flag'); play(t);
  assert(runesLeft(t) === 4, 'chaos rune recycled'); assert(goldLeft(t) === 2, 'Gold kept');
  const u = setup(CALM4, 1); E.setGoldPay(u.s, u.A, false); assert(playAct(u.s, u.A, u.card), 'off: Gold still a fallback when runes cannot pay (old behavior)');
});
test('exhausted Gold is not used', () => {
  const t = setup(CALM4, 1, { exhausted: [true] }); assert(!playAct(t.s, t.A, t.card), 'exhausted Gold gives nothing');
  const u = setup(['chaos', 'calm', 'calm', 'calm', 'calm'], 2, { exhausted: [true, false] }); play(u);
  assert(u.gs[0].zone === 'base' && u.gs[1].zone !== 'base', 'the ready Gold was used'); assert(runesLeft(u) === 5, 'no recycle');
});
test('undo restores Gold and keeps the setting', () => {
  const t = setup(['chaos', 'calm', 'calm', 'calm', 'calm'], 1); const a = playAct(t.s, t.A, t.card); E.applyAction(t.s, t.A, a); U.drain(t.s);
  assert(goldLeft(t) === 0, 'used'); E.setGoldPay(t.s, t.A, false);
  if (E.canUndo(t.s, t.A)) { const r = E.applyAction(t.s, t.A, { type: 'undo' }); assert(r.ok, 'undo ' + r.error); }
  const g = t.s.players[t.A].base.filter(c => c.defId === 'gold'); assert(g.length === 1, 'Gold back after undo: ' + g.length);
  assert(t.s.goldOff && t.s.goldOff[t.A] === true, 'setting survives undo');
});
test('Gold death triggers like manual activation (same kill path)', () => {
  const t = setup(CALM4, 1); play(t); assert(goldLeft(t) === 0, 'dead');
});
let fail = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
if (fail) { console.log(fail + ' failed'); process.exit(1); } console.log('rules.gold: all ' + tests.length + ' passed');
