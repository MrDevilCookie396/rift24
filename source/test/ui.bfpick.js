// Battlefield-Wahl direkt auf dem Brett: jede Entscheidungsart mit Battlefield-Optionen -> Klick auf das Battlefield sendet die richtige Aktion;
// nicht waehlbare Battlefields sind gedimmt und nicht klickbar.  node test/ui.bfpick.js [mobile]   (SHOT=1: Screenshots test/out/shots/bfpick-*)
const L = require('./shots-lib');
(async () => {
  const mobile = process.argv.includes('mobile'), w = mobile ? 915 : 1440, h = mobile ? 412 : 900, tag = mobile ? 'm' : 'd';
  const { page, browser, errors } = await L.open({ w, h, mobile });
  await page.evaluate(id => { const e = document.querySelector('[data-deck="' + id + '"]'); if (e) e.click(); }, 'lux');
  await page.evaluate(() => { const e = document.querySelector('[data-act="start-ai"]'); e && e.click(); }); await L.sleep(800);
  await page.evaluate(() => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
    const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
    for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a); if (st.phase === 'main' && st.decision && st.decision.player === 0) break; }
    window.__st = E.viewFor(st, 0); RB.UI._S.lastRecv = window.__st; RB.UI._S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(JSON.parse(JSON.stringify(window.__st)), false);
  });
  await L.sleep(1200); await page.waitForFunction(() => !document.querySelector('.start-host.reveal, .start-host .rv-slot'), null, { timeout: 25000 }).catch(() => {}); await L.sleep(500);
  const bad = [], log = [];
  process.on('unhandledRejection', e => { console.log(log.join('\n')); console.log('CRASH', String(e).slice(0, 1800), bad.join('\n')); process.exit(1); });
  const ok = (c, m) => { if (!c) bad.push(m); else log.push('ok ' + m); };
  // Szenarien: dec = Entscheidung; click = Ziel-Index (nach Battlefield-Reihenfolge) oder 'base'; expect = erwartete Aktion
  const scen = [
    { n: 'option/values (pickDest)', dec: (ids) => ({ kind: 'option', prompt: 'Where should the unit be moved?', options: ['Base', 'Battlefield A'], values: ['base', ids[1]], map: [0, 1], canCancel: true }), el: i => i[1], expect: { type: 'option', index: 1 }, nopick: [0] },
    { n: 'option/base', dec: (ids) => ({ kind: 'option', prompt: 'Where?', options: ['Base', 'Battlefield A'], values: ['base', ids[0]], map: [0, 1] }), el: () => 'base', expect: { type: 'option', index: 0 }, nopick: [1] },
    { n: 'option/names (askBf)', dec: (ids, nm) => ({ kind: 'option', prompt: 'Choose a battlefield.', options: [nm[1], nm[0]] }), el: i => i[0], expect: { type: 'option', index: 1 }, nopick: [] },
    { n: 'targets single', dec: (ids) => ({ kind: 'targets', prompt: 'Choose a battlefield.', candidates: [ids[0]], min: 1, max: 1 }), el: i => i[0], expect: { type: 'choose', ids: ['$0'] }, nopick: [1] },
    { n: 'targets multi+confirm', dec: (ids) => ({ kind: 'targets', prompt: 'Choose up to two battlefields.', candidates: [ids[0], ids[1]], min: 1, max: 2 }), el: i => [i[0], i[1]], expect: { type: 'choose', ids: ['$0', '$1'] }, confirm: true, nopick: [] },
  ];
  for (const sc of scen) {
    const r = await page.evaluate(async sc => {
      const S = RB.UI._S, v = JSON.parse(JSON.stringify(window.__st)); S.sent = []; S.session = { send: a => S.sent.push(a) };
      const ids = v.battlefields.map(b => b.id), nm = v.battlefields.map(b => RB.Cards.defs[b.card.defId].name);
      v.chain = []; v.decision = Object.assign({ player: v.me }, eval('(' + sc.dec + ')')(ids, nm)); RB.UI._applyView(v, false); return { ids, n: ids.length };
    }, { dec: sc.dec.toString(), n: sc.n }).catch(e => ({ err: String(e) }));
    if (r.err) { bad.push(sc.n + ': ' + r.err); continue; }
    await page.mouse.move(5, 5); await L.sleep(700); await page.waitForSelector('.bf', { timeout: 8000 }).catch(() => {}); await page.evaluate(() => RB.UI._skipFx && RB.UI._skipFx()); await L.sleep(300);
    const ids = r.ids; const tgtList = [].concat(eval('(' + sc.el.toString() + ')')(ids));
    const exp = JSON.parse(JSON.stringify(sc.expect).replace(/\$(\d)/g, (m, d) => ids[+d]));
    const sel = id => id === 'base' ? '.base.mine' : '.bf[data-bf="' + id + '"]';
    // eligible: Klasse, Badge, tabindex; ineligible: gedimmt, nicht klickbar
    for (const id of tgtList) { const info = await page.evaluate(s => { const e = document.querySelector(s); return e ? { pick: e.classList.contains('bfpick'), badge: !!e.querySelector('.bf-choose'), tab: e.getAttribute('tabindex') } : null; }, sel(id)); ok(info && info.pick && info.badge && info.tab === '0', sc.n + ': ' + id + ' highlighted + badge + focusable ' + JSON.stringify(info)); }
    for (const k of sc.nopick || []) { const id = ids[k]; const info = await page.evaluate(s => { const e = document.querySelector(s); return e ? { pick: e.classList.contains('bfpick'), dim: e.classList.contains('bfnopick') } : null; }, sel(id)); ok(info && !info.pick && info.dim, sc.n + ': ' + id + ' dimmed ' + JSON.stringify(info)); }
    // Fallback-Knoepfe bleiben vorhanden (unter "Options") bei Option-Entscheidungen
    if (/^option/.test(sc.n)) ok(await page.evaluate(() => document.querySelectorAll('.dcard .dc-more .dbtn').length > 0), sc.n + ': fallback buttons still present');
    if (process.env.SHOT && sc === scen[0]) await L.snap(page, 'bfpick-' + tag);
    // Klick auf ein nicht waehlbares Battlefield: keine Aktion
    for (const k of sc.nopick || []) { const sent0 = await page.evaluate(() => RB.UI._S.sent.length); try { await page.locator(sel(ids[k])).first().click({ timeout: 2000, force: true, position: { x: 4, y: 4 } }); } catch (e) { /* ok */ } await L.sleep(150); ok(await page.evaluate(n => RB.UI._S.sent.length === n, sent0), sc.n + ': ineligible ' + ids[k] + ' sends nothing'); }
    // Klick (oder Tastatur fuer den ersten) auf die Wahl
    for (let i = 0; i < tgtList.length; i++) {
      const id = tgtList[i];
      if (i === 0 && sc.n.indexOf('single') >= 0) { const f = await page.evaluate(s => { const e = document.querySelector(s); e.focus(); return document.activeElement === e; }, sel(id)); ok(f, sc.n + ': focusable via keyboard focus'); await page.keyboard.press('Enter'); }
      else {
        const hit = await page.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); const pts = [[.5, .5], [.3, .35], [.7, .35], [.5, .8], [.3, .8], [.7, .8]]; for (const [fx, fy] of pts) { const x = r.left + r.width * fx, y = r.top + r.height * fy, t = document.elementFromPoint(x, y); if (t && e.contains(t)) return { x, y }; } const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { none: t && (t.className || t.tagName).toString().slice(0, 60) }; }, sel(id));
        ok(!hit.none, sc.n + ': ' + id + ' receives pointer events ' + JSON.stringify(hit)); if (hit.none) continue;
        await page.mouse.click(hit.x, hit.y);
      }
      await L.sleep(150);
    }
    if (sc.confirm) { ok(await page.evaluate(() => RB.UI._S.sent.length === 0), sc.n + ': no action before Confirm'); await page.evaluate(() => { const b = [...document.querySelectorAll('.prompt .btn, .dcard .btn')].find(b => /confirm|ok|done/i.test(b.textContent) && !b.disabled); if (b) b.click(); }); await L.sleep(150); }
    const sent = await page.evaluate(() => RB.UI._S.sent);
    ok(sent.length === 1 && JSON.stringify(sent[0]) === JSON.stringify(exp), sc.n + ': sent ' + JSON.stringify(sent) + ' expected ' + JSON.stringify(exp));
  }
  errors.forEach(e => bad.push(e));
  console.log(log.join('\n')); console.log(bad.length ? 'FAIL\n' + bad.join('\n') : 'PASS ui.bfpick ' + tag);
  await browser.close(); process.exit(bad.length ? 1 : 0);
})();
