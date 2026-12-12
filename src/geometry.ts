import { CATALOG, U } from './catalog'
import { portPoint } from './ports'
import type { Conn, Device, DeviceType, Project, Vec2, Vec3 } from './types'

export const GRID = 0.25
export const snap = (v: number, s = GRID) => Math.round(v / s) * s
export const uid = () => Math.random().toString(36).slice(2, 9)
export const deg = (r: number) => Math.round((r * 180) / Math.PI)
export const rad = (d: number) => (d * Math.PI) / 180

export function allTypes(p: Project): DeviceType[] {
  return [...CATALOG, ...p.customTypes]
}

export function typeOf(p: Project, id: string): DeviceType {
  return p.customTypes.find((t) => t.id === id) ?? CATALOG.find((t) => t.id === id) ?? CATALOG[0]
}

export function deviceById(p: Project, id: string | null | undefined) {
  return id ? p.devices.find((d) => d.id === id) : undefined
}

/** Posición real (resuelve equipos montados dentro de un rack). */
export function placement(p: Project, d: Device): { pos: Vec3; rotY: number } {
  if (d.rackId) {
    const r = deviceById(p, d.rackId)
    if (r && !r.rackId) {
      const rt = typeOf(p, r.typeId)
      const dt = typeOf(p, d.typeId)
      const y = r.pos[1] + 0.1 + ((d.u ?? 1) - 1) * U
      const oz = rt.d / 2 - dt.d / 2 - 0.03
      return { pos: [r.pos[0] + Math.sin(r.rotY) * oz, y, r.pos[2] + Math.cos(r.rotY) * oz], rotY: r.rotY }
    }
  }
  return { pos: d.pos, rotY: d.rotY }
}

export function anchor(p: Project, d: Device): Vec3 {
  const { pos } = placement(p, d)
  const t = typeOf(p, d.typeId)
  return [pos[0], pos[1] + t.h / 2, pos[2]]
}

const rackOf = (d: Device) => (d.rackId ? d.rackId : undefined)

function sameRack(a: Device, b: Device) {
  const ra = rackOf(a), rb = rackOf(b)
  return (ra && ra === rb) || ra === b.id || rb === a.id
}

function rackSide(p: Project, rack: Device, y: number): Vec3 {
  const rt = typeOf(p, rack.typeId)
  const lx = rt.w / 2 - 0.045, lz = rt.d / 2 - 0.06
  const s = Math.sin(rack.rotY), c = Math.cos(rack.rotY)
  return [rack.pos[0] + lx * c + lz * s, y, rack.pos[2] - lx * s + lz * c]
}

/**
 * Recorrido del cable desde el puerto de origen al de destino.
 * Dentro del mismo rack va por el organizador lateral; si no, sale del puerto, sube por el
 * lateral del rack (si está en uno) hasta la bandeja del techo, recorre en L y baja.
 */
export function connPoints(p: Project, c: Conn): Vec3[] {
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (!A || !B) return []
  const a = portPoint(p, A, c.fromPort), b = portPoint(p, B, c.toPort)
  if (c.cable === 'radio' || c.route === 'recta') return [a, b]
  const fa = portPoint(p, A, c.fromPort, 0.08), fb = portPoint(p, B, c.toPort, 0.08)
  const rA = A.rackId ? deviceById(p, A.rackId) : undefined
  const rB = B.rackId ? deviceById(p, B.rackId) : undefined
  if (rA && rA === rB) return [a, fa, rackSide(p, rA, fa[1]), rackSide(p, rA, fb[1]), fb, b]
  const t = p.trayHeight
  const chain = (pt: Vec3, f: Vec3, r?: Device): Vec3[] => {
    const out: Vec3[] = [pt, f]
    if (r) {
      const top = r.pos[1] + typeOf(p, r.typeId).h + 0.05
      out.push(rackSide(p, r, f[1]), rackSide(p, r, top))
    }
    const last = out[out.length - 1]
    out.push([last[0], Math.max(t, last[1]), last[2]])
    return out
  }
  const ca = chain(a, fa, rA), cb = chain(b, fb, rB).reverse()
  const ea = ca[ca.length - 1], eb = cb[0]
  const ty = Math.max(ea[1], eb[1])
  return [...ca.slice(0, -1), [ea[0], ty, ea[2]], [eb[0], ty, ea[2]], [eb[0], ty, eb[2]], ...cb.slice(1)]
}

export function pathLen(pts: Vec3[]) {
  let L = 0
  for (let i = 1; i < pts.length; i++) {
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])
  }
  return L
}

