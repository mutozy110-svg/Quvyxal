// QUVYXAL — servidor online (sem dependências). Rode: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PORT = process.env.PORT || 3000;
const HTML = path.join(__dirname, 'QUVYXAL_online.html');
const ROOMS = ['s1', 's2', 's3', 's4', 's5'];
const rooms = new Map(ROOMS.map(r => [r, new Map()]));
const offers = new Map();
let nextId = 1, gz = null;

const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/health') return res.end('ok');
  if (u === '/' || u === '/index.html' || u === '/QUVYXAL_online.html') {
    if (!fs.existsSync(HTML)) { res.writeHead(404); return res.end('Coloque QUVYXAL_online.html ao lado do server.js'); }
    const h = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' };
    if (/gzip/.test(req.headers['accept-encoding'] || '')) {
      if (!gz) gz = zlib.gzipSync(fs.readFileSync(HTML), { level: 6 });
      res.writeHead(200, { ...h, 'Content-Encoding': 'gzip' });
      return res.end(gz);
    }
    res.writeHead(200, h);
    return fs.createReadStream(HTML).pipe(res);
  }
  res.writeHead(404); res.end('404');
});

// ---------- WebSocket mínimo (RFC 6455) ----------
const MAX = 64 * 1024;
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return sock.destroy();
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { sock, buf: Buffer.alloc(0), frag: null, alive: true, p: null, lastChat: 0 };
  sock.on('data', d => { c.buf = Buffer.concat([c.buf, d]); parse(c); });
  sock.on('close', () => leave(c));
  sock.on('error', () => sock.destroy());
});
function parse(c) {
  while (c.buf.length >= 2) {
    const b0 = c.buf[0], b1 = c.buf[1], op = b0 & 15, fin = b0 & 128, masked = b1 & 128;
    let len = b1 & 127, off = 2;
    if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
    if (len > MAX) return c.sock.destroy();
    const need = off + (masked ? 4 : 0) + len;
    if (c.buf.length < need) return;
    let pl = c.buf.subarray(off + (masked ? 4 : 0), need);
    if (masked) { const mk = c.buf.subarray(off, off + 4); pl = Buffer.from(pl); for (let i = 0; i < pl.length; i++) pl[i] ^= mk[i & 3]; }
    c.buf = c.buf.subarray(need);
    if (op === 8) { c.sock.end(); return; }
    if (op === 9) { frame(c, 0x8A, pl); continue; }
    if (op === 10) { c.alive = true; continue; }
    if (op === 1 || op === 0) {
      c.frag = op === 1 ? pl : Buffer.concat([c.frag || Buffer.alloc(0), pl]);
      if (c.frag.length > MAX) return c.sock.destroy();
      if (fin) { const s = c.frag.toString('utf8'); c.frag = null; try { onMsg(c, s); } catch (e) { console.error(e); } }
    }
  }
}
function frame(c, b0, p) {
  let h;
  if (p.length < 126) h = Buffer.from([b0, p.length]);
  else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = b0; h[1] = 126; h.writeUInt16BE(p.length, 2); }
  else { h = Buffer.alloc(10); h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
  if (!c.sock.destroyed) c.sock.write(Buffer.concat([h, p]));
}
const send = (c, o) => frame(c, 0x81, Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)));
const bcast = (R, o, except) => { const s = JSON.stringify(o); for (const q of R.values()) if (q !== except) send(q, s); };

// ---------- lógica ----------
const clean = s => String(s || '').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 16) || 'Heroi';
const num = (v, a, b, d = 0) => Number.isFinite(+v) ? Math.max(a, Math.min(b, +v)) : d;
const str = (v, n) => String(v || '').slice(0, n);

