// Close-up screenshots of the 3D critters -> test/out/crit2-*.png / crit3-*.png   (node test/crit2-shots.js [part])   parts: species pet snack (-> crit2-*), group card pet3 (-> crit3-*)
const lib = require('./shots-lib'); const path = require('path'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const parts = process.argv.slice(2); const want = n => !parts.length || parts.includes(n);
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2500);
  const out = path.resolve(__dirname, 'out'); const shot = (n, clip) => page.screenshot({ path: path.join(out, (/^c5/.test(n) ? 'crit5-' : /^(group|card|pet3)/.test(n) ? 'crit3-' : 'crit2-') + n + '.png'), clip });
  const sd = await page.evaluate(() => { for (let n = 1; n < 400; n++) { const r = RB.Critters.roster(n).map(x => x.kind); if (['fluff', 'cat', 'dog'].every(k => r.slice(0, 3).includes(k))) { RB.Critters.seed(n); return n; } } });
  await sleep(2000); const info = await page.evaluate(() => RB.Critters._c3.cr.map(c => c.id)); console.log('seed', sd, info.join(' '));
  const hide = () => page.addStyleTag({ content: 'body > :not(.w3d-canvas):not(.rb-snacktray):not(.rb-sn-ghost){visibility:hidden !important}.w3d-fg{visibility:visible !important}' }).then(h => h);
  const setup = (i, st, sub, u) => page.evaluate(([i, st, sub, u]) => { const C = RB.Critters._c3, c = C.cr[i], g = RB.World3D.pickGround(550, 400, null, 0); C.cr.forEach((q, j) => { if (j !== i) { q.x = -50; q.z = -50; q.t = 99; q.st = 'sleep'; } }); c.x = g.x; c.z = g.z; c.y = 0; c.u = u; c.st = st; c.t = 99; c.sub = sub || ''; c.subT = 99; c.chk = 99; c.hold = null; }, [i, st, sub, u]);
  if (want('species')) {
    const h = await hide();
    for (let i = 0; i < info.length; i++) { await setup(i, 'idle', '', 3); await sleep(900); await shot('s' + i + '-' + info[i], { x: 350, y: 180, width: 400, height: 400 }); }
    await page.evaluate(() => { const C = RB.Critters._c3; C.cr.forEach(c => { c.u = 1.45; }); });
    await h.evaluate(e => e.remove());
  }
  if (want('pet')) {
    const h = await hide(); await setup(0, 'idle', '', 1.9); await sleep(600); const p = await page.evaluate(() => { const c = RB.Critters._c3.cr[0], s = RB.World3D.project(c.x, .3 * 1.3, c.z, {}); return s; });
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await sleep(400); for (let k = 0; k < 16; k++) { await page.mouse.move(p.x + Math.sin(k) * 25, p.y + 4); await sleep(100); } await shot('pet-hearts', { x: 340, y: 120, width: 420, height: 420 });
    await page.mouse.up(); await sleep(300); await shot('pet-burst', { x: 340, y: 120, width: 420, height: 420 }); await h.evaluate(e => e.remove());
  }
  if (want('snack')) {
    const h = await hide(); const G = await page.evaluate(() => { const g = RB.World3D.pickGround(520, 430, null, 0), C = RB.Critters._c3; C.cr.forEach((c, i) => { const p = [[-1.3, .3], [1.5, .1], [.1, -1.1]][i % 3]; c.x = g.x + p[0]; c.z = g.z + p[1]; c.y = 0; c.u = 1.8; c.st = 'idle'; c.t = 99; c.sub = ''; c.chk = 99; c.snack = null; }); C.snacks.forEach(q => q.a.remove()); C.snacks.length = 0; C.snackAt = 0; return { x: g.x, z: g.z }; }); await sleep(700);
    await page.evaluate(() => { const t = document.querySelector('.rb-snacktray'); if (t.classList.contains('c')) t.querySelector('.rb-tr-toggle').click(); }); await sleep(500);
    const tray = await page.evaluate(() => { const b = document.querySelector('[data-critter-snack=cookie]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    const cl = { x: 260, y: 270, width: 520, height: 300 };
    await page.mouse.move(tray.x, tray.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(tray.x + (520 - tray.x) * i / 8, tray.y + (430 - tray.y) * i / 8); await sleep(60); } await sleep(300); await shot('snack-drag', cl);
    await page.mouse.up(); await sleep(300); if (!(await page.evaluate(() => RB.Critters._c3.snacks.length))) await page.evaluate(([x, z]) => RB.Critters._place(x, z, 'cookie'), [G.x, G.z]); await sleep(700); await shot('snack-notice', cl);
    for (let i = 0; i < 60; i++) { await sleep(250); if (await page.evaluate(() => RB.Critters._c3.cr.some(c => c.st === 'eat'))) break; } await sleep(700); await shot('snack-eat', cl);
    for (let i = 0; i < 60; i++) { await sleep(250); if (await page.evaluate(() => RB.Critters._c3.cr.some(c => c.st === 'cheer'))) break; } await sleep(300); await shot('snack-happy', cl); await h.evaluate(e => e.remove());
  }
  // --- crit3: Gruppe (mit Brett, Nasen-Stupser / Kuscheln), Wesen auf einer Karte, Streicheln (gross)
  const clipAround = (pts, pad) => page.evaluate(([pts, pad]) => { const ps = pts.map(([x, z]) => RB.World3D.project(x, .25, z, {})); const x0 = Math.min(...ps.map(p => p.x)), x1 = Math.max(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)), y1 = Math.max(...ps.map(p => p.y)); const w = Math.max(440, x1 - x0 + pad * 2), hh = Math.max(300, y1 - y0 + pad * 2); return { x: Math.max(0, Math.min(innerWidth - w, (x0 + x1) / 2 - w / 2)), y: Math.max(0, Math.min(innerHeight - hh, (y0 + y1) / 2 - hh * .62)), width: Math.min(w, innerWidth), height: Math.min(hh, innerHeight) }; }, [pts, pad]);
  const freeSpot = () => page.evaluate(() => { const C = RB.Critters, B = C._c3.bnd; C._read(true); let best = null; for (let i = 0; i < 400; i++) { const x = B.x0 + 1 + Math.random() * (B.x1 - B.x0 - 2), z = B.z0 + Math.random() * (B.z1 - B.z0); if (!(C._free(x + .8, z, 0) && C._free(x - .8, z, 0) && C._free(x, z, 0) && C._free(x, z - .3, 0))) continue; const p = RB.World3D.project(x, 0, z, {}); if (p.y < 230 || p.y > innerHeight - 270) continue; if (!best || Math.abs(p.y - 380) < best.d) best = { d: Math.abs(p.y - 380), q: [x, z] }; } return best ? best.q : C._spot(0); });
  if (want('group')) {
    const q = await freeSpot(); await page.evaluate(([x, z]) => { const C = RB.Critters._c3; C.cr.forEach((c, i) => { c.x = x + (i - 1) * .52; c.z = z + (i === 1 ? -.1 : .05); c.y = 0; c.u = 1.8; c.st = 'idle'; c.t = 99; c.sub = ''; c.chk = 99; c.cchk = 99; c.snack = null; c.partner = null; c.ps = 1; }); }, q);
    await sleep(900); const cl = await clipAround([[q[0] - .6, q[1]], [q[0] + .6, q[1]]], 130); await shot('group-idle', cl);
    // Nasen-Stupser: a sniffs b
    await page.evaluate(() => { const C = RB.Critters._c3, a = C.cr[0], b = C.cr[1]; a.partner = b; a.sn = 0; a.st = 'sniffo'; a.t = 9; }); await sleep(2300); await shot('group-sniff', cl);
    await page.evaluate(() => { const C = RB.Critters._c3, a = C.cr[1], b = C.cr[2]; C.cr.forEach(c => { c.st = 'idle'; c.t = 99; c.partner = null; }); a.partner = b; a.st = 'tocuddle'; a.t = 9; }); await sleep(3800); await shot('group-cuddle', cl);
    // zwei Wesen laufen frontal aufeinander zu: sie weichen aus
    await page.evaluate(([x, z]) => { const C = RB.Critters._c3, a = C.cr[0], b = C.cr[1]; C.cr.forEach(c => { c.st = 'idle'; c.t = 99; c.partner = null; c.sub = ''; c.chk = 99; }); a.x = x - 1; a.z = z; b.x = x + 1; b.z = z; a.tx = x + 1; a.tz = z; b.tx = x - 1; b.tz = z; a.st = 'walk'; a.t = 9; b.st = 'walk'; b.t = 9; }, q); await sleep(1500); await shot('group-pass', cl);
  }
  if (want('card')) {
    const bc = await page.evaluate(() => { const el = [...document.querySelectorAll('.table .bf .cw, .table .brow .cw, .table .runes .cw')].find(e => { if (e.closest('.hand, .hand-me, .ohand')) return false; const r = e.getBoundingClientRect(); return r.width > 36 && r.height > 36 && r.left > 60 && r.right < innerWidth - 20 && r.bottom < innerHeight - 160 && r.top > 80; }); if (!el) return null; const r = el.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
    if (bc) { const g = await page.evaluate(b => { const g = RB.World3D.pickGround(b.cx, b.cy, null, 0), C = RB.Critters._c3; C.cr.forEach((c, i) => { c.x = g.x + (i ? 1.2 * i : 0); c.z = g.z + .3; c.u = 1.6; c.st = 'idle'; c.t = 99; c.chk = 99; c.cchk = 99; c.ps = 1; c.partner = null; c.sub = ''; }); return { x: g.x, z: g.z }; }, bc); await sleep(1000); const cl = await clipAround([[g.x - .6, g.z], [g.x + 1.4, g.z]], 150); await shot('card-on', cl);
      await page.evaluate(() => { const C = RB.Critters._c3, c = C.cr[0]; c.cchk = 0; c.cardT = 9; c.t = 0; }); await sleep(700); await shot('card-walking', cl); }
  }
  if (want('pet3')) {
    const q = await freeSpot(); await page.evaluate(([x, z]) => { const C = RB.Critters._c3; C.cr.forEach((c, i) => { c.x = i ? x + 3 : x; c.z = z; c.y = 0; c.u = i ? 1.45 : 2.1; c.st = i ? 'sleep' : 'idle'; c.t = 99; c.chk = 99; c.cchk = 99; c.sub = ''; c.ps = 1; }); }, q); await sleep(800);
    const p = await page.evaluate(() => { const c = RB.Critters._c3.cr[0]; return RB.World3D.project(c.x, .35, c.z, {}); }); await page.mouse.move(p.x, p.y); await page.mouse.down(); await sleep(450); for (let k = 0; k < 14; k++) { await page.mouse.move(p.x + Math.sin(k) * 20, p.y + 4); await sleep(110); }
    const cl = await clipAround([[q[0], q[1]], [q[0], q[1]]], 90); await shot('pet3-hearts', cl); await page.mouse.up(); await sleep(250); await shot('pet3-burst', cl);
  }
  if (want('tray')) { // crit5: Tray eingeklappt / ausgeklappt (ganzes Fenster)
    await page.evaluate(() => { const t = document.querySelector('.rb-snacktray'); if (!t.classList.contains('c')) t.querySelector('.rb-tr-toggle').click(); }); await sleep(500); await shot('c5-tray-collapsed');
    await page.click('.rb-tr-toggle'); await sleep(500); await shot('c5-tray-snacks'); await page.click('.rb-tr-tab[data-tab=toys]'); await sleep(300); await shot('c5-tray-toys'); await page.click('.rb-tr-toggle'); await sleep(300); await page.evaluate(() => localStorage.setItem('rb.critters.tab', 'snacks'));
  }
  if (want('rub')) { // crit5: Bauch kraulen
    const h = await hide(); await setup(0, 'idle', '', 2.1); await sleep(600); const p = await page.evaluate(() => { const c = RB.Critters._c3.cr[0]; return RB.World3D.project(c.x, .3 * 1.3, c.z, {}); });
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await sleep(300); for (let k = 0; k < 50; k++) { await page.mouse.move(p.x + Math.sin(k / 2) * 25, p.y + 4); await sleep(100); if (k === 46) break; } console.log('rubK', await page.evaluate(() => RB.Critters._c3.cr[0].rubK));
    await shot('c5-rub', { x: 340, y: 120, width: 420, height: 420 }); await page.mouse.up(); await sleep(300); await h.evaluate(e => e.remove());
  }
  if (want('play')) { // crit5: gemeinsam spielen (Ringen)
    const h = await hide(); const g = await page.evaluate(() => { const g = RB.World3D.pickGround(550, 430, null, 0), C = RB.Critters._c3; C.cr.forEach((c, i) => { c.u = 2; c.y = 0; c.ps = 1; c.sub = ''; c.hold = null; if (i < 2) { c.x = g.x + (i ? .45 : -.45); c.z = g.z; c.st = 'tumble'; c.t = 99; } else { c.x = -60; c.z = -60; c.st = 'sleep'; c.t = 99; } }); const a = C.cr[0], b = C.cr[1]; a.partner = b; b.partner = a; return g; });
    await sleep(900); await shot('c5-play', { x: 330, y: 220, width: 440, height: 330 }); await page.evaluate(() => { RB.Critters._c3.cr.forEach(c => { c.u = 1.45; }); }); await h.evaluate(e => e.remove());
  }
  if (want('react')) { // crit5: Spielreaktionen: Jubel, traurig, neugierig (?)
    const h = await hide(); await page.evaluate(() => { const g = RB.World3D.pickGround(550, 430, null, 0), C = RB.Critters._c3; C.cr.forEach((c, i) => { c.u = 2; c.y = 0; c.ps = 1; c.sub = ''; c.x = g.x + (i - 1) * 1.1; c.z = g.z + (i === 1 ? -.3 : .2); c.st = 'idle'; c.t = 99; }); const H = RB.Critters._hub; H.setSt(C.cr[0], 'cheer', 3); C.cr[0].hopsLeft = 6; H.setSt(C.cr[1], 'sad', 6); H.setSt(C.cr[2], 'stare', 6); H.zUp(C.cr[2], '?'); });
    await sleep(700); await shot('c5-react', { x: 230, y: 200, width: 640, height: 360 }); await sleep(600); await shot('c5-react2', { x: 230, y: 200, width: 640, height: 360 }); await page.evaluate(() => { RB.Critters._c3.cr.forEach(c => { c.u = 1.45; }); }); await h.evaluate(e => e.remove());
  }
  console.log(errors.filter(e => !/NAVIGATION/.test(e)).slice(0, 3)); await browser.close();
})();
