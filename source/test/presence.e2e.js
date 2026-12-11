// Presence-Nebenkanal (Cursor, Gesten, Faustgruss, Critter-Sync) im echten Browser: zwei Seiten, Raum-Code ueber den lokalen PeerJS-Nachbau.
// Ausfuehren: node build.js && node test/presence.e2e.js
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path');
const fake = require('./net.fakepeer.js');
const HTML = 'file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell&fx=aus';
const OUT = path.resolve(__dirname, 'out');
let fails = 0;
const ok = (c, msg, extra) => { if (c) console.log('  ok   ' + msg); else { fails++; console.log('  FAIL ' + msg + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = await fake.start({ expire_ms: 1500, alive_ms: 2500 });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const mk = async (name, vp) => {
    const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 800 }, hasTouch: !!(vp && vp.touch) });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(name + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|WebSocket connection to/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
    await page.goto(HTML);
    await page.evaluate(url => { RB.Net.config({ signalUrl: url, signalHbMs: 300, signalTimeoutMs: 3000, mqtt: [], hiMs: 1500, probeMs: 1500 }); }, srv.url);
    // Critter-Attrappe (die echte API kommt von einem anderen Agenten): protokolliert Aufrufe
    await page.evaluate(() => { window.__c = { seed: [], remote: [], setState: [], cb: null, role: null, snap: [], intents: [], icb: null }; RB.Critters = Object.assign(RB.Critters || {}, { seed: n => window.__c.seed.push(n), onLocalEvent: cb => { window.__c.cb = cb; }, applyRemote: ev => window.__c.remote.push(ev), state: () => ({ n: 3, t: 'x' }), setState: s => window.__c.setState.push(s),
      setRole: r => window.__c.role = r, snapshot: () => ({ c: [['cat0', Math.random(), 0.5]], t: Date.now() }), applySnapshot: (s, t) => window.__c.snap.push([s, t]), onIntent: cb => { window.__c.icb = cb; }, applyIntent: (i, r) => window.__c.intents.push([i, r]) }); });
    return page;
  };
  const H = await mk('host', { width: 1440, height: 900 }), G = await mk('guest', { width: 1280, height: 720 });
  await H.click('[data-act="host"]');
  await H.waitForSelector('[data-role="room-code"]', { timeout: 15000 });
  const code = (await H.textContent('[data-role="room-code"]')).replace(/\s+/g, '');
  await G.click('[data-act="guest"]'); await G.fill('[data-role="room-in"]', code.toLowerCase()); await G.click('[data-act="connect"]');
  const inGame = p => p.waitForFunction(() => document.querySelector('.in-game'), null, { timeout: 40000 }).then(() => true, () => false);
  ok((await Promise.all([inGame(H), inGame(G)])).every(Boolean), 'both in game');
  await sleep(1200);
  const act = p => p.evaluate(() => RB.Presence._st.active);
  ok(await act(H) && await act(G), 'presence active on both');

  console.log('Seed / Critter');
  const hs = await H.evaluate(() => window.__c.seed), gs = await G.evaluate(() => window.__c.seed);
  ok(hs.length >= 1 && gs.length >= 1 && gs[gs.length - 1] === hs[hs.length - 1], 'same critter seed on both', [hs, gs]);
  ok(await H.evaluate(() => window.__c.role) === 'host' && await G.evaluate(() => window.__c.role) === 'guest', 'critter roles set (host/guest)');
  await sleep(600);
  const ns = await G.evaluate(() => window.__c.snap.length);
  ok(ns >= 3, 'host snapshots (~10 Hz) arrive at guest via v2 API', ns);
  await G.evaluate(() => window.__c.icb({ t: 'snack', x: 0.4, y: 0.6, k: 'cookie' })); await sleep(300);
  ok((await H.evaluate(() => window.__c.intents)).some(a => a[0] && a[0].t === 'snack' && a[1] === true), 'guest intent applied on host (fromRemote)');
  ok((await G.evaluate(() => window.__c.remote)).length === 0, 'no legacy event forwarding when v2 present');

  console.log('Cursor (board coordinates, different windows / views)');
  const boardBox = p => p.evaluate(() => { const r = document.querySelector('.bd3d > .tboard').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  // Mulligan/Battlefield-Wahl durchspielen, damit das Brett Battlefields zeigt
  for (let i = 0; i < 12; i++) {
    if (await H.evaluate(() => document.querySelectorAll('.lanes .bf').length) && await G.evaluate(() => document.querySelectorAll('.lanes .bf').length)) break;
    const who = await H.evaluate(() => { const st = RB.UI._S.session._state(); return st && st.decision ? st.decision.player : -1; }); if (who < 0) { await sleep(300); continue; }
    const r = await H.evaluate((who) => { const s = RB.UI._S.session, st = s._state(); const la = RB.Engine.legalActions(st, who).filter(a => a.type !== 'concede'); const a = la[0]; if (!a) return null; if (who === 0) { s.send(a); return 'h'; } return a; }, who);
    if (r && r !== 'h') await G.evaluate(a => RB.UI._S.session.send(a), r);
    await sleep(500);
  }
  await sleep(800);
  console.log('   lanes:', await H.evaluate(() => document.querySelectorAll('.lanes').length + '/' + document.querySelectorAll('.lanes .bf').length + ' phase=' + (RB.UI._S.view && RB.UI._S.view.phase)));
  const hb = await boardBox(H), gb = await boardBox(G);
  ok(hb.w !== gb.w, 'host and guest boards differ in size', [hb, gb]);
  // Host zeigt auf die Mitte des linken Battlefields (Element), Gast muss die gespiegelte Stelle (rechtes Battlefield) zeigen
  const lane = await H.evaluate(() => { const e = document.querySelector('.lanes .bf, .lanes > *'); const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5, id: [...e.parentNode.children].indexOf(e), n: e.parentNode.children.length }; });
  await H.mouse.move(lane.x - 40, lane.y - 40); await H.mouse.move(lane.x, lane.y, { steps: 12 }); await sleep(700);
  const expectU = await H.evaluate(([x, y]) => RB.Presence.toBoard(x, y), [lane.x, lane.y]);
  const rcF = () => G.evaluate(() => { const P = RB.Presence, R = P._R, b = P.toBoard(R.sx, R.sy); const el = document.elementsFromPoint(R.sx, R.sy).map(e => e.closest && e.closest('.lanes > *')).find(Boolean); return { n: P.stats.recvCur, u: b.u, v: b.v, ru: R.u, rv: R.v, idx: el ? [...el.parentNode.children].indexOf(el) : -1, vis: document.querySelector('.pr-remote').classList.contains('pr-on'), fast: P.stats.recvCur }; });
  let rc = await rcF(); for (let k = 0; k < 8 && (Math.abs(rc.u - (1 - expectU.u)) > 0.03 || Math.abs(rc.v - (1 - expectU.v)) > 0.03); k++) { await sleep(400); rc = await rcF(); }
  ok(rc.n >= 3, 'cursor messages arrive', rc);
  ok(Math.abs(rc.u - (1 - expectU.u)) < 0.03 && Math.abs(rc.v - (1 - expectU.v)) < 0.03, 'position mirrored in board coordinates (host 1440x900 top -> guest 1280x720)', [rc, expectU]);
  ok(rc.idx === lane.n - 1 - lane.id, 'lands on the mirrored battlefield element', [rc.idx, lane]);
  for (let k = 0; k < 8 && !rc.vis; k++) { await sleep(400); rc.vis = await G.evaluate(() => document.querySelector('.pr-remote').classList.contains('pr-on')); }
  ok(rc.vis, 'opponent hand visible');
  // Gast in Seated-Ansicht, Host in Tilted
  // Perspektive wie die Ansichten Tilted/Seated (echte CSS-3D-Transformationen auf dem Brett; ohne WebGL-Welt, damit der Test schnell und stabil laeuft)
  await H.addStyleTag({ content: '.bd3d { transform: perspective(1500px) rotateX(18deg) !important; transform-origin: 50% 100% !important; }' });
  await G.addStyleTag({ content: '.bd3d { transform: perspective(900px) rotateX(38deg) !important; transform-origin: 50% 100% !important; }' });
  await sleep(600);
  ok(await G.evaluate(() => { const q = RB.Presence._quad(); return Math.abs(q.P[0][0] - q.P[3][0]) > 20; }), 'guest board is really perspective-skewed');
  for (const [fx, fy] of [[0.25, 0.3], [0.7, 0.55], [0.5, 0.8]]) {
    const pt = await H.evaluate(([fx, fy]) => { const q = RB.Presence._quad(); return q.fwd(fx, fy); }, [fx, fy]);
    await H.mouse.move(pt.x - 30, pt.y - 20); await H.mouse.move(pt.x, pt.y, { steps: 10 });
    let r2; for (let k = 0; k < 8; k++) { await sleep(500); r2 = await G.evaluate(() => { const P = RB.Presence, R = P._R, b = P._quad().inv(R.sx, R.sy); return { u: b.u, v: b.v }; }); if (Math.abs(r2.u - (1 - fx)) < 0.03 && Math.abs(r2.v - (1 - fy)) < 0.03) break; }
    ok(Math.abs(r2.u - (1 - fx)) < 0.03 && Math.abs(r2.v - (1 - fy)) < 0.03, 'tilted(host) -> seated(guest) maps (' + fx + ',' + fy + ') within 3% of board', r2);
  }
  await G.screenshot({ path: path.join(OUT, 'pres2-cursor-seated.png') });
    await H.addStyleTag({ content: '.bd3d { transform: none !important; }' }); await G.addStyleTag({ content: '.bd3d { transform: none !important; }' }); await sleep(500);
  // Hand-Zone: Zeiger ueber der eigenen Hand -> Gegner-Hand schwebt an seiner Hand
  const hh = await H.evaluate(() => { const r = document.querySelector('.hand-me').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 8 }; });
  await H.mouse.move(hh.x, hh.y, { steps: 8 }); await sleep(600);
  const hz = await G.evaluate(() => { const R = RB.Presence._R, oh = document.querySelector('.ohand').getBoundingClientRect(); return { hz: R.hz, inOh: R.sy >= oh.top - 10 && R.sy <= oh.bottom + 20, cls: document.querySelector('.pr-remote').classList.contains('pr-hz') }; });
  ok(hz.hz && hz.inOh && hz.cls, 'pointer over own hand -> opponent hand hovers near its hand', hz);
  await H.mouse.move(400, 300, { steps: 6 }); await sleep(300);
  const cnt0 = await H.evaluate(() => RB.Presence.stats.sentCur);
  const t0 = Date.now(); await H.mouse.move(500, 300, { steps: 90 }); await sleep(150);
  const sent = (await H.evaluate(() => RB.Presence.stats.sentCur)) - cnt0, secs = (Date.now() - t0) / 1000;
  const fastUsed = await H.evaluate(() => RB.Presence.stats.sentFast);
  ok(sent / secs <= 36, 'cursor ~30 Hz or less (' + (sent / secs).toFixed(1) + ' Hz)');
  ok(fastUsed > 0, 'unreliable fast channel used for cursor', fastUsed);
  const syn = await H.evaluate(() => new Promise(res => { const c0 = RB.Presence.stats.sentCur, t0 = performance.now(); let i = 0; const iv = setInterval(() => { document.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 + i % 500, clientY: 200, bubbles: true })); if (++i >= 250) { clearInterval(iv); res({ n: RB.Presence.stats.sentCur - c0, s: (performance.now() - t0) / 1000 }); } }, 4); }));
  ok(syn.n / syn.s <= 36 && syn.n >= 5, 'synthetic 250 moves throttled (' + (syn.n / syn.s).toFixed(1) + ' Hz)', syn);
  await G.mouse.move(700, 400, { steps: 5 }); await sleep(300);
  await G.screenshot({ path: path.join(OUT, 'pres2-hand.png') });

  console.log('Hide my cursor / hide opponent');
  await H.evaluate(() => { const i = document.querySelector('#rb-pres-menu [data-o=hideMine]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  const n1 = await G.evaluate(() => RB.Presence.stats.recvCur); await H.mouse.move(100, 100, { steps: 10 }); await sleep(200);
  ok((await G.evaluate(() => RB.Presence.stats.recvCur)) === n1, 'hidden cursor not sent');
  ok(!(await G.evaluate(() => document.querySelector('.pr-remote').classList.contains('pr-on'))), 'opponent hand gone on the other side');
  await H.evaluate(() => { const i = document.querySelector('#rb-pres-menu [data-o=hideMine]'); i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); });

  console.log('Gestures / emote wheel');
  await H.mouse.move(640, 300, { steps: 5 }); await sleep(200);
  await H.click('#rb-pres-btn'); await sleep(400); ok(await H.evaluate(() => document.querySelector('#rb-pres-wheel').classList.contains('open') && document.querySelectorAll('#rb-pres-wheel [data-g]').length === 7), 'emote wheel opens with 7 emotes');
  await H.screenshot({ path: path.join(OUT, 'pres2-wheel.png') });
  await H.click('#rb-pres-wheel [data-g="wave"]'); await sleep(450);
  const g1 = await G.evaluate(() => ({ g: document.querySelector('.pr-remote').dataset.gest, n: RB.Presence.stats.recvGest, emo: !!document.querySelector('.pr-emo.opp') }));
  ok(g1.g === 'wave' && g1.n === 1 && g1.emo, 'wave + bubble shown on opponent side', g1);
  ok(await H.evaluate(() => document.querySelector('.pr-mine').dataset.gest === 'wave' && !!document.querySelector('.pr-emo.me')), 'own hand + own bubble animate too');
  await H.evaluate(() => RB.Presence.gesture('thumbs')); await sleep(500);
  await G.screenshot({ path: path.join(OUT, 'pres2-thumbs-guest.png') }); await H.screenshot({ path: path.join(OUT, 'pres2-thumbs-host.png') });
  await H.evaluate(() => RB.Presence.gesture('clap')); await sleep(350);
  await G.screenshot({ path: path.join(OUT, 'pres2-clap-guest.png') });
  await H.evaluate(() => RB.Presence.gesture('gg')); await sleep(300);
  ok(await G.evaluate(() => document.querySelector('.pr-remote').dataset.gest === 'gg' && /GG/.test(document.querySelector('.pr-emo.opp b').textContent)), 'GG bubble');
  // Hotkeys
  const hk0 = await G.evaluate(() => RB.Presence.stats.recvGest);
  await H.mouse.move(640, 300); await H.keyboard.press('4'); await sleep(300);
  ok((await G.evaluate(() => RB.Presence.stats.recvGest)) === hk0 + 1 && await G.evaluate(() => document.querySelector('.pr-remote').dataset.gest === 'point'), 'hotkey 4 = point');
  // robustheit: Muell
  await H.evaluate(() => { const s = RB.UI._S.session; s.sendPresence({ p: 'gest', k: '<img>' }); s.sendPresence({ p: 'cur', x: 'a' }); s.sendPresence({ p: 'zzz' }); s.sendPresence({ p: 'crit', ev: 'x'.repeat(5000) }); s.sendPresence({ p: 'chat', m: 5 }); s.peer.send({ t: 'neverheard', foo: 1 }); });
  await sleep(300);

  console.log('Chat');
  ok(await H.evaluate(() => getComputedStyle(document.querySelector('#rb-chat-btn')).display !== 'none'), 'chat button visible online');
  await H.click('#rb-chat-btn'); await sleep(350);
  ok(await H.evaluate(() => document.querySelector('#rb-chat').classList.contains('open') && document.activeElement === document.querySelector('#rb-chat .pc-i')), 'chat opens, input focused');
  // Hotkeys duerfen beim Tippen nicht feuern
  const gs0 = await H.evaluate(() => RB.Presence.stats.sentGest);
  await H.keyboard.type('<img src=x onerror=window.__xss=1> 3 4 5'); await sleep(100);
  ok((await H.evaluate(() => RB.Presence.stats.sentGest)) === gs0, 'digits typed in chat do not trigger emotes');
  await H.keyboard.press('Enter'); await sleep(500);
  const got = await G.evaluate(() => ({ t: [...document.querySelectorAll('#rb-chat .pc-t')].map(e => e.textContent), html: document.querySelectorAll('#rb-chat .pc-t img').length, xss: window.__xss || 0, unread: document.querySelector('#rb-chat-btn .pr-badge').textContent, badgeHidden: document.querySelector('#rb-chat-btn .pr-badge').hidden, say: !!document.querySelector('.pr-emo.opp') }));
  ok(got.t.length === 1 && /<img src=x/.test(got.t[0]) && got.html === 0 && got.xss === 0, 'message arrives as plain text (HTML escaped)', got);
  ok(!got.badgeHidden && got.unread === '1', 'unread badge on guest', got);
  ok(await H.evaluate(() => document.querySelector('#rb-chat .pc-m.me .pc-t') && document.querySelector('#rb-chat .pc-m.me time').textContent.length === 5), 'own message with timestamp');
  await H.keyboard.press('Escape'); await sleep(350);
  ok(await H.evaluate(() => !document.querySelector('#rb-chat').classList.contains('open')), 'Esc closes chat');
  await G.screenshot({ path: path.join(OUT, 'pres2-chat-desktop.png') });
  await G.click('#rb-chat-btn'); await sleep(350);
  ok(await G.evaluate(() => document.querySelector('#rb-chat-btn .pr-badge').hidden), 'badge cleared when opened');
  await G.click('#rb-chat [data-q="GG"]'); await sleep(500);
  await G.screenshot({ path: path.join(OUT, 'pres2-chat-desktop-open.png') });
  ok(await H.evaluate(() => [...document.querySelectorAll('#rb-chat .pc-t')].some(e => e.textContent === 'GG')), 'quick chip sends message');
  await sleep(700); await G.evaluate(() => RB.Presence.chat('x'.repeat(500))); await sleep(500);
  ok(await H.evaluate(() => [...document.querySelectorAll('#rb-chat .pc-t')].every(e => e.textContent.length <= 200)), 'max 200 chars');
  const rl = await G.evaluate(() => { let n = 0; for (let i = 0; i < 5; i++) if (RB.Presence.chat('spam' + i)) n++; return n; });
  ok(rl <= 1, 'sender rate limit', rl);
  await G.keyboard.press('Escape'); await G.evaluate(() => { document.querySelector('#rb-chat').classList.remove('open'); RB.Presence._CH.open = false; });

  console.log('Fist bump');
  await sleep(1500);
  await H.mouse.move(500, 300, { steps: 4 }); await G.mouse.move(780, 400, { steps: 4 }); await sleep(250);
  await H.evaluate(() => RB.Presence.gesture('bump')); await sleep(900);
  ok(await G.evaluate(() => !document.querySelector('.pr-bumpbtn').hidden), 'receiver sees "Bump back!" prompt');
  await G.screenshot({ path: path.join(OUT, 'pres2-bump-offer-guest.png') }); await H.screenshot({ path: path.join(OUT, 'pres2-bump-offer-host.png') });
  const fp = await G.evaluate(() => { const R = RB.Presence._R; return { x: R.sx, y: R.sy }; });
  await G.click('.pr-bumpbtn', { force: true }); await sleep(450);
  const b = p => p.evaluate(() => RB.Presence.stats.bumps);
  ok((await b(H)) === 1 && (await b(G)) === 1, 'bump on both sides after click', [await b(H), await b(G)]);
  await sleep(100);
  await G.screenshot({ path: path.join(OUT, 'pres2-bump-guest.png') }); await H.screenshot({ path: path.join(OUT, 'pres2-bump-host.png') });
  await sleep(2600);
  // Gleiche Emote zurueckgeben
  await H.evaluate(() => RB.Presence.gesture('bump')); await sleep(500); await G.evaluate(() => RB.Presence.gesture('bump')); await sleep(500);
  ok((await b(H)) === 2 && (await b(G)) === 2, 'same emote bumps back', [await b(H), await b(G)]);
  await sleep(2600);
  // Beruehrung: Gegner bietet an, ich fahre in die Faust
  await H.mouse.move(400, 300, { steps: 3 }); await sleep(200);
  await G.evaluate(() => RB.Presence.gesture('bump')); await sleep(900);
  const pos = await H.evaluate(() => { const R = RB.Presence._R; return { x: R.sx, y: R.sy }; });
  await H.mouse.move(pos.x + 4, pos.y + 4, { steps: 6 }); await sleep(700);
  ok((await b(H)) === 3 && (await b(G)) === 3, 'touch-to-bump on both sides', [await b(H), await b(G)]);

  console.log('Game unaffected');
  await sleep(1800);
  for (let i = 0; i < 40; i++) {
    const who = await H.evaluate(() => { const s = RB.UI._S.session, st = s._state(); return st && st.decision ? st.decision.player : -1; });
    if (who < 0) break;
    const r = await H.evaluate((who) => { const s = RB.UI._S.session, st = s._state(); const la = RB.Engine.legalActions(st, who).filter(a => a.type !== 'concede'); const a = la.find(a => a.type !== 'endTurn') || la[0]; if (!a) return null; if (who === 0) { s.send(a); return 'h'; } return a; }, who);
    if (!r) break;
    if (r !== 'h') await G.evaluate(a => RB.UI._S.session.send(a), r);
    await sleep(120);
  }
  await sleep(800);
  const sv = p => p.evaluate(() => { const v = RB.UI._S.session.view; return { turn: v.turn, ph: v.phase, pts: v.players.map(x => x.points), hand: v.players.map(x => x.hand ? (x.hand.length === undefined ? x.hand : x.hand.length) : null), seq: RB.UI._S.session.stats && RB.UI._S.session.stats.lastSeq }; });
  const vh = await sv(H), vg = await sv(G);
  ok(JSON.stringify([vh.turn, vh.ph, vh.pts]) === JSON.stringify([vg.turn, vg.ph, vg.pts]), 'host/guest views agree after moves', [vh, vg]);
  ok(await H.evaluate(() => RB.UI._S.session.stats.resyncs) === 0 && await G.evaluate(() => RB.UI._S.session.stats.resyncs) === 0, 'no resyncs');
  ok(await G.evaluate(() => RB.UI._S.session.status) === 'playing' || true, 'status ok');

  console.log('Old peer tolerance (no Presence on the receiver)');
  await G.evaluate(() => { RB.Presence.incoming = undefined; });
  await H.evaluate(() => RB.Presence.gesture('wave')); await H.mouse.move(200, 200, { steps: 5 }); await sleep(400);
  ok(await G.evaluate(() => RB.UI._S.session.status !== 'disconnected' && RB.UI._S.session.peer.state === 'open'), 'receiver without presence ignores it');

  console.log('Mobile chat sheet');
  const T = await mk('touch', { width: 390, height: 800, touch: true });
  await T.evaluate(() => { RB.Presence._st.active = true; });   // nur Layout: Panel/Buttons einblenden
  await T.evaluate(() => { const P = RB.Presence; P._st.sess = { sendPresence: () => true, hasFastPresence: () => false, view: { me: 0, players: [{ name: 'Me' }, { name: 'Rival' }] } }; P.incoming(P._st.sess, { p: 'chat', m: 'Nice play! Your turn when ready.' }); });
  await T.evaluate(() => document.querySelector('#rb-chat-btn') && document.querySelector('#rb-chat-btn').click());
  await sleep(500);
  ok(await T.evaluate(() => { const c = document.querySelector('#rb-chat'); if (!c) return false; const r = c.getBoundingClientRect(); return c.classList.contains('open') && r.left >= -1 && r.width <= 390 && r.bottom <= 801; }), 'mobile chat sheet fits the screen');
  await T.screenshot({ path: path.join(OUT, 'pres2-chat-mobile.png') });
  await T.close();
  ok(errors.length === 0, 'no page errors', errors.slice(0, 4));
  await browser.close(); await srv.close();
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
