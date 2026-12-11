// "When I attack/defend/move/conquer/hold" auf Einheiten muss auf die Karte selbst begrenzt sein (nicht auf jede Einheit/jedes Battlefield des Spielers)
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const SELF = { play: 1, attack: 1, defend: 1, move: 1, death: 1, discard: 1, leave: 1, winCombat: 1, mighty: 1, empowered: 1, disempowered: 1, combatEnd: 1, mightReached: 1, exhausted: 1 };
let bad = [], n = 0;
for (const k in RB.Cards.defs) { const d = RB.Cards.defs[k]; if (d.type !== 'unit' || !d.triggers) continue;
  for (const tr of d.triggers) for (const [ev, re] of [['conquer', /When I conquer\b/i], ['hold', /When I hold\b/i], ['attack', /When I attack\b/i], ['defend', /When I defend\b/i], ['move', /When I move\b/i]]) {
    if (tr.on !== ev || !re.test(d.text || '')) continue; n++;
    const eff = tr.who || (SELF[ev] ? 'self' : ((ev === 'conquer' || ev === 'hold') && !/When you (conquer|hold)\b/i.test(d.text) ? 'self(engine)' : 'you'));
    if (eff === 'you') bad.push(k + ':' + ev); } }
// Verhalten: Dunebreaker hold an fremdem Battlefield loest nicht aus
const s = U.newGame(5), A = s.active; const db = U.put(s, A, 'dunebreaker', 'bf0'); const other = U.put(s, A, 'mystic_poro', 'bf1');
I.fire(s, { type: 'hold', player: A, bf: 'bf1' }); assert(!s.pendingTriggers.some(t => t.srcId === db.id), 'Dunebreaker must not trigger on hold elsewhere');
I.fire(s, { type: 'hold', player: A, bf: 'bf0' }); assert(s.pendingTriggers.some(t => t.srcId === db.id), 'Dunebreaker triggers on own hold');
if (bad.length) { console.log('FAIL not self-scoped: ' + bad); process.exit(1); }
console.log('selfscope ok (' + n + ' When-I triggers checked)');
