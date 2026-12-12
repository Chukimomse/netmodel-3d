import type { CableKind, DeviceType, Kind } from './types'

const RU = 0.04445
const rackH = (u: number) => +(u * RU + 0.12).toFixed(3)

/** Categorías de la librería, en el orden en que se muestran. */
export const CATEGORIES = ['Racks y gabinetes', 'Accesorios de rack', 'Switches', 'Routers', 'Servidores', 'Bandejas', 'Energía (UPS)', 'Wi‑Fi', 'Videovigilancia', 'Enlaces', 'Oficina / hogar'] as const

export const CATALOG: DeviceType[] = [
  // Racks
  { id: 'rack42', cat: 'Racks y gabinetes', name: 'Rack de piso 42U', wallMount: true, kind: 'rack', w: 0.6, h: 2.0, d: 1.0, color: '#1f2937', mountY: 0 },
  { id: 'rack24', cat: 'Racks y gabinetes', name: 'Rack de piso 24U', wallMount: true, kind: 'rack', w: 0.6, h: rackH(24), d: 0.8, color: '#1f2937', mountY: 0 },
  { id: 'rack12', cat: 'Racks y gabinetes', name: 'Gabinete mural 12U', wallMount: true, kind: 'rack', w: 0.6, h: 0.64, d: 0.45, color: '#334155', mountY: 1.4 },
  { id: 'rack6', cat: 'Racks y gabinetes', name: 'Gabinete mural 6U', wallMount: true, kind: 'rack', w: 0.6, h: rackH(6), d: 0.45, color: '#334155', mountY: 1.6 },
  // Switches
  { id: 'sw8r', cat: 'Switches', name: 'Switch 8 puertos', kind: 'switch', w: 0.44, h: RU, d: 0.2, color: '#2b3340', mountY: 1.0, ports: 8, sfp: 2, rackable: true },
  { id: 'sw16', cat: 'Switches', name: 'Switch 16 puertos', kind: 'switch', w: 0.44, h: RU, d: 0.25, color: '#2b3340', mountY: 1.0, ports: 16, sfp: 2, rackable: true },
  { id: 'sw24', cat: 'Switches', name: 'Switch 24 puertos PoE', kind: 'switch', w: 0.44, h: RU, d: 0.3, color: '#2b3340', mountY: 1.0, ports: 24, sfp: 4, rackable: true },
  { id: 'sw48', cat: 'Switches', name: 'Switch 48 puertos PoE', kind: 'switch', w: 0.44, h: RU, d: 0.35, color: '#2b3340', mountY: 1.0, ports: 48, sfp: 4, rackable: true },
  { id: 'sw8', cat: 'Switches', name: 'Switch 8p industrial (muro)', kind: 'switch', w: 0.16, h: 0.14, d: 0.11, color: '#3b4757', mountY: 1.5, ports: 8, sfp: 2, wallMount: true },
  // Routers
  { id: 'rt', cat: 'Routers', name: 'Router genérico (5 puertos)', kind: 'router', w: 0.44, h: RU, d: 0.25, color: '#1d4f91', mountY: 1.0, ports: 5, sfp: 1, rackable: true },
  { id: 'rt6', cat: 'Routers', name: 'Router 6 puertos', kind: 'router', w: 0.44, h: RU, d: 0.25, color: '#1d4f91', mountY: 1.0, ports: 6, sfp: 1, rackable: true },
  { id: 'rt8', cat: 'Routers', name: 'Router 8 puertos', kind: 'router', w: 0.44, h: RU, d: 0.28, color: '#1d4f91', mountY: 1.0, ports: 8, sfp: 2, rackable: true },
  // Accesorios de rack
  { id: 'pp24', cat: 'Accesorios de rack', name: 'Patch panel 24p Cat6', kind: 'patch', w: 0.44, h: RU, d: 0.1, color: '#14171c', mountY: 1.0, ports: 24, rackable: true },
  { id: 'pp48', cat: 'Accesorios de rack', name: 'Patch panel 48p Cat6 (2U)', kind: 'patch', w: 0.44, h: 2 * RU, d: 0.1, color: '#14171c', mountY: 1.0, ports: 48, rackable: true },
  { id: 'odf12', cat: 'Accesorios de rack', name: 'ODF fibra 12p', kind: 'patch', w: 0.44, h: RU, d: 0.25, color: '#52606f', mountY: 1.0, ports: 12, rackable: true },
  { id: 'org1', cat: 'Accesorios de rack', name: 'Organizador horizontal 1U', kind: 'organizer', w: 0.44, h: RU, d: 0.08, color: '#1c1f24', mountY: 1.0, rackable: true },
  { id: 'org2', cat: 'Accesorios de rack', name: 'Organizador horizontal 2U', kind: 'organizer', w: 0.44, h: 2 * RU, d: 0.1, color: '#1c1f24', mountY: 1.0, rackable: true },
  // Servidores
  { id: 'srv1', cat: 'Servidores', name: 'Servidor pequeño 1U', kind: 'server', w: 0.44, h: RU, d: 0.6, color: '#20252c', mountY: 1.0, ports: 2, rackable: true },
  { id: 'srv2', cat: 'Servidores', name: 'Servidor mediano 2U', kind: 'server', w: 0.44, h: 2 * RU, d: 0.7, color: '#20252c', mountY: 1.0, ports: 4, rackable: true },
  { id: 'srv4', cat: 'Servidores', name: 'Servidor grande 4U', kind: 'server', w: 0.44, h: 4 * RU, d: 0.75, color: '#20252c', mountY: 1.0, ports: 4, sfp: 2, rackable: true },
  { id: 'minipc', cat: 'Servidores', name: 'Mini PC', kind: 'minipc', w: 0.12, h: 0.04, d: 0.12, color: '#2a2f36', mountY: 0, ports: 1 },
  // Bandejas
  { id: 'shelf', cat: 'Bandejas', name: 'Bandeja 1U', kind: 'shelf', w: 0.48, h: RU, d: 0.55, color: '#2d333b', mountY: 1.0, rackable: true },
  { id: 'shelf2', cat: 'Bandejas', name: 'Bandeja 2U', kind: 'shelf', w: 0.48, h: 2 * RU, d: 0.55, color: '#2d333b', mountY: 1.0, rackable: true },
  { id: 'shelf3', cat: 'Bandejas', name: 'Bandeja 3U', kind: 'shelf', w: 0.48, h: 3 * RU, d: 0.6, color: '#2d333b', mountY: 1.0, rackable: true },
  // UPS
  { id: 'ups1', cat: 'Energía (UPS)', name: 'UPS de rack 1U', kind: 'ups', w: 0.44, h: RU, d: 0.4, color: '#18181b', mountY: 1.0, rackable: true },
  { id: 'ups2', cat: 'Energía (UPS)', name: 'UPS de rack 2U', kind: 'ups', w: 0.44, h: 2 * RU, d: 0.5, color: '#18181b', mountY: 1.0, rackable: true },
  { id: 'upst', cat: 'Energía (UPS)', name: 'UPS torre', kind: 'ups', w: 0.17, h: 0.38, d: 0.45, color: '#18181b', mountY: 0 },
  // Wi‑Fi
  { id: 'ap', cat: 'Wi‑Fi', name: 'Access point de techo', kind: 'ap', w: 0.2, h: 0.04, d: 0.2, color: '#f1f5f9', mountY: 2.8, coverage: 15 },
  { id: 'apout', cat: 'Wi‑Fi', name: 'Access point exterior', kind: 'ap', w: 0.26, h: 0.07, d: 0.26, color: '#e2e8f0', mountY: 4, coverage: 30 },
  // Videovigilancia
  { id: 'cam', cat: 'Videovigilancia', name: 'Cámara IP bullet', wallMount: true, kind: 'camera', w: 0.08, h: 0.08, d: 0.2, color: '#e5e7eb', mountY: 3, fov: 90, range: 20 },
  { id: 'camdome', cat: 'Videovigilancia', name: 'Cámara IP domo', wallMount: true, kind: 'camera', shape: 'dome', w: 0.12, h: 0.09, d: 0.12, color: '#f1f5f9', mountY: 2.9, fov: 105, range: 12 },
  { id: 'nvr8', cat: 'Videovigilancia', name: 'Grabador NVR 8 canales', kind: 'nvr', w: 0.38, h: RU, d: 0.3, color: '#111827', mountY: 1.0, ports: 9, rackable: true },
  // Enlaces
  { id: 'ptp', cat: 'Enlaces', name: 'Antena radioenlace 5 GHz', wallMount: true, kind: 'ptp', w: 0.4, h: 0.4, d: 0.12, color: '#f8fafc', mountY: 4 },
  // Oficina
  { id: 'desk', cat: 'Oficina / hogar', name: 'Escritorio con PC', kind: 'desk', w: 1.4, h: 0.75, d: 0.7, color: '#b08a5a', mountY: 0, ports: 1 },
  { id: 'desk0', cat: 'Oficina / hogar', name: 'Escritorio', kind: 'desk', shape: 'plain', w: 1.2, h: 0.75, d: 0.6, color: '#b08a5a', mountY: 0 },
  { id: 'mon', cat: 'Oficina / hogar', name: 'Monitor', kind: 'monitor', w: 0.6, h: 0.5, d: 0.2, color: '#18181b', mountY: 0.75 },
]

