// Lokaler Nachbau des PeerJS-Signalservers (peers/peerjs-server) - nur node-Bordmittel, WebSocket von Hand (RFC 6455).
// Verhalten nach dem Quelltext des echten Servers:
//  * Pfad <path>peerjs, Query key/id/token Pflicht: fehlt eins -> {type:'ERROR',payload:{msg}} + close; falscher key -> {type:'INVALID-KEY'} + close.
//  * Bekannte ID: anderer Token -> {type:'ID-TAKEN',payload:{msg:'ID is taken'}} + close; gleicher Token -> Socket wird ersetzt (Wiederanbindung).
//  * Neu: {type:'OPEN'}; danach wird die Warteschlange der ID ausgeliefert.
//  * Nachrichten: HEARTBEAT (setzt lastPing), OFFER/ANSWER/CANDIDATE/LEAVE/EXPIRE -> Transmission: src wird vom Server gesetzt, Ziel online -> weiterreichen,
//    sonst (nicht LEAVE/EXPIRE, dst vorhanden) in die Warteschlange; nach expire_timeout bekommt der Absender {type:'EXPIRE',src:<Ziel>,dst:<Absender>}.
//    LEAVE ohne dst entfernt den Client. Unbekannte Typen werden verworfen.
//  * alive_timeout: Client ohne jegliche Nachricht in dieser Zeit wird getrennt (Heartbeat Pflicht!).
const http = require('http'), crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TYPES = ['HEARTBEAT', 'OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE', 'EXPIRE'];

function frame(op, payload) {
  const len = payload.length; let h;
  if (len < 126) h = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([h, payload]);
}

function mkSocket(sock) {
  const ws = { sock, open: true, buf: Buffer.alloc(0), frag: null, onmessage: null, onclose: null };
  ws.send = (str) => { if (ws.open) { try { sock.write(frame(1, Buffer.from(str))); } catch (e) { /* ignore */ } } };
  ws.sendBin = (buf) => { if (ws.open) { try { sock.write(frame(2, Buffer.from(buf))); } catch (e) { /* ignore */ } } };
  ws.close = () => { if (!ws.open) return; try { sock.write(frame(8, Buffer.alloc(0))); } catch (e) { /* ignore */ } ws.open = false; setTimeout(() => sock.destroy(), 20); if (ws.onclose) ws.onclose(); };
  sock.on('data', (d) => {
    ws.buf = Buffer.concat([ws.buf, d]);
    for (;;) {
      const b = ws.buf; if (b.length < 2) return;
      const fin = !!(b[0] & 0x80), op = b[0] & 15, masked = !!(b[1] & 0x80); let len = b[1] & 127, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; } else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len; if (b.length < need) return;
      let p = b.slice(off + (masked ? 4 : 0), need);
      if (masked) { const m = b.slice(off, off + 4); p = Buffer.from(p.map((x, i) => x ^ m[i & 3])); }
      ws.buf = b.slice(need);
      if (op === 8) { ws.close(); return; }
      if (op === 9) { sock.write(frame(10, p)); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2 || op === 0) {
        if (op !== 0) ws.frag = { op, parts: [] };
        if (ws.frag) { ws.frag.parts.push(p); if (fin) { const s = Buffer.concat(ws.frag.parts); ws.frag = null; if (ws.onmessage) ws.onmessage(s); } }
      }
    }
  });
  sock.on('close', () => { if (ws.open) { ws.open = false; if (ws.onclose) ws.onclose(); } });
  sock.on('error', () => {});
  return ws;
}


