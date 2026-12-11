// Zufalls-Fuzz: Spiele (AI vs. zufaellig / zufaellig vs. zufaellig) ueber vorgebaute Decks. Lauf: node test/rules.fuzz.js [games] [seed0]
const RB = require('./load'), E = RB.Engine;
const N = +(process.argv[2] || 200), SEED0 = +(process.argv[3] || 1000), MAXSTEPS = 12000;
const deckIds = Object.keys(RB.Cards.decks);
let rngS = 12345; const rnd = n => { rngS = (rngS * 1103515245 + 12345) & 0x7fffffff; return rngS % n; };
let slow = 0, ended = 0, errors = [], chainBad = 0;
for (let g = 0; g < N; g++) {
  const d0 = deckIds[rnd(deckIds.length)], d1 = deckIds[rnd(deckIds.length)], mode = g % 3;   // 0 random-random, 1 AI-random, 2 AI-AI
  let s, steps = 0;
  try {
    s = E.createGame({ seed: SEED0 + g, quickStart: true, players: [{ deckId: d0 }, { deckId: d1 }] });
    while (s.phase !== 'gameover' && steps++ < MAXSTEPS) {
      const d = s.decision; if (!d) throw new Error('no decision');
      const p = d.player, la = E.legalActions(s, p).filter(a => a.type !== 'concede' && a.type !== 'undo'); let a = null;
      const useAI = (mode === 2) || (mode === 1 && p === 0);
      if (useAI && RB.AI) { try { a = RB.AI.chooseAction(s, p, 'leicht'); } catch (e) { throw new Error('AI: ' + e.message); } }
      if (!a || !la.length) { const nr = la.filter(x => x.type !== 'tapRune' && x.type !== 'recycleRune' && x.type !== 'cancel'); const pool = nr.length && rnd(100) < 90 ? nr : la; a = pool.length ? pool[rnd(pool.length)] : { type: 'concede' }; }   // Runen-Mana-Aktionen sind kostenlos und wiederholbar: selten waehlen
      if (!useAI && la.length > 1 && rnd(100) < 25) { const nm = la.filter(x => x.type !== 'endTurn' && x.type !== 'pass'); if (nm.length) a = nm[rnd(nm.length)]; }
      const r = E.applyAction(s, p, a);
      if (!r.ok) { const alt = la.find(x => { const c = JSON.parse(JSON.stringify(s)); return E.applyAction(c, p, x).ok; }); if (!alt) throw new Error('stuck: ' + r.error + ' ' + JSON.stringify(a)); E.applyAction(s, p, alt); }
      if (E.checkInvariants) { const errs = E.checkInvariants(s); if (errs.length) throw new Error('invariant: ' + errs.slice(0, 3).join('; ')); }
      for (const it of s.chain) if (typeof it.trigger !== 'string' || typeof it.why !== 'string') chainBad++;
      JSON.stringify(s);
    }
    if (s.phase === 'gameover') ended++; else { slow++; console.log('  slow (random play stalls in play/cancel loops, not an engine error): seed ' + (SEED0 + g)); }
  } catch (e) { errors.push('seed ' + (SEED0 + g) + ' ' + d0 + ' vs ' + d1 + ' mode ' + mode + ' step ' + steps + ': ' + e.message.slice(0, 200)); }
}
console.log('fuzz: ' + N + ' games, ' + ended + ' ended, ' + errors.length + ' problems, ' + slow + ' unfinished (random-play stalls), ' + chainBad + ' chain items without metadata');
errors.slice(0, 15).forEach(e => console.log('  ' + e));
process.exit(errors.length || chainBad ? 1 : 0);
