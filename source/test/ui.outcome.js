// Outcome preview ("If you pass: ...") + semantic arrow kinds, scripted cases against the real engine: damage kill, buff, move, banish+replay.
// Preview tags are compared with the ACTUAL result after both players pass.  node test/ui.outcome.js
const L = require('./shots-lib'); const sleep = L.sleep;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const CASES = [
  { name: 'damage kill', spell: 'incinerate', mineUnit: ['treasure_hunter', 'bf0'], arrow: 'dmg', expect: /dies/ },
  { name: 'buff', spell: 'discipline', casterUnit: ['determined_sentry', 'base'], arrow: 'buff', expect: /Might/ },
  { name: 'move', spell: 'charm', mineUnit: ['treasure_hunter', 'bf0'], arrow: null, expect: /\u2192/ },
  { name: 'banish + replay', spell: 'arcane_shift', casterUnit: ['determined_sentry', 'base'], mineUnit: ['treasure_hunter', 'bf0'], arrow: null, expect: null }
];
(async () => {
  for (const [w, h, mobile] of [[1440, 900, false], [915, 412, true]]) {
    const { page, browser, errors } = await L.open({ w, h, mobile }); await L.startAIGame(page);
    for (const cs of CASES) {
      const tag = w + 'x' + h + ' ' + cs.name + ': ';
      const setup = await page.evaluate(async cs => {
        const E = RB.Engine, I = E._, S = RB.UI._S, sl = ms => new Promise(x => setTimeout(x, ms));
        const ids = Object.keys(RB.Cards.decks); const s = E.createGame({ seed: 11, quickStart: true, players: [{ deckId: ids[0] }, { deckId: ids[1] }] });
        while (s.phase === 'mulligan') E.applyAction(s, s.decision.player, { type: 'choose', ids: [] });
        const p = s.active, me = 1 - p, pl = s.players[p];
        const put = (pi, def, zone) => { const c = I.newCard(s, def, pi, zone); c.controller = pi; c.playedTurn = 0; if (zone === 'base') s.players[pi].base.push(c); else I.getBf(s, zone).units.push(c); return c; };
        const spell = I.newCard(s, cs.spell, p, 'hand'); s.players[p].hand.push(spell);
        const mine = cs.mineUnit ? put(me, cs.mineUnit[0], cs.mineUnit[1]) : null, own = cs.casterUnit ? put(p, cs.casterUnit[0], cs.casterUnit[1]) : null;
        pl.pool.energy = 8; pl.pool.spellEnergy = 8; pl.pool.unitEnergy = 8; pl.pool.showdownEnergy = 8; Object.keys(pl.pool.power).forEach(k => { pl.pool.power[k] = 4; });
        E.setConfirmAlways(s, me, true);
        let r = E.applyAction(s, p, E.legalActions(s, p).find(a => a.type === 'play' && a.cardId === spell.id));
        for (let i = 0; i < 8 && s.decision && s.decision.player === p && s.decision.kind !== 'main'; i++) {
          const d = s.decision, la = E.legalActions(s, p);
          const wanted = [mine, own].filter(Boolean).map(c => c.id);
          const a = d.kind === 'targets' ? { type: 'choose', ids: (d.candidates || []).filter(c => wanted.indexOf(c) >= 0).slice(0, d.max || 1).length ? (d.candidates || []).filter(c => wanted.indexOf(c) >= 0).slice(0, d.max || 1) : (d.candidates || []).slice(0, d.max || 1) } : la[0];
          r = E.applyAction(s, p, a); if (!r.ok) break;
        }
        const d = s.decision; if (!(d && d.player === me && d.kind === 'priority' && s.chain.length)) return { skip: 'no priority window for me (' + (d && d.kind) + '/' + (d && d.player) + ')' };
        window.__st = s; window.__me = me; S.session._state = () => s;
        const v = E.viewFor(s, me); S.lastRecv = v; S.lastRecvT = performance.now() + 6e5; RB.UI._applyView(JSON.parse(JSON.stringify(v)), false); await sl(900);
        const tags = [...document.querySelectorAll('.oc-tag')].map(n => ({ id: n.getAttribute('data-oc-id'), kind: n.getAttribute('data-oc-kind'), text: n.textContent }));
        const sum = (document.querySelector('[data-oc-sum]') || {}).textContent || null, arrows = [...document.querySelectorAll('.arrows .aim, svg .aim')].map(n => n.getAttribute('data-kind')), icos = document.querySelectorAll('.aim .aim-ico-t').length;
        return { tags, sum, arrows, icos, mineId: mine && mine.id, ownId: own && own.id };
      }, cs);
      if (process.env.SHOT && !setup.skip) await L.snap(page, 'outcome-' + w + '-' + cs.name.replace(/\W+/g, '_'));
      if (setup.skip) { console.log('SKIP ' + tag + setup.skip); continue; }
      const act = await page.evaluate(() => {   // really pass until the chain is gone, then diff visible cards
        const E = RB.Engine, s = window.__st, me = window.__me, S = RB.UI._S, pre = JSON.parse(JSON.stringify(S.view));
        for (let i = 0; i < 30 && s.chain.length; i++) { const d = s.decision; if (!d) break; const la = E.legalActions(s, d.player); const a = d.kind === 'priority' ? { type: 'pass' } : la[0]; if (!E.applyAction(s, d.player, a).ok) break; }
        const v2 = E.viewFor(s, me), zoneOf = (v, id) => { let z = null; v.players.forEach(p => ['base', 'trash', 'banished', 'hand', 'deck'].forEach(k => (p[k] || []).forEach(c => { if (c.id === id) z = k; }))); v.battlefields.forEach(b => (b.units || []).forEach(c => { if (c.id === id) z = b.id; })); return z; };
        const cardOf = (v, id) => { let o = null; v.players.forEach(p => (p.base || []).forEach(c => { if (c.id === id) o = c; })); v.battlefields.forEach(b => (b.units || []).forEach(c => { if (c.id === id) o = c; })); return o; };
        const out = {}; [...pre.players[0].base, ...pre.players[1].base, ...pre.battlefields.flatMap(b => b.units)].forEach(c => { if (!c.defId) return; const z0 = zoneOf(pre, c.id), z1 = zoneOf(v2, c.id), m0 = pre.computed && pre.computed[c.id] && pre.computed[c.id].might, m1 = v2.computed && v2.computed[c.id] && v2.computed[c.id].might; out[c.id] = { z0, z1, dm: m0 != null && m1 != null ? m1 - m0 : 0, dd: ((cardOf(v2, c.id) || {}).damage || 0) - (c.damage || 0) }; });
        return out;
      });
      console.log(tag + JSON.stringify({ tags: setup.tags, sum: setup.sum, arrows: setup.arrows }));
      ok(!!setup.sum, tag + 'Respond bar shows a one-line outcome summary' + (setup.sum ? ' "' + setup.sum + '"' : ''));
      const unsure = /\(\?\)/.test(setup.sum || '');
      if (unsure) console.log('NOTE ' + tag + 'outcome marked uncertain (?), tags intentionally empty');
      else {
        let good = true; const bad = [];
        setup.tags.forEach(t => { const a = act[t.id]; if (!a) { good = false; bad.push(t.id + ' unknown'); return; } const x = t.text;
          const m = /dies|trash/.test(x) ? (a.z1 === 'trash' || a.z1 === null) : /banished/.test(x) ? a.z1 === 'banished' : /hand/.test(x) ? a.z1 === 'hand' : /Might/.test(x) ? a.dm === (/^\+/.test(x) ? 1 : -1) * parseInt(x.replace(/\D/g, ''), 10) : /HP/.test(x) ? a.dd === parseInt(x.replace(/\D/g, ''), 10) : /^\u2192/.test(x) ? (a.z1 && a.z1 !== a.z0) : /stunned|exhausted|ready/.test(x) ? true : false; if (!m) { good = false; bad.push(x + ' vs ' + JSON.stringify(a)); } });
        Object.keys(act).forEach(id => { const a = act[id]; const died = a.z0 && (a.z1 === 'trash' || a.z1 === null); if (died && !setup.tags.some(t => t.id === id && /dies|trash/.test(t.text))) { good = false; bad.push('untagged death ' + id); } });
        ok(good && (cs.expect ? setup.tags.some(t => cs.expect.test(t.text)) : true), tag + 'preview tags match the real result after passing ' + (bad.length ? JSON.stringify(bad) : ''));
      }
      if (cs.arrow) ok(setup.arrows.indexOf(cs.arrow) >= 0 && setup.icos > 0, tag + 'arrow kind ' + cs.arrow + ' with head icon ' + JSON.stringify(setup.arrows));
      if (process.env.SHOT && cs.name === 'damage kill') { await page.evaluate(() => { const s = window.__st; }); }
    }
    ok(errors.length === 0, w + 'x' + h + ': no page errors ' + errors.slice(0, 2).join(' | '));
    await browser.close();
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
