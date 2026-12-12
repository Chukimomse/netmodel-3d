import { connLength, fitsAt, placement, rackAt, segHit, snap, snapWall, typeOf, uid } from './geometry'
import { settle } from './mounting'
import { autoPort, portsOf } from './ports'
import { useStore } from './store'
import type { Conn, Device, Light, Project, Vec2 } from './types'

const S = () => useStore.getState()
const sameP = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6

/** Muestra un aviso breve sobre la escena. */
export function notify(msg: string) {
  S().set({ notice: { msg, n: (S().notice?.n ?? 0) + 1 } })
}

export function groundHover(x: number, z: number, shift: boolean) {
  const s = S()
  const pr = s.project
  if (s.dragging) {
    // el arrastre de equipos lo maneja dragTo (plano a la altura del agarre)
  } else if (s.lightDrag) {
    const id = s.lightDrag
    s.commit((p) => ({ ...p, lights: (p.lights ?? []).map((l) => (l.id === id ? { ...l, x: snap(x, 0.25), z: snap(z, 0.25) } : l)) }), false)
  } else if (s.rotating) {
    const d = pr.devices.find((v) => v.id === s.rotating)
    if (d) {
      const { pos } = placement(pr, d)
      let a = Math.atan2(x - pos[0], z - pos[2])
      if (!shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12)
      s.commit((p) => ({ ...p, devices: p.devices.map((v) => (v.id === d.id ? { ...v, rotY: a } : v)) }), false)
    }
  } else if (s.dragEnd) {
    const { id, end, at } = s.dragEnd
    const w = pr.walls.find((v) => v.id === id)
    if (w) {
      const other = end === 'a' ? w.b : w.a
      const sn = snapWall(pr, x, z, other, s.snapStep, shift, at)
      const np = sn.p
      s.commit((p) => ({ ...p, walls: p.walls.map((v) => ({ ...v, a: sameP(v.a, at) ? np : v.a, b: sameP(v.b, at) ? np : v.b })) }), false)
      s.set({ dragEnd: { id, end, at: np }, hover: np, snapInfo: sn })
      return
    }
  }
  if (s.tool.t === 'wall') {
    const sn = snapWall(pr, x, z, s.wallStart, s.snapStep, shift)
    s.set({ hover: sn.p, snapInfo: sn })
  } else {
    s.set({ hover: [snap(x, 0.05), snap(z, 0.05)], snapInfo: null })
  }
}

export function groundClick(x: number, z: number, shift: boolean) {
  const s = S()
  const { tool, project } = s
  if (tool.t === 'wall' && s.drawKind !== 'muro') {
    const pts = s.floorPts
    const p = snapWall(project, x, z, pts[pts.length - 1] ?? null, s.snapStep, shift).p
    if (pts.length >= 3 && sameP(p, pts[0])) return finishFloor()
    if (pts.length && sameP(p, pts[pts.length - 1])) return
    s.set({ floorPts: [...pts, p], wallStart: p })
  } else if (tool.t === 'wall') {
    const p = snapWall(project, x, z, s.wallStart, s.snapStep, shift).p
    if (s.wallStart) {
      if (sameP(p, s.wallStart)) return
      const a = s.wallStart
      s.commit((pr) => ({ ...pr, walls: [...pr.walls, { id: uid(), a, b: p, height: s.wallHeight, thickness: 0.15, base: s.level || undefined }] }))
      // si cerramos sobre un extremo existente, terminamos la cadena
      const closes = project.walls.some((w) => sameP(w.a, p) || sameP(w.b, p))
      s.set({ wallStart: closes ? null : p })
    } else {
      s.set({ wallStart: p })
    }
  } else if (tool.t === 'place') {
    placeDevice(tool.typeId, x, z)
  } else if (tool.t === 'connect') {
    s.set({ pendingFrom: null, pendingPort: undefined, portPick: null })
  } else {
    s.set({ selected: null, openRack: null })
  }
}

/**
 * Cierra el polígono en curso y crea la losa. La losa se apoya SOBRE los muros que tiene debajo
 * (su cara inferior queda en la parte alta del muro), nunca hundida en ellos.
 * Piso: losa del nivel de trabajo. Techo: losa sobre los muros del nivel de trabajo.
 */
