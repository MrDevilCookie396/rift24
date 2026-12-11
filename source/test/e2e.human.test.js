// Prüf-Skript (Review): spielt über ECHTE Klicks im fertigen Build gegen die KI bis zum Spielende.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; const toasts = new Set();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('file://' + path.resolve(__dirname, process.env.RB_HTML || '../dist/riftbound.html') + '#tempo=schnell');
  await page.screenshot({ path: 'test/out/e2e/00-lobby.png' });
  const deck = process.argv[2] || 'lux';
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  const dk = await page.$('[data-deck="' + deck + '"]'); if (dk) await dk.click();
  await page.click('[data-act="start-ai"]');
  await page.waitForTimeout(500);
  let shots = 0, steps = 0, stuck = 0, lastSig = '';
  const shot = async n => { if (shots < 30) await page.screenshot({ path: 'test/out/e2e/' + String(++shots).padStart(2, '0') + '-' + n + '.png' }); };
  const click = async sel => { const el = await page.$(sel); if (!el) return false; try { await el.click({ timeout: 1500 }); return true; } catch (e) { return false; } };
  for (; steps < 900; steps++) {
    if (steps % 8 === 4) await shot('step' + steps);
    if (await page.$('.overlay.gameover')) break;
    for (const t of await page.$$eval('.toast', els => els.map(e => e.textContent))) toasts.add(t);
    const st = await page.evaluate(() => {
      const q = s => document.querySelectorAll(s).length;
      return { modalPick: q('.modal [data-act="pick-confirm"]'), assign: q('[data-act="assign-confirm"]'), pop: q('.popover .pop-item'),
        cand: q('.cand:not(.picked)'), picked: q('.picked'), playable: q('.playable'), movable: q('.movable'), dest: q('.dest-ok'),
        waiting: q('.prompt.waiting, .waiting'), prim: q('.pbtns [data-primary="1"]:not([disabled]), .pbtns .primary:not([disabled])'),
        prompt: (document.querySelector('.prompt') || document.querySelector('.pbar') || {}).textContent || '' };
    });
    const sig = JSON.stringify(st); if (sig === lastSig) stuck++; else stuck = 0; lastSig = sig;
    if (stuck > 40) { errors.push('STUCK: ' + sig); await page.screenshot({ path: 'test/out/e2e/stuck.png' }); break; }
    let did = false;
    if (st.assign) { await shot('assign'); did = await click('[data-act="assign-confirm"]:not([disabled])'); }
    else if (st.pop) { if (steps % 7 === 0) await shot('popover'); did = await click('.popover .pop-item'); }
    else if (st.modalPick) { did = await click('.modal .cand:not(.picked)') ; await click('[data-act="pick-confirm"]:not([disabled])'); did = true; }
    else if (st.cand && !/tausch|Mulligan|Starthand/i.test(st.prompt)) { await shot('targets'); did = await click('.cand:not(.picked)'); await page.waitForTimeout(60); await click('.pbtns .primary:not([disabled])'); }
    else if (st.dest) { did = await click('.bf.dest-ok') || await click('.dest-ok'); }
    else if (st.playable && Math.random() < 0.8) { did = await click('.playable'); }
    else if (st.movable && Math.random() < 0.7) { const els = await page.$$('.movable'); const el = els[Math.floor(Math.random() * els.length)]; try { await el.click({ timeout: 1500 }); did = true; } catch (e) {} }
    if (!did && st.prim) { if (steps % 9 === 0) await shot('prompt'); did = await click('.pbtns [data-primary="1"]:not([disabled])') || await click('.pbtns .primary:not([disabled])'); }
    if (!did) { const bs = await page.$$('.pbtns .btn:not([disabled])'); if (bs.length) { try { await bs[Math.floor(Math.random()*bs.length)].click({timeout:1500}); did = true; } catch (e) {} } }
    if (!did) await page.keyboard.press('Escape');
    await page.mouse.move(700, 480);
    await page.waitForTimeout(did ? 120 : 250);
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test/out/e2e/99-end.png' });
  const over = await page.$('.overlay.gameover');
  const res = over ? await over.textContent() : null;
  console.log('steps', steps, '| gameover:', res && res.slice(0, 80));
  console.log('toasts:', [...toasts]);
  console.log('errors:', errors);
  await browser.close();
  process.exit(errors.length || !over ? 1 : 0);
})();
