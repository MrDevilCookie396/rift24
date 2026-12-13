// Browser-Test der 3D-Welt: Canvas blockiert keinen Input, Modi (voll/reduziert/aus), API (pickGround, lanes, actor, events), Lane-Ausrichtung.  node test/world3d.js [mobile]
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mobile = process.argv.includes('mobile'); const { page, browser, errors } = await lib.open({ w: mobile ? 915 : 1440, h: mobile ? 412 : 900, mobile });
  let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
  await lib.startAIGame(page); await sleep(2500);
  const r = await page.evaluate(() => {
    const W = RB.World3D, cv = document.querySelector('.w3d-canvas'), cs = cv && getComputedStyle(cv), bf = document.querySelector('.bf'), b = bf.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + 5);
    const L = W.lanes().filter(l => l.kind === 'bf')[0], g = W.pickGround(b.left + b.width / 2, b.top + b.height / 2), p = W.project(g.x, 0, g.z);
    let ev = 0; W.on('hold', () => { ev++; }); W.pulse(L.id, 'hold');
    let picked = 0; const act = W.addActor({ mesh: W.mesh(bb => { bb.color(1, 0, 0); bb.box(.2, .2, .2); }), pos: [g.x, 0, g.z], radius: .2, pick: () => { picked++; } }); const dpr = W.state.dpr;
    const pa = W.pickActor(p.x, p.y - 6); act.remove();
    return { on: W.active(), cls: document.documentElement.classList.contains('w3d'), pe: cs && cs.pointerEvents, hitCanvas: hit === cv, hitTag: hit && hit.className, lanes: W.lanes().length, bfs: W.lanes().filter(l => l.kind === 'bf').length, hand: W.lanes().some(l => l.kind === 'hand'),
      gx: g.x, gz: g.z, lx: L.x, lz: L.z, err: Math.hypot(p.x - (b.left + b.width / 2), p.y - (b.top + b.height / 2)), ev, picked, pa: !!pa, st: W.stats(), nScenes: document.querySelectorAll('.bf-scene').length, z: cs && cs.zIndex };
  });
  ok(r.on && r.cls, 'world active, html.w3d set'); ok(r.pe === 'none' && !r.hitCanvas, 'canvas pointer-events none and not hit-tested (' + r.hitTag + ')'); ok(r.bfs >= 2 && r.hand, 'lanes(): ' + r.bfs + ' battlefields + bases + hand');
  ok(r.err < 6, 'pickGround/project roundtrip error ' + r.err.toFixed(1) + 'px'); ok(Math.abs(r.gx - r.lx) < .35 && Math.abs(r.gz - r.lz) < .35, 'lane centre = picked ground point');
  ok(r.ev === 1, 'event hook fired'); ok(r.picked === 1 && r.pa, 'actor pick'); ok(r.nScenes === 0, 'no 2D scenes while 3D is active'); ok(r.st.draws > 3 && r.st.draws < 62 && r.st.tris > 1000, 'draw calls ' + r.st.draws + ' tris ' + r.st.tris + ' points ' + r.st.points);
  // Hohe Props duerfen keine Karten ueberdecken (Keep-out): Einheiten einspeisen, Top + Seated pruefen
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
  await sleep(2500);
  for (const v of ['top', 'seated']) {
    await page.evaluate(v => RB.TiltView.set(v, false), v); await sleep(4500);
    const pr = await page.evaluate(() => { const W = RB.World3D, P = W.props(), cards = [...document.querySelectorAll('.bf .cw, .brow .cw, .bf .bfwrap')].map(e => e.getBoundingClientRect()).filter(r => r.width > 8), tol = 4; let hit = 0, vis = 0, worst = '';
      P.forEach(p => { if (p.s < .08) return; vis++; const b = p.box; cards.forEach(r => { if (b[0] < r.right - tol && b[2] > r.left + tol && b[1] < r.bottom - tol && b[3] > r.top + tol) { hit++; worst = p.lane + ' s=' + p.s.toFixed(2) + ' box ' + b.map(Math.round) + ' card ' + [r.left, r.top, r.right, r.bottom].map(Math.round); } }); });
      return { n: P.length, vis, hit, worst, cards: cards.length, ko: W.keepout().length }; });
    ok(pr.cards >= 6 && pr.ko > 6, v + ': ' + pr.cards + ' card rects, ' + pr.ko + ' keep-out rects'); ok(pr.n === 0, v + ': ' + pr.n + ' tall-prop groups (Arena 2: FG props are off by default, RB.World3D.fgProps=true restores them; keep-out checks below still run) (' + pr.vis + ' visible)'); ok(pr.hit === 0, v + ': no tall prop overlaps a card ' + pr.worst);
  }
  // Modi
  await page.evaluate(() => { document.querySelector('[data-act="settings"]').click(); }); await sleep(200);
  const sw = async m => { await page.evaluate(m => { const b = document.querySelector('[data-fxmode="' + m + '"]'); b && b.click(); }, m); await sleep(1800); return page.evaluate(() => ({ on: RB.World3D.active(), cls: document.documentElement.classList.contains('w3d'), q: RB.World3D.stats().quality, scenes: document.querySelectorAll('.bf-scene').length, disp: getComputedStyle(document.querySelector('.w3d-canvas')).display })); };
  const red = await sw('reduziert'); ok(red.on && red.q === 'low', 'Reduziert -> low quality (' + JSON.stringify(red) + ')');
  const aus = await sw('aus'); ok(!aus.on && !aus.cls && aus.disp === 'none' && aus.scenes === 0, 'Aus -> no WebGL canvas, 2D scene layer off by design (Graphics Low = gfxSet -> scn aus; lanes show the battlefield art via CSS) (' + JSON.stringify(aus) + ')');
  const voll = await sw('voll'); console.log(JSON.stringify(voll)); ok(voll.on && voll.scenes === 0, 'Voll -> 3D again (' + voll.q + ': headless runs the lite profile)');
  ok(!errors.length, 'no page errors ' + errors.slice(0, 2).join(' | '));
  console.log(bad ? 'FAILED' : 'OK'); await browser.close(); process.exit(bad ? 1 : 0);
})();
