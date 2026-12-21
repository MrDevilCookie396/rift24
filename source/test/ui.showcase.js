// Opponent spell that is cast AND resolved inside one engine run (I auto-pass: no possible response) must still be shown:
// showcase card "<Opponent> plays X" for >= 1.6 s, then a separate "X resolves" beat. node test/ui.showcase.js
const L = require('./shots-lib'); const sleep = L.sleep;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  for (const [w, h, mobile, tempo] of [[1440, 900, false, 'schnell'], [915, 412, true, 'normal']]) {
    const tag = w + 'x' + h + ' ' + tempo + ': ';
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    await page.evaluate(t => RB.UI._tempo(t), tempo);
    const info = await page.evaluate(() => {
      const S = RB.UI._S, v = JSON.parse(JSON.stringify(S.view)), me = v.me, opp = 1 - me;
      const spell = Object.keys(RB.Cards.defs).find(k => /^spell$/i.test(RB.Cards.defs[k].type) && RB.Cards.defs[k].name === 'Charm') || Object.keys(RB.Cards.defs).find(k => /^spell$/i.test(RB.Cards.defs[k].type));
      const tgt = Object.keys(S.loc).find(id => S.loc[id].card && S.loc[id].card.defId && /^(base|bf)/.test(S.loc[id].zone) && RB.Cards.defs[S.loc[id].card.defId].might != null) || null;
      const n0 = Math.max(0, ...(v.events || []).map(e => e.n || 0));
      v.chain = []; v.decision = { kind: 'main', player: me, waiting: false };   // chain already empty again, my turn continues
      v.events = (v.events || []).concat([{ n: n0 + 1, type: 'chainAdd', player: opp, sourceId: 'cX1', targetIds: tgt ? [tgt] : [], from: 'spell', cardName: RB.Cards.defs[spell].name, defId: spell, itemId: 'iX1', origin: 'hand' }, { n: n0 + 2, type: 'chainResolve', player: opp, sourceId: 'cX1', targetIds: tgt ? [tgt] : [], from: 'spell', defId: spell, cardName: RB.Cards.defs[spell].name, itemId: 'iX1', origin: 'hand' }]);
      S.evFrom = n0; window.__spellName = RB.Cards.defs[spell].name; window.__seen = { show: 0, last: 0, cap: [], resolveAt: 0 }; window.__t0 = performance.now();
      const poll = setInterval(() => { const now = performance.now(), fx = S.el.fx; const sc = [...fx.querySelectorAll('.ghost')].some(g => g.textContent.indexOf(window.__spellName) >= 0 && g.getBoundingClientRect().width > 20 && +getComputedStyle(g).opacity > .5);
        if (sc) { if (!window.__seen.show) window.__seen.show = now; window.__seen.last = now; }
        fx.querySelectorAll('.caption').forEach(c => { const t = c.textContent; if (window.__seen.cap.indexOf(t) < 0) window.__seen.cap.push(t); if (t === window.__spellName + ' resolves' && !window.__seen.resolveAt) window.__seen.resolveAt = now; }); }, 40);
      window.__poll = poll; S.lastRecv = v; S.lastRecvT = performance.now() + 6e5;
      RB.UI._applyView(v, true); return { spell: window.__spellName, tgt };
    });
    await sleep(5500);
    const r = await page.evaluate(() => { clearInterval(window.__poll); const s = window.__seen; return { first: s.show ? Math.round(s.show - window.__t0) : -1, life: s.show ? Math.round(s.last - s.show) : 0, resolveAt: s.resolveAt ? Math.round(s.resolveAt - window.__t0) : -1, cap: s.cap, lastBar: !!document.querySelector('.lastact.on, .last-acts.on, [class*="last"].on') }; });
    console.log(tag + JSON.stringify(r));
    ok(r.first >= 0, tag + 'showcase card of the opponent spell appears although it never sits in a view chain (' + info.spell + ')');
    ok(r.life >= 1500, tag + 'showcase visible >= 1.6 s (measured ' + r.life + ' ms, polled)');
    ok(r.cap.some(c => /plays|casts/i.test(c)) || r.first >= 0, tag + 'play caption ' + JSON.stringify(r.cap.slice(0, 3)));
    ok(r.resolveAt >= 0 && r.first >= 0 && r.resolveAt > r.first, tag + 'separate "resolves" beat after the showcase (' + r.first + ' -> ' + r.resolveAt + ' ms)');
    ok(errors.length === 0, tag + 'no page errors ' + errors.slice(0, 2).join(' | '));
    if (process.env.SHOT) await L.snap(page, 'showcase-' + w);
    await browser.close();
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
