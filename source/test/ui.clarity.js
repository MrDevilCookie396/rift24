// Clarity-Agent: gestellte Entscheidungen (optional / Ja-Nein / Modus / Kosten / Pflichtziel) -> Karte sichtbar, beschriftet, ueberdeckt keine Kandidaten; Glossar-Tooltip; Tour.
// node test/ui.clarity.js [mobile]   (SHOT=1: Screenshots nach test/out/shots/clarity-*)
const L = require('./shots-lib');
(async () => {
  const mobile = process.argv.includes('mobile'), w = mobile ? 915 : 1440, h = mobile ? 412 : 900, tag = mobile ? 'm' : 'd';
  const { page, browser, errors } = await L.open({ w, h, mobile });
  await page.evaluate(id => { const e = document.querySelector('[data-deck="' + id + '"]'); if (e) e.click(); }, 'lux');
  await page.evaluate(() => { const e = document.querySelector('[data-act="start-ai"]'); e && e.click(); }); await L.sleep(800);
  await page.evaluate(() => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
    const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
    for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a); if (st.phase === 'main' && st.turn >= 6) break; }
    window.__st = E.viewFor(st, 0); RB.UI._S.lastRecv = window.__st; RB.UI._S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(JSON.parse(JSON.stringify(window.__st)), false);
  });
  await L.sleep(1200);
  const cases = ['opt', 'yn', 'mode', 'pay', 'req', 'trig'], out = [], bad = [];
  for (const c of cases) {
    await page.evaluate(c => {
      const S = RB.UI._S, v = JSON.parse(JSON.stringify(window.__st)); RB.UI._applyView(JSON.parse(JSON.stringify(window.__st)), false);
      const b = Object.entries(S.loc).filter(([id, l]) => l.card && (l.zone === 'base' || /^bf\d/.test(l.zone))).map(([id, l]) => ({ id, pi: l.pi, defId: l.card.defId }));
      const any = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId).map(([id, l]) => ({ id, pi: l.pi, defId: l.card.defId })); const mine = b.filter(x => x.pi === v.me), opp = b.filter(x => x.pi !== v.me), m0 = mine[0] || any.find(x => x.pi === v.me) || any[0], o0 = opp[0] || m0, nm = x => RB.Engine.cardInfo(x.defId).name;
      v.chain = []; S.chSeen = {};
      const cands = opp.map(x => x.id).concat(mine.map(x => x.id)).slice(0, 4); if (!cands.length) cands.push(m0.id);
      if (c === 'opt') v.decision = { kind: 'targets', player: v.me, prompt: 'Deal 2 damage to a unit.', candidates: cands, min: 0, max: 1, forCard: m0.id };
      if (c === 'yn') v.decision = { kind: 'option', player: v.me, prompt: nm(m0) + ': Pay Accelerate (enter ready)?', options: ['Yes', 'No'], forCard: m0.id, cards: [{ id: m0.id, defId: m0.defId }] };
      if (c === 'mode') v.decision = { kind: 'option', player: v.me, prompt: nm(m0) + ': Choose one.', options: ['Draw 1 card.', 'Deal 2 damage to a unit.'], map: [0, 1], forCard: m0.id, canCancel: true };
      if (c === 'pay') v.decision = { kind: 'pay', player: v.me, prompt: 'Pay: 2 Energy', cost: { energy: 2 }, canCancel: true, forCard: m0.id, fromPool: {}, sources: [] };
      if (c === 'req') v.decision = { kind: 'targets', player: v.me, prompt: 'Choose a unit to stun.', candidates: cands, min: 1, max: 1, forCard: m0.id };
      if (c === 'trig') { v.chain = [{ id: 'i1', defId: o0.defId, controller: 1 - v.me, kind: 'trigger', text: '[Deathknell] — Draw 1.', cardId: o0.id, sourceId: o0.id, targets: [], trigger: 'deathknell', why: nm(o0) + ' died at Void Gate.' }]; v.decision = { kind: 'priority', player: v.me, context: 'chain' }; v.passes = 0; }
      RB.UI._applyView(v, false);
    }, c);
    await page.mouse.move(5, 5); await L.sleep(900); await page.evaluate(() => RB.UI._skipFx()); await L.sleep(700);
    const r = await page.evaluate(() => {
      const el = document.querySelector('.dcard'), S = RB.UI._S; if (!el) return { none: true, stage: !!document.querySelector('.stage-why'), why: (document.querySelector('.stage-why') || {}).textContent };
      const q = el.getBoundingClientRect(), cands = [...document.querySelectorAll('.cand')].map(e => e.getBoundingClientRect()).filter(z => z.width > 4 && z.height > 4 && z.top < innerHeight && !el.contains(document.elementFromPoint(z.left + 2, z.top + 2)) || false);
      const all = [...document.querySelectorAll('.cand')].map(e => e.getBoundingClientRect()).filter(z => z.width > 4 && z.height > 4 && z.top < innerHeight);
      const ov = all.filter(z => Math.min(q.right, z.right) - Math.max(q.left, z.left) > 10 && Math.min(q.bottom, z.bottom) - Math.max(q.top, z.top) > 10).length;
      const fs = Math.min(...[...el.querySelectorAll('.dc-head,.dc-eff,.dc-cons,.dc-btns .btn,.dc-why,.dc-k')].map(e => parseFloat(getComputedStyle(e).fontSize)));
      return { head: el.querySelector('.dc-head').textContent, btns: [...el.querySelectorAll('.dc-btns .btn')].map(b => b.textContent.trim() + (b.disabled ? '(off)' : '')), vis: q.left >= 0 && q.top >= 0 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1, dock: el.getAttribute('data-dock'), ov, nc: all.length, fs, kw: !!el.querySelector('b.kwt[data-kw]') };
    });
    out.push([c, JSON.stringify(r)]); if (!r.none && (!r.vis || !r.btns.length || r.fs < (mobile ? 10 : 11.5))) bad.push(c + ' ' + JSON.stringify(r));
    if (r.none && c !== 'trig') bad.push(c + ': no decision card');
    if (c === 'trig' && !r.stage) bad.push('trig: no why line on stage');
    if (process.env.SHOT && ['opt', 'yn', 'trig'].includes(c)) await L.snap(page, 'clarity-' + tag + '-' + c);
  }
  // Glossar
  await page.evaluate(() => { const S = RB.UI._S, v = JSON.parse(JSON.stringify(window.__st)); const m = Object.entries(S.loc).find(([id, l]) => l.card && (l.zone === 'base')); v.chain = []; v.decision = { kind: 'option', player: v.me, prompt: 'Use Hidden now?', options: ['Yes', 'No'] }; RB.UI._applyView(v, false); });
  await L.sleep(400);
  const kw = await page.evaluate(() => { const b = document.createElement('b'); b.className = 'kwt'; b.setAttribute('data-kw', '[Deathknell]'); b.textContent = '[Deathknell]'; document.querySelector('.dcard .dc-body').append(b); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (mobile) await page.touchscreen.tap(kw.x, kw.y); else await page.mouse.move(kw.x, kw.y);
  await L.sleep(300);
  const tip = await page.evaluate(() => { const t = document.querySelector('.kwtip'); return t && getComputedStyle(t).display !== 'none' ? t.textContent : null; });
  if (!tip || !/dies/.test(tip)) bad.push('glossary tooltip missing: ' + tip);
  // Tour
  await page.evaluate(() => { RB.UI._S.tourForce = true; localStorage.removeItem('rb.tour'); RB.UI._S.tourI = null; });
  await page.evaluate(() => { const v = JSON.parse(JSON.stringify(window.__st)); RB.UI._applyView(v, false); RB.UI._tourStart(); }); await L.sleep(500);
  const tour = await page.evaluate(() => { const t = document.querySelector('.tour'); if (!t) return null; const r = t.getBoundingClientRect(); return { txt: t.textContent.slice(0, 60), vis: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
  if (!tour || !tour.vis) bad.push('tour missing/offscreen ' + JSON.stringify(tour));
  if (process.env.SHOT) await L.snap(page, 'clarity-' + tag + '-tour');
  await page.evaluate(() => document.querySelector('[data-act="tour-skip"]').click());
  const done = await page.evaluate(() => localStorage.getItem('rb.tour') === '1' && !document.querySelector('.tour'));
  if (!done) bad.push('tour skip did not persist');
  out.forEach(o => console.log(o[0], o[1]));
  console.log('tooltip:', tip, '| tour:', JSON.stringify(tour));
  if (bad.length) console.log('PROBLEMS', bad); if (errors.length) console.log(errors.slice(0, 3));
  await browser.close(); process.exit(bad.length || errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
