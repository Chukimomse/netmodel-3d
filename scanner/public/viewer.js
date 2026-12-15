// Visor en la PC: recibe fotogramas del celular, estima la profundidad con
// Depth Anything V2 (en el navegador) y dibuja la nube de puntos y el mapa.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  cameraToWorld, viewYaw, viewPitch, toMetricDepth, backProject, metricFromModel,
  VoxelCloud, findSurfaceHeight, findCeilingHeight, detectObstacles,
} from './fusion.js';
import { renderDemoFrame, demoOrientation, DEMO_FLOOR_DROP, DEMO_DESK_DROP } from './demo.js';

const $ = (id) => document.getElementById(id);
const MODEL_ID = 'onnx-community/depth-anything-v2-small';

// ---------------------------------------------------------------- ajustes
const settings = {};
function bindSlider(id, fmt) {
  const el = $(id), out = $(id + 'Out');
  const upd = () => { settings[id] = Number(el.value); out.textContent = fmt(settings[id]); };
  el.addEventListener('input', () => { upd(); scheduleAnalysis(); });
  upd();
}
bindSlider('drop', (v) => Math.round(v * 100) + ' cm');
bindSlider('near', (v) => v.toFixed(2) + ' m');
bindSlider('far', (v) => v.toFixed(1) + ' m');
bindSlider('fov', (v) => v + '°');
bindSlider('minHeight', (v) => Math.round(v * 100) + ' cm');
bindSlider('radarRange', (v) => v.toFixed(1) + ' m');
$('colorMode').addEventListener('change', () => (cloudDirty = true));

// Regla: la mesa (escritorio) o el piso (habitación). Cada una trae su altura y alcance típicos.
// En la habitación el modelo es menos preciso (todo está más lejos): se ignoran bultos de menos de 12 cm.
const REF_DEFAULTS = { mesa: { drop: 0.4, far: 2.5, range: 1.5, minH: 0.03 }, piso: { drop: 1.1, far: 5, range: 4, minH: 0.12 } };
function refMode() { return $('calib').value === 'piso' ? 'piso' : 'mesa'; }
function setSlider(id, v) { $(id).value = v; $(id).dispatchEvent(new Event('input')); }
$('calib').addEventListener('change', () => {
  const d = REF_DEFAULTS[refMode()];
  $('dropLabel').textContent = refMode() === 'piso' ? 'Celular sobre el piso' : 'Celular sobre la mesa';
  setSlider('drop', d.drop);
  setSlider('far', d.far);
  setSlider('radarRange', d.range);
  setSlider('minHeight', d.minH);
  clearScan();
});

// ---------------------------------------------------------------- estado
const cloud = new VoxelCloud(0.015);
let alpha0 = null; // rumbo de referencia (el primer fotograma = frente)
let lastPose = null; // { M, yaw, pitch }
const coverage = new Array(36).fill(0);
let analysis = { surfaceY: null, obstacles: [], grid: new Map(), pts: [] };
let cloudDirty = false;
let frames = 0;
let lastMs = 0;
let calibrated = 0; // fotogramas calibrados con la mesa
let skipped = 0;

// ---------------------------------------------------------------- escena 3D
const host = $('view3d');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e13);
const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 50);
camera.position.set(1.2, 1.4, 1.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.3, -0.5);
controls.enableDamping = true;

const grid = new THREE.GridHelper(4, 40, 0x2a3442, 0x1a2230);
scene.add(grid);

const pointsGeom = new THREE.BufferGeometry();
const pointsMat = new THREE.PointsMaterial({ size: 0.012, vertexColors: true, sizeAttenuation: true });
const pointsObj = new THREE.Points(pointsGeom, pointsMat);
scene.add(pointsObj);

const boxesGroup = new THREE.Group();
scene.add(boxesGroup);

// marcador del celular: un pequeño cono de visión
const phone = new THREE.Group();
const frustum = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.ConeGeometry(0.08, 0.15, 4, 1, true).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).translate(0, 0, -0.075)),
  new THREE.LineBasicMaterial({ color: 0x4da3ff }),
);
phone.add(frustum);
phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.008), new THREE.MeshBasicMaterial({ color: 0x4da3ff })));
scene.add(phone);

