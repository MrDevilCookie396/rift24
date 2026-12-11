// Screenshot-Helfer: Runenzaehler, Hidden-Karten, Kettenelement mit Ziel (gestellter View)
const L = require('./shots-lib');
(async () => {
  for (const mobile of [false, true]) {
    const { page, browser, errors } = await L.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
    await L.startAIGame(page, 'lux');
    await page.evaluate(() => {
      const S = RB.UI._S, v = JSON.parse(JSON.stringify(S.view)), me = v.me, opp = 1 - me, P = v.players[me];
      const hand = P.hand.filter(c => c.defId), bfs = v.battlefields;
      const unit = hand.find(c => /unit/i.test(RB.Cards.defs[c.defId] && RB.Cards.defs[c.defId].type || '')) || hand[0];
      P.base = (P.base || []).concat([Object.assign({}, unit, { id: 'u_mine', owner: me })]);
      const h1 = Object.assign({}, hand[1], { id: 'hid_mine', owner: me }); bfs[0].hidden = [h1, { id: 'hid_opp', hidden: true, owner: opp }];
      v.legal = (v.legal || []).filter(a => a.cardId !== 'hid_mine'); v.legal.push({ type: 'play', cardId: 'hid_mine', to: bfs[0].id }, { type: 'pass' });
      const charm = Object.keys(RB.Cards.defs).find(k => RB.Cards.defs[k].name === 'Charm');
      v.chain = [{ id: 'i99', kind: 'spell', controller: opp, defId: charm, cardId: 'c_charm', targets: ['u_mine'], dest: bfs[1].id, text: 'Move an enemy unit.' }];
      v.decision = { player: me, kind: 'priority', context: 'chain', prompt: 'Respond to the chain? (Play a Reaction or pass)' };
      v.active = opp; window.__bf = bfs[1].id; RB.UI._applyView(v, false);
    });
    await L.sleep(1800);
    const sfx = mobile ? 'm' : 'd';
    await L.snap(page, 'info-' + sfx + '-chain'); { const f = await page.evaluate(() => { const r = document.querySelector('.bf-hid').getBoundingClientRect(); return { x: Math.max(0, r.left - 30), y: Math.max(0, r.top - 20), width: r.width + 60, height: r.height + 40 }; }); await page.screenshot({ path: 'test/out/shots/info-' + sfx + '-hid.png', clip: f }); }
    await page.hover('.ch-item.top'); await L.sleep(500); await L.snap(page, 'info-' + sfx + '-hover');
    console.log(sfx, await page.evaluate(() => ({ rc: [...document.querySelectorAll('.rcnt')].map(e => e.textContent), dest: (document.querySelector('.ch-dest') || {}).textContent, prompt: (document.querySelector('.ptext') || {}).textContent })), errors.slice(0, 4));
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
