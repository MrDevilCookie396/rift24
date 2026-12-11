// Close-up screenshots of the 3D critters (v4 look) -> test/out/crit4-*.png     node test/crit4-shots.js [sheet|pet|toys|tray]
//   sheet : every species x (happy, curious, sleepy, startled, love, neutral) -> crit4-<id>-<expr>.png + contact sheet crit4-sheet.png (needs python3+PIL)
//   pet   : petting with hearts (crit4-pet-*.png);  toys: creatures playing with coin/ball/die (crit4-toys-*.png);  tray: toy tray (crit4-tray.png)
const lib = require('./shots-lib'); const path = require('path'); const { execFileSync } = require('child_process'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const parts = process.argv.slice(2); const want = n => !parts.length || parts.includes(n); const out = path.resolve(__dirname, 'out');
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 });
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full'; }); await page.reload(); await sleep(500);
  await lib.startAIGame(page); await sleep(2500);
  const sd = await page.evaluate(() => { for (let n = 1; n < 400; n++) { const r = RB.Critters.roster(n).map(x => x.kind); if (['fluff', 'cat', 'dog'].every(k => r.slice(0, 3).includes(k))) { RB.Critters.seed(n); return n; } } });
  await sleep(2200); const ids = await page.evaluate(() => RB.Critters._c3.cr.map(c => c.id)); console.log('seed', sd, ids.join(' '));
  let tt = 0; const ff = (n, dt) => page.evaluate(([n, dt, t0]) => { const C = RB.Critters._c3; for (let i = 0; i < n; i++) C.drv.update(dt || .033, t0 + i * (dt || .033)); }, [n, dt || .033, (tt += 1000)]); // Schnellvorlauf (Software-GL rendert nur ~1 fps)
  const hide = () => page.addStyleTag({ content: 'body > :not(.w3d-canvas):not(.rb-snacktray):not(.rb-sn-ghost){visibility:hidden !important}.w3d-fg{visibility:visible !important}' });
  const clipOf = (i, r) => page.evaluate(([i, r]) => { const c = RB.Critters._c3.cr[i], p = RB.World3D.project(c.x, .28 * c.u / 1.45, c.z, {}); return { x: Math.max(0, Math.round(p.x - r)), y: Math.max(0, Math.round(p.y - r * 1.05)), width: 2 * r, height: 2 * r }; }, [i, r]);
  const setup = (i, o) => page.evaluate(([i, o]) => { const C = RB.Critters._c3, c = C.cr[i], g = RB.World3D.pickGround(o.x || 550, o.y || 380, null, 0); C.cr.forEach((q, j) => { if (j !== i) { q.x = -60; q.z = -60; q.t = 99; q.st = 'sleep'; q.chk = 99; } });
    c.x = g.x; c.z = g.z; c.y = 0; c.u = o.u || 2.7; c.st = o.st || 'idle'; c.t = 99; c.sub = o.sub || ''; c.subT = 99; c.chk = 99; c.cchk = 99; c.exForce = o.ex || null; c.sleepy = o.sleepy || 0; c.yaw = 0; c.look = 0; c.lookT = 0; c.stl = o.stl || 0; c.open = 0; c.ps = 1; c.al = 1; if (o.tx != null) { c.tx = o.tx; c.tz = o.tz; } }, [i, o || {}]);
  const EX = { happy: { st: 'happy', ex: 'happy' }, curious: { ex: 'curious', sub: 'look' }, sleepy: { ex: 'sleepy', sleepy: 1 }, startled: { ex: 'startled', stl: 99 }, love: { ex: 'love' }, neutral: {} };
  if (want('sheet')) {
    const h = await hide(); await page.mouse.move(900, 500); const files = [];
    for (let i = 0; i < ids.length; i++) for (const ex of Object.keys(EX)) { await setup(i, EX[ex]); if (ex === 'startled') await page.evaluate(i => { RB.Critters._c3.cr[i].stl = 99; }, i); await ff(24); await sleep(700); const f = path.join(out, 'crit4-' + ids[i] + '-' + ex + '.png'); await page.screenshot({ path: f, clip: await clipOf(i, 150) }); files.push(f); }
    try { execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nf=sys.argv[2:]; n=6; ims=[Image.open(x) for x in f]; w,h=ims[0].size; s=Image.new("RGB",(w*n//2,h*((len(f)+n-1)//n)//2))\nfor i,im in enumerate(ims): s.paste(im.resize((w//2,h//2)),((i%n)*w//2,(i//n)*h//2))\ns.save(sys.argv[1])', path.join(out, 'crit4-sheet.png'), ...files]); } catch (e) { console.log('sheet failed', String(e).slice(0, 100)); }
    await h.evaluate(e => e.remove());
  }
  if (want('gaze')) { // Blick folgt dem Zeiger
    const h = await hide(); await setup(0, { ex: 'neutral' }); const files = [];
    for (const [k, mx, my] of [['left', 150, 380], ['right', 1000, 380], ['down', 550, 640]]) { await page.mouse.move(mx, my); await page.mouse.move(mx + 1, my); await sleep(700); const f = path.join(out, 'crit4-gaze-' + k + '.png'); await page.screenshot({ path: f, clip: await clipOf(0, 130) }); files.push(f); }
    await h.evaluate(e => e.remove());
  }
  if (want('pet')) {
    const h = await hide(); await setup(1, { u: 2.2, x: 550, y: 400 }); await sleep(600); const p = await page.evaluate(() => { const c = RB.Critters._c3.cr[1]; return RB.World3D.project(c.x, .3 * 1.5, c.z, {}); });
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await sleep(400); for (let k = 0; k < 16; k++) { await page.mouse.move(p.x + Math.sin(k) * 25, p.y + 4); await sleep(100); }
    await page.screenshot({ path: path.join(out, 'crit4-pet-hearts.png'), clip: await clipOf(1, 210) }); await page.mouse.up(); await sleep(250); await page.screenshot({ path: path.join(out, 'crit4-pet-burst.png'), clip: await clipOf(1, 210) }); await h.evaluate(e => e.remove());
  }
  if (want('toys')) {
    const T = await page.evaluate(() => !!(RB.Critters.toys && RB.Critters.toys.spawn)); if (!T) console.log('no toys API');
    else {
      await page.evaluate(() => { const C = RB.Critters._c3, g = RB.World3D.pickGround(550, 420, null, 0), B = C.bnd; C.cr.forEach((c, i) => { c.x = g.x + (i - 1) * 1.1; c.z = g.z + .2; c.u = 1.9; c.st = 'idle'; c.t = 9; c.chk = 99; c.cchk = 99; c.sub = ''; c.ps = 1; }); const n = RB.Critters._nrm(g.x, g.z); RB.Critters.toys.clear();
        RB.Critters.toys.spawn('coin', n[0] - .02, n[1] - .02); RB.Critters.toys.spawn('coin', n[0] + .03, n[1]); RB.Critters.toys.spawn('chip', n[0] + .08, n[1] + .03); RB.Critters.toys.spawn('chip', n[0] + .08, n[1] + .03); RB.Critters.toys.spawn('die', n[0] - .06, n[1] + .04); RB.Critters.toys.spawn('ball', n[0], n[1] + .04); });
      const h = await hide(); await ff(75); await sleep(900); const cl = { x: 250, y: 220, width: 600, height: 360 }; await page.screenshot({ path: path.join(out, 'crit4-toys-a.png'), clip: cl });
      await page.evaluate(() => { RB.Critters.toys.act('die'); RB.Critters.toys.act('coin'); RB.Critters.toys.act('ball'); }); await ff(14); await sleep(700); await page.screenshot({ path: path.join(out, 'crit4-toys-b.png'), clip: cl }); await ff(90); await sleep(700); await page.screenshot({ path: path.join(out, 'crit4-toys-c.png'), clip: cl }); await h.evaluate(e => e.remove());
    }
  }
  if (want('tray')) { await page.evaluate(() => { const t = document.querySelector('.rb-snacktray'); if (t && t.classList.contains('c')) t.querySelector('.rb-tr-toggle').click(); }); await sleep(400); const b = await page.evaluate(() => { const t = document.querySelector('.rb-snacktray'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 20), width: r.width + 40, height: r.height + 40 }; }); if (b) await page.screenshot({ path: path.join(out, 'crit4-tray.png'), clip: b }); }
  console.log(errors.filter(e => !/NAVIGATION/.test(e)).slice(0, 3)); await browser.close();
})();
