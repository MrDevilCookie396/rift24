// Ketten-Agent: gestellte Kettenzustaende (1/3/5 Items, Deathknell-Doppel) in 3 Viewports
const L = require('./shots-lib');
const VPS = process.env.VP ? [[1440, 900, false]] : [[1440, 900, false], [1366, 768, false], [915, 412, true]];
(async () => {
  for (const [w, h, mobile] of VPS) {
    const { page, browser, errors } = await L.open({ w, h, mobile });
    await page.evaluate(id => { const e = document.querySelector('[data-deck="' + id + '"]'); if (e) e.click(); }, 'lux');
    await page.evaluate(() => { const e = document.querySelector('[data-act="start-ai"]'); e && e.click(); }); await L.sleep(800); await page.evaluate(() => { RB.UI._skipFx && 0; });
    await page.evaluate(() => {
      const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
      const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
      for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a);
        if (st.phase === 'main' && st.turn >= 6) break; }
      window.__st = E.viewFor(st, 0); RB.UI._applyView(window.__st, false);
    });
    await L.sleep(1500);
    for (const N of [1, 3, 5]) {
      const r = await page.evaluate(N => {
        const S = RB.UI._S, v = JSON.parse(JSON.stringify(window.__st)); RB.UI._applyView(JSON.parse(JSON.stringify(window.__st)), false); const b = Object.entries(S.loc).filter(([id, l]) => l.card && (l.zone === 'base' || /^bf\d/.test(l.zone)) && l.card.defId && !l.card.token).map(([id, l]) => ({ id, pi: l.pi, defId: l.card.defId }));
        const mine = b.filter(x => x.pi === v.me), opp = b.filter(x => x.pi !== v.me); const m0 = mine[0], o0 = opp[0] || mine[0];
        const kar = Object.keys(RB.Cards.defs).find(k => RB.Cards.defs[k].name === 'Karthus, Eternal');
        const nm = x => RB.Engine.cardInfo(x.defId).name;
        const all = [
          { id: 'i1', defId: m0.defId, controller: v.me, kind: 'spell', text: 'Deal 2 damage to a unit.', cardId: m0.id, targets: [o0.id], trigger: 'spell', why: 'You played ' + nm(m0) + ' from hand' },
          { id: 'i2', defId: o0.defId, controller: 1 - v.me, kind: 'trigger', text: '[Deathknell] — Draw 1.', cardId: o0.id, sourceId: o0.id, targets: [], trigger: 'deathknell', why: nm(o0) + ' died', triggerKind: 'death' },
          { id: 'i3', defId: o0.defId, controller: 1 - v.me, kind: 'trigger', text: '[Deathknell] — Draw 1.', cardId: o0.id, sourceId: o0.id, targets: [], trigger: 'deathknell', why: nm(o0) + ' died', extra: 'Additional trigger from Karthus, Eternal', triggerKind: 'death' },
          { id: 'i4', defId: m0.defId, controller: v.me, kind: 'trigger', text: 'When I attack, give an enemy unit -2 Might this turn.', cardId: m0.id, sourceId: m0.id, targets: [o0.id], trigger: 'attack', why: nm(m0) + ' attacked at Void Gate', triggerKind: 'attack' },
          { id: 'i5', defId: o0.defId, controller: 1 - v.me, kind: 'ability', text: 'Exhaust: Give a friendly unit +1 Might.', cardId: o0.id, sourceId: o0.id, targets: [o0.id, m0.id], trigger: 'ability', why: 'Opponent activated ' + nm(o0) }
        ];
        v.chain = all.slice(0, N); v.decision = { kind: 'priority', player: v.me, context: 'chain' }; v.passes = 0;
        S.chSeen = {}; RB.UI._applyView(v, false); return nm(m0) + '/' + nm(o0);
      }, N);
      await page.mouse.move(5, 5); await L.sleep(1200); await page.evaluate(() => RB.UI._skipFx()); await L.sleep(2500);
      if (N === 3 && !mobile) { await L.snap(page, 'chain-' + w + 'x' + h + '-3-nohover'); const el = await page.$('.ch-item:nth-child(2) .ch-body'); if (el) await el.hover({ force: true }); await L.sleep(500); }
      await L.snap(page, 'chain-' + w + 'x' + h + '-' + N);
    }
    await page.evaluate(() => { const S = RB.UI._S, v = JSON.parse(JSON.stringify(window.__st)); const b = Object.entries(S.loc).filter(([id, l]) => l.card && (l.zone === 'base' || /^bf\d/.test(l.zone)) && !l.card.token); const m = b.find(([id, l]) => l.pi === v.me), o = b.filter(([id, l]) => l.pi !== v.me);
      v.chain = []; v.decision = { kind: 'targets', player: v.me, prompt: 'Akali: deal 2 to a unit at Void Gate or base?', candidates: o.map(x => x[0]).concat(m ? [m[0]] : []), min: 0, max: 1, forCard: m && m[0], canCancel: false }; v.legal = [{ type: 'choose' }]; RB.UI._applyView(v, false); });
    await page.mouse.move(5, 5); await L.sleep(1200); await page.evaluate(() => RB.UI._skipFx()); await L.sleep(2000); await L.snap(page, 'chain-' + w + 'x' + h + '-opt');
    console.log(w, h, errors.slice(0, 5));
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
