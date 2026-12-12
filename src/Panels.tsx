import { useEffect, useRef, useState } from 'react'
import { centerAll, ensurePorts, focusDevice, notify, patchDevice, removeSelected, reorderPorts, rotateSelected, setRackU } from './actions'
import { autoPort, connSide, isPatch, portsOf, recommend, usedPorts } from './ports'
import { CABLES, CATEGORIES, KIND_ABBR, KIND_COLOR, KIND_LABEL } from './catalog'
import { allTypes, anchor, connLength, deg, deviceById, fitsAt, fmtM, freeU, placement, rackMap, rackUnits, rad, typeOf, uSize, wallLen, wallsCrossed } from './geometry'
import { sampleProject } from './sample'
import { useStore } from './store'
import { surfacesText } from './mounting'
import type { Building, CableKind, Device, Project, Route, Tool, Wall } from './types'
import { DEFAULT_LOSS, WALL_MATERIALS } from './wifi'
import { buildingToWalls } from './MapPicker'

const num = (v: string, f = 0) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : f)

function NumField({ label, value, onChange, step = 0.1, unit }: { label: string; value: number; onChange: (v: number) => void; step?: number; unit?: string }) {
  const [txt, setTxt] = useState(String(+value.toFixed(3)))
  useEffect(() => setTxt(String(+value.toFixed(3))), [value])
  return (
    <label className="fld">
      <span>{label}</span>
      <input type="number" step={step} value={txt} onChange={(e) => setTxt(e.target.value)}
        onBlur={() => onChange(num(txt, value))} onKeyDown={(e) => e.key === 'Enter' && onChange(num(txt, value))} />
      {unit && <i>{unit}</i>}
    </label>
  )
}

/* ---------------- Barra superior ---------------- */

export function TopBar({ onSave, onOpen }: { onSave: () => void; onOpen: () => void; onMap?: () => void }) {
  const name = useStore((s) => s.project.name)
  const view = useStore((s) => s.view)
  const show = useStore((s) => s.show)
  const { set, commit, undo, redo, toggle } = useStore.getState()
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const T = (k: keyof typeof show, l: string) => (
    <button className={'chip' + (show[k] ? ' on' : '')} onClick={() => toggle(k)}>{l}</button>
  )
  return (
    <header className="top">
      <input className="pname" value={name} onChange={(e) => commit((p) => ({ ...p, name: e.target.value }), false)} aria-label="Nombre del proyecto" />
      <div className="seg">
        <button className={view === '2d' ? 'on' : ''} onClick={() => set({ view: '2d' })}>Planta 2D</button>
        <button className={view === '3d' ? 'on' : ''} onClick={() => set({ view: '3d' })}>Vista 3D</button>
      </div>
      <div className="grp">
        <button onClick={centerAll} title="Encuadrar todos los equipos (tecla F)">Centrar</button>
        <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)">↶</button>
        <button onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)">↷</button>
      </div>
      <div className="grp wrap">
        {T('labels', 'Etiquetas')}{T('cables', 'Cables')}{T('coverage', 'Cobertura Wi‑Fi')}{show.coverage && T('pulse', 'Pulso')}{show.coverage && T('rays', 'Rayos')}{T('cones', 'Visión cámaras')}{T('floor', 'Piso')}{T('ceiling', 'Techo')}{T('glass', 'Muros translúcidos')}
      </div>
      <div className="grp end">
        <button onClick={() => { commit(() => ({ ...sampleProject(), walls: [], devices: [], conns: [], name: 'Proyecto nuevo', customTypes: useStore.getState().project.customTypes, buildings: [], ground: undefined })); set({ selected: null }) }}>Nuevo</button>
        <button onClick={() => { commit(() => ensurePorts(sampleProject())); set({ selected: null }); setTimeout(centerAll, 50) }}>Ejemplo</button>
        <button onClick={onOpen}>Abrir</button>
        <button className="pri" onClick={onSave}>Guardar</button>
      </div>
    </header>
  )
}

/* ---------------- Herramientas y catálogo ---------------- */

