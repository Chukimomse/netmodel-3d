import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { choosePort, deviceClick, focusDevice, placeOnDevice, startDrag } from './actions'
import { portsOf, usedPorts } from './ports'
import { CABLES, KIND_ABBR, KIND_COLOR } from './catalog'
import { connLength, connPoints, fmtM, placement, sameRack, typeOf, wallsCrossed } from './geometry'
import { useStore } from './store'
import type { Vec3 } from './types'

/**
 * Etiquetas HTML encima del lienzo 3D. Se dibujan en el árbol normal de React (fuera del Canvas)
 * y un proyector dentro del Canvas las mueve cada cuadro a su posición en pantalla.
 * Así tienen tamaño fijo con cualquier zoom.
 */
const reg = new Map<string, { el: HTMLElement; pos: Vec3; prio: number; w: number; h: number; culled: boolean; age: number }>()

/**
 * Proyecta las etiquetas cada cuadro y evita que se encimen: se recorren de mayor a menor prioridad
 * (seleccionado > equipo > cable) y la que choca con una ya visible se oculta. Al acercarse,
 * vuelven a aparecer. En 2D el ícono del equipo siempre queda; solo se oculta el nombre.
 */
export function Projector() {
  const v = useRef(new THREE.Vector3()).current
  useFrame(({ camera, size }) => {
    const placed: [number, number, number, number][] = []
    const list = [...reg.values()].sort((a, b) => b.prio - a.prio)
    const scr = new Map<object, [number, number]>()
    for (const r of list) {
      const { el, pos } = r
      v.set(pos[0], pos[1], pos[2]).project(camera)
      if (v.z > 1 || v.z < -1) { el.style.display = 'none'; continue }
      el.style.display = ''
      const x = ((v.x + 1) / 2) * size.width, y = ((1 - v.y) / 2) * size.height
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      scr.set(r, [x, y])
      // los íconos 2D siempre se ven: son obstáculos para los nombres
      if ((el.firstElementChild as HTMLElement | null)?.classList.contains('mk')) placed.push([x - 16, y - 16, x + 16, y + 16])
    }
    for (const r of list) {
      const at = scr.get(r)
      if (!at) continue
      const { el } = r
      const [x, y] = at
      if (r.age-- <= 0) {
        const c = el.firstElementChild as HTMLElement | null
        const nm = c?.classList.contains('mk') ? (c.querySelector('.nm') as HTMLElement | null) : c
        r.w = nm?.offsetWidth ?? 0; r.h = nm?.offsetHeight ?? 0; r.age = 40
      }
      if (!r.w) continue
      const c = el.firstElementChild as HTMLElement
      const cls = c.classList
      // caja aproximada del texto según el tipo de etiqueta
      let x0 = x - r.w / 2, y0 = y - r.h / 2
      if (cls.contains('mk')) y0 = y + 17
      else if (cls.contains('side')) { x0 = x; y0 = y - r.h / 2 }
      else if (cls.contains('tag')) y0 = y + 6
      const box: [number, number, number, number] = [x0 - 2, y0 - 1, x0 + r.w + 2, y0 + r.h + 1]
      const hit = r.prio < 3 && placed.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])
      if (!hit) placed.push(box)
      if (hit !== r.culled) { r.culled = hit; cls.toggle('cull', hit) }
    }
  })
  return null
}

function Anchor({ id, pos, prio = 2, children }: { id: string; pos: Vec3; prio?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    reg.set(id, { el: ref.current!, pos, prio, w: 0, h: 0, culled: false, age: 0 })
    return () => { reg.delete(id) }
  }, [id, pos[0], pos[1], pos[2], prio]) // eslint-disable-line
  return <div ref={ref} className="anc">{children}</div>
}

