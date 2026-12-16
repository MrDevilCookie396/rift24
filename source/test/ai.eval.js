// Self-play: neue KI (src/ai.js) gegen alte KI (test/fixtures/ai.old.js). node test/ai.eval.js [games=64] [level=normal]
// Misst Siegrate und "sinnlose Buffs" (zeitweiliger Kampf-Buff ohne Showdown im gesamten Zug / ausserhalb eines Showdowns gewirkt).
const fs = require('fs'), path = require('path');
const RB = require('./load'), E = RB.Engine;
const N = +(process.argv[2] || 64), LEVEL = process.argv[3] || 'normal';
function loadOld() {
  const src = fs.readFileSync(path.join(__dirname, 'fixtures/ai.old.js'), 'utf8');
  const root = { RB: Object.create(RB) };
  new Function('globalThis', src)(root);
  return root.RB.AI;
}
const NEW = RB.AI, OLD = loadOld(), isBuff = NEW.isTempBuff;
const ids = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
const T = { new: { w: 0, l: 0, d: 0, buffs: 0, pointless: 0, mainBuffs: 0, spells: 0, reactBuffs: 0 }, old: { w: 0, l: 0, d: 0, buffs: 0, pointless: 0, mainBuffs: 0, spells: 0, reactBuffs: 0 } };
let unfinished = 0, errors = 0;
for (let g = 0; g < N; g++) {
  const a = ids[g % ids.length], b = ids[(g * 7 + 3) % ids.length === g % ids.length ? (g + 1) % ids.length : (g * 7 + 3) % ids.length];
  const newSeat = g % 2;           // Sitz der neuen KI wechselt
  const who = p => (p === newSeat ? 'new' : 'old');
  const ai = p => (p === newSeat ? NEW : OLD);
  NEW.seed(100 + g); OLD.seed(100 + g);
  let s, steps = 0, casts = [], sdTurn = new Set();
  const flush = () => { for (const c of casts) if (!c.sd && !sdTurn.has(c.turn)) T[who(c.p)].pointless++; casts = []; };
  try {
    s = E.createGame({ seed: 9000 + g, quickStart: true, players: [{ deckId: a }, { deckId: b }] });
    let lastTurn = s.turn;
    while (s.phase !== 'gameover' && steps++ < 8000) {
      const d = s.decision; if (!d) throw new Error('no decision'); const p = d.player;
      if (s.turn !== lastTurn) { flush(); sdTurn.clear(); lastTurn = s.turn; }
      if (s.showdown) sdTurn.add(s.turn);
      const act = ai(p).chooseAction(s, p, LEVEL);
      if (act.type === 'play') {
        const c = s.players[p].hand.find(x => x.id === act.cardId);
        if (c && RB.Cards.defs[c.defId].type === 'spell') {
          T[who(p)].spells++;
          if (isBuff(c.defId)) { T[who(p)].buffs++; if (!s.showdown) T[who(p)].mainBuffs++; casts.push({ p, turn: s.turn, sd: !!s.showdown }); }
        }
      }
      const r = E.applyAction(s, p, act);
      if (!r.ok) throw new Error('rejected ' + r.error);
    }
    flush();
    if (s.phase !== 'gameover') { unfinished++; continue; }
    if (s.winner == null) T.new.d++, T.old.d++;
    else if (who(s.winner) === 'new') { T.new.w++; T.old.l++; } else { T.old.w++; T.new.l++; }
  } catch (e) { errors++; console.log('ERROR game', g, a, b, e.message.slice(0, 160)); }
}
const done = T.new.w + T.new.l + T.new.d;
console.log(`games ${N} finished ${done} unfinished ${unfinished} errors ${errors} level ${LEVEL}`);
console.log(`NEW AI: wins ${T.new.w} losses ${T.new.l} draws ${T.new.d} winrate ${(100 * T.new.w / Math.max(1, T.new.w + T.new.l)).toFixed(1)}%`);
for (const k of ['old', 'new']) console.log(`${k.toUpperCase()}: spells cast ${T[k].spells}, temp-buff casts ${T[k].buffs}, buffs outside showdown ${T[k].mainBuffs}, pointless buffs (no showdown all turn) ${T[k].pointless}`);
process.exit(errors || unfinished ? 1 : 0);
