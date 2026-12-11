// QA: KI-Qualitaet aus AI-vs-AI-Partien. node test/qa.aiquality.js [--games N] [--seed0 S]
const RB = require('./load'), E = RB.Engine, D = RB.Cards.defs;
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const N = +arg('games', 40), SEED0 = +arg('seed0', 20000), ids = Object.keys(RB.Cards.decks);
const offered = {}, chosen = {}, sui = { n: 0, suicide: 0, games: 0, worst: [] }, selfKill = {}, endTurnWithMana = { n: 0, bad: 0 }, passUnforced = {};
for (let g = 0; g < N; g++) {
  const d0 = ids[(g * 7) % ids.length], d1 = ids[(g * 13 + 5) % ids.length];
  const s = E.createGame({ seed: SEED0 + g, quickStart: true, players: [{ deckId: d0 }, { deckId: d1 }] });
  let n = 0, gs = [0, 0];
  while (s.phase !== 'gameover' && n++ < 3000) {
    const d = s.decision, p = d.player, la = E.legalActions(s, p);
    const types = new Set(la.map(a => a.type)); for (const t of types) { const k = d.kind + ':' + t; offered[k] = (offered[k] || 0) + 1; }
    const a = RB.AI.chooseAction(s, p, 'normal'); const k = d.kind + ':' + a.type; chosen[k] = (chosen[k] || 0) + 1;
    if (d.kind === 'main' && a.type === 'endTurn') { const pl = s.players[p]; const playable = la.filter(x => x.type === 'play' || x.type === 'activate' || x.type === 'move').length; endTurnWithMana.n++; if (playable >= 2) endTurnWithMana.bad++; }
    const pre = s.log.length ? s.log[s.log.length - 1].n : 0;
    E.applyAction(s, p, a);
    const nl = s.log.filter(e => e.n > pre).map(e => e.text);
    // Selbstmord-Angriff: Angreifer verliert Einheiten, Verteidiger keine
    const ci = nl.findIndex(t => /^Combat at/.test(t));
    if (ci >= 0) { const deaths = nl.slice(ci).filter(t => / dies\.$/.test(t)); const m = /Combat at .*: Player (\d) \((\d+) damage\) vs Player (\d) \((\d+) damage\)/.exec(nl[ci]); const att = s.active; const am = deaths.filter(t => t.indexOf('(Player ' + (att + 1) + ')') >= 0).length, dm = deaths.length - am; sui.n++; if (am > 0 && dm === 0) { sui.suicide++; gs[att]++; } }
    // eigene Einheit durch eigenen Zauber/Faehigkeit gestorben (ohne Kampf)
    if (ci < 0) for (const t of nl) { const m = /\(Player (\d)\) dies\.$/.exec(t); if (m && +m[1] - 1 === p && a.type === 'play') { const c = (s.log.slice().reverse().find(e => e.n > pre && /plays /.test(e.text)) || {}).text || ''; const nm = (/plays (.+?)( \(|\s-|$)/.exec(c) || [])[1]; if (nm) selfKill[nm + ' kills own: ' + t.replace(/ \(Player.*/, '')] = (selfKill[nm + ' kills own: ' + t.replace(/ \(Player.*/, '')] || 0) + 1; } }
  }
  sui.games++; sui.worst.push(Math.max(...gs));
}
const o = Object.keys(offered).sort().map(k => k + ' offered ' + offered[k] + ' chosen ' + (chosen[k] || 0) + ' (' + Math.round(100 * (chosen[k] || 0) / offered[k]) + '%)');
console.log(o.join('\n'));
console.log('combats ' + sui.n + ', one-sided losses for attacker ' + sui.suicide + ' (' + Math.round(100 * sui.suicide / sui.n) + '%), games with >=3 such by one player: ' + sui.worst.filter(x => x >= 3).length + '/' + sui.games);
console.log('endTurn with >=2 other playable options: ' + endTurnWithMana.bad + '/' + endTurnWithMana.n);
console.log('own-unit kills by own play (top):'); Object.entries(selfKill).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([k, v]) => console.log('  ' + v + ' ' + k));
