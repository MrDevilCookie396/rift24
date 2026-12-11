// Diorama-Screenshots (voll) in allen drei Ansichten mit eingespeisten Einheiten:  node test/w3d.diorama.js [mobile] [top,tilted,seated]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mobile = process.argv.includes('mobile'); const views = (process.argv.find(a => /^(top|tilted|seated)/.test(a)) || 'top,tilted,seated').split(',');
  const w = mobile ? 915 : 1440, h = mobile ? 412 : 900;
  const { page, browser, errors } = await lib.open({ w, h, mobile });
  await lib.startAIGame(page);
  await page.evaluate(() => {
    const S = RB.UI._S, defs = RB.Cards.defs; const us = ['annie_stubborn', 'annie_fiery', 'tibbers', 'vi_peacekeeper', 'jinx_rebel', 'ahri_nine_tailed'].filter(i => defs[i]); let n = 9000;
    const mk = (o, ex) => ({ id: 'c' + (n++), defId: us[n % us.length], owner: o, controller: o, zone: 'x', exhausted: !!ex, damage: 0, buffed: false, stunned: false, mods: [], token: false, faceDown: false, playedTurn: 1, attacking: false, defending: false });
    const inject = v => { if (!v || v.__inj) return v; v = JSON.parse(JSON.stringify(v)); v.__inj = 1; n = 9000;
      v.battlefields[0].units = [mk(0), mk(0, true), mk(0)]; v.battlefields[0].controller = 0; v.battlefields[1].units = [mk(1), mk(1)]; v.battlefields[1].controller = 1;
      v.players[0].base = [mk(0), mk(0), mk(0, true)]; v.players[1].base = [mk(1), mk(1)];
      const u0 = v.players[0].base[0], g1 = Object.assign(mk(0), { defId: 'boots_of_swiftness', zone: 'base', attachedTo: u0.id }), g2 = Object.assign(mk(0), { defId: 'long_sword', zone: 'base', attachedTo: u0.id }); v.players[0].base.push(g1, g2);
      v.computed = v.computed || {}; v.computed[u0.id] = { might: 7, keywords: ['Ganking'], equipment: [g1.id, g2.id], equipBonus: 4, explain: [{ kind: 'keyword', text: 'Gains Ganking (Equipment)', source: 'Boots of Swiftness', sourceId: g1.id, value: null }] };
      void 0; return v; };
    let cur = S.view; delete S.view; Object.defineProperty(S, 'view', { configurable: true, enumerable: true, get() { return cur; }, set(v) { cur = inject(v); } });
    S.view = cur; RB.UI._applyView(inject(cur));
  });
  await sleep(800); await page.evaluate(() => RB.World3D.quality('high')); await sleep(1500);
  for (const v of views) {
    await page.evaluate(v => RB.TiltView.set(v, false), v); await sleep(6000);

    if (process.env.W3D_PSEUDO) console.log(await page.evaluate(() => { const out = []; document.querySelectorAll('*').forEach(e => { for (const ps of [null, '::before', '::after']) { const c = getComputedStyle(e, ps); if (ps && c.content === 'none') continue; const w = parseFloat(c.width), hh = parseFloat(c.height); if (w > 420 && w < 900 && hh > 420 && hh < 900 && c.display !== 'none' && Math.abs(w - hh) < 200) out.push((e.tagName + '.' + e.className + (ps || '')).slice(0, 80) + ' ' + Math.round(w) + 'x' + Math.round(hh) + ' bg=' + c.backgroundImage.slice(0, 60) + ' tr=' + c.transform.slice(0, 30)); } }); return out.slice(0, 25).join('\n'); }));
    if (process.env.W3D_FIND) console.log(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return (e.tagName === 'svg' || e.tagName === 'CANVAS' || e.tagName === 'line' || (r.width > 500 && r.width < 800 && Math.abs(r.width - r.height) < 120)) && getComputedStyle(e).display !== 'none' && r.width > 200; }).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().left) + ',' + Math.round(e.getBoundingClientRect().top) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)).join('\n')));
    console.log(v, JSON.stringify(await page.evaluate(() => { const s = RB.World3D.stats(); return { draws: s.draws, tris: s.tris, q: s.quality, units: document.querySelectorAll('.bf .units .cw').length }; })));
    await page.screenshot({ path: lib.OUT + '/dio-' + w + '-' + v + '.png', timeout: 90000 }).catch(e => console.log('SNAP FAIL', String(e.message).slice(0, 120)));
    if (process.env.W3D_HIDE) for (const sel of (process.env.W3D_HIDE || '.w3d-fg,.w3d-canvas').split(',')) { await page.evaluate(sel => { document.querySelector(sel).style.visibility = 'hidden'; }, sel); await sleep(800); await page.screenshot({ path: lib.OUT + '/dio-hide-' + sel.replace(/\W/g, '') + '.png', timeout: 90000 }).catch(e => console.log('SNAP FAIL')); await page.evaluate(sel => { document.querySelector(sel).style.visibility = ''; }, sel); }
  }
  console.log(errors.filter(e => !/NAVIG/.test(e)).slice(0, 4)); await browser.close();
})();