/** Longitud de cable a comprar: recorrido + 10% de holgura (o +0.5 m dentro del mismo rack). */
export function connLength(p: Project, c: Conn) {
  const pts = connPoints(p, c)
  const L = pathLen(pts)
  if (c.cable === 'radio') return L
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (A && B && sameRack(A, B)) return L + 0.3
  return L * 1.1
}

const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx

/** Intersección de segmentos p→q y a→b. Devuelve t (0..1) sobre p→q o null. */
export function segHit(p: Vec2, q: Vec2, a: Vec2, b: Vec2): number | null {
  const rx = q[0] - p[0], rz = q[1] - p[1]
  const sx = b[0] - a[0], sz = b[1] - a[1]
  const den = cross(rx, rz, sx, sz)
  if (Math.abs(den) < 1e-9) return null
  const qx = a[0] - p[0], qz = a[1] - p[1]
  const t = cross(qx, qz, sx, sz) / den
  const u = cross(qx, qz, rx, rz) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

/** Muros que corta el segmento a→b. Con alturas, solo cuenta los muros que tapan la línea. */
export function wallsCrossed(p: Project, a: Vec2, b: Vec2, ha?: number, hb?: number) {
  let n = 0
  for (const w of p.walls) {
    const t = segHit(a, b, w.a, w.b)
    if (t === null) continue
    if (ha !== undefined && hb !== undefined && ha + (hb - ha) * t > w.height) continue
    n++
  }
  return n
}

/** Radio de la primera zona de Fresnel en el punto medio (m). D en metros, f en GHz. */
export const fresnel = (D: number, fGHz = 5.8) => 8.656 * Math.sqrt(D / 1000 / fGHz)

export const wallLen = (w: { a: Vec2; b: Vec2 }) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])

export function snapPoint(p: Project, x: number, z: number, from: Vec2 | null, ortho: boolean): Vec2 {
  for (const w of p.walls) {
    for (const e of [w.a, w.b]) if (Math.hypot(e[0] - x, e[1] - z) < 0.4) return [e[0], e[1]]
  }
  let sx = snap(x), sz = snap(z)
  if (ortho && from) {
    if (Math.abs(sx - from[0]) > Math.abs(sz - from[1])) sz = from[1]
    else sx = from[0]
  }
  return [sx, sz]
}

export function freeU(p: Project, rack: Device, t: DeviceType, selfId?: string): number {
  const rt = typeOf(p, rack.typeId)
  const total = Math.floor((rt.h - 0.12) / U)
  const used = new Set<number>()
  for (const d of p.devices) {
    if (d.rackId !== rack.id || d.id === selfId) continue
    const n = Math.max(1, Math.ceil(typeOf(p, d.typeId).h / U - 0.01))
    for (let i = 0; i < n; i++) used.add((d.u ?? 1) + i)
  }
  const need = Math.max(1, Math.ceil(t.h / U - 0.01))
  for (let u = total - need + 1; u >= 1; u--) {
    let ok = true
    for (let i = 0; i < need; i++) if (used.has(u + i)) ok = false
    if (ok) return u
  }
  return 1
}

