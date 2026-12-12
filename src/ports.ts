import { CABLES } from './catalog'
import { deviceById, placement, sameRack, typeOf } from './geometry'
import type { CableKind, Conn, Device, DeviceType, Project, Vec3 } from './types'

export interface Port { name: string; kind: 'rj45' | 'sfp' }

/** Lista de puertos de un modelo de equipo. */
export function portsOf(t: DeviceType): Port[] {
  switch (t.kind) {
    case 'ap': return [{ name: 'ETH0 (PoE)', kind: 'rj45' }]
    case 'camera': return [{ name: 'ETH (PoE)', kind: 'rj45' }]
    case 'ptp': return [{ name: 'ETH (PoE)', kind: 'rj45' }]
    case 'desk': return t.shape === 'plain' ? [] : [{ name: 'PC · ETH', kind: 'rj45' }]
    case 'ups': return [{ name: 'Gestión', kind: 'rj45' }]
    case 'monitor': case 'organizer': case 'light': return []
    case 'minipc': return [{ name: 'ETH', kind: 'rj45' }]
    case 'server': return [{ name: 'Gestión (iDRAC/iLO)', kind: 'rj45' }, ...Array.from({ length: t.ports ?? 2 }, (_, i) => ({ name: `NIC${i + 1}`, kind: 'rj45' as const })),
      ...Array.from({ length: t.sfp ?? 0 }, (_, i) => ({ name: `SFP${i + 1}`, kind: 'sfp' as const }))]
    case 'nvr': return [{ name: 'LAN', kind: 'rj45' }, ...Array.from({ length: (t.ports ?? 9) - 1 }, (_, i) => ({ name: `CH${i + 1}`, kind: 'rj45' as const }))]
    case 'rack': case 'shelf': return []
    case 'router': {
      const n = t.ports ?? 5
      return [{ name: 'WAN', kind: 'rj45' }, ...Array.from({ length: n - 1 }, (_, i) => ({ name: `LAN${i + 1}`, kind: 'rj45' as const })),
        ...Array.from({ length: t.sfp ?? 0 }, (_, i) => ({ name: `SFP${i + 1}`, kind: 'sfp' as const }))]
    }
    default: {
      const n = t.ports ?? 0
      return [...Array.from({ length: n }, (_, i) => ({ name: `${i + 1}`, kind: 'rj45' as const })),
        ...Array.from({ length: t.sfp ?? 0 }, (_, i) => ({ name: `SFP${i + 1}`, kind: 'sfp' as const }))]
    }
  }
}

export const hasPanel = (t: DeviceType) => t.kind === 'switch' || t.kind === 'router' || t.kind === 'patch' || t.kind === 'nvr' || t.kind === 'ups' || t.kind === 'server' || t.kind === 'custom'

/**
 * Posición de cada puerto en la cara frontal, en fracción del ancho (u) y del alto (v, desde arriba).
 * RJ45 en una o dos filas (impares arriba, como en un switch real); SFP a la derecha.
 */
export function portLayout(t: DeviceType) {
  const ports = portsOf(t)
  const nr = ports.filter((p) => p.kind === 'rj45').length
  const ns = ports.length - nr
  const rows = nr > 12 ? 2 : 1
  const vh = t.kind === 'server' ? Math.min(0.8, (0.045 / t.h) * 0.8) : 0.8
  const rc = Math.ceil(nr / rows), sc = Math.ceil(ns / rows)
  const cols = rc + sc + (ns ? 0.6 : 0)
  const x0 = t.kind === 'ups' ? 0.88 : t.kind === 'server' ? 0.66 : 0.3, area = t.kind === 'ups' ? 0.08 : t.kind === 'server' ? 0.28 : 0.67
  const cw = area / Math.max(cols, 1)
  const rh = vh / rows
  return ports.map((p, i) => {
    const j = p.kind === 'rj45' ? i : i - nr
    const col = Math.floor(j / rows) + (p.kind === 'sfp' ? rc + 0.6 : 0)
    const row = j % rows
    return { ...p, u: x0 + (col + 0.5) * cw, v: (t.kind === 'server' ? 1 - vh - 0.1 : 0.1) + (row + 0.5) * rh, w: cw * 0.78, h: rh * 0.72 }
  })
}

export type Side = 'front' | 'back'

/**
 * Lado del patch panel por el que entra una conexión: el cableado horizontal (equipos fuera del rack)
 * llega por detrás; los latiguillos desde equipos del mismo rack van al frente.
 */
export function patchSide(_p: Project, patch: Device, other: Device | undefined): Side {
  return other && sameRack(patch, other) ? 'front' : 'back'
}

export const isPatch = (p: Project, d: Device) => typeOf(p, d.typeId).kind === 'patch'

/** Lado de la conexión c en el equipo devId (solo importa en patch panels). */
export function connSide(p: Project, c: Conn, devId: string): Side {
  const d = deviceById(p, devId)
  if (!d || !isPatch(p, d)) return 'front'
  return patchSide(p, d, deviceById(p, c.from === devId ? c.to : c.from))
}

