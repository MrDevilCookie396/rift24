// Table3D: jede sichtbare DOM-Brettkarte hat eine GL-Karte an der projizierten Stelle, Klicks funktionieren weiter, Texturen fallen bei Bildfehlern auf prozedural zurueck.  node test/table3d.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  const { page, browser, errors } = await lib.open({ w: 1440, h: 900 });
  page.__navs = undefined; await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&t3d=1'; }); await page.reload(); page.__navs = 0; await sleep(500);
  await lib.startAIGame(page);
  await lib.playUntil(page, st => st.turn >= 4 && st.dkind === 'main' && st.dme === 1, 500).catch(() => {}); await sleep(2500);
  const st = await page.evaluate(() => RB.World3D._t3.stats()); ok(st.on === true, 'Table3D on (' + JSON.stringify(st) + ')'); ok(st.cards > 4, 'GL cards exist: ' + st.cards);
  ok(await page.evaluate(() => document.documentElement.classList.contains('t3d')), 'html.t3d set');
  const align = () => page.evaluate(() => {
    const T = RB.World3D._t3, W = RB.World3D, gl = T.glCards(), res = { n: 0, miss: 0, worst: 0, list: [] };
    document.querySelectorAll('.tboard .cw:not(.empty)').forEach(cw => {
      if (cw.parentElement.closest('.cw') || cw.closest('.pstack') || cw.classList.contains('flyhid')) return; const card = cw.firstElementChild; if (!card || !card.classList.contains('card')) return;
      const r = card.getBoundingClientRect(); if (r.width < 8 || r.bottom < 0 || r.top > innerHeight || getComputedStyle(cw).visibility === 'hidden') return; res.n++;
      const g = gl.find(x => x.el === cw); if (!g) { res.miss++; res.list.push('miss ' + (cw.className)); return; }
      const p = W.project(g.x, g.y, g.z, {}); const d = Math.hypot(p.x - (r.left + r.right) / 2, p.y - (r.top + r.bottom) / 2); const tol = Math.max(8, r.width * .12); if (d > res.worst) res.worst = d; if (d > tol) res.list.push(d.toFixed(1) + ' ' + cw.className + ' tol' + tol.toFixed(0));
    }); return res; });
  const a = await align(); ok(a.n > 4 && a.miss === 0, 'every visible DOM board card has a GL card (' + a.n + ' cards, ' + a.miss + ' missing)'); ok(a.list.length === 0, 'GL cards within tolerance of DOM (worst ' + a.worst.toFixed(1) + 'px) ' + a.list.slice(0, 4).join(' | '));
  // DOM face hidden, badges visible
  const vis = await page.evaluate(() => { const f = document.querySelector('.tboard .cw:not(.back) > .card > .face'); return f ? getComputedStyle(f).visibility : 'none'; }); ok(vis === 'hidden' || vis === 'none', 'DOM card face hidden in Table3D (' + vis + ')');
  // hit test still on the DOM card
  const hit = await page.evaluate(() => { const c = [...document.querySelectorAll('.tboard .cw:not(.empty):not(.back)')].find(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.top > 80 && r.bottom < innerHeight - 120; }); if (!c) return null; const r = c.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && (c.contains(e) || e.closest('.cw'))); }); ok(hit !== false, 'elementFromPoint at a board card hits DOM card (' + hit + ')');
  // textures: procedural fallback (no network)
  const tx = await page.evaluate(() => RB.World3D._t3.texInfo()); ok(tx.length > 0 && tx.every(t => !t.art), 'textures fall back to procedural when art fails (' + tx.length + ' textures)');
  ok(await page.evaluate(() => !document.documentElement.classList.contains('t3d-dom')) , 'no DOM-image fallback class when art simply fails to load');
  // art path with a data: image (CORS-free) -> art:true; tainted/bad URL -> null
  const art = await page.evaluate(() => new Promise(res => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); const url = c.toDataURL(); const I = RB.Images; const old = I.get; I.get = d => d === 'zz_ok' ? url : d === 'zz_bad' ? 'https://invalid.invalid/x-744x1039.png' : (old ? old.call(I, d) : null); let out = {}; RB.CardTex.art('zz_ok', cv => { out.ok = !!cv; RB.CardTex.art('zz_bad', cv2 => { out.bad = !!cv2; I.get = old; res(out); }); }); }));
  ok(art.ok === true && art.bad === false, 'CardTex.art: data image ok, bad URL -> null fallback (' + JSON.stringify(art) + ')');
  // clicks: the bot keeps playing through the real UI with Table3D on
  const s0 = await page.evaluate(lib.probe); const r = await lib.playUntil(page, s => s.turn >= s0.turn + 2, 300).catch(() => ({ ok: false })); ok(r.ok || r.st && r.st.over, 'game keeps progressing via real clicks in Table3D'); await sleep(1500);
  const a2 = await align(); ok(a2.miss === 0 && a2.list.length === 0, 'still aligned after play (' + a2.n + ' cards, worst ' + a2.worst.toFixed(1) + 'px) ' + a2.list.slice(0, 3).join(' | '));
  // switch off -> classic DOM cards back
  await page.evaluate(() => RB.World3D.table3d(false)); await sleep(1500); ok(await page.evaluate(() => !RB.World3D._t3.on && !document.documentElement.classList.contains('t3d')), 'Table3D off restores classic mode');
  await page.evaluate(() => RB.World3D.table3d(true)); await sleep(2000); ok(await page.evaluate(() => RB.World3D._t3.on), 'Table3D back on');
  ok(errors.filter(e => !/NAVIGATION/.test(e)).length === 0, 'no page errors ' + errors.join('|').slice(0, 300)); await browser.close(); console.log(bad ? 'FAILED' : 'OK'); process.exit(bad ? 1 : 0);
})();