function resize() {
  const w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

function colorFor(p, mode, surfaceY, obstacleCells, cell) {
  if (mode === 'photo') return [p.r / 255, p.g / 255, p.b / 255];
  if (mode === 'height') {
    const t = Math.max(0, Math.min(1, (p.y + 1.2) / 1.6));
    const c = new THREE.Color().setHSL(0.66 - 0.66 * t, 0.8, 0.55);
    return [c.r, c.g, c.b];
  }
  if (surfaceY != null) {
    const hgt = p.y - surfaceY;
    if (hgt >= settings.minHeight && obstacleCells.has(Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell))) {
      const t = Math.min(1, hgt / 0.5);
      return [1, 0.55 - 0.35 * t, 0.15];
    }
    if (Math.abs(hgt) < settings.minHeight) return [0.35, 0.6, 0.75];
  }
  const g = 0.25 + 0.35 * (p.r + p.g + p.b) / 765;
  return [g, g, g];
}

function rebuildCloud() {
  const pts = analysis.pts;
  const pos = new Float32Array(pts.length * 3);
  const col = new Float32Array(pts.length * 3);
  const cells = new Set();
  for (const o of analysis.obstacles) for (const c of o.cells) cells.add(c.gx + ',' + c.gz);
  const mode = $('colorMode').value;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    const c = colorFor(p, mode, analysis.surfaceY, cells, 0.02);
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  pointsGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pointsGeom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  pointsGeom.computeBoundingSphere();

  boxesGroup.clear();
  if (analysis.surfaceY != null) {
    grid.position.y = analysis.surfaceY - 0.001;
    for (const o of analysis.obstacles) {
      const box = new THREE.Box3(
        new THREE.Vector3(o.x0, analysis.surfaceY, o.z0),
        new THREE.Vector3(o.x1, analysis.surfaceY + o.top, o.z1),
      );
      boxesGroup.add(new THREE.Box3Helper(box, o.kind === 'mesa' ? 0xffa040 : 0x7f8899));
      boxesGroup.add(makeLabel(`#${o.id}`, (o.x0 + o.x1) / 2, analysis.surfaceY + o.top + 0.04, (o.z0 + o.z1) / 2));
    }
  }
  cloudDirty = false;
}

function makeLabel(text, x, y, z) {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, 96, 48);
  g.fillStyle = '#ffb060'; g.font = 'bold 30px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 48, 25);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.08, 0.04, 1);
  s.position.set(x, y, z);
  return s;
}

// ---------------------------------------------------------------- análisis
let analysisTimer = null;
function scheduleAnalysis() {
  if (analysisTimer) return;
  analysisTimer = setTimeout(() => { analysisTimer = null; analyze(); }, 400);
}

function analyze() {
  const pts = cloud.points(2);
  const mode = refMode();
  const surfaceY = mode === 'piso'
    ? findSurfaceHeight(pts, { minDrop: 0.4, maxDrop: 2.2, pick: 'lowest' })
    : findSurfaceHeight(pts);
  let obstacles = [], grid2d = new Map();
  if (surfaceY != null) {
    ({ obstacles, grid: grid2d } = detectObstacles(pts, surfaceY, {
      minHeight: settings.minHeight,
      maxHeight: mode === 'piso' ? 2.2 : 1.2,
      maxRange: settings.radarRange,
      minCells: mode === 'piso' ? 12 : 6,
    }));
  }
  analysis = { pts, surfaceY, obstacles, grid: grid2d, mode };
  checkScale(pts, surfaceY, mode);
  cloudDirty = true;
  renderObstacleList();
}

/**
 * Control de escala con medidas conocidas: un cuarto mide unos 2.5 m de piso
 * a techo y un escritorio unos 75 cm del piso. Si lo medido se aleja mucho,
 * la regla está mal (por ejemplo, el piso tomado como mesa) y se ofrece corregir.
 */
