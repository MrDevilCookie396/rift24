// Ein-Karten-Reise-Check: waehrend Karten gespielt werden (eigene + Gegner) darf von derselben Karte nie ein zweites Abbild sichtbar UEBER/neben dem Flug-/Showcase-Abbild liegen,
// und nach den Animationen darf kein Showcase/Ghost zurueckbleiben.  node test/ui.singleplay.js [mobile] [steps]   (SHOT=n speichert Frames in test/out)
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const num = process.argv.filter(a => /^\d+$/.test(a)).map(Number), mobile = process.argv.includes('mobile'), steps = num[0] || 220;
  const { page, browser, errors } = await lib.open({ w: mobile ? 915 : 1440, h: mobile ? 412 : 900, mobile });
  await page.evaluate(() => {
    window.__sp = { n: 0, plays: 0, hits: [], maxGhost: 0 };
    const eo = e => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 6 && r.height > 6 && getComputedStyle(e).visibility !== 'hidden' && eo(e) > .3 ? r : null; };
    const ix = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    setInterval(() => {
      const P = window.__sp; P.n++;
      const items = [];
      document.querySelectorAll('.card .cname').forEach(c => { const card = c.closest('.card'), w = card.closest('.cw') || card, r = vis(card); if (!r || card.classList.contains('rune') || /\b(rune|hand)\b/.test(w.className || '')) return; const gh = !!card.closest('.ghost'); const gid = card.closest('[data-gid]'), idn = gid ? gid.getAttribute('data-gid') : card.getAttribute('data-card-id'); items.push({ z: (card.getAttribute('data-zone') || '') + (card.closest('.flyhid') ? 'H' : ''), id: idn, name: c.textContent.trim(), r, gh, cls: (w.className + '|' + (w.parentElement && w.parentElement.className || '')).slice(0, 80) }); });
      const g = items.filter(i => i.gh); P.maxGhost = Math.max(P.maxGhost, g.length);
      if (g.length) P.plays++;
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]; if (/k-(trigger|ability)/.test(a.cls + b.cls) || !a.id || a.id !== b.id || !(a.gh || b.gh) || !a.name) continue;
        const area = ix(a.r, b.r), small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height); if (area < small * .6) continue;
        const k = a.cls + ' <> ' + b.cls + ' [' + (a.z || '') + '|' + (b.z || '') + ']'; P.by = P.by || {}; P.by[k] = (P.by[k] || 0) + 1; if (P.hits.length < 3) P.hits.push([Math.round(performance.now()), a.name]); P.nh = (P.nh || 0) + 1;
      }
    }, 40);
  });
  await lib.startAIGame(page);
  let shots = 0;
  for (let i = 0; i < steps; i++) {
    const st = await page.evaluate(lib.probe); if (st.over) break; await lib.botStep(page);
    if (process.env.HITSHOT && shots < +process.env.HITSHOT) { const n0 = await page.evaluate(() => window.__sp.nh || 0); if (n0 > (page.__nh || 0)) { page.__nh = n0; await page.screenshot({ path: __dirname + '/out/sphit' + (shots++) + '.png' }); } }
    if (process.env.SHOT && shots < +process.env.SHOT) for (let k = 0; k < 8 && shots < +process.env.SHOT; k++) { const gh = await page.evaluate(() => document.querySelectorAll('.ghost').length); if (gh) { await page.screenshot({ path: __dirname + '/out/sp' + (shots++) + '.png' }); await sleep(80); } else await sleep(30); }
  }
  await sleep(4500);
  const left = await page.evaluate(() => [...document.querySelectorAll('.ghost')].filter(e => e.getBoundingClientRect().width > 6).length + document.querySelectorAll('.flyhid').length);
  const r = await page.evaluate(() => window.__sp);
  console.log(`${mobile ? 'mobile ' : ''}samples=${r.n} ghostSamples=${r.plays} maxGhost=${r.maxGhost} dupHits=${r.nh || 0} leftover=${left} errors=${errors.length}`);
  if (r.by) console.log(JSON.stringify(r.by, null, 1), JSON.stringify(r.hits)); if (errors.length) console.log(errors.slice(0, 3));
  await browser.close(); process.exit((r.nh || 0) || left || errors.length || !r.plays ? 1 : 0);
})();
