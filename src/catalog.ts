import type { CableKind, DeviceType, Kind } from './types'

export const CATALOG: DeviceType[] = [
  { id: 'rack42', name: 'Rack 42U', wallMount: true, kind: 'rack', w: 0.6, h: 2.0, d: 1.0, color: '#1f2937', mountY: 0 },
  { id: 'rack12', name: 'Gabinete mural 12U', wallMount: true, kind: 'rack', w: 0.6, h: 0.64, d: 0.45, color: '#334155', mountY: 1.4 },
  { id: 'sw24', name: 'Switch 24p PoE', kind: 'switch', w: 0.44, h: 0.044, d: 0.3, color: '#2b3340', mountY: 1.0, ports: 24, sfp: 4, rackable: true },
  { id: 'sw8', name: 'Switch 8p industrial (muro)', kind: 'switch', w: 0.16, h: 0.14, d: 0.11, color: '#3b4757', mountY: 1.5, ports: 8, sfp: 2, wallMount: true },
  { id: 'rt', name: 'Router', kind: 'router', w: 0.44, h: 0.044, d: 0.25, color: '#1d4f91', mountY: 1.0, ports: 5, sfp: 1, rackable: true },
  { id: 'pp24', name: 'Patch panel 24p', kind: 'patch', w: 0.48, h: 0.044, d: 0.1, color: '#14171c', mountY: 1.0, ports: 24, rackable: true, hidden: true },
  { id: 'odf12', name: 'ODF fibra 12p', kind: 'patch', w: 0.48, h: 0.044, d: 0.25, color: '#52606f', mountY: 1.0, ports: 12, rackable: true, hidden: true },
  { id: 'shelf', name: 'Bandeja de rack 1U', kind: 'shelf', w: 0.48, h: 0.044, d: 0.55, color: '#2d333b', mountY: 1.0, rackable: true },
  { id: 'desk', name: 'Escritorio con PC', kind: 'desk', w: 1.4, h: 0.75, d: 0.7, color: '#b08a5a', mountY: 0, ports: 1 },
  { id: 'ap', name: 'Access point techo', kind: 'ap', w: 0.2, h: 0.04, d: 0.2, color: '#f1f5f9', mountY: 2.8, coverage: 15 },
  { id: 'apout', name: 'Access point exterior', kind: 'ap', w: 0.26, h: 0.07, d: 0.26, color: '#e2e8f0', mountY: 4, coverage: 30 },
  { id: 'cam', name: 'Cámara IP bullet', wallMount: true, kind: 'camera', w: 0.08, h: 0.08, d: 0.2, color: '#e5e7eb', mountY: 3, fov: 90, range: 20 },
  { id: 'ptp', name: 'Antena radioenlace 5 GHz', wallMount: true, kind: 'ptp', w: 0.4, h: 0.4, d: 0.12, color: '#f8fafc', mountY: 4 },
]

export const KIND_LABEL: Record<Kind, string> = {
  switch: 'Switch', router: 'Router', ap: 'Access point', camera: 'Cámara', rack: 'Rack',
  patch: 'Patch panel / ODF', ptp: 'Radioenlace', shelf: 'Bandeja', desk: 'Mobiliario', custom: 'Otro',
}

export const KIND_ABBR: Record<Kind, string> = {
  switch: 'SW', router: 'RT', ap: 'AP', camera: 'CAM', rack: 'RACK', patch: 'PP', ptp: 'PtP', shelf: 'BJ', desk: 'PC', custom: 'EQ',
}

export const KIND_COLOR: Record<Kind, string> = {
  switch: '#3b82f6', router: '#6366f1', ap: '#10b981', camera: '#ef4444', rack: '#64748b',
  patch: '#a3a3a3', ptp: '#d946ef', shelf: '#475569', desk: '#a16207', custom: '#f59e0b',
}

export interface CableSpec { name: string; color: string; max: number; dashed?: boolean; note: string }

export const CABLES: Record<CableKind, CableSpec> = {
  cat6: { name: 'UTP Cat6', color: '#3b82f6', max: 90, note: 'Cobre: máximo 90 m de enlace permanente (100 m de canal con patch cords). 1 Gb/s, 10 Gb/s solo hasta ~55 m.' },
  cat6a: { name: 'UTP Cat6A', color: '#22c55e', max: 90, note: 'Cobre: máximo 90 m de enlace permanente. 10 Gb/s en toda la distancia, mejor para PoE de alta potencia.' },
  fibra_om3: { name: 'Fibra multimodo OM3', color: '#22d3ee', max: 300, note: 'Multimodo: 10 Gb/s hasta ~300 m. Ideal dentro de edificios y salas.' },
  fibra_sm: { name: 'Fibra monomodo OS2', color: '#facc15', max: 10000, note: 'Monomodo: 10 Gb/s hasta ~10 km (más con ópticas especiales). Para troncales entre áreas de la faena.' },
  radio: { name: 'Radioenlace 5 GHz', color: '#e879f9', max: 15000, dashed: true, note: 'Inalámbrico punto a punto: requiere línea de vista y al menos 60% de la primera zona de Fresnel despejada.' },
}

/** Altura de 1U en metros. */
export const U = 0.04445
