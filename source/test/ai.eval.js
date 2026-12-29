// Self-play ueber gemischte Meta-Decks. node test/ai.eval.js [games=64] [level=normal] [opp=old|v28[:level]] [from=0]
//   z.B. node test/ai.eval.js 100 expert v28        (neu 'expert' gegen v28 'normal'); ... expert self:schwer (gegen Hard)
// Misst Siegrate, sinnlose Buffs, Zuege mit verschwendetem Mana (Zugende trotz spielbarer Einheit/Gear), Spiellaenge, Rechenzeit.
const fs = require('fs'), path = require('path');
const RB = require('./load'), E = RB.Engine;
const N = +(process.argv[2] || 64), LEVEL = process.argv[3] || 'normal', OPP = (process.argv[4] || 'old').split(':'), FROM = +(process.argv[5] || 0);
const OPPLEVEL = OPP[1] || 'normal';
function loadFixture(f) {
  const src = fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
  const root = { RB: Object.create(RB) };
  new Function('globalThis', src)(root);
  return root.RB.AI;
}
const NEW = RB.AI, SELF = OPP[0] === 'self', OLD = SELF ? NEW : loadFixture('ai.' + OPP[0] + '.js'), isBuff = NEW.isTempBuff;
if (process.env.EXP) Object.assign(NEW.expert, JSON.parse(process.env.EXP));
if (process.env.XP) Object.assign(NEW.xp, JSON.parse(process.env.XP));
// MS=n: Zeitbudget nur fuer die Expert-Entscheidungen (Gegner behaelt sein Standardbudget)
const MS = +(process.env.MS || 0);
if (process.env.W) Object.assign(NEW.W, JSON.parse(process.env.W));
const ids = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
const zero = () => ({ w: 0, l: 0, d: 0, buffs: 0, pointless: 0, mainBuffs: 0, spells: 0, turns: 0, wasted: 0, ms: 0, n: 0, maxMs: 0 });
const T = { new: zero(), old: zero() };
let unfinished = 0, errors = 0, turnsTotal = 0;
const canDeploy = (s, p) => E.legalActions(s, p).some(a => a.type === 'play' && a.to === 'base' && !a.accelerate && (c => c && RB.Cards.defs[c.defId].type !== 'spell')(s.players[p].hand.concat(s.players[p].championZone || []).find(x => x.id === a.cardId)));
for (let g = FROM; g < FROM + N; g++) {
  // Spiele paarweise: gleiche Decks und gleicher Seed, Sitze getauscht
  const k = g >> 1, i = k % ids.length, j0 = (i + 1 + (Math.floor(k / ids.length) * 3 + k * 5) % (ids.length - 1)) % ids.length;
  const a = ids[i], b = ids[j0 === i ? (i + 1) % ids.length : j0];
  const newSeat = g % 2;
  const who = p => (p === newSeat ? 'new' : 'old');
  NEW.seed(100 + g); OLD.seed(100 + g);
  let s, steps = 0, casts = [], sdTurn = new Set();
  const flush = () => { for (const c of casts) if (!c.sd && !sdTurn.has(c.turn)) T[who(c.p)].pointless++; casts = []; };
  try {
    s = E.createGame({ seed: 9000 + k, quickStart: true, players: [{ deckId: a }, { deckId: b }] });
    let lastTurn = s.turn;
    while (s.phase !== 'gameover' && steps++ < 8000) {
      const d = s.decision; if (!d) throw new Error('no decision'); const p = d.player, t = T[who(p)];
      if (s.turn !== lastTurn) { flush(); sdTurn.clear(); lastTurn = s.turn; }
      if (s.showdown) sdTurn.add(s.turn);
      const lv = p === newSeat ? LEVEL : OPPLEVEL;
      NEW.limits = { ms: MS && lv === 'expert' ? MS : null, nodes: MS && lv === 'expert' ? 1e9 : null };
      const t0 = Date.now();
      const act = (p === newSeat ? NEW : OLD).chooseAction(s, p, lv);
      const dt = Date.now() - t0; t.ms += dt; t.n++; if (dt > t.maxMs) t.maxMs = dt;
      if (act.type === 'endTurn') { t.turns++; if (canDeploy(s, p)) t.wasted++; }
      if (act.type === 'play') {
        const c = s.players[p].hand.find(x => x.id === act.cardId);
        if (c && RB.Cards.defs[c.defId].type === 'spell') {
          t.spells++;
          if (isBuff(c.defId)) { t.buffs++; if (!s.showdown) t.mainBuffs++; casts.push({ p, turn: s.turn, sd: !!s.showdown }); }
        }
      }
      const r = E.applyAction(s, p, act);
      if (!r.ok) throw new Error('rejected ' + r.error);
    }
    flush();
    if (s.phase !== 'gameover') { unfinished++; continue; }
    turnsTotal += s.turn;
    if (s.winner == null) T.new.d++, T.old.d++;
    else if (who(s.winner) === 'new') { T.new.w++; T.old.l++; } else { T.old.w++; T.new.l++; }
    console.log(`game ${g} ${a} vs ${b} seat ${newSeat}: ${s.winner == null ? 'draw' : who(s.winner)} turns ${s.turn}`);
  } catch (e) { errors++; console.log('ERROR game', g, a, b, e.message.slice(0, 160)); }
}
const done = T.new.w + T.new.l + T.new.d;
console.log('SUMMARY ' + JSON.stringify({ games: N, done, unfinished, errors, turnsTotal, T, fallbacks: NEW.stats.fallbacks, aiErrors: NEW.stats.errors }));
console.log(`games ${N} finished ${done} unfinished ${unfinished} errors ${errors} | NEW ${LEVEL} vs ${OPP[0]} ${OPPLEVEL}: ${T.new.w}-${T.new.l} (${(100 * T.new.w / Math.max(1, T.new.w + T.new.l)).toFixed(1)}%) | avg turns ${(turnsTotal / Math.max(1, done)).toFixed(1)}`);
for (const k of ['old', 'new']) console.log(`${k.toUpperCase()}: spells ${T[k].spells}, temp-buffs ${T[k].buffs}, outside showdown ${T[k].mainBuffs}, pointless ${T[k].pointless}, wasted-mana turns ${T[k].wasted}/${T[k].turns} (${(100 * T[k].wasted / Math.max(1, T[k].turns)).toFixed(1)}%), ms/decision ${(T[k].ms / Math.max(1, T[k].n)).toFixed(0)} max ${T[k].maxMs}`);
if (NEW.lastError) console.log('lastError', NEW.lastError.stack);
process.exit(errors || unfinished ? 1 : 0);
