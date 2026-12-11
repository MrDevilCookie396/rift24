// Repro: Ziel-Kandidat per echtem Mausklick: Hover-Vorschau darf den Klick nicht abfangen. Erzeugt eine Elder-Dragon-Zielwahl und klickt jeden Kandidaten wie ein Mensch (move, warten, click).
const L = require('./shots-lib');
globalThis.__w = 0;
(async () => {
  const { page, browser } = await L.open({ w: 1440, h: 900 });
  await L.startAIGame(page, 'lux');
  await page.evaluate(() => {
    const S = RB.UI._S, st = S.session._state(), E = RB.Engine, me = st.players[0], op = st.players[1];
    for (let k = 0; k < 3; k++) { const u = op.deck.find(c => RB.Cards.defs[c.defId].type === 'unit'); op.deck.splice(op.deck.indexOf(u), 1); u.zone = 'base'; u.controller = 1; op.base.push(u); }
    const c = { id: 'c' + (st.nextId++), defId: 'elder_dragon', owner: 0, controller: 0, zone: 'hand', exhausted: false, damage: 0, buffed: false, stunned: false, mods: [], token: false, faceDown: false, playedTurn: 0, attacking: false, defending: false };
    me.hand.push(c); me.pool.energy = 20; me.pool.power.Body = 6; me.pool.power.any = 6;
    S.session.send(E.legalActions(st, 0).filter(a => a.type === 'play' && a.cardId === c.id)[0]);
  });
  await L.sleep(1500);
  for (let i = 0; i < 6; i++) {
    const info = await page.evaluate(() => { const d = RB.UI._S.view.decision; if (!d) return null; if (d.kind !== 'targets') return { kindOnly: d.kind, prompt: (d.prompt || '').slice(0, 60) }; const e = document.querySelector('.cand:not(.picked)'); if (!e) return { none: 1, prompt: d.prompt }; const r = e.getBoundingClientRect(); return { prompt: d.prompt.slice(0, 60), x: r.left + r.width / 2, y: r.top + r.height / 2, id: e.getAttribute('data-card-id') }; });
    console.log(JSON.stringify(info)); if (!info) break; if (info.kindOnly) { await L.sleep(800); if (++globalThis.__w > 6) break; i--; continue; }
    if (info.none) { await L.clickText(page, /^(No|Skip)/) || await page.evaluate(() => document.querySelector('[data-act="skip"]').click()); await L.sleep(500); continue; }
    await page.mouse.move(info.x, info.y); await L.sleep(700);
    const top = await page.evaluate(([x, y, id]) => { const t = document.elementFromPoint(x, y); const c = t && t.closest('.card'); return { tag: t && (t.className || t.tagName).toString().slice(0, 50), card: c && c.getAttribute('data-card-id'), want: id }; }, [info.x, info.y, info.id]);
    console.log('  hover top element', JSON.stringify(top));
    await page.mouse.down(); await page.mouse.up(); await L.sleep(500);
    console.log('  after click', JSON.stringify(await page.evaluate(() => ({ tsel: RB.UI._S.tsel.slice(), kind: RB.UI._S.view.decision && RB.UI._S.view.decision.kind, prompt: RB.UI._S.view.decision && (RB.UI._S.view.decision.prompt || '').slice(0, 40) }))));
    await page.evaluate(() => { const b = document.querySelector('[data-act="confirm"]:not([disabled])'); if (b) b.click(); }); await L.sleep(400);
  }
  await browser.close();
})();
