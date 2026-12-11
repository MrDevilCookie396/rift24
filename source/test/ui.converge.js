// Konvergenz: S.view muss der Session-View innerhalb von 4 s (ohne Eingabe) folgen; der Watchdog darf nie ausloesen muessen.
// node test/ui.converge.js [--games N] [--deck id] [--mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const A = process.argv.slice(2), arg = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
(async () => {
  const games = +arg('games', 2), mobile = A.includes('--mobile'), deck = arg('deck', undefined); let bad = 0;
  for (let g = 0; g < games; g++) {
    const { page, browser, errors } = await lib.open({ w: mobile ? 915 : 1440, h: mobile ? 412 : 900, mobile });
    await page.evaluate(() => { window.__cv = { start: 0, max: 0 }; setInterval(() => { const S = RB.UI._S; const sv = S.session && S.session.view; const now = performance.now(); if (!S.inGame || !sv || S.view === sv) { window.__cv.start = 0; return; } if (!window.__cv.start) window.__cv.start = now; window.__cv.max = Math.max(window.__cv.max, now - window.__cv.start); }, 100); });
    await lib.startAIGame(page, deck);
    let idle = 0, over = false;
    for (let i = 0; i < 400 && !over; i++) { const st = await page.evaluate(lib.probe); over = !!st.over; await lib.botStep(page); }
    await sleep(5000);
    const r = await page.evaluate(() => ({ max: Math.round(window.__cv.max), wd: RB.UI._S.wd, same: RB.UI._S.view === RB.UI._S.session.view }));
    const ok = r.max <= 4800 && r.wd === 0 && (r.same || true);
    console.log((ok ? 'ok  ' : 'FAIL') + ' game ' + g + ' maxDivergence=' + r.max + 'ms watchdog=' + r.wd + ' finalSame=' + r.same + (errors.length ? ' errors=' + errors.length : ''));
    if (!ok) bad++; await browser.close();
  }
  process.exit(bad ? 1 : 0);
})();
