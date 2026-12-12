import { CATALOG, U } from './catalog'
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

export function connPoints(p: Project, c: Conn): Vec3[] {
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (!A || !B) return []
  const a = anchor(p, A), b = anchor(p, B)
  if (c.cable === 'radio' || c.route === 'recta' || sameRack(A, B)) return [a, b]
  const t = Math.max(p.trayHeight, a[1], b[1])
  return [a, [a[0], t, a[2]], [b[0], t, a[2]], [b[0], t, b[2]], b]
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
  if (A && B && sameRack(A, B)) return L + 0.5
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

export function freeU(p: Project, rack: Device, t: DeviceType): number {
  const rt = typeOf(p, rack.typeId)
  const total = Math.floor((rt.h - 0.12) / U)
  const used = new Set<number>()
  for (const d of p.devices) {
    if (d.rackId !== rack.id) continue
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
