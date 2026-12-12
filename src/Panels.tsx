import { useEffect, useRef, useState } from 'react'
import { patchDevice, removeSelected } from './actions'
import { CABLES, KIND_ABBR, KIND_COLOR, KIND_LABEL } from './catalog'
import { allTypes, anchor, connLength, deg, deviceById, fmtM, placement, rad, typeOf, uid, wallLen, wallsCrossed } from './geometry'
import { sampleProject } from './sample'
import { useStore } from './store'
import { shrinkImage } from './textures'
import type { Building, CableKind, Device, DeviceType, Kind, Project, Route, Wall } from './types'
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

export function TopBar({ onSave, onOpen, onMap }: { onSave: () => void; onOpen: () => void; onMap: () => void }) {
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
        <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl+Z)">↶</button>
        <button onClick={redo} disabled={!canRedo} title="Rehacer (Ctrl+Y)">↷</button>
      </div>
      <div className="grp wrap">
        {T('labels', 'Etiquetas')}{T('cables', 'Cables')}{T('coverage', 'Cobertura Wi‑Fi')}{show.coverage && T('pulse', 'Pulso')}{show.coverage && T('rays', 'Rayos')}{T('cones', 'Visión cámaras')}{T('glass', 'Muros translúcidos')}
      </div>
      <div className="grp end">
        <button onClick={onMap}>Seleccionar lugar del mapa</button>
        <button onClick={() => { commit(() => ({ ...sampleProject(), walls: [], devices: [], conns: [], name: 'Proyecto nuevo', customTypes: useStore.getState().project.customTypes })); set({ selected: null }) }}>Nuevo</button>
        <button onClick={() => { commit(() => sampleProject()); set({ selected: null }) }}>Ejemplo</button>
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
        {tb('wall', 'Dibujar muro', 'W')}
        {tb('connect', 'Conectar equipos', 'C')}
      </div>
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
          <p className="hint">{CABLES[cable].note}</p>
        </div>
      )}
      <h3>Equipos</h3>
      <div className="lib">
        {allTypes(project).map((t) => (
          <button key={t.id} className={'item' + (tool.t === 'place' && tool.typeId === t.id ? ' on' : '')}
            onClick={() => set({ tool: { t: 'place', typeId: t.id }, wallStart: null, pendingFrom: null })} title={`${t.w * 100}×${t.h * 100}×${t.d * 100} cm`}>
            {t.image ? <img src={t.image} alt="" /> : <b style={{ background: KIND_COLOR[t.kind] }}>{KIND_ABBR[t.kind]}</b>}
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      <CustomDevice />
    </aside>
  )
}

function CustomDevice() {
  const [open, setOpen] = useState(false)
  const [img, setImg] = useState<{ url: string; ratio: number } | null>(null)
  const [f, setF] = useState({ name: '', kind: 'ap' as Kind, w: 20, h: 4, d: 20, color: '#e5e7eb', ports: 0, rackable: false })
  const fileRef = useRef<HTMLInputElement>(null)
  const onImage = async (file: Blob) => {
    const r = await shrinkImage(file)
    setImg(r)
    setOpen(true)
    setF((x) => ({ ...x, h: Math.round(x.w * r.ratio * 10) / 10 }))
  }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const it = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
      const file = it?.getAsFile()
      if (file) { e.preventDefault(); onImage(file) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])
  const add = () => {
    const t: DeviceType = {
      id: 'u_' + uid(), name: f.name || 'Equipo propio', kind: f.kind, w: f.w / 100, h: f.h / 100, d: f.d / 100,
      color: f.color, mountY: f.kind === 'ap' ? 2.8 : f.kind === 'camera' ? 3 : f.kind === 'rack' ? 0 : 1,
      ports: f.ports || undefined, rackable: f.rackable, image: img?.url,
      coverage: f.kind === 'ap' ? 15 : undefined, fov: f.kind === 'camera' ? 90 : undefined, range: f.kind === 'camera' ? 20 : undefined,
    }
    useStore.getState().commit((p) => ({ ...p, customTypes: [...p.customTypes, t] }))
    useStore.getState().set({ tool: { t: 'place', typeId: t.id } })
    setOpen(false); setImg(null); setF((x) => ({ ...x, name: '' }))
  }
  return (
    <div className={'custom' + (open ? ' open' : '')}>
      <button className="addbtn" onClick={() => setOpen(!open)}>{open ? 'Cerrar' : '+ Crear equipo propio con foto'}</button>
      {open && (
        <div className="cform">
          <div className="drop" onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) onImage(file) }}>
            {img ? <img src={img.url} alt="Foto de referencia" /> : <span>Arrastra, elige o pega (Ctrl+V) una foto del frente del equipo</span>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && onImage(e.target.files[0])} />
          <label className="fld"><span>Nombre</span><input value={f.name} placeholder="TP-Link EAP650" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="fld"><span>Tipo</span>
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Kind, rackable: ['switch', 'router', 'patch'].includes(e.target.value) })}>
              {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <div className="row3">
            <NumField label="Ancho" unit="cm" value={f.w} step={1} onChange={(w) => setF({ ...f, w, h: img ? Math.round(w * img.ratio * 10) / 10 : f.h })} />
            <NumField label="Alto" unit="cm" value={f.h} step={0.5} onChange={(h) => setF({ ...f, h })} />
            <NumField label="Fondo" unit="cm" value={f.d} step={1} onChange={(d) => setF({ ...f, d })} />
          </div>
          {img && <p className="hint">El alto se calcula con la proporción de la foto: así la imagen no se deforma en la cara frontal.</p>}
          <div className="row3">
            <label className="fld"><span>Color</span><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
            <NumField label="Puertos" value={f.ports} step={1} onChange={(ports) => setF({ ...f, ports })} />
            <label className="fld chk"><input type="checkbox" checked={f.rackable} onChange={(e) => setF({ ...f, rackable: e.target.checked })} /><span>Va en rack</span></label>
          </div>
          <button className="pri" onClick={add}>Agregar a la librería</button>
        </div>
      )}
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
  return (
    <aside className="right">
      <h3>Propiedades</h3>
      {dev ? <DeviceProps d={dev} p={project} /> : wall ? <WallProps w={wall} /> : conn ? <ConnProps id={conn.id} p={project} /> : bld ? <BuildingProps b={bld} /> : (
        <div className="empty">
          <p>Selecciona un muro, equipo o cable para editarlo.</p>
          <NumField label="Altura de bandeja" unit="m" value={project.trayHeight} onChange={(v) => useStore.getState().commit((p) => ({ ...p, trayHeight: v }))} />
          <p className="hint">Los cables "por bandeja" suben a esta altura, recorren en L y bajan al equipo. Se suma 10% de holgura.</p>
          <GroundProps />
        </div>
      )}
      <Summary p={project} />
    </aside>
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
            <select value={d.rackId ?? ''} onChange={(e) => up(e.target.value ? { rackId: e.target.value, u: d.u ?? 20 } : { rackId: undefined, u: undefined, pos: pl.pos })}>
              <option value="">Libre</option>
              {racks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          {d.rackId && <NumField label="Posición U" value={d.u ?? 1} step={1} onChange={(u) => up({ u: Math.max(1, Math.round(u)) })} />}
        </div>
      )}
      {!d.rackId && (
        <>
          <div className="row3">
            <NumField label="X" unit="m" value={d.pos[0]} onChange={(v) => up({ pos: [v, d.pos[1], d.pos[2]] })} />
            <NumField label="Altura" unit="m" value={d.pos[1]} onChange={(v) => up({ pos: [d.pos[0], v, d.pos[2]] })} />
            <NumField label="Z" unit="m" value={d.pos[2]} onChange={(v) => up({ pos: [d.pos[0], d.pos[1], v] })} />
          </div>
          <NumField label="Rotación" unit="°" step={15} value={deg(d.rotY)} onChange={(v) => up({ rotY: rad(v) })} />
        </>
      )}
      {t.kind === 'ap' && (
        <>
          <label className="fld chk"><input type="checkbox" checked={d.showCoverage !== false} onChange={(e) => up({ showCoverage: e.target.checked })} /><span>Mostrar cobertura de este AP</span></label>
          <NumField label="Radio de cobertura (señal −75 dBm sin muros)" unit="m" value={d.coverage ?? t.coverage ?? 15} step={1} onChange={(v) => up({ coverage: v })} />
        </>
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
      <div className="row2">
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

function ConnProps({ id, p }: { id: string; p: Project }) {
  const c = p.conns.find((x) => x.id === id)!
  const A = deviceById(p, c.from), B = deviceById(p, c.to)
  const spec = CABLES[c.cable]
  const L = connLength(p, c)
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
      <div className={'big' + (L > spec.max ? ' warn' : '')}>{fmtM(L)}<small>{c.cable === 'radio' ? 'distancia del enlace' : 'cable con 10% de holgura'}</small></div>
      <p className="hint">{spec.note}</p>
      {L > spec.max && <p className="warnbox">Supera el máximo recomendado de {fmtM(spec.max)} para {spec.name}. Usa fibra o agrega un switch intermedio.</p>}
      {nlos > 0 && <p className="warnbox">El enlace cruza {nlos} muro(s): no hay línea de vista. Sube las antenas o cambia su ubicación.</p>}
      <button className="danger" onClick={removeSelected}>Eliminar conexión</button>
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
      <h3>Fondo del mapa</h3>
      {g ? (
        <>
          <p className="meta">{g.source ?? 'Imagen'} · {g.w.toFixed(0)} × {g.d.toFixed(0)} m{g.lat !== undefined ? ` · ${g.lat.toFixed(5)}, ${g.lon!.toFixed(5)}` : ''}</p>
          <label className="fld"><span>Opacidad</span>
            <input type="range" min={0.2} max={1} step={0.05} value={g.opacity ?? 1} onChange={(e) => s.commit((p) => ({ ...p, ground: { ...p.ground!, opacity: +e.target.value } }), false)} />
          </label>
          <button onClick={() => s.commit((p) => ({ ...p, ground: undefined }))}>Quitar fondo</button>
        </>
      ) : <p className="hint">Usa "Seleccionar lugar del mapa" o sube una imagen (plano o captura) indicando su ancho real.</p>}
      {nb > 0 && <button onClick={() => s.commit((p) => ({ ...p, buildings: [] }))}>Quitar {nb} edificios</button>}
      <div className="row2">
        <NumField label="Ancho real de la imagen" unit="m" value={w} step={1} onChange={setW} />
        <button onClick={() => ref.current?.click()} style={{ alignSelf: 'end' }}>Subir imagen de plano</button>
      </div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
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
      useStore.getState().commit(() => p)
      useStore.getState().set({ selected: null })
      onClose()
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

