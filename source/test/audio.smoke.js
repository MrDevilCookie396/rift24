// Audio smoke test: node test/audio.smoke.js
// Starts a game, drives every effect / music state through the API (real AudioContext) and renders offline:
// assets decode, loops switch with intensity, volumes and mute work, no NaN, peaks <= -1 dBFS, render cost.
const L = require('./shots-lib'), fs = require('fs'), path = require('path');
let fails = 0; const ok = (c, m, x) => { if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  try {
    const st = await L.startAIGame(page, 'lux'); ok(!!st, 'game started');
    await page.mouse.click(700, 450); await L.sleep(300);
    const stats = () => page.evaluate(() => ({ s: RB.Audio.music.stats, mood: RB.Audio.music.mood, layers: RB.Audio.music.layers, sec: RB.Audio.music.section, state: RB.Audio._graph() && RB.Audio._graph().ctx.state }));
    const waitFor = async (sec, ms) => { let a; for (let i = 0; i < (ms || 15000) / 250; i++) { a = await stats(); if (a.sec === sec) break; await L.sleep(250); } return a; };
    const dec = await page.evaluate(async () => { const r = await RB.Audio._load(); r.want = Object.keys(RB.AudioAssets.sfx).length; r.music = []; for (const k of Object.keys(RB.AudioAssets.music)) { const b = await RB.Audio._loadMusic(k); r.music.push([k, b ? +(b.duration - RB.AudioAssets.music[k].len - 2 * RB.AudioAssets.music[k].pad).toFixed(3) : null]); } return r; });
    ok(dec.sfx === dec.want && dec.errors === 0, 'all ' + dec.want + ' effect sets decode', dec);
    ok(dec.music.length === 18 && dec.music.every(m => m[1] !== null && Math.abs(m[1]) < 0.05), 'all music files decode with the expected length', dec.music);
    let a = await waitFor('calm'); ok(a.state === 'running' && a.sec === 'calm', 'calm loop plays after the first gesture', a);
    // the running session soon overwrites the simulated view again, so read the mood in the same task
    const mood = await page.evaluate(() => { const U = RB.UI, v = JSON.parse(JSON.stringify(U._S.view)); v.showdown = { bf: v.battlefields[0].id, combat: true, focus: v.me, attacker: v.me }; U._applyView(v, false); return RB.Audio.music.mood; }); ok(mood === 'combat', 'combat showdown raises intensity', mood); await L.sleep(5000);   // let the session restore the real view first
    for (const [m, ctx, want] of [['combat', null, 'combat'], ['tension', null, 'tension'], ['combat', { hi: true }, 'stakes'], ['calm', { hi: true }, 'stakes'], ['lobby', null, 'menu'], ['calm', { opp: true }, 'calm'], ['victory', null, 'victory'], ['defeat', null, 'defeat']]) {
      const got = await page.evaluate(async q => { const A = RB.Audio; A.music.setContext(q[1] || { opp: false, hi: false }); A.music.setMood(q[0]); for (let i = 0; i < 60 && A.music.section !== q[2]; i++) await new Promise(r => setTimeout(r, 250)); return A.music.section; }, [m, ctx, want]);
      ok(got === want, 'mood ' + m + ' ' + JSON.stringify(ctx) + ' -> ' + want, got);
    }
    // variants, biomes, stingers (live context)
    const v = await page.evaluate(async () => {
      const A = RB.Audio, M = A.music, sleep = ms => new Promise(r => setTimeout(r, ms)), out = { layers: {}, biomes: {}, sting: [] };
      const until = async (f, ms) => { for (let i = 0; i < (ms || 12000) / 100 && !f(); i++) await sleep(100); return f(); };
      for (const [layer, mood, hi] of [['calm', 'calm'], ['tension', 'tension'], ['combat', 'combat'], ['stakes', 'combat', true], ['menu', 'lobby']]) {
        A.setBiome(null); M.setContext({ opp: false, hi: !!hi }); M.setMood(mood); const pool = M.pools[layer]; await until(() => M.section === layer && pool.includes(M.variant) && M.stats.history.slice(-1)[0] === M.variant);
        await sleep(600); const seen = [M.variant];
        for (let n = 0; n < 5; n++) { const was = M.variant; await until(() => M.variant !== was || (M.rotate(), false), 20000); seen.push(M.variant); }
        out.layers[layer] = seen;
      }
      M.setContext({ opp: false, hi: false }); M.setMood('calm'); await until(() => M.section === 'calm');
      for (const b of ['highland', 'cliffs', 'valley']) { A.setBiome(b); await until(() => M.variant === 'calm_' + b); out.biomes[b] = M.variant; await sleep(3500); }
      const was = M.variant; await until(() => M.rotate(), 6000); await until(() => M.variant !== was); out.biomes.after = M.variant;
      A.setBiome(null); await sleep(3500); out.biomes.classic = M.variant;
      for (const n of ['turn', 'turnopp', 'showdown', 'conquer', 'hold', 'bighit', 'draw']) out.sting.push([n, M.stinger(n)]);
      await sleep(5200); const k = M.stats.stingers.length; A.play('showdown'); A.play('damage', { intensity: 0.9 }); A.play('draw'); out.hooked = M.stats.stingers.slice(k);
      out.breaths = M.stats.breaths; out.errors = M.stats.errors; M.setContext(null); return out;
    });
    for (const [k, seen] of Object.entries(v.layers)) ok(seen.every((n, i) => !i || n !== seen[i - 1]) && new Set(seen).size >= 2, k + ' variants rotate without back-to-back repeats: ' + seen.join(' > '), seen);
    ok(v.biomes.highland === 'calm_highland' && v.biomes.cliffs === 'calm_cliffs' && v.biomes.valley === 'calm_valley', 'setBiome switches the calm flavour', v.biomes);
    ok(v.biomes.after !== 'calm_valley' && !/_/.test(v.biomes.classic), 'biome alternates with the neutral pool; Classic uses the default', v.biomes);
    ok(v.sting.every(s => s[1]), 'all stingers play', v.sting); ok(['showdown', 'bighit', 'draw'].every(n => v.hooked.includes(n)), 'game sounds trigger their musical cues', v.hooked);
    ok(v.breaths > 0 && v.errors === 0, 'breathing rests happen (' + v.breaths + ')', v);
    const hi = await page.evaluate(() => { const A = RB.Audio, S = RB.UI._S, old = S.view, out = {}, at = (n, goal, p) => { S.view = { me: 0, active: 0, winScore: goal, phase: 'main', players: Array.from({ length: n }, (_, i) => ({ points: i ? 0 : p })) }; A.music.setContext(null); return A.music.stats.ctx.hi; };
      A.music.setMood('calm'); out.duel = [at(2, 8, 5), at(2, 8, 6)]; out.team = [at(4, 11, 8), at(4, 11, 9)]; S.view = old; A.music.setContext(null); return out; });
    ok(!hi.duel[0] && hi.duel[1], 'high stakes from 6 of 8', hi.duel); ok(!hi.team[0] && hi.team[1], '2v2: high stakes from 9 of 11', hi.team);
    const vol = await page.evaluate(async () => { const A = RB.Audio, G = A._graph(), w = () => new Promise(r => setTimeout(r, 600)), o = {};
      A.setVolume({ music: 0, sfx: 1 }); A.play('click'); await w(); o.m = G.cat.music.bus.gain.value; o.s = G.cat.sfx.bus.gain.value; A.setVolume({ music: 0.3, sfx: 0 }); A.play('impact'); await w(); o.m2 = G.cat.music.bus.gain.value; o.s2 = G.cat.sfx.bus.gain.value; A.setVolume({ sfx: 1 });
      A.mute(true); await w(); o.master = G.master.gain.value; o.state = G.ctx.state; o.blocked = A.play('click') === false; A.mute(false); await w(); o.state2 = G.ctx.state; return o; });
    ok(vol.m < 0.01 && vol.s > 0.9 && vol.m2 > 0.1 && vol.s2 < 0.01, 'music and effect volume are independent', vol); ok(vol.blocked && vol.state === 'suspended' && vol.state2 === 'running', 'mute silences and suspends, unmute resumes', vol);
    const live = await page.evaluate(async () => {
      const A = RB.Audio, sleep = ms => new Promise(r => setTimeout(r, ms)), out = { exc: [], played: 0 };
      const t = fn => { try { fn(); } catch (e) { out.exc.push(String(e)); } };
      A.music.start('calm'); let i = 0; for (const n of A.names) { t(() => { if (A.play(n, { intensity: (i % 5) / 4, domain: A.domains[i % 6], pan: ((i % 7) - 3) / 3, pan1: 0.5 })) out.played++; }); i++; await sleep(120); }
      for (const x of ['click', 'ui_click', 'draw_card', 'roll', 'cardplay', 'hit']) t(() => A.play(x));
      for (const th of A.themes) { t(() => A.ambience(th)); await sleep(80); } t(() => A.ambience(null));
      out.stats = A.music.stats; out.names = A.names.length; A.music.stop(); return out;
    });
    ok(live.exc.length === 0, 'no exceptions via API', live.exc); ok(live.played > live.names * 0.7, 'effects played (' + live.played + '/' + live.names + ')', live.played); ok(live.stats.errors === 0, 'no decode errors', live.stats);
    // offline renders: levels, NaN
    await page.close(); const pg2 = await (await browser.newContext()).newPage(); pg2.on('pageerror', e => errors.push(e.message)); await pg2.goto(L.HTML); await L.sleep(1200);
    const off = await pg2.evaluate(async () => {
      const A = RB.Audio, res = { music: {}, sfx: {}, cost: 0 };
      const meas = o => { let pk = 0, s = 0, n = 0, nan = 0; for (const ch of [o.L, o.R]) for (let i = 0; i < ch.length; i++) { const v = ch[i]; if (!isFinite(v)) { nan++; continue; } pk = Math.max(pk, Math.abs(v)); s += v * v; n++; } return { peak: +(20 * Math.log10(pk || 1e-9)).toFixed(1), rms: +(10 * Math.log10(s / n + 1e-12)).toFixed(1), nan }; };
      for (const m of ['lobby', 'calm', 'tension', 'combat', 'climax', 'victory', 'defeat']) res.music[m] = meas(await A._render.music(m, 10));
      for (const n of A.names) res.sfx[n] = meas(await A._render.sfx(n, { intensity: 0.8, domain: 'Fury' }, 3.5));
      A.setVolume({ master: 1, music: 1, sfx: 1 }); res.music.loud = meas(await A._render.music('combat', 10));
      await A._loadMusic('combat'); const t0 = performance.now(); await A._render.music('combat', 30); res.cost = +((performance.now() - t0) / 30).toFixed(2);
      return res;
    });
    const all = Object.assign({}, off.music, off.sfx), worst = Object.entries(all).sort((a, b) => b[1].peak - a[1].peak)[0];
    ok(Object.values(all).every(v => v.nan === 0), 'no NaN samples in renders');
    ok(Object.values(all).every(v => v.peak > -60), 'nothing renders silent', Object.entries(all).filter(v => v[1].peak <= -60).map(v => v[0]));
    ok(worst[1].peak <= -1, 'all peaks <= -1 dBFS (max ' + worst[1].peak + ' dBFS: ' + worst[0] + ')', worst);
    console.log('  music peak/rms dBFS at default volume: ' + Object.entries(off.music).map(([k, v]) => k + ' ' + v.peak + '/' + v.rms).join(', '));
    const sf = Object.entries(off.sfx).filter(e => !/critter|toy/.test(e[0])).map(e => e[1].peak).sort((a, b) => a - b); console.log('  effect peak dBFS: min ' + sf[0] + ', median ' + sf[sf.length >> 1] + ', max ' + sf[sf.length - 1]);
    console.log('  offline render cost of the combat loop through the game graph: ' + off.cost + ' ms per second of audio'); ok(off.cost < 100, 'render cost', off.cost);
    ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  } catch (e) { fails++; console.log('  FAIL exception', e.message); }
  await browser.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