export function Labels() {
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const show = useStore((s) => s.show)
  const selected = useStore((s) => s.selected)
  const pendingFrom = useStore((s) => s.pendingFrom)
  const tool = useStore((s) => s.tool.t)
  const start = useStore((s) => s.wallStart)
  const hover = useStore((s) => s.hover)
  const openRack = useStore((s) => s.openRack)
  const items: ReactNode[] = []

  if (show.labels) {
    for (const d of project.devices) {
      const sel = selected === d.id || pendingFrom === d.id
      if (d.rackId && !sel && d.rackId !== openRack) continue
      const t = typeOf(project, d.typeId)
      const { pos } = placement(project, d)
      let at: Vec3 = [pos[0], pos[1] + (view === '2d' ? t.h : 0), pos[2]]
      const rk = d.rackId ? project.devices.find((v) => v.id === d.rackId) : undefined
      if (rk && view === '3d') {
        // dentro del rack: la etiqueta va al costado derecho, a la altura del equipo
        const rt = typeOf(project, rk.typeId)
        const lx = rt.w / 2 + 0.04, lz = rt.d / 2
        const s = Math.sin(rk.rotY), c = Math.cos(rk.rotY)
        at = [rk.pos[0] + lx * c + lz * s, pos[1] + t.h / 2, rk.pos[2] - lx * s + lz * c]
      }
      const name = d.rackId ? `U${d.u} · ${d.name}` : d.name
      const onClick = (e: React.MouseEvent) => {
        e.stopPropagation()
        const tl = useStore.getState().tool
        if (tl.t === 'select' || tl.t === 'connect') deviceClick(d.id)
        else if (tl.t === 'place') placeOnDevice(tl.typeId, d.id, { x: pos[0], y: pos[1] + t.h / 2, z: pos[2] })
      }
      const onDown = (e: React.PointerEvent) => {
        if (useStore.getState().tool.t !== 'select' || (d.rackId && !t.rackable) || e.button !== 0) return
        e.stopPropagation()
        startDrag(d.id)
      }
      const icon = t.image ? <img src={t.image} alt="" /> : <b style={{ background: KIND_COLOR[t.kind] }}>{KIND_ABBR[t.kind]}</b>
      items.push(
        <Anchor key={'d' + d.id} id={'d' + d.id} pos={at} prio={sel ? 3 : 2}>
          {view === '2d' ? (
            <div className={'mk' + (sel ? ' sel' : '')} onClick={onClick} onPointerDown={onDown} onDoubleClick={() => focusDevice(d.id)}>
              <span className="ic">{icon}</span>
              <span className="nm">{name}</span>
            </div>
          ) : (
            <div className={'tag' + (sel ? ' sel' : '') + (rk ? ' side' : '')} onClick={onClick} onDoubleClick={() => focusDevice(d.id)}>{name}</div>
          )}
        </Anchor>,
      )
    }
    const sameRackConn = (x: string, y: string) => {
      const A = project.devices.find((v) => v.id === x), B = project.devices.find((v) => v.id === y)
      return !!A && !!B && !!sameRack(A, B)
    }
    if (show.cables) {
      for (const c of project.conns) {
        const pts = connPoints(project, c)
        if (pts.length < 2) continue
        const spec = CABLES[c.cable]
        const L = connLength(project, c)
        const over = L > spec.max
        const mid: Vec3 = pts.length === 2 ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, (pts[0][2] + pts[1][2]) / 2] : pts[Math.floor(pts.length / 2)]
        const nlos = c.cable === 'radio' ? wallsCrossed(project, [pts[0][0], pts[0][2]], [pts[1][0], pts[1][2]], pts[0][1], pts[1][1]) : 0
        items.push(
          <Anchor key={'c' + c.id} id={'c' + c.id} pos={mid} prio={selected === c.id ? 3 : 1}>
            <div className={'clbl' + (over || nlos ? ' warn' : '') + (selected === c.id ? ' sel' : '')} style={{ borderColor: spec.color }}
              onClick={(e) => { e.stopPropagation(); useStore.getState().set({ selected: c.id }) }}>
              {sameRackConn(c.from, c.to) ? `Latiguillo ${L < 1 ? Math.round(L * 100) + ' cm' : L + ' m'}` : `${spec.name} · ${fmtM(L)}`}{over ? ' ⚠' : ''}{nlos ? ' ⚠ sin línea de vista' : ''}
            </div>
          </Anchor>,
        )
      }
    }
  }
  const portPick = useStore((s) => s.portPick)
  const pickDev = portPick ? project.devices.find((v) => v.id === portPick) : undefined
  if (pickDev) {
    const t = typeOf(project, pickDev.typeId)
    const { pos } = placement(project, pickDev)
    const used = usedPorts(project, pickDev.id)
    const ports = portsOf(t)
    items.push(
      <Anchor key="pick" prio={4} id="pick" pos={[pos[0], pos[1] + t.h, pos[2]]}>
        <div className="portpick" onClick={(e) => e.stopPropagation()}>
          <div className="pph"><b>{pickDev.name}</b><span>{pendingFrom ? 'Puerto de destino' : 'Puerto de origen'}</span></div>
          <div className="ppg">
            {ports.map((pt, i) => {
              const c = used.get(i)
              return (
                <button key={i} disabled={!!c} className={pt.kind} title={c ? 'Ocupado' : pt.kind === 'sfp' ? 'SFP (fibra)' : 'RJ45 (cobre)'}
                  onClick={() => choosePort(pickDev.id, i)}>{pt.name}</button>
              )
            })}
          </div>
          <div className="row">
            <button className="pri" onClick={() => choosePort(pickDev.id, undefined)}>Automático</button>
            <button onClick={() => useStore.getState().set({ portPick: null })}>Cancelar</button>
          </div>
        </div>
      </Anchor>,
    )
  }
  if (tool === 'wall' && start && hover) {
    const L = Math.hypot(hover[0] - start[0], hover[1] - start[1])
    items.push(
      <Anchor key="preview" prio={4} id="preview" pos={[(start[0] + hover[0]) / 2, 0.1, (start[1] + hover[1]) / 2]}>
        <div className="clbl ghost">{L.toFixed(2)} m</div>
      </Anchor>,
    )
  }
  // La rueda del mouse sobre una etiqueta se reenvía al lienzo para que el zoom siga funcionando.
  const onWheel = (e: React.WheelEvent) => {
    document.querySelector('.stage canvas')?.dispatchEvent(new WheelEvent('wheel', e.nativeEvent))
  }
  return <div className="labels" onWheel={onWheel}>{items}</div>
}
