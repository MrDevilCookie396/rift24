// v13 in-place interactions: action bubble on the card, drag-to-move, drag-to-target, floating confirm chip, decision card near its source.
// node test/ui.inplace.js   (desktop 1440x900, mobile 915x412 + 740x360; SHOT=1 writes test/out/shots/inplace-*.png)
const L = require('./shots-lib'); const sleep = L.sleep;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const configs = (process.env.CFG ? JSON.parse(process.env.CFG) : [[1440, 900, false], [915, 412, true], [740, 360, true]]);
const snap = async (page, n) => { if (process.env.SHOT) await L.snap(page, 'inplace-' + n); };
const cardPt = (page, id) => page.evaluate(id => { const els = [...document.querySelectorAll('[data-card-id="' + id + '"]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && !e.closest('.preview') && !e.closest('.modal-host'); }); for (const e of els) { const r = e.getBoundingClientRect(); const gp = []; for (let j = 1; j < 10; j++) for (let i = 1; i < 10; i++) gp.push([i, j]); gp.sort((a, b) => Math.hypot(a[0] - 5, a[1] - 3) - Math.hypot(b[0] - 5, b[1] - 3)); for (const [i, j] of gp) { const x = r.left + r.width * i / 10, y = r.top + r.height * j / 10; if (x < 0 || y < 0 || x > innerWidth - 1 || y > innerHeight - 1) continue; const t = document.elementFromPoint(x, y); const c = t && t.closest('[data-card-id]'); if (c && c.getAttribute('data-card-id') === id) return { x, y, r: { l: r.left, t: r.top, w: r.width, h: r.height } }; } } return null; }, id);
const capture = page => page.evaluate(() => { const S = RB.UI._S; if (!S.session.__cov) { const o = S.session.send.bind(S.session); S.session.__cov = true; window.__cap = null; S.session.send = a => { if (window.__cap) window.__cap.push(JSON.parse(JSON.stringify(a))); else o(a); }; } window.__cap = []; });
const release = page => page.evaluate(() => { const c = window.__cap; window.__cap = null; return c; });
const myMain = page => page.evaluate(() => { const S = RB.UI._S, d = S.view && S.view.decision; return !!d && d.player === S.view.me && d.kind === 'main'; });
const waitFor = async (page, fn, arg, ms) => { const t0 = Date.now(); for (;;) { const r = await page.evaluate(fn, arg).catch(() => null); if (r || Date.now() - t0 > (ms || 3000)) return r; await sleep(40); } };
const hasAp = () => { const S = RB.UI._S; return !!document.querySelector('.apanel') && !!S.ap && performance.now() - S.ap.t0 > 360; };   // the bubble ignores presses for 320 ms after opening (ghost-click guard)
const settled = async page => { await waitFor(page, () => !RB.UI._S.drag && !document.querySelector('.drag-ghost'), null, 3000); };
// tap a card until the bubble shows (diagnostics on failure)
const quiet = () => { const S = RB.UI._S, n = performance.now(); return !S.drag && !S.pd && n - (S.dragEnd || 0) > 450 && (!S.apPressT || n - S.apPressT > 450) && (!S.apSent || n - S.apSent.t > 450 || S.apSent.view !== S.view); };   // double-tap / ghost-click guards of the UI (350 ms) must have expired
const tapOpen = async (page, id, tag, again) => { await waitFor(page, quiet, null, 3000); if (!again) await page.evaluate(() => { const S = RB.UI._S; if (S.pinned) { RB.UI._X.hidePreview(); } });   // a pinned card preview would swallow the first tap (by design: tap outside closes it)
 await page.evaluate(() => { RB.UI._S.apSent = null; }); const p = await cardPt(page, id); if (!p) return { ok: false, why: 'no hit point' }; const v0 = await page.evaluate(() => RB.UI._S.view); await L.tap(page, p.x, p.y); let ok = await waitFor(page, hasAp, null, 2500);
  if (!ok && !again) { const hot = await page.evaluate(() => ({ n: RB.UI._S.view && RB.UI._S.view.seq, ap: !!document.querySelector('.apanel') })); const p2 = await cardPt(page, id); if (p2) { await waitFor(page, quiet, null, 3000); await L.tap(page, p2.x, p2.y); ok = await waitFor(page, hasAp, null, 2500); if (ok) console.log('NOTE ' + tag + ': first tap lost (re-render race), second tap opened the bubble'); } }
  if (ok) return { ok: true, p }; const dg = await page.evaluate(({ x, y, id }) => { const S = RB.UI._S, t = document.elementFromPoint(x, y); const X = RB.UI._X; const direct = (() => { try { return X.handleCard(id, t.closest('.cw') || t, null); } catch (e) { return 'ERR ' + e.message; } })(); const ap = !!document.querySelector('.apanel'); if (ap) X.closeAP(); return { direct, apAfterDirect: ap, mov: X.movableOwn(id), elig: X.bubbleEligible(id), mt: S.moveTo[id] && [...S.moveTo[id]], zone0: S.loc[id] && S.loc[id].zone, touch: !!S.touch, evPos: S.evPos, vq: S.vq.length, hold: Math.round(S.holdUntil - performance.now()), stack: document.elementsFromPoint(x, y).slice(0, 6).map(e => (e.className + '').slice(0, 30)), inHand: !!(t && t.closest('.hand-me')), zone: t && t.closest('[data-zone]') && t.closest('[data-zone]').getAttribute('data-zone'), fan: RB.Mobile && RB.Mobile.fanState(), hit: t && t.className, pinned: !!S.pinned, peek: S.peek, pop: !!S.popover, modal: !!S.modal, sel: S.sel.length, apSent: !!S.apSent, pressAge: performance.now() - (S.apPressT || 0), dragEnd: performance.now() - (S.dragEnd || 0), dk: S.view.decision && S.view.decision.kind }; }, { x: p.x, y: p.y, id }); console.log('TAPDBG', tag, JSON.stringify(dg)); return { ok: false, p, dg }; };
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

(async () => {
  for (const [w, h, mobile] of configs) {
    const tag = w + 'x' + h + (mobile ? 'm' : 'd') + ': ';
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    // find my main phase with a movable unit
    let unit = null;
    for (let i = 0; i < 900 && !unit; i++) {
      if (i % 25 === 0 && await page.evaluate(() => RB.UI._S.view.phase === 'gameover')) { page.__navs = undefined; await page.reload(); await sleep(400); page.__navs = 0; await L.startAIGame(page).catch(() => {}); }
      unit = await page.evaluate(() => { const S = RB.UI._S, X = RB.UI._X, d = S.view.decision; if (!d || d.player !== S.view.me || d.kind !== 'main') return null; const ids = Object.keys(S.loc).filter(id => X.movableOwn(id)); return ids.length ? { id: ids[0], dests: [...S.moveTo[ids[0]]].filter(t => t !== S.loc[ids[0]].zone), zone: S.loc[ids[0]].zone } : null; });
      if (!unit) await L.botStep(page);
    }
    ok(!!unit, tag + 'reached main phase with a movable unit');
    if (unit) {
      await capture(page); await page.evaluate(() => { const S = RB.UI._S; S.apSent = null; S.sel = []; });
      // 1) tap/click opens the bubble at the card
      await waitFor(page, id => RB.UI._X.movableOwn(id), unit.id, 3000); const fresh = await page.evaluate(id => { const S = RB.UI._S; return RB.UI._X.movableOwn(id) ? [...S.moveTo[id]].filter(t => t !== S.loc[id].zone) : null; }, unit.id); if (fresh) unit.dests = fresh;
      const to = await tapOpen(page, unit.id, tag); const p = to.p || { x: 0, y: 0, r: { l: 0, t: 0, w: 1, h: 1 } };
      const b = await page.evaluate(() => { const P = document.querySelector('.apanel'); if (!P) return null; const r = P.getBoundingClientRect(); const hand = [...document.querySelectorAll('.hand-me .handrow > *')].map(e => e.getBoundingClientRect()).filter(q => q.width > 4); return { l: r.left, t: r.top, r: r.right, b: r.bottom, vis: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, dst: [...P.querySelectorAll('.ap-btn.dst')].map(e => e.getAttribute('data-ap-dest')), hs: [...P.querySelectorAll('.ap-btn')].map(e => e.getBoundingClientRect().height), hand: hand.some(q => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top), side: P.getAttribute('data-side'), tail: getComputedStyle(P, '::after').content }; });
      ok(!!b, tag + 'click on a movable unit opens the action bubble'); 
      if (b) {
        ok(b.vis, tag + 'bubble fully on-screen'); ok(!b.hand, tag + 'bubble not over the hand/thumb zone');
        const near = Math.min(Math.abs(b.t - (p.r.t + p.r.h)), Math.abs(p.r.t - b.b), Math.abs(b.l - (p.r.l + p.r.w)), Math.abs(p.r.l - b.r)); ok(near < 40, tag + 'bubble sits at the card (gap ' + Math.round(near) + 'px)');
        ok(b.dst.length === unit.dests.length, tag + 'one direct destination button per legal destination (' + b.dst.length + ')'); if (b.dst.length !== unit.dests.length) console.log('DBG', JSON.stringify(await page.evaluate(id => { const S = RB.UI._S; return { id, ap: S.ap && S.ap.id, txt: document.querySelector('.apanel').textContent, mt: S.moveTo[id] && [...S.moveTo[id]], zone: S.loc[id] && S.loc[id].zone, dk: S.view.decision.kind, mov: RB.UI._X.movableOwn(id) }; }, unit.id)));
        if (mobile) ok(Math.min.apply(null, b.hs) >= 43.5, tag + 'bubble buttons >= 44px (min ' + Math.min.apply(null, b.hs).toFixed(1) + ')');
        await snap(page, 'bubble-' + w);
        // hover tooltip (desktop)
        if (!mobile) { const q = await page.evaluate(() => { const e = document.querySelector('.apanel .ap-btn.dst'); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await page.mouse.move(q.x, q.y); await sleep(150); ok(await page.evaluate(() => { const t = document.querySelector('.apanel .ap-tip'); return !!t && t.classList.contains('on') && t.textContent.length > 5; }), tag + 'hover shows the full tooltip'); }
        // click a destination button -> exactly the legal move
        const q = await page.evaluate(() => { const e = document.querySelector('.apanel .ap-btn.dst'); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, to: e.getAttribute('data-ap-dest') }; });
        await L.tap(page, q.x, q.y); await waitFor(page, () => window.__cap && window.__cap.length, null, 2500); const cap = await release(page);
        ok(cap.length === 1 && cap[0].type === 'move' && unit.dests.indexOf(cap[0].to) >= 0 && cap[0].unitIds.length === 1 && cap[0].unitIds[0] === unit.id, tag + 'bubble button sends the move action ' + JSON.stringify(cap));
      }
      // keyboard fallback: Escape closes the bubble, plain click on empty table closes it
      await capture(page); await page.evaluate(() => { const S = RB.UI._S; S.apSent = null; S.sel = []; }); await sleep(100);
      const t2 = await tapOpen(page, unit.id, tag + 'reopen');
      ok(t2.ok, tag + 'bubble reopens'); await page.keyboard.press('Escape'); await waitFor(page, () => !document.querySelector('.apanel'), null, 2000);
      ok(await page.evaluate(() => !document.querySelector('.apanel')), tag + 'Escape closes the bubble');
      // "Select to move" still available (group move / old flow)
      await page.evaluate(() => { RB.UI._S.apSent = null; }); await tapOpen(page, unit.id, tag + 'select');
      await page.evaluate(() => { const b = document.querySelector('.apanel .ap-btn.mv'); if (b) { const r = b.getBoundingClientRect(); window.__mv = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } });
      const mvp = await page.evaluate(() => window.__mv); if (mvp) { await L.tap(page, mvp.x, mvp.y); await waitFor(page, id => RB.UI._S.sel.includes(id), unit.id, 2000); } ok(await page.evaluate(id => RB.UI._S.sel.includes(id), unit.id), tag + '"Select to move" selects the unit (fallback flow)');
      await page.evaluate(() => { RB.UI._S.sel = []; RB.UI._X.refresh(); });
      // 2) drag the unit onto a battlefield
      await capture(page); await settled(page);
      const dest = unit.dests.find(t => /^bf/.test(t)) || unit.dests[0];
      const dp = await page.evaluate(t => { const els = [...document.querySelectorAll('[data-dest="' + t + '"]')].filter(e => e.getBoundingClientRect().width > 4); if (!els.length) return null; const r = els[0].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, dest);
      const a = await cardPt(page, unit.id);
      if (dp && a) {
        await L.drag(page, a, dp); await waitFor(page, () => window.__cap && window.__cap.length, null, 2500); const cap2 = await release(page); await settled(page);
        ok(cap2.length === 1 && cap2[0].type === 'move' && cap2[0].to === dest, tag + 'drag unit onto ' + dest + ' sends the move ' + JSON.stringify(cap2));
        // invalid drop: spring back, nothing sent
        await capture(page); const a2 = await cardPt(page, unit.id); if (a2) await L.drag(page, a2, { x: w / 2, y: 70 }); await sleep(150); await settled(page); const cap3 = await release(page);
        ok(cap3.length === 0, tag + 'invalid drop sends nothing (card springs back)'); ok(await waitFor(page, () => !RB.UI._S.drag && !document.querySelector('.drag-ghost'), null, 3000), tag + 'no drag ghost left');
      } else ok(false, tag + 'destination element or unit point for drag');
    }
    // 3) floating confirm chip + decision near source (synthetic decisions on the real board)
    const syn = await page.evaluate(async () => {
      const S = RB.UI._S, sl = ms => new Promise(x => setTimeout(x, ms)); const v = JSON.parse(JSON.stringify(S.view));
      const b = Object.entries(S.loc).filter(([id, l]) => l.card && l.card.defId && (l.zone === 'base' || /^bf\d/.test(l.zone)) && RB.Cards.defs[l.card.defId].might != null).map(([id]) => id);
      if (b.length < 1) return { skip: true, n: b.length };
      v.chain = []; v.decision = { kind: 'targets', player: v.me, prompt: 'Choose up to 2 units.', candidates: b.slice(0, 3), min: 1, max: 2, forCard: b[0] };
      const pi = Math.min(1, Math.min(3, b.length) - 1);
      window.__st = v; S.lastRecv = v; S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(JSON.parse(JSON.stringify(v)), false); await sl(700); return { ids: [b[0], b[Math.min(1, Math.min(3, b.length) - 1)]], cands: b.slice(0, 3) };
    });
    if (syn.skip) console.log('SKIP chip (units on board: ' + syn.n + ')'); else {
      await capture(page); const cp = await cardPt(page, syn.ids[1]); await L.tap(page, cp.x, cp.y); await waitFor(page, () => !!document.querySelector('.pickchip'), null, 2500);
      const ch = await page.evaluate(id => { const c = document.querySelector('.pickchip'); if (!c) return null; const r = c.getBoundingClientRect(), e = [...document.querySelectorAll('[data-card-id="' + id + '"]')].find(e => e.getBoundingClientRect().width > 4), q = e.getBoundingClientRect(); const hand = [...document.querySelectorAll('.hand-me .handrow > *')].map(e => e.getBoundingClientRect()).filter(q => q.width > 4); return { vis: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, dist: Math.hypot(r.left + r.width / 2 - (q.left + q.width / 2), r.top + r.height / 2 - (q.top + q.height / 2)), hand: hand.some(k => r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top), h: r.height, n: c.textContent }; }, syn.ids[1]);
      ok(!!ch, tag + 'picking a target shows the floating confirm chip');
      if (ch) { ok(ch.vis && !ch.hand, tag + 'chip on-screen, not over hand'); ok(ch.dist < 260, tag + 'chip near the picked card (' + Math.round(ch.dist) + 'px)'); if (mobile) ok(ch.h >= 43, tag + 'chip buttons >= 44px'); await snap(page, 'chip-' + w);
        const bt = await page.evaluate(() => { const e = document.querySelector('.pickchip [data-pc="confirm"]'); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await L.tap(page, bt.x, bt.y); await waitFor(page, () => window.__cap && window.__cap.length, null, 2500); const cap = await release(page);
        ok(cap.length === 1 && cap[0].type === 'choose' && cap[0].ids.length === 1 && syn.cands.indexOf(cap[0].ids[0]) >= 0, tag + 'chip Confirm sends choose ' + JSON.stringify(cap)); }
      // decision card near its source
      const dn = await page.evaluate(async id => { const S = RB.UI._S, sl = ms => new Promise(x => setTimeout(x, ms)); const v = JSON.parse(JSON.stringify(window.__st)); v.decision = { kind: 'option', player: v.me, prompt: 'Pay Accelerate (enter ready)?', options: ['Yes – pay', 'No – skip'], values: [1, 0], forCard: id }; S.lastRecv = v; S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(JSON.parse(JSON.stringify(v)), false); await sl(700);
        const d = document.querySelector('.dcard'); if (!d) return null; const r = d.getBoundingClientRect(), e = [...document.querySelectorAll('[data-card-id="' + id + '"]')].find(e => e.getBoundingClientRect().width > 4 && !e.closest('.dcard')), q = e.getBoundingClientRect();
        const gap = Math.max(0, Math.max(q.left - r.right, r.left - q.right)) + Math.max(0, Math.max(q.top - r.bottom, r.top - q.bottom)); return { gap, dock: d.getAttribute('data-dock'), vis: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, over: r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top }; }, syn.ids[0]);
      ok(!!dn && dn.vis && !dn.over, tag + 'decision card visible and not over its source ' + JSON.stringify(dn)); if (dn) { ok(dn.dock === 's' ? dn.gap < 40 : true, tag + 'decision card docks at the source when room (' + dn.dock + ', gap ' + Math.round(dn.gap) + ')'); await snap(page, 'dcard-' + w); }
    }
    ok(errors.length === 0, tag + 'no page errors ' + errors.slice(0, 2).join(' | '));
    await browser.close();
  }
  // 4) drag a hand spell onto its target (desktop; one gesture plays + targets)
  { const { page, browser, errors } = await L.open({ w: 1440, h: 900 }); await L.startAIGame(page); const tried = new Set(); const tp = {}; let result = null;
    for (let i = 0; i < 1200 && !result; i++) {
      const sp = await page.evaluate(tr => { const S = RB.UI._S, d = S.view.decision; if (!d || d.player !== S.view.me || d.kind !== 'main') return null; const me = S.view.me; for (const c of S.view.players[me].hand) { const pl = S.plays[c.id] || []; if (tr.includes(c.id + '@' + S.view.turn)) continue; if (pl.length >= 1 && pl.every(x => !x.to) && RB.Cards.defs[c.defId] && (() => { try { const cl = RB.Engine.clone(S.session._state(), { noLog: true }); const r = RB.Engine.applyAction(cl, me, JSON.parse(JSON.stringify(pl[0]))); const dd = cl.decision; return !!(r && r.ok !== false && dd && dd.kind === 'targets' && !dd.isCost && (dd.candidates || []).some(k => S.loc[k] && /^(base|bf)/.test(S.loc[k].zone))); } catch (e) { return false; } })()) return { id: c.id, name: RB.Cards.defs[c.defId].name, key: c.id + '@' + S.view.turn }; } return null; }, [...tried]);
      if (!sp) { await L.botStep(page); continue; }
      tried.add(sp.key); await capture(page); await page.evaluate(() => { RB.UI._S.apSent = null; });
      const a0 = await cardPt(page, sp.id); if (!a0) continue; await page.mouse.move(a0.x, a0.y); await page.mouse.down(); for (let j = 1; j <= 6; j++) { await page.mouse.move(a0.x + j * 6, a0.y - j * 14); await sleep(20); }
      const info = await page.evaluate(() => { const D = RB.UI._S.drag; const t = D && D.targets; return { drag: !!D, kind: D && D.kind, any: D && D.any && D.any.length, id: D && D.id, tprobe: D && D.tprobe, ids: t ? [...t].filter(id => document.querySelector('.card[data-card-id="' + id + '"]')) : [] }; });
      const tid = info.ids[0];
      (tp[info.tprobe] = (tp[info.tprobe] || 0) + 1); if (process.env.DBG) console.log('DRAGINFO', sp.name, JSON.stringify(info)); if (!tid) { await page.mouse.up(); await sleep(300); await release(page); continue; }
      const b = await cardPt(page, tid); for (let j = 1; j <= 8; j++) { await page.mouse.move(a0.x + (b.x - a0.x) * j / 8, a0.y + (b.y - a0.y) * j / 8); await sleep(15); } await page.mouse.up(); await sleep(400); const cap = await release(page);
      result = { sp, tid, cap }; }
    if (!result) console.log('SKIP drag-to-target: no spell with a board target reached (tried ' + tried.size + ', probes ' + JSON.stringify(tp) + ')');
    else { const c = result.cap; ok(c.length === 1 && c[0].type === 'play' && c[0].cardId === result.sp.id, 'drag-to-target: ' + result.sp.name + ' dropped on ' + result.tid + ' sends the play action ' + JSON.stringify(c));
      const auto = await page.evaluate(() => { const A = RB.UI._S.autoT; return A ? { forCard: A.forCard, target: A.target } : null; }); ok(!!auto && auto.target === result.tid, 'drag-to-target: the dropped target is queued to answer the target prompt automatically ' + JSON.stringify(auto)); }
    ok(errors.length === 0, 'desktop drag-to-target no page errors ' + errors.slice(0, 2).join(' | ')); await browser.close(); }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
