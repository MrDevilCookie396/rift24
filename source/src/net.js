(function (root) { const RB = root.RB = root.RB || {};
  // RB.Net - WebRTC-Transport. Zwei Wege zum Verbinden:
  //   1) Raum-Code (6 Zeichen): Vermittlung ueber einen oeffentlichen PeerJS-Server (WebSocket-Protokoll, hier schlank selbst umgesetzt).
  //      Ueber den Server laufen NUR Angebot/Antwort/ICE-Kandidaten, das Spiel selbst geht direkt von Browser zu Browser.
  //   2) Manueller Code-Austausch (Einladungs- und Antwortcode per Chat), ganz ohne Server. Rueckfallebene.
  // Gleiche Schnittstelle fuer die Session: createPeer({role}) -> {send, close, onOpen, onMessage, onClose, onState, onProgress, ...}.
  const CFG = {
    ice: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }
      // Kein oeffentlicher TURN mehr: die frueheren openrelay.metered.ca-Zugangsdaten (openrelayproject) sind laut metered.ca nicht mehr dokumentiert (jetzt Konto + API-Key noetig);
      // tote TURN-Eintraege verlangsamen nur das ICE-Gathering. Eigene Eintraege: RB.Net.config({ ice: [...] }).
    ],
    signalUrl: 'wss://0.peerjs.com/peerjs',
    // Zweiter, unabhaengiger Vermittlungsweg: MQTT 3.1.1 ueber WebSocket (oeffentliche Broker, alle parallel). Nur SDP/ICE + Zufalls-IDs laufen darueber.
    mqtt: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'], mqttPingMs: 15000, topicRoot: 'rbarena/v1/', muxGraceMs: 1500, hiMs: 4000, signalKey: 'peerjs', prefix: 'rbarena-',
    pingMs: 5000, deadMs: 30000,          // Herzschlag (Datenkanal)
    gatherMs: 6000,                       // max. Wartezeit auf ICE-Kandidaten
    waitMs: 60 * 60 * 1000,               // so lange wartet ein Gastgeber auf Antwortcode bzw. Mitspieler (beliebig lang im Sinne des Messenger-Austauschs)
    connectMs: 45000,                     // so lange darf der eigentliche Verbindungsaufbau dauern, nachdem beide Seiten alles haben
    graceMs: 12000,                       // 'disconnected' heilt oft von selbst
    probeMs: 2500, signalTimeoutMs: 10000, signalHbMs: 5000, retryMax: 8
  };
  const REASON_TEXT = {
    noroom: 'Room not found – check the room code (the host must keep the game page open) or use the long codes instead',
    noserver: 'Signaling server unreachable – check your internet connection (or a firewall/VPN blocking WebSockets) or use the long codes instead',
    busy: 'The room is already taken by another player',
    wait: 'Nothing happened for too long – the connection attempt was cancelled, please start again',
    connect: 'Direct connection blocked by the network (firewall, company Wi-Fi or mobile data?) – turn off VPN, switch networks, try again or use the long codes instead',
    timeout: 'Timeout – no answer from the opponent for over 30 seconds',
    failed: 'The connection was interrupted', disconnected: 'The connection was interrupted', error: 'Connection error',
    server: 'The signaling server refused the connection (invalid key or server full) – try again later or use the long codes instead', taken: 'This room code is already in use – please try again'
  };
  const CHUNK = 20000;          // Zeichen pro Teil (<= ~60 KB auch bei UTF-8)
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // ohne 0/O/1/I

  function isSupported() { return typeof RTCPeerConnection !== 'undefined'; }
  const rnd = (n, alpha) => {
    let s = '', a = new Uint8Array(n);
    try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); }
    for (let i = 0; i < n; i++) s += alpha[a[i] % alpha.length];
    return s;
  };
  const genCode = () => rnd(6, ALPHA);
  const normCode = (c) => String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '').replace(/I/g, '');
  const validCode = (c) => c.length === 6 && [...c].every(ch => ALPHA.indexOf(ch) >= 0);

  // ---- Code-Kodierung -------------------------------------------------------------------------
  // 'RB2-' = minimierte SDP + deflate-raw + base64url, 'RB3-' = minimierte SDP ohne Kompression (Browser ohne CompressionStream),
  // 'RB1-'/'RB0-' = volle SDP (alt bzw. Rueckfall, wenn die SDP nicht minimierbar ist).
  const hasCS = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined' && typeof Blob !== 'undefined';
  function toB64u(bytes) {
    let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64u(str) {
    const b = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    const out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out;
  }
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  // SDP -> kompaktes Array (oder null, wenn die SDP etwas Unerwartetes enthaelt -> dann volle SDP senden)
  function minimize(sdp) {
    const L = String(sdp).split(/\r?\n/).filter(Boolean);
    const ms = L.filter(l => l.indexOf('m=') === 0);
    if (ms.length !== 1 || !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(ms[0])) return null;   // Chrome setzt nach dem Gathering den Port des ersten Kandidaten ein
    const get = (p) => { const l = L.find(x => x.indexOf(p) === 0); return l ? l.slice(p.length) : null; };
    const u = get('a=ice-ufrag:'), p = get('a=ice-pwd:'), fp = get('a=fingerprint:'), setup = get('a=setup:'), mid = get('a=mid:'), port = get('a=sctp-port:'), max = get('a=max-message-size:');
    if (!u || !p || !fp || !setup || mid === null || !port || L.some(l => l === 'a=ice-lite')) return null;
    const fm = /^([\w-]+) ([0-9A-Fa-f:]+)$/.exec(fp); if (!fm) return null;
    const seen = {}; let relays = 0; const cands = [];
    L.forEach(l => {
      if (l.indexOf('a=candidate:') !== 0) return;
      let c = l.slice(12); const gi = c.indexOf(' generation'); if (gi > 0) c = c.slice(0, gi);
      if (/ tcp /i.test(c) || /\sfe80:/i.test(c) || seen[c]) return;       // TCP-Kandidaten und Link-Local bringen nichts
      if (/ typ relay/.test(c) && relays++ >= 1) return;                     // ein Relay-Kandidat genuegt (Code bleibt kurz)
      seen[c] = 1; cands.push(c);
    });
    return [u, p, fm[1], fm[2].replace(/:/g, ''), setup, mid, port, max || '', cands];
  }
  function restore(a) {
    const hex = a[3].toUpperCase().match(/.{2}/g).join(':');
    const o = ['v=0', 'o=- ' + (Math.floor(Math.random() * 9e15) + 1e15) + ' 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE ' + a[5], 'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=ice-ufrag:' + a[0], 'a=ice-pwd:' + a[1], 'a=fingerprint:' + a[2] + ' ' + hex,
      'a=setup:' + a[4], 'a=mid:' + a[5], 'a=sctp-port:' + a[6]];
    if (a[7]) o.push('a=max-message-size:' + a[7]);
    (a[8] || []).forEach(c => o.push('a=candidate:' + c + ' generation 0'));
    o.push('a=end-of-candidates');
    return o.join('\r\n') + '\r\n';
  }
  async function encode(type, sdp) {
    const mini = minimize(sdp), cs = hasCS();
    const raw = new TextEncoder().encode(JSON.stringify(mini ? [type].concat(mini) : { t: type, sdp }));
    if (cs) return (mini ? 'RB2-' : 'RB1-') + toB64u(await pipe(raw, new CompressionStream('deflate-raw')));
    return (mini ? 'RB3-' : 'RB0-') + toB64u(raw);
  }
  // Liefert { type: 'o'|'a', sdp }. Wirft verstaendliche deutsche Fehler.
  async function decodeAny(code) {
    const bad = (why) => new Error('Invalid code' + (why ? ' – ' + why : '') + '. Please paste the code completely and unchanged.');
    const c = String(code == null ? '' : code).replace(/\s+/g, '');
    const m = /^(RB[0-3])-([A-Za-z0-9_-]+)$/.exec(c);
    if (!m) throw bad();
    let obj;
    try {
      let bytes = fromB64u(m[2]);
      if (m[1] === 'RB1' || m[1] === 'RB2') {
        if (!hasCS()) throw new Error('Invalid code – this browser cannot decompress it (please use Chrome, Edge or Firefox).');
        bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
      }
      obj = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { if (/browser/.test(e.message)) throw e; throw bad(); }
    if (Array.isArray(obj)) {
      if ((obj[0] !== 'o' && obj[0] !== 'a') || obj.length !== 10 || !Array.isArray(obj[9])) throw bad();
      try { return { type: obj[0], sdp: restore(obj.slice(1)) }; } catch (e) { throw bad(); }
    }
    if (!obj || (obj.t !== 'o' && obj.t !== 'a') || typeof obj.sdp !== 'string') throw bad();
    return { type: obj.t, sdp: obj.sdp };
  }
  async function decode(code, expected) {
    const r = await decodeAny(code);
    if (r.type !== expected) throw new Error(expected === 'o'
      ? 'Invalid code – this is a reply code, but the invitation code is needed here.'
      : 'Invalid code – this is an invitation code, but the reply code is needed here.');
    return r.sdp;
  }

  // ---- Vermittlungsserver (PeerJS-Protokoll) -------------------------------------------------------
  // Verbindung: wss://<server>/peerjs?key=peerjs&id=<ID>&token=<zufall>; Server antwortet {type:'OPEN'} bzw. {type:'ID-TAKEN'} (gleiche ID, anderer Token),
  // {type:'INVALID-KEY'} (falscher key) oder {type:'ERROR',payload:{msg}} (fehlende Parameter / Serverlimit). Gleiche ID + gleicher Token = Wiederanbindung (Socket ersetzt).
  // Der Server wertet nur type/dst aus (setzt src selbst) und reicht payload unveraendert weiter; er kennt OFFER, ANSWER, CANDIDATE, LEAVE, EXPIRE, HEARTBEAT.
  // Nachrichten {type:'OFFER'|'ANSWER'|'CANDIDATE', dst, payload} werden mit 'src' an das Ziel weitergereicht, {type:'HEARTBEAT'} alle 5 s.
  // Ist das Ziel nicht verbunden, antwortet der Server nach ~5 s mit {type:'EXPIRE', src: <Ziel>}.
  function openSignal(id, onMsg) {
    return new Promise((resolve, reject) => {
      const sig = { id, name: 'peerjs', up: false, closed: false, ws: null, send, close };
      let hb = null, rt = null, first = true, attempt = 0, to = null;
      const token = rnd(16, 'abcdefghijklmnopqrstuvwxyz0123456789');      // pro Verbindung konstant: Wiederanbindung nach Socket-Abbruch uebernimmt die ID statt ID-TAKEN
      const URLf = () => CFG.signalUrl + '?key=' + encodeURIComponent(CFG.signalKey) + '&id=' + encodeURIComponent(id) + '&token=' + token;
      const err = (code, text) => { const e = new Error(text); e.code = code; return e; };
      function send(type, dst, payload) { try { if (sig.ws && sig.ws.readyState === 1) sig.ws.send(JSON.stringify({ type, dst, payload })); } catch (e) { /* ignore */ } }
      function stop() { clearInterval(hb); clearTimeout(to); sig.up = false; }
      function close() { sig.closed = true; stop(); clearTimeout(rt); try { if (sig.ws) sig.ws.close(); } catch (e) { /* ignore */ } }
      function retry() {
        clearTimeout(rt); if (sig.closed) return;
        rt = setTimeout(connect, Math.min(1000 * Math.pow(2, attempt++), 10000));
      }
      function fail(e) { stop(); if (first) { sig.closed = true; first = false; try { sig.ws && sig.ws.close(); } catch (x) { /* ignore */ } reject(e); } else retry(); }
      function connect() {
        if (sig.closed) return;
        let ws;
        try { ws = new (CFG.WebSocket || WebSocket)(URLf()); } catch (e) { return fail(err('noserver', 'Signaling server unreachable.')); }
        sig.ws = ws; clearTimeout(to); sig.lastErr = null;
        to = setTimeout(() => { if (sig.ws === ws) { try { ws.close(); } catch (e) { /* ignore */ } } }, CFG.signalTimeoutMs);
        ws.onmessage = (ev) => {
          let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
          if (!m || typeof m !== 'object') return;
          if (m.type === 'OPEN') {
            clearTimeout(to); attempt = 0; sig.up = true; clearInterval(hb); hb = setInterval(() => send('HEARTBEAT'), CFG.signalHbMs);
            if (first) { first = false; resolve(sig); }
          } else if (m.type === 'ID-TAKEN') {
            if (first) { sig.closed = true; stop(); try { ws.close(); } catch (e) { /* ignore */ } first = false; reject(err('taken', 'This room code is already in use.')); }
            else { try { ws.close(); } catch (e) { /* ignore */ } }
          } else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') {
            if (first) { sig.closed = true; stop(); first = false; try { ws.close(); } catch (e) { /* ignore */ } reject(err('server', 'The signaling server refused the connection' + (m.payload && m.payload.msg ? ' (' + m.payload.msg + ')' : '') + ' – try again later or use the long codes instead ("Exchange codes manually" below).')); }
          } else { try { onMsg(m); } catch (e) { if (typeof console !== 'undefined') console.error(e); } }
        };
        let dead = false;     // onerror und onclose koennen beide (oder, je nach Browser, nur eines) kommen
        const gone = () => { if (dead || sig.ws !== ws) return; dead = true; stop(); if (sig.closed) return; sig.lastErr = 'socket closed'; if (first) fail(err('noserver', 'Signaling server unreachable.')); else retry(); };
        ws.onclose = gone; ws.onerror = gone;
      }
      connect();
    });
  }


  // ---- Zweiter Weg: MQTT 3.1.1 ueber WebSocket (Subprotokoll "mqtt"), QoS 0 -------------------------------
  // CONNECT/CONNACK, SUBSCRIBE/SUBACK, PUBLISH, PINGREQ/PINGRESP. Topic: <topicRoot><raum>/host bzw. /guest. Nachricht: {t:type, s:src, d:dst, p:payload}.
  const cat = (arr) => { let n = 0; arr.forEach(a => { n += a.length; }); const o = new Uint8Array(n); let k = 0; arr.forEach(a => { o.set(a, k); k += a.length; }); return o; };
  const utf = (str) => { const b = new TextEncoder().encode(str); return cat([Uint8Array.of(b.length >> 8, b.length & 255), b]); };
  function mqttPkt(b0, parts) {
    const body = cat(parts); const rl = []; let n = body.length;
    do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; rl.push(d); } while (n > 0);
    return cat([Uint8Array.of(b0), Uint8Array.from(rl), body]);
  }
  function openMqtt(url, id, topic, onMsg) {
    return new Promise((resolve, reject) => {
      const t = { name: 'mqtt:' + (/\/\/([^/:]+)/.exec(url) || [0, url])[1], up: false, closed: false, ws: null, publish, close };
      let first = true, rt = null, to = null, pg = null, attempt = 0, buf = new Uint8Array(0);
      const cid = 'rb-' + rnd(16, 'abcdefghijklmnopqrstuvwxyz0123456789');
      const wsend = (ws, p) => { try { if (ws.readyState === 1) ws.send(p); } catch (e) { /* ignore */ } };
      function stop() { clearInterval(pg); clearTimeout(to); t.up = false; }
      function close() { t.closed = true; stop(); clearTimeout(rt); try { if (t.ws) { wsend(t.ws, Uint8Array.of(0xE0, 0)); t.ws.close(); } } catch (e) { /* ignore */ } }
      function publish(top, obj) { if (t.up && t.ws) wsend(t.ws, mqttPkt(0x30, [utf(top), new TextEncoder().encode(JSON.stringify(obj))])); }
      function fail(e) { stop(); if (first) { first = false; t.closed = true; try { t.ws && t.ws.close(); } catch (x) { /* ignore */ } reject(e); } else if (!t.closed) { clearTimeout(rt); rt = setTimeout(connect, Math.min(1000 * Math.pow(2, attempt++), 15000)); } }
      function connect() {
        if (t.closed) return;
        let ws; buf = new Uint8Array(0);
        try { ws = new (CFG.WebSocket || WebSocket)(url, 'mqtt'); ws.binaryType = 'arraybuffer'; } catch (e) { return fail(new Error('mqtt unreachable')); }
        t.ws = ws; clearTimeout(to);
        to = setTimeout(() => { if (t.ws === ws && !t.up) { try { ws.close(); } catch (e) { /* ignore */ } } }, CFG.signalTimeoutMs);
        let dead = false;
        const gone = () => { if (dead || t.ws !== ws) return; dead = true; stop(); if (!t.closed) fail(new Error('mqtt unreachable')); };
        ws.onclose = gone; ws.onerror = gone;
        ws.onopen = () => wsend(ws, mqttPkt(0x10, [Uint8Array.of(0, 4, 77, 81, 84, 84, 4, 2, 0, 60), utf(cid)]));
        ws.onmessage = (ev) => {
          if (!(ev.data instanceof ArrayBuffer)) return;
          buf = cat([buf, new Uint8Array(ev.data)]);
          for (;;) {
            if (buf.length < 2) return;
            let i = 1, mult = 1, len = 0, b;
            do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mult; mult *= 128; } while ((b & 128) && i < 5);
            if (buf.length < i + len) return;
            const b0 = buf[0], pk = buf.slice(i, i + len); buf = buf.slice(i + len);
            const ty = b0 >> 4;
            if (ty === 2) {          // CONNACK
              if (pk[1] !== 0) { try { ws.close(); } catch (e) { /* ignore */ } return; }
              wsend(ws, mqttPkt(0x82, [Uint8Array.of(0, 1), utf(topic), Uint8Array.of(0)]));
            } else if (ty === 9) {   // SUBACK
              if (pk[2] > 2) { try { ws.close(); } catch (e) { /* ignore */ } return; }
              clearTimeout(to); attempt = 0; t.up = true; clearInterval(pg);
              pg = setInterval(() => wsend(ws, Uint8Array.of(0xC0, 0)), CFG.mqttPingMs);
              if (first) { first = false; resolve(t); }
            } else if (ty === 3) {   // PUBLISH
              const tl = (pk[0] << 8) | pk[1]; let off = 2 + tl; if ((b0 >> 1) & 3) off += 2;
              let m = null; try { m = JSON.parse(new TextDecoder().decode(pk.slice(off))); } catch (e) { m = null; }
              if (m && typeof m === 'object' && m.d === id && typeof m.t === 'string') { try { onMsg({ type: m.t, src: m.s, payload: m.p || {} }); } catch (e) { if (typeof console !== 'undefined') console.error(e); } }
            }
          }
        };
      }
      connect();
    });
  }

  // ---- Vermittlung ueber alle Wege gleichzeitig ------------------------------------------------------
  // PeerJS und MQTT-Broker laufen parallel. Gesendet wird ueber jeden verbundenen Weg, jede Nachricht traegt eine Zufalls-ID (mid): Duplikate werden verworfen.
  function openMux(id, role, room, onMsg) {
    return new Promise((resolve, reject) => {
      const mux = { id, closed: false, entries: [], send, close, anyUp, otherUp, summary };
      const seen = new Set(), order = [];
      const base = CFG.topicRoot + room + '/';
      const deliver = (m) => {
        const mid = m && m.payload && m.payload.mid;
        if (mid) { if (seen.has(mid)) return; seen.add(mid); order.push(mid); if (order.length > 500) seen.delete(order.shift()); }
        onMsg(m);
      };
      const specs = [];
      if (CFG.signalUrl) specs.push({ name: 'peerjs', open: () => openSignal(id, deliver) });
      (CFG.mqtt || []).forEach(u => specs.push({ name: 'mqtt', url: u, open: () => openMqtt(u, id, base + role, deliver) }));
      mux.entries = specs.map(sp => ({ sp, t: null, tried: false, fatal: false, err: null, att: 0, rt: null }));
      let settled = false, graceT = null;
      function anyUp() { return mux.entries.some(e => e.t && e.t.up); }
      function otherUp() { return mux.entries.some(e => e.sp.name !== 'peerjs' && e.t && e.t.up); }
      function summary() { return mux.entries.map(e => (e.sp.name === 'peerjs' ? 'peerjs' : e.t ? e.t.name : 'mqtt:' + (/\/\/([^/:]+)/.exec(e.sp.url) || [0, '?'])[1]) + (e.t && e.t.up ? '+' : '-')).join(', '); }
      function topicOf(dst) { return base + (String(dst).indexOf(CFG.prefix) === 0 ? 'host' : 'guest'); }
      function send(type, dst, payload) {
        const pl = Object.assign({ mid: rnd(12, ALPHA) }, payload);
        mux.entries.forEach(e => { if (!e.t || !e.t.up) return; try { if (e.sp.name === 'peerjs') e.t.send(type, dst, pl); else e.t.publish(topicOf(dst), { t: type, s: id, d: dst, p: pl }); } catch (x) { /* ignore */ } });
      }
      function close() { mux.closed = true; clearTimeout(graceT); mux.entries.forEach(e => { clearTimeout(e.rt); if (e.t) { try { e.t.close(); } catch (x) { /* ignore */ } } }); }
      function done(ok, e) { if (settled) return; settled = true; clearTimeout(graceT); if (ok) resolve(mux); else { close(); reject(e); } }
      function check() {
        if (settled) return;
        const all = mux.entries.every(x => x.tried);
        if (anyUp()) { if (all || role !== 'host') done(true); else if (!graceT) graceT = setTimeout(() => done(true), CFG.muxGraceMs); return; }
        if (all) {
          const hard = mux.entries.find(x => x.err && (x.err.code === 'server' || x.err.code === 'taken')) || mux.entries.find(x => x.err);
          done(false, hard && hard.err && hard.err.code !== 'noserver' ? hard.err : Object.assign(new Error('Signaling server unreachable.'), { code: 'noserver' }));
        }
      }
      function run(e) {
        if (mux.closed) return;
        e.sp.open().then(t => {
          e.t = t; e.tried = true; e.err = null;
          if (mux.closed) { t.close(); return; }
          check();
        }, err => {
          e.tried = true; e.err = err;
          if (err && err.code === 'taken' && !settled) return done(false, err);          // Raum-Code schon vergeben (PeerJS-ID-TAKEN)
          if (err && err.code === 'server') e.fatal = true;
          check();
          if (!e.fatal && !mux.closed) e.rt = setTimeout(() => run(e), Math.min(2000 * Math.pow(2, e.att++), 30000));
        });
      }
      if (!mux.entries.length) return reject(Object.assign(new Error('Signaling server unreachable.'), { code: 'noserver' }));
      mux.entries.forEach(run);
    });
  }

  // ---- Peer ----------------------------------------------------------------------------------
  function createPeer(opts) {
    opts = opts || {};
    const role = opts.role === 'guest' ? 'guest' : 'host';
    const peer = { role, state: 'new', room: null, via: null, failText: '', detail: '', onOpen: null, onMessage: null, onClose: null, onState: null, onProgress: null };
    let pc = null, dc = null, queue = [], parts = {}, msgId = 0, last = 0, hb = null, discT = null, waitT = null, connT = null, hiT = null, rcT = null;
    let ended = false, everOpened = false, sig = null, remoteSet = false, pendingCand = [], remote = null, hiTries = 0, recon = false, rtries = 0;

    const fire = (fn, a) => { try { if (typeof peer[fn] === 'function') peer[fn](a); } catch (e) { if (typeof console !== 'undefined') console.error(e); } };
    function setState(s) { if (peer.state === s) return; peer.state = s; fire('onState', s); }
    function progress(t) { peer.detail = t; fire('onProgress', t); }
    function dropConn() {
      clearInterval(hb); clearTimeout(discT); clearTimeout(connT); clearTimeout(hiT);
      const d = dc, p = pc; dc = null; pc = null;
      if (fdc) { fdc.onmessage = fdc.onclose = null; try { fdc.close(); } catch (e) { /* ignore */ } fdc = null; }
      if (d) { d.onopen = d.onclose = d.onerror = d.onmessage = null; try { d.close(); } catch (e) { /* ignore */ } }
      if (p) { p.onconnectionstatechange = p.onicecandidate = p.ondatachannel = null; try { p.close(); } catch (e) { /* ignore */ } }
      parts = {}; remoteSet = false; pendingCand = [];
    }
    function finish(state, reason) {          // endgültiges Ende, nur einmal
      if (ended) return; ended = true;
      clearTimeout(waitT); clearTimeout(rcT);
      peer.failText = (REASON_TEXT[reason] || '') + (reason === 'closed' || reason === 'bye' ? '' : ' [' + diag() + ']');   // Diagnose vor dem Abbau von Verbindung und Signalserver
      dropConn();
      if (sig) { try { sig.close(); } catch (e) { /* ignore */ } sig = null; }
      queue = [];
      setState(state); fire('onClose', reason);
    }
    // Kurzdiagnose fuer Fehlermeldungen: Zustand von Vermittlungsserver und Direktverbindung
    let sigEver = false, iceState = '-', lastSigErr = '';
    function diag() {
      let host = ''; try { host = new URL(String(CFG.signalUrl).replace(/^ws/, 'http')).host; } catch (e) { host = String(CFG.signalUrl); }
      const sg = peer.via !== 'room' ? 'n/a' : (sigEver ? (sig && !sig.closed && sig.anyUp() ? 'connected' : 'lost') : 'never connected') + ' (' + (sig ? sig.summary() : host) + ')';
      return peer.via === 'room' ? 'signaling: ' + sg + ', direct link: ' + iceState + (lastSigErr ? ', ' + lastSigErr : '') : 'direct link: ' + iceState;
    }
    peer.diag = diag;
    const raw = (o) => { try { dc.send(JSON.stringify(o)); } catch (e) { /* ignore */ } };
    const need = (cond, msg) => { if (!cond) throw new Error(msg); };

    function makePC() {
      if (!isSupported()) throw new Error('This browser does not support WebRTC (please use Chrome, Edge or Firefox).');
      const mine = pc = new RTCPeerConnection({ iceServers: CFG.ice });
      pc.onconnectionstatechange = () => {
        if (pc !== mine) return;
        const s = mine.connectionState; iceState = s;
        if (s === 'connected') { clearTimeout(discT); }
        else if (s === 'failed') { if (peer.state === 'open') lost('failed'); else progress('Direct connection not possible yet – still trying …'); }
        else if (s === 'disconnected') { if (peer.state === 'open') { clearTimeout(discT); discT = setTimeout(() => lost('disconnected'), CFG.graceMs); } }
        else if (s === 'closed' && peer.state === 'open') lost('closed');
      };
      return mine;
    }
    // Zweiter, unzuverlaessiger Kanal (unordered, maxRetransmits 0) nur fuer fluechtige Presence-Daten (Cursor): kein Rueckstau, keine Wiederholung
    let fdc = null;
    function bindFast(ch) {
      fdc = ch;
      ch.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m && typeof m === 'object' && m.t === 'pres') { last = Date.now(); fire('onMessage', m); } };
      ch.onclose = () => { if (fdc === ch) fdc = null; };
    }
    const makeFast = () => { try { bindFast(pc.createDataChannel('rbp', { ordered: false, maxRetransmits: 0 })); } catch (e) { /* ignore */ } };
    const onDC = (e) => { if (e.channel && e.channel.label === 'rbp') bindFast(e.channel); else bindChannel(e.channel); };
    peer.sendFast = (o) => { if (!fdc || fdc.readyState !== 'open' || peer.state !== 'open') return false; try { fdc.send(JSON.stringify(o)); return true; } catch (e) { return false; } };
    function bindChannel(ch) {
      dc = ch;
      dc.onopen = () => {
        if (dc !== ch) return;
        clearTimeout(waitT); clearTimeout(connT); clearTimeout(hiT); clearTimeout(rcT);
        last = Date.now(); setState('open'); progress('Connected.');
        const was = everOpened; everOpened = true; recon = false; rtries = 0;
        clearInterval(hb);
        hb = setInterval(() => {
          if (Date.now() - last > CFG.deadMs) return lost('timeout');
          raw({ __ping: 1 });
        }, CFG.pingMs);
        if (peer.room && sig && role === 'guest') { try { sig.close(); } catch (e) { /* ignore */ } sig = null; }   // Vermittlung wird nicht mehr gebraucht
        let q = queue; queue = [];
        if (was) q = q.filter(x => x && x.t === 'chat');       // nach Neuverbindung: veraltete Ansichten/Aktionen verwerfen (der Host sendet den vollen Stand neu)
        q.forEach(send);
        fire('onOpen');
      };
      dc.onclose = () => { if (dc === ch) lost('closed'); };
      dc.onerror = () => {};
      dc.onmessage = (ev) => {
        last = Date.now();
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m !== 'object') return;
        if (m.__ping) return raw({ __pong: 1 });
        if (m.__pong) return;
        if (m.__c !== undefined) {              // Teilnachricht sammeln
          for (const k of Object.keys(parts)) if (+k < m.__c) delete parts[k];   // geordneter Kanal: aeltere unvollstaendige Nachrichten sind verloren
          const p = parts[m.__c] || (parts[m.__c] = []);
          p[m.i] = m.d;
          if (p.filter(x => x !== undefined).length === m.n) {
            delete parts[m.__c];
            try { m = JSON.parse(p.join('')); } catch (e) { return; }
          } else return;
        }
        fire('onMessage', m);
      };
    }
    // Verbindung nach dem Oeffnen verloren: im Raum-Modus automatisch neu aufbauen, sonst Ende (Session bietet "Neu verbinden")
    function lost(reason) {
      if (ended || recon) return;
      if (peer.room && everOpened && !userClosed()) return autoReconnect(reason);
      finish(reason === 'closed' ? 'closed' : 'failed', reason);
    }
    let _uc = false; const userClosed = () => _uc;
    function autoReconnect(reason) {
      recon = true; dropConn(); setState('reconnecting');
      progress('Connection interrupted – reconnecting automatically …');
      clearTimeout(waitT); waitT = setTimeout(() => finish('failed', 'timeout'), CFG.waitMs);
      if (role === 'host') { ensureSig().then(() => progress('Waiting for the opponent to come back …'), () => finish('failed', 'noserver')); return; }
      guestTry(reason);
    }
    function guestTry(reason) {
      if (ended) return;
      if (rtries >= CFG.retryMax) return finish('failed', reason || 'timeout');
      rtries++; hiTries = 0;
      dropConn(); progress('Reconnecting (attempt ' + rtries + ' of ' + CFG.retryMax + ') …');
      ensureSig().then(() => {
        sendHi();
        clearTimeout(rcT); rcT = setTimeout(() => { if (!ended && peer.state !== 'open') guestTry(reason); }, 20000 + rtries * 2000);
      }, () => { clearTimeout(rcT); rcT = setTimeout(() => guestTry(reason), Math.min(2000 * rtries, 10000)); });
    }
    function ensureSig() {
      if (sig && !sig.closed) return Promise.resolve(sig);
      const id = role === 'host' ? CFG.prefix + peer.room : 'rbg-' + rnd(10, ALPHA);
      let tries = 0;
      const go = () => openMux(id, role, peer.room, onSignal).then(s => { if (ended) { s.close(); return s; } sig = s; sigEver = true; return s; },
        e => { lastSigErr = e && e.message || '';  if (e.code === 'taken' && role === 'host' && tries++ < 6) return new Promise(r => setTimeout(r, 2500)).then(go); throw e; });
      return go();
    }
    const hostId = () => CFG.prefix + peer.room;
    // Kennung dieses Browser-Tabs (ueberlebt Neuladen): so erkennt der Host, dass derselbe Gast zurueckkommt
    const mySid = () => { try { let v = sessionStorage.getItem('rb.sid'); if (!v) { v = rnd(12, ALPHA); sessionStorage.setItem('rb.sid', v); } return v; } catch (e) { return peer._sid || (peer._sid = rnd(12, ALPHA)); } };

    // ---- Raum: Nachrichten vom Vermittlungsserver ----
    let curGuest = null, cid = 0; const early = [];
    function onSignal(m) {
      if (ended) return;
      const p = m.payload || {};
      if (m.type === 'EXPIRE') {      // Ziel nicht (mehr) beim Server angemeldet
        if (role === 'guest' && m.src === hostId() && peer.state !== 'open' && !remote && !recon && sig && !sig.otherUp()) finish('failed', 'noroom');   // mit weiterem Weg (MQTT) entscheidet erst die Wiederholung von 'hi'
        return;
      }
      if (role === 'host') {
        if (m.type === 'OFFER' && p.k === 'hi') return onHi(m.src, p.sid);
        if (m.src !== curGuest || p.cid !== cid) return;
        if (m.type === 'ANSWER' && p.k === 'answer') {
          if (!pc || remoteSet) return;
          pc.setRemoteDescription({ type: 'answer', sdp: p.sdp }).then(() => { remoteSet = true; flushCand(); }, () => progress('The opponent\'s answer is invalid.'));
        } else if (m.type === 'CANDIDATE' && p.k === 'cand') addCand(p.cand);
      } else {
        if (m.src !== hostId()) return;
        if (m.type === 'OFFER' && p.k === 'offer') return guestAnswer(p);
        if (m.type === 'OFFER' && p.k === 'busy') return finish('failed', 'busy');
        if (m.type === 'CANDIDATE' && p.k === 'cand') { if (p.cid === cid && remote) addCand(p.cand); else { early.push(p); if (early.length > 60) early.shift(); } }   // Kandidat kann ueber einen anderen Weg vor dem Angebot eintreffen
      }
    }
    function addCand(c) {
      if (!c) return;
      if (!remoteSet) { pendingCand.push(c); return; }
      try { pc.addIceCandidate(c).catch(() => {}); } catch (e) { /* ignore */ }
    }
    function flushCand() { const l = pendingCand; pendingCand = []; l.forEach(addCand); }
    function sendCands(dst, id) {
      pc.onicecandidate = (ev) => { if (ev.candidate && sig) sig.send('CANDIDATE', dst, { k: 'cand', cid: id, cand: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate }); };
    }
    function startConnectTimer(final) {
      clearTimeout(connT);
      connT = setTimeout(() => {
        if (ended || peer.state === 'open') return;
        if (role === 'host' && peer.room) { dropConn(); curGuest = null; setState('waiting'); progress('Direct connection to the opponent failed (firewall/mobile data?). Waiting for a new attempt …'); return; }
        if (recon) return guestTry('connect');
        finish('failed', 'connect');
      }, CFG.connectMs);
      void final;
    }
    // Gast meldet sich ('hi'). Ist schon ein Gast verbunden, kann das dessen Neuladen/Netzwechsel sein (der alte Kanal stirbt erst nach Sekunden):
    // gleiche Browser-Kennung (sid) -> sofort uebernehmen; sonst den alten Kanal kurz anpingen und nur bei Antwort "besetzt" melden.
    let curSid = '', probing = false;
    function onHi(src, sid) {
      if (peer.state !== 'open' || src === curGuest || !pc) return hostBegin(src, sid);
      if (sid && sid === curSid) return hostBegin(src, sid);
      if (probing) return;
      probing = true; const before = last; raw({ __ping: 1 });
      setTimeout(() => {
        probing = false; if (ended) return;
        if (peer.state === 'open' && last > before) { if (sig) sig.send('OFFER', src, { k: 'busy' }); } else hostBegin(src, sid);
      }, CFG.probeMs);
    }
    // Host: Gast meldet sich ('hi') -> Angebot erzeugen und senden
    async function hostBegin(src, sid) {
      try {
        dropConn(); curGuest = src; curSid = sid || ''; const id = ++cid;
        progress('Opponent found – setting up the connection …'); if (peer.state !== 'reconnecting') setState('connecting');
        makePC(); bindChannel(pc.createDataChannel('rb', { ordered: true })); makeFast();
        sendCands(src, id);
        await pc.setLocalDescription(await pc.createOffer());
        if (ended || !pc) return;
        sig && sig.send('OFFER', src, { k: 'offer', cid: id, sdp: pc.localDescription.sdp });
        startConnectTimer();
      } catch (e) { progress('Connection setup failed – waiting for a new attempt …'); dropConn(); }
    }
    // Gast: Angebot erhalten -> Antwort erzeugen und senden
    async function guestAnswer(p) {
      if (peer.state === 'open') return;
      try {
        clearTimeout(hiT); clearTimeout(rcT); dropConn(); remote = p; cid = p.cid; early.splice(0).filter(x => x.cid === cid).forEach(x => pendingCand.push(x.cand));
        progress('Room found – setting up the connection …'); setState(recon ? 'reconnecting' : 'connecting');
        makePC(); pc.ondatachannel = onDC;
        sendCands(hostId(), cid);
        await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp }); remoteSet = true; flushCand();
        await pc.setLocalDescription(await pc.createAnswer());
        if (ended || !pc) return;
        sig && sig.send('ANSWER', hostId(), { k: 'answer', cid, sdp: pc.localDescription.sdp });
        startConnectTimer();
      } catch (e) { progress('Connection setup failed.'); dropConn(); if (recon) { /* guestTry-Zeitgeber uebernimmt */ } else finish('failed', 'error'); }
    }
    function sendHi() {
      if (ended || !sig || peer.state === 'open') return;
      hiTries++; remote = null;
      sig.send('OFFER', hostId(), { k: 'hi', sid: mySid() });
      clearTimeout(hiT);
      hiT = setTimeout(() => { if (ended || peer.state === 'open' || remote) return; if (hiTries >= 3 && !recon) finish('failed', 'noroom'); else if (!recon) sendHi(); }, CFG.hiMs);
    }

    // ---- API: Raum-Code ----
    async function openRoom(code) {
      need(role === 'host', 'Only the host can open a room.');
      need(peer.state === 'new', 'The room has already been opened or the connection has ended.');
      setState('gathering'); peer.via = 'room'; progress('Connecting to the signaling server …');
      let want = code ? normCode(code) : '';
      if (want && !validCode(want)) want = '';
      try {
        let lastErr = null;
        for (let i = 0; i < 6 && !sig; i++) {
          peer.room = want || genCode();
          try { await ensureSig(); } catch (e) { lastErr = e; if (e.code === 'taken' && !want) continue; throw e; }
        }
        if (!sig) throw lastErr || new Error('The room could not be opened.');
        if (ended) throw new Error('The connection has ended.');
        RB.Net._resume = { role, code: peer.room };
        setState('waiting'); progress('Room code ' + peer.room + ' – waiting for your opponent …');
        clearTimeout(waitT); waitT = setTimeout(() => finish('failed', 'wait'), CFG.waitMs);
        return peer.room;
      } catch (e) { const r = e && (e.code === 'taken' || e.code === 'noserver' || e.code === 'server') ? e.code : 'error'; finish('failed', r); throw noServerMsg(e); }
    }
    async function joinRoom(code) {
      need(role === 'guest', 'Only the guest can join a room.');
      need(peer.state === 'new', 'Joining is already in progress or the connection has ended.');
      const c = normCode(code);
      if (!validCode(c)) throw new Error('The room code has 6 characters (letters and digits), e.g. K7M2QX.');
      peer.room = c; peer.via = 'room'; setState('gathering'); progress('Connecting to the signaling server …');
      try {
        await ensureSig();
        if (ended) throw new Error('The connection has ended.');
        RB.Net._resume = { role, code: c };
        setState('connecting'); progress('Looking for room ' + c + ' …');
        clearTimeout(waitT); waitT = setTimeout(() => finish('failed', 'wait'), CFG.waitMs);
        sendHi();
      } catch (e) { finish('failed', e && (e.code === 'noserver' || e.code === 'server' || e.code === 'taken') ? e.code : 'error'); throw noServerMsg(e); }
    }
    const noServerMsg = (e) => (e && e.code === 'noserver') ? new Error('Signaling server unreachable – check your internet connection or use the long codes instead ("Exchange codes manually" below).') : e;

    // ---- API: manueller Code-Austausch ----
    // Wartet auf vollständiges ICE-Gathering (max. gatherMs), liefert dann die lokale SDP
    function gathered() {
      return new Promise((res) => {
        const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', chk); res(pc.localDescription.sdp); };
        const chk = () => { if (pc.iceGatheringState === 'complete') done(); };
        const t = setTimeout(done, CFG.gatherMs);
        pc.addEventListener('icegatheringstatechange', chk); chk();
      });
    }
    async function createInvite() {
      need(role === 'host', 'Only the host can create an invitation.');
      need(peer.state === 'new', 'The invitation has already been created or the connection has ended.');
      RB.Net._resume = null; peer.via = 'manual';
      setState('gathering'); progress('Creating invitation code …');
      try {
        makePC(); bindChannel(pc.createDataChannel('rb', { ordered: true })); makeFast();
        await pc.setLocalDescription(await pc.createOffer());
        const sdp = await gathered();
        if (ended) throw new Error('The connection has ended.');
        const code = await encode('o', sdp);
        setState('waiting'); progress('Waiting for the reply code …');
        clearTimeout(waitT); waitT = setTimeout(() => finish('failed', 'wait'), CFG.waitMs);   // der Austausch per Messenger darf lange dauern
        return code;
      } catch (e) { finish('failed', 'error'); throw e; }
    }
    async function acceptInvite(code) {
      need(role === 'guest', 'Only the guest can accept an invitation.');
      need(peer.state === 'new', 'The invitation has already been accepted or the connection has ended.');
      const sdp = await decode(code, 'o');     // Fehler hier lassen den Zustand 'new' unverändert
      RB.Net._resume = null; peer.via = 'manual';
      setState('gathering'); progress('Creating reply code …');
      try {
        makePC(); pc.ondatachannel = onDC;
        await pc.setRemoteDescription({ type: 'offer', sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        const out = await gathered();
        if (ended) throw new Error('The connection has ended.');
        const a = await encode('a', out);
        setState('connecting'); progress('Waiting for the host to paste your reply code …');
        // Wichtig: Der Gast bricht NICHT ab, solange der Host den Antwortcode noch nicht hat (ICE meldet in der Zwischenzeit 'failed', das ist normal).
        clearTimeout(waitT); waitT = setTimeout(() => finish('failed', 'wait'), CFG.waitMs);
        return a;
      } catch (e) { finish('failed', 'error'); throw e; }
    }
    async function acceptAnswer(code) {
      need(role === 'host', 'Only the host can accept a reply code.');
      need(peer.state === 'waiting' && peer.via === 'manual', 'An invitation must be created first.');
      const sdp = await decode(code, 'a');
      try { await pc.setRemoteDescription({ type: 'answer', sdp }); } catch (e) { throw new Error('Invalid code – the reply does not match this invitation.'); }
      clearTimeout(waitT); setState('connecting'); progress('Reply code accepted – connecting …');
      startConnectTimer();
    }
    function send(obj) {
      if (ended) return;
      if (peer.state !== 'open') {   // noch nicht (wieder) offen: merken; von mehreren Spielansichten zaehlt nur die neueste, die Warteschlange ist begrenzt
        if (obj && obj.t === 'view') queue = queue.filter(q => !(q && q.t === 'view' || q && q.t === 'sync'));
        queue.push(obj); if (queue.length > 60) queue.splice(0, queue.length - 60); return;
      }
      const s = JSON.stringify(obj);
      if (s.length <= CHUNK) return raw(obj);
      const id = ++msgId, n = Math.ceil(s.length / CHUNK);
      for (let i = 0; i < n; i++) raw({ __c: id, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
    }
    function close() { _uc = true; finish('closed', 'closed'); }

    peer._drop = () => lost('timeout');      // Testhaken: Verbindungsverlust simulieren
    Object.assign(peer, { createInvite, acceptInvite, acceptAnswer, openRoom, joinRoom, send, close });
    // Neu verbinden nach einem Abbruch im Raum-Modus: die Session erzeugt einen frischen Peer, der den alten Raum selbst wieder betritt
    const rs = RB.Net && RB.Net._resume;
    if (rs && rs.role === role && !opts.noResume && validCode(rs.code)) {
      Promise.resolve().then(() => (role === 'host' ? openRoom(rs.code) : joinRoom(rs.code))).catch(() => {});
    }
    return peer;
  }

  RB.Net = { createPeer, isSupported, config(o) { if (o && typeof o === 'object') Object.assign(CFG, o); return CFG; }, cfg: CFG, _resume: null, forget() { RB.Net._resume = null; }, _t: { minimize, restore, encode, decodeAny, decode, genCode, normCode, validCode, openSignal } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
