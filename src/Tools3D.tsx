import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { dragTo, grab, startDragEnd, startRotate } from './actions'
import { placement, segHit, typeOf, viewScale } from './geometry'
import { useStore } from './store'
import type { Device, DeviceType, Vec2, Vec3 } from './types'

/* ---------------- Cuadrícula adaptable (sin parpadeo) ---------------- */

const gridVert = `varying vec3 wp; void main(){ vec4 w = modelMatrix * vec4(position,1.0); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const gridFrag = `uniform float cell; uniform float fadeDist; uniform vec3 cMinor; uniform vec3 cMajor; varying vec3 wp;
float grid(vec2 p, float s){ vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }
void main(){
  float px = cell / max(length(fwidth(wp.xz)), 1e-5);
  float minor = grid(wp.xz, cell) * smoothstep(6.0, 16.0, px) * 0.7;
  float major = grid(wp.xz, cell * 5.0) * 0.9;
  float a = max(minor, major);
  if (fadeDist > 0.0) a *= 1.0 - smoothstep(fadeDist * 0.5, fadeDist, distance(cameraPosition.xz, wp.xz));
  if (a < 0.02) discard;
  gl_FragColor = vec4(major >= minor ? cMajor : cMinor, a);
}`
const STEPS = [0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250]

/** Elige el tamaño de celda según el zoom para que las líneas nunca queden a menos de ~14 px. */
export function AdaptiveGrid({ visible }: { visible: boolean }) {
  const { camera, size, controls } = useThree()
  const level = useStore((s) => s.level)
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: gridVert, fragmentShader: gridFrag, transparent: true, depthWrite: false,
    uniforms: { cell: { value: 1 }, fadeDist: { value: 0 }, cMinor: { value: new THREE.Color('#3a4a60') }, cMajor: { value: new THREE.Color('#5d6f8c') } },
    extensions: { derivatives: true } as never,
  }), [])
  useFrame(() => {
    let ppm: number
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      ppm = (camera as THREE.OrthographicCamera).zoom
      mat.uniforms.fadeDist.value = 0
    } else {
      const target = (controls as unknown as { target?: THREE.Vector3 })?.target ?? new THREE.Vector3()
      const dist = camera.position.distanceTo(target)
      ppm = size.height / (2 * dist * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360))
      mat.uniforms.fadeDist.value = Math.max(80, dist * 4)
    }
    viewScale.pxPerM = ppm
    const st = useStore.getState()
    let cell = STEPS.find((s) => s * ppm >= 14) ?? 250
    // al dibujar, la cuadrícula muestra el paso del imán para que los puntos caigan sobre sus líneas
    if (st.tool.t === 'wall' && st.snapStep * ppm >= 8) cell = st.snapStep
    mat.uniforms.cell.value = cell
  })
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={level + 0.012} material={mat} visible={visible} raycast={() => null} renderOrder={-1}>
      <planeGeometry args={[6000, 6000]} />
    </mesh>
  )
}

/* ---------------- Manija de rotación ---------------- */

/** Anillo con una perilla sobre el equipo seleccionado: arrastra la perilla para girarlo (paso 15°, Shift = libre). */
export function RotateGizmo() {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selected)
  const tool = useStore((s) => s.tool.t)
  const rotating = useStore((s) => s.rotating)
  const view = useStore((s) => s.view)
  const g = useRef<THREE.Group>(null)
  const d = project.devices.find((v) => v.id === selected)
  const { camera } = useThree()
  const pos = d ? placement(project, d).pos : null
  useFrame(() => {
    if (!g.current || !pos) return
    const s = (camera as THREE.OrthographicCamera).isOrthographicCamera
      ? 48 / (camera as THREE.OrthographicCamera).zoom
      : camera.position.distanceTo(new THREE.Vector3(...pos)) * 0.085
    g.current.scale.setScalar(s)
  })
  if (!d || !pos || d.rackId || tool !== 'select') return null
  const t = typeOf(project, d.typeId)
  const y = view === '2d' ? pos[1] + t.h + 0.02 : pos[1] + 0.01
  const r = d.rotY
  return (
    <group ref={g} position={[pos[0], y, pos[2]]}>
      <mesh rotation-x={-Math.PI / 2} raycast={() => null}>
        <ringGeometry args={[0.93, 1, 64]} />
        <meshBasicMaterial color={rotating ? '#f97316' : '#fdba74'} transparent opacity={0.85} depthTest={false} />
      </mesh>
      <Line points={[[0, 0, 0], [Math.sin(r) * 0.9, 0, Math.cos(r) * 0.9]]} color="#f97316" lineWidth={2} depthTest={false} />
      <mesh position={[Math.sin(r), 0, Math.cos(r)]} renderOrder={10}
        onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); startRotate(d.id) }}>
        <sphereGeometry args={[0.14, 20, 12]} />
        <meshBasicMaterial color="#f97316" depthTest={false} />
      </mesh>
    </group>
  )
}

/* ---------------- Manijas en los extremos del muro ---------------- */

export function WallHandles() {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selected)
  const tool = useStore((s) => s.tool.t)
  const { camera } = useThree()
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const w = project.walls.find((v) => v.id === selected)
  useFrame(() => {
    for (const m of refs.current) {
      if (!m) continue
      const s = (camera as THREE.OrthographicCamera).isOrthographicCamera ? 9 / (camera as THREE.OrthographicCamera).zoom : camera.position.distanceTo(m.position) * 0.016
      m.scale.setScalar(s)
    }
  })
  if (!w || tool !== 'select') return null
  return (
    <>
      {(['a', 'b'] as const).map((k, i) => (
        <mesh key={k} ref={(m) => { refs.current[i] = m }} position={[w[k][0], (w.base ?? 0) + w.height + 0.05, w[k][1]]} renderOrder={10}
          onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); startDragEnd(w.id, k) }}>
          <sphereGeometry args={[1, 20, 12]} />
          <meshBasicMaterial color="#f97316" depthTest={false} />
        </mesh>
      ))}
    </>
  )
}

/* ---------------- Zona de visión de cámaras ---------------- */

/** Huella en el piso de lo que ve la cámara: zona ciega bajo ella, alcance según inclinación, y cortada por los muros. */
export function CameraView({ d, t }: { d: Device; t: DeviceType }) {
  const project = useStore((s) => s.project)
  const geo = useMemo(() => {
    const { pos, rotY } = placement(project, d)
    const h = Math.max(0.3, pos[1] + t.h / 2)
    const tilt = d.tilt ?? 0.35
    const hfov = ((d.fov ?? t.fov ?? 90) * Math.PI) / 180
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) * (9 / 16))
    const range = d.range ?? t.range ?? 20
    const bottom = tilt + vfov / 2, top = tilt - vfov / 2
    const nearD = bottom >= Math.PI / 2 - 0.01 ? 0 : h / Math.tan(bottom)
    const farD = top > 0.01 ? Math.min(range, h / Math.tan(top)) : range
    const recog = Math.min(farD, range * 0.4)
    const N = 48
    const o: Vec2 = [pos[0], pos[2]]
    const det: number[] = [], rec: number[] = []
    const edge: Vec3[] = []
    let prev: [Vec3, Vec3, Vec3] | null = null
    for (let i = 0; i <= N; i++) {
      const a = rotY - hfov / 2 + (hfov * i) / N
      const dx = Math.sin(a), dz = Math.cos(a)
      const end: Vec2 = [o[0] + dx * farD, o[1] + dz * farD]
      let lim = farD
      for (const w of project.walls) {
        if (w.height < h * 0.5) continue
        const hit = segHit(o, end, w.a, w.b)
        if (hit !== null && hit * farD > 0.05) lim = Math.min(lim, hit * farD)
      }
      const n = Math.min(nearD, lim), f = lim, r = Math.max(n, Math.min(recog, lim))
      const P = (dist: number): Vec3 => [o[0] + dx * dist, 0.05, o[1] + dz * dist]
      const cur: [Vec3, Vec3, Vec3] = [P(n), P(r), P(f)]
      if (prev) {
        rec.push(...prev[0], ...prev[1], ...cur[0], ...cur[0], ...prev[1], ...cur[1])
        det.push(...prev[1], ...prev[2], ...cur[1], ...cur[1], ...prev[2], ...cur[2])
      }
      if (i === 0 || i === N) edge.push(cur[0], cur[2])
      prev = cur
    }
    const mk = (arr: number[]) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return gg }
    const lens: Vec3 = [pos[0] + Math.sin(rotY) * (t.d / 2), h, pos[2] + Math.cos(rotY) * (t.d / 2)]
    return { rec: mk(rec), det: mk(det), edge, lens }
  }, [project, d, t])
  const view = useStore((s) => s.view)
  return (
    <group>
      <mesh geometry={geo.rec} raycast={() => null}>
        <meshBasicMaterial color="#ef4444" transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh geometry={geo.det} raycast={() => null}>
        <meshBasicMaterial color="#f87171" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {view === '3d' && geo.edge.map((p, i) => (
        <Line key={i} points={[geo.lens, p]} color="#ef4444" lineWidth={1} transparent opacity={0.5} />
      ))}
    </group>
  )
}

/* ---------------- Enfoque de cámara (Centrar / ir a un equipo) ---------------- */

export function FocusController() {
  const focus = useStore((s) => s.focus)
  const { camera, controls, size } = useThree()
  const anim = useRef<{ n: number; t0: number; fromT: THREE.Vector3; toT: THREE.Vector3; fromP: THREE.Vector3; toP: THREE.Vector3; fromZ: number; toZ: number } | null>(null)
  useFrame(({ clock }) => {
    const ctl = controls as unknown as { target: THREE.Vector3; update: () => void } | null
    if (!ctl || !focus) return
    if (!anim.current || anim.current.n !== focus.n) {
      const toT = new THREE.Vector3(...focus.target)
      const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
      let toP: THREE.Vector3, toZ = 1
      if (ortho) {
        toP = new THREE.Vector3(toT.x, camera.position.y, toT.z + 0.001)
        toZ = Math.min(400, Math.max(2, Math.min(size.width, size.height) / (focus.radius * 2.4)))
      } else {
        const dir = focus.dir ? new THREE.Vector3(...focus.dir).normalize() : camera.position.clone().sub(ctl.target).normalize()
        toP = toT.clone().add(dir.multiplyScalar(Math.min(600, Math.max(2.5, focus.radius * 2.6))))
      }
      anim.current = { n: focus.n, t0: clock.elapsedTime, fromT: ctl.target.clone(), toT, fromP: camera.position.clone(), toP, fromZ: (camera as THREE.OrthographicCamera).zoom ?? 1, toZ }
    }
    const a = anim.current
    const k = Math.min(1, (clock.elapsedTime - a.t0) / 0.5)
    if (k >= 1 && a.t0 < 0) return
    const e = 1 - (1 - k) ** 3
    ctl.target.lerpVectors(a.fromT, a.toT, e)
    camera.position.lerpVectors(a.fromP, a.toP, e)
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const oc = camera as THREE.OrthographicCamera
      oc.zoom = a.fromZ + (a.toZ - a.fromZ) * e
      oc.updateProjectionMatrix()
    }
    ctl.update()
    if (k >= 1) a.t0 = -1
  })
  return null
}

/* ---------------- Arrastre con plano a la altura del agarre ---------------- */

export function DragController() {
  const dragging = useStore((s) => s.dragging)
  const { camera, gl } = useThree()
  useEffect(() => {
    if (!dragging) return
    const ray = new THREE.Raycaster()
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -grab.planeY)
    const hit = new THREE.Vector3()
    const move = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      if (ray.ray.intersectPlane(plane, hit)) dragTo(hit.x, hit.z)
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [dragging, camera, gl])
  return null
}

/* ---------------- Navegación: pivote visible y controles en pantalla ---------------- */

type Ctl = { target: THREE.Vector3; update: () => void; addEventListener: (n: string, f: () => void) => void; removeEventListener: (n: string, f: () => void) => void }

/** API que usan los botones de navegación (fuera del Canvas). */
export const navApi = {
  pan: (_dx: number, _dz: number) => {},
  orbit: (_a: number) => {},
  zoom: (_k: number) => {},
  goTo: (_x: number, _z: number) => {},
}

export function NavBridge() {
  const { camera, controls, gl } = useThree()
  const ring = useRef<THREE.Group>(null)
  const last = useRef(-10)
  const ctl = controls as unknown as Ctl | null
  useEffect(() => {
    if (!ctl) return
    const ping = () => { last.current = performance.now() / 1000 }
    ctl.addEventListener('change', ping)
    const el = gl.domElement
    el.addEventListener('wheel', ping, { passive: true })
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
    const dist = () => camera.position.distanceTo(ctl.target)
    const fwd = () => {
      const v = new THREE.Vector3().subVectors(ctl.target, camera.position)
      v.y = 0
      if (v.lengthSq() < 1e-6) v.set(0, 0, -1)
      return v.normalize()
    }
    navApi.pan = (dx, dz) => {
      const step = ortho ? 120 / (camera as THREE.OrthographicCamera).zoom : dist() * 0.18
      const f = ortho ? new THREE.Vector3(0, 0, -1) : fwd()
      const r = new THREE.Vector3(-f.z, 0, f.x)
      const m = r.multiplyScalar(dx * step).add(f.multiplyScalar(dz * step))
      camera.position.add(m); ctl.target.add(m); ctl.update(); ping()
    }
    navApi.orbit = (a) => {
      if (ortho) return
      const off = new THREE.Vector3().subVectors(camera.position, ctl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a)
      camera.position.copy(ctl.target).add(off); ctl.update(); ping()
    }
    navApi.zoom = (k) => {
      if (ortho) {
        const oc = camera as THREE.OrthographicCamera
        oc.zoom = Math.min(600, Math.max(1, oc.zoom / k)); oc.updateProjectionMatrix()
      } else {
        const off = new THREE.Vector3().subVectors(camera.position, ctl.target).multiplyScalar(k)
        if (off.length() > 0.6) camera.position.copy(ctl.target).add(off)
      }
      ctl.update(); ping()
    }
    navApi.goTo = (x, z) => {
      const m = new THREE.Vector3(x - ctl.target.x, 0, z - ctl.target.z)
      camera.position.add(m); ctl.target.add(m); ctl.update(); ping()
    }
    return () => { ctl.removeEventListener('change', ping); el.removeEventListener('wheel', ping) }
  }, [ctl, camera, gl])
  useFrame(() => {
    if (!ring.current || !ctl) return
    const age = performance.now() / 1000 - last.current
    ring.current.visible = age < 1.2
    ring.current.position.copy(ctl.target)
    const s = (camera as THREE.OrthographicCamera).isOrthographicCamera ? 22 / (camera as THREE.OrthographicCamera).zoom : camera.position.distanceTo(ctl.target) * 0.035
    ring.current.scale.setScalar(s)
    const mat = (ring.current.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial
    mat.opacity = Math.max(0, Math.min(0.9, (1.2 - age) * 2))
  })
  return (
    <group ref={ring} visible={false}>
      <mesh rotation-x={-Math.PI / 2} raycast={() => null} renderOrder={20}>
        <ringGeometry args={[0.8, 1, 48]} />
        <meshBasicMaterial color="#38bdf8" transparent depthTest={false} />
      </mesh>
      <mesh raycast={() => null} renderOrder={20}>
        <sphereGeometry args={[0.12, 12, 8]} />
        <meshBasicMaterial color="#38bdf8" depthTest={false} />
      </mesh>
    </group>
  )
}

/* ---------------- Soltar equipos desde la librería ---------------- */

export interface Pick { devId?: string; point: { x: number; y: number; z: number } }
export const pickApi = { at: (_cx: number, _cy: number): Pick | null => null }

/** Rayo desde un punto de la pantalla: devuelve el equipo apuntado (si hay) y el punto 3D. */
export function PickBridge() {
  const { camera, gl, scene } = useThree()
  useEffect(() => {
    const ray = new THREE.Raycaster()
    pickApi.at = (cx, cy) => {
      const r = gl.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      let best: Pick | null = null, bd = Infinity
      for (const h of ray.intersectObjects(scene.children, true)) {
        let o: THREE.Object3D | null = h.object
        while (o && !o.userData?.devId) o = o.parent
        if (o) { best = { devId: o.userData.devId as string, point: h.point }; bd = h.distance; break }
      }
      // los racks están casi vacíos por dentro: se prueba también contra su caja completa
      const pr = useStore.getState().project
      for (const d of pr.devices) {
        const t = typeOf(pr, d.typeId)
        if (t.kind !== 'rack' || d.rackId) continue
        const m = new THREE.Matrix4().makeRotationY(d.rotY).setPosition(d.pos[0], d.pos[1], d.pos[2])
        const local = ray.ray.clone().applyMatrix4(m.clone().invert())
        const hit = local.intersectBox(new THREE.Box3(new THREE.Vector3(-t.w / 2, 0, -t.d / 2), new THREE.Vector3(t.w / 2, t.h, t.d / 2)), new THREE.Vector3())
        if (!hit) continue
        const wp = hit.applyMatrix4(m)
        const dist = wp.distanceTo(ray.ray.origin)
        if (dist < bd + 0.05) { bd = dist; best = { devId: d.id, point: wp } }
      }
      if (best) return best
      const lvl = useStore.getState().level
      const hit = new THREE.Vector3()
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -lvl), hit)) return null
      return { point: hit }
    }
    return () => { pickApi.at = () => null }
  }, [camera, gl, scene])
  return null
}
