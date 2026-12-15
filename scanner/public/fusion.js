// Matemática del escáner, sin dependencias (se puede probar en Node).
//
// Sistemas de coordenadas
//  - Imagen: u a la derecha, v hacia abajo (píxeles).
//  - Cámara (como three.js): x derecha, y arriba, mira hacia -z.
//  - Dispositivo (W3C DeviceOrientation): x derecha, y hacia el borde superior,
//    z sale de la pantalla. La cámara trasera mira hacia -z del dispositivo.
//  - Tierra (W3C): x este, y norte, z arriba.
//  - Mundo (three.js): X = este, Y = arriba, Z = sur. Origen = el celular.

const DEG = Math.PI / 180;

/** Matriz 3x3 (fila mayor) dispositivo -> tierra a partir de alpha, beta, gamma. */
export function deviceToEarth(alpha, beta, gamma) {
  const a = alpha * DEG, b = beta * DEG, g = gamma * DEG;
  const ca = Math.cos(a), sa = Math.sin(a);
  const cb = Math.cos(b), sb = Math.sin(b);
  const cg = Math.cos(g), sg = Math.sin(g);
  // R = Rz(alpha) * Rx(beta) * Ry(gamma)
  return [
    ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg,
    sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg,
    -cb * sg, sb, cb * cg,
  ];
}

/**
 * Matriz 3x3 cámara(imagen en pantalla) -> mundo three.js.
 * screenAngle: 0 vertical, 90 / -90 / 270 horizontal (screen.orientation.angle).
 * alpha0: rumbo que se toma como "frente" (yaw cero).
 */
export function cameraToWorld({ alpha, beta, gamma, screen = 0 }, alpha0 = 0) {
  const R = deviceToEarth(alpha - alpha0, beta, gamma);
  // pantalla -> dispositivo: rotación de -screen alrededor de z
  const s = -screen * DEG;
  const cs = Math.cos(s), ss = Math.sin(s);
  const S = [cs, -ss, 0, ss, cs, 0, 0, 0, 1];
  const M = mul3(R, S);
  // tierra (x este, y norte, z arriba) -> mundo (X este, Y arriba, Z sur)
  return [
    M[0], M[1], M[2],
    M[6], M[7], M[8],
    -M[3], -M[4], -M[5],
  ];
}

function mul3(A, B) {
  const C = new Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return C;
}

/** Rumbo horizontal (grados, 0..360, antihorario visto desde arriba) hacia donde mira la cámara. */
export function viewYaw(M) {
  // dirección de la cámara = M * (0,0,-1)
  const x = -M[2], z = -M[8];
  return ((Math.atan2(-x, -z) / DEG) % 360 + 360) % 360;
}

/** Ángulo de la cámara respecto a la horizontal (negativo = mirando hacia abajo). */
export function viewPitch(M) {
  return Math.asin(Math.max(-1, Math.min(1, -M[5]))) / DEG;
}

/**
 * Convierte el mapa del modelo en distancias (metros).
 *  - mode 'disparity': el modelo da profundidad inversa relativa (Depth Anything).
 *    Se normaliza con percentiles y se reparte entre near y far.
 *  - mode 'metric': el mapa ya está en metros.
 */
export function toMetricDepth(raw, { mode = 'disparity', near = 0.35, far = 3.0 } = {}) {
  const n = raw.length;
  const out = new Float32Array(n);
  if (mode === 'metric') {
    out.set(raw);
    return out;
  }
  const sample = [];
  const step = Math.max(1, Math.floor(n / 4000));
  for (let i = 0; i < n; i += step) sample.push(raw[i]);
  sample.sort((x, y) => x - y);
  const lo = sample[Math.floor(sample.length * 0.02)];
  const hi = sample[Math.floor(sample.length * 0.98)];
  const span = Math.max(1e-6, hi - lo);
  const invNear = 1 / near, invFar = 1 / far;
  for (let i = 0; i < n; i++) {
    let d = (raw[i] - lo) / span; // 1 = cerca, 0 = lejos
    d = d < 0 ? 0 : d > 1 ? 1 : d;
    out[i] = 1 / (invFar + d * (invNear - invFar));
  }
  return out;
}