let scaleFix = null;
function checkScale(pts, surfaceY, mode) {
  const box = $('scaleCheck');
  scaleFix = null;
  if (surfaceY == null) { box.style.display = 'none'; return; }
  let msg = '', factor = null;
  if (mode === 'piso') {
    const ceil = findCeilingHeight(pts);
    if (ceil != null) {
      const room = ceil - surfaceY;
      msg = `Altura del cuarto medida: ${room.toFixed(2)} m`;
      if (room < 1.8 || room > 3.4) factor = 2.5 / room;
    }
  } else {
    const floorY = findSurfaceHeight(pts, { minDrop: -surfaceY + 0.3, maxDrop: 2.5, pick: 'lowest' });
    if (floorY != null) {
      const desk = surfaceY - floorY;
      msg = `Mesa a ${Math.round(desk * 100)} cm del piso`;
      if (desk < 0.55 || desk > 0.95) factor = 0.75 / desk;
    }
  }
  if (!msg) { box.style.display = 'none'; return; }
  box.style.display = '';
  if (factor) {
    scaleFix = factor;
    const what = mode === 'piso' ? 'un techo a 2.5 m' : 'una mesa de 75 cm';
    box.innerHTML = `<span class="pill bad">escala dudosa</span> ${msg}. Si esperabas ${what}, todo está ${factor > 1 ? 'achicado' : 'agrandado'} ×${factor.toFixed(2)}. <button id="applyFix">Corregir escala</button>`;
    $('applyFix').onclick = applyScaleFix;
  } else {
    box.innerHTML = `<span class="pill ok">escala OK</span> ${msg}`;
  }
}

function applyScaleFix() {
  if (!scaleFix) return;
  cloud.rescale(scaleFix);
  setSlider('drop', Math.min(1.8, settings.drop * scaleFix));
  analyze();
}

function renderObstacleList() {
  const ul = $('obstacles');
  const { obstacles, surfaceY } = analysis;
  if (surfaceY == null) {
    ul.innerHTML = `<li style="color:var(--mut)">Buscando ${analysis.mode === 'piso' ? 'el piso' : 'la superficie del escritorio'}… Inclina el celular hacia abajo.</li>`;
    return;
  }
  if (!obstacles.length) {
    ul.innerHTML = '<li style="color:var(--mut)">Superficie encontrada; todavía sin obstáculos.</li>';
    return;
  }
  const cm = (m) => Math.round(m * 100);
  ul.innerHTML = obstacles
    .map((o) => {
      const cxm = (o.x0 + o.x1) / 2, czm = (o.z0 + o.z1) / 2;
      const deg = Math.round(((Math.atan2(-cxm, -czm) * 180) / Math.PI + 360) % 360);
      const side = deg < 15 || deg > 345 ? 'al frente' : deg > 165 && deg < 195 ? 'detrás' : deg < 180 ? `${deg}° a la izquierda` : `${360 - deg}° a la derecha`;
      const tag = analysis.mode === 'piso' ? 'en el piso' : o.kind === 'mesa' ? 'sobre la mesa' : 'pared o mueble';
      return `<li><b>#${o.id}</b> <span style="color:var(--mut)">${tag}</span> · ${cm(o.x1 - o.x0)} × ${cm(o.z1 - o.z0)} cm, alto ${cm(o.top)} cm · a ${o.near.toFixed(2)} m, ${side}</li>`;
    })
    .join('');
}

// ---------------------------------------------------------------- radar 2D
const radar = $('radar');
const rg = radar.getContext('2d');

