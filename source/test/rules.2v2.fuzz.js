// 2v2 fuzz: random legal actions (or RB.AI with --ai) on random 4-deck tables; no engine errors, invariants hold after every action.
// node test/rules.2v2.fuzz.js [games] [--ai] [--seed N]
const RB = require('./load'), E = RB.Engine;
const args = process.argv.slice(2), GAMES = +args.find(a => /^\d+$/.test(a)) || 40, AI = args.indexOf('--ai') >= 0;
const BASE = args.indexOf('--seed') >= 0 ? +args[args.indexOf('--seed') + 1] : 1;
const names = Object.keys(RB.Cards.decks);
function table(rnd) {
  for (let t = 0; t < 500; t++) { const ids = [0, 1, 2, 3].map(() => names[rnd(names.length)]); if (!E.teamDeckErrors(ids.map(i => RB.Cards.decks[i])).length) return ids; }
  throw new Error('no legal table');
}
let fails = 0, actions = 0, finished = 0; const wins = [0, 0];
for (let g = BASE; g < BASE + GAMES; g++) {
  let r = g * 7919 + 13; const rnd = n => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 16) % n; };
  const ids = table(rnd);
  let step = 0, last = null, s;
  try {
    s = E.createGame({ seed: g, players: ids.map((d, i) => ({ deckId: d, name: 'P' + (i + 1) })), quickStart: g % 2 === 0 });
    for (; step < 6000 && s.phase !== 'gameover'; step++) {
      const p = s.decision.player;
      let act = null;
      if (AI) act = RB.AI.chooseAction(s, p, 'leicht');
      const d = s.decision;
      if (!act && d.kind === 'targets') { const c = d.candidates.slice(), n = d.min + rnd(Math.max(1, d.max - d.min + 1)), ids = []; while (ids.length < n && c.length) ids.push(c.splice(rnd(c.length), 1)[0]); act = { type: 'choose', ids }; }
      if (!act && d.kind === 'mulligan') act = { type: 'choose', ids: rnd(2) ? [d.candidates[0]] : [] };
      if (!act) {
        const L = E.legalActions(s, p).filter(x => x.type !== 'concede');
        if (!L.length) throw new Error('no legal action for ' + p + ' ' + JSON.stringify(s.decision).slice(0, 300));
        const pl = L.filter(x => x.type !== 'endTurn' && x.type !== 'pass'); act = (pl.length && rnd(4)) ? pl[rnd(pl.length)] : L[rnd(L.length)];
      }
      last = act;
      const res = E.applyAction(s, p, act);
      if (!res.ok) { if (/Internal error/.test(res.error) || AI) throw new Error('rejected: ' + res.error + ' ' + JSON.stringify(act)); continue; }
      actions++;
      const errs = E.checkInvariants(s); if (errs.length) throw new Error('invariant: ' + errs.slice(0, 3).join('; '));
      if (step % 50 === 0) E.viewFor(s, p);
    }
    if (s.phase === 'gameover') { finished++; wins[s.winnerTeam]++; }
  } catch (e) { fails++; console.log('FAIL game', g, ids.join(' '), 'step', step, JSON.stringify(last), '\n ', (e.stack || e.message).split('\n').slice(0, 5).join('\n  '), s && s.log.slice(-4).map(x => x.text)); if (fails > 3) break; }
}
console.log('2v2 ' + (AI ? 'AI' : 'random') + ' fuzz: ' + GAMES + ' games, ' + finished + ' finished (team wins ' + wins.join('/') + '), ' + actions + ' actions, ' + fails + ' failures');
process.exit(fails ? 1 : 0);