export const KIND_LABEL: Record<Kind, string> = {
  switch: 'Switch', router: 'Router', ap: 'Access point', camera: 'Cámara', rack: 'Rack',
  patch: 'Patch panel / ODF', ptp: 'Radioenlace', shelf: 'Bandeja', desk: 'Mobiliario', ups: 'UPS', nvr: 'Grabador NVR', monitor: 'Monitor', server: 'Servidor', minipc: 'Mini PC', organizer: 'Organizador de cables', light: 'Luz', custom: 'Otro',
}

export const KIND_ABBR: Record<Kind, string> = {
  switch: 'SW', router: 'RT', ap: 'AP', camera: 'CAM', rack: 'RACK', patch: 'PP', ptp: 'PtP', shelf: 'BJ', desk: 'PC', ups: 'UPS', nvr: 'NVR', monitor: 'MON', server: 'SRV', minipc: 'PC', organizer: 'ORG', light: 'LUZ', custom: 'EQ',
}

export const KIND_COLOR: Record<Kind, string> = {
  switch: '#3b82f6', router: '#6366f1', ap: '#10b981', camera: '#ef4444', rack: '#64748b',
  patch: '#a3a3a3', ptp: '#d946ef', shelf: '#475569', desk: '#a16207', ups: '#ca8a04', nvr: '#be123c', monitor: '#52525b', server: '#0ea5e9', minipc: '#14b8a6', organizer: '#475569', light: '#fde68a', custom: '#f59e0b',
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
