export type Vec3 = [number, number, number]
export type Vec2 = [number, number]

export type Kind = 'switch' | 'router' | 'ap' | 'camera' | 'rack' | 'patch' | 'ptp' | 'custom'

/** Un modelo de equipo (del catálogo o creado por el usuario). Medidas en metros. */
export interface DeviceType {
  id: string
  name: string
  kind: Kind
  w: number
  h: number
  d: number
  color: string
  mountY: number
  ports?: number
  rackable?: boolean
  coverage?: number
  fov?: number
  range?: number
  /** Foto de referencia (data URL) usada como textura de la cara frontal y superior. */
  image?: string
}

/** Un equipo colocado en el proyecto. pos = centro de la base. */
export interface Device {
  id: string
  typeId: string
  name: string
  pos: Vec3
  rotY: number
  tilt?: number
  coverage?: number
  fov?: number
  range?: number
  rackId?: string
  u?: number
}

export interface Wall {
  id: string
  a: Vec2
  b: Vec2
  height: number
  thickness: number
}

export type CableKind = 'cat6' | 'cat6a' | 'fibra_sm' | 'fibra_om3' | 'radio'
export type Route = 'bandeja' | 'recta'

export interface Conn {
  id: string
  from: string
  to: string
  cable: CableKind
  route: Route
}

export interface Project {
  version: 1
  name: string
  trayHeight: number
  walls: Wall[]
  devices: Device[]
  conns: Conn[]
  customTypes: DeviceType[]
}

export type Tool =
  | { t: 'select' }
  | { t: 'wall' }
  | { t: 'connect' }
  | { t: 'place'; typeId: string }
