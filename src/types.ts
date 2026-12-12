export type Vec3 = [number, number, number]
export type Vec2 = [number, number]

export type Kind = 'switch' | 'router' | 'ap' | 'camera' | 'rack' | 'patch' | 'ptp' | 'shelf' | 'desk' | 'ups' | 'nvr' | 'monitor' | 'server' | 'minipc' | 'organizer' | 'light' | 'custom'

/** Un modelo de equipo (del catálogo o creado por el usuario). Medidas en metros. */
export interface DeviceType {
  id: string
  name: string
  kind: Kind
  /** Categoría en la librería. */
  cat?: string
  /** Variante de forma (cámara domo, escritorio sin PC…). */
  shape?: 'dome' | 'plain'
  w: number
  h: number
  d: number
  color: string
  mountY: number
  ports?: number
  /** Puertos SFP (fibra) además de los RJ45. */
  sfp?: number
  rackable?: boolean
  /** Se pega a la pared al acercarlo (rack, gabinete, cámara, antena…). */
  wallMount?: boolean
  /** No se muestra en la librería (se mantiene para proyectos antiguos). */
  hidden?: boolean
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
  /** Montaje en rack: sobre bandeja (por defecto) o atornillado a los rieles. */
  mount?: 'bandeja' | 'tornillos'
  /** false = ocultar la cobertura Wi‑Fi (AP) o la zona de visión (cámara) */
  showCoverage?: boolean
}

export interface Wall {
  id: string
  a: Vec2
  b: Vec2
  height: number
  thickness: number
  /** Atenuación Wi‑Fi al atravesar el muro, en dB (por defecto 12, hormigón). */
  loss?: number
  /** Altura de la base del muro (nivel del piso donde está), en m. */
  base?: number
}

/** Luz de techo (se crea sola al activar el techo y se puede mover). */
export interface Light {
  id: string
  x: number
  z: number
  y: number
}

/** Losa de piso poligonal. y = altura de la cara superior. */
export interface Floor {
  id: string
  pts: Vec2[]
  y: number
  thickness: number
  /** Losa de techo (se apoya sobre los muros). */
  ceiling?: boolean
}

/** Imagen de fondo (satélite o plano) a escala real, centrada en el origen. */
export interface Ground {
  image: string
  w: number
  d: number
  lat?: number
  lon?: number
  opacity?: number
  source?: string
}

/** Volumen de edificio (p. ej. importado de OpenStreetMap). */
export interface Building {
  id: string
  pts: Vec2[]
  height: number
  name?: string
}

export type CableKind = 'cat6' | 'cat6a' | 'fibra_sm' | 'fibra_om3' | 'radio'
export type Route = 'bandeja' | 'recta'

export interface Conn {
  id: string
  from: string
  to: string
  cable: CableKind
  route: Route
  /** Índice del puerto usado en cada extremo. */
  fromPort?: number
  toPort?: number
}

export interface Project {
  version: 1
  name: string
  trayHeight: number
  walls: Wall[]
  devices: Device[]
  conns: Conn[]
  customTypes: DeviceType[]
  ground?: Ground
  buildings?: Building[]
  floors?: Floor[]
  lights?: Light[]
}

export type Tool =
  | { t: 'select' }
  | { t: 'wall' }
  | { t: 'connect' }
  | { t: 'place'; typeId: string }
