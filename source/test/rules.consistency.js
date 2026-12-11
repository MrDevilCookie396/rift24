// Konsistenz-Sweep: AI vs AI ueber vorgebaute Decks; an zufaelligen Zustaenden werden Invarianten geprueft, die checkInvariants nicht kennt.
// Lauf: node test/rules.consistency.js [games=150] [seed0=7000] [sampleEvery=6]
const RB = require('./load'), E = RB.Engine, I = E._, defs = RB.Cards.defs;
const N = +(process.argv[2] || 150), SEED0 = +(process.argv[3] || 7000), EVERY = +(process.argv[4] || 6), MAXSTEPS = 2500;
const deckIds = Object.keys(RB.Cards.decks);
let rs = 987654; const rnd = n => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs % n; };
const viol = {}; let checks = { acc: 0, cost: 0, ready: 0, chain: 0, self: 0 }, games = 0;
const bad = (kind, seed, msg) => { if (process.env.DBG && global.__dbg) global.__dbg(kind, msg); (viol[kind] = viol[kind] || []).push('seed ' + seed + ': ' + msg); };
const clone = s => E.clone(s);
const WORD = { play: 'play', attack: 'attack', defend: 'defend', conquer: 'conquer', hold: 'hold' };

function checkAccelerate(s, p, seed) {   // jede bezahlbare Variante einer Karte mit (eigenem/verliehenem) Accelerate hat eine Accelerate-Variante
  const la = E.legalActions(s, p).filter(a => a.type === 'play'), by = {};
  for (const a of la) (by[a.cardId] = by[a.cardId] || []).push(a);
  for (const id in by) {
    const c = E.getCard ? E.getCard(s, id) : I.getCard(s, id), d = defs[c.defId]; if (d.type !== 'unit' || c.zone === 'hidden' && false) continue;
    const grants = I.grantedKws ? null : null;
    const has = d.keywords.Accelerate || E.hasAccelerate && E.hasAccelerate(s, p, c);
    if (!d.keywords.Accelerate && !I.grantsAccelerate(s, p, c)) continue;   // aufgedruckt oder verliehen (Rek'Sai, Breacher)
    for (const a of by[id]) {
      if (a.accelerate) continue; checks.acc++;
      const o = { to: a.to || null, accelerate: true, extra: !!a.extra, hidden: c.zone === 'hidden', alt: a.alt ? I.altCostOf(s, p, c) : null };
      let cost; try { cost = I.costOf(s, p, c, o); } catch (e) { continue; }
      if (!a.aura && I.canPay(s, p, cost, false) && !by[id].some(b => b.accelerate && b.to === a.to && !!b.extra === !!a.extra && !!b.alt === !!a.alt && !!b.aura === !!a.aura))
        bad('accelerate-missing', seed, defs[c.defId].name + ' in ' + c.zone + ' to ' + a.to + ' has no accelerate variant although payable');
    }
  }
}
function parsePaid(s, n0, name) {
  for (let i = s.log.length - 1; i >= 0 && s.log[i].n > n0; i--) { const m = s.log[i].text.indexOf('plays ' + name) >= 0 && /plays .* - paid: (.*)\.$/.exec(s.log[i].text); if (m) { const e = /(\d+) Energy/.exec(m[1]); let pw = 0; m[1].replace(/(\d+) Power/g, (_, n) => (pw += +n, '')); return { e: e ? +e[1] : 0, p: pw, src: / activated/.test(m[1]) }; } }
  return null;
}
function checkCosts(s, p, seed) {   // angezeigte Kosten (view.computed) und costOf = tatsaechlich abgebuchte Kosten; Accelerate -> bereit
  const la = E.legalActions(s, p).filter(a => a.type === 'play' && !a.aura && !a.alt);
  if (!la.length) return; const a = la[rnd(la.length)], c = I.getCard(s, a.cardId), d = defs[c.defId];
  const expect = I.costOf(s, p, c, { to: a.to || null, accelerate: !!a.accelerate, extra: !!a.extra, hidden: c.zone === 'hidden' });
  const s2 = clone(s), n0 = s2.log.length ? s2.log[s2.log.length - 1].n : 0;
  const hadSpecs = !!(d.targets && d.targets.length) || !!d.modes || !!d.xPower;
  const r = E.applyAction(s2, p, a); if (!r.ok) { bad('play-rejected', seed, 'legal action rejected: ' + d.name + ' ' + JSON.stringify(a) + ' ' + r.error); return; }
  if (c.zone === 'hand' && !a.accelerate && !a.extra) {   // view.computed.cost
    const v = E.viewFor(s, p), cc = v.computed[c.id] && v.computed[c.id].cost;
    if (cc && (cc.energy !== expect.energy || cc.power !== expect.power) && !a.to) bad('computed-cost', seed, d.name + ' computed ' + JSON.stringify(cc) + ' vs costOf ' + expect.energy + '/' + expect.power);
  }
  if (hadSpecs) return;   // Kosten koennen von den gewaehlten Zielen abhaengen (targetCostAura)
  const paid = parsePaid(s2, n0, d.name);
  if (paid && !paid.src && !s2.payHint) { checks.cost++; const pe = expect.energy, pp = expect.power + expect.any;
    if (paid.e !== pe || paid.p !== pp) bad('cost-mismatch', seed, d.name + ' (' + c.zone + (a.accelerate ? ', accelerate' : '') + (a.extra ? ', extra' : '') + ') expected ' + pe + 'E/' + pp + 'P, paid ' + paid.e + 'E/' + paid.p + 'P'); }
  if (d.type === 'unit' && a.accelerate) { const u = I.getCard(s2, c.id); if (u && (u.zone === 'base' || /^bf/.test(u.zone))) { checks.ready++; if (u.exhausted) bad('accelerate-not-ready', seed, d.name + ' accelerated but entered exhausted'); } }
}
function checkChain(s, seed) {
  for (const it of s.chain) {
    checks.chain++;
    if (typeof it.trigger !== 'string' || typeof it.why !== 'string' || !it.why) bad('chain-meta', seed, 'chain item without trigger/why: ' + it.kind + ' ' + it.defId);
    if (it.kind === 'trigger' && it.ev && it.cardId) {   // "When I <x>" loest nur fuer die eigene Karte aus
      const d = defs[it.defId], hook = d && d.triggers && d.triggers[it.abilityIndex]; if (!hook || d.type !== 'unit') continue;
      const w = WORD[hook.on]; if (!w || !new RegExp('When I ' + w + '\\b', 'i').test(d.text || '') || new RegExp('When (you|another|a friendly|an enemy|any)[^.]*\\b' + w, 'i').test(d.text || '')) continue;
      if (d.triggers.filter(t => t.on === hook.on).length > 1) continue; checks.self++;
      const ev = it.ev; const ok = (hook.on === 'conquer' || hook.on === 'hold') ? (ev.bf === undefined || ev.bf === (I.getCard(s, it.cardId) || {}).zone || !I.getCard(s, it.cardId)) : (ev.cardId === undefined || ev.cardId === it.cardId);
      if (!ok) bad('when-i-foreign', seed, d.name + ' "When I ' + w + '" triggered by ' + JSON.stringify({ cardId: ev.cardId, bf: ev.bf }));
    }
  }
}
for (let g = 0; g < N; g++) {
  const seed = SEED0 + g, d0 = deckIds[rnd(deckIds.length)], d1 = deckIds[rnd(deckIds.length)]; let s, steps = 0;
  try {
    s = E.createGame({ seed, quickStart: true, players: [{ deckId: d0 }, { deckId: d1 }] });
    while (s.phase !== 'gameover' && steps++ < MAXSTEPS) {
      const d = s.decision; if (!d) throw new Error('no decision'); const p = d.player;
      if (d.kind === 'main' && steps % EVERY === 0) {
        try { checkAccelerate(s, p, seed); checkCosts(s, p, seed); } catch (e) { bad('check-crash', seed, e.stack.split('\n').slice(0, 3).join(' | ')); }
      }
      checkChain(s, seed);
      const a = RB.AI.chooseAction(s, p, 'leicht'); const r = E.applyAction(s, p, a);
      if (!r.ok) { const la = E.legalActions(s, p).filter(x => x.type !== 'concede' && x.type !== 'undo'); const alt = la.find(x => E.applyAction(clone(s), p, x).ok); if (!alt) throw new Error('stuck: ' + r.error + ' ' + JSON.stringify(a)); E.applyAction(s, p, alt); }
      if (E.checkInvariants) { const errs = E.checkInvariants(s); if (errs.length) throw new Error('invariant: ' + errs.slice(0, 2).join('; ')); }
    }
    games++;
  } catch (e) { bad('crash', seed, d0 + ' vs ' + d1 + ' step ' + steps + ': ' + e.message.slice(0, 200)); }
}
const kinds = Object.keys(viol);
console.log('consistency: ' + games + '/' + N + ' games, checks ' + JSON.stringify(checks) + ', violation kinds: ' + (kinds.join(', ') || 'none'));
for (const k of kinds) { const uniq = [...new Set(viol[k].map(x => x.replace(/^seed \d+: /, '')))]; console.log(' ' + k + ' x' + viol[k].length + ' (' + uniq.length + ' distinct)'); uniq.slice(0, 8).forEach(u => console.log('    ' + viol[k].find(x => x.endsWith(u)))); }
process.exit(kinds.length ? 1 : 0);
