// Trainingsdaten fuer die Stellungsbewertung: node test/ai.gen.js <out.jsonl> <games> [from=0] [level=normal] [eps=0.08]
// Je Zugbeginn die Merkmale beider Seiten + Ausgang.
const fs = require('fs');
const RB = require('./load'), E = RB.Engine, AI = RB.AI;
const out = process.argv[2], N = +process.argv[3] || 100, FROM = +(process.argv[4] || 0), LEVEL = process.argv[5] || 'normal', EPS = +(process.argv[6] || 0.08);
const ids = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
AI.limits = { ms: LEVEL === 'normal' ? 80 : null, nodes: LEVEL === 'normal' ? 120 : null };
let r = 12345 + FROM; const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let g = FROM; g < FROM + N; g++) {
  const a = ids[g % ids.length], b = ids[(g % ids.length + 1 + ((g / ids.length | 0) * 5) % (ids.length - 1)) % ids.length];
  AI.seed(1000 + g);
  try {
    const s = E.createGame({ seed: 100000 + g, quickStart: true, players: [{ deckId: a }, { deckId: b }] });
    const rows = []; let steps = 0, lastTurn = -1, random = 0;
    while (s.phase !== 'gameover' && steps++ < 4000) {
      const d = s.decision, p = d.player;
      if (d.kind === 'main' && s.turn !== lastTurn) { lastTurn = s.turn; for (const q of [0, 1]) rows.push([q, AI.features(s, q).map(x => Math.round(x * 1000) / 1000)]); }
      let act = null;
      if (d.kind === 'main' && rnd() < EPS) { const l = E.legalActions(s, p).filter(x => x.type === 'move' || x.type === 'play'); if (l.length) act = l[rnd() * l.length | 0]; }
      if (!act) act = AI.chooseAction(s, p, LEVEL);
      let res = E.applyAction(s, p, act);
      if (!res.ok) res = E.applyAction(s, p, AI.chooseAction(s, p, 'leicht'));
      if (!res.ok) break;
    }
    if (s.phase !== 'gameover' || s.winner == null) continue;
    fs.appendFileSync(out, rows.map(([q, f]) => JSON.stringify([g, s.winner === q ? 1 : 0, f])).join('\n') + '\n');
  } catch (e) { console.log('ERR', g, e.message.slice(0, 100)); }
  if ((g - FROM) % 100 === 99) console.log('games', g - FROM + 1);
}
