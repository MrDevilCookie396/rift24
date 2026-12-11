// QA-Bot: spielt komplette Partien ueber die ECHTE UI gegen die KI.
// Hinweis: Die App ist auf Handys nur im Querformat spielbar (Hochformat zeigt "Please rotate your device") -> Mobil-Emulation = 915x412 (412x915 gedreht).
// node test/bot.js [--games N] [--deck <id>[,<id>..]] [--mobile] [--shots dir] [--unstick] [--cap N]
const path = require('path'), fs = require('fs');
const L = require('./shots-lib');
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : (A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true); };
const games = +arg('games', 1), mobile = !!arg('mobile', false), cap = +arg('cap', 1500), shotDir = arg('shots', path.resolve(__dirname, 'out/bot'));
const RBn = require('./load'); const allDecks = Object.keys(RBn.Cards.decks);
const wanted = arg('deck', null) ? String(arg('deck')).split(',') : null;
const DEFAULT = ['lux', 'unl_vi_piltover_enforcer', 'rad_seraphine_starry_eyed_songstress', 'sfd_draven_glorious_executioner', 'ven_zed_master_of_shadows', 'unl_jhin_virtuoso', 'garen', 'ogn_jinx'];
fs.mkdirSync(shotDir, { recursive: true });
(async () => {
  const unstick = !!arg('unstick', false), softlocks = {}, notes = [];
  let fails = 0, results = [];
  for (let g = 0; g < games; g++) {
    const deck = wanted ? wanted[g % wanted.length] : DEFAULT[g % DEFAULT.length];
    const { page, browser, errors } = await L.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
    const tag = (mobile ? 'm' : 'd') + (g + 1) + '-' + deck;
    const shot = async n => { const f = path.join(shotDir, tag + '-' + n + '.png'); try { await page.screenshot({ path: f }); } catch (e) {} return f; };
    let tSame = Date.now(), steps = 0, fail = null, same = 0, last = '', winner = '?', aiDeck = '?', lastErr = 0; const acts = {};
    try {
      const ok = await page.evaluate(id => { const e = document.querySelector('[data-deck="' + id + '"]'); if (e) { e.scrollIntoView({ block: 'center', inline: 'center' }); e.click(); return true; } return false; }, deck);
      if (!ok) throw new Error('deck not in lobby: ' + deck);
      await L.clickSel(page, '[data-act="start-ai"]'); await L.sleep(500);
      for (; steps < cap; steps++) {
        if (errors.length > lastErr) { fail = 'ERROR ' + errors[lastErr]; break; }
        const r = await L.botStep(page); acts[r.did] = (acts[r.did] || 0) + 1;
        if (r.did === 'over') break;
        const sig = r.st.sig + '|' + r.st.prompt + '|' + r.st.cand + '|' + r.st.picked + '|' + r.st.dest; if (sig === last) same++; else { same = 0; tSame = Date.now(); } last = sig;
        if (same > 40 && Date.now() - tSame > 25000 && unstick && r.st.setup && !softlocks[tag]) { softlocks[tag] = 1; notes.push(tag + ': SETUP SOFTLOCK (dice never finish -> no battlefield choice); unstuck via hidden decision button'); await shot('softlock'); await L.unstickSetup(page); same = 0; tSame = Date.now(); continue; }
        if (same > 40 && Date.now() - tSame > 25000) { fail = 'STUCK (no state change for 40 steps) prompt="' + r.st.prompt + '" dkind=' + r.st.dkind + ' phase=' + r.st.phase; break; }
        if (steps % 150 === 149) await shot('step' + steps);
      }
      if (!fail && steps >= cap) fail = 'STEP CAP ' + cap + ' reached';
      if (errors.length && !fail) fail = 'ERROR ' + errors[0];
      const info = await page.evaluate(() => { const S = RB.UI._S, v = S && S.view; const t = e => e ? e.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : ''; return { over: t(document.querySelector('.overlay.gameover')), winner: v && v.winner, me: v && v.me, pts: v && v.players.map(p => p.points), turn: v && v.turn, names: v && v.players.map(p => p.deckName || p.name || p.deck), }; });
      winner = info.winner == null ? '?' : (info.winner === info.me ? 'YOU' : 'AI'); aiDeck = (info.names && info.names[1 - info.me]) || '?';
      if (!fail && !info.over) fail = 'no gameover overlay at end';
      await shot(fail ? 'FAIL' : 'end');
      if (fail) { const d = await L.domSummary(page); d.stuck = await L.stuckProbe(page); d.trace = await page.evaluate(() => (window.RB_TRACE || []).slice(-120)).catch(() => null); fs.writeFileSync(path.join(shotDir, tag + '-FAIL.json'), JSON.stringify({ fail, d, errors, acts }, null, 1)); }
      results.push({ tag, deck, aiDeck, winner, steps, turn: info.turn, pts: info.pts, fail });
    } catch (e) { fail = 'EXC ' + e.message; await shot('EXC'); results.push({ tag, deck, winner: '-', steps, fail }); }
    console.log((fail ? 'FAIL ' : 'ok   ') + tag + ' | ' + deck + ' vs ' + aiDeck + ' | winner ' + winner + ' | steps ' + steps + ' | turn ' + (results[results.length - 1].turn) + ' pts ' + JSON.stringify(results[results.length - 1].pts) + (fail ? ' | ' + fail : '') + ' | acts ' + JSON.stringify(acts));
    if (fail) fails++; await browser.close();
  }
  (L.notes || []).forEach(n => console.log('NOTE (lib) ' + n));
  notes.forEach(n => console.log('NOTE ' + n));
  console.log('SUMMARY ' + (mobile ? 'mobile' : 'desktop') + ': ' + (games - fails) + '/' + games + ' games finished without errors; winners ' + JSON.stringify(results.reduce((a, r) => (a[r.winner] = (a[r.winner] || 0) + 1, a), {})) + '; avg steps ' + Math.round(results.reduce((a, r) => a + r.steps, 0) / results.length));
  process.exit(fails ? 1 : 0);
})();
