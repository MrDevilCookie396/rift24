// "What exactly did the opponent do?": scripted engine plays of the opponent (Accelerate, from Hidden, Repeat, additional cost) -> showcase chips + turn recap in order.
// node test/ui.oppclarity.js   (SHOT=1 -> test/out/shots/oppc-*.png)
const L = require('./shots-lib'); const sleep = L.sleep; const fs = require('fs'), path = require('path');
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures-decks.json'), 'utf8'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  for (const [w, h, mobile] of [[1440, 900, false], [915, 412, true]].slice(0, +process.env.N || 2)) {
    const tag = w + 'x' + h + ': ';
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    await page.waitForFunction(() => { const v = RB.UI._S.view; return v && v.decision && v.decision.player === v.me && v.decision.kind === 'main'; }, null, { timeout: 90000 }).catch(() => {});
    await sleep(2500); await page.evaluate(() => RB.UI._tempo('normal'));
    await page.evaluate(fx => {
      const E = RB.Engine, I = E._;
      const s = E.createGame({ seed: 5, quickStart: true, players: [{ deck: fx[0] }, { deck: fx[1] }] });
      const run = () => { for (let i = 0; i < 80; i++) { const d = s.decision; if (!d || d.kind === 'main') return; const la = E.legalActions(s, d.player); const a = la.find(x => x.type === 'pass') || la[0]; const r = E.applyAction(s, d.player, a); if (!r.ok) throw new Error(r.error); } };
      while (s.phase === 'mulligan') E.applyAction(s, s.decision.player, { type: 'choose', ids: [] });
      run(); if (s.active !== 1) { E.applyAction(s, s.active, { type: 'endTurn' }); run(); }
      const put = (p, defId, zone) => { const c = I.newCard(s, defId, p, zone); c.controller = p; c.playedTurn = 0; const pl = s.players[p]; if (zone === 'base') pl.base.push(c); else if (/^bf/.test(zone)) I.getBf(s, zone).units.push(c); else pl[zone].push(c); return c; };
      const P = s.players[1]; P.runes.push(...P.runeDeck.splice(0).map(r => (r.zone = 'runes', r.exhausted = false, r))); P.hand.splice(0); P.pool.power.any = 2;
      const garen = put(1, 'pakaa_cub', 'base');
      const c = { acc: put(1, 'legion_rearguard', 'hand'), hid: put(1, 'pakaa_cub', 'hand'), rep: put(1, 'blood_rush', 'hand'), cost: put(1, 'meditation', 'hand') };
      c.hid.zone = 'hidden'; c.hid.hiddenAt = 'bf0'; c.hid.hiddenTurn = s.turn - 1; c.hid.faceDown = true; P.hand.splice(P.hand.indexOf(c.hid), 1); const b = I.getBf(s, 'bf0'); (b.hidden = b.hidden || []).push(c.hid);
      b.controller = 1; put(1, 'pakaa_cub', 'bf0');
      s.evSeq = 10000;
      window.__T = { s, E, c, garen, push() { const S = RB.UI._S, v = E.viewFor(s, 0); S.lastRecv = v; S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(v, true); },
        step(name) {
          const me = () => s.decision && s.decision.player;
          if (name === 'end') { run(); const r = E.applyAction(s, 1, { type: 'endTurn' }); if (!r.ok) throw new Error('end: ' + r.error); run(); return; }
          run(); const card = c[name];
          let a = E.legalActions(s, 1).filter(x => x.type === 'play' && x.cardId === card.id);
          a = name === 'acc' ? a.find(x => x.accelerate && x.to === 'base') : name === 'rep' ? a.find(x => x.extra) : a[0];
          if (!a) throw new Error(name + ': no action ' + JSON.stringify(E.legalActions(s, 1).filter(x => x.cardId === card.id)));
          const r = E.applyAction(s, 1, a); if (!r.ok) throw new Error(name + ': ' + r.error);
          for (let i = 0; i < 10 && s.decision && !['main', 'priority'].includes(s.decision.kind); i++) {   // Ziele / Zusatzkosten waehlen
            const la = E.legalActions(s, me()); const d = s.decision; let pick = la.find(x => JSON.stringify(x).indexOf(garen.id) >= 0) || la.find(x => x.type !== 'cancel'); if (d.kind === 'targets') pick = { type: 'choose', ids: d.candidates.indexOf(garen.id) >= 0 ? [garen.id] : d.candidates.slice(0, d.min || 1) }; else if (d.kind === 'cards') pick = { type: 'choose', ids: [garen.id] }; const r2 = E.applyAction(s, me(), pick); if (!r2.ok) throw new Error(name + ' choice: ' + r2.error + ' ' + JSON.stringify({ d, pick }).slice(0, 700)); }
        } };
      window.__T.push();
    }, FX);
    await sleep(2500);
    const want = { acc: [/Accelerated/, /→ Base/, /Paid/], hid: [/From Hidden/, /→ /], rep: [/Repeat paid ×2/, /Target/], cost: [/Exhausted Pakaa Cub/] };
    for (const name of ['acc', 'hid', 'rep', 'cost']) {
      await page.evaluate(n => { window.__T.step(n); window.__seen = []; window.__poll = setInterval(() => document.querySelectorAll('.howchips').forEach(x => { if (x.closest('.recap') || x.getBoundingClientRect().width < 10) return; const id = x.getAttribute('data-how-card'); if (id === window.__T.c[n].id && +getComputedStyle(x.closest('.ghost, .stage-card, .howchips')).opacity > .5) window.__seen.push([...x.children].map(y => y.textContent).join(' | ')); }), 60); window.__T.push(); }, name);
      await sleep(name === 'acc' || name === 'hid' ? 1100 : 900); if (process.env.SHOT) await L.snap(page, 'oppc-' + w + '-' + name);
      await sleep(2600);
      const txt = await page.evaluate(() => { clearInterval(window.__poll); return window.__seen[0] || ''; });
      ok(want[name].every(re => re.test(txt)), tag + name + ' showcase chips: ' + (txt || '(none)'));
      // Kette leeren (beide passen), bevor die naechste Karte kommt
      await page.evaluate(() => { const T = window.__T, s = T.s; for (let i = 0; i < 20 && s.decision && s.decision.kind !== 'main'; i++) { const la = T.E.legalActions(s, s.decision.player); T.E.applyAction(s, s.decision.player, la.find(x => x.type === 'pass') || la[0]); } T.push(); });
      await sleep(1800);
    }
    // Faehigkeit + eigene Accelerate-Einheit: Puls mit Namen / "Ready!" am Brett
    await page.evaluate(() => { const T = window.__T; window.__fl = []; window.__flP = setInterval(() => document.querySelectorAll('.fxf, .howchips').forEach(x => window.__fl.push(x.textContent)), 50);
      const s = T.s, c = T.E._.newCard(s, 'lee_sin_ascetic', 1, 'base'); c.controller = 1; c.playedTurn = 0; s.players[1].base.push(c); T.lee = c; T.push(); });
    await sleep(1200);
    await page.evaluate(() => { const T = window.__T; const a = T.E.legalActions(T.s, 1).find(x => x.type === 'activate' && x.cardId === T.lee.id); if (!a) throw new Error('no activate'); const r = T.E.applyAction(T.s, 1, a); if (!r.ok) throw new Error(r.error); T.push(); });
    await sleep(3500);
    const fl = await page.evaluate(() => { clearInterval(window.__flP); return [...new Set(window.__fl)]; });
    ok(fl.some(t => /⚡ .*Buff me/.test(t)), tag + 'activation: pulse with the ability name on the source');
    await page.evaluate(() => { const T = window.__T, s = T.s; for (let i = 0; i < 20 && s.decision && s.decision.kind !== 'main'; i++) { const la = T.E.legalActions(s, s.decision.player); T.E.applyAction(s, s.decision.player, la.find(x => x.type === 'pass') || la[0]); }
      const c = T.E._.newCard(s, 'legion_rearguard', 1, 'hand'); c.controller = 1; s.players[1].hand.push(c); s.players[1].pool.power.any = 2; T.acc2 = c; T.push(); });
    await sleep(1500);
    await page.evaluate(() => { const T = window.__T; window.__fl = []; window.__flP = setInterval(() => document.querySelectorAll('.fxf').forEach(x => window.__fl.push(x.textContent)), 50);
      const a = T.E.legalActions(T.s, 1).find(x => x.type === 'play' && x.cardId === T.acc2.id && x.accelerate && x.to === 'base'); T.E.applyAction(T.s, 1, a); T.push(); });
    await sleep(6000);
    ok(await page.evaluate(() => { clearInterval(window.__flP); return window.__fl.some(t => t === 'Ready!'); }), tag + 'accelerated unit: "Ready!" flash on the board');
    await page.evaluate(() => { window.__T.step('end'); window.__T.push(); });
    await sleep(2600); if (process.env.SHOT) await L.snap(page, 'oppc-' + w + '-recap');
    const rc = await page.evaluate(() => [...document.querySelectorAll('.recap .rc-item')].map(e => e.querySelector('.rc-t').textContent + ' [' + [...e.querySelectorAll('.hc')].map(y => y.textContent).join(' | ') + ']'));
    console.log(rc.join('\n'));
    const idx = re => rc.findIndex(t => re.test(t));
    const order = [idx(/plays Legion Rearguard.*Accelerated/), idx(/plays Pakaa Cub.*From Hidden/), idx(/plays Blood Rush.*Repeat paid/), idx(/plays Meditation.*Exhausted Pakaa Cub/)];
    ok(order.every(i => i >= 0) && order.every((x, i) => !i || x > order[i - 1]), tag + 'recap auto-shown at start of my turn, actions in order ' + JSON.stringify(order));
    const hit = await page.evaluate(() => { const b = document.querySelector('.recap'); if (!b) return null; const r = b.getBoundingClientRect(); return { inside: r.bottom <= innerHeight && r.left >= 0 }; });
    ok(hit && hit.inside, tag + 'recap inside the viewport');
    await L.clickSel(page, '.recap .rc-item', 0); await sleep(350);
    const cl = await page.evaluate(() => ({ pv: getComputedStyle(document.querySelector('.preview')).display !== 'none', hl: document.querySelectorAll('.ev-hl, .ev-tg').length }));
    if (process.env.SHOT) await L.snap(page, 'oppc-' + w + '-click');
    ok(cl.pv && cl.hl > 0, tag + 'click on a recap entry: card zoom + highlight ' + JSON.stringify(cl));
    await L.clickSel(page, '[data-act="recap-close"]'); await sleep(150);
    ok(await page.evaluate(() => !document.querySelector('.recap')), tag + 'recap dismissable');
    await page.evaluate(() => RB.UI._S.el.game.querySelector('[data-act="recap"]').click()); await sleep(150);
    ok(await page.evaluate(() => !!document.querySelector('.recap')), tag + 'recap reopens from the Events bar');
    const fx = await page.evaluate(() => String(RB.UI._S.fxErr || ''));
    ok(errors.length === 0 && !fx, tag + 'no page / animation errors ' + errors.slice(0, 3).join(' | ') + fx);
    await browser.close();
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
