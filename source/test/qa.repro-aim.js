// Repro: Klick-Zielmodus (S.drag.click) bleibt aktiv, waehrend eine Zielwahl (targets) ansteht -> Kandidaten-Klicks werden vom Zielmodus geschluckt?
const L = require('./shots-lib');
(async () => {
  const { page, browser } = await L.open({ w: 1440, h: 900 });
  await L.startAIGame(page, 'lux');
  await page.evaluate(() => {
    const S = RB.UI._S, st = S.session._state(), op = st.players[1], me = st.players[0];
    for (let k = 0; k < 2; k++) { const u = op.deck.find(c => RB.Cards.defs[c.defId].type === 'unit'); op.deck.splice(op.deck.indexOf(u), 1); u.zone = 'base'; u.controller = 1; op.base.push(u); }
    const c = { id: 'c' + (st.nextId++), defId: 'elder_dragon', owner: 0, controller: 0, zone: 'hand', exhausted: false, damage: 0, buffed: false, stunned: false, mods: [], token: false, faceDown: false, playedTurn: 0, attacking: false, defending: false };
    me.hand.push(c); me.pool.energy = 20; me.pool.power.Body = 6; me.pool.power.any = 6; window.__edId = c.id;
  });
  await L.sleep(500);
  const pc = await L.center(page, '.hand-me .card.playable', 0); await L.tap(page, pc.x, pc.y); await L.sleep(400);   // Klick auf Handkarte -> Zielmodus
  console.log('after hand click: drag', await page.evaluate(() => { const D = RB.UI._S.drag; return D ? { click: !!D.click, kind: D.kind } : null; }));
  await page.evaluate(() => { const S = RB.UI._S, st = S.session._state(); S.session.send(RB.Engine.legalActions(st, 0).filter(a => a.type === 'play' && a.cardId === window.__edId)[0]); });
  await L.sleep(1500);
  console.log('decision', await page.evaluate(() => { const S = RB.UI._S, d = S.view.decision; return { kind: d && d.kind, prompt: d && (d.prompt || '').slice(0, 50), drag: S.drag ? { click: !!S.drag.click, kind: S.drag.kind } : null }; }));
  for (let i = 0; i < 4; i++) {
    const info = await page.evaluate(() => { const S = RB.UI._S, d = S.view.decision; return { kind: d && d.kind, tsel: S.tsel.slice(), drag: !!S.drag, cand: document.querySelectorAll('.cand:not(.picked)').length }; });
    console.log(i, JSON.stringify(info)); if (info.kind !== 'targets') break;
    const c = await page.evaluate(() => { const e = document.querySelector('.cand:not(.picked)'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (!c) break; await L.tap(page, c.x, c.y); await L.sleep(500);
  }
  await L.snap(page, 'repro-aim'); await browser.close();
})();
