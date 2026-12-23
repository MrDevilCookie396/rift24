// Teemo, Strategist: reveal -> "+1" per Hidden card -> damage; docked showcase never blocks clicks; hidden cards / deployed gear markers.
// Views come from a REAL engine game. node test/ui.reveal.js   (SHOT=1 writes screenshots to test/out/shots)
const L = require('./shots-lib'), sleep = L.sleep; const { E, I, newGame, put } = require('./rules.util'); const RB = require('./load');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
function scenario() {
  const s = newGame(5); s.confirm = [true, true]; const a = s.active, d = 1 - a, defs = RB.Cards.defs, keys = Object.keys(defs);
  const bf = s.battlefields[0]; bf.controller = d;
  const teemo = put(s, d, 'teemo_strategist', bf.id), foe = put(s, a, keys.find(k => String(defs[k].type).toLowerCase() === 'unit' && defs[k].might === 6 && !defs[k].triggers && !(defs[k].keywords || {}).Hidden) , 'base');
  const ty = k => String(defs[k].type).toLowerCase(), hid = keys.filter(k => (defs[k].keywords || {}).Hidden && k !== 'teemo_strategist'), plain = keys.filter(k => ty(k) === 'spell' && !(defs[k].keywords || {}).Hidden);
  if (hid.length < 6) throw new Error('hidden defs ' + hid.length);
  const top = [hid[0], plain[0], hid[1], plain[1], hid[2]].map(k => I.newCard(s, k, d, 'deck'));
  s.players[d].deck.unshift(...top);
  // my facedown cards on both battlefields, one of the opponent, deployed gear
  const mv = E.legalActions(s, a).find(x => x.type === 'move' && JSON.stringify(x).indexOf(foe.id) >= 0 && JSON.stringify(x).indexOf(bf.id) >= 0);
  let r = E.applyAction(s, a, mv || { type: 'move', unitIds: [foe.id], to: bf.id }); if (!r.ok) throw new Error('move ' + r.error);
  let before = null;
  // markers on the view only (cleanup would remove these from a hand-built engine state): my facedown cards on both battlefields, one of the opponent, deployed gear
  const gearK = keys.find(k => String(defs[k].type).toLowerCase() === 'gear' && /Deploy/i.test(JSON.stringify(defs[k]))) || keys.find(k => String(defs[k].type).toLowerCase() === 'gear');
  const decorate = v => { const card = (id, k, p, zone) => ({ id, defId: k, owner: p, controller: p, zone, exhausted: false, damage: 0, hiddenTurn: 0, mods: [] });
    v.battlefields[0].hidden = [card('h1', hid[3], d, 'hidden')]; v.battlefields[1].hidden = [card('h2', hid[4], d, 'hidden'), { id: 'h3', hidden: true, owner: a }];
    v.battlefields[0].gear = [card('g1', gearK, d, v.battlefields[0].id)]; v.battlefields[1].gear = [card('g2', gearK, a, v.battlefields[1].id)]; return v; };
  for (let i = 0; i < 40; i++) {
    const dc = s.decision; if (!dc) break;
    if ((s.events || []).some(e => e.type === 'reveal')) break;
    let act;
    if (dc.kind === 'priority') { if (dc.player === d && s.chain.length) before = decorate(E.viewFor(s, d)); act = { type: 'pass' }; }
    else act = E.legalActions(s, dc.player).find(x => x.type === 'choose' && (x.ids || []).indexOf(foe.id) >= 0) || (dc.kind === 'targets' ? { type: 'choose', ids: [foe.id] } : E.legalActions(s, dc.player)[0]);
    r = E.applyAction(s, dc.player, act); if (!r.ok) throw new Error(dc.kind + ' ' + r.error);
  }
  return { before, after: decorate(E.viewFor(s, d)), foe: foe.id, teemo: teemo.id, me: d };
}
(async () => {
  const sc = scenario();
  const rev = sc.after.events.find(e => e.type === 'reveal'), dmg = sc.after.events.find(e => e.type === 'damage' && e.sourceId === sc.teemo);
  ok(!!sc.before && !!rev && !!rev.count && rev.count.ids.length === 3 && !!dmg && dmg.amount === 3, 'engine: reveal event tagged with 3 Hidden cards, 3 damage follows' + (rev ? '' : ' (no reveal)'));
  for (const [w, h, mobile] of [[1440, 900, false], [915, 412, true]]) {
    const tag = w + 'x' + h + ': ';
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    await page.evaluate(v => { RB.UI._tempo('normal'); const S = RB.UI._S; S.vq.length = 0; S.evFrom = v.eventSeq; S.lastRecv = v; S.lastRecvT = performance.now() + 6e6; RB.UI._applyView(v, false); RB.UI._skipFx(); }, sc.before);
    await sleep(1400);
    // --- click-through with an active showcase and my priority
    const hit = await page.evaluate(() => {
      const S = RB.UI._S, st = S.el.stage, bad = []; let n = 0;
      document.querySelectorAll('.hid-slot, .hand-me .handrow > .cw, .bf-gear .cw').forEach(el => { const r = el.getBoundingClientRect(); const c = el.classList.contains('hid-slot') || el.closest('.bf-gear') ? el : el.querySelector('.card') || el; const q = c.getBoundingClientRect();
        let x = q.left + q.width / 2, y = Math.min(q.top + q.height / 2, innerHeight - 3); const t = document.elementFromPoint(x, y); n++;
        const sameHand = el.closest('.hand-me') && t && t.closest('.hand-me .handrow > .cw');   // fanned hand cards may overlap each other
        if (!(t && (el.contains(t) || sameHand))) bad.push(el.className.slice(0, 40) + ' -> ' + (t && t.className)); });
      const sr = st.firstChild && st.firstChild.getBoundingClientRect();
      return { shown: st.style.display !== 'none' && st.classList.contains('docked'), n, hid: document.querySelectorAll('.hid-slot').length, bad, sr: sr && [Math.round(sr.left), Math.round(sr.top), Math.round(sr.width)] };
    });
    ok(hit.shown, tag + 'showcase is docked while I have priority ' + JSON.stringify(hit.sr));
    ok(hit.hid === 3 && hit.bad.length === 0, tag + 'every hidden / hand / gear card is clickable (' + hit.n + ' checked) ' + hit.bad.slice(0, 3).join(' | '));
    const marks = await page.evaluate(() => ({ tags: document.querySelectorAll('.bf-tag.hid').length, gear: document.querySelectorAll('.dpl-stand').length, badge: document.querySelectorAll('.hid-badge').length, chips: document.querySelectorAll('.bsx').length }));
    ok(marks.tags === 2 && marks.gear === 2 && marks.badge === 3 && marks.chips >= 2, tag + 'hidden / deploy markers ' + JSON.stringify(marks));
    const own = await page.evaluate(() => { const foe = document.querySelector('.hid-slot.own-opp'), mine = [...document.querySelectorAll('.hid-slot.own-me')].find(e => e.closest('.bf') === foe.closest('.bf'));
      const bg = e => getComputedStyle(e.querySelector('.hid-cover')).backgroundImage;
      return { n: document.querySelectorAll('.hid-slot.own-opp').length, veil: bg(foe) !== bg(mine), rim: foe.style.getPropertyValue('--hid-rim') !== mine.style.getPropertyValue('--hid-rim'), icon: !!foe.querySelector('.hid-badge .hid-foe') && !mine.querySelector('.hid-foe'), above: foe.getBoundingClientRect().bottom <= mine.getBoundingClientRect().top }; });
    ok(own.n === 1 && own.veil && own.rim && own.icon && own.above, tag + 'enemy hidden card: ember veil, own rim + icon, above mine ' + JSON.stringify(own));
    if (process.env.SHOT) await L.snap(page, 'reveal-dock-' + w);
    if (!mobile) {
      const a = await page.locator('.stage-hit').boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await sleep(1200);
      const big = await page.evaluate(() => document.querySelector('.stage-host .stage-card').getBoundingClientRect().width);
      ok(big > a.width * 1.7, tag + 'hovering the mini card enlarges it (' + Math.round(a.width) + ' -> ' + Math.round(big) + ' px)'); await page.mouse.move(2, h - 2); await sleep(300);
    }
    // --- reveal -> count -> damage
    await page.evaluate(v => {
      const S = RB.UI._S; window.__log = []; const t0 = performance.now(); const seen = {};
      const note = k => { if (!seen[k]) { seen[k] = 1; window.__log.push([Math.round(performance.now() - t0), k]); } };
      window.__mo = new MutationObserver(ms => ms.forEach(m => { if (m.target.classList && m.target.classList.contains('rc-total')) note('total:' + m.target.getAttribute('data-n')); })); window.__mo.observe(S.el.fx, { subtree: true, attributes: true, attributeFilter: ['data-n'] });
      window.__poll = setInterval(() => { const fx = S.el.fx;
        fx.querySelectorAll('.rc-card.face').forEach(n => note('face:' + n.getAttribute('data-def-id')));
        const tot = fx.querySelector('.rc-total[data-n="0"]'); if (tot) note('total:0');
        fx.querySelectorAll('.fxf.dmgnum').forEach(n => { if (+getComputedStyle(n).opacity > .1) note('dmg:' + n.textContent); }); }, 30);
      S.lastRecv = v; S.lastRecvT = performance.now() + 6e6; RB.UI._applyView(v, false);
    }, sc.after);
    if (process.env.SHOT) { let last = 0; for (const t of [4700, 6000, 7750]) { await sleep(t - last); last = t; await L.snap(page, 'reveal-seq' + t + '-' + w); } await sleep(9000 - last); } else await sleep(9000);
    const log = await page.evaluate(() => { clearInterval(window.__poll); return window.__log; });
    const at = k => { const e = log.find(x => x[1].indexOf(k) === 0); return e ? e[0] : -1; };
    const faces = log.filter(x => /^face:/.test(x[1])), totals = log.filter(x => /^total:/.test(x[1])).map(x => +x[1].slice(6));
    ok(faces.length === 5, tag + '5 cards flip one by one (' + faces.map(x => x[0]).join(',') + ' ms)');
    ok(totals.join() === '0,1,2,3', tag + 'counter counts up 0,1,2,3 (got ' + totals.join() + ')');
    ok(at('dmg:-3') > 0 && at('dmg:-3') > at('total:3') && at('total:3') > faces[faces.length - 1][0], tag + 'order: reveal (' + at('face:') + ') < total 3 (' + at('total:3') + ') < damage (' + at('dmg:-3') + ')');
    ok(!log.some(x => /^dmg:/.test(x[1]) && x[0] < at('total:3')), tag + 'no damage number before the count is complete');
    ok(await page.evaluate(() => !document.querySelector('.fx-layer [data-rc], .rvstay')), tag + 'sequence cleans up, no blocking reveal box');
    ok(errors.length === 0, tag + 'no page errors ' + errors.slice(0, 2).join(' | '));
    await browser.close();
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
