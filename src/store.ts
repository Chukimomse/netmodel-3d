import { create } from 'zustand'
import { sampleProject } from './sample'
import { ensurePorts } from './actions'
import type { CableKind, Project, Route, Tool, Vec2 } from './types'
import type { Snap } from './geometry'

const LS = 'netmodel.project.v1'

function initial(): Project {
  try {
    const s = localStorage.getItem(LS)
    if (s) {
      const p = JSON.parse(s)
      if (p && p.version === 1 && Array.isArray(p.devices)) return ensurePorts(p)
    }
  } catch { /* sin almacenamiento */ }
  return ensurePorts(sampleProject())
}

export interface Show { labels: boolean; coverage: boolean; pulse: boolean; rays: boolean; cones: boolean; glass: boolean; cables: boolean; floor: boolean; ceiling: boolean }

interface State {
  project: Project
  past: Project[]
  future: Project[]
  tool: Tool
  view: '2d' | '3d'
  selected: string | null
  cable: CableKind
  route: Route
  show: Show
  pendingFrom: string | null
  wallStart: Vec2 | null
  hover: Vec2 | null
  dragging: string | null
  rotating: string | null
  dragEnd: { id: string; end: 'a' | 'b'; at: Vec2 } | null
  snapStep: number
  wallHeight: number
  snapInfo: Snap | null
  manualPorts: boolean
  portPick: string | null
  pendingPort: number | undefined
  pendingAuto: boolean
  focus: { target: [number, number, number]; radius: number; n: number; dir?: [number, number, number] } | null
  openRack: string | null
  wallBlock: boolean
  drawKind: 'muro' | 'piso' | 'techo'
  notice: { msg: string; n: number } | null
  lightDrag: string | null
  level: number
  floorPts: Vec2[]
  set: (p: Partial<State>) => void
  commit: (fn: (p: Project) => Project, record?: boolean) => void
  undo: () => void
  redo: () => void
  toggle: (k: keyof Show) => void
}

export const useStore = create<State>((set) => ({
  project: initial(),
  past: [],
  future: [],
  tool: { t: 'select' },
  view: '3d',
  selected: null,
  cable: 'cat6',
  route: 'bandeja',
  show: { labels: true, coverage: true, pulse: true, rays: false, cones: true, glass: false, cables: true, floor: true, ceiling: false },
  pendingFrom: null,
  wallStart: null,
  hover: null,
  dragging: null,
  rotating: null,
  dragEnd: null,
  snapStep: 0.5,
  wallHeight: 3,
  snapInfo: null,
  manualPorts: false,
  portPick: null,
  pendingPort: undefined,
  pendingAuto: true,
  focus: null,
  openRack: null,
  wallBlock: false,
  drawKind: 'muro',
  notice: null,
  lightDrag: null,
  level: 0,
  floorPts: [],
  set: (p) => set(p),
  commit: (fn, record = true) =>
    set((s) => ({
      project: fn(s.project),
      past: record ? [...s.past.slice(-80), s.project] : s.past,
      future: record ? [] : s.future,
    })),
  undo: () =>
    set((s) => (s.past.length ? { project: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.project, ...s.future], selected: null } : {})),
  redo: () =>
    set((s) => (s.future.length ? { project: s.future[0], future: s.future.slice(1), past: [...s.past, s.project], selected: null } : {})),
  toggle: (k) => set((s) => ({ show: { ...s.show, [k]: !s.show[k] } })),
}))

let timer: number | undefined
useStore.subscribe((s, prev) => {
  if (s.project === prev.project) return
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    try { localStorage.setItem(LS, JSON.stringify(s.project)) } catch { /* lleno o bloqueado */ }
  }, 400)
})

;(window as unknown as { __store: typeof useStore }).__store = useStore
