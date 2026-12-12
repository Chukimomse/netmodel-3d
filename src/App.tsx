import { useEffect, useState } from 'react'
import { centerAll, finishFloor, placeDevice, placeOnDevice, removeSelected, rotateSelected } from './actions'
import Joystick from './Joystick'
import { OpenModal, LeftPanel, RightPanel, SaveModal, TopBar } from './Panels'
import Scene from './Scene'
import { navApi, pickApi } from './Tools3D'
import { Labels } from './Labels'
import MapPicker from './MapPicker'
import { bestRssi, listAps, quality } from './wifi'
import { useStore } from './store'

const TOOL_NAME: Record<string, string> = { muro: 'Dibujando muro', piso: 'Dibujando piso', techo: 'Dibujando techo', connect: 'Conectando equipos', place: 'Colocando equipo' }

const HINT: Record<string, string> = {
  select: 'Clic selecciona · arrastra para mover · doble clic en el piso te lleva ahí · doble clic en un rack lo abre · R gira · Supr borra',
  wall: 'Clic para empezar y clic en cada esquina · los puntos caen en la cuadrícula · Shift = libre',
  connect: 'Clic en el equipo de origen y luego en el de destino · los puertos se asignan solos',
  place: 'Clic en el plano para colocar · si es de rack, clic sobre el rack a la altura deseada para montarlo ahí',
}

export default function App() {
  const [modal, setModal] = useState<'save' | 'open' | 'map' | null>(null)
  const tool = useStore((s) => s.tool.t)
  const hover = useStore((s) => s.hover)
  const view = useStore((s) => s.view)
  const dragging = useStore((s) => s.dragging)
  const coverage = useStore((s) => s.show.coverage)
  const wallBlock = useStore((s) => s.wallBlock && !!s.dragging)
  const project = useStore((s) => s.project)
  const drawKind = useStore((s) => s.drawKind)
  const notice = useStore((s) => s.notice)
  const connectTip = useStore((s) => {
    if (s.tool.t !== 'connect' || !s.pendingFrom) return ''
    const P = s.project.devices.find((v) => v.id === s.pendingFrom)
    if (!P) return ''
    if (!P.rackId) return 'el cable horizontal entra por detrás del patch panel (brilla)'
    return 'el latiguillo pasa por el organizador del rack (brilla)'
  })
  const [dropping, setDropping] = useState(false)
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => useStore.getState().set({ notice: null }), 4500)
    return () => clearTimeout(id)
  }, [notice])
  const sig = coverage && hover ? bestRssi(listAps(project), hover[0], hover[1], project.walls) : -Infinity

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const s = useStore.getState()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); s.redo() }
      else if (e.key === 'Delete' || e.key === 'Backspace') removeSelected()
      else if (e.key === 'Enter' && s.floorPts.length) finishFloor()
      else if (e.key === 'Escape') {
        // Esc siempre suelta la herramienta (y cancela lo que estaba a medio hacer)
        if (s.tool.t !== 'select' || s.wallStart || s.pendingFrom || s.floorPts.length || s.portPick) s.set({ tool: { t: 'select' }, wallStart: null, pendingFrom: null, pendingPort: undefined, floorPts: [], portPick: null, hover: null })
        else s.set({ selected: null, openRack: null })
      }
      else if (e.ctrlKey || e.metaKey || e.altKey) return
      else if (e.key === 'v') s.set({ tool: { t: 'select' }, wallStart: null, pendingFrom: null })
      else if (e.key === 'w') s.set({ tool: { t: 'wall' }, pendingFrom: null })
      else if (e.key === 'c') s.set({ tool: { t: 'connect' }, wallStart: null })
      else if (e.key === 'ArrowUp') { e.preventDefault(); navApi.pan(0, 1) }
      else if (e.key === 'ArrowDown') { e.preventDefault(); navApi.pan(0, -1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); navApi.pan(-1, 0) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); navApi.pan(1, 0) }
      else if (e.key.toLowerCase() === 'f') centerAll()
      else if (e.key.toLowerCase() === 'r') rotateSelected(e.shiftKey ? -90 : 90)
      else if (e.key === '2') s.set({ view: '2d' })
      else if (e.key === '3') s.set({ view: '3d' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <TopBar onSave={() => setModal('save')} onOpen={() => setModal('open')} onMap={() => setModal('map')} />
      <LeftPanel />
      <main className={'stage tool-' + tool + (dragging ? ' dragging' : '') + (dropping ? ' dropping' : '') + ' v' + view}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('text/netmodel-type')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!dropping) setDropping(true) } }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => {
          setDropping(false)
          const typeId = e.dataTransfer.getData('text/netmodel-type')
          if (!typeId) return
          e.preventDefault()
          // se detecta lo que hay bajo el cursor: si es un rack, el equipo se monta en él a esa altura
          const hit = pickApi.at(e.clientX, e.clientY)
          if (!hit) return
          if (hit.devId) placeOnDevice(typeId, hit.devId, hit.point)
          else placeDevice(typeId, hit.point.x, hit.point.z)
        }}>
        <Scene />
        <Labels />
        <div className="status">
          <span>{HINT[tool]}</span>
          <span>{view === '2d' ? 'Arrastra para desplazar · rueda para zoom' : 'Arrastra para girar · clic derecho para desplazar · rueda para zoom'}</span>
          {hover && <span className="xy">{sig > -90 ? `Wi‑Fi ${sig.toFixed(0)} dBm (${quality(sig)}) · ` : ''}X {hover[0].toFixed(2)} · Z {hover[1].toFixed(2)} m</span>}
        </div>
        {tool === 'select' && !dragging && <Joystick />}
        {tool !== 'select' && <div className="toolhint">{TOOL_NAME[tool === 'wall' ? drawKind : tool]}{connectTip ? ` · ${connectTip}` : ''} · <kbd>Esc</kbd> para soltar la herramienta</div>}
        {notice && <div className="notice" key={notice.n}>{notice.msg}</div>}
        {wallBlock && <div className="toast">El muro detuvo el equipo. Suelta y vuelve a arrastrar para atravesarlo.</div>}
        {coverage && (
          <div className="legend">
            <span>Señal Wi‑Fi</span>
            <i />
            <div><em>−45 dBm fuerte</em><em>−65</em><em>−85 débil</em></div>
          </div>
        )}
      </main>
      <RightPanel />
      {modal === 'save' && <SaveModal onClose={() => setModal(null)} />}
      {modal === 'open' && <OpenModal onClose={() => setModal(null)} />}
      {modal === 'map' && <MapPicker onClose={() => setModal(null)} />}
    </div>
  )
}
