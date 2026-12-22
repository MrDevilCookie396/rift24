// 2v2: team-bewusstes KI-Paar gegen naives Paar (gleiche KI mit teamAware=false). node test/ai.2v2.js [games=30] [level=normal]
// Prueft zusaetzlich: das team-bewusste Paar schadet dem Mitspieler nie durch eine eigene Zielwahl/Aktion (assert).
const fs = require('fs'), path = require('path');
const RB = require('./load'), E = RB.Engine;
const args = process.argv.slice(2), N = +(args[0] || 30), LEVEL = args[1] || 'normal';
function instance() { const root = { RB: Object.create(RB) }; new Function('globalThis', fs.readFileSync(path.join(__dirname, '../src/ai.js'), 'utf8'))(root); return root.RB.AI; }
const AWARE = RB.AI, NAIVE = instance(); NAIVE.teamAware = false;
const names = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
function table(seed) {
  let r = seed * 7919 + 13; const rnd = n => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 16) % n; };
  for (let t = 0; t < 500; t++) { const ids = [0, 1, 2, 3].map(() => names[rnd(names.length)]); if (!E.teamDeckErrors(ids.map(i => RB.Cards.decks[i])).length) return ids; }
  throw new Error('no legal table');
}
const res = { aware: 0, naive: 0 }; const st = { invites: 0, inviteUses: 0, fire: { aware: 0, naive: 0 }, pts: { aware: 0, naive: 0 } };
let errors = 0, unfinished = 0, turns = 0; const fires = [];
for (let g = 0; g < N; g++) {
  const k = g >> 1, ids = table(k + 1), team = g % 2;          // paarweise: gleicher Tisch, Teams getauscht
  const who = p => (p % 2 === team ? 'aware' : 'naive');
  AWARE.seed(100 + g); NAIVE.seed(100 + g);
  try {
    const s = E.createGame({ seed: 4000 + k, quickStart: true, players: ids.map((d, i) => ({ deckId: d, name: 'P' + (i + 1) })) });
    let steps = 0;
    while (s.phase !== 'gameover' && steps++ < 12000) {
      const d = s.decision; if (!d) throw new Error('no decision'); const p = d.player;
      const act = (who(p) === 'aware' ? AWARE : NAIVE).chooseAction(s, p, LEVEL);
      if (act.type === 'invite') st.invites++;
      if (d.context === 'invite' && act.type !== 'pass') st.inviteUses++;
      // Friendly Fire: nach der Aktion (alle passen) steht der Mitspieler schlechter da UND es gab eine harmlose Alternative.
      if (d.kind === 'targets' || d.kind === 'option' || act.type === 'play' || act.type === 'activate') {
        const harm = x => {
          const c = E.clone(s, { noLog: true }); c.simZ = true;
          if (!E.applyAction(c, p, x).ok) return null;
          for (let i = 0; i < 20 && c.phase !== 'gameover' && c.decision && c.decision.kind === 'priority' && c.chain.length; i++) if (!E.applyAction(c, c.decision.player, { type: 'pass' }).ok) break;
          return AWARE.harmsMate(s, c, p);
        };
        if (harm(act)) {
          let alt = [];
          if (d.kind === 'priority') alt = [{ type: 'pass' }];
          else if (d.kind === 'main') alt = null;                       // Zugende ist immer moeglich
          else if (d.kind === 'option') alt = d.options.map((_, i) => ({ type: 'option', index: i }));
          else alt = (d.candidates || []).map(id => ({ type: 'choose', ids: [id] })).concat([{ type: 'choose', ids: [] }]);
          if (d.canCancel && alt && !s.showdown) alt.push({ type: 'cancel' });
          if (!alt || alt.some(x => harm(x) === false)) { st.fire[who(p)]++; if (who(p) === 'aware') fires.push({ g, prompt: d.prompt, act, card: (E._.getCard(s, act.cardId || d.forCard) || {}).defId, d: { min: d.min, max: d.max, cancel: d.canCancel, c: (d.candidates || []).map(id => { const c = E._.getCard(s, id); return c && id + ':' + c.defId + ':' + c.controller + ':' + c.zone; }) }, p }); }
        }
      }
      const r = E.applyAction(s, p, act);
      if (!r.ok) throw new Error('rejected ' + r.error + ' ' + JSON.stringify(act).slice(0, 100));
      const inv = E.checkInvariants(s); if (inv.length) throw new Error('invariant ' + inv[0]);
    }
    if (s.phase !== 'gameover') { unfinished++; console.log('unfinished', g); continue; }
    turns += s.turn;
    const wt = s.winnerTeam; res[wt === team ? 'aware' : 'naive']++;
    st.pts.aware += s.players[team].points; st.pts.naive += s.players[1 - team].points;
    console.log(`game ${g} seats ${ids.join(',')} aware=team${team} winner=team${wt} ${s.players[0].points}:${s.players[1].points} turns ${s.turn}`);
  } catch (e) { errors++; console.log('ERROR game', g, e.stack.split('\n').slice(0, 4).join(' | ')); }
}
for (const f of fires) console.log('FRIENDLY FIRE', JSON.stringify(f));
const n = res.aware + res.naive;
console.log(`2v2 games ${N} finished ${n} unfinished ${unfinished} errors ${errors} level ${LEVEL} | team-aware ${res.aware} - naive ${res.naive} | avg points ${(st.pts.aware / n).toFixed(1)}:${(st.pts.naive / n).toFixed(1)} | avg turns ${(turns / n).toFixed(1)}`);
console.log(`friendly-fire choices: aware ${st.fire.aware}, naive ${st.fire.naive} | invites ${st.invites}, invite actions ${st.inviteUses} | AI errors ${AWARE.stats.errors}+${NAIVE.stats.errors} fallbacks ${AWARE.stats.fallbacks}+${NAIVE.stats.fallbacks}`);
if (AWARE.lastError) console.log('lastError', AWARE.lastError.stack);
process.exit(errors || unfinished || fires.length || AWARE.stats.errors ? 1 : 0);
