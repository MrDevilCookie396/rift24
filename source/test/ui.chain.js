// Chain panel audit: DOM vs view.chain at many states (real engine views from AI games + scripted edge cases) and during a live bot game.
// node test/ui.chain.js [--mobile] [--games N] [--shots]
const L = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const A = process.argv.slice(2), mobile = A.includes('--mobile'), shots = A.includes('--shots'), arg = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
(async () => {
  const { page, browser, errors } = await L.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
  await L.startAIGame(page); await sleep(600);
  await page.evaluate(() => {
    window.__cmp = function (v, opt) {   // compares the chain panel with view.chain; returns problems[]
      opt = opt || {}; const S = RB.UI._S, bad = [], ch = v.chain || [], box = document.querySelector('.chainbox');
      const items = [...document.querySelectorAll('.chainbox .ch-item')], ids = items.map(n => n.getAttribute('data-chain-id'));
      const exp = ch.slice().reverse().slice(0, 6).map(i => i.id);
      if (ids.join() !== exp.join()) bad.push('order/ids panel=[' + ids + '] view(top first)=[' + exp + ']');
      if (!ch.length && box && box.classList.contains('has') && !box.classList.contains('res-only')) bad.push('panel not collapsed on empty chain');
      if (ch.length && items.length && !items[0].classList.contains('top')) bad.push('first item is not .top');
      if (items.slice(1).some(n => n.classList.contains('top'))) bad.push('more than one .top');
      items.forEach((n, k) => {
        const it = ch.find(x => x.id === n.getAttribute('data-chain-id')); if (!it) return;
        const nm = it.defId && RB.Cards.defs[it.defId] ? RB.Cards.defs[it.defId].name : null;
        if (nm && n.querySelector('.ch-name').textContent !== nm) bad.push(it.id + ' name ' + n.querySelector('.ch-name').textContent + ' != ' + nm);
        if (n.classList.contains('mine') !== (it.controller === v.me)) bad.push(it.id + ' controller class wrong');
        if (!!n.querySelector('.ch-who') && n.querySelector('.ch-who').textContent.indexOf(it.controller === v.me ? 'You' : '') !== 0) bad.push(it.id + ' who label');
        if (it.why && n.querySelector('.ch-why').textContent !== String(it.why)) bad.push(it.id + ' why "' + n.querySelector('.ch-why').textContent + '" != "' + it.why + '"');
        const nt = (it.targets || []).filter(t => (S.loc[t] && S.loc[t].card) || /^bf\d/.test(t) || /^p\d$/.test(t)).length;
        if (n.querySelectorAll('.ch-tg').length !== Math.min(4, nt)) bad.push(it.id + ' target chips ' + n.querySelectorAll('.ch-tg').length + ' != ' + Math.min(4, nt));
        if (it.destName && !(n.querySelector('.ch-dst') && n.querySelector('.ch-dst').textContent.indexOf(it.destName) >= 0) && !(it.choiceText && n.textContent.indexOf(it.choiceText) >= 0)) bad.push(it.id + ' dest ' + it.destName + ' missing');
        if (typeof it.mode === 'string' && it.mode && n.textContent.indexOf(it.mode.slice(0, 20)) < 0) bad.push(it.id + ' mode missing');
        if (k === 0 && !n.querySelector('.ch-next')) bad.push('top without "Resolves next/Resolving" label');
      });
      const rm = !!(v.reorderable && v.reorderable.player === v.me && v.reorderable.ids.length > 1 && (!v.legal || v.legal.some(a => a.type === 'reorder')));
      if (!!document.querySelector('.chainbox .ro-open') !== rm && !document.querySelector('.chainbox .ro-panel')) bad.push('reorder UI ' + !!document.querySelector('.chainbox .ro-open') + ' but expected ' + rm);
      if (!rm && document.querySelector('.ro-panel')) bad.push('reorder panel without reorderable');
      const d = v.decision, mineP = d && d.kind === 'priority' && d.player === v.me && !d.confirmOnly;
      if (ch.length && box && !!mineP !== box.classList.contains('st-react')) bad.push('priority state: mine=' + mineP + ' box=' + box.className);
      if (ch.length && mineP && !/Respond/.test((document.querySelector('.ch-prio') || {}).textContent || '')) bad.push('no "Respond" priority line');
      return bad;
    };
  });
  let fails = 0; const rep = (tag, bad) => { if (bad.length) { fails++; console.log('FAIL ' + tag + ': ' + bad.slice(0, 4).join(' | ')); } };

  // ---- A: real engine views (AI vs AI games run in the page) -------------------------------------------------
  const views = await page.evaluate((games) => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks), out = [], seen = {};
    for (let g = 0; g < games; g++) {
      const st = E.createGame({ seed: 100 + g * 7, quickStart: true, players: [{ deckId: ids[g % ids.length], name: 'You' }, { deckId: ids[(g * 3 + 1) % ids.length], name: 'Computer' }] });
      for (let n = 0; n < 2500 && !st.winner; n++) {
        const d = st.decision; if (!d) break;
        const ch = st.chain || [];
        if (ch.length) { const k = ch.map(i => i.kind + ':' + (i.trigger || '') + ':' + (i.targets || []).length + (i.dest ? 'd' : '')).join('|') + '/' + (st.showdown ? 's' : '') + (d.player); if (!seen[k] && out.length < 36) { seen[k] = 1; out.push(JSON.parse(JSON.stringify(E.viewFor(st, 0)))); } }
        const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a);
      }
    }
    return out;
  }, +arg('games', 4));
  const kinds = {}; views.forEach(v => (v.chain || []).forEach(i => { kinds[i.kind + (i.trigger ? ':' + i.trigger : '')] = 1; }));
  console.log('engine views with chain:', views.length, 'kinds:', Object.keys(kinds).join(','));
  for (let i = 0; i < views.length; i++) {
    if (process.env.V) console.log('view', i, Date.now() % 100000);
    await page.evaluate(v => { RB.UI._S.lastRecv = v; RB.UI._S.lastRecvT = performance.now(); RB.UI._applyView(v, false); RB.UI._skipFx && RB.UI._skipFx(); }, views[i]);
    await sleep(120);
    rep('engine#' + i, await page.evaluate(v => window.__cmp(v), views[i]));
  }
  // ---- B: scripted edge cases (mocked view on top of the live board) ---------------------------------------
  const B = await page.evaluate(async () => {
    const S = RB.UI._S, sl = ms => new Promise(r => setTimeout(r, ms)), res = [];
    const base = JSON.parse(JSON.stringify(S.view)), me = base.me;
    const cards = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId && (l.zone === 'base' || /^bf\d/.test(l.zone))).map(([id, l]) => ({ id, defId: l.card.defId, pi: l.pi }));
    const all = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId).map(([id, l]) => ({ id, defId: l.card.defId, pi: l.pi })); const mineC = cards.find(c => c.pi === me) || all.find(c => c.pi === me) || all[0], oppC = cards.find(c => c.pi !== me) || all.find(c => c.pi !== me) || mineC;
    const spell = Object.keys(RB.Cards.defs).filter(k => RB.Cards.defs[k].type === 'spell');
    const bf = base.battlefields[0];
    const mkI = (id, o) => Object.assign({ id, defId: spell[0], controller: me, kind: 'spell', cardId: 'x' + id, targets: [] }, o);
    let n = 5e6; const apply = async (v, ev) => { v = JSON.parse(JSON.stringify(v)); v.events = (ev || []).map(e => Object.assign({ n: ++n, turn: v.turn }, e)); S.lastRecv = v; S.lastRecvT = performance.now(); RB.UI._applyView(v, false); await sl(150); return v; };
    const st = (name, fn) => res.push([name, fn]);
    const out = [];
    const run = async (name, v, ev, extra) => { const vv = await apply(v, ev); const bad = window.__cmp(vv); if (extra) { const x = extra(); if (x) bad.push(x); } out.push([name, bad]); return vv; };
    const mine = d => Object.assign({}, base, { chain: [], decision: { kind: 'priority', player: me, context: 'chain' }, legal: [{ type: 'pass' }], passes: 0, reorderable: null }, d);
    await run('empty', mine({}));
    await run('spell + opp reaction on top', mine({ chain: [mkI('c1', { defId: spell[0] }), mkI('c2', { defId: spell[1], controller: 1 - me, targets: [mineC.id], why: 'Computer played a Reaction' })] }));
    await run('opp priority', mine({ chain: [mkI('c1')], decision: { kind: 'priority', player: 1 - me, context: 'chain' } }));
    await run('resolving (no decision)', mine({ chain: [mkI('c1'), mkI('c2')], decision: null }), null, () => document.querySelector('.ch-item.top.resolving') ? null : 'no .resolving pulse');
    const trig = (id, c, o) => mkI(id, Object.assign({ kind: 'trigger', trigger: 'attack', controller: c, defId: mineC.defId, sourceId: mineC.id, cardId: mineC.id, why: 'Test attack trigger ' + id, grp: 'g1' }, o));
    await run('same-controller triggers, no reorder', mine({ chain: [trig('t1', me), trig('t2', me)] }));
    await run('same-controller triggers, reorderable mine', mine({ chain: [trig('t1', me), trig('t2', me), trig('t3', me)], reorderable: { player: me, ids: ['t3', 't2', 't1'] }, legal: [{ type: 'pass' }, { type: 'reorder', order: ['t1', 't2', 't3'] }] }));
    await run('reorderable for opponent: no UI', mine({ chain: [trig('t1', 1 - me), trig('t2', 1 - me)], reorderable: { player: 1 - me, ids: ['t2', 't1'] } }));
    await run('APNAP mixed controllers', mine({ chain: [trig('t1', me, { trigger: 'defend' }), trig('t2', 1 - me, { trigger: 'conquer' }), trig('t3', me, { trigger: 'hold' })] }));
    await run('hidden-card trigger / dest / mode', mine({ chain: [trig('t1', 1 - me, { trigger: 'play', defId: oppC.defId, sourceId: oppC.id, targets: [oppC.id, mineC.id], dest: bf.id, destName: 'Dest ' + bf.id, mode: 'Mode text A', choiceText: 'Move X to Y' }), trig('t2', me, { extra: 'Additional trigger from Foo', trigger: 'deathknell', why: 'Foo died' })] }));
    await run('6+ items overflow', mine({ chain: [1, 2, 3, 4, 5, 6, 7, 8].map(i => mkI('o' + i, { controller: i % 2 ? me : 1 - me })) }));
    // outcomes
    const three = mine({ chain: [mkI('k1'), mkI('k2', { controller: 1 - me }), mkI('k3', { controller: me, defId: spell[2] })] });
    await run('3 items', three);
    const two = Object.assign({}, three, { chain: three.chain.slice(0, 2) });
    await run('top item countered -> stamp', two, [{ type: 'counter', itemId: 'k3', player: me, cardName: 'x' }], () => document.querySelector('.ch-ghost[data-outcome="countered"]') ? null : 'no Countered stamp');
    await sl(2300); out.push(['countered stamp gone after timeout', document.querySelector('.ch-ghost') ? ['ghost lingers'] : []]);
    await run('3 items again', three);
    await run('fizzle -> stamp', two, [{ type: 'fizzle', itemId: 'k3', player: me }], () => document.querySelector('.ch-ghost[data-outcome="fizzled"]') ? null : 'no Fizzled stamp');
    await sl(2300);
    await run('resolve normally', mine({ chain: [mkI('k1')] }), null, () => document.querySelector('.ch-ghost[data-outcome="countered"]') ? 'stale stamp' : null);
    await run('last item countered -> result strip', mine({ chain: [] }), [{ type: 'counter', itemId: 'k1', player: me }], () => { const r = document.querySelector('.ch-result'); return r && r.getAttribute('data-outcome') === 'countered' ? null : 'no countered strip'; });
    await sl(3900); await apply(mine({ chain: [] })); out.push(['collapse after strip', document.querySelector('.chainbox.has') ? ['panel still open'] : []]);
    return out;
  });
  B.forEach(([name, bad]) => rep('script: ' + name, bad));

  if (shots) {
    const fs = require('fs'), path = require('path'), OUT = path.resolve(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true }); const sfx = mobile ? '-m' : '';
    const setup = (kind) => page.evaluate(async (kind) => {
      const S = RB.UI._S, sl = ms => new Promise(r => setTimeout(r, ms)); const base = JSON.parse(JSON.stringify(S.session.view)), me = base.me;
      const cards = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId && (l.zone === 'base' || /^bf\d/.test(l.zone))).map(([id, l]) => ({ id, defId: l.card.defId, pi: l.pi }));
      const all = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId).map(([id, l]) => ({ id, defId: l.card.defId, pi: l.pi })); const mc = cards.find(c => c.pi === me) || all.find(c => c.pi === me) || all[0], oc = cards.find(c => c.pi !== me) || all.find(c => c.pi !== me) || mc;
      const sp = Object.keys(RB.Cards.defs).filter(k => RB.Cards.defs[k].type === 'spell');
      let n = 9e6; const ap = v => { v = JSON.parse(JSON.stringify(v)); S.lastRecv = v; S.lastRecvT = performance.now(); RB.UI._applyView(v, false); };
      const I = (id, o) => Object.assign({ id, defId: sp[0], controller: me, kind: 'spell', cardId: 'x' + id, targets: [] }, o);
      const mk = ch => Object.assign({}, base, { chain: ch, decision: { kind: 'priority', player: me, context: 'chain' }, legal: [{ type: 'pass' }], passes: 0, reorderable: null, events: [] });
      const three = [I('a1', { defId: sp[0], targets: [oc.id], why: 'You played a spell' }), I('a2', { defId: sp[1], controller: 1 - me, targets: [mc.id], why: 'Computer responded with a Reaction' }), I('a3', { kind: 'trigger', trigger: 'attack', defId: oc.defId, controller: 1 - me, sourceId: oc.id, cardId: oc.id, targets: [mc.id, oc.id], why: 'Computer attacked at the battlefield', dest: base.battlefields[0].id, destName: 'Destination' })];
      if (kind === 'three') { ap(mk(three)); }
      if (kind === 'reorder') { const t = [1, 2, 3].map(i => I('r' + i, { kind: 'trigger', trigger: 'conquer', defId: mc.defId, sourceId: mc.id, cardId: mc.id, why: 'Conquer trigger ' + i, grp: 'g' })); const v = mk(t); v.reorderable = { player: me, ids: ['r3', 'r2', 'r1'] }; v.legal.push({ type: 'reorder', order: ['r1', 'r2', 'r3'] }); ap(v); await sl(900); document.querySelector('.ro-open') && document.querySelector('.ro-open').click(); }
      if (kind === 'countered') { ap(mk(three)); await sl(700); const v = mk(three.slice(0, 2)); v.events = [{ n: ++n, type: 'counter', itemId: 'a3', player: 1 - me }]; ap(v); (S.chGhost || []).forEach(g => { g.until += 60000; }); const st = document.createElement('style'); st.textContent = '.ch-ghost{animation:none!important}'; document.head.appendChild(st); }
    }, kind);
    for (const kind of ['three', 'reorder', 'countered']) { await setup(kind); await page.mouse.move(5, 5); await sleep(kind === 'countered' ? 450 : 1500); await page.evaluate(() => RB.UI._skipFx && RB.UI._skipFx()); await sleep(500); await page.screenshot({ path: path.join(OUT, 'chain-' + kind + sfx + '.png') }); }
    await page.evaluate(() => { const S = RB.UI._S; S.lastRecv = S.session.view; RB.UI._applyView(S.session.view, false); }); await sleep(500);
  }
  // ---- C: live bot game; the panel must converge to view.chain (never stale > 2.5 s) ---------------------------
  await page.evaluate(() => { window.__st = { bad: 0, max: 0, since: 0, seen: 0, log: [] }; setInterval(() => { const S = RB.UI._S; if (!S.inGame || !S.view) return; const v = S.view; if (!(v.chain || []).length) { window.__st.since = 0; const b = document.querySelector('.chainbox'); if (b && b.classList.contains('has') && !b.classList.contains('res-only') && !document.querySelector('.ch-ghost')) window.__st.log.push('open on empty'); return; } window.__st.seen++; const bad = window.__cmp(v).filter(x => !/priority|reorder UI|dest|mode|target chips/.test(x)); if (bad.length) { if (!window.__st.since) window.__st.since = performance.now(); const d = performance.now() - window.__st.since; if (d > window.__st.max) { window.__st.max = d; window.__st.log.push(bad[0]); } } else window.__st.since = 0; }, 150); });
  await page.evaluate(() => { const S = RB.UI._S; S.lastRecv = S.session.view; RB.UI._applyView(S.session.view, false); }); await sleep(500);
  for (let i = 0; i < +arg('steps', 260); i++) { const s = await page.evaluate(L.probe); if (s.over) break; await L.botStep(page); }
  await sleep(2500);
  const live = await page.evaluate(() => window.__st);
  console.log('live: chain frames seen=' + live.seen + ' max stale=' + Math.round(live.max) + 'ms ' + live.log.slice(0, 3).join(' | '));
  if (live.max > 2500) { fails++; console.log('FAIL live: panel stale ' + Math.round(live.max) + 'ms'); }
  if (errors.length) { fails++; console.log(errors.slice(0, 3).join('\n')); }
  console.log(fails ? 'FAILED ' + fails : 'ok chain'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
