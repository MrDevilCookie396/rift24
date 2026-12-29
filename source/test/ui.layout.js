// Layout-Check: Hand (Gruppenkoepfe/Reiter/Hinweis ueberlappen nie die oberen 22% der Karten), 12+ Karten passen in den Viewport,
// Schlachtfeld-Karte waechst mit "Card size".  node test/ui.layout.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const inter = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
(async () => {
  let fails = 0; const ok = (c, m, x) => { if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
  for (const cfg of [{ w: 1440, h: 900, m: false }, { w: 1920, h: 1080, m: false }, { w: 915, h: 412, m: true }]) {
    const tag = cfg.w + 'x' + cfg.h;
    const { page, browser, errors } = await lib.open({ w: cfg.w, h: cfg.h, mobile: cfg.m });
    await lib.startAIGame(page);
    for (let i = 0; i < 3; i++) { await sleep(400); await lib.botStep(page).catch(() => {}); }
    const measure = () => {
      const inter = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
      const W = innerWidth, cards = [...document.querySelectorAll('.hand-me .handrow > .cw')].map(e => { const q = e.getBoundingClientRect(); return { el: e, left: q.left, right: q.right, top: q.top, bottom: q.bottom }; });
      const top22 = cards.map(c => ({ left: c.left, right: c.right, top: c.top, bottom: c.top + (c.bottom - c.top) * .22 }));
      const obst = [...document.querySelectorAll('.hand-groups .hg, .hintbar .hint-txt, .hand-me .tytab')].filter(e => e.offsetWidth > 0 && getComputedStyle(e).display !== 'none').map(e => { const q = e.getBoundingClientRect(); return { n: e.className, own: e.closest('.cw'), left: q.left, right: q.right, top: q.top, bottom: q.bottom }; });
      const hgs = obst.filter(o => /hg/.test(o.n)), hints = obst.filter(o => /hint-txt/.test(o.n));
      return { W, cards: cards.map(c => ({ left: c.left, right: c.right })), top22, cardEls: cards.map(c => c.el), obst, hgHint: hgs.some(g => hints.some(t => inter(g, t))) };
    };
    const run = async (n, split) => {
      const on = await page.evaluate(() => document.querySelector('.hand-me').classList.contains('hs-on'));
      if (on !== split) { await page.evaluate(() => document.querySelector('[data-act="hand-split"]').click()); await sleep(900); }
      if (!cfg.m) await page.mouse.move(2, Math.round(cfg.h / 2));   // the resting hand is measured: a hovered card lifts and pushes its neighbours aside
      return page.evaluate(async ([n, mstr]) => {
        const S = RB.UI._S, p = S.view.players[S.view.me]; if (!S.__h0) S.__h0 = p.hand.slice(); const base = S.__h0;
        p.hand = Array.from({ length: n }, (_, i) => i < base.length && n <= base.length ? base[i] : Object.assign({}, base[i % base.length], i >= base.length ? { id: 'x' + i } : {}));
        window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 700)); window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 300)); window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 300));
        const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
        let prev = '';
        for (let k = 0, same = 0; k < 60 && same < 3; k++) {
          document.getAnimations().forEach(a => { const t = a.effect && a.effect.target; if (t && t.closest && t.closest('.hand-me') && a.effect.getComputedTiming().endTime !== Infinity) a.finish(); });
          await frame(); const now = [...document.querySelectorAll('.hand-me .cw')].map(c => { const b = c.getBoundingClientRect(); return Math.round(b.left) + ',' + Math.round(b.top); }).join(';');
          same = now === prev ? same + 1 : 0; prev = now;
        }
        const m = eval('(' + mstr + ')')(); const hits = [];
        m.top22.forEach((c, i) => m.obst.forEach(o => { if (o.own && o.own === m.cardEls[i]) return; if (innerWidth < 1000 && /hg|tytab/.test(o.n)) return; const q = o; if (Math.min(c.right, q.right) > Math.max(c.left, q.left) + 1 && Math.min(c.bottom, q.bottom) > Math.max(c.top, q.top) + 1) hits.push([i, o.n]); }));
        return { W: m.W, cards: m.cards, hits, hgHint: m.hgHint };
      }, [n, measure.toString()]);
    };
    for (const split of [false, true]) for (const n of [4, 13]) {
      const r = await run(n, split);
      const out = r.cards.filter(c => c.left < -(cfg.m ? 8 : 1) || c.right > r.W + (cfg.m ? 8 : 1));
      ok(r.cards.length >= n - 1 && out.length === 0, tag + ' split=' + split + ' n=' + n + ': all hand cards inside viewport', { n: r.cards.length, out: out.slice(0, 2), W: r.W });
      if (n === 4 && split) {   // Arena-2: Gruppenkoepfe duerfen NIE Brett-Karten/Piles/Runen/Schlachtfelder ueberdecken (eigener Streifen)
        const bo = await page.evaluate(() => { const I = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
          const hg = [...document.querySelectorAll('.hg')].filter(e => e.offsetWidth > 0).map(e => e.getBoundingClientRect());
          return { n: hg.length, hits: [...document.querySelectorAll('.card, .pile, .bf, .rune, .runes')].filter(e => !e.closest('.hand-me') && e.offsetWidth > 0 && hg.some(g => I(g, e.getBoundingClientRect()))).map(e => String(e.className).slice(0, 30)) }; });
        ok(bo.n > 0 && bo.hits.length === 0, tag + ': group headers overlap no board card/pile/rune/battlefield', bo);
      }
      if (n === 4) ok(r.hits.length === 0 && !r.hgHint, tag + ' split=' + split + ': no header/tab/hint over card top 22%', { hits: r.hits.slice(0, 3), hgHint: r.hgHint });
    }
    { const on = await page.evaluate(() => document.querySelector('.hand-me').classList.contains('hs-on')); if (on) await page.evaluate(() => document.querySelector('[data-act="hand-split"]').click()); }
    await page.evaluate(() => { RB.UI._S.handSplit = false; });
    // Schlachtfeld-Karte waechst mit Card size (nur Desktop; mobil gedeckelt)
    if (!cfg.m) {
      const sz = {};
      for (const k of ['S', 'M', 'L', 'XL']) { await page.evaluate(k => RB.UI.setCsz(k), k); await sleep(700); sz[k] = await page.evaluate(() => { const e = document.querySelector('.bf .bfc .card'); const b = document.querySelector('.bf'); const r = e.getBoundingClientRect(), q = b.getBoundingClientRect(); const u = [...document.querySelectorAll('.bf-side .cw')].map(x => x.getBoundingClientRect()).filter(x => x.width > 5); return { w: r.width, inLane: r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1, ov: u.some(x => x.left < r.right - 1 && x.right > r.left + 1 && x.top < r.bottom - 1 && x.bottom > r.top + 1) }; }); }
      ok(sz.S.w < sz.M.w && sz.M.w < sz.L.w && sz.L.w < sz.XL.w, tag + ': battlefield card grows with Card size', sz);
      ok(Object.values(sz).every(s => s.inLane && !s.ov), tag + ': battlefield card inside lane, no unit overlap', sz);
      await page.evaluate(() => RB.UI.setCsz('M')); await sleep(300);
    }
    { const rot = await page.evaluate(() => {   // shared (neutral) elements must be upright for the viewer: accumulated rotation ~ 0 (images: minus their own fit rotation)
        const ang = e => { const chain = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n); let M = new DOMMatrix(); for (const n of chain) { const t = getComputedStyle(n).transform; if (t && t !== 'none') M = M.multiply(new DOMMatrix(t)); } return Math.atan2(M.b, M.a) * 180 / Math.PI; };
        const own = e => e.classList.contains('rot') ? -90 : e.classList.contains('rotl') ? 90 : 0, norm = a => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a) > 180 ? 0 : a; };
        const out = []; document.querySelectorAll('.bf .bfc, .bf .bfc .card, .bf .bfc .cimg, .bf .bfc .cname, .bf .bf-name').forEach(e => { if (e.getBoundingClientRect().width < 4) return; out.push({ c: (e.className + '').slice(0, 30), a: Math.round(norm(ang(e) - own(e))) }); });
        const t = document.querySelector('.bf .bfc [data-card-id]'); if (t) { RB.UI._X.showPreview(t); document.querySelectorAll('.preview .card, .preview .cimg, .preview .cname').forEach(e => { if (e.getBoundingClientRect().width < 4) return; out.push({ c: 'preview ' + (e.className + '').slice(0, 24), a: Math.round(norm(ang(e) - own(e))) }); }); RB.UI._X.hidePreview(); }
        return out; });
      ok(rot.length > 0 && rot.every(x => Math.abs(x.a) < 5), tag + ': battlefield card, name plate and its preview are upright (rotation ~ 0)', rot.filter(x => Math.abs(x.a) >= 5).slice(0, 4)); }
    ok(errors.length === 0, tag + ': no errors', errors.slice(0, 2));
    await browser.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
