// Validiert alle Meta-Decks: Engine-validateDeck, keine verbotenen Karten, Namen aufgeloest. Aufruf: node test/decks.meta.test.js
const RB = require('./load'), C = RB.Cards; let bad = 0;
const metas = Object.values(C.decks).filter(d => d.group === 'Meta');
console.log('Meta decks:', metas.length);
for (const d of metas) {
  const v = C.validateDeck(d), ban = C.bannedIn(d), n = d.main.reduce((a, m) => a + m.qty, 0);
  const ok = v.ok && !ban.length && !d.note && n === 40;
  if (!ok) bad++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + d.id.padEnd(40) + n + ' cards ' + (v.errors.length ? v.errors.join(' | ') : '') + (ban.length ? ' BANNED:' + ban : '') + (d.note ? ' NOTE:' + d.note : ''));
}
console.log('Non-meta decks with banned cards:', Object.values(C.decks).filter(d => d.group !== 'Meta' && d.banned).map(d => d.id + ' [' + d.banned + ']').join('; ') || 'none');
process.exit(bad ? 1 : 0);
