import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { startDragEnd, startRotate } from './actions'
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
    mat.uniforms.cell.value = STEPS.find((s) => s * ppm >= 14) ?? 250
  })
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.002} material={mat} visible={visible} raycast={() => null} renderOrder={-1}>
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
        <mesh key={k} ref={(m) => { refs.current[i] = m }} position={[w[k][0], w.height + 0.05, w[k][1]]} renderOrder={10}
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
      const P = (dist: number): Vec3 => [o[0] + dx * dist, 0.035, o[1] + dz * dist]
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
        const dir = camera.position.clone().sub(ctl.target).normalize()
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