/**
 * Proyecta un mapa de profundidad a puntos del mundo.
 * depth: Float32Array w*h en metros. rgb: Uint8ClampedArray RGBA w*h opcional.
 * fovLong: campo de visión (grados) del lado largo de la imagen.
 */
export function backProject(depth, w, h, M, { fovLong = 69, stride = 2, rgb = null, maxRange = 3.5, edgeTol = 0.08 } = {}) {
  const f = (Math.max(w, h) / 2) / Math.tan((fovLong * DEG) / 2);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const pts = [];
  const cols = [];
  for (let v = stride; v < h - stride; v += stride) {
    for (let u = stride; u < w - stride; u += stride) {
      const i = v * w + u;
      const z = depth[i];
      if (!(z > 0.05) || z > maxRange) continue;
      // Quita "píxeles voladores" en bordes de objetos (saltos fuertes de profundidad).
      const dz = Math.max(
        Math.abs(depth[i - stride] - z),
        Math.abs(depth[i + stride] - z),
        Math.abs(depth[i - stride * w] - z),
        Math.abs(depth[i + stride * w] - z),
      );
      if (dz > edgeTol * z) continue;
      const xc = ((u - cx) / f) * z;
      const yc = (-(v - cy) / f) * z;
      const zc = -z;
      pts.push(
        M[0] * xc + M[1] * yc + M[2] * zc,
        M[3] * xc + M[4] * yc + M[5] * zc,
        M[6] * xc + M[7] * yc + M[8] * zc,
      );
      if (rgb) cols.push(rgb[i * 4], rgb[i * 4 + 1], rgb[i * 4 + 2]);
      else cols.push(200, 200, 200);
    }
  }
  return { points: pts, colors: cols };
}

/**
 * Nube acumulada en vóxeles: cada celda guarda el promedio de sus puntos.
 * Las celdas lejanas son más grandes (el modelo es menos preciso a lo lejos) y
 * las que se vieron una sola vez se borran después de unos fotogramas: son
 * casi siempre ruido, y si se quedaran llenarían la memoria.
 */
export class VoxelCloud {
  constructor(size = 0.015, maxVoxels = 400000) {
    this.size = size;
    this.maxVoxels = maxVoxels;
    this.map = new Map();
    this.version = 0;
    this.frame = 0;
    this.full = false;
  }
  clear() {
    this.map.clear();
    this.version++;
    this.frame = 0;
    this.full = false;
  }
  key(x, y, z) {
    const r = Math.hypot(x, z);
    const lvl = r < 1.5 ? 1 : r < 3 ? 2 : 4;
    const s = this.size * lvl;
    return `${lvl}:${Math.floor(x / s)},${Math.floor(y / s)},${Math.floor(z / s)}`;
  }
  add(points, colors) {
    this.frame++;
    if (this.map.size > this.maxVoxels * 0.85) this.prune(3);
    else if (this.frame % 5 === 0) this.prune(10);
    this.full = false;
    for (let i = 0, j = 0; i < points.length; i += 3, j += 3) {
      const k = this.key(points[i], points[i + 1], points[i + 2]);
      let c = this.map.get(k);
      if (!c) {
        if (this.map.size >= this.maxVoxels) { this.full = true; continue; }
        c = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, n: 0, f: this.frame };
        this.map.set(k, c);
      }
      c.x += points[i]; c.y += points[i + 1]; c.z += points[i + 2];
      c.r += colors[j]; c.g += colors[j + 1]; c.b += colors[j + 2];
      c.n++;
    }
    this.version++;
  }
  /** Borra las celdas vistas una sola vez hace más de `age` fotogramas. */
  prune(age) {
    const limit = this.frame - age;
    for (const [k, c] of this.map) if (c.n < 2 && c.f < limit) this.map.delete(k);
  }
  /** Multiplica toda la nube por k (corregir la escala). */
  rescale(k) {
    const old = [...this.map.values()];
    this.map.clear();
    for (const c of old) {
      const x = (c.x / c.n) * k, y = (c.y / c.n) * k, z = (c.z / c.n) * k;
      const key = this.key(x, y, z);
      const d = this.map.get(key);
      if (d) {
        d.x += x * c.n; d.y += y * c.n; d.z += z * c.n;
        d.r += c.r; d.g += c.g; d.b += c.b; d.n += c.n;
      } else {
        this.map.set(key, { x: x * c.n, y: y * c.n, z: z * c.n, r: c.r, g: c.g, b: c.b, n: c.n, f: c.f });
      }
    }
    this.version++;
  }
  /** Devuelve los vóxeles vistos al menos minHits veces (filtra ruido). */
  points(minHits = 2) {
    const out = [];
    for (const c of this.map.values()) {
      if (c.n < minHits) continue;
      out.push({ x: c.x / c.n, y: c.y / c.n, z: c.z / c.n, r: c.r / c.n, g: c.g / c.n, b: c.b / c.n, n: c.n });
    }
    return out;
  }
}