function start(opts) {
  opts = Object.assign({ port: 0, key: 'peerjs', path: '/', alive_ms: 60000, expire_ms: 5000, concurrent_limit: 5000 }, opts);
  const clients = new Map();       // id -> { id, token, ws, lastPing }
  const queue = new Map();         // dst -> [{ msg, at }]
  const log = [];                  // empfangene Nachrichten (fuer Tests)
  const stats = { connections: 0, heartbeats: 0, expired: 0, aliveKills: 0, rejected: [] };
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ name: 'PeerJS Server', description: 'fake' })); });

  function deliver(dst, msg) { const c = clients.get(dst); if (!c || !c.ws || !c.ws.open) return false; c.ws.send(JSON.stringify(msg)); return true; }
  function transmit(src, msg) {
    msg.src = src;                                   // der Server setzt src selbst
    const dst = msg.dst;
    if (dst && deliver(dst, msg)) return;
    if (msg.type === 'LEAVE' && !dst) { clients.delete(src); return; }
    if (msg.type === 'LEAVE' || msg.type === 'EXPIRE' || !dst) return;
    if (!queue.has(dst)) queue.set(dst, []);
    queue.get(dst).push({ msg, at: Date.now() });
  }
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [dst, list] of queue) {
      const keep = [];
      for (const q of list) {
        if (now - q.at >= opts.expire_ms) { stats.expired++; deliver(q.msg.src, { type: 'EXPIRE', src: dst, dst: q.msg.src }); } else keep.push(q);
      }
      if (keep.length) queue.set(dst, keep); else queue.delete(dst);
    }
    for (const c of [...clients.values()]) if (now - c.lastPing > opts.alive_ms) { stats.aliveKills++; if (c.ws) c.ws.close(); clients.delete(c.id); }
  }, 100);

  server.on('upgrade', (req, sock) => {
    const u = new URL(req.url, 'http://x'); const q = u.searchParams;
    const want = (opts.path.replace(/\/+$/, '') + '/peerjs');
    if (u.pathname !== want) { sock.end('HTTP/1.1 404 Not Found\r\n\r\n'); stats.rejected.push('path:' + u.pathname); return; }
    const k = req.headers['sec-websocket-key'];
    if (!k || String(req.headers.upgrade).toLowerCase() !== 'websocket') { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(k + GUID).digest('base64') + '\r\n\r\n');
    stats.connections++;
    const ws = mkSocket(sock);
    const id = q.get('id'), token = q.get('token'), key = q.get('key');
    const refuse = (type, msg) => { stats.rejected.push(type); ws.send(JSON.stringify({ type, payload: { msg } })); ws.close(); };
    if (!id || !token || !key) return refuse('ERROR', 'No id, token, or key supplied to websocket server');
    if (key !== opts.key) return refuse('INVALID-KEY', 'Invalid key provided');
    let c = clients.get(id);
    if (c) {
      if (c.token !== token) return refuse('ID-TAKEN', 'ID is taken');
      if (c.ws && c.ws !== ws) { const old = c.ws; old.onclose = null; try { old.close(); } catch (e) { /* ignore */ } }   // gleicher Token: Socket ersetzen
      c.ws = ws; c.lastPing = Date.now();
    } else {
      if (clients.size >= opts.concurrent_limit) return refuse('ERROR', 'Server has reached its concurrent user limit');
      c = { id, token, ws, lastPing: Date.now() }; clients.set(id, c);
    }
    ws.onclose = () => { if (c.ws === ws) { clients.delete(id); } };
    ws.onmessage = (buf) => {
      const s = buf.toString('utf8'); c.lastPing = Date.now();
      let m; try { m = JSON.parse(s); } catch (e) { return; }
      if (!m || TYPES.indexOf(m.type) < 0) return;
      if (m.type === 'HEARTBEAT') { stats.heartbeats++; return; }
      log.push({ from: id, type: m.type, dst: m.dst, payload: m.payload });
      transmit(id, m);
    };
    ws.send(JSON.stringify({ type: 'OPEN' }));
    const pend = queue.get(id); if (pend) { queue.delete(id); pend.forEach(p => deliver(id, p.msg)); }
  });

  return new Promise((res) => server.listen(opts.port, '127.0.0.1', () => {
    const port = server.address().port;
    res({
      port, url: 'ws://127.0.0.1:' + port + '/peerjs', clients, queue, log, stats,
      dropSockets() { for (const c of clients.values()) if (c.ws) { c.ws.open = false; c.ws.sock.destroy(); } },   // Netzabbruch simulieren (kein close-Frame)
      close() { clearInterval(sweep); for (const c of clients.values()) if (c.ws) c.ws.sock.destroy(); return new Promise(r => server.close(() => r())); }
    });
  }));
}