export function LeftPanel() {
  const tool = useStore((s) => s.tool)
  const cable = useStore((s) => s.cable)
  const route = useStore((s) => s.route)
  const project = useStore((s) => s.project)
  const snapStep = useStore((s) => s.snapStep)
  const manualPorts = useStore((s) => s.manualPorts)
  const drawKind = useStore((s) => s.drawKind)
  const level = useStore((s) => s.level)
  const wallHeight = useStore((s) => s.wallHeight)
  const set = useStore.getState().set
  const tb = (t: 'select' | 'wall' | 'connect', l: string, k: string) => (
    <button className={'tool' + (tool.t === t ? ' on' : '')} onClick={() => set({ tool: { t } as never, wallStart: null, pendingFrom: null })}>
      {l}<kbd>{k}</kbd>
    </button>
  )
  return (
    <aside className="left">
      <h3>Herramientas</h3>
      <div className="tools">
        {tb('select', 'Seleccionar / mover', 'V')}
        <label className={'tool drawsel' + (tool.t === 'wall' ? ' on' : '')} title="Dibujar (W)">
          <select aria-label="Dibujar" value={tool.t === 'wall' ? drawKind : ''}
            onChange={(e) => set({ tool: { t: 'wall' }, drawKind: e.target.value as 'muro' | 'piso' | 'techo', wallStart: null, floorPts: [], pendingFrom: null })}>
            <option value="" disabled hidden>Dibujar…</option>
            <option value="muro">Muro</option>
            <option value="piso">Piso</option>
            <option value="techo">Techo</option>
          </select>
          <kbd>W</kbd>
        </label>
        {tb('connect', 'Conectar equipos', 'C')}
      </div>
      <label className="fld lvl"><span>Nivel de trabajo</span>
        <select value={level} onChange={(e) => set({ level: +e.target.value })}>
          {[0, 3, 6, 9].map((v, i) => <option key={v} value={v}>{i === 0 ? 'Planta baja (0 m)' : `Piso ${i + 1} (+${v} m)`}</option>)}
        </select>
      </label>
      {tool.t === 'wall' && (
        <div className="sub">
          {drawKind !== 'muro' && <p className="hint">Clic en cada esquina. Cierra con clic en el primer punto o Enter. {drawKind === 'techo' ? 'El techo se apoya sobre los muros y agrega luces.' : 'La losa se apoya sobre los muros de abajo.'}</p>}
          <div className="row2">
            <label className="fld"><span>Imán / paso</span>
              <select value={snapStep} onChange={(e) => set({ snapStep: +e.target.value })}>
                {[0.1, 0.25, 0.5, 1, 2].map((v) => <option key={v} value={v}>{v} m</option>)}
              </select>
            </label>
            {drawKind === 'muro' && <NumField label="Altura muro" unit="m" value={wallHeight} onChange={(v) => set({ wallHeight: Math.max(0.2, v) })} />}
          </div>
          <p className="hint">Los puntos caen en la cuadrícula, extremos (verde) o muros (celeste). Shift = libre.</p>
        </div>
      )}
      {tool.t === 'connect' && (
        <div className="sub">
          <label className="fld"><span>Cable</span>
            <select value={cable} onChange={(e) => set({ cable: e.target.value as CableKind })}>
              {Object.entries(CABLES).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}
            </select>
          </label>
          <label className="fld"><span>Ruta</span>
            <select value={route} onChange={(e) => set({ route: e.target.value as Route })}>
              <option value="bandeja">Por bandeja (techo)</option>
              <option value="recta">Directa</option>
            </select>
          </label>
          <label className="fld chk"><input type="checkbox" checked={manualPorts} onChange={(e) => set({ manualPorts: e.target.checked })} /><span>Elegir puertos a mano</span></label>
          <p className="hint">{manualPorts ? 'Al hacer clic en un equipo eliges el puerto.' : 'Los puertos se asignan solos: el primer puerto libre adecuado (SFP para fibra, RJ45 para cobre).'}</p>
          <p className="hint">{CABLES[cable].note}</p>
        </div>
      )}
      <h3>Equipos</h3>
      <Library tool={tool} project={project} />
      <DeviceList p={project} />
    </aside>
  )
}