function drawRadar() {
  const W = radar.width, H = radar.height, cx = W / 2, cy = H / 2;
  const range = settings.radarRange;
  const s = (W / 2 - 10) / range; // píxeles por metro
  rg.fillStyle = '#05080c';
  rg.fillRect(0, 0, W, H);

  // anillos cada 50 cm
  rg.strokeStyle = '#18303a';
  rg.fillStyle = '#3d5a66';
  rg.font = '20px system-ui';
  rg.lineWidth = 1.5;
  for (let r = 0.5; r <= range + 1e-6; r += 0.5) {
    rg.beginPath(); rg.arc(cx, cy, r * s, 0, Math.PI * 2); rg.stroke();
    rg.fillText(r.toFixed(1) + ' m', cx + 4, cy - r * s + 20);
  }
  rg.beginPath(); rg.moveTo(cx, 0); rg.lineTo(cx, H); rg.moveTo(0, cy); rg.lineTo(W, cy); rg.stroke();

  // haz de la cámara (como el barrido de un LiDAR)
  if (lastPose) {
    const half = (settings.fov * 0.75 * Math.PI) / 360; // en vertical se ve el lado corto
    const a = -Math.PI / 2 - (lastPose.yaw * Math.PI) / 180;
    const grad = rg.createRadialGradient(cx, cy, 0, cx, cy, range * s);
    grad.addColorStop(0, 'rgba(60,200,120,.35)');
    grad.addColorStop(1, 'rgba(60,200,120,0)');
    rg.fillStyle = grad;
    rg.beginPath(); rg.moveTo(cx, cy); rg.arc(cx, cy, range * s, a - half, a + half); rg.closePath(); rg.fill();
  }

  const { pts, surfaceY, grid: g2, obstacles } = analysis;
  // superficie del escritorio en gris azulado
  if (surfaceY != null) {
    rg.fillStyle = 'rgba(80,130,160,.35)';
    for (const p of pts) {
      if (Math.abs(p.y - surfaceY) > 0.02) continue;
      rg.fillRect(cx + p.x * s - 1, cy + p.z * s - 1, 2, 2);
    }
  }
  // celdas de obstáculo, más brillantes cuanto más altas
  const cell = 0.02;
  const inObstacle = new Set();
  const isWall = new Set();
  for (const o of obstacles) for (const c of o.cells) { inObstacle.add(c); if (o.kind === 'piso') isWall.add(c); }
  for (const c of g2.values()) {
    if (!inObstacle.has(c)) continue;
    const t = Math.min(1, c.top / 0.5);
    rg.fillStyle = isWall.has(c) ? 'rgba(150,160,180,.55)' : `rgba(255,${Math.round(170 - 110 * t)},40,${0.55 + 0.45 * t})`;
    rg.fillRect(cx + c.gx * cell * s, cy + c.gz * cell * s, Math.ceil(cell * s), Math.ceil(cell * s));
  }

  // contorno tipo LiDAR: el obstáculo más cercano en cada dirección
  const bins = new Array(180).fill(Infinity);
  for (const c of inObstacle) {
    const x = (c.gx + 0.5) * cell, z = (c.gz + 0.5) * cell;
    const ang = ((Math.atan2(-x, -z) * 180) / Math.PI + 360) % 360;
    const b = Math.floor(ang / 2);
    bins[b] = Math.min(bins[b], Math.hypot(x, z));
  }
  rg.fillStyle = '#4dff9a';
  for (let b = 0; b < 180; b++) {
    if (!isFinite(bins[b])) continue;
    const a = -Math.PI / 2 - ((b * 2 + 1) * Math.PI) / 180;
    rg.beginPath(); rg.arc(cx + Math.cos(a) * bins[b] * s, cy + Math.sin(a) * bins[b] * s, 3.5, 0, Math.PI * 2); rg.fill();
  }

  // cajas y etiquetas
  rg.strokeStyle = '#ffb060';
  rg.lineWidth = 2;
  rg.fillStyle = '#ffd7a8';
  rg.font = 'bold 22px system-ui';
  for (const o of obstacles) {
    rg.strokeStyle = o.kind === 'mesa' ? '#ffb060' : '#8d96a8';
    rg.strokeRect(cx + o.x0 * s, cy + o.z0 * s, (o.x1 - o.x0) * s, (o.z1 - o.z0) * s);
    rg.fillText('#' + o.id, cx + o.x0 * s, cy + o.z0 * s - 6);
  }

  // el usuario / celular en el centro
  rg.fillStyle = '#4da3ff';
  rg.beginPath(); rg.arc(cx, cy, 8, 0, Math.PI * 2); rg.fill();
  rg.fillStyle = '#8b95a3';
  rg.font = '18px system-ui';
  rg.fillText('frente ↑', cx + 10, 22);
}

