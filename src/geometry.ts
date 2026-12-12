import { CATALOG, U } from './catalog'
import { isPatch, portPoint } from './ports'
import type { Conn, Device, DeviceType, Project, Vec2, Vec3, Wall } from './types'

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

export function sameRack(a: Device, b: Device) {
  const ra = rackOf(a), rb = rackOf(b)
  return (ra && ra === rb) || ra === b.id || rb === a.id
}

function rackSide(p: Project, rack: Device, y: number, rear = false): Vec3 {
  const rt = typeOf(p, rack.typeId)
  const lx = rt.w / 2 - 0.045, lz = rear ? -(rt.d / 2 - 0.06) : rt.d / 2 - 0.06
  const s = Math.sin(rack.rotY), c = Math.cos(rack.rotY)
  return [rack.pos[0] + lx * c + lz * s, y, rack.pos[2] - lx * s + lz * c]
}

/** Curva cuadrática muestreada (para que los latiguillos cuelguen con una leve comba). */
function bezier(p0: Vec3, p1: Vec3, p2: Vec3, n = 8): Vec3[] {
  const out: Vec3[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t
    out.push([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1], a * p0[2] + b * p1[2] + c * p2[2]])
  }
  return out
}

/**
 * Recorrido por los muros: el cable va desde el punto `from` hasta el muro más cercano, lo sigue
 * (pasando por las esquinas) hasta el muro más cercano al destino y baja al punto `to`.
 * Todo a la altura y, separado ~6 cm de la cara del muro. Devuelve null si no hay un camino razonable.
 */
