// Prueft die Mischqualitaet: Starthand-Verteilung ueber viele zufaellige Seeds (und das Mulligan-Mischen).
const U = require('./rules.util'); const { E } = U;
const N = +process.argv[2] || 400, cnt = {}, pos = {}; let deckSize = 0;
for (let i = 0; i < N; i++) {
  const s = U.newGame((Math.random() * 2 ** 32) | 0);
  const p = s.players[0]; deckSize = p.deck.length + p.hand.length;
  for (const c of p.hand) cnt[c.defId] = (cnt[c.defId] || 0) + 1;
  const top = p.hand[0] && p.hand[0].defId; pos[top] = (pos[top] || 0) + 1;
}
const e = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
console.log('games', N, 'deck', deckSize, 'distinct cards seen in opening hands', e.length);
console.log('most', e.slice(0, 5), 'least', e.slice(-5));
// Pro Kopie normalisieren (Erwartung: Handgroesse/Decksize pro Kopie)
const deck = RB.Cards.decks[Object.keys(RB.Cards.decks)[0]], qty = {}; for (const m of deck.main) qty[m.defId] = m.qty;
delete qty[deck.champion]; const tot = Object.values(cnt).reduce((a, b) => a + b, 0), sq = Object.values(qty).reduce((a, b) => a + b, 0), exp = tot / sq; let chi = 0, k = 0; const dev = [];
for (const id in qty) { const o = cnt[id] || 0, ex = exp * qty[id]; chi += (o - ex) ** 2 / ex; k++; dev.push([id, qty[id], o, Math.round(ex)]); }
console.log('chi2', chi.toFixed(1), 'df', k - 1, '(p<0.01 ab ~' + (k - 1 + 2.33 * Math.sqrt(2 * (k - 1))).toFixed(0) + ')');
dev.sort((a, b) => Math.abs(b[2] - b[3]) / b[3] - Math.abs(a[2] - a[3]) / a[3]); console.log('largest dev [id,qty,obs,exp]', dev.slice(0, 4));
