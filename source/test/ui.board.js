// Board & cards UI check: status row, might chips (incl. combat "x vs y"), card size L, hand reorder. Usage: node test/ui.board.js [W H csz]
const L = require('./shots-lib');
const [W, H, CSZ] = [+process.argv[2] || 1440, +process.argv[3] || 900, process.argv[4] || 'M'];
const mobile = H < 500;
(async () => {
  const { page, browser, errors } = await L.open({ w: W, h: H, mobile });
  await page.evaluate(() => { const e = document.querySelector('[data-deck="lux"]'); e && e.click(); const s = document.querySelector('[data-act="start-ai"]'); s && s.click(); });
  await L.sleep(800);
  await page.evaluate(() => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
    const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
    for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a); if (st.phase === 'main' && st.turn >= 6) break; }
    window.__st = E.viewFor(st, 0);
  });
  await page.evaluate(([CSZ, mob]) => {
    RB.UI.setCsz(CSZ);
    const v = JSON.parse(JSON.stringify(window.__st)), me = v.me; v.computed = v.computed || {}; v.decision = null; v.legal = []; v.events = []; v.log = []; v.prompt = null;
    const units = Object.keys(RB.Cards.defs).filter(k => /unit/i.test(RB.Cards.defs[k].type || '')).slice(60, 100);
    let k = 0; const mk = (pi, i) => { const d = units[k++ % units.length]; const id = 'zz' + pi + '_' + i + '_' + k; const inf = RB.Cards.defs[d];
      const c = { id, defId: d, controller: pi, owner: pi, damage: i === 1 ? 2 : 0, exhausted: i % 3 === 0, stunned: i === 0, buffed: i === 1, empowered: i === 2 ? 2 : 0, showed: i === 3 ? [{ defId: d }] : null };
      v.computed[id] = { might: (inf.might || 2) + (c.buffed ? 1 : 0), keywords: i === 1 ? ['Temporary'] : [], mighty: (inf.might || 0) >= 5 }; return c; };
    const N = mob ? 3 : 4;
    (v.battlefields || []).forEach((bf, bi) => { bf.units = []; for (let i = 0; i < N; i++) { bf.units.push(mk(me, i)); if (bi !== 1 || i < 2) bf.units.push(mk(1 - me, i)); } });
    if (v.battlefields[0]) v.showdown = { bf: v.battlefields[0].id, combat: true, attacker: me, defender: 1 - me };
    RB.UI._applyView(v, false);
  }, [CSZ, mobile]);
  await page.mouse.move(5, 5); await L.sleep(1000); await page.evaluate(() => RB.UI._skipFx && RB.UI._skipFx()); await L.sleep(2500);
  await L.snap(page, 'board-' + W + 'x' + H + '-' + CSZ);
  const info = await page.evaluate(() => ({ sums: [...document.querySelectorAll('.bf-sum')].map(e => e.textContent), vs: !!document.querySelector('.bf-sum.vs'), strow: document.querySelectorAll('.strow').length, mighty: document.querySelectorAll('.mk.mighty').length, order: [...document.querySelectorAll('.hand-me .handrow .card')].map(c => c.getAttribute('data-card-id')), sortBtn: !!document.querySelector('.hand-sort') }));
  console.log(JSON.stringify(info));
  if (!mobile) {
    const ids = info.order; const cards = await page.$$('.hand-me .handrow .cw'); const b = await cards[0].boundingBox(); const b2 = await cards[Math.min(2, cards.length - 1)].boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2 + 2, { steps: 4 }); await page.mouse.move(b2.x + b2.width / 2 + 20, b.y + b.height / 2, { steps: 8 });
    await L.snap(page, 'board-' + W + 'x' + H + '-dragging'); await page.mouse.up(); await L.sleep(400);
    const o2 = await page.evaluate(() => [...document.querySelectorAll('.hand-me .handrow .card')].map(c => c.getAttribute('data-card-id')));
    console.log('reorder', JSON.stringify(ids) === JSON.stringify(o2) ? 'UNCHANGED' : 'OK', o2.join(','));
    await page.evaluate(() => RB.UI._applyView(JSON.parse(JSON.stringify(RB.UI._S.view)), false)); await L.sleep(500);
    const o3 = await page.evaluate(() => [...document.querySelectorAll('.hand-me .handrow .card')].map(c => c.getAttribute('data-card-id')));
    console.log('persist', o3.join(',') === o2.join(',') ? 'OK' : 'LOST');
  }
  console.log(errors.filter(e => !/Failed to load/.test(e)).slice(0, 5)); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