// Minimaler MQTT-3.1.1-Broker ueber WebSocket (Subprotokoll "mqtt"): CONNECT, SUBSCRIBE (exakte Topics), PUBLISH QoS 0 (QoS 1 wird quittiert), PINGREQ, DISCONNECT.
function startMqtt(opts) {
  opts = Object.assign({ port: 0, path: '/mqtt' }, opts);
  const subs = new Map();      // topic -> Set(ws)
  const stats = { connects: 0, publishes: 0, pings: 0, subscribes: 0, badProto: 0 };
  const topics = [];
  const server = http.createServer((req, res) => { res.writeHead(426); res.end(); });
  const rl = (n) => { const o = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; o.push(d); } while (n > 0); return Buffer.from(o); };
  const pkt = (b0, body) => Buffer.concat([Buffer.from([b0]), rl(body.length), body]);
  server.on('upgrade', (req, sock) => {
    const u = new URL(req.url, 'http://x');
    const protos = String(req.headers['sec-websocket-protocol'] || '').split(',').map(x => x.trim());
    if (u.pathname !== opts.path || protos.indexOf('mqtt') < 0) { stats.badProto++; sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    const k = req.headers['sec-websocket-key'];
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: mqtt\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(k + GUID).digest('base64') + '\r\n\r\n');
    const ws = mkSocket(sock); let buf = Buffer.alloc(0), connected = false; ws.mySubs = new Set();
    ws.onclose = () => { ws.mySubs.forEach(t => subs.get(t) && subs.get(t).delete(ws)); };
    ws.onmessage = (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let i = 1, mult = 1, len = 0, b; do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
        if (buf.length < i + len) return;
        const b0 = buf[0], pk = buf.slice(i, i + len); buf = buf.slice(i + len); const ty = b0 >> 4;
        if (ty === 1) {
          const nl = pk.readUInt16BE(0), name = pk.slice(2, 2 + nl).toString(), lvl = pk[2 + nl];
          if (name !== 'MQTT' || lvl !== 4) { ws.sendBin(pkt(0x20, Buffer.from([0, 1]))); ws.close(); return; }
          connected = true; stats.connects++; ws.sendBin(pkt(0x20, Buffer.from([0, 0])));
        } else if (!connected) { ws.close(); return; }
        else if (ty === 8) {
          const id = pk.readUInt16BE(0); const tl = pk.readUInt16BE(2), t = pk.slice(4, 4 + tl).toString();
          stats.subscribes++; if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(ws); ws.mySubs.add(t);
          ws.sendBin(pkt(0x90, Buffer.from([id >> 8, id & 255, 0])));
        } else if (ty === 3) {
          const tl = pk.readUInt16BE(0), t = pk.slice(2, 2 + tl).toString(); let off = 2 + tl; const qos = (b0 >> 1) & 3;
          if (qos) { const id = pk.readUInt16BE(off); off += 2; ws.sendBin(pkt(0x40, Buffer.from([id >> 8, id & 255]))); }
          stats.publishes++; topics.push(t);
          const out = pkt(0x30, Buffer.concat([pk.slice(0, 2 + tl), pk.slice(off)]));
          (subs.get(t) || []).forEach(w => w.sendBin(out));
        } else if (ty === 12) { stats.pings++; ws.sendBin(Buffer.from([0xD0, 0])); }
        else if (ty === 14) { ws.close(); return; }
      }
    };
  });
  return new Promise((res) => server.listen(opts.port, '127.0.0.1', () => {
    const port = server.address().port; const all = new Set();
    server.on('connection', c => { all.add(c); c.on('close', () => all.delete(c)); });
    res({ port, url: 'ws://127.0.0.1:' + port + opts.path, stats, topics, subs, close() { all.forEach(c => c.destroy()); return new Promise(r => server.close(() => r())); } });
  }));
}
module.exports = { start, startMqtt };
