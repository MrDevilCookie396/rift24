// Desktop UI-Agent: gestelltes, volles Brett (N Einheiten je Seite an den Battlefields) + optional Kette. Usage: node test/crowd.js [W H N chain]
const L = require('./shots-lib');
const [W, H, N, CH] = [+process.argv[2] || 1440, +process.argv[3] || 900, +process.argv[4] || 5, +process.argv[5] || 0];
(async () => {
  const { page, browser, errors } = await L.open({ w: W, h: H });
  await page.evaluate(() => { const e = document.querySelector('[data-deck="lux"]'); e && e.click(); const s = document.querySelector('[data-act="start-ai"]'); s && s.click(); });
  await L.sleep(800);
  await page.evaluate(() => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
    const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
    for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a); if (st.phase === 'main' && st.turn >= 6) break; }
    window.__st = E.viewFor(st, 0);
  });
  await page.evaluate(([N, CH]) => {
    const v = JSON.parse(JSON.stringify(window.__st)), me = v.me;
    const units = Object.keys(RB.Cards.defs).filter(k => RB.Cards.defs[k].type === 'Unit' || /unit/i.test(RB.Cards.defs[k].type || '')).slice(40, 40 + 2 * N * 2);
    let k = 0; const mk = (pi, i) => { const d = units[k++ % units.length]; return { id: 'zz' + pi + '_' + i + '_' + k, defId: d, controller: pi, owner: pi, damage: i % 3 === 1 ? 2 : 0, exhausted: i % 4 === 2 }; };
    (v.battlefields || []).forEach((bf, bi) => { bf.units = []; for (let i = 0; i < N; i++) { bf.units.push(mk(me, i)); bf.units.push(mk(1 - me, i)); } });
    if (CH) { const c0 = v.battlefields[0].units[0]; v.chain = [1, 2, 3].slice(0, CH).map((x, i) => ({ id: 'ci' + i, defId: c0.defId, controller: i % 2 ? 1 - me : me, kind: 'spell', text: 'Deal 2 damage to a unit.', cardId: c0.id, targets: [], trigger: 'spell', why: 'test' })); v.decision = { kind: 'priority', player: me, context: 'chain' }; }
    RB.UI._S.chSeen = {}; RB.UI._applyView(v, false);
  }, [N, CH]);
  await page.mouse.move(5, 5); await L.sleep(1200); await page.evaluate(() => RB.UI._skipFx && RB.UI._skipFx()); await L.sleep(3500);
  await L.snap(page, 'crowd-' + W + 'x' + H + '-n' + N + (CH ? '-chain' : ''));
  if (CH) { const el = await page.$('.ch-item'); if (el) { await el.hover({ force: true }); await L.sleep(500); await L.snap(page, 'crowd-' + W + 'x' + H + '-n' + N + '-chainhover'); } }
  console.log(errors.slice(0, 5)); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
