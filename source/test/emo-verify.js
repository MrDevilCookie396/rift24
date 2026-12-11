// Interactions + sync of emotions: hover wave, attention seeking, opponent-pet look, emotion in snapshot.   node test/emo-verify.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { page, browser, errors } = await lib.open({ w: 1100, h: 700 }); let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  await page.evaluate(() => { location.hash = '#tempo=schnell&fx=voll&w3d=full&w3d=noaa'; }); await page.reload(); await sleep(500); await lib.startAIGame(page); await sleep(3500);
  for (let i = 0; i < 60 && (await page.evaluate(() => RB.Critters._c3.cr.some(c => c.st === 'pop'))); i++) await sleep(500);
  const r = await page.evaluate(async () => {
    const C = RB.Critters, c3 = C._c3, cr = c3.cr, sl = ms => new Promise(r => setTimeout(r, ms)), W = RB.World3D, out = {}; C._read(true);
    out.heads = cr.map(c => !!(c.body && c.body.face && c.body.face.E.length));
    const c = cr[0], g = W.pickGround(560, 360, null, 0); cr.forEach((q, i) => { if (i) { q.x = -60; q.z = -60; q.st = 'sleep'; q.t = 99; } }); c.x = g.x; c.z = g.z; c.st = 'idle'; c.t = 99; c.sub = ''; c.hwAt = 0; c3.lastAct += 0;
    c3.ptr = { x: c.x + .8, z: c.z + .3 }; c3.ptrAt = Date.now(); c.hold = null; await sl(300); c3.ptrAt = Date.now(); await sl(400);
    out.wave = { clip: c.clip, hv: c.hv, ex: c.ex, vk: +c.vk.toFixed(2) };
    c.exForce = 'sad'; await sl(300); const s1 = C.snapshot(); const e = s1 && s1.c.find(q => q[0] === 0); out.snapEmo = e && (e[7] >> 4); out.expect = C._c3.hub.EXI('sad');
    c.exForce = null; c.st = 'idle'; c.t = 99; c.farT = 0; c3.lastAct -= 40000; c.seekAt = 0; c3.ptrAt = 0; await sl(700); out.dbg = { err: String(c.err || '').slice(0, 200), calm: c.st, mv: c.moving, hold: !!c.hold, al: c.al, press: !!c3.press, la: 0, sa: 0, on: c3.on }; out.seek = { seek: +(c.seek || 0).toFixed(2), ex: c.ex, y: +c.y.toFixed(2) };
    c3.lastAct += 40000; c.seek = 0; c.exT = 0; c.seekAt = 1e15; C.applyRemote({ t: 'pet', id: c.id, x: .5, y: .5 }); await sl(300); out.far = { farT: +(c.farT || 0).toFixed(2), st: c.st, vk: +c.vk.toFixed(2), ex: c.ex };
    return out; });
  console.log(JSON.stringify(r));
  ok(r.heads.every(Boolean), 'all creatures have eyes (Face)'); ok(r.wave.clip === 'Yes' && r.wave.hv > 0 && r.wave.vk > .5, 'hover: look at viewer + Yes-wave'); ok(r.snapEmo === r.expect && r.expect > 0, 'emotion in snapshot (' + r.snapEmo + ')');
  ok(r.seek.seek > 0, 'ignored long -> attention seeking'); ok(r.far.farT > 0 && r.far.st === 'pet', 'opponent pet -> look to the far side');
  ok(!errors.filter(e => !/Failed to load|NAVIGATION/.test(e)).length, 'no page errors'); await browser.close(); process.exit(bad ? 1 : 0);
})();
