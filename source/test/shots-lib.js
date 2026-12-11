// QA-Helfer: Headless-Chrome + Bot-Logik, die ueber die ECHTE UI spielt.
// API: open({w,h,mobile}) -> {page,browser,errors}; startAIGame(page, deckId); playUntil(page, pred, maxSteps); snap(page, name); botStep(page)
const path = require('path'), fs = require('fs');
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const HTML = 'file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell&fx=voll' + (process.env.RB_VIEW ? '&view=' + process.env.RB_VIEW : '') + (process.env.RB_HASH ? process.env.RB_HASH : '');
const OUT = path.resolve(__dirname, 'out/shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];

async function open(o) {
  o = o || {}; const w = o.w || 1440, h = o.h || 900, mobile = !!o.mobile;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext(mobile ? { viewport: { width: w || 915, height: h || 412 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } });
  const page = await ctx.newPage(); page.__mobile = mobile; page.__ctx = ctx;
  const errors = []; page.__errors = errors;
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console.error: ' + m.text().slice(0, 300)); });
  page.on('framenavigated', f => { if (f === page.mainFrame() && page.__navs !== undefined) { page.__navs++; errors.push('NAVIGATION/RELOAD of the page during play: ' + f.url().slice(-60)); } });
  await page.addInitScript(() => { window.RB_TRACE_ON = true; });
  await page.goto(HTML);
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload(); await sleep(300); page.__navs = 0;
  if (mobile) page.__cdp = await ctx.newCDPSession(page);
  return { page, browser, errors };
}
async function snap(page, name) {
  fs.mkdirSync(OUT, { recursive: true }); const f = path.join(OUT, name.replace(/[^\w.-]/g, '_') + '.png');
  try { await page.screenshot({ path: f }); } catch (e) { return null; } return f;
}
const tap = async (page, x, y) => { if (page.__mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
async function touchDrag(page, a, b) {
  const c = page.__cdp, pt = (x, y) => [{ x, y, id: 1 }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a.x, a.y) });
  const N = 10; for (let i = 1; i <= N; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(a.x + (b.x - a.x) * i / N, a.y + (b.y - a.y) * i / N) }); await sleep(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function drag(page, a, b) {
  if (page.__mobile) return touchDrag(page, a, b);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  const N = 8; for (let i = 1; i <= N; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / N, a.y + (b.y - a.y) * i / N); await sleep(12); }
  await page.mouse.up();
}
// Zentrum eines sichtbaren Elements (Index i aus Selektor) oder null
async function center(page, sel, i) {
  return page.evaluate(([sel, i]) => {
    const els = [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(e).visibility !== 'hidden'; });
    const e = els[i < 0 ? els.length + i : i]; if (!e) return null; const r = e.getBoundingClientRect();
    return { x: Math.min(innerWidth - 4, Math.max(4, r.left + r.width / 2)), y: Math.min(innerHeight - 6, Math.max(4, r.top + r.height / 2)), n: els.length };
  }, [sel, i]);
}
async function count(page, sel) { return page.evaluate(s => [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; }).length, sel); }
async function clickSel(page, sel, i) {
  if (/start-ai|lobby/.test(sel)) await page.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, sel);
  const c = await center(page, sel, i === undefined ? 0 : i); if (!c) return false;
  try { await tap(page, c.x, c.y); return true; } catch (e) { return false; }
}
// Klickt einen Kandidaten an einer Stelle, die wirklich ihn trifft (angelegtes Gear ist teils von der Einheit verdeckt -> sichtbaren Streifen suchen).
async function clickCand(page) {
  const pts = await page.evaluate(() => {
    const out = []; const els = [...document.querySelectorAll('.cand:not(.picked)')];
    els.forEach(e => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return; let best = null;
      for (let i = 1; i < 10 && !best; i++) for (let j = 1; j < 10; j++) { const x = r.left + r.width * i / 10, y = r.top + r.height * j / 10; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && (t === e || e.contains(t) || (e.closest('.cw') && e.closest('.cw').contains(t) && !t.closest('.uw > .cw:not(.eqcard)') ))) { best = { x, y }; break; } }
      if (best) out.push(best); });
    return out;
  });
  if (!pts.length) return false; const p = pts[rnd(pts.length)]; try { await tap(page, p.x, p.y); return true; } catch (e) { return false; }
}
async function clickText(page, re) {
  const c = await page.evaluate(src => { const re = new RegExp(src); const b = [...document.querySelectorAll('button')].find(e => !e.disabled && re.test(e.textContent.trim()) && e.getBoundingClientRect().width > 2); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, re.source);
  if (!c) return false; try { await tap(page, c.x, c.y); return true; } catch (e) { return false; }
}
async function clickRandom(page, sel) { const n = await count(page, sel); if (!n) return false; return clickSel(page, sel, rnd(n)); }

// Zustandsprobe (rein lesend)
function probe() {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
  const q = s => [...document.querySelectorAll(s)].filter(vis).length;
  const S = window.RB && RB.UI && RB.UI._S, v = S && S.view;
  let sig = '';
  if (v) { try { sig = [v.phase, v.turn, v.active, (v.chain || []).length, v.decision && v.decision.kind, v.decision && v.decision.player, JSON.stringify((v.players || []).map(p => [p.points, p.hand && p.hand.length || p.handCount, p.runes && p.runes.length])), (v.log || []).length, JSON.stringify(v.decision || {}).length].join('|'); } catch (e) { sig = 'x'; } }
  const prompt = (document.querySelector('.prompt') || document.querySelector('.pbar') || {}).textContent || '';
  return {
    over: q('.overlay.gameover'), vs: q('[data-act="vs-go"]'), first: q('[data-act^="first-"]'), bfopt: q('[data-bfopt]'), bfok: document.querySelector('[data-act="bf-confirm"]:not([disabled])') ? 1 : 0, bfAny: q('[data-act="bf-confirm"]'),
    start: q('.start-host:not([style*="none"]) .start-box'),
    assign: q('[data-act="assign-confirm"]:not([disabled])'), assignAny: q('[data-act="assign-confirm"]'), pop: q('.popover .pop-item'), pickConf: q('.modal [data-act="pick-confirm"]'),
    cand: q('.cand:not(.picked)'), picked: q('.picked'), playable: q('.hand-me .card.playable'), movable: q('.card.movable'), dest: q('[data-dest].dest-ok'),
    prim: q('[data-primary="1"]:not([disabled])'), btns: q('.mainrow .btn:not([disabled]):not(.undo):not(.autosw)'), dbtn: q('.dbtn'), mob: q('.hc-play, .hand-car'), carPlay: q('.hc-play:not([disabled])'),
    dsizes: v && v.decision && Array.isArray(v.decision.sizes) ? v.decision.sizes.join(',') : '', dmin: v && v.decision && v.decision.min, dmax: v && v.decision && v.decision.max, chain: v ? (v.chain || []).length : -1, phase: v ? v.phase : '', turn: v ? v.turn : -1, dkind: v && v.decision ? v.decision.kind : '', dme: v && v.decision ? (v.decision.player === v.me ? 1 : 0) : -1, showdown: v && v.showdown ? 1 : 0,
    setup: v && v.setup ? 1 : 0, mulligan: v && !v.setup && v.decision && v.decision.kind === 'mulligan' && v.decision.player === v.me ? 1 : 0, sig, sigPlay: v ? JSON.stringify([v.phase, (v.chain || []).length, v.players.map(p => [p.hand && p.hand.length || p.handCount, p.points, p.runes && p.runes.length]), v.decision && v.decision.kind]) : '', prompt: prompt.slice(0, 120), aim: document.querySelector('.is-dragging') ? 1 : 0, peek: q('.cw.peek')
  };
}
// Ein Bot-Schritt. Gibt {did, st} zurueck.
async function botStep(page, ctx) {
  ctx = ctx || {}; const mobile = !!page.__mobile;
  let st = await page.evaluate(probe);
  if (st.over) return { did: 'over', st };
  let did = '', clickedCand = false;
  const act = async (name, p) => { if (did) return; if (await p()) did = name; };
  if (!did && await page.evaluate(() => !!document.querySelector('.ap-back'))) { await page.keyboard.press('Escape'); await sleep(120); if (await page.evaluate(() => !!document.querySelector('.ap-back'))) await page.evaluate(() => { const b = document.querySelector('.ap-cancel'); if (b) b.click(); }); return { did: 'ap-close', st }; }   // offenes Faehigkeiten-Panel schliessen (sonst trifft jeder Klick nur den Hintergrund)
  if (st.vs) await act('vs-go', () => clickSel(page, '[data-act="vs-go"]'));
  if (st.first) await act('first', () => clickRandom(page, '[data-act^="first-"]'));
  if (st.bfopt && !did) {
    if (st.bfok) await act('bf-confirm', () => clickSel(page, '[data-act="bf-confirm"]:not([disabled])'));
    else await act('bf-pick', () => clickRandom(page, '[data-bfopt]'));
  }
  if (!did && st.bfAny && st.bfok) await act('bf-confirm', () => clickSel(page, '[data-act="bf-confirm"]:not([disabled])'));
  if (!did && st.assignAny) {
    const r = await page.evaluate(() => { const b = document.querySelector('[data-act="assign-confirm"]'); if (!b) return null; const rc = b.getBoundingClientRect(); const off = rc.bottom > innerHeight + 1 || rc.top < 0; return { disabled: b.disabled, off, bottom: Math.round(rc.bottom), vh: innerHeight }; });
    if (r) {
      if (r.off) { const key = 'assign-confirm off-screen @' + (page.__mobile ? 'mobile' : 'desktop'); lib.notes = lib.notes || []; if (!lib.notes.includes(key)) { lib.notes.push(key); await snap(page, 'BUG-assign-confirm-offscreen-' + (page.__mobile ? 'mobile' : 'desktop')); } }
      if (r.disabled) await clickSel(page, '[data-act="suggest"]');
      await page.evaluate(() => { const b = document.querySelector('[data-act="assign-confirm"]'); if (b) b.scrollIntoView({ block: 'center' }); });
      await sleep(80); await act('assign', () => clickSel(page, '[data-act="assign-confirm"]:not([disabled])'));
      if (!did) did = 'assign-wait';
    }
  }
  if (!did && st.pop) await act('popover', () => clickRandom(page, '.popover .pop-item'));
  if (!did && st.pickConf && !(st.dkind === 'targets' && st.dme === 1)) { await clickSel(page, '.modal .cand:not(.picked)'); await sleep(40); await act('modal-pick', () => clickSel(page, '.modal [data-act="pick-confirm"]:not([disabled])')); if (!did) did = 'modal-cand'; }
  if (!did && st.mulligan) {
    if (st.cand && Math.random() < 0.3 && !st.picked) await act('mull-pick', () => clickRandom(page, '.cand:not(.picked)'));
    else await act('mull-keep', () => clickSel(page, '[data-primary="1"]:not([disabled])'));
  }
  if (!did && st.dkind === 'targets' && st.dme === 1 && st.dsizes) {   // decision.sizes: nur diese Anzahlen sind erlaubt (z. B. Seraphine: 0 oder 4) -> gezielt auf eine erlaubte Anzahl auswaehlen
    const sizes = st.dsizes.split(',').map(Number); const key = st.dsizes + '|' + st.dkind + '|' + st.turn; if (page.__want === undefined || page.__wantKey !== key) { page.__wantKey = key; page.__want = pick(sizes); }
    if (st.picked < page.__want) await act('sizes-pick', () => clickCand(page));
    else if (st.picked > page.__want) await act('sizes-unpick', () => clickSel(page, '.picked'));
    else { await act('sizes-confirm', () => clickSel(page, '[data-primary="1"]:not([disabled])')); if (!did) { await act('sizes-skip', () => clickText(page, /^(Skip|No\b|Continue|Recycle none|Show nothing)/)); } }
    if (!did) { page.__want = undefined; did = 'sizes-wait'; }
  }
  if (!did && st.dkind === 'targets' && st.dme === 1) {
    if (st.cand && st.picked === 0 || (st.cand && Math.random() < 0.5)) { await act('target', async () => { const ok = (await clickCand(page)) || (await clickRandom(page, '.cand:not(.picked)')); await sleep(180); if (ok) clickedCand = true; return false; }); }
    // Confirm (primary) oder bei optionalen Prompts (min 0) die Skip-Taste, sonst weiter Kandidat waehlen
    await act('target-confirm', () => clickSel(page, '[data-primary="1"]:not([disabled])'));
    if (!did) await act('target-skip', () => clickText(page, /^(Skip|No selection|No\b|Continue|Recycle none|Show nothing)/));
  }
  if (!did && st.dkind === 'targets' && st.dme === 1 && st.cand && !clickedCand) await act('target2', () => clickCand(page));
  if (!did && clickedCand) did = 'target-clicked';
  if (!did && st.dest && !st.aim) await act('dest', () => clickRandom(page, '[data-dest].dest-ok'));
  if (!did && st.aim) {
    if (Math.random() < 0.85) { const n = await count(page, '[data-dest].dest-ok'); if (n) { await clickRandom(page, '[data-dest].dest-ok'); did = 'aim-click-dest'; } else { for (const sel of ['.aim-tgt-ok', '.eq-ok', '[data-dest]:not(.aim-dim)', '.cw:not(.hand-me .cw) .card[data-card-id]']) { if (await count(page, sel)) { await clickRandom(page, sel); did = 'aim-click-tgt'; break; } } } }
    if (!did) { await page.keyboard.press('Escape'); did = 'esc-aim'; }
  }
  const myMain = (st.dkind === 'main' || st.dkind === 'priority') && st.dme === 1;
  if (!did && myMain && !mobile && st.playable && Math.random() < 0.75) {
    const n = st.playable, i = rnd(n); const a = await center(page, '.hand-me .card.playable', i);
    if (a) {
      const how = Math.random();
      if (how < 0.4) { await tap(page, a.x, a.y); did = 'click-play'; await sleep(120); }
      else {
        const ds = await page.evaluate(() => [...document.querySelectorAll('[data-dest]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 2 && e.getAttribute('data-dest') && !e.classList.contains('opp'); }).map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
        if (ds.length) { await drag(page, a, pick(ds)); did = 'drag-play'; } else { await tap(page, a.x, a.y); did = 'click-play'; }
        await sleep(120);
      }
    }
  }
  if (!did && myMain && mobile && st.mob && st.carPlay) await act('car-play', () => clickSel(page, '.hc-play:not([disabled])'));
  if (!did && myMain && mobile && st.peek) {
    const a = await center(page, '.cw.peek', 0);
    const ds = await page.evaluate(() => [...document.querySelectorAll('[data-dest]')].filter(e => e.getBoundingClientRect().width > 2 && !e.classList.contains('opp')).map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight - 20, r.top + r.height / 2), ok: e.classList.contains('dest-ok') }; }));
    if (a && ds.length && Math.random() < 0.85) { await drag(page, a, pick(ds.filter(d => d.ok).concat(ds))); did = 'm-peek-drag'; } else { await page.keyboard.press('Escape'); await tap(page, 460, 60); did = 'm-peek-dismiss'; }
    await sleep(150);
  }
  if (!did && myMain && mobile && st.playable && !st.mob && Math.random() < 0.8) {
    const a = await center(page, '.hand-me .card.playable', rnd(st.playable));
    if (a) { if (Math.random() < 0.7) { const ds = await page.evaluate(() => [...document.querySelectorAll('[data-dest]')].filter(e => e.getBoundingClientRect().width > 2 && !e.classList.contains('opp')).map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight - 30, r.top + r.height / 2) }; })); await drag(page, a, ds.length && Math.random() < 0.5 ? pick(ds) : { x: a.x + 10, y: 60 }); did = 'm-drag-play'; } else { await tap(page, a.x, a.y); did = 'm-tap-hand'; } await sleep(180); }
  }
  if (!did && myMain && st.movable && Math.random() < 0.6) {
    const a = await center(page, '.card.movable', rnd(st.movable));
    if (a) {
      if (Math.random() < 0.5) {
        const ds = await page.evaluate(() => [...document.querySelectorAll('[data-dest].dest-ok, [data-dest]')].filter(e => e.getBoundingClientRect().width > 2).map(e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
        if (ds.length) { await drag(page, a, pick(ds)); did = 'drag-move'; }
      }
      if (!did) { await tap(page, a.x, a.y); did = 'click-move'; }
      await sleep(120);
    }
  }
  if (!did && st.prim) await act('primary', () => clickSel(page, '[data-primary="1"]:not([disabled])'));
  if (!did && st.btns) await act('btn', () => clickRandom(page, '.mainrow .btn:not([disabled]):not(.undo):not(.autosw)'));
  if (!did && st.dbtn && !st.start) await act('dbtn', () => clickRandom(page, '.dbtn'));
  if (!did) { await page.keyboard.press('Escape'); did = 'idle'; }
  if (/^(drag-play|click-play|m-drag-play|drag-move|m-peek-drag)$/.test(did)) { await sleep(250); const s2 = await page.evaluate(() => { const v = window.RB && window.RB.UI && window.RB.UI._S.view; return v ? JSON.stringify([v.phase, (v.chain || []).length, v.players.map(p => [p.hand && p.hand.length || p.handCount, p.points, p.runes && p.runes.length]), v.decision && v.decision.kind]) : ''; }); const before = st.sigPlay; if (before && s2 === before) did += '-noop'; }
  await sleep(did === 'idle' ? 200 : 90);
  return { did, st };
}
// Workaround fuer den Setup-Softlock (Wuerfel werden nie fertig -> keine Battlefield-Auswahl): DOM-Klick auf den verdeckten Entscheidungs-Button
async function unstickSetup(page) { return page.evaluate(() => { const b = document.querySelector('.dbtn[data-dbtn="0"], .dbtn'); if (!b) return false; b.click(); return true; }); }
async function startAIGame(page, deckId, tries) {
  tries = tries || 4; let st;
  for (let t = 0; t < tries; t++) {
    if (t) { page.__navs = undefined; await page.reload(); await sleep(400); page.__navs = 0; }
    if (deckId) { const ok = await page.evaluate(id => { const e = document.querySelector('[data-deck="' + id + '"]'); if (e) { e.scrollIntoView({ block: 'center', inline: 'center' }); e.click(); return true; } return false; }, deckId); if (!ok) throw new Error('deck not found in lobby: ' + deckId); }
    await clickSel(page, '[data-act="start-ai"]');
    let last = '', t0 = Date.now();
    for (let i = 0; i < 400; i++) {
      st = await page.evaluate(probe); if (st.phase === 'main' && st.dkind === 'main' && st.dme === 1 && !st.setup && !st.vs) return st;
      if (st.over) return st;
      if (st.sig !== last) { last = st.sig; t0 = Date.now(); } else if (Date.now() - t0 > 20000) { (lib.notes = lib.notes || []).push('SETUP SOFTLOCK (retrying): ' + JSON.stringify({ phase: st.phase, dkind: st.dkind, setup: st.setup, bfopt: st.bfopt })); await snap(page, 'setup-softlock-' + Date.now()); await unstickSetup(page); t0 = Date.now(); }
      await botStep(page);
    }
  }
  throw new Error('startAIGame: never reached main phase; last=' + JSON.stringify(st));
}
async function playUntil(page, pred, maxSteps) {
  maxSteps = maxSteps || 600; let last = '', same = 0;
  for (let i = 0; i < maxSteps; i++) {
    const st = await page.evaluate(probe); if (pred(st)) return { ok: true, steps: i, st };
    if (st.over) return { ok: false, steps: i, st };
    if (st.sig === last) same++; else same = 0; last = st.sig; if (same > 40 && ++same > 120) return { ok: false, stuck: true, steps: i, st };
    await botStep(page);
  }
  return { ok: false, steps: maxSteps };
}
async function domSummary(page) {
  return page.evaluate(() => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const t = s => [...document.querySelectorAll(s)].filter(vis).slice(0, 12).map(e => (e.getAttribute('data-act') || e.className || e.tagName) + ':' + (e.textContent || '').trim().slice(0, 30)).join(' ; ');
    const S = window.RB && RB.UI && RB.UI._S, v = S && S.view;
    return { phase: v && v.phase, turn: v && v.turn, decision: v && v.decision && { kind: v.decision.kind, player: v.decision.player, prompt: (v.decision.prompt || '').slice(0, 100) }, me: v && v.me,
      buttons: t('button'), cand: t('.cand'), playable: t('.playable'), movable: t('.movable'), dest: t('[data-dest].dest-ok'), overlays: t('.overlay, .modal, .popover'), prompt: (document.querySelector('.prompt') || {}).textContent };
  });
}
// Diagnose fuer STUCK-Faelle: Entscheidung, Auswahl, Klick-Trefferpunkte der Kandidaten, Ergebnis von DOM-click() auf Kandidat/Skip/Yes (unterscheidet Hit-Testing von Logik)
async function stuckProbe(page) {
  try {
    const before = await page.evaluate(() => { const S = RB.UI._S, v = S.view, d = v && v.decision; const cs = [...document.querySelectorAll('.cand')].map(e => { const r = e.getBoundingClientRect(); const pts = []; for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) { const x = r.left + r.width * i / 5, y = r.top + r.height * j / 5; const t = document.elementFromPoint(x, y); pts.push(t && e.contains(t) ? 1 : 0); } return { id: e.getAttribute('data-card-id'), rect: [r.left | 0, r.top | 0, r.width | 0, r.height | 0], hit: pts.reduce((a, b) => a + b, 0) + '/16', cls: e.className.slice(0, 80) }; });
      return { decision: d && JSON.stringify(d).slice(0, 500), tsel: S.tsel && S.tsel.slice(), legal: (v && v.legal || []).slice(0, 6).map(a => JSON.stringify(a).slice(0, 80)), cands: cs, btns: [...document.querySelectorAll('.mainrow .btn, .dcard button, [data-act]')].filter(b => b.getBoundingClientRect().width > 2).slice(0, 14).map(b => (b.getAttribute('data-act') || '') + ':' + (b.disabled ? 'DISABLED:' : '') + b.textContent.trim().slice(0, 25)), overlays: [...document.querySelectorAll('.overlay, .modal, .popover, .ghost, .banner')].filter(e => e.getBoundingClientRect().width > 2).map(e => e.className.slice(0, 40)).slice(0, 8) }; });
    // echter Mausklick auf den ersten sichtbaren Treffer-Punkt eines Kandidaten (vor dem DOM-click), inkl. Element an der Stelle
    const real = await page.evaluate(() => { for (const e of document.querySelectorAll('.cand:not(.picked)')) { const r = e.getBoundingClientRect(); for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) { const x = r.left + r.width * i / 5, y = r.top + r.height * j / 5, t = document.elementFromPoint(x, y); if (t && e.contains(t)) return { x, y, id: e.getAttribute('data-card-id'), top: (t.className || t.tagName).toString().slice(0, 40), modal: [...document.querySelectorAll('.rvstay,.revhist,.modal,.overlay')].map(m => m.className.slice(0, 30)) }; } } return null; });
    let realRes = 'no hit point';
    if (real) { await page.mouse.move(real.x, real.y); await sleep(300); await page.mouse.down(); await page.mouse.up(); await sleep(500); realRes = Object.assign(real, await page.evaluate(() => ({ tsel: RB.UI._S.tsel.slice(), kind: RB.UI._S.view.decision && RB.UI._S.view.decision.kind }))); }
    const dom = await page.evaluate(() => { const e = document.querySelector('.cand:not(.picked)'); if (!e) return 'no cand'; e.click(); return 'dom click done'; });
    await sleep(300);
    const after = await page.evaluate(() => { const S = RB.UI._S; return { tsel: S.tsel && S.tsel.slice(), picked: document.querySelectorAll('.picked').length, yesDisabled: (document.querySelector('[data-act="confirm"]') || {}).disabled, kind: S.view.decision && S.view.decision.kind }; });
    return { before, real: realRes, dom, after };
  } catch (e) { return { err: e.message }; }
}
const lib = module.exports = { stuckProbe, unstickSetup, open, startAIGame, playUntil, snap, botStep, probe, domSummary, sleep, HTML, OUT, tap, drag, center, count, clickSel };