// ---------------------------------------------------------------- profundidad
let depthPipe = null;
let depthLoading = null;
function loadModel() {
  if (depthLoading) return depthLoading;
  depthLoading = (async () => {
    $('modelState').textContent = 'descargando…';
    const { pipeline } = await import('@huggingface/transformers');
    const webgpu = !!navigator.gpu && !!(await navigator.gpu.requestAdapter().catch(() => null));
    depthPipe = await pipeline('depth-estimation', MODEL_ID, {
      device: webgpu ? 'webgpu' : 'wasm',
      dtype: webgpu ? 'fp16' : 'q8',
      progress_callback: (p) => {
        if (p.status === 'progress' && p.file?.endsWith('.onnx')) $('modelState').textContent = `descargando ${Math.round(p.progress)}%`;
      },
    });
    $('modelState').textContent = webgpu ? 'listo (GPU)' : 'listo (CPU)';
    $('modelState').className = 'pill ok';
    return depthPipe;
  })().catch((err) => {
    console.error(err);
    $('modelState').textContent = /fetch/i.test(String(err.message)) ? 'sin internet para descargar el modelo' : 'error: ' + (err.message || err);
    $('modelState').className = 'pill bad';
    depthLoading = null;
    throw err;
  });
  return depthLoading;
}

async function estimateDepth(rgbaCanvas) {
  const pipe = await loadModel();
  const { RawImage } = await import('@huggingface/transformers');
  const img = RawImage.fromCanvas(rgbaCanvas);
  const out = await pipe(img);
  const t = out.predicted_depth;
  const [h, w] = t.dims.slice(-2);
  return { raw: t.data, w, h };
}

/**
 * Pasa la salida relativa del modelo a metros. Usa la mesa como regla (altura
 * conocida del celular) y lo ya escaneado para no perder la escala. Si no hay
 * ninguna referencia fiable, devuelve null y el fotograma se omite.
 */
function depthFromModel(raw, w, h, orient) {
  if (alpha0 == null) alpha0 = orient.alpha;
  if ($('calib').value !== 'range') {
    const M = cameraToWorld(orient, alpha0);
    const r = metricFromModel(raw, w, h, M, { cloudPts: cloud.points(2), fovLong: settings.fov, drop: settings.drop, far: settings.far });
    return r ? { depth: r.depth, how: r.how } : null;
  }
  return { depth: toMetricDepth(raw, { mode: 'disparity', near: settings.near, far: settings.far }), how: 'cerca/lejos' };
}

function skipFrame() {
  skipped++;
  $('frameInfo').textContent = `Fotograma omitido: no veo la mesa ni algo ya escaneado. Apunta un poco más hacia la mesa. (${skipped} omitidos)`;
}

// ---------------------------------------------------------------- fotogramas
const work = document.createElement('canvas');
const workCtx = work.getContext('2d', { willReadFrequently: true });

function drawPreview(rgba, depth, w, h) {
  const a = $('prevRgb'), b = $('prevDepth');
  a.width = b.width = w; a.height = b.height = h;
  a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  // Colores según el rango de ESTE fotograma, para ver el degradado del modelo
  // (amarillo = cerca, violeta = lejos). Si sale de un solo color, la IA no
  // está distinguiendo distancias.
  const vals = [];
  for (let i = 0; i < w * h; i += 5) if (depth[i] > 0) vals.push(depth[i]);
  vals.sort((x, y) => x - y);
  const lo = vals[Math.floor(vals.length * 0.02)] || 0, hi = vals[Math.floor(vals.length * 0.98)] || 1;
  const img = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const d = depth[i];
    const t = d > 0 ? 1 - Math.min(1, Math.max(0, (d - lo) / Math.max(1e-6, hi - lo))) : -1;
    if (t < 0) { img.data[i * 4 + 3] = 255; continue; }
    img.data[i * 4] = 60 + 195 * t; img.data[i * 4 + 1] = 30 + 190 * t * t; img.data[i * 4 + 2] = 140 * (1 - t) + 40;
    img.data[i * 4 + 3] = 255;
  }
  b.getContext('2d').putImageData(img, 0, 0);
  $('depthRange').textContent = vals.length
    ? `Profundidad de este fotograma: de ${lo.toFixed(2)} m (amarillo) a ${hi.toFixed(2)} m (violeta)`
    : 'Este fotograma no tiene profundidad válida';
}

