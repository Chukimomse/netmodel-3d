import { useEffect, useState } from 'react'
import { centerAll, removeSelected, rotateSelected } from './actions'
import { OpenModal, LeftPanel, RightPanel, SaveModal, TopBar } from './Panels'
import Scene from './Scene'
import { Labels } from './Labels'
import MapPicker from './MapPicker'
import { bestRssi, listAps, quality } from './wifi'
import { useStore } from './store'

const HINT: Record<string, string> = {
  select: 'Clic para seleccionar · arrastra para mover (se pega a muros y racks) · R gira 90° · Supr borra',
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
      else if (e.key === 'Escape') {
        if (s.wallStart || s.pendingFrom) s.set({ wallStart: null, pendingFrom: null })
        else s.set({ tool: { t: 'select' }, selected: null })
      }
      else if (e.ctrlKey || e.metaKey || e.altKey) return
      else if (e.key === 'v') s.set({ tool: { t: 'select' }, wallStart: null, pendingFrom: null })
      else if (e.key === 'w') s.set({ tool: { t: 'wall' }, pendingFrom: null })
      else if (e.key === 'c') s.set({ tool: { t: 'connect' }, wallStart: null })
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
