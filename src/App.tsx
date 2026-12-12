import { useEffect, useState } from 'react'
import { removeSelected } from './actions'
import { OpenModal, LeftPanel, RightPanel, SaveModal, TopBar } from './Panels'
import Scene from './Scene'
import { useStore } from './store'

const HINT: Record<string, string> = {
  select: 'Clic para seleccionar · arrastra un equipo para moverlo · Supr para borrar',
  wall: 'Clic para empezar y clic para cada esquina · Shift = recto · Esc para terminar',
  connect: 'Clic en el equipo de origen y luego en el de destino',
  place: 'Clic en el plano para colocar · si es de rack, clic sobre un rack para montarlo · Esc para terminar',
}

export default function App() {
  const [modal, setModal] = useState<'save' | 'open' | null>(null)
  const tool = useStore((s) => s.tool.t)
  const hover = useStore((s) => s.hover)
  const view = useStore((s) => s.view)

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
      else if (e.key === '2') s.set({ view: '2d' })
      else if (e.key === '3') s.set({ view: '3d' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <TopBar onSave={() => setModal('save')} onOpen={() => setModal('open')} />
      <LeftPanel />
      <main className={'stage tool-' + tool}>
        <Scene />
        <div className="status">
          <span>{HINT[tool]}</span>
          <span>{view === '2d' ? 'Arrastra para desplazar · rueda para zoom' : 'Arrastra para girar · clic derecho para desplazar · rueda para zoom'}</span>
          {hover && <span className="xy">X {hover[0].toFixed(2)} · Z {hover[1].toFixed(2)} m</span>}
        </div>
      </main>
      <RightPanel />
      {modal === 'save' && <SaveModal onClose={() => setModal(null)} />}
      {modal === 'open' && <OpenModal onClose={() => setModal(null)} />}
    </div>
  )
}