export const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`)

/* ---------- Imán para dibujar muros (estilo draw.io) ---------- */

/** Píxeles por metro de la vista actual; lo actualiza la cuadrícula cada cuadro. */
export const viewScale = { pxPerM: 20 }

export type SnapKind = 'end' | 'edge' | 'grid' | 'free'
export interface Snap { p: Vec2; kind: SnapKind; guides: [Vec2, Vec2][] }

const same = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6

function nearestOnSeg(p: Vec2, a: Vec2, b: Vec2): { q: Vec2; t: number; dist: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const L2 = dx * dx + dz * dz || 1e-9
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2))
  const q: Vec2 = [a[0] + dx * t, a[1] + dz * t]
  return { q, t, dist: Math.hypot(p[0] - q[0], p[1] - q[1]) }
}

/**
 * Punto ajustado para muros. Prioridad: extremo de otro muro → borde de un muro →
 * ángulo (0/45/90°) y largo múltiplo del paso → cuadrícula. Además alinea con los
 * extremos existentes y devuelve líneas guía. `exclude` = extremo que se está moviendo.
 */
export function snapWall(p: Project, x: number, z: number, from: Vec2 | null, step: number, free: boolean, exclude?: Vec2): Snap {
  const raw: Vec2 = [x, z]
  if (free) return { p: raw, kind: 'free', guides: [] }
  const tol = Math.max(0.05, 14 / viewScale.pxPerM)
  const ends: Vec2[] = []
  for (const w of p.walls) for (const e of [w.a, w.b]) if (!exclude || !same(e, exclude)) ends.push(e)

  // 1) extremos
  let best: Vec2 | null = null, bd = tol
  for (const e of ends) { const d = Math.hypot(e[0] - x, e[1] - z); if (d < bd) { bd = d; best = e } }
  if (best) return { p: [best[0], best[1]], kind: 'end', guides: [] }

  // 2) borde de muro
  for (const w of p.walls) {
    if (exclude && (same(w.a, exclude) || same(w.b, exclude))) continue
    const r = nearestOnSeg(raw, w.a, w.b)
    if (r.dist < tol * 0.8 && r.t > 0 && r.t < 1) {
      // sobre el muro, la distancia desde su inicio se redondea al paso de la cuadrícula
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1])
      const along = Math.min(L, Math.max(0, Math.round((r.t * L) / step) * step))
      const k = along / L
      if (k > 0 && k < 1) return { p: [+(w.a[0] + (w.b[0] - w.a[0]) * k).toFixed(3), +(w.a[1] + (w.b[1] - w.a[1]) * k).toFixed(3)], kind: 'edge', guides: [] }
    }
  }

  // 3) ángulo + largo, o cuadrícula
  let q: Vec2
  if (from) {
    const dx = x - from[0], dz = z - from[1]
    let ang = Math.atan2(dz, dx)
    const step45 = Math.PI / 4
    const snapped = Math.round(ang / step45) * step45
    if (Math.abs(snapped - ang) < (8 * Math.PI) / 180) ang = snapped
    const L = Math.max(step, Math.round(Math.hypot(dx, dz) / step) * step)
    q = [from[0] + Math.cos(ang) * L, from[1] + Math.sin(ang) * L]
    q = [+q[0].toFixed(3), +q[1].toFixed(3)]
  } else {
    q = [snap(x, step), snap(z, step)]
  }

  // 4) alineación con extremos existentes (guías)
  const guides: [Vec2, Vec2][] = []
  const horiz = from && Math.abs(q[1] - from[1]) < 1e-6
  const vert = from && Math.abs(q[0] - from[0]) < 1e-6
  let ax: Vec2 | null = null, az: Vec2 | null = null
  for (const e of ends) {
    if (!vert && Math.abs(e[0] - q[0]) < tol && (!ax || Math.abs(e[0] - q[0]) < Math.abs(ax[0] - q[0]))) ax = e
    if (!horiz && Math.abs(e[1] - q[1]) < tol && (!az || Math.abs(e[1] - q[1]) < Math.abs(az[1] - q[1]))) az = e
  }
  if (ax) q = [ax[0], q[1]]
  if (az) q = [q[0], az[1]]
  if (ax) guides.push([ax, q])
  if (az) guides.push([az, q])
  return { p: q, kind: 'grid', guides }
}

/** Ajuste a la pared para equipos de muro: devuelve posición pegada a la cara del muro y orientación hacia afuera. */
export function wallMountSnap(p: Project, t: DeviceType, x: number, z: number): { x: number; z: number; rotY: number } | null {
  let best: { x: number; z: number; rotY: number } | null = null, bd = Infinity
  for (const w of p.walls) {
    const r = nearestOnSeg([x, z], w.a, w.b)
    const reach = w.thickness / 2 + t.d / 2 + 0.6
    if (r.dist > reach || r.dist >= bd) continue
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1]
    const L = Math.hypot(dx, dz) || 1
    let nx = -dz / L, nz = dx / L
    if ((x - r.q[0]) * nx + (z - r.q[1]) * nz < 0) { nx = -nx; nz = -nz }
    // que el equipo no sobresalga del extremo del muro
    const half = t.w / 2 / L
    const tSnap = Math.round((r.t * L) / 0.1) * 0.1 / L
    const tt = Math.max(Math.min(half, 0.5), Math.min(1 - half, tSnap))
    const qx = w.a[0] + dx * tt, qz = w.a[1] + dz * tt
    const off = w.thickness / 2 + t.d / 2 + 0.005
    bd = r.dist
    best = { x: +(qx + nx * off).toFixed(3), z: +(qz + nz * off).toFixed(3), rotY: Math.atan2(nx, nz) }
  }
  return best
}

export function rackAt(p: Project, x: number, z: number, selfId?: string): Device | undefined {
  return p.devices.find((d) => {
    if (d.id === selfId || d.rackId) return false
    const t = typeOf(p, d.typeId)
    return t.kind === 'rack' && Math.hypot(d.pos[0] - x, d.pos[2] - z) < Math.max(t.w, t.d) / 2 + 0.25
  })
}
