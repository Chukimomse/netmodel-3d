import type { Project, Wall } from './types'

const box = (x1: number, z1: number, x2: number, z2: number, id: string): Wall[] => [
  { id: id + 'n', a: [x1, z1], b: [x2, z1], height: 3, thickness: 0.15 },
  { id: id + 'e', a: [x2, z1], b: [x2, z2], height: 3, thickness: 0.15 },
  { id: id + 's', a: [x2, z2], b: [x1, z2], height: 3, thickness: 0.15 },
  { id: id + 'w', a: [x1, z2], b: [x1, z1], height: 3, thickness: 0.15 },
]

/** Proyecto de ejemplo: sala de control + caseta remota unida por radioenlace. */
export function sampleProject(): Project {
  return {
    version: 1,
    name: 'Faena minera – sala de control',
    trayHeight: 3,
    walls: [
      ...box(-6, -4, 6, 4, 'sc'),
      { id: 'int1', a: [1, -4], b: [1, 1.5], height: 3, thickness: 0.12 },
      ...box(30, -3, 36, 3, 'cs'),
    ],
    devices: [
      { id: 'rack', typeId: 'rack42', name: 'Rack principal', pos: [-4.5, 0, -3.425], rotY: 0 },
      { id: 'sw1', typeId: 'sw24', name: 'Switch core', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 36 },
      { id: 'rt1', typeId: 'rt', name: 'Router borde', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 34, mount: 'tornillos' },
      { id: 'pp1', typeId: 'pp24', name: 'Patch panel A', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 38, mount: 'tornillos' },
      { id: 'org1', typeId: 'org1', name: 'Organizador 1', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 37, mount: 'tornillos' },
      { id: 'srv1', typeId: 'srv2', name: 'Servidor SCADA', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 28, mount: 'tornillos' },
      { id: 'ups1', typeId: 'ups2', name: 'UPS rack', pos: [0, 0, 0], rotY: 0, rackId: 'rack', u: 1, mount: 'tornillos' },
      { id: 'pc1', typeId: 'desk', name: 'Puesto operador', pos: [-2.5, 0, 2.9], rotY: Math.PI },
      { id: 'ap1', typeId: 'ap', name: 'AP Sala control', pos: [-2.5, 2.8, 0.5], rotY: 0 },
      { id: 'ap2', typeId: 'ap', name: 'AP Oficina', pos: [3.5, 2.8, -1], rotY: 0 },
      { id: 'cam1', typeId: 'cam', name: 'Cámara acceso', pos: [5.6, 2.8, 3.6], rotY: -2.36, tilt: 0.35 },
      { id: 'sw2', typeId: 'sw8', name: 'Switch oficina', pos: [5.87, 1.5, -3.2], rotY: -Math.PI / 2 },
      { id: 'ptpA', typeId: 'ptp', name: 'PtP Sala', pos: [5.9, 3.3, 0], rotY: Math.PI / 2 },
      { id: 'ptpB', typeId: 'ptp', name: 'PtP Caseta', pos: [30.1, 3.3, 0], rotY: -Math.PI / 2 },
      { id: 'sw3', typeId: 'sw8', name: 'Switch caseta', pos: [30.3, 1.5, 2.6], rotY: Math.PI / 2 },
      { id: 'cam2', typeId: 'cam', name: 'Cámara chancado', pos: [35.6, 3.5, 2.6], rotY: 0.6, tilt: 0.3 },
      { id: 'ap3', typeId: 'apout', name: 'AP patio', pos: [33, 4, -2.7], rotY: 0 },
    ],
    conns: [
      { id: 'c1', from: 'rt1', to: 'sw1', cable: 'cat6', route: 'bandeja' },
      { id: 'c13', from: 'pc1', to: 'pp1', cable: 'cat6', route: 'bandeja' },
      { id: 'c2', from: 'pp1', to: 'sw1', cable: 'cat6', route: 'bandeja' },
      { id: 'c12', from: 'sw1', to: 'srv1', cable: 'cat6', route: 'bandeja' },
      { id: 'c3', from: 'sw1', to: 'ap1', cable: 'cat6', route: 'bandeja' },
      { id: 'c4', from: 'sw1', to: 'ap2', cable: 'cat6', route: 'bandeja' },
      { id: 'c5', from: 'sw1', to: 'cam1', cable: 'cat6', route: 'bandeja' },
      { id: 'c6', from: 'sw1', to: 'sw2', cable: 'fibra_om3', route: 'bandeja' },
      { id: 'c7', from: 'sw1', to: 'ptpA', cable: 'cat6a', route: 'bandeja' },
      { id: 'c8', from: 'ptpA', to: 'ptpB', cable: 'radio', route: 'recta' },
      { id: 'c9', from: 'ptpB', to: 'sw3', cable: 'cat6', route: 'bandeja' },
      { id: 'c10', from: 'sw3', to: 'cam2', cable: 'cat6', route: 'bandeja' },
      { id: 'c11', from: 'sw3', to: 'ap3', cable: 'cat6', route: 'bandeja' },
    ],
    customTypes: [],
  }
}
