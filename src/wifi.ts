import { segHit } from './geometry'
import { placement, typeOf } from './geometry'
import type { Project, Vec2, Wall } from './types'

/** Modelo log‑distancia: RSSI(d) = P1m − 10·n·log10(d) − Σ pérdidas de muros. */
export const N_EXP = 2.5
/** Nivel que define el "radio de cobertura" del AP (borde útil). */
export const EDGE = -75
export const RX_H = 1.2
export const DEFAULT_LOSS = 12

export const WALL_MATERIALS: { name: string; loss: number }[] = [
  { name: 'Tabique / drywall', loss: 4 },
  { name: 'Vidrio', loss: 6 },
  { name: 'Ladrillo', loss: 8 },
  { name: 'Hormigón', loss: 12 },
  { name: 'Hormigón armado', loss: 18 },
  { name: 'Metal / contenedor', loss: 25 },
]

export interface Ap { x: number; y: number; z: number; R: number; p1: number }

export function listAps(p: Project): Ap[] {
  const out: Ap[] = []
  for (const d of p.devices) {
    const t = typeOf(p, d.typeId)
    if (t.kind !== 'ap' || d.showCoverage === false) continue
    const R = d.coverage ?? t.coverage ?? 15
    const { pos } = placement(p, d)
    const y = pos[1] + t.h / 2
    out.push({ x: pos[0], y, z: pos[2], R, p1: EDGE + 10 * N_EXP * Math.log10(Math.hypot(R, y - RX_H)) })
  }
  return out
}

export function rssi(ap: Ap, x: number, z: number, walls: Wall[]) {
  const d = Math.max(1, Math.hypot(x - ap.x, ap.y - RX_H, z - ap.z))
  let s = ap.p1 - 10 * N_EXP * Math.log10(d)
  const a: Vec2 = [ap.x, ap.z], b: Vec2 = [x, z]
  for (const w of walls) if (segHit(a, b, w.a, w.b) !== null) s -= w.loss ?? DEFAULT_LOSS
  return s
}

export function bestRssi(aps: Ap[], x: number, z: number, walls: Wall[]) {
  let best = -Infinity
  for (const ap of aps) {
    if (Math.hypot(x - ap.x, z - ap.z) > ap.R * 2.5) continue
    best = Math.max(best, rssi(ap, x, z, walls))
  }
  return best
}

/** Paleta térmica: rojo = señal fuerte, azul = débil. */
const STOPS: [number, number[]][] = [
  [-45, [220, 20, 30]],
  [-55, [255, 120, 0]],
  [-62, [255, 220, 0]],
  [-68, [60, 210, 80]],
  [-74, [0, 190, 230]],
  [-82, [40, 70, 220]],
]
export const HEAT_MIN = -85

export function heatColor(v: number): [number, number, number, number] {
  if (v < HEAT_MIN) return [0, 0, 0, 0]
  let c = STOPS[STOPS.length - 1][1]
  for (let i = 0; i < STOPS.length - 1; i++) {
    const [v0, c0] = STOPS[i], [v1, c1] = STOPS[i + 1]
    if (v >= v0) { c = c0; break }
    if (v >= v1) {
      const k = (v0 - v) / (v0 - v1)
      c = c0.map((x, j) => x + (c1[j] - x) * k)
      break
    }
  }
  const a = v >= -80 ? 150 : Math.max(0, 150 * (1 - (-80 - v) / 5))
  return [c[0], c[1], c[2], a]
}

export interface Heat { data: Uint8Array; nx: number; nz: number; x0: number; z0: number; w: number; d: number; distMax: number }

/** Calcula el mapa de calor de todos los AP visibles (el mejor AP en cada celda). */
export function computeHeat(p: Project, coarse = false): Heat | null {
  const aps = listAps(p)
  if (!aps.length) return null
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, maxR = 0
  for (const a of aps) {
    const r = a.R * 2
    x0 = Math.min(x0, a.x - r); x1 = Math.max(x1, a.x + r)
    z0 = Math.min(z0, a.z - r); z1 = Math.max(z1, a.z + r)
    maxR = Math.max(maxR, a.R)
  }
  const w = x1 - x0, d = z1 - z0
  // celdas finas (≈10–15 cm) para que el mapa se vea nítido; más gruesas mientras se arrastra
  const cell = Math.max(coarse ? 0.4 : 0.1, Math.max(w, d) / (coarse ? 200 : 650))
  const nx = Math.ceil(w / cell), nz = Math.ceil(d / cell)
  const data = new Uint8Array(nx * nz * 4)
  const distMax = maxR * 2.5
  // por AP, solo los muros que están a su alcance
  const near = aps.map((ap) => p.walls.filter((wl) => {
    const r = ap.R * 2.5
    return Math.min(wl.a[0], wl.b[0]) < ap.x + r && Math.max(wl.a[0], wl.b[0]) > ap.x - r && Math.min(wl.a[1], wl.b[1]) < ap.z + r && Math.max(wl.a[1], wl.b[1]) > ap.z - r
  }))
  for (let j = 0; j < nz; j++) {
    const z = z1 - (j + 0.5) * cell
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * cell
      let best = -Infinity
      for (let k = 0; k < aps.length; k++) {
        const ap = aps[k]
        const dd = Math.hypot(x - ap.x, z - ap.z)
        if (dd > ap.R * 2.5) continue
        const v = rssi(ap, x, z, near[k])
        if (v > best) best = v
      }
      const k = (j * nx + i) * 4
      const c = heatColor(best)
      data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; data[k + 3] = c[3]
    }
  }
  return { data, nx, nz, x0, z0: z1 - nz * cell, w: nx * cell, d: nz * cell, distMax }
}

export function quality(v: number) {
  if (v >= -55) return 'Excelente'
  if (v >= -65) return 'Buena'
  if (v >= -72) return 'Aceptable'
  if (v >= -80) return 'Débil'
  return 'Sin señal'
}