function wallRoute(p: Project, from: Vec3, to: Vec3, y: number): Vec3[] | null {
  const walls = p.walls.filter((w) => (w.base ?? 0) - 0.1 <= y && y <= (w.base ?? 0) + w.height + 0.6)
  if (!walls.length) return null
  const near = (q: Vec2) => {
    let best: { w: Wall; q: Vec2; t: number; dist: number } | null = null
    for (const w of walls) { const r = nearestOnSeg(q, w.a, w.b); if (!best || r.dist < best.dist) best = { w, ...r } }
    return best && best.dist < 4 ? best : null
  }
  const A: Vec2 = [from[0], from[2]], B: Vec2 = [to[0], to[2]]
  const na = near(A), nb = near(B)
  if (!na || !nb) return null
  const key = (q: Vec2) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`
  // nodos sobre cada muro: extremos, uniones en T y los puntos de entrada/salida
  const nodes = new Map<string, Vec2>()
  const adj = new Map<string, { k: string; d: number; w: Wall }[]>()
  const link = (q1: Vec2, q2: Vec2, w: Wall) => {
    const k1 = key(q1), k2 = key(q2)
    if (k1 === k2) return
    const d = Math.hypot(q2[0] - q1[0], q2[1] - q1[1])
    nodes.set(k1, q1); nodes.set(k2, q2)
    adj.set(k1, [...(adj.get(k1) ?? []), { k: k2, d, w }])
    adj.set(k2, [...(adj.get(k2) ?? []), { k: k1, d, w }])
  }
  for (const w of walls) {
    const pts: { t: number; q: Vec2 }[] = [{ t: 0, q: w.a }, { t: 1, q: w.b }]
    for (const o of walls) for (const e of [o.a, o.b]) {
      if (o === w) continue
      const r = nearestOnSeg(e, w.a, w.b)
      if (r.dist < 0.03 && r.t > 0 && r.t < 1) pts.push({ t: r.t, q: r.q })
    }
    if (na.w === w) pts.push({ t: na.t, q: na.q })
    if (nb.w === w) pts.push({ t: nb.t, q: nb.q })
    pts.sort((x, z) => x.t - z.t)
    for (let i = 1; i < pts.length; i++) link(pts[i - 1].q, pts[i].q, w)
  }
  const ka = key(na.q), kb = key(nb.q)
  // Dijkstra
  const dist = new Map<string, number>([[ka, 0]]), prev = new Map<string, { k: string; w: Wall }>()
  const open = new Set([ka])
  while (open.size) {
    let u = '', du = Infinity
    for (const k of open) { const d = dist.get(k)!; if (d < du) { du = d; u = k } }
    open.delete(u)
    if (u === kb) break
    for (const e of adj.get(u) ?? []) {
      const nd = du + e.d
      if (nd < (dist.get(e.k) ?? Infinity)) { dist.set(e.k, nd); prev.set(e.k, { k: u, w: e.w }); open.add(e.k) }
    }
  }
  if (ka !== kb && !prev.has(kb)) return null
  const chain: { q: Vec2; w: Wall[] }[] = [{ q: nb.q, w: [nb.w] }]
  for (let k = kb; k !== ka;) {
    const pr = prev.get(k)!
    chain[0].w.push(pr.w)
    chain.unshift({ q: nodes.get(pr.k)!, w: [pr.w] })
    k = pr.k
  }
  chain[0].w.push(na.w)
  const direct = Math.hypot(B[0] - A[0], B[1] - A[1])
  if ((dist.get(kb) ?? 0) > direct * 3 + 6) return null
  // separa cada punto de la cara del muro, hacia el lado donde están los equipos
  const M: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]
  const offset = (q: Vec2, ws: Wall[], toward: Vec2): Vec3 => {
    let ox = 0, oz = 0
    const seen: number[] = []
    for (const w of ws) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz) || 1
      let nx = -dz / L, nz = dx / L
      const ang = ((Math.atan2(nz, nx) % Math.PI) + Math.PI) % Math.PI
      if (seen.some((s) => Math.abs(s - ang) < 0.05 || Math.abs(Math.abs(s - ang) - Math.PI) < 0.05)) continue
      seen.push(ang)
      if ((toward[0] - q[0]) * nx + (toward[1] - q[1]) * nz < 0) { nx = -nx; nz = -nz }
      const off = w.thickness / 2 + 0.06
      ox += nx * off; oz += nz * off
    }
    return [q[0] + ox, y, q[1] + oz]
  }
  return chain.map((c, i) => offset(c.q, c.w, i === 0 ? A : i === chain.length - 1 ? B : M))
}

/**
 * Recorrido del cable desde el puerto de origen al de destino.
 * Dentro del mismo rack es un latiguillo (patch cord) corto de puerto a puerto, con una leve comba.
 * Si no, sale del puerto, sube por el organizador del rack (si está en uno) hasta la bandeja, va
 * por el muro más cercano siguiendo las esquinas y baja al otro equipo.
 */
export function connPoints(p: Project, c: Conn): Vec3[] {
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (!A || !B) return []
  if (c.cable === 'radio' || c.route === 'recta') return [portPoint(p, A, c.fromPort), portPoint(p, B, c.toPort)]
  const rA = A.rackId ? deviceById(p, A.rackId) : undefined
  const rB = B.rackId ? deviceById(p, B.rackId) : undefined
  const sr = (rA && rA === rB) ? rA : rA && rA.id === B.id ? rA : rB && rB.id === A.id ? rB : undefined
  if (sr) return patchCord(p, c, A, B, sr)
  // cableado horizontal: en un patch panel entra por la parte trasera
  const backA = isPatch(p, A), backB = isPatch(p, B)
  const a = portPoint(p, A, c.fromPort, 0, backA), b = portPoint(p, B, c.toPort, 0, backB)
  const fa = portPoint(p, A, c.fromPort, 0.08, backA), fb = portPoint(p, B, c.toPort, 0.08, backB)
  const t = p.trayHeight
  const chain = (pt: Vec3, f: Vec3, r: Device | undefined, rear: boolean): Vec3[] => {
    const out: Vec3[] = [pt, f]
    if (r) {
      const top = r.pos[1] + typeOf(p, r.typeId).h + 0.05
      out.push(rackSide(p, r, f[1], rear), rackSide(p, r, top, rear))
    }
    const last = out[out.length - 1]
    out.push([last[0], Math.max(t, last[1]), last[2]])
    return out
  }
  const ca = chain(a, fa, rA, backA), cb = chain(b, fb, rB, backB).reverse()
  const ea = ca[ca.length - 1], eb = cb[0]
  const ty = Math.max(ea[1], eb[1])
  const along = wallRoute(p, ea, eb, ty)
  if (along) return [...ca.slice(0, -1), [ea[0], ty, ea[2]], ...along, [eb[0], ty, eb[2]], ...cb.slice(1)]
  return [...ca.slice(0, -1), [ea[0], ty, ea[2]], [eb[0], ty, ea[2]], [eb[0], ty, eb[2]], ...cb.slice(1)]
}

/** Organizador de cables del rack que queda entre los dos equipos (o pegado a uno de ellos). */
export function organizerBetween(p: Project, A: Device, B: Device): Device | undefined {
  const rack = A.rackId ?? B.rackId
  if (!rack || !A.u || !B.u) return undefined
  const ua = [A.u, A.u + uSize(typeOf(p, A.typeId)) - 1], ub = [B.u, B.u + uSize(typeOf(p, B.typeId)) - 1]
  const lo = Math.min(ua[1], ub[1]), hi = Math.max(ua[0], ub[0])
  const orgs = p.devices.filter((d) => d.rackId === rack && d.u && typeOf(p, d.typeId).kind === 'organizer')
  const mid = (lo + hi) / 2
  return orgs.filter((o) => o.u! >= Math.min(lo, hi) - 1 && o.u! <= Math.max(lo, hi) + 1)
    .sort((x, y) => Math.abs(x.u! - mid) - Math.abs(y.u! - mid))[0]
}

/** Organizador por el que pasa una conexión (para resaltarlo). */
export function connOrganizer(p: Project, c: Conn): Device | undefined {
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (!A || !B || c.cable === 'radio' || c.route === 'recta' || !A.rackId || A.rackId !== B.rackId) return undefined
  return organizerBetween(p, A, B)
}

/**
 * Latiguillo dentro del rack, de frente a frente. Si hay un organizador entre ambos equipos, el cable baja
 * (o sube) al anillo más cercano, corre por dentro del organizador y sale frente al otro puerto, como en la vida real.
 */
function patchCord(p: Project, c: Conn, A: Device, B: Device, rack: Device): Vec3[] {
  const a = portPoint(p, A, c.fromPort), b = portPoint(p, B, c.toPort)
  const fx = Math.sin(rack.rotY), fz = Math.cos(rack.rotY)
  const fa = portPoint(p, A, c.fromPort, 0.025), fb = portPoint(p, B, c.toPort, 0.025)
  const org = organizerBetween(p, A, B)
  if (org) {
    const ot = typeOf(p, org.typeId), { pos } = placement(p, org)
    const oy = pos[1] + ot.h / 2, depth = ot.d / 2 + 0.03
    const rings = Array.from({ length: 5 }, (_, i) => -ot.w / 2 + 0.03 + (i * (ot.w - 0.06)) / 4)
    const s = Math.sin(rack.rotY), co = Math.cos(rack.rotY)
    // coordenada lateral (a lo ancho del rack) de un punto
    const lat = (q: Vec3) => (q[0] - pos[0]) * co - (q[2] - pos[2]) * s
    const ringAt = (q: Vec3): Vec3 => {
      const x = rings.reduce((m, r) => (Math.abs(r - lat(q)) < Math.abs(m - lat(q)) ? r : m))
      return [pos[0] + x * co + depth * s, oy, pos[2] - x * s + depth * co]
    }
    const ra = ringAt(fa), rb = ringAt(fb)
    const bend = (q: Vec3, r: Vec3): Vec3 => [(q[0] + r[0]) / 2 + fx * 0.02, (q[1] + r[1]) / 2, (q[2] + r[2]) / 2 + fz * 0.02]
    return [a, ...bezier(fa, bend(fa, ra), ra, 5), ...bezier(rb, bend(fb, rb), fb, 5), b]
  }
  const bow = 0.04 + Math.min(0.08, Math.abs(fa[1] - fb[1]) * 0.25)
  const mid: Vec3 = [(fa[0] + fb[0]) / 2 + fx * bow, Math.min(fa[1], fb[1]) - 0.015, (fa[2] + fb[2]) / 2 + fz * bow]
  return [a, ...bezier(fa, mid, fb), b]
}

/** Largos comerciales de latiguillo (m). */
export const PATCH_SIZES = [0.3, 0.5, 1, 1.5, 2, 3, 5]

export function pathLen(pts: Vec3[]) {
  let L = 0
  for (let i = 1; i < pts.length; i++) {
    L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])
  }
  return L
}

/** Longitud de cable a comprar: recorrido + 10% de holgura; dentro del mismo rack, el latiguillo comercial que alcanza. */
export function connLength(p: Project, c: Conn) {
  const pts = connPoints(p, c)
  const L = pathLen(pts)
  if (c.cable === 'radio') return L
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (A && B && sameRack(A, B)) return PATCH_SIZES.find((x) => x >= L + 0.05) ?? Math.ceil(L)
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

/** Unidades (U) que ocupa un equipo. */
export const uSize = (t: DeviceType) => Math.max(1, Math.ceil(t.h / U - 0.01))

/** Unidades útiles del rack. */
export function rackUnits(p: Project, rack: Device) {
  return Math.floor((typeOf(p, rack.typeId).h - 0.12) / U)
}

/** Mapa U → equipo que la ocupa. */
export function rackMap(p: Project, rack: Device, selfId?: string): Map<number, Device> {
  const m = new Map<number, Device>()
  for (const d of p.devices) {
    if (d.rackId !== rack.id || d.id === selfId) continue
    const n = uSize(typeOf(p, d.typeId))
    for (let i = 0; i < n; i++) m.set((d.u ?? 1) + i, d)
  }
  return m
}

/** ¿Cabe el equipo t en la posición u del rack? */
export function fitsAt(p: Project, rack: Device, t: DeviceType, u: number, selfId?: string) {
  const total = rackUnits(p, rack), need = uSize(t), used = rackMap(p, rack, selfId)
  if (u < 1 || u + need - 1 > total) return false
  for (let i = 0; i < need; i++) if (used.has(u + i)) return false
  return true
}

/** U libre más cercana a `want` (o la más alta libre). null si el rack está lleno. */
export function freeU(p: Project, rack: Device, t: DeviceType, selfId?: string, want?: number): number | null {
  const total = rackUnits(p, rack)
  const cand: number[] = []
  for (let u = 1; u <= total; u++) if (fitsAt(p, rack, t, u, selfId)) cand.push(u)
  if (!cand.length) return null
  if (want === undefined) return cand[cand.length - 1]
  return cand.reduce((b, u) => (Math.abs(u - want) < Math.abs(b - want) ? u : b))
}

/** U del rack a la altura y (m). */
export function uAtHeight(p: Project, rack: Device, y: number) {
  return Math.max(1, Math.min(rackUnits(p, rack), Math.floor((y - rack.pos[1] - 0.1) / U) + 1))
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

  // 3) ángulo recto o 45° con largo múltiplo del paso; si no, intersección de la cuadrícula.
  //    Así cada punto queda siempre sobre la cuadrícula (nunca unos centímetros al lado).
  let q: Vec2 = [snap(x, step), snap(z, step)]
  if (from) {
    const dx = x - from[0], dz = z - from[1]
    const ang = Math.atan2(dz, dx)
    const k = Math.round(ang / (Math.PI / 4))
    if (Math.abs(k * (Math.PI / 4) - ang) < (8 * Math.PI) / 180) {
      const ux = Math.round(Math.cos(k * (Math.PI / 4))), uz = Math.round(Math.sin(k * (Math.PI / 4)))
      // proyección sobre la dirección y redondeo de cada componente al paso
      const n = Math.max(1, Math.round((ux && uz ? (Math.abs(dx) + Math.abs(dz)) / 2 : Math.abs(ux ? dx : dz)) / step))
      q = [from[0] + ux * n * step, from[1] + uz * n * step]
    }
  }
  q = [+q[0].toFixed(3), +q[1].toFixed(3)]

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

/* ---------- Recintos ---------- */

export interface Box { x0: number; x1: number; z0: number; z1: number; h: number }

/** Agrupa los muros conectados (edificios) y devuelve el rectángulo que ocupa cada grupo. */
export function buildingBoxes(walls: Wall[]): Box[] {
  const n = walls.length
  const parent = walls.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (segHit(walls[i].a, walls[i].b, walls[j].a, walls[j].b) !== null) parent[find(i)] = find(j)
  const groups = new Map<number, Wall[]>()
  walls.forEach((w, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), w]) })
  const out: Box[] = []
  for (const g of groups.values()) {
    if (g.length < 3) continue
    const xs = g.flatMap((w) => [w.a[0], w.b[0]]), zs = g.flatMap((w) => [w.a[1], w.b[1]])
    out.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), h: Math.max(...g.map((w) => w.height)) })
  }
  return out
}