/**
 * Busca planos horizontales (mesa, piso, techo): alturas donde se juntan
 * muchos puntos y destacan sobre su entorno. Devuelve [{ y, count }].
 */
export function findHorizontalPlanes(pts, { bin = 0.01, minY = -2.5, maxY = 2.5, minPoints = 60 } = {}) {
  const hist = new Map();
  for (const p of pts) {
    if (p.y < minY || p.y > maxY) continue;
    const k = Math.round(p.y / bin);
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  const smooth = new Map();
  let maxCount = 0;
  for (const [k, c] of hist) {
    const v = c + 0.5 * ((hist.get(k - 1) || 0) + (hist.get(k + 1) || 0));
    smooth.set(k, v);
    maxCount = Math.max(maxCount, v);
  }
  const planes = [];
  for (const [k, v] of smooth) {
    if (v < Math.max(minPoints, maxCount * 0.03)) continue;
    // debe ser un máximo local y destacar sobre su entorno (paredes, objetos)
    if (v < (smooth.get(k - 1) || 0) || v < (smooth.get(k + 1) || 0)) continue;
    let bg = 0;
    for (const dk of [-6, -5, -4, -3, 3, 4, 5, 6]) bg += smooth.get(k + dk) || 0;
    if (v < 4 * (bg / 8)) continue;
    planes.push({ y: k * bin, count: v });
  }
  return planes.sort((p, q) => p.y - q.y);
}

/**
 * Altura de la superficie de referencia bajo el celular.
 * pick 'highest': la mesa (el plano más alto bajo el celular, no el piso).
 * pick 'lowest': el piso.
 */
export function findSurfaceHeight(pts, { minDrop = 0.1, maxDrop = 1.6, pick = 'highest', ...rest } = {}) {
  const planes = findHorizontalPlanes(pts, { minY: -maxDrop, maxY: -minDrop, ...rest });
  if (!planes.length) return null;
  return pick === 'lowest' ? planes[0].y : planes[planes.length - 1].y;
}

/**
 * Techo: el plano horizontal con más puntos por encima del celular. Si el
 * modelo lo ve muy disperso para formar un plano, usa la altura hasta la que
 * llegan las paredes (percentil 99.5 de los puntos de arriba).
 */
export function findCeilingHeight(pts, { minRise = 0.3, maxRise = 2.5 } = {}) {
  // bins más anchos: el techo está lejos y el modelo lo ve más disperso
  const planes = findHorizontalPlanes(pts, { bin: 0.04, minY: minRise, maxY: maxRise, minPoints: 150 });
  if (planes.length) return planes.reduce((a, b) => (b.count > a.count ? b : a)).y;
  const ys = [];
  for (const p of pts) if (p.y > minRise && p.y < maxRise) ys.push(p.y);
  if (ys.length < 300) return null;
  ys.sort((a, b) => a - b);
  return ys[Math.floor(ys.length * 0.995)];
}

/**
 * Detecta obstáculos: todo lo que sobresale de la superficie se proyecta a una
 * rejilla vista desde arriba y se agrupa en manchas conectadas.
 */
export function detectObstacles(pts, surfaceY, { cell = 0.02, minHeight = 0.025, maxHeight = 1.2, minCells = 6, maxRange = 3.0 } = {}) {
  const grid = new Map();
  // Celdas con puntos justo por debajo del nivel de la mesa: ahí hay algo que
  // sigue hacia abajo (pared, mueble, silla). El piso visto bajo la mesa queda
  // mucho más abajo y no cuenta.
  const below = new Set();
  for (const p of pts) {
    const hgt = p.y - surfaceY;
    if (hgt < -0.06 && hgt > -0.3) below.add(Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell));
    if (hgt < minHeight || hgt > maxHeight) continue;
    if (Math.hypot(p.x, p.z) > maxRange) continue;
    const gx = Math.floor(p.x / cell), gz = Math.floor(p.z / cell);
    const k = gx + ',' + gz;
    const c = grid.get(k);
    if (c) { c.top = Math.max(c.top, hgt); c.n++; }
    else grid.set(k, { gx, gz, top: hgt, n: 1 });
  }
  const seen = new Set();
  const obstacles = [];
  for (const [k, start] of grid) {
    if (seen.has(k)) continue;
    const stack = [start];
    seen.add(k);
    const cells = [];
    while (stack.length) {
      const c = stack.pop();
      cells.push(c);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const nk = (c.gx + dx) + ',' + (c.gz + dz);
          if (!seen.has(nk) && grid.has(nk)) { seen.add(nk); stack.push(grid.get(nk)); }
        }
    }
    if (cells.length < minCells) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0, near = Infinity, grounded = 0;
    for (const c of cells) {
      if (below.has(c.gx + ',' + c.gz)) grounded++;
      x0 = Math.min(x0, c.gx * cell); x1 = Math.max(x1, (c.gx + 1) * cell);
      z0 = Math.min(z0, c.gz * cell); z1 = Math.max(z1, (c.gz + 1) * cell);
      top = Math.max(top, c.top);
      near = Math.min(near, Math.hypot((c.gx + 0.5) * cell, (c.gz + 0.5) * cell));
    }
    // "mesa": está apoyado en el escritorio. "piso": sigue hacia abajo (pared, mueble, silla).
    const kind = grounded > cells.length * 0.25 ? 'piso' : 'mesa';
    obstacles.push({ x0, x1, z0, z1, top, near, cells, kind });
  }
  obstacles.sort((a, b) => (a.kind === b.kind ? a.near - b.near : a.kind === 'mesa' ? -1 : 1));
  obstacles.forEach((o, i) => (o.id = i + 1));
  return { obstacles, grid };
}

