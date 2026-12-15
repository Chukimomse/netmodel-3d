// Escena de ejemplo (sin celular): un escritorio con monitor, PC, taza y teclado.
// Genera mapas de profundidad exactos por trazado de rayos, como si el celular
// girara despacio en su lugar. Sirve para probar todo el flujo.
import { cameraToWorld } from './fusion.js';

const DESK_Y = -0.4; // el celular está 40 cm por encima del escritorio

// Cajas alineadas a los ejes: [xmin, ymin, zmin, xmax, ymax, zmax, color]
const BOXES = [
  // escritorio (frente y a los lados del usuario)
  [-1.0, DESK_Y - 0.04, -1.0, 1.0, DESK_Y, -0.35, [150, 115, 80]],
  // monitor + pie
  [-0.32, DESK_Y + 0.12, -0.88, 0.32, DESK_Y + 0.5, -0.85, [25, 25, 30]],
  [-0.06, DESK_Y, -0.9, 0.06, DESK_Y + 0.12, -0.8, [40, 40, 45]],
  // torre de la PC a la derecha
  [0.5, DESK_Y, -0.85, 0.7, DESK_Y + 0.45, -0.42, [60, 60, 70]],
  // taza a la izquierda
  [-0.5, DESK_Y, -0.58, -0.42, DESK_Y + 0.1, -0.5, [230, 230, 235]],
  // teclado
  [-0.22, DESK_Y, -0.62, 0.22, DESK_Y + 0.03, -0.48, [35, 35, 40]],
  // piso y paredes de la habitación
  [-3, -1.2, -3, 3, -1.15, 3, [120, 120, 125]],
  [-3, -1.2, -2.0, 3, 1.5, -1.95, [200, 200, 190]],
  [-2.5, -1.2, -3, -2.45, 1.5, 3, [190, 200, 200]],
  [2.45, -1.2, -3, 2.5, 1.5, 3, [190, 200, 200]],
  [-3, -1.2, 2.45, 3, 1.5, 2.5, [200, 190, 200]],
  // techo a 2.5 m del piso
  [-3, 1.35, -3, 3, 1.4, 3, [230, 230, 230]],
  // repisa alta contra la pared izquierda
  [-2.45, -1.15, 0.2, -2.1, 0.6, 1.2, [90, 60, 40]],
];
/** Altura real del celular sobre el piso en la escena de ejemplo. */
export const DEMO_FLOOR_DROP = 1.15;
export const DEMO_DESK_DROP = -DESK_Y;

function rayBox(o, d, b) {
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const inv = 1 / d[k];
    let ta = (b[k] - o[k]) * inv, tb = (b[k + 3] - o[k]) * inv;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return Infinity;
  }
  return t0 > 1e-4 ? t0 : Infinity;
}

/** Fotograma sintético: devuelve profundidad (m, a lo largo del eje de la cámara) y RGBA. */
export function renderDemoFrame(orient, { w = 120, h = 160, fovLong = 69, noise = 0.005 } = {}) {
  const M = cameraToWorld(orient, 0);
  const f = (Math.max(w, h) / 2) / Math.tan((fovLong * Math.PI) / 360);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const depth = new Float32Array(w * h);
  const rgba = new Uint8ClampedArray(w * h * 4);
  const o = [0, 0, 0];
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const xc = (u - cx) / f, yc = -(v - cy) / f, zc = -1;
      const d = [
        M[0] * xc + M[1] * yc + M[2] * zc,
        M[3] * xc + M[4] * yc + M[5] * zc,
        M[6] * xc + M[7] * yc + M[8] * zc,
      ];
      let best = Infinity, col = [0, 0, 0];
      for (const b of BOXES) {
        const t = rayBox(o, d, b);
        if (t < best) { best = t; col = b[6]; }
      }
      const i = v * w + u;
      // t es la distancia en unidades de z de cámara porque |zc| = 1
      depth[i] = best === Infinity ? 0 : best * (1 + noise * (Math.random() * 2 - 1));
      const shade = best === Infinity ? 0 : Math.max(0.45, 1 - best / 6);
      rgba[i * 4] = col[0] * shade;
      rgba[i * 4 + 1] = col[1] * shade;
      rgba[i * 4 + 2] = col[2] * shade;
      rgba[i * 4 + 3] = 255;
    }
  }
  return { depth, rgba, w, h };
}

/**
 * Trayectoria: empieza mirando la mesa de frente (así la primera calibración
 * usa la mesa y no el piso), gira a la derecha y luego barre hacia la
 * izquierda, mirando un poco hacia abajo y con temblor de la mano.
 */
export function demoOrientation(k, total, mode = 'mesa') {
  if (mode === 'piso') {
    // vuelta completa mirando hacia abajo, para ver el piso alrededor
    const t = k / total;
    return {
      alpha: (t * 360) % 360,
      beta: 74 + 14 * Math.sin(t * 20) + (Math.random() - 0.5) * 1.5,
      gamma: (Math.random() - 0.5) * 2,
      screen: 0,
    };
  }
  const t = k / total;
  const yaw = t < 0.25 ? -85 * (t / 0.25) : -85 + 170 * ((t - 0.25) / 0.75);
  return {
    alpha: (yaw + 360) % 360,
    beta: 62 + 6 * Math.sin(t * 25) + (Math.random() - 0.5) * 1.5,
    gamma: (Math.random() - 0.5) * 2,
    screen: 0,
  };
}
