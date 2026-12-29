// Effect storytelling (src/fxstory.js): tally before impact, combat totals before damage, buff chip updates the badge, draw/score chips, never blocks clicks,
// Low graphics / reduced motion = numbers only. Views come from a REAL engine game. node test/ui.fx.js   (SHOT=1 writes screenshots to test/out/shots)
const L = require('./shots-lib'), sleep = L.sleep; const { E, I, newGame, put } = require('./rules.util'); const RB = require('./load');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const defs = RB.Cards.defs, keys = Object.keys(defs);
const plainUnit = m => keys.find(k => String(defs[k].type).toLowerCase() === 'unit' && defs[k].might === m && !defs[k].triggers && !defs[k].statics && !Object.keys(defs[k].keywords || {}).length);
function setup() {
  const s = newGame(5); const me = s.active, o = 1 - me, bf = s.battlefields[0]; bf.controller = o;
  const a = put(s, me, plainUnit(4), 'base'), b = put(s, me, plainUnit(3), 'base'), foe = put(s, o, plainUnit(5), bf.id), foe2 = put(s, o, plainUnit(2), bf.id);
  return { s, me, o, bf, a, b, foe, foe2 };
}
const view = g => JSON.parse(JSON.stringify(E.viewFor(g.s, g.me)));
function scenario(kind) {
  const g = setup(), { s, me, o, bf, a, b, foe, foe2 } = g; let r = E.applyAction(s, me, { type: 'move', unitIds: [a.id, b.id], to: bf.id }); if (!r.ok) throw new Error('move ' + r.error);
  const before = view(g);
  if (kind === 'combat') { for (let i = 0; i < 30 && s.decision && (s.showdown || s.chain.length); i++) { const d = s.decision; r = E.applyAction(s, d.player, d.kind === 'assign' ? { type: 'assign', map: d.suggested } : d.kind === 'priority' || d.kind === 'focus' ? { type: 'pass' } : E.legalActions(s, d.player)[0]); if (!r.ok) throw new Error(d.kind + ' ' + r.error); } }
  return { g, before, after: view(g) };
}
(async () => {
  // engine: the additive events
  const c = scenario('combat'), ct = c.after.events.find(e => e.type === 'combatTotals');
  ok(!!ct && ct.sides.length === 2 && ct.sides.every(x => x.total === x.units.reduce((n, u) => n + u.might, 0)), 'engine: combatTotals lists both sides unit by unit ' + JSON.stringify(ct && ct.sides.map(x => [x.total, x.units.length])));
  // scripted view change: scaled damage (tally), buff, draw, score
  const g = setup(), before = view(g); const n0 = g.s.evSeq;
  const ev = x => { const s = g.s; s.evSeq++; s.events.push(Object.assign({ n: s.evSeq, turn: s.turn, tp: s.active, player: g.me, sourceId: null, targetIds: [], amount: null, from: null, to: null, cardName: null }, x)); };
  ev({ type: 'damage', sourceId: g.a.id, targetIds: [g.foe.id], amount: 4, base: 2, cardBonus: 2, bonusParts: [], mult: 1, from: 'spell', tally: { ids: [g.a.id, g.b.id], per: 1, label: 'x', isBonus: true }, to: g.bf.id });
  g.foe.damage = 4;
  ev({ type: 'statChange', cardId: g.b.id, targetIds: [g.b.id], stat: 'might', from: 3, to: 5, delta: 2, amount: 2, sourceId: g.a.id, reason: 'test' });
  ev({ type: 'hide', player: g.o, to: g.bf.id });
  ev({ type: 'draw', amount: 1, to: 'hand' }); ev({ type: 'score', amount: 1, from: 'conquer' }); g.s.players[g.me].points += 1;
  const after = view(g); after.computed[g.b.id].might = 5; void n0;
  const run = async (page, b, a, ms) => {
    await page.evaluate(v => { RB.UI._tempo('normal'); const S = RB.UI._S; S.vq.length = 0; S.evFrom = v.eventSeq; S.lastRecv = v; S.lastRecvT = performance.now() + 6e6; RB.UI._applyView(v, false); RB.UI._skipFx(); }, b);
    await sleep(900);
    await page.evaluate(v => {
      const S = RB.UI._S; window.__log = []; const t0 = performance.now(), seen = {}; window.__bad = 0;
      const note = k => { if (!seen[k]) { seen[k] = 1; window.__log.push([Math.round(performance.now() - t0), k]); } };
      // the tally can step faster than a slow headless frame: record every data-n write, not only what a poll happens to see
      window.__mo = new MutationObserver(ms => ms.forEach(m => { if (m.target.classList.contains('fxs-dmgtally')) { if (m.oldValue != null) note('tally:' + m.oldValue); note('tally:' + m.target.getAttribute('data-n')); } if (m.target.classList.contains('fxs-badge')) { if (m.oldValue != null) note('badge:' + m.oldValue); note('badge:' + m.target.getAttribute('data-n') + (m.target.classList.contains('up') ? ':up' : '')); } })); window.__mo.observe(S.el.fx, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-n'] });
      // short-lived numbers: also record them the moment they are added (a slow frame can outlast them)
      window.__mo2 = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (!n.classList) return; if (n.classList.contains('dmgnum')) note('dmg:' + n.textContent); if (n.classList.contains('fxs-badge')) note('badge:' + n.dataset.n); }))); window.__mo2.observe(S.el.fx, { childList: true });
      window.__poll = setInterval(() => { const q = x => S.el.fx.querySelectorAll(x), op = n => +getComputedStyle(n).opacity > .1;
        q('.fxs-dmgtally').forEach(n => note('tally:' + n.dataset.n)); q('.fxs-total').forEach(n => { note('total-' + n.dataset.p + ':' + n.dataset.n); if (n.classList.contains('win')) note('win'); });
        q('.fxs-badge').forEach(n => note('badge:' + n.dataset.n + (n.classList.contains('up') ? ':up' : '')));
        q('.fxs-chip').forEach(n => note('chip:' + n.textContent)); q('.fxf.dmgnum').forEach(n => { if (op(n)) note('dmg:' + n.textContent); }); q('.banner').forEach(n => note('banner:' + n.textContent)); q('.caption.k-hide-foe').forEach(n => note('hide:' + n.textContent));
        q('*').forEach(n => { if (getComputedStyle(n).pointerEvents !== 'none') window.__bad++; }); }, 30);
      S.lastRecv = v; S.lastRecvT = performance.now() + 6e6; RB.UI._applyView(v, false);
    }, a);
    if (ms.shots) { let last = 0; for (const [t, name] of ms.shots) { await sleep(t - last); last = t; await L.snap(page, name); } await sleep(ms.wait - last); } else await sleep(ms.wait);
    return page.evaluate(() => { clearInterval(window.__poll); window.__mo.disconnect(); window.__mo2.disconnect(); return { log: window.__log, bad: window.__bad, left: RB.UI._S.el.fx.querySelectorAll('.fxs').length, err: String(RB.UI._S.fxErr || '') }; });
  };
  const SHOT = !!process.env.SHOT;
  for (const [w, h, mobile] of [[1440, 900, false], [915, 412, true]]) {
    const tag = w + 'x' + h + ': ';
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    let res = await run(page, before, after, { wait: 6500, shots: SHOT && [[1150, 'fx-tally-' + w], [2150, 'fx-hit-' + w]] });
    const at = (k, lg) => { const e = (lg || res.log).find(x => x[1].indexOf(k) === 0); return e ? e[0] : -1; };
    const list = p => res.log.filter(x => x[1].indexOf(p) === 0).map(x => x[1].slice(p.length));
    ok(list('tally:').join() === '0,1,2,3,4' || list('tally:').join() === '0,2,3,4', tag + 'damage tally counts up (' + list('tally:').join() + ')');
    ok(at('tally:4') > 0 && at('dmg:-4') > at('tally:4'), tag + 'tally (' + at('tally:4') + ' ms) before impact (' + at('dmg:-4') + ' ms)');
    ok(at('badge:3') >= 0 && at('badge:5:up') > at('badge:3') && at('chip:+2 Might') >= 0, tag + 'buff chip flies, badge ticks 3 -> 5');
    ok(at('chip:+1 card') >= 0 && at('chip:★ +1') >= 0, tag + 'draw chip and score chip');
    ok(at('hide:') >= 0 && / hid a card at /.test(list('hide:')[0] || ''), tag + 'enemy hide is announced in ember (' + list('hide:')[0] + ')');
    ok(res.bad === 0, tag + 'nothing in the fx layer takes pointer events'); ok(res.left === 0 && !res.err, tag + 'cleans up, no fx error ' + res.err);
    res = await run(page, c.before, c.after, { wait: 5500, shots: SHOT && [[900, 'fx-combat-tally-' + w], [2050, 'fx-combat-hit-' + w]] });
    const totals = ct.sides.map(x => at('total-' + x.player + ':' + x.total)), firstDmg = Math.min(...res.log.filter(x => /^dmg:/.test(x[1])).map(x => x[0]), 1e9);
    ok(totals.every(t => t > 0) && firstDmg < 1e9 && firstDmg > Math.max(...totals), tag + 'combat: totals tally (' + totals.join('/') + ' ms) then damage (' + firstDmg + ' ms)');
    ok(at('win') > 0, tag + 'winning side glows'); ok(res.bad === 0 && res.left === 0 && !res.err, tag + 'combat fx: no pointer events, cleans up ' + res.err);
    if (!mobile) {
      await page.evaluate(() => RB.UI._fxMode('aus'));
      res = await run(page, before, after, { wait: 3000 });
      ok(at('dmg:-4') >= 0 && !list('tally:').length && at('chip:+2 Might') >= 0, tag + 'Low graphics: numbers only, no tally build-up');
      await page.evaluate(() => { RB.UI._fxMode('voll'); RB.UI._S.fxOn = false; });
      res = await run(page, before, after, { wait: 3000 });
      const moving = await page.evaluate(() => document.querySelectorAll('.fx-layer .fxs-orb, .fx-layer .ghost').length);
      ok(at('dmg:-4') >= 0 && !list('tally:').length && !moving, tag + 'reduced motion: numbers appear, nothing flies');
      await page.evaluate(() => { RB.UI._S.fxOn = true; });
    }
    ok(errors.length === 0, tag + 'no page errors ' + errors.slice(0, 2).join(' | '));
    await browser.close();
  }
  console.log(fails ? fails + ' FAIL' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
