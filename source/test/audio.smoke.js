// Audio smoke test: node test/audio.smoke.js
// Startet ein Spiel, loest alle SFX / Musikzustaende ueber die API aus (echter AudioContext) und rendert offline:
// keine Exceptions, keine NaN, Spitze < 0 dBFS, CPU-Zeit pro Sekunde Audio im Rahmen.
const L = require('./shots-lib');
let fails = 0; const ok = (c, m, x) => { if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  try {
    const st = await L.startAIGame(page, 'lux'); ok(!!st, 'game started');
    await page.mouse.click(700, 450); await L.sleep(300);
    // 1) Echter Kontext: alles ueber die API ausloesen
    const live = await page.evaluate(async () => {
      const A = RB.Audio, sleep = ms => new Promise(r => setTimeout(r, ms)), out = { exc: [], played: 0, bad: [] };
      A.init(); await sleep(400); out.ready = A.ready();
      const t = fn => { try { fn(); } catch (e) { out.exc.push(String(e)); } };
      A.music.start('calm', 7); await sleep(300);
      const s0 = A._stats.ms, c0 = A._graph() && A._graph().ctx.currentTime;
      for (const m of A.moods) { t(() => A.music.setMood(m)); await sleep(350); }
      for (const c of [{ opp: true }, { hi: true }, { opp: true, hi: true }, null]) { t(() => A.music.setContext(c)); await sleep(250); }
      t(() => A.music.setMood('combat'));
      let i = 0; for (const n of A.names) { t(() => { if (A.play(n, { intensity: (i % 5) / 4, domain: A.domains[i % 6], pan: ((i % 7) - 3) / 3, pan1: 0.5 })) out.played++; }); i++; await sleep(140); }
      for (const a of ['click', 'ui_click', 'draw_card', 'roll', 'win']) t(() => A.play(a));
      for (const th of A.themes) { t(() => A.ambience(th)); await sleep(120); }
      t(() => A.ambience(null)); t(() => A.setVolume({ master: 1, music: 1, sfx: 1, ambience: 1 })); await sleep(300);
      t(() => A.setVolume({ master: 0.5, music: 0.2 })); t(() => A.mute(true)); const mu = A.play('click'); t(() => A.mute(false)); out.mutedBlocks = mu === false;
      await sleep(1500);
      const G = A._graph(); out.cpuMsPerSec = (A._stats.ms - s0) / Math.max(0.5, G.ctx.currentTime - c0);
      const gains = [G.master.gain.value, G.duck.gain.value, G.cat.sfx.bus.gain.value, G.cat.music.bus.gain.value, G.cat.ambience.bus.gain.value, ...Object.values(A.music.layers || {})];
      out.bad = gains.filter(v => !isFinite(v)); out.layers = A.music.layers; out.active = A._active(); out.names = A.names.length;
      A.music.stop(); return out;
    });
    ok(live.exc.length === 0, 'no exceptions via API', live.exc); ok(live.ready, 'AudioContext running after gesture'); ok(live.played > live.names * 0.4, 'SFX played (' + live.played + '/' + live.names + ')');
    console.log('  voices (sfx/background): ' + JSON.stringify(live.active) + ', layers ' + JSON.stringify(live.layers)); ok(live.bad.length === 0, 'no NaN/Infinity gains'); ok(live.mutedBlocks, 'mute blocks SFX');
    ok(live.cpuMsPerSec < 35, 'scheduler CPU ' + live.cpuMsPerSec.toFixed(2) + ' ms per second of audio (combat+all layers)', live.cpuMsPerSec);
    // 2) Offline-Rendering: Pegel, NaN, Renderzeit
    const off = await page.evaluate(async () => {
      const A = RB.Audio, res = { music: {}, sfx: {} };
      const meas = o => { let pk = 0, s = 0, n = 0, nan = 0; for (const ch of [o.L, o.R]) for (let i = 0; i < ch.length; i++) { const v = ch[i]; if (v !== v || !isFinite(v)) { nan++; continue; } const a = Math.abs(v); if (a > pk) pk = a; s += v * v; n++; } return { peak: +(20 * Math.log10(pk || 1e-9)).toFixed(1), rms: +(10 * Math.log10(s / n + 1e-12)).toFixed(1), nan }; };
      const T = 10;
      for (const m of A.moods) res.music[m] = meas(await A._render.music(m, T, 3));
      for (const [k, c] of [['calm+opp', { opp: true }], ['calm+hi', { hi: true }]]) { const o = await A._render.music('calm', T, 3, false, c); res.music[k] = meas(o); }
      for (const n of A.names) res.sfx[n] = meas(await A._render.sfx(n, { intensity: 0.8, domain: 'Fury' }, 3.5));
      return res;
    });
    const all = Object.assign({}, off.music, off.sfx), worst = Object.entries(all).sort((a, b) => b[1].peak - a[1].peak)[0];
    ok(Object.values(all).every(v => v.nan === 0), 'no NaN samples in renders');
    ok(worst[1].peak < 0, 'all peaks < 0 dBFS (max ' + worst[1].peak + ' dBFS: ' + worst[0] + ')');
    const mus = Object.entries(off.music).map(([k, v]) => k + ' ' + v.peak + '/' + v.rms).join(', '); console.log('  music peak/rms dBFS: ' + mus);
    const sf = Object.values(off.sfx).map(v => v.peak), mid = sf.slice().sort((a, b) => a - b)[Math.floor(sf.length / 2)]; console.log('  sfx peak dBFS: min ' + Math.min(...sf) + ', median ' + mid + ', max ' + Math.max(...sf));
    // Renderkosten (frische Seite ohne Spiel/3D, bestes von 2 Laeufen): Stellvertreter fuer die Audio-Thread-Last
    await page.close(); const pg2 = await (await browser.newContext()).newPage(); await pg2.goto(L.HTML); await L.sleep(1200);
    const cost = await pg2.evaluate(async () => { const o = {}; for (const m of ['calm', 'combat']) { let b = 1e9; for (let i = 0; i < 3; i++) { const t0 = performance.now(); await RB.Audio._render.music(m, 8, 3); b = Math.min(b, (performance.now() - t0) / 8000); } o[m] = +b.toFixed(2); } return o; });
    console.log('  offline render cost (x realtime): ' + JSON.stringify(cost)); ok(Math.max(cost.calm, cost.combat) < 1.5, 'render cost < 1.5x realtime', cost);
    ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  } catch (e) { fails++; console.log('  FAIL exception', e.message); }
  await browser.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