function integrate(orient, depth, rgba, w, h, how = '') {
  if (alpha0 == null) alpha0 = orient.alpha;
  const M = cameraToWorld(orient, alpha0);
  const yaw = viewYaw(M), pitch = viewPitch(M);
  lastPose = { M, yaw, pitch };
  const { points, colors } = backProject(depth, w, h, M, { fovLong: settings.fov, stride: 2, rgb: rgba, maxRange: settings.far });
  cloud.add(points, colors);
  // cobertura: los sectores de 10° que entraron en la imagen
  const half = (settings.fov * 0.75) / 2;
  for (let d = -half; d <= half; d += 5) coverage[Math.floor((((yaw + d) % 360) + 360) % 360 / 10)] = 1;
  frames++;
  if (how === 'mesa') calibrated++; // "mesa" = calibrado con la regla (mesa o piso)
  drawPreview(rgba, depth, w, h);
  $('frameInfo').textContent = `Fotogramas: ${frames} · puntos: ${cloud.map.size.toLocaleString()} · rumbo ${yaw.toFixed(0)}° · inclinación ${pitch.toFixed(0)}° · ${lastMs.toFixed(0)} ms/fotograma · escala: ${how === 'mesa' ? 'regla' : how || 'exacta'} (${calibrated}/${frames} con la regla, ${skipped} omitidos)${cloud.full ? ' · ⚠ memoria llena: borra el escaneo' : ''}`;
  scheduleAnalysis();
}

let busy = false;
async function handlePhoneFrame(buf) {
  if (busy) return; // descarta si todavía se procesa el anterior
  busy = true;
  const t0 = performance.now();
  try {
    const view = new DataView(buf);
    const hl = view.getUint32(0);
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const blob = new Blob([new Uint8Array(buf, 4 + hl)], { type: 'image/jpeg' });
    const bmp = await createImageBitmap(blob);
    work.width = bmp.width; work.height = bmp.height;
    workCtx.drawImage(bmp, 0, 0);
    const rgba = workCtx.getImageData(0, 0, work.width, work.height).data;
    const { raw, w, h } = await estimateDepth(work);
    if (w !== work.width || h !== work.height) throw new Error(`tamaño inesperado ${w}x${h}`);
    const r = depthFromModel(raw, w, h, header);
    lastMs = performance.now() - t0;
    if (r) integrate(header, r.depth, rgba, w, h, r.how);
    else skipFrame();
  } catch (err) {
    console.error(err);
  } finally {
    busy = false;
    sendReady();
  }
}

