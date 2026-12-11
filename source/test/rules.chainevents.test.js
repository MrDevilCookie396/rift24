// Chain outcome events: counterItem on an ability/trigger emits {type:'counter', itemId}; the UI stamps "Countered" from it.
const RB = require('./load'); const E = RB.Engine; let n = 0, bad = 0;
const ids = Object.keys(RB.Cards.decks);
for (let g = 0; g < 6 && n < 3; g++) {
  const st = E.createGame({ seed: 40 + g, quickStart: true, players: [{ deckId: ids[g % ids.length], name: 'A' }, { deckId: ids[(g + 2) % ids.length], name: 'B' }] });
  for (let i = 0; i < 2500 && !st.winner && n < 3; i++) {
    const d = st.decision; if (!d) break;
    const it = (st.chain || []).find(x => x.kind !== 'spell');
    if (it) {
      const c = E.clone(st), before = (c.events || []).length;
      const ok = RB.Engine._.E.counterItem(c, it.id);
      if (ok) { n++; const ev = c.events.slice(before).find(e => e.type === 'counter'); if (!ev || ev.itemId !== it.id || c.chain.some(x => x.id === it.id)) { bad++; console.log('FAIL counter event missing for', it.kind, it.id); } }
    }
    const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a);
  }
}
console.log(bad || n === 0 ? 'FAILED (' + n + ' checked)' : 'ok chain events (' + n + ' non-spell items countered)'); process.exit(bad || n === 0 ? 1 : 0);
