// Raum-Code-Modus (PeerJS-Signalisierung) gegen den lokalen Nachbau des PeerJS-Servers (test/net.fakepeer.js), im echten Browser (zwei Seiten, WebRTC).
// Ausfuehren: node test/net.shortcode.test.js   (vorher node build.js)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path');
const fake = require('./net.fakepeer.js');
const HTML = 'file://' + path.resolve(__dirname, '../dist/riftbound.html') + '#tempo=schnell';
let fails = 0, passes = 0;
const ok = (c, msg, extra) => { if (c) { passes++; console.log('  ok   ' + msg); } else { fails++; console.log('  FAIL ' + msg + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const srv = await fake.start({ expire_ms: 1500, alive_ms: 2500 });     // kurze Fristen: ohne Heartbeat (alle 300 ms) wuerde der Server die Verbindung kappen
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errors = [];
  const mk = async (name, cfg) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(name + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|WebSocket connection to/.test(m.text())) errors.push(name + ' console: ' + m.text()); });
    await page.goto(HTML);
    await page.evaluate(([url, cfg]) => { RB.Net.config(Object.assign({ signalUrl: url, signalHbMs: 300, signalTimeoutMs: 3000, mqtt: [], hiMs: 1500, probeMs: 1500 }, cfg)); }, [srv.url, cfg || {}]);
    return page;
  };
  // Hilfen im Seitenkontext: Peer anlegen + Nachrichten/Zustaende mitschreiben
  const setup = (page, role) => page.evaluate((role) => {
    const p = RB.Net.createPeer({ role, noResume: true }); window.__p = p; window.__in = []; window.__states = []; window.__closed = null; window.__opens = 0;
    p.onMessage = m => window.__in.push(m); p.onState = s => window.__states.push(s); p.onClose = r => { window.__closed = r; }; p.onOpen = () => { window.__opens++; };
    return true;
  }, role);
  const waitOpen = (page, n, ms) => page.waitForFunction((n) => window.__p && window.__p.state === 'open' && window.__opens >= n, n || 1, { timeout: ms || 20000 }).then(() => true, () => false);
  const inbox = (page) => page.evaluate(() => window.__in.map(m => JSON.stringify(m).slice(0, 60)));

  console.log('A) Raum-Code: Host eroeffnet, Gast tritt bei, Nachrichten in beide Richtungen');
  let A = await mk('host'), B = await mk('guest');
  await setup(A, 'host'); await setup(B, 'guest');
  const code = await A.evaluate(() => window.__p.openRoom());
  ok(/^[A-HJ-NP-Z2-9]{6}$/.test(code), 'Raum-Code hat 6 Zeichen', code);
  ok(srv.clients.has('rbarena-' + code), 'Host ist beim Server unter rbarena-<code> angemeldet');
  await B.evaluate((c) => window.__p.joinRoom(c), code);
  ok(await waitOpen(A) && await waitOpen(B), 'Datenkanal offen (beide Seiten)');
  await A.evaluate(() => { window.__p.send({ t: 'hello-from-host', n: 1 }); window.__p.send({ t: 'big', pad: 'x'.repeat(70000) }); });
  await B.evaluate(() => window.__p.send({ t: 'hello-from-guest', n: 2 }));
  await sleep(700);
  ok((await inbox(B)).some(s => /hello-from-host/.test(s)), 'Gast empfaengt Nachricht vom Host');
  ok((await B.evaluate(() => window.__in.some(m => m.t === 'big' && m.pad.length === 70000))), 'Gast empfaengt grosse (geteilte) Nachricht');
  ok((await inbox(A)).some(s => /hello-from-guest/.test(s)), 'Host empfaengt Nachricht vom Gast');
  const offer = srv.log.find(l => l.type === 'OFFER' && l.payload && l.payload.k === 'hi');
  ok(!!offer && offer.dst === 'rbarena-' + code && /^rbg-/.test(offer.from), 'Server sah OFFER(hi) Gast->Host mit dst/src-IDs');
  ok(srv.log.some(l => l.type === 'ANSWER') && srv.log.some(l => l.type === 'CANDIDATE'), 'ANSWER und CANDIDATE liefen ueber den Server');
  ok(!srv.clients.has([...srv.clients.keys()].find(k => /^rbg-/.test(k)) || '-'), 'Gast meldet sich nach dem Verbindungsaufbau vom Server ab');

  console.log('B) Heartbeat: Host bleibt > 3 s angemeldet (alive_timeout 2.5 s)');
  await sleep(3200);
  ok(srv.clients.has('rbarena-' + code) && srv.stats.aliveKills === 0, 'Server hat den Host nicht wegen fehlender Heartbeats getrennt', srv.stats);
  ok(srv.stats.heartbeats > 5, 'HEARTBEAT-Nachrichten kommen an', srv.stats.heartbeats);

  console.log('C) Gast laedt neu und verbindet erneut');
  await B.close(); await sleep(300);
  B = await mk('guest2'); await setup(B, 'guest');
  await B.evaluate((c) => window.__p.joinRoom(c), code);
  ok(await waitOpen(B), 'neuer Gast verbunden');
  ok(await waitOpen(A, 2), 'Host hat sich automatisch neu verbunden (zweites onOpen)', await A.evaluate(() => [window.__opens, window.__p.state, window.__states.join('>')]));
  await A.evaluate(() => window.__p.send({ t: 'again-host' })); await B.evaluate(() => window.__p.send({ t: 'again-guest' }));
  await sleep(600);
  ok((await inbox(B)).some(s => /again-host/.test(s)) && (await inbox(A)).some(s => /again-guest/.test(s)), 'Nachrichten nach dem Neuladen in beide Richtungen');

  console.log('C2) Neuladen derselben Seite (gleiche sessionStorage-Kennung) uebernimmt sofort; fremder Dritter bekommt "besetzt"');
  {
    const t0 = Date.now();
    await B.reload(); await B.evaluate((url) => { RB.Net.config({ signalUrl: url, signalHbMs: 300, signalTimeoutMs: 3000, mqtt: [], hiMs: 1500, probeMs: 1500 }); }, srv.url); await setup(B, 'guest');
    await B.evaluate((c) => window.__p.joinRoom(c), code);
    ok(await waitOpen(B) && await waitOpen(A, 3), 'Gast nach Neuladen wieder verbunden', await A.evaluate(() => [window.__opens, window.__p.state]));
    ok(Date.now() - t0 < 2400 + 1500, 'ohne Wartezeit auf den Ping-Test (' + (Date.now() - t0) + ' ms)');
    const T = await mk('third'); await setup(T, 'guest');
    await T.evaluate((c) => window.__p.joinRoom(c).catch(() => {}), code);
    await T.waitForFunction(() => window.__closed, null, { timeout: 15000 }).catch(() => {});
    const tr = await T.evaluate(() => ({ r: window.__closed, f: window.__p.failText }));
    ok(tr.r === 'busy' && /already taken/.test(tr.f), 'zweiter Gast bei lebendem Kanal: "besetzt"', tr);
    ok(await A.evaluate(() => window.__p.state === 'open') && await B.evaluate(() => window.__p.state === 'open'), 'bestehende Verbindung bleibt unberuehrt');
    await T.close();
  }

  console.log('D) Signal-Socket des Hosts reisst ab (Netzwechsel): gleicher Token -> keine ID-TAKEN-Sperre');
  srv.dropSockets(); await sleep(2500);
  ok(srv.clients.has('rbarena-' + code) && !srv.stats.rejected.includes('ID-TAKEN'), 'Host meldet sich mit gleichem Token wieder an', srv.stats.rejected);
  ok(await A.evaluate(() => window.__p.state === 'open'), 'Datenkanal blieb waehrenddessen offen');
  await A.close(); await B.close();

  console.log('E) falscher Code -> "Room not found"');
  const G = await mk('guest3'); await setup(G, 'guest');
  await G.evaluate(() => window.__p.joinRoom('ZZZZZZ'));
  await G.waitForFunction(() => window.__closed, null, { timeout: 15000 }).catch(() => {});
  const ge = await G.evaluate(() => ({ closed: window.__closed, text: window.__p.failText, st: window.__p.state }));
  ok(ge.closed === 'noroom' && /Room not found/.test(ge.text) && /long codes/.test(ge.text), 'noroom + verstaendlicher Text mit Rueckfall-Hinweis', ge);
  ok(/signaling: connected \(peerjs\+\)/.test(ge.text), 'Diagnose nennt: Signalserver erreichbar', ge.text);
  await G.close();

  console.log('F) Signalserver nicht erreichbar / falscher Key / falscher Pfad');
  let X = await mk('x'); await setup(X, 'guest');
  await X.evaluate(() => RB.Net.config({ signalUrl: 'ws://127.0.0.1:1/peerjs' }));
  const e1 = await X.evaluate(() => window.__p.joinRoom('K7M2QX').then(() => 'resolved', e => e.message));
  const t1 = await X.evaluate(() => ({ r: window.__closed, f: window.__p.failText }));
  ok(/Signaling server unreachable/.test(e1) && /long codes/.test(e1) && t1.r === 'noserver' && /never connected/.test(t1.f), 'Server nicht erreichbar -> klare Meldung + Rueckfall', [e1, t1]);
  await X.close();
  X = await mk('x2'); await setup(X, 'host');
  await X.evaluate(() => RB.Net.config({ signalKey: 'wrongkey' }));
  const e2 = await X.evaluate(() => window.__p.openRoom().then(() => 'resolved', e => e.message));
  ok(/refused the connection/.test(e2) && /Invalid key/.test(e2) && /long codes/.test(e2), 'falscher Key (INVALID-KEY) -> eigene Meldung', e2);
  await X.close();
  X = await mk('x3'); await setup(X, 'host');
  await X.evaluate((u) => RB.Net.config({ signalUrl: u.replace('/peerjs', '/wrongpath') }), srv.url);
  const e3 = await X.evaluate(() => window.__p.openRoom().then(() => 'resolved', e => e.message));
  ok(/Signaling server unreachable/.test(e3), 'falscher Pfad (404) -> "unreachable"', e3);
  await X.close();

  console.log('G) Direktverbindung blockiert (Gast bekommt Angebot, ICE schlaegt fehl) -> "Direct connection blocked"');
  {
    const H = await mk('h'), Gs = await mk('g');
    await setup(H, 'host'); await setup(Gs, 'guest');
    await H.evaluate(() => RB.Net.config({ connectMs: 2500 })); await Gs.evaluate(() => RB.Net.config({ connectMs: 2500 }));
    // alle Kandidaten des Gastes werden vom Server verworfen -> Verbindung kann nicht entstehen
    const c2 = await H.evaluate(() => window.__p.openRoom());
    // Kandidaten-Filter ueber Seiten-Hook: Gast sendet keine Kandidaten und keine SDP-Kandidaten (RTCPeerConnection ohne ICE-Server, Host-Kandidaten werden verworfen)
    await Gs.evaluate(() => { const O = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { const p = new O(c); const add = p.addIceCandidate.bind(p); p.addIceCandidate = () => Promise.resolve(); void add; return p; }; window.RTCPeerConnection.prototype = O.prototype; });
    await H.evaluate(() => { const O = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { const p = new O(c); p.addIceCandidate = () => Promise.resolve(); return p; }; window.RTCPeerConnection.prototype = O.prototype; });
    await Gs.evaluate((c) => window.__p.joinRoom(c).catch(() => {}), c2);
    await Gs.waitForFunction(() => window.__closed, null, { timeout: 15000 }).catch(() => {});
    const r = await Gs.evaluate(() => ({ closed: window.__closed, text: window.__p.failText }));
    ok(r.closed === 'connect' && /Direct connection blocked/.test(r.text) && /direct link/.test(r.text), 'Timeout der Direktverbindung -> klare Meldung', r);
    await H.close(); await Gs.close();
  }

  console.log('H) Alter Zwei-Code-Modus (ohne Server) funktioniert weiter');
  {
    const H = await mk('h2'), Gs = await mk('g2');
    await setup(H, 'host'); await setup(Gs, 'guest');
    const inv = await H.evaluate(() => window.__p.createInvite());
    const ans = await Gs.evaluate((c) => window.__p.acceptInvite(c), inv);
    await H.evaluate((c) => window.__p.acceptAnswer(c), ans);
    ok(await waitOpen(H) && await waitOpen(Gs), 'Einladungs-/Antwortcode verbindet', [inv.slice(0, 8), ans.slice(0, 8)]);
    await H.evaluate(() => window.__p.send({ t: 'manual-ok' })); await sleep(400);
    ok((await inbox(Gs)).some(s => /manual-ok/.test(s)), 'Nachricht im Zwei-Code-Modus');
    await H.close(); await Gs.close();
  }

  console.log('I) Echter UI-Ablauf (Lobby: Create game / Join game / Raum-Code)');
  {
    const H = await mk('uiH'), Gs = await mk('uiG');
    await H.click('[data-act="host"]');
    await H.waitForSelector('[data-role="room-code"]', { timeout: 15000 });
    const uc = (await H.textContent('[data-role="room-code"]')).replace(/\s+/g, '');
    ok(/^[A-HJ-NP-Z2-9]{6}$/.test(uc), 'UI zeigt Raum-Code', uc);
    await Gs.click('[data-act="guest"]');
    await Gs.fill('[data-role="room-in"]', uc.toLowerCase());
    await Gs.click('[data-act="connect"]');
    const inGame = (p) => p.waitForFunction(() => document.querySelector('.in-game'), null, { timeout: 40000 }).then(() => true, () => false);
    const [a, b] = await Promise.all([inGame(H), inGame(Gs)]);
    ok(a && b, 'beide Seiten im Spiel (Host + Gast)');
    if (!(a && b)) { console.log('   host text:', (await H.textContent('.online-body').catch(() => '')).slice(0, 300), '\n   guest text:', (await Gs.textContent('.online-body').catch(() => '')).slice(0, 300)); }
    await H.close(); await Gs.close();

    // falscher Code im UI
    const G2 = await mk('uiG2');
    await G2.click('[data-act="guest"]'); await G2.fill('[data-role="room-in"]', 'ZZZZZZ'); await G2.click('[data-act="connect"]');
    await G2.waitForSelector('[data-role="online-err"]', { timeout: 20000 }).catch(() => {});
    const et = await G2.textContent('[data-role="online-err"]').catch(() => '');
    ok(/Room not found/.test(et), 'UI zeigt "Room not found"', et);
    ok(!!(await G2.$('[data-act="switch-way"]')), 'UI bietet den Wechsel zu den langen Codes an');
    await G2.close();
    // Server unreachable im UI (Host)
    const H3 = await mk('uiH3');
    await H3.evaluate(() => RB.Net.config({ signalUrl: 'ws://127.0.0.1:1/peerjs' }));
    await H3.click('[data-act="host"]');
    await H3.waitForSelector('[data-role="online-err"]', { timeout: 20000 }).catch(() => {});
    const et3 = await H3.textContent('[data-role="online-err"]').catch(() => '');
    ok(/Signaling server unreachable/.test(et3) && !!(await H3.$('[data-act="switch-way"]')), 'UI: Server nicht erreichbar + Wechsel-Knopf', et3);
    await H3.close();
  }

    console.log('J-M) Redundante Vermittlung: PeerJS und MQTT-Broker im Wettlauf');
  {
    const broker = await fake.startMqtt({}), broker2 = await fake.startMqtt({});
    const hung = require('net').createServer(() => {}); await new Promise(r => hung.listen(0, '127.0.0.1', r));
    const DEAD = 'ws://127.0.0.1:1/peerjs', DEADM = 'ws://127.0.0.1:1/mqtt';
    const scen = async (label, cfg, expectOnce) => {
      const H = await mk('h-' + label, cfg), Gs = await mk('g-' + label, cfg);
      const cnt = (p) => p.evaluate(() => { window.__rtc = 0; const O = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { window.__rtc++; return new O(c); }; window.RTCPeerConnection.prototype = O.prototype; });
      await cnt(H); await cnt(Gs); await setup(H, 'host'); await setup(Gs, 'guest');
      const t0 = Date.now(); const c = await H.evaluate(() => window.__p.openRoom()); const tOpen = Date.now() - t0;
      await Gs.evaluate((c) => window.__p.joinRoom(c), c);
      const o = await waitOpen(H) && await waitOpen(Gs);
      ok(o, label + ': verbunden (Raum ' + c + ', Raum offen nach ' + tOpen + ' ms)');
      await H.evaluate(() => window.__p.send({ t: 'h1' })); await Gs.evaluate(() => window.__p.send({ t: 'g1' })); await sleep(500);
      ok((await inbox(Gs)).some(x => /h1/.test(x)) && (await inbox(H)).some(x => /g1/.test(x)), label + ': Nachrichten in beide Richtungen');
      await sleep(700);
      if (expectOnce) ok(await H.evaluate(() => window.__rtc) === 1 && await Gs.evaluate(() => window.__rtc) === 1 && await H.evaluate(() => window.__opens) === 1, label + ': genau eine Verbindung (keine doppelte)', [await H.evaluate(() => window.__rtc), await Gs.evaluate(() => window.__rtc), await H.evaluate(() => window.__opens)]);
      // Neuladen des Gasts
      await Gs.reload(); await Gs.evaluate(([url, cfg]) => { RB.Net.config(Object.assign({ signalUrl: url, signalHbMs: 300, signalTimeoutMs: 3000, mqtt: [], hiMs: 1500, probeMs: 1500 }, cfg)); }, [srv.url, cfg]); await setup(Gs, 'guest');
      await Gs.evaluate((c) => window.__p.joinRoom(c), c);
      ok(await waitOpen(Gs) && await waitOpen(H, 2), label + ': nach Neuladen wieder verbunden');
      await H.evaluate(() => window.__p.send({ t: 'h2' })); await Gs.evaluate(() => window.__p.send({ t: 'g2' })); await sleep(500);
      ok((await inbox(Gs)).some(x => /h2/.test(x)) && (await inbox(H)).some(x => /g2/.test(x)), label + ': Nachrichten nach Neuladen');
      await H.close(); await Gs.close(); return c;
    };
    const base = { mqtt: [broker.url] };
    const pubs0 = broker.stats.publishes;
    await scen('PeerJS aus, MQTT an', Object.assign({}, base, { signalUrl: DEAD }));
    ok(broker.stats.publishes > pubs0, 'Signalisierung lief ueber den MQTT-Broker', broker.stats);
    const n1 = srv.log.length;
    await scen('MQTT aus, PeerJS an', { mqtt: [DEADM] });
    ok(srv.log.length > n1, 'Signalisierung lief ueber PeerJS');
    const n2 = srv.log.length, p2 = broker.stats.publishes;
    await scen('beide an (2 Broker)', { mqtt: [broker.url, broker2.url] }, true);
    ok(srv.log.length > n2 && broker.stats.publishes > p2, 'beide Wege wurden benutzt');
    ok(broker.topics.every(t => /^rbarena\/v1\/[A-Z0-9]{6}\/(host|guest)$/.test(t)), 'MQTT-Topics nach Schema', broker.topics.slice(0, 3));
    const badKeys = new Set(); srv.log.forEach(l => Object.keys(l.payload || {}).forEach(k => { if (['k', 'cid', 'sdp', 'cand', 'mid', 'sid'].indexOf(k) < 0) badKeys.add(k); }));
    ok(badKeys.size === 0, 'Signal-Payloads enthalten nur k/cid/sdp/cand/mid/sid (keine Namen, Decks o. ae.)', [...badKeys]);
    await scen('PeerJS haengt (nimmt TCP an, antwortet nie) + MQTT an', Object.assign({}, base, { signalUrl: 'ws://127.0.0.1:' + hung.address().port + '/peerjs' }));
    await broker.close(); await broker2.close(); hung.close();

    // Raum nicht gefunden, wenn beide Wege laufen -> erst nach den 'hi'-Wiederholungen
    const b3 = await fake.startMqtt({});
    const Gz = await mk('gz', { mqtt: [b3.url] }); await setup(Gz, 'guest');
    const tz = Date.now(); await Gz.evaluate(() => window.__p.joinRoom('ZZZZZZ'));
    await Gz.waitForFunction(() => window.__closed, null, { timeout: 20000 }).catch(() => {});
    const gz = await Gz.evaluate(() => ({ c: window.__closed, f: window.__p.failText }));
    ok(gz.c === 'noroom' && /Room not found/.test(gz.f) && /peerjs\+, mqtt:127\.0\.0\.1\+/.test(gz.f), 'Raum nicht gefunden (beide Wege) nach ' + (Date.now() - tz) + ' ms', gz);
    await Gz.close(); await b3.close();
    // alle Wege tot
    const Gd = await mk('gd', { signalUrl: DEAD, mqtt: [DEADM] }); await setup(Gd, 'host');
    const ed = await Gd.evaluate(() => window.__p.openRoom().then(() => 'resolved', e => e.message));
    ok(/Signaling server unreachable/.test(ed), 'alle Wege tot -> klare Meldung', ed); await Gd.close();
  }

  ok(errors.length === 0, 'keine Seitenfehler', errors.slice(0, 5));
  await browser.close(); await srv.close();
  console.log(passes + ' ok, ' + fails + ' fehlgeschlagen');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
