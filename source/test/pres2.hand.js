// Hand-Gruppen / Typ-Reiter: Screenshots Desktop + Mobil -> test/out/pres2-hand-*.png.  node test/pres2.hand.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let fails = 0; const ok = (c, m, x) => { if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
  for (const mobile of [false, true]) {
    const tag = mobile ? 'mobile' : 'desktop';
    const { page, browser, errors } = await lib.open({ w: mobile ? 915 : 1440, h: mobile ? 412 : 900, mobile });
    await lib.startAIGame(page);
    for (let i = 0; i < 6; i++) { await sleep(500); const st = await page.evaluate(lib.probe); if (!st.over) await lib.botStep(page).catch(() => {}); }
    await sleep(800);
    await page.screenshot({ path: __dirname + '/out/pres2-hand-' + tag + '-off.png' });
    const tabs = await page.evaluate(() => document.querySelectorAll('.handrow .cw .tytab').length);
    ok(tabs > 0, tag + ': type tabs on hand cards', tabs);
    await page.evaluate(() => { const b = document.querySelector('[data-act="hand-split"]'); b && b.click(); });
    await sleep(900);
    const r = await page.evaluate(() => { const g = [...document.querySelectorAll('.hand-groups .hg')].map(e => ({ t: e.getAttribute('data-ty'), v: e.style.display !== 'none', w: e.offsetWidth, l: e.offsetLeft })); const ty = [...document.querySelectorAll('.handrow .cw[data-ty]')].map(e => e.getAttribute('data-ty')); return { g, ty, ls: localStorage.getItem('rb.handsplit') }; });
    ok(r.g.length > 0 && r.ls === '1', tag + ': groups rendered + persisted', r);
    const order = r.ty.join(','); ok(!/(spell|gear).*unit|gear.*spell/.test(order), tag + ': grouped order', order);
    await page.screenshot({ path: __dirname + '/out/pres2-hand-' + tag + '-split.png' });
    ok(errors.length === 0, tag + ': no errors', errors.slice(0, 2));
    await browser.close();
  }
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