// ---------------------------------------------------------------- conexión
let ws;
function sendReady() {
  if (ws?.readyState !== 1) return;
  ws.send(JSON.stringify({
    type: 'ready',
    coverage,
    alpha0: alpha0 ?? 0,
    stats: `${cloud.map.size.toLocaleString()} puntos · ${analysis.obstacles.length} obstáculos`,
  }));
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=viewer`);
  ws.binaryType = 'arraybuffer';
  ws.onclose = () => setTimeout(connect, 1500);
  ws.onmessage = (ev) => {
    if (typeof ev.data !== 'string') { handlePhoneFrame(ev.data); return; }
    const msg = JSON.parse(ev.data);
    if (msg.type === 'presence') {
      const ok = msg.phones > 0;
      $('phoneState').textContent = ok ? 'conectado' : 'sin conectar';
      $('phoneState').className = 'pill ' + (ok ? 'ok' : 'bad');
      if (ok) loadModel().catch(() => {});
    } else if (msg.type === 'zero') {
      setZero(msg.alpha);
    } else if (msg.type === 'start') {
      loadModel().catch(() => {});
      sendReady();
    }
  };
}

function setZero(alpha) {
  // Cambiar el frente después de escanear desalinearía la nube: se reinicia.
  clearScan();
  alpha0 = alpha;
}

function clearScan() {
  cloud.clear();
  coverage.fill(0);
  alpha0 = null;
  frames = 0;
  calibrated = 0;
  skipped = 0;
  analysis = { surfaceY: null, obstacles: [], grid: new Map(), pts: [] };
  cloudDirty = true;
  renderObstacleList();
  sendReady();
}

async function showConnectInfo() {
  try {
    const info = await (await fetch('/info.json')).json();
    const u = info.phoneUrls[0];
    if (u) {
      $('qr').src = '/qr.svg?u=' + encodeURIComponent(u);
      $('urls').innerHTML = `Escanea el QR con la cámara del celular o escribe:<br><b>${info.phoneUrls.join('<br>')}</b><br>Mismo Wi-Fi que la PC. Acepta el aviso de certificado.`;
    } else {
      $('urls').textContent = 'No encontré la IP de la PC en la red local. Conecta la PC al Wi-Fi y reinicia el servidor.';
    }
  } catch {
    /* sin servidor */
  }
}

// ---------------------------------------------------------------- demo
let demoRunning = false;
$('demo').onclick = async () => {
  if (demoRunning) { demoRunning = false; return; }
  const mode = refMode();
  if ($('calib').value !== 'range') setSlider('drop', mode === 'piso' ? DEMO_FLOOR_DROP : DEMO_DESK_DROP);
  clearScan();
  alpha0 = 0; // en el ejemplo, "frente" es el monitor
  demoRunning = true;
  $('demo').textContent = 'Detener ejemplo';
  const total = mode === 'piso' ? 120 : 90;
  for (let k = 0; k < total && demoRunning; k++) {
    const t0 = performance.now();
    const orient = demoOrientation(k, total, mode);
    const { depth: truth, rgba, w, h } = renderDemoFrame(orient, { fovLong: settings.fov });
    // Simula lo que entrega Depth Anything: profundidad inversa con escala y
    // desplazamiento distintos en cada fotograma, más algo de ruido.
    const a = 2 + Math.random() * 3, b = Math.random();
    const raw = truth.map((z) => (z > 0 ? a / z : 0) + b + (Math.random() - 0.5) * 0.04 * a);
    const r = depthFromModel(raw, w, h, orient);
    lastMs = performance.now() - t0;
    if (r) integrate(orient, r.depth, rgba, w, h, r.how);
    else skipFrame();
    await new Promise((r) => setTimeout(r, 60));
  }
  demoRunning = false;
  $('demo').textContent = 'Probar con escena de ejemplo';
  analyze();
};
$('clear').onclick = clearScan;
$('zero').onclick = () => { if (lastPose) clearScan(); };

function download(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('ply').onclick = () => {
  const pts = cloud.points(2);
  let s = `ply\nformat ascii 1.0\nelement vertex ${pts.length}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`;
  for (const p of pts) s += `${p.x.toFixed(4)} ${p.y.toFixed(4)} ${p.z.toFixed(4)} ${Math.round(p.r)} ${Math.round(p.g)} ${Math.round(p.b)}\n`;
  download('escaneo.ply', s, 'text/plain');
};
$('json').onclick = () => {
  const { surfaceY, obstacles } = analysis;
  const data = {
    unidades: 'metros',
    ejes: 'x derecha, y arriba, z hacia atrás; el celular está en el origen y "frente" es -z',
    alturaSuperficie: surfaceY,
    obstaculos: obstacles.map((o) => ({
      id: o.id,
      x: [o.x0, o.x1],
      z: [o.z0, o.z1],
      alto: o.top,
      distancia: o.near,
    })),
  };
  download('obstaculos.json', JSON.stringify(data, null, 2), 'application/json');
};

// ---------------------------------------------------------------- bucle
function tick() {
  requestAnimationFrame(tick);
  if (cloudDirty) rebuildCloud();
  if (lastPose) {
    const m = new THREE.Matrix4().set(
      lastPose.M[0], lastPose.M[1], lastPose.M[2], 0,
      lastPose.M[3], lastPose.M[4], lastPose.M[5], 0,
      lastPose.M[6], lastPose.M[7], lastPose.M[8], 0,
      0, 0, 0, 1,
    );
    phone.quaternion.setFromRotationMatrix(m);
  }
  $('overlay').textContent = analysis.surfaceY != null
    ? `Superficie a ${Math.round(-analysis.surfaceY * 100)} cm bajo el celular · ${analysis.obstacles.length} obstáculos`
    : 'Gira despacio con el celular mirando un poco hacia abajo';
  drawRadar();
  controls.update();
  renderer.render(scene, camera);
}

showConnectInfo();
connect();
renderObstacleList();
tick();
// Exponer para pruebas automáticas
window.__scanner = { cloud, get analysis() { return analysis; }, settings };
