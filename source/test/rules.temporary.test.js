// Temporary (CR 816.1): ausgeloeste Faehigkeit ueber die Kette -> man darf reagieren (z.B. Hidden-Karte spielen), bevor das Sprite stirbt. Lauf: node test/rules.temporary.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const SPRITE = Object.values(RB.Cards.defs).find(d => /^sprite/i.test(d.name) && d.keywords && d.keywords.Temporary);
const HID = Object.values(RB.Cards.defs).find(d => d.keywords && d.keywords.Hidden && d.id === 'stand_united');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function setup() {
  const s = U.newGame(7), A = s.active, B = 1 - A;
  for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[A].pool.power[d] = 4; s.players[A].pool.energy = 10;
  s.battlefields[0].controller = A;
  const sp = U.put(s, A, SPRITE.id, 'bf0');
  const c = I.newCard(s, HID.id, A, 'hidden'); c.controller = A; c.hiddenAt = 'bf0'; c.hiddenTurn = 0; s.battlefields[0].hidden = (s.battlefields[0].hidden || []).concat([c]);
  s.turn = Math.max(s.turn, 4); s.phase = 'beginning'; s.beginStage = 0; s.decision = null;
  I.run(s); return { s, A, B, sp, c };
}
console.log('sprite', SPRITE && SPRITE.id, '| hidden spell', HID && HID.id);
{ const { s, A, sp, c } = setup();
  ok(I.getCard(s, sp.id) && /^(base|bf)/.test(I.getCard(s, sp.id).zone), 'sprite still alive when the first window opens');
  ok(s.chain.some(x => x.delayed && x.delayed.kind === 'temporary'), 'Temporary trigger is on the chain');
  let sawHidden = false; for (let i = 0; i < 6 && s.decision; i++) { const d = s.decision; const la = E.legalActions(s, d.player); if (d.player === A && la.some(a => a.type === 'play' && a.cardId === c.id)) { sawHidden = true; break; } E.applyAction(s, d.player, la.find(a => a.type === 'pass') || la[0]); }
  ok(sawHidden, 'controller may play the hidden card in response, before the sprite dies');
}
{ const { s, sp } = setup(); for (let i = 0; i < 20 && s.chain.length && s.decision; i++) { const d = s.decision, la = E.legalActions(s, d.player); E.applyAction(s, d.player, la.find(a => a.type === 'pass') || la[0]); }
  const u = I.getCard(s, sp.id); ok(!u || !/^(base|bf)/.test(u.zone), 'sprite dies when everyone passes'); ok(s.phase !== 'beginning' || !s.chain.length, 'turn continues after the trigger'); }
console.log(fails ? fails + ' failed' : 'ALL PASS'); process.exit(fails ? 1 : 0);