function onMsg(c, raw) {
  let m; try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'join') {
    if (c.p) return;
    const room = rooms.has(m.room) ? m.room : 's1', R = rooms.get(room);
    const base = clean(m.name); let name = base, k = 2;
    while ([...R.values()].some(q => q.p.n.toLowerCase() === name.toLowerCase())) name = base.slice(0, 13) + (k++);
    c.p = { i: nextId++, n: name, room, x: 0, y: 0, c: str(m.c, 12) || 'knight', s: str(m.s, 24), h: 1, m: 1, l: 1, g: 0, f: 'down', w: 0 };
    R.set(c.p.i, c);
    send(c, { t: 'welcome', id: c.p.i, name, room, n: R.size });
    bcast(R, { t: 'sys', m: '🌐 ' + name + ' entrou no servidor.' }, c);
    return;
  }
  const p = c.p; if (!p) return;
  const R = rooms.get(p.room);
  if (m.t === 'st') {
    p.x = num(m.x, 0, 100000); p.y = num(m.y, 0, 100000); p.c = str(m.c, 12) || p.c; p.s = str(m.s, 24);
    p.h = num(m.h, 0, 1e7); p.m = num(m.m, 1, 1e7, 1); p.l = num(m.l, 1, 9999, 1); p.g = m.g ? 1 : 0;
    p.f = ['up', 'down', 'left', 'right'].includes(m.f) ? m.f : 'down'; p.w = m.w ? 1 : 0;
  } else if (m.t === 'chat') {
    const now = Date.now(); if (now - c.lastChat < 700) return; c.lastChat = now;
    const msg = str(m.m, 180).trim(); if (msg) bcast(R, { t: 'chat', n: p.n, m: msg }, c);
  } else if (m.t === 'offer') {
    const to = [...R.values()].find(q => q.p.n.toLowerCase() === String(m.to || '').toLowerCase());
    const oid = str(m.oid, 16), items = Array.isArray(m.items) ? m.items.slice(0, 5).filter(i => i && typeof i === 'object') : [];
    if (!to || to === c) return send(c, { t: 'sys', m: 'Jogador não encontrado neste servidor.' });
    if (!oid || !items.length || JSON.stringify(items).length > 6000) return;
    offers.set(oid, { from: c, to, items, at: Date.now(), ok: false });
    send(to, { t: 'offer', oid, from: p.n, items });
  } else if (['accept', 'decline', 'cancel', 'give'].includes(m.t)) {
    const o = offers.get(str(m.oid, 16)); if (!o) return;
    if (m.t === 'accept' && o.to === c) { o.ok = true; send(o.from, { t: 'accepted', oid: m.oid }); }
    else if (m.t === 'decline' && o.to === c) { send(o.from, { t: 'declined', by: p.n }); offers.delete(m.oid); }
    else if (m.t === 'cancel' && o.from === c) { send(o.to, { t: 'sys', m: 'A troca foi cancelada.' }); offers.delete(m.oid); }
    else if (m.t === 'give' && o.from === c && o.ok) { send(o.to, { t: 'receive', from: p.n, items: o.items }); offers.delete(m.oid); }
  }
}
function leave(c) {
  if (!c.p) return;
  const R = rooms.get(c.p.room); R.delete(c.p.i);
  bcast(R, { t: 'sys', m: '🌐 ' + c.p.n + ' saiu.' });
  for (const [k, o] of offers) if (o.from === c || o.to === c) offers.delete(k);
  c.p = null;
}
// estado dos jogadores: 10x por segundo
setInterval(() => {
  for (const R of rooms.values()) {
    if (R.size < 2) continue;
    const frags = new Map([...R.values()].map(q => [q, JSON.stringify(q.p)]));
    for (const q of R.values()) {
      const l = []; for (const [o, f] of frags) if (o !== q) l.push(f);
      send(q, '{"t":"p","l":[' + l.join(',') + ']}');
    }
  }
}, 100);
// ping + limpeza
setInterval(() => {
  for (const R of rooms.values()) for (const q of R.values()) { if (!q.alive) { q.sock.destroy(); continue; } q.alive = false; frame(q, 0x89, Buffer.alloc(0)); }
  const t = Date.now(); for (const [k, o] of offers) if (t - o.at > 120000) offers.delete(k);
}, 25000);

server.listen(PORT, () => console.log('QUVYXAL online na porta ' + PORT));
