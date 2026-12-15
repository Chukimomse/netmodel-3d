// Celular: captura la cámara y la orientación y las envía a la PC.
// Formato de cada mensaje binario: [uint32 largo cabecera][cabecera JSON][JPEG]
import { cameraToWorld, viewPitch } from './fusion.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d');

const SEND_WIDTH = 320; // ancho del fotograma enviado (el modelo trabaja a ~518 px)
const MIN_INTERVAL_MS = 180; // máx. ~5 fotogramas por segundo
const ACK_TIMEOUT_MS = 2500; // si el visor no responde, se reenvía igual

let ws;
let orient = null; // { alpha, beta, gamma }
let running = false;
let waitingAck = false;
let lastSend = 0;
let seq = 0;
let sent = 0;
let coverage = new Array(36).fill(0);
let viewerStats = '';
let alpha0 = 0; // rumbo de referencia que usa el visor

function setStatus(text, ok) {
  $('status').textContent = text;
  $('dot').className = 'dot ' + (ok === true ? 'ok' : ok === false ? 'bad' : '');
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws?role=phone`);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => setStatus('Conectado. Esperando la PC…', null);
  ws.onclose = () => {
    setStatus('Sin conexión con la PC. Reintentando…', false);
    setTimeout(connect, 1500);
  };
  ws.onmessage = (ev) => {
    if (typeof ev.data !== 'string') return;
    const msg = JSON.parse(ev.data);
    if (msg.type === 'presence') {
      if (msg.viewers > 0) setStatus(running ? 'Escaneando…' : 'PC lista', true);
      else setStatus('Conectado, pero el visor de la PC no está abierto', false);
    } else if (msg.type === 'ready') {
      waitingAck = false;
      if (msg.coverage) coverage = msg.coverage;
      if (typeof msg.alpha0 === 'number') alpha0 = msg.alpha0;
      viewerStats = msg.stats || '';
    }
  };
}

function onOrientation(e) {
  if (e.alpha == null) return;
  orient = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
}

async function requestSensors() {
  // iOS 13+ pide permiso explícito, y solo desde un toque del usuario.
  const DOE = window.DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    const r = await DOE.requestPermission();
    if (r !== 'granted') throw new Error('No se concedió acceso al giroscopio.');
  }
  window.addEventListener('deviceorientation', onOrientation);
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
    },
  });
  video.srcObject = stream;
  await video.play();
}

function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

function sendFrame() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !orient || !ws || ws.readyState !== 1) return;
  const scale = SEND_WIDTH / Math.max(vw, vh);
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  // Orientación justo en el momento de la captura.
  const o = { ...orient };
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  canvas.toBlob(
    async (blob) => {
      if (!blob) return;
      const header = new TextEncoder().encode(
        JSON.stringify({
          type: 'frame',
          seq: ++seq,
          t: Date.now(),
          w: canvas.width,
          h: canvas.height,
          alpha: o.alpha,
          beta: o.beta,
          gamma: o.gamma,
          screen: screenAngle(),
        }),
      );
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      const buf = new Uint8Array(4 + header.length + jpeg.length);
      new DataView(buf.buffer).setUint32(0, header.length);
      buf.set(header, 4);
      buf.set(jpeg, 4 + header.length);
      ws.send(buf);
      sent++;
    },
    'image/jpeg',
    0.75,
  );
}

function drawRing() {
  // Anillo de cobertura: la flecha (arriba) es hacia donde apuntas ahora;
  // los tramos verdes son los rumbos ya escaneados.
  const rel = orient ? orient.alpha - alpha0 : 0;
  let s = '<circle r="69" fill="rgba(0,0,0,.35)"/><circle r="62" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="8"/>';
  for (let i = 0; i < 36; i++) {
    if (!coverage[i]) continue;
    // Girar a la izquierda aumenta el rumbo: los sectores ya vistos se dibujan a la izquierda.
    const deg0 = -(i * 10 - rel) - 90;
    const a0 = deg0 * (Math.PI / 180);
    const a1 = (deg0 - 10) * (Math.PI / 180);
    s += `<path d="M ${62 * Math.cos(a0)} ${62 * Math.sin(a0)} A 62 62 0 0 0 ${62 * Math.cos(a1)} ${62 * Math.sin(a1)}" stroke="#3c3" stroke-width="8" fill="none"/>`;
  }
  s += '<polygon points="0,-58 -8,-40 8,-40" fill="#fff"/>';
  $('ring').innerHTML = s;
}

function loop(now) {
  requestAnimationFrame(loop);
  if (running) {
    const ackExpired = waitingAck && now - lastSend > ACK_TIMEOUT_MS;
    if ((!waitingAck || ackExpired) && now - lastSend > MIN_INTERVAL_MS) {
      lastSend = now;
      waitingAck = true;
      sendFrame();
    }
    drawRing();
  }
  const o = orient;
  // Aviso si el celular está muy horizontal: la regla (mesa o piso) tiene que verse.
  if (o) {
    const pitch = viewPitch(cameraToWorld({ ...o, screen: screenAngle() }));
    const warn = running && pitch > -10;
    $('tilt').hidden = !warn;
    if (warn) $('tilt').textContent = pitch > 5 ? 'Estás mirando hacia arriba: inclina el celular hacia abajo' : 'Inclina el celular un poco más hacia abajo (unos 20 a 30°)';
  }
  $('stats').textContent = o
    ? `rumbo ${o.alpha.toFixed(0)}° · inclinación ${o.beta.toFixed(0)}° · enviados ${sent}${viewerStats ? ' · ' + viewerStats : ''}`
    : 'Sin datos del giroscopio todavía';
}

$('allow').onclick = async () => {
  $('introErr').textContent = '';
  try {
    if (!window.isSecureContext) throw new Error('La página no está en HTTPS. Abre la dirección https:// que muestra la PC.');
    await requestSensors();
    await startCamera();
    $('intro').hidden = true;
    try {
      await navigator.wakeLock?.request('screen');
    } catch {
      /* no disponible */
    }
  } catch (err) {
    $('introErr').textContent = err.message || String(err);
  }
};

$('toggle').onclick = () => {
  running = !running;
  $('toggle').textContent = running ? 'Pausar' : 'Seguir escaneando';
  $('toggle').className = running ? 'stop' : '';
  $('ring').toggleAttribute('hidden', !running);
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: running ? 'start' : 'pause' }));
};

$('reset').onclick = () => {
  if (ws && ws.readyState === 1 && orient) ws.send(JSON.stringify({ type: 'zero', alpha: orient.alpha }));
};

connect();
requestAnimationFrame(loop);
