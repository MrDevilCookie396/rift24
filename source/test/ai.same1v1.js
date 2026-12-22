// 1v1-Gleichheit: zwei KI-Dateien liefern bei gleichem Seed/Knotenbudget dieselben Aktionen. node test/ai.same1v1.js <andere ai.js> [games]
const fs = require('fs'), path = require('path');
const RB = require('./load'), E = RB.Engine;
function instance(f) { const root = { RB: Object.create(RB) }; new Function('globalThis', fs.readFileSync(f, 'utf8'))(root); return root.RB.AI; }
const A = RB.AI, B = instance(path.resolve(process.argv[2])), N = +(process.argv[3] || 3);
const ids = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
let n = 0, diff = 0;
for (let g = 0; g < N; g++) for (const level of ['leicht', 'normal', 'schwer']) {
  for (const X of [A, B]) { X.seed(5 + g); X.limits = { ms: Infinity, nodes: null }; }
  const s = E.createGame({ seed: 300 + g, quickStart: true, players: [{ deckId: ids[g % ids.length] }, { deckId: ids[(g + 5) % ids.length] }] });
  for (let i = 0; i < 2000 && s.phase !== 'gameover'; i++) {
    const p = s.decision.player, a = A.chooseAction(s, p, level), b = B.chooseAction(s, p, level); n++;
    if (JSON.stringify(a) !== JSON.stringify(b)) { diff++; console.log('DIFF game', g, level, 'step', i, JSON.stringify(a), JSON.stringify(b)); break; }
    if (!E.applyAction(s, p, a).ok) { diff++; break; }
  }
}
console.log(`1v1 identity: ${n} decisions compared, ${diff} differences`); process.exit(diff ? 1 : 0);