export function finishFloor() {
  const s = S()
  const pts = s.floorPts
  if (pts.length >= 3) {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
    const x0 = Math.min(...xs) - 0.2, x1 = Math.max(...xs) + 0.2, z0 = Math.min(...zs) - 0.2, z1 = Math.max(...zs) + 0.2
    const under = s.project.walls.filter((w) => [w.a, w.b].some(([x, z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1))
    const thickness = s.drawKind === 'techo' ? 0.12 : 0.15
    let bottom: number
    if (s.drawKind === 'techo') {
      const tops = under.filter((w) => Math.abs((w.base ?? 0) - s.level) < 0.3).map((w) => (w.base ?? 0) + w.height)
      bottom = tops.length ? Math.max(...tops) : s.level + s.wallHeight
    } else {
      // piso de un nivel superior: sobre los muros del nivel de abajo que llegan a esa altura
      const tops = under.map((w) => (w.base ?? 0) + w.height).filter((h) => Math.abs(h - s.level) < 0.5)
      bottom = tops.length ? Math.max(...tops) : s.level - thickness
    }
    const y = +(bottom + thickness).toFixed(3)
    s.commit((p) => ({ ...p, floors: [...(p.floors ?? []), { id: uid(), pts, y, thickness, ceiling: s.drawKind === 'techo' || undefined }] }))
    if (s.drawKind === 'techo') addCeilingLights(pts, bottom)
  }
  s.set({ floorPts: [], wallStart: null })
}

/** Reparte luces bajo un techo: una cada ~3 m en cuadrícula, dentro del polígono. */
export function addCeilingLights(pts: Vec2[], ceilY: number) {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
  const nx = Math.max(1, Math.round((x1 - x0) / 3)), nz = Math.max(1, Math.round((z1 - z0) / 3))
  const inside = (x: number, z: number) => {
    let c = false
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j]
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
    }
    return c
  }
  const lights: Light[] = []
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = +(x0 + ((i + 0.5) * (x1 - x0)) / nx).toFixed(2), z = +(z0 + ((k + 0.5) * (z1 - z0)) / nz).toFixed(2)
    if (inside(x, z)) lights.push({ id: uid(), x, z, y: ceilY - 0.03 })
  }
  S().commit((p) => ({ ...p, lights: [...(p.lights ?? []), ...lights] }), false)
}

export function placeDevice(typeId: string, x: number, z: number, hitY?: number) {
  const s = S()
  const pr = s.project
  const t = typeOf(pr, typeId)
  const count = pr.devices.filter((d) => d.typeId === typeId).length + 1
  const step = Math.min(0.25, s.snapStep)
  const sx = snap(x, step), sz = snap(z, step)
  let dev: Device = { id: uid(), typeId, name: `${t.name} ${count}`, pos: [sx, t.mountY + s.level, sz], rotY: 0 }
  if (t.kind === 'ap') dev.coverage = t.coverage
  if (t.kind === 'camera') { dev.fov = t.fov; dev.range = t.range; dev.tilt = 0.35 }
  const r = settle(pr, dev, sx, sz, s.level, hitY)
  if (!r.ok) return notify(r.why)
  dev = { ...dev, ...r.patch }
  s.commit((p) => ({ ...p, devices: [...p.devices, dev] }))
  s.set({ selected: dev.id })
  if (dev.rackId) {
    const rack = pr.devices.find((v) => v.id === dev.rackId)
    notify(`Montado en ${rack?.name ?? 'el rack'}, posición U${dev.u}. Puedes cambiar la U en el panel derecho.`)
  }
}

/** Soltar o hacer clic con un equipo del catálogo sobre otro equipo (p. ej. un rack). */
export function placeOnDevice(typeId: string, targetId: string, point: { x: number; y: number; z: number }) {
  const pr = S().project
  const target = pr.devices.find((v) => v.id === targetId)
  if (!target) return
  const rack = typeOf(pr, target.typeId).kind === 'rack' ? target : target.rackId ? pr.devices.find((v) => v.id === target.rackId) : undefined
  if (rack && typeOf(pr, typeId).rackable) return placeDevice(typeId, rack.pos[0], rack.pos[2], point.y)
  placeDevice(typeId, point.x, point.z)
}

/** Cambia la U de un equipo montado, si cabe. */
export function setRackU(id: string, u: number) {
  const pr = S().project
  const d = pr.devices.find((v) => v.id === id)
  const rack = d?.rackId ? pr.devices.find((v) => v.id === d.rackId) : undefined
  if (!d || !rack) return
  if (!fitsAt(pr, rack, typeOf(pr, d.typeId), u, d.id)) return notify(`No cabe en U${u}: esa posición está ocupada o se sale del rack.`)
  patchDevice(id, { u })
}

