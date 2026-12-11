// Overlay-Orchestrator-Check: spielt Bot-Zuege und prueft per Sampler, dass Buehnenmitte-Elemente (Showcase, Banner, Captions, Reveal-Plaketten)
// sich nicht ueberlappen und fliegende Karten keinen offenen Showcase kreuzen.  node test/ui.overlay.js [w h] [mobile] [steps]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const num = process.argv.filter(a => /^\d+$/.test(a)).map(Number), [w, h] = [num[0] || 1440, num[1] || 900], mobile = process.argv.includes('mobile'), steps = num[2] || 260;
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  await page.evaluate(() => {
    window.__ov = { hits: {}, ex: {}, n: 0 };
    const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 4 && r.height > 4 && +cs.opacity > .35 && cs.visibility !== 'hidden' ? r : null; };
    const ix = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    setInterval(() => {
      const fx = document.querySelector('.fxl, #fx, .fx') ; const root = document.body; window.__ov.n++;
      const items = [];
      root.querySelectorAll('.banner').forEach(e => { const r = vis(e); if (r) items.push(['banner', r, e]); });
      root.querySelectorAll('.caption').forEach(e => { const r = vis(e); if (r) items.push(['caption', r, e]); });
      root.querySelectorAll('.toast').forEach(e => { const r = vis(e); if (r) items.push(['toast', r, e]); });
      root.querySelectorAll('.lastbar.on').forEach(e => { const r = vis(e); if (r) items.push(['lastbar', r, e]); });
      root.querySelectorAll('.phbanner').forEach(e => { const r = vis(e); if (r) items.push(['phb', r, e]); });
      root.querySelectorAll('.ghead .turn > *').forEach(e => { const r = vis(e); if (r && getComputedStyle(e).visibility !== 'hidden') items.push(['turn', r, e]); });
      root.querySelectorAll('.reveal-plate, .rvstay').forEach(e => { const r = vis(e); if (r) items.push(['reveal', r, e]); });
      root.querySelectorAll('.ghost').forEach(e => { const r = vis(e); if (!r) return; const big = r.height > window.innerHeight * .4 && !/flyghost/.test(e.className); items.push([big ? 'show' : 'fly', r, e]); });
      window.__ov.busy = [...new Set(items.filter(x => x[0] !== 'turn' && x[0] !== 'fly').map(x => x[0]))].join('+') + (items.some(x => x[0] === 'fly') ? '+fly' : '');
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]; if (a[0] === b[0] && a[0] !== 'turn' && a[0] !== 'toast' && a[0] !== 'show' && a[0] !== 'banner' && a[0] !== 'caption') continue;
        const k = [a[0], b[0]].sort().join('+'); if ((a[0] === 'fly' || b[0] === 'fly') && k !== 'fly+show') continue; if (k === 'fly+fly' || k === 'caption+fly' || k === 'fly+reveal' || k === 'banner+fly') continue; const area = ix(a[1], b[1]); if (area < 1500) continue; const sh = a[0] === 'show' ? a : b[0] === 'show' ? b : null; if (sh && (sh[1].left + sh[1].width / 2 < window.innerWidth * .3 || sh[1].left + sh[1].width / 2 > window.innerWidth * .7)) continue; if ((a[0] === 'fly' && /\bohc\b/.test(a[2].className)) || (b[0] === 'fly' && /\bohc\b/.test(b[2].className))) continue;
        if (k === 'fly+show' && !(+getComputedStyle(a[0] === 'fly' ? a[2] : b[2]).opacity > .5)) continue;
        if (k === 'caption+show' && !window.__ov.dump) window.__ov.dump = [Math.round(performance.now()), JSON.stringify((window.__lg || []).slice(-14))]; window.__ov.hits[k] = (window.__ov.hits[k] || 0) + 1; const ex = window.__ov.ex[k] = window.__ov.ex[k] || []; if (ex.length < 3) ex.push([a, b].map(x => (x[2].textContent || x[2].className).slice(0, 28) + '@' + Math.round(x[1].left) + ',' + Math.round(x[1].top) + ',' + Math.round(x[1].width) + 'x' + Math.round(x[1].height) + ' ' + x[2].className.slice(0, 24)).join(' || '));
      }
    }, 60);
  });
  await lib.startAIGame(page);
  const t0 = Date.now(); let shots = 0;
  for (let i = 0; i < steps; i++) { const st = await page.evaluate(lib.probe); if (st.over) break; await lib.botStep(page); if (process.env.SHOT && shots < +process.env.SHOT) for (let k = 0; k < 6 && shots < +process.env.SHOT; k++) { const b = await page.evaluate(() => window.__ov.busy || ''); if (b.split('+').filter(x => x !== 'fly').length >= 2 || /show|banner/.test(b)) { await lib.snap(page, `overlay-${w}x${h}-${shots++}-${b}`); console.log('shot', b); break; } await sleep(180); } }
  await sleep(1500);
  const r = await page.evaluate(() => window.__ov); if (r.dump) console.log('DUMP', r.dump[0], r.dump[1]); if (process.env.SWLOG) console.log(JSON.stringify(await page.evaluate(() => window.__swlog)).slice(0, 6000));
  console.log(`${w}x${h}${mobile ? ' mobile' : ''} samples=${r.n} hits=${JSON.stringify(r.hits)} ex=${JSON.stringify(r.ex)} errors=${errors.length}`); if (errors.length) console.log(errors.slice(0, 3));
  await browser.close(); process.exit(Object.keys(r.hits).length || errors.length ? 1 : 0);
})();
