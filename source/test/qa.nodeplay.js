// QA Node-Playtest: AI vs AI ueber alle Deck-Paarungen mit Pruefungen. node test/qa.nodeplay.js [--games N] [--level normal|leicht|schwer] [--seed0 S] [--slice i/n] [--out file.json]
const RB = require('./load'), E = RB.Engine;
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const N = +arg('games', 40), level = arg('level', 'normal'), SEED0 = +arg('seed0', 5000), MAXSTEPS = +arg('maxsteps', 6000), outFile = arg('out', null);
const [si, sn] = String(arg('slice', '0/1')).split('/').map(Number);
const deckIds = Object.keys(RB.Cards.decks);
// Spielplan: Runden aus Zufallspermutation -> jedes Deck in jeder Runde einmal (N=59*k/2 => alle Decks >= k mal)
let rs = 777; const rnd = n => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return (rs >> 4) % n; };
const sched = []; while (sched.length < 400) { const p = deckIds.slice(); for (let i = p.length - 1; i > 0; i--) { const j = rnd(i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i + 1 < p.length; i += 2) sched.push([p[i], p[i + 1]]); sched.push([p[p.length - 1], deckIds[rnd(deckIds.length)]]); }
const findings = [], stats = { games: 0, ended: 0, steps: 0, ms: 0, byDeck: {}, wins: [0, 0] };
const addF = (k, g, msg) => { findings.push({ kind: k, game: g.i, seed: g.seed, decks: g.decks, step: g.step, msg: String(msg).slice(0, 300), tail: g.s ? g.s.log.slice(-8).map(e => 't' + e.turn + ' ' + e.text.slice(0, 110)) : undefined }); };
const norm = t => String(t).replace(/\d+/g, '#');
function leakCheck(s, me, g) {
  const v = E.viewFor(s, me), opp = 1 - me, op = v.players[opp];
  for (const c of op.hand) if (Object.keys(c).sort().join() !== 'hidden,id,owner') return 'opp hand card exposes fields: ' + Object.keys(c);
  for (const z of ['deck', 'runeDeck']) for (const c of v.players[opp][z]) if (c.defId || c.name) return 'opp ' + z + ' exposes defId';
  for (const c of v.players[me].deck) if (c.defId) return 'own deck exposes defId';
  const hid = new Set(); for (const c of s.players[opp].hand) hid.add(c.id); for (const c of s.players[opp].deck) hid.add(c.id); for (const c of s.players[me].deck) hid.add(c.id);
  for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h.owner === opp) hid.add(h.id);
  // oeffentlich sichtbare Karten ausnehmen (Chain-Karten, Trash/Banished/Board enthalten ihre ids legitim)
  const pub = new Set(); const mark = c => c && pub.add(c.id);
  for (const p of s.players) { for (const z of ['trash', 'base', 'banished']) p[z].forEach(mark); }
  s.battlefields.forEach(b => { b.units.forEach(mark); (b.gear || []).forEach(mark); }); s.chain.forEach(it => mark(it.card));
  for (const id of pub) hid.delete(id);
  const cc = v.comp || {}; for (const id of hid) if (cc[id]) return 'comp (card info) exposes hidden card ' + id;
  for (const e of v.events) if (e.cards && e.cards.length && e.type !== 'reveal' && e.player !== me && !e.pub) return 'event ' + e.type + ' of opp exposes cards ' + JSON.stringify(e.cards).slice(0, 80);   const v2 = Object.assign({}, v); delete v2.events; const str = JSON.stringify(v2, (k, x) => k === 'showed' ? undefined : x);   // showed = oeffentlich gezeigte Show-Off-Karte for (const id of hid) { const re = new RegExp('"id":"' + id + '"[^}]*"defId"'); if (re.test(str)) { const ix = str.search(re); return 'view exposes defId of hidden card ' + id + ' zone=' + (E.clone(s).players[opp].hand.some(c => c.id === id) ? 'hand' : 'deck/hid') + ' ctx=' + str.slice(Math.max(0, ix - 60), ix + 140); } }
  // Privates Log/Events
  for (const e of v.log) if (e.private !== undefined) return 'log entry keeps private flag';
  const dc = s.decision; if (dc && dc.player === opp && v.decision && !v.decision.waiting) return 'opp decision visible';
  if (v.decision && v.decision.waiting && Object.keys(v.decision).length > 3) return 'waiting decision exposes fields ' + Object.keys(v.decision);
  return null;
}
function boardCheck(s, g) {
  if (s.chain.length || s.phase === 'gameover' || (s.pendingTriggers && s.pendingTriggers.length) || (s.tasks && s.tasks.length)) return;
  if (s.decision && !/^(main|priority)$/.test(s.decision.kind)) return;
  const us = [].concat(s.players[0].base, s.players[1].base, ...s.battlefields.map(b => b.units));
  for (const u of us) { if (!u.defId || RB.Cards.defs[u.defId].type !== 'unit') continue; if (!RB.Cards.defs[u.defId]) continue;
    let m; try { m = E.getMight(s, u); } catch (e) { continue; }
    if (m < 0) addF('negMight', g, u.defId + ' might ' + m);
    
    if (u.damage >= m && m > 0 && u.damage > 0) addF('deadUnitAlive', g, u.defId + ' damage ' + u.damage + ' >= might ' + m + ' at ' + u.zone);
  }
}
function playGame(i) {
  const [d0, d1] = sched[(i * sn + si) % sched.length]; const seed = SEED0 + i * sn + si;
  const g = { i: i * sn + si, seed, decks: d0 + ' vs ' + d1, step: 0 }; stats.games++;
  for (const d of [d0, d1]) { stats.byDeck[d] = stats.byDeck[d] || { n: 0, w: 0 }; stats.byDeck[d].n++; }
  let s, t0 = Date.now();
  try { s = E.createGame({ seed, quickStart: (g.i % 8) !== 7, players: [{ deckId: d0 }, { deckId: d1 }] }); } catch (e) { addF('exception', g, 'createGame ' + e.stack); return; }
  g.s = s; let lastPts = [0, 0], logLen = 0, sameTxt = '', sameN = 0, scoreSeen = {}, noProg = 0, lastSig = '';
  try {
    while (s.phase !== 'gameover' && g.step++ < MAXSTEPS) {
      const d = s.decision; if (!d) { addF('noDecision', g, 'phase ' + s.phase); break; }
      const p = d.player; let a;
      a = RB.AI.chooseAction(s, p, level);
      if (RB.AI.lastError) { addF('aiError', g, RB.AI.lastError.stack || RB.AI.lastError); RB.AI.lastError = null; }
      const pre = s.log.length ? s.log[s.log.length - 1].n : 0, preEv = s.evSeq || 0;
      const r = E.applyAction(s, p, a);
      if (!r.ok) { addF('aiIllegal', g, d.kind + ' ' + JSON.stringify(a).slice(0, 120) + ' -> ' + r.error); const la = E.legalActions(s, p).filter(x => x.type !== 'concede'); const alt = la.find(x => E.applyAction(E.clone(s), p, x).ok); if (!alt) { addF('stuck', g, 'no applicable action, decision ' + d.kind); break; } E.applyAction(s, p, alt); }
      const errs = E.checkInvariants(s); if (errs.length) { addF('invariant', g, errs.slice(0, 3).join('; ')); break; }
      for (const it of s.chain) if (typeof it.trigger !== 'string' || typeof it.why !== 'string') { addF('chainMeta', g, JSON.stringify({ t: it.type, def: it.defId, trigger: it.trigger, why: it.why })); }
      // Punkte
      const newLog = s.log.filter(e => e.n > pre);
      for (const e of newLog) {
        // (Doppelpunkt je Battlefield/Zug wird unten ueber Score-Events mit bf-Id geprueft; gleichnamige Battlefields gibt es in Spiegel-Matches)
        const t = norm(e.text); if (t === sameTxt) { if (++sameN === 12) addF('repeatLog', g, 'x12: ' + e.text); } else { sameTxt = t; sameN = 1; }
      }
      for (const ev of (s.events || []).filter(x => x.n > preEv && x.type === 'score' && x.to && (x.from === 'conquer' || x.from === 'hold'))) { const k = s.turn + '|' + ev.player + '|' + ev.to; if (scoreSeen[k]) addF('doubleScore', g, 'bf ' + ev.to + ' scored twice by player ' + ev.player + ' in turn ' + s.turn); scoreSeen[k] = 1; }
      const gained = [0, 1].map(q => s.players[q].points - lastPts[q]);
      const logged = [0, 0]; for (const e of newLog) if (e.kind === 'score') { const m = /(\d+)\/\d+\)\.$/.exec(e.text); if (m && /scores by|gains \d+ point/.test(e.text)) { const prev = logged[e.player] ? 1 : 0; logged[e.player] += 1; } }
      for (const q of [0, 1]) { if (s.players[q].points < lastPts[q] && !/Removed/.test('')) addF('pointsDecreased', g, 'player ' + q + ' ' + lastPts[q] + '->' + s.players[q].points); if (gained[q] > 0 && !newLog.some(e => e.player === q && e.kind === 'score' && /scores|gains/.test(e.text))) addF('unloggedPoints', g, 'player ' + q + ' +' + gained[q]); if (gained[q] > 3) addF('bigPointJump', g, 'player ' + q + ' +' + gained[q] + ' in one action'); }
      lastPts = s.players.map(q => q.points);
      if (s.players.some(q => q.points > E.winScore(s) + 0)) addF('overWin', g, JSON.stringify(s.players.map(q => q.points)));
      if (g.step % 4 === 0) { const lk = leakCheck(s, g.step % 8 === 0 ? 0 : 1, g); if (lk) { addF('leak', g, lk); } boardCheck(s, g); }
      // Stall: gleiche Signatur
      if (g.step % 200 === 0) { const sig = JSON.stringify([s.turn, s.phase, lastPts]); if (sig === lastSig) { addF('stall', g, 'no progress in 200 steps, decision ' + d.kind); break; } lastSig = sig; }
    }
  } catch (e) { addF('exception', g, e.stack); }
  if (s.phase === 'gameover') { stats.ended++; stats.wins[s.winner]++; const w = s.winner === 0 ? d0 : d1; stats.byDeck[w].w++; } else if (!findings.some(f => f.game === g.i && /stall|stuck|exception|noDecision/.test(f.kind))) addF('noEnd', g, 'turn ' + s.turn + ' phase ' + s.phase + ' steps ' + g.step + ' pts ' + s.players.map(q => q.points));
  stats.steps += g.step; stats.ms += Date.now() - t0;
  g.turn = s.turn; (stats.turns = stats.turns || []).push(s.turn);
}
for (let i = 0; i < N; i++) { playGame(i); if (process.stdout.isTTY || i % 10 === 9) process.stderr.write('.'); }
const byKind = findings.reduce((a, f) => (a[f.kind] = (a[f.kind] || 0) + 1, a), {});
const out = { stats: Object.assign({}, stats, { ai: RB.AI.stats }), byKind, findings: findings.slice(0, 400) };
if (outFile) require('fs').writeFileSync(outFile, JSON.stringify(out));
console.log('\nslice ' + si + '/' + sn + ': ' + stats.games + ' games, ' + stats.ended + ' ended, avg steps ' + Math.round(stats.steps / stats.games) + ', ' + Math.round(stats.ms / stats.games) + ' ms/game, findings ' + JSON.stringify(byKind) + ' wins ' + stats.wins);
findings.slice(0, 12).forEach(f => console.log('  ' + f.kind + ' g' + f.game + ' seed ' + f.seed + ' ' + f.decks + ' step ' + f.step + ': ' + f.msg + (process.env.TAIL && f.tail ? '\n      ' + f.tail.join('\n      ') : '')));