/** Puertos ocupados de un equipo. En un patch panel se cuenta un solo lado (por defecto el frente). */
export function usedPorts(p: Project, devId: string, exceptConn?: string, side: Side = 'front') {
  const m = new Map<number, Conn>()
  const d = deviceById(p, devId)
  const patch = !!d && isPatch(p, d)
  for (const c of p.conns) {
    if (c.id === exceptConn) continue
    if (patch && connSide(p, c, devId) !== side) continue
    if (c.from === devId && c.fromPort !== undefined) m.set(c.fromPort, c)
    if (c.to === devId && c.toPort !== undefined) m.set(c.toPort, c)
  }
  return m
}

/**
 * Recomienda el primer puerto libre adecuado al cable (fibra → SFP, cobre → RJ45).
 * En un patch panel: por detrás, el primer puerto sin cable trasero; por delante, primero los puertos
 * que ya tienen cable trasero (así el latiguillo continúa ese mismo recorrido).
 */
export function autoPort(p: Project, d: Device, cable: CableKind, exceptConn?: string, other?: Device): number | undefined {
  if (cable === 'radio') return undefined
  const ports = portsOf(typeOf(p, d.typeId))
  if (isPatch(p, d)) {
    const side = patchSide(p, d, other)
    const used = usedPorts(p, d.id, exceptConn, side)
    if (side === 'front') {
      const back = usedPorts(p, d.id, exceptConn, 'back')
      const i = ports.findIndex((_, k) => back.has(k) && !used.has(k))
      if (i >= 0) return i
    }
    const i = ports.findIndex((_, k) => !used.has(k))
    return i < 0 ? undefined : i
  }
  const used = usedPorts(p, d.id, exceptConn)
  const want = cable.startsWith('fibra') ? 'sfp' : 'rj45'
  let i = ports.findIndex((pt, k) => pt.kind === want && !used.has(k))
  if (i < 0) i = ports.findIndex((_, k) => !used.has(k))
  return i < 0 ? undefined : i
}

/** Punto 3D del puerto (o del centro del equipo si no tiene panel de puertos). */
export function portPoint(p: Project, d: Device, port?: number, out = 0, back = false): Vec3 {
  const t = typeOf(p, d.typeId)
  const { pos, rotY } = placement(p, d)
  let lx = 0, ly = t.h / 2, lz = 0
  if (port !== undefined && hasPanel(t)) {
    const L = portLayout(t)[port]
    if (L) { lx = (L.u - 0.5) * t.w; ly = t.h * (1 - L.v); lz = back ? -t.d / 2 - 0.01 - out : t.d / 2 + 0.01 + out }
  } else if (t.kind === 'ap') { ly = t.h / 2; lz = 0 }
  else if (t.kind === 'camera' || t.kind === 'ptp') { lz = -t.d / 2 - out }
  else if (t.kind === 'desk') { lx = t.w * 0.38; ly = 0.05; lz = -t.d / 2 + 0.05 }
  else if (t.kind === 'minipc') { lz = -t.d / 2 - out }
  const s = Math.sin(rotY), c = Math.cos(rotY)
  return [pos[0] + lx * c + lz * s, pos[1] + ly, pos[2] - lx * s + lz * c]
}

/** Recomendación de cable según distancia y tipo de equipos. */
export function recommend(p: Project, c: Conn, length: number): { cable: CableKind; why: string } | null {
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  if (!A || !B || c.cable === 'radio') return null
  const ta = typeOf(p, A.typeId), tb = typeOf(p, B.typeId)
  if (length > 300 && c.cable !== 'fibra_sm') return { cable: 'fibra_sm', why: `Son ${length.toFixed(0)} m: solo la fibra monomodo llega a esa distancia.` }
  if (length > 90 && !c.cable.startsWith('fibra')) return { cable: 'fibra_om3', why: `Son ${length.toFixed(0)} m: el cobre llega hasta 90 m. Usa fibra multimodo entre switches.` }
  const poe = [ta.kind, tb.kind].some((k) => k === 'ap' || k === 'camera' || k === 'ptp')
  if (poe && c.cable === 'cat6' && [ta, tb].some((t) => t.id === 'apout' || t.kind === 'ptp'))
    return { cable: 'cat6a', why: 'Equipo exterior con PoE de alta potencia: Cat6A disipa mejor el calor y soporta 10 Gb/s.' }
  if (c.cable.startsWith('fibra') && (portsOf(ta).every((x) => x.kind !== 'sfp') || portsOf(tb).every((x) => x.kind !== 'sfp')))
    return { cable: 'cat6', why: 'Uno de los equipos no tiene puerto SFP para fibra: usa cobre o agrega un conversor de medios.' }
  return null
}

export const cableColor = (k: CableKind) => CABLES[k].color
