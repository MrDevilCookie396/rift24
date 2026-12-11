// Screenshot-Tour: node test/shots-tour.js [deckId]   -> test/out/shots/<size>-<NN>-<name>.png (3 Groessen parallel)
const { spawn } = require('child_process'); const path = require('path');
const sizes = { '1440x900': { w: 1440, h: 900 }, '1920x1080': { w: 1920, h: 1080 }, 'mobile915x412': { w: 915, h: 412, mobile: true } };
const only = process.env.TOUR_SIZE;
if (!only) {
  const deck = process.argv[2] || 'lux'; let n = 0, bad = 0;
  Object.keys(sizes).forEach(k => { const c = spawn('node', [__filename, deck], { env: Object.assign({}, process.env, { TOUR_SIZE: k }), stdio: 'inherit' }); n++; c.on('exit', code => { if (code) bad++; if (!--n) process.exit(bad ? 1 : 0); }); });
} else (async () => {
  const L = require('./shots-lib'); const S = sizes[only], deck = process.argv[2] || 'lux'; let idx = 0; const got = {};
  const { page, browser, errors } = await L.open(S);
  const snap = async name => { if (got[name]) return; got[name] = 1; await L.snap(page, only + '-' + String(++idx).padStart(2, '0') + '-' + name); };
  await snap('lobby');
  await page.evaluate(d => { const e = document.querySelector('[data-deck="' + d + '"]'); if (e) { e.scrollIntoView({ block: 'center', inline: 'center' }); e.click(); } }, deck);
  await L.sleep(300); await snap('deck-selected');
  await L.clickSel(page, '[data-act="start-ai"]');
  let last = '', t0 = Date.now(), unstuck = 0, noChain = 0;
  for (let i = 0; i < 1400; i++) {
    const st = await page.evaluate(L.probe);
    if (st.vs) await snap('vs');
    if (st.bfopt && st.bfok === 0 && st.start) { await L.sleep(300); await snap('battlefield-choice'); }
    if (st.mulligan) { await L.sleep(500); await snap('mulligan'); }
    if (st.phase === 'main' && st.dkind === 'main' && st.dme === 1) { await L.sleep(500); await snap('main-hand'); }
    if (st.chain >= 2) { await L.sleep(250); await snap('chain-2plus'); } else if (st.chain === 1) await snap('chain-1');
    if (st.showdown) { await L.sleep(300); await snap('showdown'); }
    if (st.assignAny) await snap('damage-assignment');
    if (st.pop) await snap('popover');
    if (st.cand && st.dkind === 'targets') await snap('targeting');
    const n = await page.evaluate(() => [...document.querySelectorAll('.cw .card[data-card-id]')].filter(e => !e.closest('.hand-me, .hand-opp') && e.getBoundingClientRect().width > 2).length);
    if (n >= 10) await snap('crowded-board'); if (n >= 14) await snap('crowded-board-14');
    if (st.over) { await L.sleep(700); await snap('game-over'); break; }
    if (st.sig !== last) { last = st.sig; t0 = Date.now(); } else if (Date.now() - t0 > 20000) { if (unstuck++ < 3 && st.setup) { await L.snap(page, only + '-BUG-setup-softlock'); await L.unstickSetup(page); t0 = Date.now(); } else { await L.snap(page, only + '-BUG-stuck'); errors.push('STUCK in tour'); break; } }
    await L.botStep(page);
  }
  const want = ['lobby', 'deck-selected', 'battlefield-choice', 'mulligan', 'main-hand', 'chain-2plus', 'showdown', 'crowded-board', 'game-over'];
  console.log(only, 'captured:', Object.keys(got).join(','), '| missing:', want.filter(w => !got[w]).join(',') || '-', '| errors:', errors.length ? errors.join(' ; ') : '-');
  await browser.close(); process.exit(errors.length ? 1 : 0);
})();