/**
 * Depth Anything entrega "profundidad inversa" con escala y desplazamiento
 * desconocidos que cambian en cada fotograma: disp = a * (1/z) + b.
 * Si conocemos 1/z en algunos píxeles (la mesa, o lo ya escaneado), podemos
 * despejar a y b con RANSAC y pasar todo el fotograma a metros.
 */
export function fitInverseAffine(S, D, span, { iters = 300, tol = 0.025, minInliers = 0.2, minGradient = 0.15 } = {}) {
  const n = S.length;
  if (n < 40) return null;
  const thr = tol * span;
  let sMin = Infinity, sMax = -Infinity;
  for (const v of S) { if (v < sMin) sMin = v; if (v > sMax) sMax = v; }
  // Las referencias deben cubrir un rango de distancias y explicar un
  // degradado real; si todo está a la misma distancia (una pared de frente)
  // la escala no queda determinada.
  if (sMax < sMin * 1.25) return null;
  const minA = (minGradient * span) / Math.max(1e-6, sMax - sMin);
  let best = null, bestCount = 0;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let it = 0; it < iters; it++) {
    const i = Math.floor(rnd() * n), j = Math.floor(rnd() * n);
    if (Math.abs(S[i] - S[j]) < 0.05 * S[i]) continue;
    const a = (D[i] - D[j]) / (S[i] - S[j]);
    if (!(a > minA)) continue;
    const b = D[i] - a * S[i];
    let c = 0;
    for (let k = 0; k < n; k++) if (Math.abs(D[k] - (a * S[k] + b)) < thr) c++;
    if (c > bestCount) { bestCount = c; best = { a, b }; }
  }
  if (!best || bestCount < Math.max(30, n * minInliers)) return null;
  // Ajuste fino por mínimos cuadrados con los inliers
  let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
  for (let k = 0; k < n; k++) {
    if (Math.abs(D[k] - (best.a * S[k] + best.b)) >= thr) continue;
    sx += S[k]; sy += D[k]; sxx += S[k] * S[k]; sxy += S[k] * D[k]; m++;
  }
  let { a, b } = best;
  const den = m * sxx - sx * sx;
  if (Math.abs(den) > 1e-12) {
    const a2 = (m * sxy - sx * sy) / den;
    if (a2 > minA) { a = a2; b = (sy - a * sx) / m; }
  }
  return { a, b, inliers: bestCount / n };
}