export function deviceClick(id: string) {
  const s = S()
  if (s.tool.t === 'connect') {
    if (s.pendingFrom === id) return s.set({ pendingFrom: null, pendingPort: undefined, portPick: null })
    const d = s.project.devices.find((v) => v.id === id)
    if (!d) return
    if (s.manualPorts && portsOf(typeOf(s.project, d.typeId)).length > 1) return s.set({ portPick: id, selected: id })
    choosePort(id, undefined)
  } else {
    s.set({ selected: id })
  }
}

/** Elige el puerto (o automático si es undefined) del equipo en el modo Conectar. */
export function choosePort(id: string, port: number | undefined) {
  const s = S()
  const d = s.project.devices.find((v) => v.id === id)
  if (!d) return
  const pr = s.project
  if (!s.pendingFrom) return s.set({ pendingFrom: id, pendingPort: port ?? autoPort(pr, d, s.cable), pendingAuto: port === undefined, selected: id, portPick: null })
  // con los dos extremos conocidos se recalculan los puertos automáticos (el lado del patch panel depende del otro equipo)
  const A = pr.devices.find((v) => v.id === s.pendingFrom)
  const fromPort = s.pendingAuto && A ? autoPort(pr, A, s.cable, undefined, d) : s.pendingPort
  const pt = port ?? autoPort(pr, d, s.cable, undefined, A)
  const c: Conn = { id: uid(), from: s.pendingFrom, to: id, cable: s.cable, route: s.route, fromPort, toPort: pt }
  s.commit((p) => ({ ...p, conns: [...p.conns, c] }))
  s.set({ pendingFrom: null, pendingPort: undefined, portPick: null, selected: c.id })
}

/** Reasigna los puertos de un equipo en orden: los cables más cortos a los primeros puertos. */
export function reorderPorts(id: string) {
  const s = S()
  const pr = s.project
  const d = pr.devices.find((v) => v.id === id)
  if (!d) return
  const ports = portsOf(typeOf(pr, d.typeId))
  const mine = pr.conns.filter((c) => (c.from === id || c.to === id) && c.cable !== 'radio')
    .map((c) => ({ c, L: connLength(pr, c) })).sort((x, y) => x.L - y.L)
  const next = { rj45: ports.map((p, i) => (p.kind === 'rj45' ? i : -1)).filter((i) => i >= 0), sfp: ports.map((p, i) => (p.kind === 'sfp' ? i : -1)).filter((i) => i >= 0) }
  const assign = new Map<string, number>()
  for (const { c } of mine) {
    const want = c.cable.startsWith('fibra') && next.sfp.length ? 'sfp' : 'rj45'
    const i = next[want].shift() ?? next.rj45.shift() ?? next.sfp.shift()
    if (i !== undefined) assign.set(c.id, i)
  }
  s.commit((p) => ({ ...p, conns: p.conns.map((c) => !assign.has(c.id) ? c : c.from === id ? { ...c, fromPort: assign.get(c.id) } : { ...c, toPort: assign.get(c.id) }) }))
}

/** Asigna puertos automáticamente a las conexiones que no tienen (proyectos antiguos). */
export function ensurePorts(p: Project): Project {
  let cur = p
  for (const c of p.conns) {
    if (c.cable === 'radio' || (c.fromPort !== undefined && c.toPort !== undefined)) continue
    const A = cur.devices.find((d) => d.id === c.from), B = cur.devices.find((d) => d.id === c.to)
    if (!A || !B) continue
    const fp = c.fromPort ?? autoPort(cur, A, c.cable, c.id, B)
    const withFrom = { ...cur, conns: cur.conns.map((x) => (x.id === c.id ? { ...x, fromPort: fp } : x)) }
    const tp = c.toPort ?? autoPort(withFrom, B, c.cable, c.id, A)
    cur = { ...withFrom, conns: withFrom.conns.map((x) => (x.id === c.id ? { ...x, toPort: tp } : x)) }
  }
  return cur
}

/* ---------- Arrastre de equipos ---------- */

/** Datos del agarre: altura del plano de arrastre y desplazamiento entre el clic y el centro del equipo. */
export const grab = { planeY: 0, ox: 0, oz: 0, pass: null as string | null, blocked: null as { dev: string; wall: string } | null }

export function startDrag(id: string, point?: { x: number; y: number; z: number }) {
  const s = S()
  const d = s.project.devices.find((v) => v.id === id)
  if (!d) return
  const { pos } = placement(s.project, d)
  grab.planeY = point ? point.y : pos[1]
  grab.ox = point ? pos[0] - point.x : 0
  grab.oz = point ? pos[2] - point.z : 0
  // segundo intento contra el mismo muro: esta vez se deja cruzar
  grab.pass = grab.blocked && grab.blocked.dev === id ? grab.blocked.wall : null
  grab.blocked = null
  s.commit((p) => p)
  s.set({ dragging: id, selected: id, wallBlock: false })
}

