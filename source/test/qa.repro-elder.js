// Repro: optionale Trigger-Zielwahl (Elder Dragon, 'choose up to one enemy unit at the base'): laesst sich das Ziel per Klick waehlen?
const L = require('./shots-lib');
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  await L.startAIGame(page, 'lux');
  const r = await page.evaluate(() => {
    const S = RB.UI._S, st = S.session._state(), E = RB.Engine;
    const me = st.players[0], op = st.players[1];
    // Gegnereinheit in die gegnerische Basis
    const u = op.deck.find(c => RB.Cards.defs[c.defId].type === 'unit'); op.deck.splice(op.deck.indexOf(u), 1); u.defId = 'irresistible_faefolk'; u.zone = 'base'; u.controller = 1; op.base.push(u);
    const c = { id: 'c' + (st.nextId++), defId: 'elder_dragon', owner: 0, controller: 0, zone: 'hand', exhausted: false, damage: 0, buffed: false, stunned: false, mods: [], token: false, faceDown: false, playedTurn: 0, attacking: false, defending: false };
    me.hand.push(c); me.pool.energy = 20; me.pool.power.Body = 6; me.pool.power.any = 6;
    const la = E.legalActions(st, 0).filter(a => a.type === 'play' && a.cardId === c.id);
    S.session.send(la[0]);
    return { la: la.slice(0, 3), unit: u.defId };
  });
  await L.sleep(1500);
  console.log(JSON.stringify(r));
  for (let i = 0; i < 8; i++) {
    const info = await page.evaluate(() => { const d = RB.UI._S.view.decision; return { kind: d && d.kind, prompt: d && (d.prompt || '').slice(0, 70), tsel: RB.UI._S.tsel.slice(), cand: [...document.querySelectorAll('.cand')].length, picked: [...document.querySelectorAll('.picked')].length, yesDisabled: (document.querySelector('[data-act="confirm"]') || {}).disabled }; });
    console.log(i, JSON.stringify(info));
    if (info.kind !== 'targets') break;
    const ok = await L.botStep(page);
    console.log('   did', ok.did);
    if (i === 1) await L.snap(page, 'repro-elder');
  }
  console.log('errors', errors.slice(0, 3));
  await browser.close();
})();