function rangeOf(raw) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < raw.length; i++) { const v = raw[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return Math.max(1e-6, hi - lo);
}

function applyInverseAffine(raw, a, b, far) {
  const out = new Float32Array(raw.length);
  const minInv = 1 / (far * 1.5);
  for (let i = 0; i < raw.length; i++) {
    const inv = (raw[i] - b) / a;
    out[i] = inv > minInv ? 1 / inv : 0; // lo muy lejano o inválido se descarta
  }
  return out;
}

/** Referencias desde la mesa: píxeles cuyo rayo baja y tocaría la mesa a `drop` metros. */
function planeSamples(raw, w, h, M, { fovLong, drop, far, stride = 4 }) {
  const f = (Math.max(w, h) / 2) / Math.tan((fovLong * DEG) / 2);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const S = [], D = [];
  for (let v = 0; v < h; v += stride) {
    for (let u = 0; u < w; u += stride) {
      const xc = (u - cx) / f, yc = -(v - cy) / f;
      const ry = M[3] * xc + M[4] * yc - M[5];
      if (ry > -0.2) continue; // el rayo no baja lo suficiente
      const s = -ry / drop; // 1/z si el píxel estuviera sobre la mesa
      if (1 / s > far) continue;
      S.push(s);
      D.push(raw[v * w + u]);
    }
  }
  return { S, D };
}

/** Referencias desde lo ya escaneado: proyecta la nube en la cámara (con z-buffer). */
function cloudSamples(raw, w, h, M, pts, { fovLong, ds = 4 }) {
  const f = (Math.max(w, h) / 2) / Math.tan((fovLong * DEG) / 2);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const gw = Math.ceil(w / ds), gh = Math.ceil(h / ds);
  const zbuf = new Float32Array(gw * gh);
  const proj = [];
  for (const p of pts) {
    // cámara = M^T * mundo (M es ortonormal)
    const xc = M[0] * p.x + M[3] * p.y + M[6] * p.z;
    const yc = M[1] * p.x + M[4] * p.y + M[7] * p.z;
    const z = -(M[2] * p.x + M[5] * p.y + M[8] * p.z);
    if (z < 0.1) continue;
    const u = cx + (f * xc) / z, v = cy - (f * yc) / z;
    if (u < 0 || v < 0 || u >= w || v >= h) continue;
    const k = Math.floor(v / ds) * gw + Math.floor(u / ds);
    if (!zbuf[k] || z < zbuf[k]) zbuf[k] = z;
    proj.push(k, z);
  }
  // Promedia la superficie visible de cada celda (no solo el punto más cercano,
  // que sesgaría la escala hacia abajo fotograma tras fotograma).
  const sum = new Float32Array(gw * gh), cnt = new Uint16Array(gw * gh);
  for (let i = 0; i < proj.length; i += 2) {
    const k = proj[i], z = proj[i + 1];
    if (z <= zbuf[k] * 1.04) { sum[k] += z; cnt[k]++; }
  }
  for (let k = 0; k < zbuf.length; k++) zbuf[k] = cnt[k] >= 2 ? sum[k] / cnt[k] : 0;
  const S = [], D = [];
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const z = zbuf[gy * gw + gx];
      if (!z) continue;
      const u = Math.min(w - 1, gx * ds + (ds >> 1)), v = Math.min(h - 1, gy * ds + (ds >> 1));
      S.push(1 / z);
      D.push(raw[v * w + u]);
    }
  }
  return { S, D };
}

