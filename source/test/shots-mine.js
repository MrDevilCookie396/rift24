// Optik-Screenshots: node test/shots-mine.js <tag> [wxh,...]
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'), fs = require('fs');
const tag = process.argv[2] || 'x';
const vps = (process.argv[3] || '1440x900,1920x1080,1366x768,915x412').split(',').map(s => s.split('x').map(Number));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  fs.mkdirSync('test/out/vis', { recursive: true });
  for (const [w, h] of vps) {
    const mobile = h < 500;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mobile, isMobile: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell');
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await page.click('[data-act="start-ai"]'); await page.waitForTimeout(500); await page.click('[data-act="vs-go"]');
    const click = async sel => { const el = await page.$(sel); if (!el) return false; try { await el.click({ timeout: 1200 }); return true; } catch (e) { return false; } };
    const done = {}; const name = k => `test/out/vis/${tag}-${w}x${h}-${k}.png`;
    for (let steps = 0; steps < 350 && !(done.main && done.combat && done.crowd); steps++) {
      const st = await page.evaluate(() => { const q = s => document.querySelectorAll(s).length; return { units: q('.units .cw'), combat: q('.bf.combat, .bf.contested'), pop: q('.popover .pop-item'), modalPick: q('.modal [data-act="pick-confirm"]'), cand: q('.cand:not(.picked)'), playable: q('.playable'), movable: q('.movable'), dest: q('.dest-ok'), prim: q('.pbtns [data-primary="1"]:not([disabled]), .pbtns .primary:not([disabled])'), prompt: (document.querySelector('.prompt')||{}).textContent||'' }; });
      if (st.units >= 2 && !done.main && steps > 20) { await page.mouse.move(w / 2, h / 2); await page.waitForTimeout(400); await page.screenshot({ path: name('main') }); done.main = 1; }
      if (st.combat && !done.combat && st.units >= 2) { await page.waitForTimeout(300); await page.screenshot({ path: name('combat') }); done.combat = 1; }
      if (st.units >= 6 && !done.crowd) { await page.waitForTimeout(300); await page.screenshot({ path: name('crowd') }); done.crowd = 1; }
      let did = false;
      if (await page.$('.st-btns')) { await click('[data-bfopt="0"]'); did = await click('.st-btns .btn.primary:not([disabled])') || await click('.st-btns .btn:not([disabled])'); }
      else if (st.pop) did = await click('.popover .pop-item');
      else if (st.modalPick) { await click('.modal .cand:not(.picked)'); await click('.modal [data-act="pick-confirm"]:not([disabled])'); did = true; }
      else if (st.cand && !/tausch|Mulligan|Starthand/i.test(st.prompt)) { did = await click('.cand:not(.picked)'); await click('.pbtns .primary:not([disabled])'); }
      else if (st.dest) did = await click('.bf.dest-ok') || await click('.dest-ok');
      else if (st.playable && Math.random() < .8) did = await click('.playable');
      else if (st.movable && Math.random() < .7) did = await click('.movable');
      if (!did) did = await click('[data-act="confirm"]:not([disabled])') || await click('[data-primary="1"]:not([disabled])') || await click('.pbtns .primary:not([disabled])') || await click('.primary.btn:not([disabled])');
      if (!did) { const bs = await page.$$('.pbtns .btn:not([disabled])'); if (bs.length) { try { await bs[0].click({ timeout: 1000 }); did = true; } catch (e) {} } }
      if (!did) await page.keyboard.press('Escape');
      await page.waitForTimeout(did ? 100 : 200);
    }
    console.log(w + 'x' + h, Object.keys(done), errors.slice(0, 3));
    await ctx.close();
  }
  await browser.close();
})();
