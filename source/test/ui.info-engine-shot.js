// Screenshot: echtes, von der Engine gestelltes Charm-Kettenelement (Ziel + Zielort) in der UI
const U = require('./rules.util'), E = U.E, L = require('./shots-lib'), defs = U.RB.Cards.defs;
const fund = (s, p) => { const pl = s.players[p]; pl.pool.energy = 12; for (const k of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) pl.pool.power[k] = 4; };
function stage() {
  const s = U.newGame(5); const A = 1, B = 0; s.active = A; s.phase = 'main'; s.decision = { kind: 'main', player: A };
  const unit = Object.values(defs).find(d => d.type === 'unit' && !d.token && d.code && d.might === 3 && !(d.text || '').trim());
  const u = U.put(s, B, unit.id, 'bf0'); const ch = U.put(s, A, 'charm', 'hand'); U.put(s, B, 'defy', 'hand'); fund(s, A); fund(s, B);
  let r = U.act(s, A, { type: 'play', cardId: ch.id }); if (s.decision.kind === 'targets') r = U.act(s, A, { type: 'choose', ids: [u.id] });
  const d = s.decision; r = U.act(s, A, { type: 'option', index: d.values.indexOf('bf1') >= 0 ? d.values.indexOf('bf1') : 0 }); if (!r.ok) throw new Error(r.error);
  return E.viewFor(s, B);
}
(async () => {
  const view = stage(); const it = view.chain[view.chain.length - 1]; console.log('item', JSON.stringify({ dest: it.dest, destName: it.destName, choiceText: it.choiceText, mode: it.mode, targets: it.targets }));
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  await L.startAIGame(page, 'lux');
  await page.evaluate(v => { RB.UI._applyView(v, false); }, view);
  await L.sleep(1800); await L.snap(page, 'info-engine-chain');
  console.log(await page.evaluate(() => ({ dest: (document.querySelector('.ch-dest') || {}).textContent, stage: (document.querySelector('.stage') || {}).innerText })), errors.slice(0, 4));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