/**
 * Calibra la profundidad relativa usando la mesa como regla.
 * Devuelve { depth, a, b, inliers } o null si no hay suficiente mesa a la vista.
 */
export function calibrateWithPlane(raw, w, h, M, { fovLong = 69, drop = 0.4, far = 3.0 } = {}) {
  const { S, D } = planeSamples(raw, w, h, M, { fovLong, drop, far });
  const fit = fitInverseAffine(S, D, rangeOf(raw));
  return fit && { depth: applyInverseAffine(raw, fit.a, fit.b, far), ...fit };
}

/**
 * Pasa la salida del modelo a metros:
 *  - "mesa": usa la mesa a una altura conocida (escala absoluta).
 *  - "nube": alinea con lo ya escaneado; también evita confundir el piso con
 *    la mesa cuando se mira a un costado.
 *  - null: no hay referencia fiable y el fotograma se omite.
 */
export function metricFromModel(raw, w, h, M, { cloudPts = [], fovLong = 69, drop = 0.4, far = 3.0 } = {}) {
  const r = metricFromModelUnchecked(raw, w, h, M, { cloudPts, fovLong, drop, far });
  if (!r) return null;
  // Control: si casi todo quedó "pegado" al celular o casi nada es válido, la
  // escala colapsó (por ejemplo, tomó el piso como si fuera la mesa).
  let valid = 0, close = 0;
  for (let i = 0; i < r.depth.length; i += 7) {
    const z = r.depth[i];
    if (z > 0) { valid++; if (z < drop * 0.6) close++; }
  }
  if (valid < r.depth.length / 7 * 0.3 || close > valid * 0.6) return null;
  return r;
}

function metricFromModelUnchecked(raw, w, h, M, { cloudPts, fovLong, drop, far }) {
  const span = rangeOf(raw);
  let cloudFit = null;
  if (cloudPts.length > 500) {
    const { S, D } = cloudSamples(raw, w, h, M, cloudPts, { fovLong });
    if (S.length >= 60) cloudFit = fitInverseAffine(S, D, span, { minInliers: 0.35 });
  }
  const { S, D } = planeSamples(raw, w, h, M, { fovLong, drop, far });
  const planeFit = fitInverseAffine(S, D, span);
  // La mesa da la escala absoluta (sin deriva). Pero si contradice lo ya
  // escaneado, probablemente es el piso visto de lado: entonces manda la nube.
  if (planeFit && (!cloudFit || Math.abs(planeFit.a / cloudFit.a - 1) < 0.15)) {
    return { depth: applyInverseAffine(raw, planeFit.a, planeFit.b, far), how: 'mesa', ...planeFit };
  }
  if (cloudFit) return { depth: applyInverseAffine(raw, cloudFit.a, cloudFit.b, far), how: 'nube', ...cloudFit };
  return null;
}