/** Mueve el equipo arrastrado al punto (x, z) del plano de agarre, con resistencia de muros. */
export function dragTo(px: number, pz: number) {
  const s = S()
  const pr = s.project
  const d = pr.devices.find((v) => v.id === s.dragging)
  if (!d) return
  const x = px + grab.ox, z = pz + grab.oz
  const { pos } = placement(pr, d)
  const t = typeOf(pr, d.typeId)
  const leavingRack = !!d.rackId
  if (!leavingRack && !(t.rackable && rackAt(pr, x, z, d.id))) {
    for (const w of pr.walls) {
      if (w.id === grab.pass) continue
      if (segHit([pos[0], pos[2]], [x, z], w.a, w.b) !== null) {
        if (!grab.blocked) s.set({ wallBlock: true })
        grab.blocked = { dev: d.id, wall: w.id }
        return
      }
    }
  }
  const r = settle(pr, d, x, z, s.level)
  if (!r.ok) {
    if (S().notice?.msg !== r.why) notify(r.why)
    return
  }
  s.commit((p) => ({ ...p, devices: p.devices.map((v) => (v.id === d.id ? { ...v, ...r.patch } : v)) }), false)
}

export function startRotate(id: string) {
  const s = S()
  s.commit((p) => p)
  s.set({ rotating: id })
}

export function startDragEnd(id: string, end: 'a' | 'b') {
  const s = S()
  const w = s.project.walls.find((v) => v.id === id)
  if (!w) return
  s.commit((p) => p)
  s.set({ dragEnd: { id, end, at: end === 'a' ? w.a : w.b } })
}

export function rotateSelected(deg: number) {
  const s = S()
  const d = s.project.devices.find((v) => v.id === s.selected)
  if (!d || d.rackId) return
  patchDevice(d.id, { rotY: d.rotY + (deg * Math.PI) / 180 })
}

export function removeSelected() {
  const s = S()
  const id = s.selected
  if (!id) return
  s.commit((p): Project => {
    const devices = p.devices
      .filter((d) => d.id !== id)
      .map((d) => {
        if (d.rackId !== id) return d
        const { pos } = placement(p, d)
        return { ...d, rackId: undefined, u: undefined, pos }
      })
    return {
      ...p,
      walls: p.walls.filter((w) => w.id !== id),
      devices,
      conns: p.conns.filter((c) => c.id !== id && c.from !== id && c.to !== id),
      buildings: (p.buildings ?? []).filter((b) => b.id !== id),
      floors: (p.floors ?? []).filter((f) => f.id !== id),
      lights: (p.lights ?? []).filter((l) => l.id !== id),
    }
  })
  s.set({ selected: null })
}

export function patchDevice(id: string, patch: Partial<Device>, record = true) {
  S().commit((p) => ({ ...p, devices: p.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }), record)
}

/** Encuadra todo el proyecto. */
export function centerAll() {
  const s = S()
  const p = s.project
  const xs: number[] = [], zs: number[] = []
  for (const d of p.devices) { const { pos } = placement(p, d); xs.push(pos[0]); zs.push(pos[2]) }
  for (const w of p.walls) { xs.push(w.a[0], w.b[0]); zs.push(w.a[1], w.b[1]) }
  if (!xs.length) { xs.push(0); zs.push(0) }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
  s.set({ focus: { target: [(x0 + x1) / 2, 0, (z0 + z1) / 2], radius: Math.max(3, Math.hypot(x1 - x0, z1 - z0) / 2), n: (s.focus?.n ?? 0) + 1 } })
}

/** Lleva la cámara hasta un equipo y lo selecciona. */
export function focusDevice(id: string) {
  const s = S()
  const p = s.project
  const d = p.devices.find((v) => v.id === id)
  if (!d) return
  const t = typeOf(p, d.typeId)
  const { pos } = placement(p, d)
  const r = Math.max(1.2, Math.max(t.w, t.h, t.d) * 1.3)
  const rack = t.kind === 'rack' ? d : d.rackId ? p.devices.find((v) => v.id === d.rackId) : undefined
  // racks: vista de frente y se abre la puerta
  const dir: [number, number, number] | undefined = rack ? [Math.sin(rack.rotY), 0.35, Math.cos(rack.rotY)] : undefined
  s.set({ selected: id, openRack: rack?.id ?? null, focus: { target: [pos[0], pos[1] + t.h / 2, pos[2]], radius: rack && t.kind !== 'rack' ? 0.9 : r, n: (s.focus?.n ?? 0) + 1, dir } })
}
