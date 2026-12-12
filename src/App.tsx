import { useEffect, useState } from 'react'
import { centerAll, finishFloor, removeSelected, rotateSelected } from './actions'
import { OpenModal, LeftPanel, RightPanel, SaveModal, TopBar } from './Panels'
import Scene from './Scene'
import { navApi } from './Tools3D'
import { Labels } from './Labels'
import MapPicker from './MapPicker'
import { bestRssi, listAps, quality } from './wifi'
import { useStore } from './store'

const HINT: Record<string, string> = {
  select: 'Clic selecciona · arrastra para mover · doble clic en el piso te lleva ahí · doble clic en un rack lo abre · R gira · Supr borra',
  wall: 'Clic para empezar y clic en cada esquina · se pega a extremos y muros · Shift = libre · Esc termina',
  connect: 'Clic en el equipo de origen y luego en el de destino · los puertos se asignan solos',
  place: 'Clic en el plano para colocar · si es de rack, clic sobre un rack para montarlo · Esc para terminar',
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
        if (s.wallStart || s.pendingFrom || s.floorPts.length || s.portPick) s.set({ wallStart: null, pendingFrom: null, floorPts: [], portPick: null })
        else s.set({ tool: { t: 'select' }, selected: null })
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
      <main className={'stage tool-' + tool + (dragging ? ' dragging' : '') + ' v' + view}>
        <Scene />
        <Labels />
        <div className="status">
          <span>{HINT[tool]}</span>
          <span>{view === '2d' ? 'Arrastra para desplazar · rueda para zoom' : 'Arrastra para girar · clic derecho para desplazar · rueda para zoom'}</span>
          {hover && <span className="xy">{sig > -90 ? `Wi‑Fi ${sig.toFixed(0)} dBm (${quality(sig)}) · ` : ''}X {hover[0].toFixed(2)} · Z {hover[1].toFixed(2)} m</span>}
        </div>
        <div className="navpad" aria-label="Navegación">
          <button onClick={() => navApi.orbit(0.35)} title="Girar a la izquierda">⟲</button>
          <button onClick={() => navApi.pan(0, 1)} title="Avanzar (↑)">▲</button>
          <button onClick={() => navApi.orbit(-0.35)} title="Girar a la derecha">⟳</button>
          <button onClick={() => navApi.pan(-1, 0)} title="Izquierda (←)">◀</button>
          <button onClick={centerAll} title="Centrar (F)">◎</button>
          <button onClick={() => navApi.pan(1, 0)} title="Derecha (→)">▶</button>
          <button onClick={() => navApi.zoom(1.35)} title="Alejar">－</button>
          <button onClick={() => navApi.pan(0, -1)} title="Retroceder (↓)">▼</button>
          <button onClick={() => navApi.zoom(0.74)} title="Acercar">＋</button>
        </div>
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