function Library({ tool, project }: { tool: Tool; project: Project }) {
  const [open, setOpen] = useState<string | null>(() => { try { return localStorage.getItem('netmodel.libcat') } catch { return null } })
  const types = allTypes(project).filter((t) => !t.hidden)
  const cats: string[] = [...CATEGORIES, ...(types.some((t) => !t.cat) ? ['Otros'] : [])]
  const toggle = (c: string) => {
    const v = open === c ? null : c
    setOpen(v)
    try { v ? localStorage.setItem('netmodel.libcat', v) : localStorage.removeItem('netmodel.libcat') } catch { /* sin almacenamiento */ }
  }
  return (
    <div className="lib">
      {cats.map((c) => {
        const list = types.filter((t) => (t.cat ?? 'Otros') === c)
        if (!list.length) return null
        const active = tool.t === 'place' && list.some((t) => t.id === tool.typeId)
        return (
          <div key={c} className={'cat' + (open === c ? ' open' : '')}>
            <button className={'cathd' + (active ? ' on' : '')} onClick={() => toggle(c)} aria-expanded={open === c}>
              <b style={{ background: KIND_COLOR[list[0].kind] }}>{KIND_ABBR[list[0].kind]}</b>
              <span>{c}</span><em>{list.length}</em><i>{open === c ? '▾' : '▸'}</i>
            </button>
            {open === c && list.map((t) => (
              <button key={t.id} className={'item sub' + (tool.t === 'place' && tool.typeId === t.id ? ' on' : '')} draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/netmodel-type', t.id); e.dataTransfer.effectAllowed = 'copy' }}
                onClick={() => useStore.getState().set({ tool: { t: 'place', typeId: t.id }, wallStart: null, pendingFrom: null })}
                title={`${Math.round(t.w * 100)}×${Math.round(t.h * 100)}×${Math.round(t.d * 100)} cm · clic y luego clic en la escena, o arrástralo a la escena · va en ${surfacesText(t)}`}>
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function DeviceList({ p }: { p: Project }) {
  const [q, setQ] = useState('')
  const selected = useStore((s) => s.selected)
  const list = p.devices.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="devlist">
      <h3>En el proyecto ({p.devices.length})</h3>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar equipo…" aria-label="Buscar equipo" />
      <div className="dl">
        {list.map((d) => {
          const t = typeOf(p, d.typeId)
          return (
            <button key={d.id} className={'item' + (selected === d.id ? ' on' : '')} onClick={() => focusDevice(d.id)} title="Ir al equipo">
              <b style={{ background: KIND_COLOR[t.kind] }}>{KIND_ABBR[t.kind]}</b><span>{d.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------------- Propiedades ---------------- */

export function RightPanel() {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selected)
  const dev = deviceById(project, selected)
  const wall = project.walls.find((w) => w.id === selected)
  const conn = project.conns.find((c) => c.id === selected)
  const bld = (project.buildings ?? []).find((b) => b.id === selected)
  const flr = (project.floors ?? []).find((f) => f.id === selected)
  const light = (project.lights ?? []).find((l) => l.id === selected)
  return (
    <aside className="right">
      <h3>Propiedades</h3>
      {dev ? <DeviceProps d={dev} p={project} /> : wall ? <WallProps w={wall} /> : conn ? <ConnProps id={conn.id} p={project} /> : bld ? <BuildingProps b={bld} /> : flr ? <FloorProps id={flr.id} p={project} /> : light ? (
        <div className="props">
          <p className="meta">Luz de techo (plafón LED 60×60)</p>
          <p className="hint">Arrástrala para moverla. Se agregan solas al poner un techo.</p>
          <button className="danger" onClick={removeSelected}>Eliminar luz</button>
        </div>
      ) : (
        <div className="empty">
          <p>Selecciona un muro, equipo o cable para editarlo.</p>
          <NumField label="Altura de bandeja" unit="m" value={project.trayHeight} onChange={(v) => useStore.getState().commit((p) => ({ ...p, trayHeight: v }))} />
          <p className="hint">Los cables "por bandeja" suben a esta altura, siguen el muro más cercano (como una instalación real) y bajan al equipo. Se suma 10% de holgura. Dentro de un mismo rack se usa un latiguillo corto.</p>
          <GroundProps />
        </div>
      )}
      <Summary p={project} />
    </aside>
  )
}

/** Mapa del rack: cada U con lo que la ocupa. Con un equipo montado, clic en un hueco libre para moverlo ahí. */
function RackUnits({ rack, p, dev }: { rack: Device; p: Project; dev?: Device }) {
  const total = rackUnits(p, rack)
  const map = rackMap(p, rack)
  const dt = dev ? typeOf(p, dev.typeId) : undefined
  const free = [...Array(total)].filter((_, i) => !map.has(i + 1)).length
  const rows = []
  for (let u = total; u >= 1; u--) {
    const occ = map.get(u)
    const mine = !!dev && occ?.id === dev.id
    const fits = !!dev && !!dt && !occ && fitsAt(p, rack, dt, u, dev.id)
    const first = occ && (occ.u ?? 1) + uSize(typeOf(p, occ.typeId)) - 1 === u
    rows.push(
      <button key={u} className={'ru' + (occ ? ' occ' : '') + (mine ? ' mine' : '') + (fits ? ' fit' : '')} disabled={!fits && !occ}
        title={occ ? occ.name : fits ? `Mover aquí (U${u})` : 'Libre'}
        onClick={() => (fits && dev ? setRackU(dev.id, u) : occ && useStore.getState().set({ selected: occ.id }))}>
        <em>U{u}</em><span>{first ? occ!.name : occ ? '' : fits ? 'mover aquí' : ''}</span>
      </button>,
    )
  }
  return (
    <div className="rackmap">
      <div className="rmh"><b>Posiciones del rack</b><span>{free} de {total}U libres</span></div>
      <div className="rml">{rows}</div>
      {dev && <p className="hint">Haz clic en un hueco libre para mover el equipo a esa U.</p>}
    </div>
  )
}

function DeviceProps({ d, p }: { d: Device; p: Project }) {
  const t = typeOf(p, d.typeId)
  const racks = p.devices.filter((x) => typeOf(p, x.typeId).kind === 'rack' && x.id !== d.id)
  const pl = placement(p, d)
  const conns = p.conns.filter((c) => c.from === d.id || c.to === d.id)
  const up = (patch: Partial<Device>) => patchDevice(d.id, patch)
  return (
    <div className="props">
      <label className="fld"><span>Nombre</span><input value={d.name} onChange={(e) => patchDevice(d.id, { name: e.target.value }, false)} /></label>
      <p className="meta">{t.name} · {KIND_LABEL[t.kind]} · {Math.round(t.w * 100)}×{Math.round(t.h * 100)}×{Math.round(t.d * 100)} cm{t.ports ? ` · ${t.ports} puertos (${conns.length} usados)` : ''}</p>
      {t.image && <img className="thumb" src={t.image} alt="" />}
      {t.rackable && (
        <div className="row2">
          <label className="fld"><span>Montado en</span>
            <select value={d.rackId ?? ''} onChange={(e) => {
              const r = deviceById(p, e.target.value)
              if (!r) return up({ rackId: undefined, u: undefined, pos: pl.pos })
              const u = freeU(p, r, t, d.id, d.u)
              if (u === null) return notify(`${r.name} está lleno. Usa un rack más grande o agrega otro rack.`)
              up({ rackId: r.id, u })
            }}>
              <option value="">Libre</option>
              {racks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          {d.rackId && <NumField label="Posición U" value={d.u ?? 1} step={1} onChange={(u) => setRackU(d.id, Math.max(1, Math.round(u)))} />}
        </div>
      )}
      {d.rackId && deviceById(p, d.rackId) && <RackUnits rack={deviceById(p, d.rackId)!} p={p} dev={d} />}
      {t.kind === 'rack' && <RackUnits rack={d} p={p} />}
      {d.rackId && t.kind !== 'shelf' && (
        <label className="fld"><span>Montaje</span>
          <select value={d.mount ?? 'bandeja'} onChange={(e) => up({ mount: e.target.value as 'bandeja' | 'tornillos' })}>
            <option value="bandeja">Sobre bandeja</option>
            <option value="tornillos">Atornillado a los rieles</option>
          </select>
        </label>
      )}
      <PortGrid d={d} p={p} />
      {!d.rackId && (
        <>
          <div className="row3">
            <NumField label="X" unit="m" value={d.pos[0]} onChange={(v) => up({ pos: [v, d.pos[1], d.pos[2]] })} />
            <NumField label="Altura" unit="m" value={d.pos[1]} onChange={(v) => up({ pos: [d.pos[0], v, d.pos[2]] })} />
            <NumField label="Z" unit="m" value={d.pos[2]} onChange={(v) => up({ pos: [d.pos[0], d.pos[1], v] })} />
          </div>
          <div className="rotrow">
            <button onClick={() => rotateSelected(-90)} title="Girar 90° a la izquierda (Shift+R)">⟲ 90°</button>
            <NumField label="Orientación" unit="°" step={15} value={((deg(d.rotY) % 360) + 360) % 360} onChange={(v) => up({ rotY: rad(v) })} />
            <button onClick={() => rotateSelected(90)} title="Girar 90° a la derecha (R)">90° ⟳</button>
          </div>
          <p className="hint">También puedes girarlo arrastrando la perilla naranja que aparece sobre el equipo.</p>
        </>
      )}
      {t.kind === 'ap' && (
        <>
          <label className="fld chk"><input type="checkbox" checked={d.showCoverage !== false} onChange={(e) => up({ showCoverage: e.target.checked })} /><span>Mostrar cobertura de este AP</span></label>
          <NumField label="Radio de cobertura (señal −75 dBm sin muros)" unit="m" value={d.coverage ?? t.coverage ?? 15} step={1} onChange={(v) => up({ coverage: v })} />
        </>
      )}
      {t.kind === 'camera' && (
        <label className="fld chk"><input type="checkbox" checked={d.showCoverage !== false} onChange={(e) => up({ showCoverage: e.target.checked })} /><span>Mostrar zona de visión</span></label>
      )}
      {t.kind === 'camera' && (
        <div className="row3">
          <NumField label="Ángulo" unit="°" step={5} value={d.fov ?? t.fov ?? 90} onChange={(v) => up({ fov: v })} />
          <NumField label="Alcance" unit="m" step={1} value={d.range ?? t.range ?? 20} onChange={(v) => up({ range: v })} />
          <NumField label="Inclinación" unit="°" step={5} value={deg(d.tilt ?? 0)} onChange={(v) => up({ tilt: rad(v) })} />
        </div>
      )}
      {conns.length > 0 && (
        <ul className="clist">
          {conns.map((c) => {
            const other = deviceById(p, c.from === d.id ? c.to : c.from)
            return (
              <li key={c.id} onClick={() => useStore.getState().set({ selected: c.id })}>
                <i style={{ background: CABLES[c.cable].color }} />{other?.name} <em>{fmtM(connLength(p, c))}</em>
              </li>
            )
          })}
        </ul>
      )}
      <button className="danger" onClick={removeSelected}>Eliminar equipo</button>
    </div>
  )
}

function WallProps({ w }: { w: Wall }) {
  const up = (patch: Partial<Wall>) => useStore.getState().commit((p) => ({ ...p, walls: p.walls.map((x) => (x.id === w.id ? { ...x, ...patch } : x)) }))
  return (
    <div className="props">
      <p className="meta">Muro · largo {wallLen(w).toFixed(2)} m</p>
      <div className="row3">
        <NumField label="Base" unit="m" value={w.base ?? 0} onChange={(base) => up({ base: base || undefined })} />
        <NumField label="Altura" unit="m" value={w.height} onChange={(height) => up({ height })} />
        <NumField label="Grosor" unit="m" step={0.01} value={w.thickness} onChange={(thickness) => up({ thickness })} />
      </div>
      <label className="fld"><span>Material (atenuación Wi‑Fi)</span>
        <select value={w.loss ?? DEFAULT_LOSS} onChange={(e) => up({ loss: +e.target.value })}>
          {WALL_MATERIALS.map((m) => <option key={m.name} value={m.loss}>{m.name} · −{m.loss} dB</option>)}
          {!WALL_MATERIALS.some((m) => m.loss === (w.loss ?? DEFAULT_LOSS)) && <option value={w.loss}>Personalizado · −{w.loss} dB</option>}
        </select>
      </label>
      <div className="row2">
        <NumField label="Inicio X" value={w.a[0]} onChange={(v) => up({ a: [v, w.a[1]] })} />
        <NumField label="Inicio Z" value={w.a[1]} onChange={(v) => up({ a: [w.a[0], v] })} />
        <NumField label="Fin X" value={w.b[0]} onChange={(v) => up({ b: [v, w.b[1]] })} />
        <NumField label="Fin Z" value={w.b[1]} onChange={(v) => up({ b: [w.b[0], v] })} />
      </div>
      <button className="danger" onClick={removeSelected}>Eliminar muro</button>
    </div>
  )
}

function PortSelect({ label, d, p, connId, value, onChange, cable }: { label: string; d: Device; p: Project; connId: string; value?: number; onChange: (v: number | undefined) => void; cable: CableKind }) {
  const ports = portsOf(typeOf(p, d.typeId))
  const conn = p.conns.find((x) => x.id === connId)
  const side = conn ? connSide(p, conn, d.id) : 'front'
  const other = conn ? deviceById(p, conn.from === d.id ? conn.to : conn.from) : undefined
  const used = usedPorts(p, d.id, connId, side)
  if (!ports.length) return <p className="meta">{d.name}: sin puertos</p>
  return (
    <label className="fld"><span>{label}{isPatch(p, d) ? (side === 'back' ? ' · parte trasera' : ' · frente') : ''}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? autoPort(p, d, cable, connId, other) : +e.target.value)}>
        <option value="">Automático</option>
        {ports.map((pt, i) => <option key={i} value={i} disabled={used.has(i)}>{pt.name}{pt.kind === 'sfp' ? ' (SFP)' : ''}{used.has(i) ? ' · ocupado' : ''}</option>)}
      </select>
    </label>
  )
}

function ConnProps({ id, p }: { id: string; p: Project }) {
  const c = p.conns.find((x) => x.id === id)!
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  const spec = CABLES[c.cable]
  const L = connLength(p, c)
  const rec = recommend(p, c, L)
  const up = (patch: Partial<typeof c>) => useStore.getState().commit((pr) => ({ ...pr, conns: pr.conns.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  let nlos = 0
  if (c.cable === 'radio' && A && B) {
    const a = anchor(p, A), b = anchor(p, B)
    nlos = wallsCrossed(p, [a[0], a[2]], [b[0], b[2]], a[1], b[1])
  }
  return (
    <div className="props">
      <p className="meta">{A?.name} → {B?.name}</p>
      <label className="fld"><span>Cable</span>
        <select value={c.cable} onChange={(e) => up({ cable: e.target.value as CableKind })}>
          {Object.entries(CABLES).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}
        </select>
      </label>
      {c.cable !== 'radio' && (
        <label className="fld"><span>Ruta</span>
          <select value={c.route} onChange={(e) => up({ route: e.target.value as Route })}>
            <option value="bandeja">Por bandeja (techo)</option>
            <option value="recta">Directa</option>
          </select>
        </label>
      )}
      {c.cable !== 'radio' && A && B && (
        <div className="row2">
          <PortSelect label={`Puerto en ${A.name}`} d={A} p={p} connId={c.id} value={c.fromPort} onChange={(v) => up({ fromPort: v })} cable={c.cable} />
          <PortSelect label={`Puerto en ${B.name}`} d={B} p={p} connId={c.id} value={c.toPort} onChange={(v) => up({ toPort: v })} cable={c.cable} />
        </div>
      )}
      {rec && (
        <div className="recbox">
          <b>Recomendación: {CABLES[rec.cable].name}</b>
          <span>{rec.why}</span>
          <button onClick={() => up({ cable: rec.cable })}>Aplicar</button>
        </div>
      )}
      <div className={'big' + (L > spec.max ? ' warn' : '')}>{fmtM(L)}<small>{c.cable === 'radio' ? 'distancia del enlace' : 'cable con 10% de holgura'}</small></div>
      <p className="hint">{spec.note}</p>
      {L > spec.max && <p className="warnbox">Supera el máximo recomendado de {fmtM(spec.max)} para {spec.name}. Usa fibra o agrega un switch intermedio.</p>}
      {nlos > 0 && <p className="warnbox">El enlace cruza {nlos} muro(s): no hay línea de vista. Sube las antenas o cambia su ubicación.</p>}
      <button className="danger" onClick={removeSelected}>Eliminar conexión</button>
    </div>
  )
}

function FloorProps({ id, p }: { id: string; p: Project }) {
  const f = (p.floors ?? []).find((x) => x.id === id)!
  const s = useStore.getState()
  const up = (patch: Partial<typeof f>) => s.commit((pr) => ({ ...pr, floors: (pr.floors ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  let area = 0
  for (let i = 0; i < f.pts.length; i++) { const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length]; area += a[0] * b[1] - b[0] * a[1] }
  return (
    <div className="props">
      <p className="meta">Piso · {f.pts.length} esquinas · {Math.abs(area / 2).toFixed(1)} m²</p>
      <div className="row2">
        <NumField label="Altura (nivel)" unit="m" value={f.y} onChange={(y) => up({ y })} />
        <NumField label="Espesor" unit="m" step={0.05} value={f.thickness} onChange={(thickness) => up({ thickness: Math.max(0.02, thickness) })} />
      </div>
      <button className="danger" onClick={removeSelected}>Eliminar piso</button>
    </div>
  )
}

function BuildingProps({ b }: { b: Building }) {
  const s = useStore.getState()
  const up = (patch: Partial<Building>) => s.commit((p) => ({ ...p, buildings: (p.buildings ?? []).map((x) => (x.id === b.id ? { ...x, ...patch } : x)) }))
  return (
    <div className="props">
      <p className="meta">Edificio{b.name ? ` · ${b.name}` : ''} · {b.pts.length} vértices · OpenStreetMap</p>
      <NumField label="Altura" unit="m" value={b.height} onChange={(height) => up({ height })} />
      <button onClick={() => { s.commit((p) => ({ ...p, buildings: (p.buildings ?? []).filter((x) => x.id !== b.id), walls: [...p.walls, ...buildingToWalls(b)] })); s.set({ selected: null }) }}>
        Convertir en muros
      </button>
      <p className="hint">Como muros, el edificio bloquea la señal Wi‑Fi y puedes editar cada pared.</p>
      <button className="danger" onClick={() => { s.commit((p) => ({ ...p, buildings: (p.buildings ?? []).filter((x) => x.id !== b.id) })); s.set({ selected: null }) }}>Eliminar edificio</button>
    </div>
  )
}

function GroundProps() {
  const g = useStore((s) => s.project.ground)
  const nb = useStore((s) => (s.project.buildings ?? []).length)
  const [w, setW] = useState(50)
  const ref = useRef<HTMLInputElement>(null)
  const s = useStore.getState()
  const upload = async (f: File) => {
    const url = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(f) })
    const img = new Image()
    img.onload = () => s.commit((p) => ({ ...p, ground: { image: url, w, d: (w * img.height) / img.width, opacity: 1, source: 'Imagen subida' } }))
    img.src = url
  }
  return (
    <div className="ground">
      <h3>Plano de fondo</h3>
      {g ? (
        <>
          <p className="meta">{g.source ?? 'Imagen'} · {g.w.toFixed(0)} × {g.d.toFixed(0)} m{g.lat !== undefined ? ` · ${g.lat.toFixed(5)}, ${g.lon!.toFixed(5)}` : ''}</p>
          <label className="fld"><span>Opacidad</span>
            <input type="range" min={0.2} max={1} step={0.05} value={g.opacity ?? 1} onChange={(e) => s.commit((p) => ({ ...p, ground: { ...p.ground!, opacity: +e.target.value } }), false)} />
          </label>
          <button onClick={() => s.commit((p) => ({ ...p, ground: undefined }))}>Quitar fondo</button>
        </>
      ) : <p className="hint">Sube una imagen (plano o captura) indicando su ancho real para dibujar encima.</p>}
      {nb > 0 && <button onClick={() => s.commit((p) => ({ ...p, buildings: [] }))}>Quitar {nb} edificios</button>}
      <div className="row2">
        <NumField label="Ancho real de la imagen" unit="m" value={w} step={1} onChange={setW} />
        <button onClick={() => ref.current?.click()} style={{ alignSelf: 'end' }}>Subir imagen de plano</button>
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </div>
  )
}

function PortGrid({ d, p }: { d: Device; p: Project }) {
  const ports = portsOf(typeOf(p, d.typeId))
  if (ports.length < 2) return null
  const used = usedPorts(p, d.id)
  const patch = isPatch(p, d)
  const back = patch ? usedPorts(p, d.id, undefined, 'back') : new Map()
  return (
    <div className="ports">
      <h3>Puertos ({used.size}/{ports.length} usados{patch ? ` al frente · ${back.size} con cable trasero` : ''})</h3>
      <div className="ppg">
        {ports.map((pt, i) => {
          const c = used.get(i)
          const other = c ? deviceById(p, c.from === d.id ? c.to : c.from) : undefined
          return (
            <button key={i} className={pt.kind + (c ? ' used' : '') + (back.has(i) ? ' back' : '')} style={c ? { background: CABLES[c.cable].color } : undefined}
              title={(c ? `${pt.name} → ${other?.name} (${CABLES[c.cable].name})` : `${pt.name} libre al frente`) + (back.has(i) ? ` · detrás: ${deviceById(p, back.get(i).from === d.id ? back.get(i).to : back.get(i).from)?.name}` : '')}
              onClick={() => c && useStore.getState().set({ selected: c.id })}>{pt.name}</button>
          )
        })}
      </div>
      <button onClick={() => reorderPorts(d.id)}>Ordenar puertos (cables cortos primero)</button>
    </div>
  )
}

/* ---------------- Resumen / materiales ---------------- */

function bom(p: Project) {
  const devs = new Map<string, number>()
  for (const d of p.devices) { const n = typeOf(p, d.typeId).name; devs.set(n, (devs.get(n) ?? 0) + 1) }
  const cables = new Map<CableKind, { n: number; m: number }>()
  const warns: string[] = []
  for (const c of p.conns) {
    const L = connLength(p, c)
    const e = cables.get(c.cable) ?? { n: 0, m: 0 }
    cables.set(c.cable, { n: e.n + 1, m: e.m + L })
    const A = deviceById(p, c.from), B = deviceById(p, c.to)
    if (L > CABLES[c.cable].max) warns.push(`${A?.name} → ${B?.name}: ${fmtM(L)} supera ${fmtM(CABLES[c.cable].max)}`)
    if (c.cable === 'radio' && A && B) {
      const a = anchor(p, A), b = anchor(p, B)
      if (wallsCrossed(p, [a[0], a[2]], [b[0], b[2]], a[1], b[1])) warns.push(`${A.name} ↔ ${B.name}: sin línea de vista`)
    }
  }
  return { devs, cables, warns }
}

function Summary({ p }: { p: Project }) {
  const { devs, cables, warns } = bom(p)
  const [copied, setCopied] = useState(false)
  const csv = () => {
    const rows = [['Ítem', 'Cantidad', 'Metros']]
    devs.forEach((n, k) => rows.push([k, String(n), '']))
    cables.forEach((v, k) => rows.push([CABLES[k].name, String(v.n), k === 'radio' ? '' : v.m.toFixed(1)]))
    navigator.clipboard.writeText(rows.map((r) => r.join(';')).join('\n')).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})
  }
  return (
    <div className="summary">
      <h3>Lista de materiales</h3>
      <table>
        <tbody>
          {[...devs].map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td></tr>)}
          {[...cables].map(([k, v]) => (
            <tr key={k}><td><i style={{ background: CABLES[k].color }} />{CABLES[k].name}</td><td>{k === 'radio' ? `${v.n} enlace(s)` : `${v.m.toFixed(1)} m`}</td></tr>
          ))}
        </tbody>
      </table>
      {warns.length > 0 && <div className="warnbox"><b>Revisar</b>{warns.map((w) => <div key={w}>{w}</div>)}</div>}
      <button onClick={csv}>{copied ? 'Copiado' : 'Copiar lista (para Excel)'}</button>
    </div>
  )
}

/* ---------------- Guardar / abrir ---------------- */

export function SaveModal({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project)
  const json = JSON.stringify(project, null, 1)
  const [msg, setMsg] = useState('')
  const download = async () => {
    const filename = (project.name || 'proyecto').replace(/[^\w\- ]+/g, '') + '.json'
    const cl = (window as unknown as { claude?: { use: (n: string) => Promise<{ save: (o: { filename: string; data: string }) => Promise<unknown> } | null> } }).claude
    if (cl?.use) {
      try {
        const dl = await cl.use('downloads')
        if (dl) { await dl.save({ filename, data: json }); setMsg('Archivo guardado.'); return }
      } catch { /* rechazado: se intenta la descarga normal */ }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    a.download = (project.name || 'proyecto').replace(/[^\w\- ]+/g, '') + '.json'
    a.click()
    setMsg('Si no se descargó (el visor de Claude bloquea descargas), usa Copiar y pégalo en un archivo .json.')
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="box" onClick={(e) => e.stopPropagation()}>
        <h2>Guardar proyecto</h2>
        <p className="hint">El proyecto también se guarda solo en este navegador. Para respaldarlo o compartirlo, guarda este JSON.</p>
        <textarea readOnly value={json} />
        <div className="row">
          <button className="pri" onClick={() => navigator.clipboard.writeText(json).then(() => setMsg('JSON copiado.'), () => setMsg('No se pudo copiar: selecciona el texto y copia a mano.'))}>Copiar JSON</button>
          <button onClick={download}>Descargar .json</button>
          <button onClick={onClose}>Cerrar</button>
        </div>
        {msg && <p className="hint">{msg}</p>}
      </div>
    </div>
  )
}

export function OpenModal({ onClose }: { onClose: () => void }) {
  const [txt, setTxt] = useState('')
  const [err, setErr] = useState('')
  const load = (s: string) => {
    try {
      const p = JSON.parse(s) as Project
      if (p.version !== 1 || !Array.isArray(p.walls) || !Array.isArray(p.devices) || !Array.isArray(p.conns)) throw new Error()
      p.customTypes ??= []
      p.buildings ??= []
      p.trayHeight ??= 3
      useStore.getState().commit(() => ensurePorts(p))
      useStore.getState().set({ selected: null })
      onClose()
      setTimeout(centerAll, 50)
    } catch { setErr('Ese archivo no es un proyecto válido.') }
  }
  return (
    <div className="modal" onClick={onClose}>
      <div className="box" onClick={(e) => e.stopPropagation()}>
        <h2>Abrir proyecto</h2>
        <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0]?.text().then(load)} />
        <p className="hint">O pega aquí el JSON:</p>
        <textarea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder='{"version":1, ...}' />
        {err && <p className="warnbox">{err}</p>}
        <div className="row">
          <button className="pri" onClick={() => load(txt)} disabled={!txt.trim()}>Cargar</button>
          <button onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
  )
}

