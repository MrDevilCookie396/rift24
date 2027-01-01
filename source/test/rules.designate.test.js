// Einheit, die per Hidden/Reaction in einen laufenden Kampf gespielt wird: 'When I defend' loest genau EINMAL aus (Teemo, Strategist). node test/rules.designate.test.js
let fails = 0;
const U = require('./rules.util'); const { E, I } = U;
for (const seed of [3, 7, 11]) {
  const s = U.newGame(seed), B = s.active, A = 1 - B;
  for (const p of [A, B]) { for (const d of ['Fury','Calm','Mind','Body','Chaos','Order']) s.players[p].pool.power[d] = 5; s.players[p].pool.energy = 10; }
  const X = U.put(s, A, 'teemo_strategist'.replace('teemo_strategist','kinkou_initiate') , 'bf0'); s.battlefields[0].controller = A;
  const T = I.newCard(s, 'teemo_strategist', A, 'hidden'); T.controller = A; T.hiddenAt = 'bf0'; T.hiddenTurn = 0; s.battlefields[0].hidden = [T];
  const Y = U.put(s, B, 'kinkou_initiate', 'base');
  const seen = new Set(); let teemoTrig = 0, played = false, log = [];
  const scan = () => { for (const c of s.chain) if (!seen.has(c.id)) { seen.add(c.id); log.push((c.trigger||c.kind||'?') + ':' + (c.sourceId===T.id||c.cardId===T.id?'TEEMO':'') + ':' + (c.why||'')); if ((c.sourceId === T.id) && c.trigger === 'defend') teemoTrig++; } };
  let r = E.applyAction(s, B, { type: 'move', ids: [Y.id], to: 'bf0' }); if (!r.ok) { const la = E.legalActions(s, B).filter(a => a.type === 'move'); r = E.applyAction(s, B, la.find(a => (a.ids||[]).includes(Y.id) && a.to === 'bf0') || la[0]); }
  for (let i = 0; i < 80 && s.decision; i++) { scan(); const d = s.decision, la = E.legalActions(s, d.player);
    let a = null; if (!played && d.player === A) { a = la.find(x => x.type === 'play' && x.cardId === T.id); if (a) played = true; }
    a = a || la.find(x => x.type === 'pass') || la.find(x=>x.type==='option') || la[0]; if (!a) break; E.applyAction(s, d.player, a); if (!s.showdown && played && !s.chain.length) break; }
  scan(); const ok = played && teemoTrig === 1; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + 'seed ' + seed + ': defend triggers ' + teemoTrig); 
}

console.log(fails ? fails + ' failed' : 'ALL PASS'); process.exit(fails ? 1 : 0);
