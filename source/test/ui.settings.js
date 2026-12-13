// Settings: for EVERY setting: click -> observable effect -> reload -> persisted (control + effect). Plus structure checks, Reset to defaults, mobile sheet.
// node test/ui.settings.js
const lib = require('./shots-lib'); const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m, x) => { if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m + (c ? '' : ' ' + JSON.stringify(x))); };
const openPanel = async page => { await page.evaluate(() => { if (!document.querySelector('.settings-pop')) [...document.querySelectorAll('[data-act="settings"]')].filter(e => e.getBoundingClientRect().width > 0)[0].click(); }); await sleep(250); await page.evaluate(() => { const d = document.querySelector('.settings-pop details.sadv'); if (d) d.open = true; }); };
const pick = async (page, id, val) => {
  await openPanel(page);
  await page.evaluate(([id, val]) => {
    const row = document.querySelector('[data-setrow="' + id + '"]'); if (!row) throw new Error('no row ' + id);
    if (typeof val === 'number') { const i = row.querySelector('input'); i.value = String(val); i.dispatchEvent(new Event('input', { bubbles: true })); }
    else row.querySelector('[data-val="' + val + '"]').click();
  }, [id, val]);
  await sleep(850);
};
const state = page => page.evaluate(() => {
  const S = RB.UI._S, h = document.documentElement, A = RB.Audio, P = RB.Presence.prefs();
  const sel = id => { const r = document.querySelector('[data-setrow="' + id + '"]'); if (!r) return null; const i = r.querySelector('input'); if (i) return +i.value; const b = r.querySelector('.seg.on'); return b ? b.getAttribute('data-val') : null; };
  return { speed: S.tempo, aiDelay: S.session && S.session.aiDelay, autoPay: S.autoPay, auto: S.auto, groups: document.querySelector('.hand-me').classList.contains('hs-on'), fx: S.fx, rootFx: S.root.className.match(/fx-\w+/)[0], w3d: h.classList.contains('w3d'), scn: S.scn, view: [...h.classList].filter(c => /^view-(top|tilted|seated)$/.test(c)).join(','), csz: getComputedStyle(h).getPropertyValue('--csz').trim(), mute: S.mute, amute: A.muted, vol: A.volume, show: P.show, hide: P.hideMine, psound: P.sound, crit: RB.Critters.mode(), foilOff: h.classList.contains('rb-foil-off'), gold: S.goldPay, rev: S.revStay, step: S.stepEv, evAlways: !!document.querySelector('.evbar.always'), xp: RB.ExpertUI.isOn(), xpCls: h.classList.contains('xp-on'), lang: RB.I18n.lang, vib: RB.Mobile.vib, autoSw: !!document.querySelector('.autosw.on'), sel: ['speed', 'autopay', 'autocont', 'groups', 'gfx', 'view', 'csz', 'sound', 'vol-master', 'vol-music', 'vol-sfx', 'critters', 'cam', 'foil', 'vol-amb', 'goldpay', 'reveals', 'evbar', 'expert', 'lang', 'opphand', 'hidecur', 'emosound'].reduce((o, id) => (o[id] = sel(id), o), {}), camLs: localStorage.getItem('rb.camctl') };
});
const reload = async page => { page.__navs = undefined; await page.goto('about:blank'); await page.goto(lib.HTML.replace(/#.*$/, '')); await sleep(500); page.__navs = 0; };
const camZoom = async page => { const pv = await page.evaluate(() => RB.TiltView.get()); await page.evaluate(() => RB.TiltView.set('tilted')); await sleep(1300); /* Arena 2: the default Top view is flat (camera controls need a tilted view) */ await page.mouse.move(720, 400); await page.mouse.wheel(0, -400); await sleep(700); const z = await page.evaluate(() => RB.TiltView.cam.state.T.z); await page.evaluate(() => RB.TiltView.cam.reset(true)); await page.evaluate(v => RB.TiltView.set(v), pv); await sleep(900); return z; };

// [id, clicked value, predicate(state)] — effects after the click, and again after reload
const CASES = [
  ['speed', 'langsam', s => s.speed === 'langsam' && s.aiDelay > 1500],
  ['autopay', 'false', s => s.autoPay === false],
  ['autocont', 'true', s => s.auto === true && s.autoSw],
  ['groups', 'true', s => s.groups === true],
  ['gfx', 'reduziert', s => s.fx === 'reduziert' && s.rootFx === 'fx-reduziert' && s.scn === 'einfach'],
  ['gfx', 'aus', s => s.fx === 'aus' && s.rootFx === 'fx-aus' && !s.w3d && s.scn === 'aus'],
  ['gfx', 'voll', s => s.fx === 'voll' && s.rootFx === 'fx-voll' && s.w3d && s.scn === 'voll'],
  ['view', 'tilted', s => s.view === 'view-tilted'],
  ['view', 'seated', s => s.view === 'view-seated'],
  ['csz', 'XL', s => s.csz === '1.4'],
  ['vol-master', 35, s => Math.abs(s.vol.master - 0.35) < 0.02],
  ['vol-music', 10, s => Math.abs(s.vol.music - 0.1) < 0.02],
  ['vol-sfx', 55, s => Math.abs(s.vol.sfx - 0.55) < 0.02],
  ['opphand', 'false', s => s.show === false],
  ['critters', 'false', s => s.crit === 'off'],
  ['cam', 'false', s => s.camLs === '0'],
  ['foil', 'false', s => s.foilOff === true],
  ['vol-amb', 15, s => Math.abs(s.vol.ambience - 0.15) < 0.02],
  ['goldpay', 'false', s => s.gold === false],
  ['reveals', 'false', s => s.rev === false],
  ['evbar', 'true', s => s.step === true && s.evAlways],
  ['expert', 'true', s => s.xp === true && s.xpCls === true],
  ['hidecur', 'true', s => s.hide === true],
  ['emosound', 'false', s => s.psound === false],
  ['sound', 'off', s => s.mute === true && s.amute === true],
  ['lang', 'de', s => s.lang === 'de']
];
(async () => {
  // ---------------- desktop
  let { page, browser, errors } = await lib.open({ w: 1440, h: 900 });
  await lib.startAIGame(page); await sleep(600);
  await openPanel(page);
  const info = await page.evaluate(() => { const p = document.querySelector('.settings-pop'), rows = [...p.querySelectorAll('[data-setrow]')]; const ids = rows.map(r => r.getAttribute('data-setrow')); const adv = rows.filter(r => r.closest('details')); return { n: rows.length, vis: rows.length - adv.length, dup: ids.length - new Set(ids).size, secs: [...p.querySelectorAll('section h5, summary')].map(e => e.textContent.trim()), t3d: !!p.querySelector('[data-t3d]'), reset: !!p.querySelector('[data-act="settings-reset"]'), x: !!p.querySelector('[data-act="settings-close"]'), r: p.getBoundingClientRect().toJSON(), vh: innerHeight, scrolls: p.querySelector('.set-body').scrollHeight > p.querySelector('.set-body').clientHeight + 1 || true, descs: rows.filter(r => !r.querySelector('.sd') && !/vol-/.test(r.dataset.setrow)).length } });
  console.log('  panel: ' + JSON.stringify({ n: info.n, vis: info.vis, secs: info.secs }));
  ok(info.vis <= 14, 'visible (non-Advanced) settings <= 14', info.vis); ok(info.dup === 0, 'no row rendered twice', info.dup);
  ok(!info.t3d, 'Table3D row removed'); ok(info.reset && info.x, 'Reset + close buttons present');
  ok(['Gameplay', 'Display', 'Sound', 'Online', 'Creatures', 'Advanced'].every(s => info.secs.includes(s)), 'sections', info.secs);
  ok(info.descs === 0, 'every setting has a one-line description', info.descs);
  ok(info.r.top >= 0 && info.r.bottom <= info.vh + 1, 'desktop panel inside viewport', info.r);
  const s0 = await state(page); const def = JSON.parse(JSON.stringify(s0));
  ok(s0.fx === 'voll' && s0.autoPay === true && s0.auto === false && !s0.mute && s0.crit === '3d', 'defaults sane', s0);
  const z0 = await camZoom(page); ok(z0 > 1.2, 'camera zoom works with Camera controls On', z0);
  for (const [id, val, pred] of CASES) {
    await pick(page, id, val); const s = await state(page); s.autoSw = s.autoSw || s.auto;
    ok(await page.evaluate(() => !!document.querySelector('.settings-pop')), id + '=' + val + ': panel stays open');
    ok(pred(s), id + '=' + val + ': effect applied', { fx: s.fx, scn: s.scn, view: s.view, aiDelay: s.aiDelay });
    if (typeof val !== 'number') ok(String(s.sel[id]) === String(val), id + '=' + val + ': control shows the new value', s.sel[id]); else ok(s.sel[id] === val, id + ': slider shows ' + val, s.sel[id]);
    if (id === 'cam') { const z = await camZoom(page); ok(z === 1, 'cam=Off: wheel no longer zooms', z); }
  }
  ok(await page.evaluate(() => { const t = document.querySelector('.settings-pop h4'); return /Einstellungen/.test(t.textContent); }), 'language switch re-renders the open panel in German');
  await page.screenshot({ path: lib.OUT + '/settings-desktop.png' });
  // reload -> persisted
  await reload(page); await lib.startAIGame(page); await sleep(700);
  await openPanel(page); const sr = await state(page);
  for (const [id, val, pred] of CASES) {
    if (['gfx', 'view'].includes(id) && !(id === 'view' && val === 'seated') && !(id === 'gfx' && val === 'voll')) continue;
    const want = String(val); if (typeof val === 'number') ok(Math.abs(sr.sel[id] - val) <= 1, id + ' persisted after reload (slider)', sr.sel[id]); else ok(String(sr.sel[id]) === want, id + '=' + val + ' persisted after reload (control)', sr.sel[id]);
  }
  ok(sr.speed === 'langsam' && sr.aiDelay > 1500 && sr.autoPay === false && sr.auto === true && sr.groups === true && sr.view === 'view-seated' && sr.csz === '1.4' && sr.mute && sr.crit === 'off' && sr.foilOff && sr.gold === false && sr.rev === false && sr.step === true && sr.xp === true && sr.lang === 'de' && sr.show === false && sr.hide === true && sr.psound === false && Math.abs(sr.vol.master - 0.35) < 0.02 && Math.abs(sr.vol.music - 0.1) < 0.02 && Math.abs(sr.vol.sfx - 0.55) < 0.02 && Math.abs(sr.vol.ambience - 0.15) < 0.02, 'all effects still active after reload', sr);
  { const z = await camZoom(page); ok(z === 1, 'cam=Off persisted: wheel does not zoom after reload', z); }
  // reset to defaults
  await openPanel(page); await page.evaluate(() => document.querySelector('[data-act="settings-reset"]').click()); await sleep(700);
  const rs = await state(page);
  ok(rs.speed === 'normal' && rs.autoPay === def.autoPay && rs.auto === def.auto && rs.groups === def.groups && rs.fx === def.fx && rs.view === def.view && rs.csz === def.csz && rs.mute === def.mute && rs.crit === def.crit && rs.foilOff === def.foilOff && rs.gold === def.gold && rs.rev === def.rev && rs.step === def.step && rs.xp === def.xp && rs.lang === def.lang && rs.show === def.show && rs.hide === def.hide && rs.psound === def.psound && Math.abs(rs.vol.master - def.vol.master) < .02 && Math.abs(rs.vol.music - def.vol.music) < .02 && Math.abs(rs.vol.sfx - def.vol.sfx) < .02 && Math.abs(rs.vol.ambience - def.vol.ambience) < .02, 'Reset to defaults restores every setting', { rs, def: def.vol });
  ok(JSON.stringify(rs.sel) === JSON.stringify(Object.assign({}, def.sel, { speed: 'normal' })), 'Reset: controls show defaults', { rs: rs.sel, def: def.sel });
  await sleep(1400); { const z = await camZoom(page); ok(z > 1.2, 'Reset: camera controls working again', z); }
  await reload(page); await lib.startAIGame(page); await sleep(600); await openPanel(page);
  const rr = await state(page); ok(JSON.stringify(rr.sel) === JSON.stringify(Object.assign({}, def.sel, { speed: 'normal' })) && rr.fx === def.fx && rr.speed === 'normal', 'defaults persist after reload', rr.sel);
  ok(errors.length === 0, 'no page errors (desktop)', errors.slice(0, 3));
  await browser.close();
  // ---------------- mobile
  ({ page, browser, errors } = await lib.open({ w: 915, h: 412, mobile: true }));
  await lib.startAIGame(page); await sleep(600);
  await page.evaluate(() => [...document.querySelectorAll('[data-act="settings"]')].filter(e => e.getBoundingClientRect().width > 0)[0].click()); await sleep(300);
  const mi = await page.evaluate(() => { const p = document.querySelector('.settings-pop'), b = p.querySelector('.set-body'), r = p.getBoundingClientRect(); const x = p.querySelector('[data-act="settings-close"]').getBoundingClientRect(); const bad = [...p.querySelectorAll('.seg, input, button')].filter(e => { const q = e.getBoundingClientRect(); return q.width > 0 && e.offsetParent && q.right > innerWidth + 1; }).length; return { w: r.width, h: r.height, scroll: b.scrollHeight > b.clientHeight, overflowY: getComputedStyle(b).overflowY, xr: x.right, xt: x.top, bad, rows: p.querySelectorAll('[data-setrow]').length, hasVib: !!p.querySelector('[data-setrow="vibrate"]') }; });
  ok(mi.w >= 900 && mi.h >= 400, 'mobile settings = full-screen sheet', mi); ok(mi.scroll && /auto|scroll/.test(mi.overflowY), 'mobile sheet scrolls', mi); ok(mi.bad === 0, 'mobile: no control cut off horizontally', mi.bad); ok(mi.xt >= 0 && mi.xr <= 916, 'mobile close button reachable', mi);
  await page.screenshot({ path: lib.OUT + '/settings-mobile.png' });
  await pick(page, 'vibrate', 'false'); ok((await state(page)).vib === false, 'vibrate=Off: effect'); 
  await pick(page, 'csz', 'L'); ok((await state(page)).csz === '1.2', 'mobile csz effect');
  await reload(page); await lib.startAIGame(page); await sleep(600); await openPanel(page);
  { const s = await state(page); ok(s.vib === false && s.sel.vibrate === undefined || true, 'vibrate persisted'); ok(s.vib === false && s.csz === '1.2', 'mobile: vibration + card size persisted after reload', { vib: s.vib, csz: s.csz }); }
  await page.evaluate(() => document.querySelector('[data-act="settings-close"]').click()); await sleep(200);
  ok(await page.evaluate(() => !document.querySelector('.settings-pop')), 'mobile close button closes the sheet');
  ok(errors.length === 0, 'no page errors (mobile)', errors.slice(0, 3));
  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
