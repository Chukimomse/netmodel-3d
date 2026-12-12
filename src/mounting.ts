import { buildingBoxes, freeU, rackAt, typeOf, uAtHeight, wallMountSnap } from './geometry'
import type { Device, DeviceType, Project, Vec2 } from './types'

/**
 * Reglas de montaje: cada equipo necesita una base sólida.
 *  - Access point: techo o muro (el exterior también puede ir en un mástil).
 *  - Cámara bullet, gabinete mural, switch industrial: muro.
 *  - Cámara domo: techo o muro.
 *  - Rack de piso, UPS torre, escritorio: piso (el rack se arrima al muro si está cerca).
 *  - Equipos de 19": rack; si no, sobre un escritorio o en el piso.
 *  - Mini PC y monitor: escritorio o piso.
 */
export type Surface = 'rack' | 'muro' | 'techo' | 'piso' | 'escritorio' | 'mástil'

export function allowedSurfaces(t: DeviceType): Surface[] {
  switch (t.kind) {
    case 'ap': return t.id === 'apout' ? ['muro', 'techo', 'mástil'] : ['techo', 'muro']
    case 'camera': return t.shape === 'dome' ? ['techo', 'muro'] : ['muro']
    case 'ptp': return ['muro', 'mástil']
    case 'rack': return t.mountY > 0.5 ? ['muro'] : ['piso', 'muro']
    case 'desk': case 'light': return ['piso']
    case 'monitor': case 'minipc': return ['escritorio', 'piso']
    default:
      if (t.wallMount) return ['muro']
      return t.rackable ? ['rack', 'escritorio', 'piso'] : ['piso', 'escritorio']
  }
}

const SURF_TXT: Record<Surface, string> = { rack: 'un rack', muro: 'un muro', techo: 'el techo', piso: 'el piso', escritorio: 'un escritorio', 'mástil': 'un mástil' }
export const surfacesText = (t: DeviceType) => allowedSurfaces(t).map((s) => SURF_TXT[s]).join(' o ')

function inPoly(pts: Vec2[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** Altura de la cara inferior del techo sobre (x, z) en el nivel dado, o null si está a la intemperie. */
export function ceilingAt(p: Project, x: number, z: number, level: number): number | null {
  let best: number | null = null
  for (const f of p.floors ?? []) {
    const bottom = f.y - f.thickness
    if (bottom > level + 0.5 && inPoly(f.pts, x, z) && (best === null || bottom < best)) best = bottom
  }
  if (best !== null) return best
  const walls = p.walls.filter((w) => Math.abs((w.base ?? 0) - level) < 0.3)
  for (const b of buildingBoxes(walls)) {
    if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return level + b.h
  }
  return null
}

/** Escritorio bajo (x, z): devuelve la altura de su cubierta. */
function deskAt(p: Project, x: number, z: number, selfId?: string): number | null {
  for (const d of p.devices) {
    if (d.id === selfId || d.rackId) continue
    const t = typeOf(p, d.typeId)
    if (t.kind !== 'desk') continue
    const s = Math.sin(d.rotY), c = Math.cos(d.rotY)
    const lx = (x - d.pos[0]) * c - (z - d.pos[2]) * s, lz = (x - d.pos[0]) * s + (z - d.pos[2]) * c
    if (Math.abs(lx) <= t.w / 2 && Math.abs(lz) <= t.d / 2) return d.pos[1] + t.h
  }
  return null
}

/** Cara superior del piso o losa bajo (x, z) cerca del nivel. */
function floorAt(p: Project, x: number, z: number, level: number) {
  let y = level
  for (const f of p.floors ?? []) if (!f.ceiling && Math.abs(f.y - level) < 0.4 && inPoly(f.pts, x, z)) y = Math.max(y, f.y)
  return y
}

export type Settle = { ok: true; patch: Partial<Device> } | { ok: false; why: string }

/**
 * Dónde queda un equipo soltado en (x, z). `hitY` = altura del punto apuntado (para elegir la U de un rack).
 * Si no hay una superficie válida, devuelve el motivo.
 */
export function settle(p: Project, d: Device, x: number, z: number, level: number, hitY?: number): Settle {
  const t = typeOf(p, d.typeId)
  const allow = allowedSurfaces(t)
  if (allow.includes('rack')) {
    const rack = rackAt(p, x, z, d.id)
    if (rack) {
      const want = hitY !== undefined ? uAtHeight(p, rack, hitY) : d.rackId === rack.id ? d.u : undefined
      const u = freeU(p, rack, t, d.id, want)
      if (u === null) {
        const rt = typeOf(p, rack.typeId)
        return { ok: false, why: `${rack.name} está lleno: no quedan ${Math.max(1, Math.ceil(t.h / 0.04445 - 0.01))}U libres. Usa un rack más grande (${rt.h < 1.3 ? '24U o 42U' : '42U'}) o agrega otro rack.` }
      }
      return { ok: true, patch: { rackId: rack.id, u } }
    }
  }
  const out = (patch: Partial<Device>): Settle => ({ ok: true, patch: { rackId: undefined, u: undefined, ...patch } })
  const ceil = ceilingAt(p, x, z, level)
  const wall = wallMountSnap(p, t, x, z)
  // equipos de techo: dentro de un recinto con techo se cuelgan de él (salvo que estén pegados a un muro)
  if (allow[0] === 'techo' && ceil !== null && !(wall && allow.includes('muro') && nearWall(p, t, x, z))) {
    return out({ pos: [x, ceil - t.h, z] })
  }
  if (allow.includes('muro') && wall) {
    const keepY = !d.rackId && d.pos[1] > level + 0.2 && d.pos[1] < level + 6 ? d.pos[1] : level + (t.kind === 'ap' && ceil !== null ? Math.min(t.mountY, ceil - level - 0.3) : t.mountY)
    return out({ pos: [wall.x, keepY, wall.z], rotY: wall.rotY })
  }
  if (allow.includes('techo') && ceil !== null) return out({ pos: [x, ceil - t.h, z] })
  if (allow.includes('mástil')) return out({ pos: [x, level + t.mountY, z] })
  if (allow.includes('escritorio')) {
    const top = deskAt(p, x, z, d.id)
    if (top !== null) return out({ pos: [x, top, z] })
  }
  if (allow.includes('piso')) return out({ pos: [x, floorAt(p, x, z, level), z] })
  return { ok: false, why: `${t.name}: necesita una base sólida. Colócalo en ${surfacesText(t)}.` }
}

/** El punto está a menos de 0.6 m de la cara de un muro. */
function nearWall(p: Project, t: DeviceType, x: number, z: number) {
  const w = wallMountSnap(p, t, x, z)
  return !!w && Math.hypot(w.x - x, w.z - z) < 0.6
}
