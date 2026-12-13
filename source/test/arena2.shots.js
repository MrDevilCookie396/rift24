// Arena 2 design screenshots with test-only stand-in art (routed SVGs). node test/arena2.shots.js <tag> [W H] [--noart]
const L = require('./shots-lib');
const A = process.argv.slice(2), tag = A[0] || 'x', W = +A[1] || 1440, H = +A[2] || 900, mobile = H < 500, noart = A.includes('--noart');
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function art(url) {
  const m = /-(\d+)x(\d+)\.png/.exec(url) || [0, 744, 1039], w = +m[1], h = +m[2], s = hash(url), r = k => ((s >>> (k * 3)) & 255) / 255;
  const hue = Math.round(r(0) * 360), h2 = (hue + 40 + Math.round(r(1) * 80)) % 360, land = w > h;
  const hills = [0, 1, 2].map(i => { const y = h * (.5 + i * .14 + r(i + 2) * .06); let d = 'M0 ' + h + ' L0 ' + y; for (let x = 0; x <= w; x += w / 8) d += ' L' + x + ' ' + (y + Math.sin(x * .01 + i * 2 + r(i)) * h * .07 + (r(x % 7) - .5) * h * .05); d += ' L' + w + ' ' + h + 'Z'; return '<path d="' + d + '" fill="hsl(' + ((hue + i * 25) % 360) + ',' + (35 + i * 8) + '%,' + (22 - i * 5) + '%)" opacity=".92"/>'; }).join('');
  const fig = land ? '' : '<ellipse cx="' + w * (.35 + r(5) * .3) + '" cy="' + h * .42 + '" rx="' + w * .17 + '" ry="' + h * .2 + '" fill="hsl(' + h2 + ',55%,' + (30 + r(6) * 25) + '%)" filter="url(#n)"/><circle cx="' + w * .5 + '" cy="' + h * .26 + '" r="' + w * .09 + '" fill="hsl(' + h2 + ',45%,70%)" filter="url(#n)"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(' + hue + ',55%,' + (52 + r(7) * 22) + '%)"/><stop offset=".6" stop-color="hsl(' + h2 + ',55%,40%)"/><stop offset="1" stop-color="hsl(' + hue + ',40%,12%)"/></linearGradient><radialGradient id="l" cx="' + (.3 + r(8) * .4) + '" cy="' + (.25 + r(9) * .2) + '" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="4" seed="' + (s % 99) + '"/><feDisplacementMap in="SourceGraphic" scale="' + w * .06 + '"/></filter></defs><rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#l)"/>' + hills + fig + '<rect width="100%" height="100%" filter="url(#n)" opacity=".0"/></svg>';
}
(async () => {
  const { chromium } = require('/opt/npm-tools/node_modules/playwright'); const path = require('path');
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext(mobile ? { viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: W, height: H } });
  if (!noart) await ctx.route(/cmsassets\.rgpub\.io/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: art(r.request().url()) }));
  const page = await ctx.newPage(); page.__mobile = mobile; page.__ctx = ctx; const errors = []; page.__errors = errors;
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.RB_TRACE_ON = true; });
  await page.goto('file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell&fx=voll');
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} }); await page.reload(); await L.sleep(300); page.__navs = 0;
  if (mobile) page.__cdp = await ctx.newCDPSession(page);
  await L.startAIGame(page, 'lux'); await L.sleep(600);
  await page.evaluate(() => {
    const E = RB.Engine, ids = Object.keys(RB.Cards.decks);
    const st = E.createGame({ seed: 7, quickStart: true, players: [{ deckId: 'lux', name: 'You' }, { deckId: ids[3], name: 'Computer' }] });
    for (let n = 0; n < 1500; n++) { const d = st.decision; if (!d) break; const a = RB.AI.chooseAction(st, d.player, 'normal'); if (!a) break; E.applyAction(st, d.player, a); if (st.phase === 'main' && st.turn >= 6) break; }
    window.__st = E.viewFor(st, 0);
  });
  await page.evaluate(([mob, nochain]) => {
    const v = JSON.parse(JSON.stringify(window.__st)), me = v.me; v.computed = v.computed || {}; v.events = []; v.log = v.log || [];
    const defs = RB.Cards.defs, ks = Object.keys(defs);
    const units = ks.filter(k => /unit/i.test(defs[k].type || '') && RB.Images.byDef[k]); let k = 0;
    const gears = ks.filter(k => /gear/i.test(defs[k].type || '') && RB.Images.byDef[k]);
    const mk = (pi, i) => { const d = units[(k++ * 7 + 3) % units.length]; const id = 'zz' + pi + '_' + i + '_' + k; const inf = defs[d];
      const c = { id, defId: d, controller: pi, owner: pi, damage: i === 1 ? 2 : 0, exhausted: i % 3 === 0, stunned: i === 0, buffed: i === 1, empowered: i === 2 ? 2 : 0 };
      v.computed[id] = { might: (inf.might || 2) + (c.buffed ? 1 : 0), keywords: i === 1 ? ['Temporary', 'Ganking'] : i === 2 ? ['Shield'] : [], mighty: (inf.might || 0) >= 5 }; return c; };
    const N = mob ? 3 : 4; let first = null;
    (v.battlefields || []).forEach((bf, bi) => { bf.units = []; for (let i = 0; i < N; i++) { const a = mk(me, i); if (!first) first = a; bf.units.push(a); if (bi !== 1 || i < 2) bf.units.push(mk(1 - me, i)); }
      if (bi === 0) bf.hidden = [{ id: 'hid1', owner: me, defId: units[5] }, { id: 'hid2', owner: 1 - me, hidden: true }]; if (bi === 2) bf.hidden = [{ id: 'hid3', owner: 1 - me, hidden: true }]; });
    [me, 1 - me].forEach(pi => { const P = v.players[pi]; P.base = (P.base || []).filter(c => !c.attachedTo); for (let i = 0; i < 3; i++) P.base.push(mk(pi, i)); });
    if (nochain) { v.active = me; v.legal = [{ type: 'endTurn' }]; }
    const mp = v.players[me]; gears.slice(0, 2).forEach((g, i) => { const gid = 'zzg' + i; mp.base.push({ id: gid, defId: g, controller: me, owner: me, attachedTo: first.id }); v.computed[gid] = { mightBonus: 2 }; });
    if (v.battlefields[0]) v.showdown = { bf: v.battlefields[0].id, combat: true, attacker: me, defender: 1 - me };
    v.battlefields.forEach((b, i) => { b.controller = i === 0 ? null : i === 1 ? me : 1 - me; }); v.battlefields[0].contested = true;
    const m0 = first, o0 = v.battlefields[0].units.find(u => u.controller !== me);
    v.chain = [{ id: 'i1', defId: m0.defId, controller: me, kind: 'spell', text: 'Deal 2 damage to a unit.', cardId: m0.id, targets: [o0.id], trigger: 'spell', why: 'You played a spell from hand' }, { id: 'i2', defId: o0.defId, controller: 1 - me, kind: 'trigger', text: '[Deathknell] - Draw 1.', cardId: o0.id, sourceId: o0.id, targets: [], trigger: 'deathknell', why: 'A unit died' }];
    if (nochain) { v.chain = []; v.decision = { kind: 'main', player: me }; v.showdown = null; } else { v.decision = { kind: 'priority', player: me, context: 'chain' }; v.passes = 0; v.legal = [{ type: 'pass' }]; }
    RB.UI._S.chSeen = {}; RB.UI._S.lastRecv = v; RB.UI._S.lastRecvT = performance.now(); RB.UI._applyView(v, false); window.__v = v;
  }, [mobile, A.includes('--nochain')]);
  await page.mouse.move(5, 5); await L.sleep(1200); await page.evaluate(() => RB.UI._skipFx && RB.UI._skipFx()); await L.sleep(6000);
  if (process.env.DOM) require('fs').writeFileSync('/tmp/dom.html', await page.evaluate(() => document.body.innerHTML.replace(/<canvas[^>]*>/g,'').replace(/ style="[^"]*"/g,'').replace(/<img[^>]*>/g,'<img>')));
  console.log(await page.evaluate(() => { const S = RB.UI._S; return JSON.stringify([document.querySelector('.bf').getAttribute('style'), (document.querySelector('.bf').className),S.view === window.__v, S.view.battlefields.length, S.view.battlefields[0].units.length, document.querySelectorAll('.bf').length]); }));
  if (!process.env.STAGE) await page.addStyleTag({ content: '.stage-host,.stage-beam{display:none!important}' });
  if (process.env.DBG) console.log(await page.evaluate(() => { const b = document.querySelector('.bf'); const cs = getComputedStyle(b); return JSON.stringify({ bg: cs.backgroundImage.slice(-260), col: cs.backgroundColor, op: cs.opacity, vis: cs.visibility, r: b.getBoundingClientRect() }); }));
  const f = await L.snap(page, 'arena2-' + tag + '-' + W + 'x' + H + (A.includes('--nochain') ? '-nc' : ''));
  require('fs').copyFileSync(f, require('path').resolve(__dirname, 'out/arena2-' + tag + '-' + W + 'x' + H + (A.includes('--nochain') ? '-nc' : '') + '.png'));
  console.log(f, errors.slice(0, 5));
  await browser.close();
})();
