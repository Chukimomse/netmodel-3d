import { freeU, placement, snapPoint, typeOf, uid } from './geometry'
import { useStore } from './store'
import type { Device, Project } from './types'

const S = () => useStore.getState()

export function groundHover(x: number, z: number, shift: boolean) {
  const s = S()
  if (s.dragging) {
    const p = snapPoint(s.project, x, z, null, false)
    s.commit((pr) => ({ ...pr, devices: pr.devices.map((d) => (d.id === s.dragging ? { ...d, pos: [p[0], d.pos[1], p[1]] } : d)) }), false)
  }
  s.set({ hover: snapPoint(s.project, x, z, s.wallStart, shift) })
}

export function groundClick(x: number, z: number, shift: boolean) {
  const s = S()
  const { tool, project } = s
  if (tool.t === 'wall') {
    const p = snapPoint(project, x, z, s.wallStart, shift)
    if (s.wallStart) {
      if (p[0] === s.wallStart[0] && p[1] === s.wallStart[1]) return
      const a = s.wallStart
      s.commit((pr) => ({ ...pr, walls: [...pr.walls, { id: uid(), a, b: p, height: 3, thickness: 0.15 }] }))
    }
    s.set({ wallStart: p })
  } else if (tool.t === 'place') {
    placeDevice(tool.typeId, x, z)
  } else if (tool.t === 'connect') {
    s.set({ pendingFrom: null })
  } else {
    s.set({ selected: null })
  }
}

function placeDevice(typeId: string, x: number, z: number) {
  const s = S()
  const pr = s.project
  const t = typeOf(pr, typeId)
  const [px, pz] = snapPoint(pr, x, z, null, false)
  const count = pr.devices.filter((d) => d.typeId === typeId).length + 1
  const dev: Device = { id: uid(), typeId, name: `${t.name} ${count}`, pos: [px, t.mountY, pz], rotY: 0 }
  if (t.kind === 'ap') dev.coverage = t.coverage
  if (t.kind === 'camera') { dev.fov = t.fov; dev.range = t.range; dev.tilt = 0.3 }
  if (t.rackable) {
    const rack = pr.devices.find((d) => typeOf(pr, d.typeId).kind === 'rack' && Math.hypot(d.pos[0] - x, d.pos[2] - z) < 0.8)
    if (rack) { dev.rackId = rack.id; dev.u = freeU(pr, rack, t) }
  }
  s.commit((p) => ({ ...p, devices: [...p.devices, dev] }))
  s.set({ selected: dev.id })
}

export function deviceClick(id: string) {
  const s = S()
  if (s.tool.t === 'connect') {
    if (!s.pendingFrom) return s.set({ pendingFrom: id, selected: id })
    if (s.pendingFrom === id) return s.set({ pendingFrom: null })
    const c = { id: uid(), from: s.pendingFrom, to: id, cable: s.cable, route: s.route }
    s.commit((p) => ({ ...p, conns: [...p.conns, c] }))
    s.set({ pendingFrom: null, selected: c.id })
  } else {
    s.set({ selected: id })
  }
}

export function startDrag(id: string) {
  const s = S()
  s.commit((p) => p)
  s.set({ dragging: id, selected: id })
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
    }
  })
  s.set({ selected: null })
}

export function patchDevice(id: string, patch: Partial<Device>, record = true) {
  S().commit((p) => ({ ...p, devices: p.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) }), record)
}
