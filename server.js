const http = require('http');
const net = require('net');
const { WebSocketServer } = require('ws');

const PORT = 8080;
const UUID = (process.env.UUID || '').toLowerCase();
const SUB_TOKEN = process.env.SUB_TOKEN || '';
const DOMAIN_US = process.env.DOMAIN_US || '';
const DOMAIN_SG = process.env.DOMAIN_SG || '';

const UUID_BYTES = UUID ? Buffer.from(UUID.replace(/-/g, ''), 'hex') : null;

function nodeLink(domain, remark) {
  return 'vless://' + UUID + '@' + domain + ':443' +
    '?encryption=none&security=tls&type=ws&host=' + domain +
    '&path=%2Fws#' + encodeURIComponent(remark);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }
  if (url.pathname === '/sub') {
    if (SUB_TOKEN && url.searchParams.get('token') !== SUB_TOKEN) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    const links = [];
    if (DOMAIN_US) links.push(nodeLink(DOMAIN_US, '美国加利福尼亚'));
    if (DOMAIN_SG) links.push(nodeLink(DOMAIN_SG, '新加坡'));
    if (!links.length && req.headers.host) {
      links.push(nodeLink(req.headers.host, '节点'));
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(Buffer.from(links.join('\n'), 'utf8').toString('base64'));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => handleWs(ws));
});

function handleWs(ws) {
  let buf = Buffer.alloc(0);
  let tcp = null;
  let headerDone = false;

  ws.on('message', (data) => {
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (headerDone) {
      if (tcp && !tcp.destroyed) tcp.write(chunk);
      return;
    }
    buf = Buffer.concat([buf, chunk]);
    if (buf.length < 18) return;
    const version = buf[0];
    const uuid = buf.subarray(1, 17);
    if (!UUID_BYTES || !uuid.equals(UUID_BYTES)) {
      ws.close();
      return;
    }
    const addonsLen = buf[17];
    let off = 18 + addonsLen;
    if (buf.length < off + 4) return;
    const cmd = buf[off]; off += 1;
    const port = buf.readUInt16BE(off); off += 2;
    const atyp = buf[off]; off += 1;
    let host;
    if (atyp === 1) {
      if (buf.length < off + 4) return;
      host = Array.from(buf.subarray(off, off + 4)).join('.');
      off += 4;
    } else if (atyp === 2) {
      if (buf.length < off + 1) return;
      const len = buf[off]; off += 1;
      if (buf.length < off + len) return;
      host = buf.subarray(off, off + len).toString('utf8');
      off += len;
    } else if (atyp === 3) {
      if (buf.length < off + 16) return;
      const parts = [];
      for (let i = 0; i < 16; i += 2) {
        parts.push(buf.readUInt16BE(off + i).toString(16));
      }
      host = parts.join(':');
      off += 16;
    } else {
      ws.close();
      return;
    }
    if (cmd !== 1) { // TCP only
      ws.close();
      return;
    }
    headerDone = true;
    const rest = buf.subarray(off);
    tcp = net.connect(port, host, () => {
      if (ws.readyState === ws.OPEN) ws.send(Buffer.from([version, 0]));
      if (rest.length) tcp.write(rest);
    });
    tcp.on('data', (d) => {
      if (ws.readyState === ws.OPEN) ws.send(d);
    });
    tcp.on('error', () => { try { ws.close(); } catch (e) {} });
    tcp.on('close', () => { try { ws.close(); } catch (e) {} });
  });

  ws.on('close', () => { if (tcp) tcp.destroy(); });
  ws.on('error', () => { if (tcp) tcp.destroy(); });
}

server.listen(PORT, () => {
  console.log('listening on ' + PORT);
});
