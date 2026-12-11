// AI-vs-AI ueber alle Meta-Decks (jedes Deck als Spieler 0 und 1 gegen ein anderes Meta-Deck), voll gespielt. node test/decks.meta.ai.js [rounds]
const RB = require('./load'), E = RB.Engine; const R = +(process.argv[2] || 2);
const ids = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id); let bad = 0, ended = 0, n = 0, wins = {}, tot = {};
for (let r = 0; r < R; r++) for (let i = 0; i < ids.length; i++) {
  const a = ids[i], b = ids[(i + 1 + r * 3) % ids.length]; n++; let steps = 0;
  try {
    const s = E.createGame({ seed: 7000 + n, quickStart: true, players: [{ deckId: a }, { deckId: b }] });
    while (s.phase !== 'gameover' && steps++ < 8000) {
      const d = s.decision; if (!d) throw new Error('no decision'); const p = d.player;
      const act = RB.AI.chooseAction(s, p, 'normal'); const res = E.applyAction(s, p, act);
      if (!res.ok) throw new Error('rejected ' + res.error + ' ' + JSON.stringify(act).slice(0, 120));
      if (E.checkInvariants) { const e = E.checkInvariants(s); if (e.length) throw new Error('invariant ' + e[0]); }
    }
    if (s.phase === 'gameover') { ended++; tot[a] = (tot[a] || 0) + 1; tot[b] = (tot[b] || 0) + 1; if (s.winner != null) { const w = s.winner === 0 ? a : b; wins[w] = (wins[w] || 0) + 1; } } else { bad++; console.log('UNFINISHED', a, b, steps); }
  } catch (e) { bad++; console.log('ERROR', a, 'vs', b, 'step', steps, e.message.slice(0, 200)); }
}
console.log('AI games:', n, 'ended:', ended, 'problems:', bad); console.log(ids.map(i => i.slice(0, 28) + ' ' + (wins[i] || 0) + '/' + (tot[i] || 0)).join('\n'));
process.exit(bad ? 1 : 0);
