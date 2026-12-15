// Servidor del escáner: une el celular (sensor) con la PC (visor).
//
//  - HTTPS en el puerto 8443 para el celular (Safari/Chrome exigen HTTPS para
//    usar la cámara y el giroscopio desde otra máquina de la red).
//  - HTTP en el puerto 8080 solo para la PC (localhost ya es "seguro").
//  - Un WebSocket (/ws) reenvía los fotogramas del celular a los visores y
//    los mensajes de los visores al celular.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import selfsigned from 'selfsigned';
import QRCode from 'qrcode';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 8443);
const HTTP_PORT = Number(process.env.HTTP_PORT || 8080);
const HOST_HTTP = process.env.HOST_HTTP || '127.0.0.1';

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

async function loadOrCreateCert(ips) {
  const dir = path.join(ROOT, '.cert');
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  const ipsFile = path.join(dir, 'ips.json');
  const same = fs.existsSync(ipsFile) && fs.readFileSync(ipsFile, 'utf8') === JSON.stringify(ips);
  if (same && fs.existsSync(keyFile) && fs.existsSync(certFile)) {
    return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
  }
  const notBefore = new Date();
  const notAfter = new Date(notBefore);
  notAfter.setFullYear(notAfter.getFullYear() + 1);
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'escaner-local' }], {
    keyType: 'ec',
    algorithm: 'sha256',
    notBeforeDate: notBefore,
    notAfterDate: notAfter,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
          ...ips.map((ip) => ({ type: 7, ip })),
        ],
      },
    ],
  });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, pems.private);
  fs.writeFileSync(certFile, pems.cert);
  fs.writeFileSync(ipsFile, JSON.stringify(ips));
  return { key: pems.private, cert: pems.cert };
}

// Archivos estáticos: /public y algunas librerías de node_modules.
const MOUNTS = [
  ['/vendor/three/', path.join(ROOT, 'node_modules/three/')],
  ['/vendor/transformers/', path.join(ROOT, 'node_modules/@huggingface/transformers/dist/')],
  ['/', path.join(ROOT, 'public/')],
];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function phoneUrls() {
  return lanAddresses().map((ip) => `https://${ip}:${HTTPS_PORT}/phone.html`);
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';

  if (p === '/info.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ phoneUrls: phoneUrls(), viewerUrl: `http://localhost:${HTTP_PORT}/viewer.html` }));
    return;
  }
  if (p === '/qr.svg') {
    const target = url.searchParams.get('u') || phoneUrls()[0] || '';
    const svg = await QRCode.toString(target, { type: 'svg', margin: 1, width: 240 });
    res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
    res.end(svg);
    return;
  }

  for (const [prefix, dir] of MOUNTS) {
    if (!p.startsWith(prefix)) continue;
    const file = path.normalize(path.join(dir, p.slice(prefix.length)));
    if (!file.startsWith(dir)) break;
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404);
        res.end('No encontrado');
        return;
      }
      res.writeHead(200, {
        'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      fs.createReadStream(file).pipe(res);
    });
    return;
  }
  res.writeHead(404);
  res.end('No encontrado');
}

// ---- Hub de WebSocket -------------------------------------------------------
const phones = new Set();
const viewers = new Set();

function broadcastPresence() {
  const msg = JSON.stringify({ type: 'presence', phones: phones.size, viewers: viewers.size });
  for (const s of [...phones, ...viewers]) if (s.readyState === 1) s.send(msg);
}

function attachWs(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 * 1024 });
  wss.on('connection', (socket, req) => {
    const role = new URL(req.url, 'http://x').searchParams.get('role');
    const mine = role === 'phone' ? phones : viewers;
    const others = role === 'phone' ? viewers : phones;
    mine.add(socket);
    console.log(`[ws] conectado: ${role} (${req.socket.remoteAddress})`);
    broadcastPresence();
    socket.on('message', (data, isBinary) => {
      for (const o of others) {
        // Si el visor va atrasado, se descarta el fotograma en vez de acumular.
        if (o.readyState === 1 && o.bufferedAmount < 2 * 1024 * 1024) o.send(data, { binary: isBinary });
      }
    });
    socket.on('close', () => {
      mine.delete(socket);
      console.log(`[ws] desconectado: ${role}`);
      broadcastPresence();
    });
  });
}

const ips = lanAddresses();
const tls = await loadOrCreateCert(ips);
const httpsServer = https.createServer(tls, handler);
const httpServer = http.createServer(handler);
attachWs(httpsServer);
attachWs(httpServer);

httpsServer.listen(HTTPS_PORT, '0.0.0.0');
httpServer.listen(HTTP_PORT, HOST_HTTP, () => {
  console.log('\n  Escáner tipo LiDAR con celular\n');
  console.log(`  1) En la PC abre:      http://localhost:${HTTP_PORT}/viewer.html`);
  console.log('  2) En el celular abre (misma red Wi-Fi):');
  for (const u of phoneUrls()) console.log(`        ${u}`);
  if (!ips.length) console.log('        (no encontré una IP de red local; ¿está conectada la PC al Wi-Fi?)');
  console.log('     El celular mostrará un aviso de certificado: elige "Visitar sitio web" / "Continuar".\n');
});
