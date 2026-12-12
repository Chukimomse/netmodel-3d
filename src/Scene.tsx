import { Edges, Line, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { choosePort, deviceClick, focusDevice, groundClick, groundHover, placeOnDevice, startDrag } from './actions'
import { CABLES } from './catalog'
import { connOrganizer, connPoints, fresnel, placement, segHit, typeOf, wallLen, wallsCrossed } from './geometry'
import { useStore } from './store'
import { frontTex, topTex } from './textures'
import type { Building, Conn, Device, DeviceType, Floor, Vec2, Vec3, Wall } from './types'
import { computeHeat, listAps } from './wifi'
import { FloorCeiling } from './Rooms'
import { DeskModel, DomeModel, Lights, MonitorModel, MountExtras, OrganizerModel, PortLeds, RackModel, ShelfModel } from './Models'
import { cableColor, hasPanel, portLayout, usedPorts } from './ports'
import { Projector } from './Labels'
import { AdaptiveGrid, CameraView, DragController, FocusController, NavBridge, navApi, PickBridge, pickApi, RotateGizmo, WallHandles } from './Tools3D'

const isClick = (e: ThreeEvent<MouseEvent>) => e.delta < 5

function Ground() {
  const level = useStore((s) => s.level)
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position-y={level}
      onPointerMove={(e) => groundHover(e.point.x, e.point.z, e.nativeEvent.shiftKey)}
      onClick={(e) => {
        if (!isClick(e)) return
        const tl = useStore.getState().tool
        if (tl.t === 'place') {
          // lo que hay bajo el cursor (un rack aunque se apunte a su interior vacío) tiene prioridad sobre el piso
          const hit = pickApi.at(e.nativeEvent.clientX, e.nativeEvent.clientY)
          if (hit?.devId) return placeOnDevice(tl.typeId, hit.devId, hit.point)
        }
        groundClick(e.point.x, e.point.z, e.nativeEvent.shiftKey)
      }}
      onDoubleClick={(e) => { if (useStore.getState().tool.t === 'select') navApi.goTo(e.point.x, e.point.z) }}
    >
      <planeGeometry args={[4000, 4000]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

function WallMesh({ w }: { w: Wall }) {
  const selected = useStore((s) => s.selected === w.id)
  const glass = useStore((s) => s.show.glass)
  const tool = useStore((s) => s.tool.t)
  const L = wallLen(w)
  const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2
  const ang = -Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0])
  return (
    <mesh
      position={[mx, (w.base ?? 0) + w.height / 2, mz]}
      rotation-y={ang}
      castShadow
      receiveShadow
      onClick={(e) => {
        if (tool !== 'select' || !isClick(e)) return
        e.stopPropagation()
        useStore.getState().set({ selected: w.id })
      }}
    >
      <boxGeometry args={[L + w.thickness, w.height, w.thickness]} />
      <meshStandardMaterial color={selected ? '#fdba74' : '#d6d3cd'} transparent={glass} opacity={glass ? 0.25 : 1} depthWrite={!glass} roughness={0.9} />
      <Edges color={selected ? '#f97316' : '#8a857c'} />
    </mesh>
  )
}

function makeMats(t: DeviceType, used: Map<number, string>, racked = false): THREE.Material[] {
  const side = new THREE.MeshStandardMaterial({ color: t.color, roughness: 0.55, metalness: 0.25 })
  // dentro de un rack la tapa es metálica lisa (el símbolo solo hace falta en la planta 2D)
  const ft = frontTex(t, used), tt = racked ? null : topTex(t)
  const front = ft ? new THREE.MeshStandardMaterial({ map: ft, roughness: 0.5 }) : side
  const top = tt ? new THREE.MeshStandardMaterial({ map: tt, roughness: 0.6 }) : side
  if (t.kind === 'ap') return [side, top, side]
  if (t.kind === 'ptp') return [side, front, side]
  return [side, side, top, side, front, side]
}

function DeviceObj({ d }: { d: Device }) {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selected === d.id)
  const pending = useStore((s) => s.pendingFrom === d.id)
  const t = typeOf(project, d.typeId)
  const { pos, rotY } = placement(project, d)
  const usedSig = [...usedPorts(project, d.id)].map(([k, c]) => `${k}:${c.cable}`).join(',')
  const glass = useStore((s) => s.show.glass)
  const openRack = useStore((s) => s.openRack)
  const view = useStore((s) => s.view)
  const racked = !!d.rackId && view === '3d'
  const mats = useMemo(() => {
    const used = new Map<number, string>()
    for (const part of usedSig ? usedSig.split(',') : []) { const [k, cb] = part.split(':'); used.set(+k, cableColor(cb as never)) }
    return makeMats(t, used, racked)
  }, [t, usedSig, racked])
  const hl = pending ? '#e879f9' : '#f97316'
  // al cablear, el patch panel y el organizador del rack brillan para indicar por dónde pasa el cable
  const glow = useStore((s) => {
    if (t.kind !== 'organizer' && t.kind !== 'patch') return false
    const pr = s.project
    if (s.tool.t === 'connect' && s.pendingFrom && s.pendingFrom !== d.id) {
      const P = pr.devices.find((v) => v.id === s.pendingFrom)
      if (!P) return false
      if (P.rackId) return P.rackId === d.rackId
      return t.kind === 'patch'
    }
    const c = pr.conns.find((x) => x.id === s.selected)
    if (!c) return false
    if (connOrganizer(pr, c)?.id === d.id) return true
    return t.kind === 'patch' && (c.from === d.id || c.to === d.id)
  })

  const handlers = {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      const tl = useStore.getState().tool
      if (tl.t === 'place' && isClick(e)) { e.stopPropagation(); return placeOnDevice(tl.typeId, d.id, e.point) }
      const tool = tl.t
      if (!isClick(e) || (tool !== 'select' && tool !== 'connect')) return
      e.stopPropagation()
      // en modo Conectar, un clic sobre un puerto del frente lo elige directamente
      if (tool === 'connect' && e.face?.materialIndex === 4 && e.uv && hasPanel(t)) {
        const u = e.uv.x, v = 1 - e.uv.y
        const i = portLayout(t).findIndex((L) => Math.abs(L.u - u) <= L.w / 2 + 0.01 && Math.abs(L.v - v) <= L.h / 2 + 0.05)
        if (i >= 0 && !usedPorts(useStore.getState().project, d.id).has(i)) return choosePort(d.id, i)
      }
      deviceClick(d.id)
    },
    onDoubleClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); focusDevice(d.id) },
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (useStore.getState().tool.t !== 'select' || (d.rackId && !t.rackable) || e.button !== 0) return
      e.stopPropagation()
      startDrag(d.id, e.point)
    },
  }

  let body: React.ReactNode
  if (t.kind === 'rack') {
    body = <group {...handlers}><RackModel t={t} highlight={selected || pending} hl={hl} glass={glass} open={openRack === d.id} /></group>
  } else if (t.kind === 'organizer') {
    body = <group {...handlers}><OrganizerModel t={t} />{(selected || pending) && <mesh position-y={t.h / 2}><boxGeometry args={[t.w, t.h, t.d]} /><meshBasicMaterial visible={false} /><Edges color={hl} /></mesh>}</group>
  } else if (t.kind === 'shelf') {
    body = <group {...handlers}><ShelfModel t={t} />{(selected || pending) && <mesh position-y={t.h / 2}><boxGeometry args={[t.w, t.h, t.d]} /><meshBasicMaterial visible={false} /><Edges color={hl} /></mesh>}</group>
  } else if (t.kind === 'desk') {
    body = <group {...handlers}><DeskModel t={t} highlight={selected || pending} hl={hl} /></group>
  } else if (t.kind === 'monitor') {
    body = <group {...handlers}><MonitorModel t={t} highlight={selected || pending} hl={hl} /></group>
  } else if (t.kind === 'camera' && t.shape === 'dome') {
    body = <group {...handlers}><DomeModel t={t} highlight={selected || pending} hl={hl} /></group>
  } else if (t.kind === 'ap') {
    body = (
      <mesh position-y={t.h / 2} material={mats} {...handlers}>
        <cylinderGeometry args={[t.w / 2, t.w / 2, t.h, 32]} />
        {(selected || pending) && <Edges color={hl} />}
      </mesh>
    )
  } else if (t.kind === 'ptp') {
    body = (
      <group>
        <mesh position-y={t.h / 2} rotation-x={Math.PI / 2} material={mats} {...handlers}>
          <cylinderGeometry args={[t.w / 2, t.w / 2, t.d, 32]} />
          {(selected || pending) && <Edges color={hl} />}
        </mesh>
        <mesh position={[0, t.h / 2 - 0.6, -t.d]}>
          <cylinderGeometry args={[0.025, 0.025, 1.6, 8]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
      </group>
    )
  } else {
    body = (
      <group position-y={t.h / 2} rotation-x={t.kind === 'camera' ? d.tilt ?? 0 : 0}>
        <mesh material={mats} castShadow {...handlers}>
          <boxGeometry args={[t.w, t.h, t.d]} />
          {(selected || pending) && <Edges color={hl} scale={1.04} />}
        </mesh>
        {t.kind === 'camera' && (
          <>
            <mesh position-z={t.d / 2 + 0.01} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[t.w * 0.35, t.w * 0.35, 0.02, 20]} />
              <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.2} />
            </mesh>
          </>
        )}
        {t.kind === 'router' && !d.rackId &&
          [-1, 1].map((k) => (
            <mesh key={k} position={[k * t.w * 0.35, 0.09, -t.d / 2]}>
              <cylinderGeometry args={[0.006, 0.008, 0.16, 8]} />
              <meshStandardMaterial color="#111" />
            </mesh>
          ))}
      </group>
    )
  }

  const rack = d.rackId ? project.devices.find((v) => v.id === d.rackId) : undefined
  return (
    <group position={pos} rotation-y={rotY} userData={{ devId: d.id }}>
      {body}
      {usedSig && hasPanel(t) && <PortLeds t={t} used={usedSig} />}
      {glow && <Glow t={t} />}
      {rack && t.kind !== 'shelf' && <MountExtras t={t} mount={d.mount ?? 'bandeja'} rackDepth={typeOf(project, rack.typeId).d} />}
    </group>
  )
}

/** Halo celeste que pulsa alrededor de un equipo. */
function Glow({ t }: { t: DeviceType }) {
  const m = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(({ clock }) => { if (m.current) m.current.opacity = 0.18 + 0.17 * Math.sin(clock.elapsedTime * 5) })
  return (
    <mesh position={[0, t.h / 2, 0.02]} raycast={() => null} renderOrder={5}>
      <boxGeometry args={[t.w + 0.05, t.h + 0.015, t.d + 0.08]} />
      <meshBasicMaterial ref={m} color="#22d3ee" transparent opacity={0.3} depthWrite={false} toneMapped={false} />
      <Edges color="#67e8f9" />
    </mesh>
  )
}

const heatVert = `varying vec2 vUv; varying vec2 wp; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); wp = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`
const heatFrag = `uniform sampler2D heat; uniform float time; uniform float pulse; uniform vec2 aps[16]; uniform int nAps; varying vec2 vUv; varying vec2 wp;
void main(){
  vec4 c = texture2D(heat, vUv);
  if (c.a < 0.01) discard;
  float d = 1e9;
  for (int i = 0; i < 16; i++) { if (i >= nAps) break; d = min(d, distance(wp, aps[i])); }
  float w = fract((d - time * 4.0) / 7.0);
  float band = (1.0 - smoothstep(0.0, 0.05, w)) + smoothstep(0.98, 1.0, w);
  band *= pulse * smoothstep(0.0, 1.5, d);
  gl_FragColor = vec4(min(c.rgb + band * 0.3, 1.0), min(1.0, c.a * (1.0 + band * 0.8)));
}`

/** Mapa de calor Wi‑Fi: la señal pierde potencia con la distancia y con cada muro que atraviesa. */
function HeatLayer() {
  const project = useStore((s) => s.project)
  const dragging = useStore((s) => s.dragging)
  const pulse = useStore((s) => s.show.pulse)
  const heat = useMemo(() => computeHeat(project, !!dragging), [project.walls, project.devices, project.customTypes, dragging]) // eslint-disable-line
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: heatVert, fragmentShader: heatFrag, transparent: true, depthWrite: false,
    uniforms: { heat: { value: null }, time: { value: 0 }, pulse: { value: 1 }, aps: { value: Array.from({ length: 16 }, () => new THREE.Vector2(1e6, 1e6)) }, nAps: { value: 0 } },
  }), [])
  useEffect(() => {
    if (!heat) return
    const t = new THREE.DataTexture(heat.data, heat.nx, heat.nz, THREE.RGBAFormat)
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true
    t.colorSpace = THREE.SRGBColorSpace
    mat.uniforms.heat.value = t
    const aps = listAps(project).slice(0, 16)
    aps.forEach((a, i) => (mat.uniforms.aps.value[i] as THREE.Vector2).set(a.x, a.z))
    mat.uniforms.nAps.value = aps.length
    return () => t.dispose()
  }, [heat, mat]) // eslint-disable-line
  useFrame(({ clock }) => { mat.uniforms.time.value = clock.elapsedTime; mat.uniforms.pulse.value = pulse ? 1 : 0 })
  if (!heat) return null
  return (
    <mesh rotation-x={-Math.PI / 2} position={[heat.x0 + heat.w / 2, 0.04, heat.z0 + heat.d / 2]} material={mat} raycast={() => null}>
      <planeGeometry args={[heat.w, heat.d]} />
    </mesh>
  )
}

function ApExtras({ d }: { d: Device }) {
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const rays = useStore((s) => s.show.rays)
  const selected = useStore((s) => s.selected === d.id)
  const t = typeOf(project, d.typeId)
  const R = d.coverage ?? t.coverage ?? 15
  const { pos } = placement(project, d)
  return (
    <group position={[pos[0], 0, pos[2]]}>
      {view === '3d' && selected && (
        <mesh position-y={pos[1]} raycast={() => null}>
          <sphereGeometry args={[R, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.3]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.07} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      {rays && <WifiRays origin={[pos[0], pos[2]]} R={R} />}
    </group>
  )
}

const RAY_COLORS = ['#22c55e', '#facc15', '#f97316', '#ef4444'].map((c) => new THREE.Color(c))

/** Rayos Wi‑Fi en 2D: cada muro que cruzan reduce el alcance restante (≈ -45%). */
function WifiRays({ origin, R }: { origin: Vec2; R: number }) {
  const walls = useStore((s) => s.project.walls)
  const geo = useMemo(() => {
    const pos: number[] = [], col: number[] = []
    const N = 72
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2
      const end: Vec2 = [origin[0] + Math.cos(a) * R, origin[1] + Math.sin(a) * R]
      const hits = walls.map((w) => segHit(origin, end, w.a, w.b)).filter((h): h is number => h !== null && h > 1e-4).map((h) => h * R).sort((x, y) => x - y)
      let budget = R, cur = 0, n = 0
      const seg = (from: number, to: number) => {
        const c = RAY_COLORS[Math.min(n, 3)]
        pos.push(Math.cos(a) * from, 0.03, Math.sin(a) * from, Math.cos(a) * to, 0.03, Math.sin(a) * to)
        col.push(c.r, c.g, c.b, c.r, c.g, c.b)
      }
      let done = false
      for (const h of hits) {
        const len = h - cur
        if (len >= budget) { seg(cur, cur + budget); done = true; break }
        seg(cur, h)
        budget = (budget - len) * 0.55
        cur = h
        n++
        if (n > 3) { done = true; break }
      }
      if (!done) seg(cur, cur + budget)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return g
  }, [walls, origin[0], origin[1], R]) // eslint-disable-line
  return (
    <lineSegments geometry={geo} raycast={() => null}>
      <lineBasicMaterial vertexColors transparent opacity={0.55} />
    </lineSegments>
  )
}

function ConnLine({ c }: { c: Conn }) {
  const project = useStore((s) => s.project)
  const selected = useStore((s) => s.selected === c.id)
  const pts = connPoints(project, c)
  if (pts.length < 2) return null
  const spec = CABLES[c.cable]
  let nlos = 0
  if (c.cable === 'radio') nlos = wallsCrossed(project, [pts[0][0], pts[0][2]], [pts[1][0], pts[1][2]], pts[0][1], pts[1][1])
  const select = (e?: { stopPropagation: () => void }) => {
    e?.stopPropagation()
    useStore.getState().set({ selected: c.id })
  }
  return (
    <>
      <Line
        points={pts}
        color={selected ? '#f97316' : spec.color}
        lineWidth={selected ? 3 : 1.5}
        dashed={spec.dashed}
        dashSize={0.6}
        gapSize={0.35}
        onClick={(e) => { if (useStore.getState().tool.t === 'select' && isClick(e)) select(e) }}
      />
      {c.cable === 'radio' && <FresnelZone a={pts[0]} b={pts[1]} warn={nlos > 0} />}
    </>
  )
}

function FresnelZone({ a, b, warn }: { a: Vec3; b: Vec3; warn: boolean }) {
  const D = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const r = fresnel(D)
  const q = useMemo(() => {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir)
  }, [a, b])
  return (
    <mesh position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} quaternion={q} scale={[D / 2, r, r]} raycast={() => null}>
      <sphereGeometry args={[1, 32, 16]} />
      <meshBasicMaterial color={warn ? '#ef4444' : '#e879f9'} transparent opacity={0.1} depthWrite={false} />
    </mesh>
  )
}

const SNAP_COLOR = { end: '#22c55e', edge: '#22d3ee', grid: '#f97316', free: '#e5e7eb' }

function DrawPreview() {
  const start = useStore((s) => s.wallStart)
  const hover = useStore((s) => s.hover)
  const tool = useStore((s) => s.tool.t)
  const pendingFrom = useStore((s) => s.pendingFrom)
  const project = useStore((s) => s.project)
  const snapInfo = useStore((s) => s.snapInfo)
  const dragEnd = useStore((s) => s.dragEnd)
  const wallH = useStore((s) => s.wallHeight)
  const ring = useRef<THREE.Mesh>(null)
  const { camera } = useThree()
  useFrame(() => {
    if (!ring.current) return
    const s = (camera as THREE.OrthographicCamera).isOrthographicCamera ? 1 / (camera as THREE.OrthographicCamera).zoom : camera.position.distanceTo(ring.current.position) * 0.0016
    ring.current.scale.setScalar(s)
  })
  if (!hover) return null
  const color = SNAP_COLOR[snapInfo?.kind ?? 'grid']
  const showSnap = tool === 'wall' || !!dragEnd
  const cursor = (
    <mesh ref={ring} position={[hover[0], useStore.getState().level + 0.06, hover[1]]} rotation-x={-Math.PI / 2} raycast={() => null} renderOrder={9}>
      <ringGeometry args={snapInfo?.kind === 'end' ? [7, 11, 24] : [5, 8, 24]} />
      <meshBasicMaterial color={showSnap ? color : '#f97316'} depthTest={false} />
    </mesh>
  )
  const guides = showSnap && snapInfo?.guides.map((g, i) => (
    <Line key={i} points={[[g[0][0], 0.05, g[0][1]], [g[1][0], 0.05, g[1][1]]]} color="#22d3ee" lineWidth={1} dashed dashSize={0.25} gapSize={0.2} depthTest={false} />
  ))
  const floorPts = useStore.getState().floorPts
  const drawKind = useStore.getState().drawKind
  const level = useStore.getState().level
  if (tool === 'wall' && drawKind !== 'muro' && floorPts.length) {
    const pts = [...floorPts, hover].map(([x, z]) => [x, level + 0.06, z] as Vec3)
    return (
      <>
        {cursor}{guides}
        <Line points={pts} color="#22d3ee" lineWidth={2} />
        <Line points={[pts[pts.length - 1], pts[0]]} color="#22d3ee" lineWidth={1} dashed dashSize={0.3} gapSize={0.2} />
      </>
    )
  }
  if (tool === 'wall' && start) {
    const L = Math.hypot(hover[0] - start[0], hover[1] - start[1])
    const ang = -Math.atan2(hover[1] - start[1], hover[0] - start[0])
    return (
      <>
        {cursor}{guides}
        <mesh position={[(start[0] + hover[0]) / 2, level + wallH / 2, (start[1] + hover[1]) / 2]} rotation-y={ang} raycast={() => null}>
          <boxGeometry args={[L + 0.15, wallH, 0.15]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.25} depthWrite={false} />
        </mesh>
        <Line points={[[start[0], 0.05, start[1]], [hover[0], 0.05, hover[1]]]} color="#f97316" lineWidth={2} />
      </>
    )
  }
  if (tool === 'connect' && pendingFrom) {
    const d = project.devices.find((x) => x.id === pendingFrom)
    if (d) {
      const { pos } = placement(project, d)
      return <Line points={[pos, [hover[0], pos[1], hover[1]]]} color="#e879f9" lineWidth={1.5} dashed dashSize={0.3} gapSize={0.2} />
    }
  }
  if (dragEnd) return <>{cursor}{guides}</>
  return tool === 'wall' || tool === 'place' ? cursor : null
}

function Cameras() {
  const view = useStore((s) => s.view)
  const dragging = useStore((s) => !!(s.dragging || s.rotating || s.dragEnd || s.lightDrag))
  return view === '2d' ? (
    <>
      <OrthographicCamera makeDefault position={[12, 100, 0.001]} zoom={18} near={0.1} far={1000} />
      <OrbitControls key="2d" makeDefault target={[12, 0, 0]} enableRotate={false} enabled={!dragging} screenSpacePanning
        mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }} />
    </>
  ) : (
    <>
      <PerspectiveCamera makeDefault position={[12, 18, 24]} fov={50} near={0.2} far={2000} />
      <OrbitControls key="3d" makeDefault target={[2, 0, 0]} enabled={!dragging} maxPolarAngle={Math.PI / 2 - 0.02} zoomToCursor enableDamping dampingFactor={0.12} />
    </>
  )
}

function GroundImage() {
  const g = useStore((s) => s.project.ground)!
  const tex = useMemo(() => {
    const t = new THREE.TextureLoader().load(g.image)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [g.image])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.02} raycast={() => null} receiveShadow>
      <planeGeometry args={[g.w, g.d]} />
      <meshBasicMaterial map={tex} toneMapped={false} transparent={(g.opacity ?? 1) < 1} opacity={g.opacity ?? 1} />
    </mesh>
  )
}

function BuildingMesh({ b }: { b: Building }) {
  const selected = useStore((s) => s.selected === b.id)
  const glass = useStore((s) => s.show.glass || s.view === '2d')
  const geo = useMemo(() => {
    const sh = new THREE.Shape(b.pts.map(([x, z]) => new THREE.Vector2(x, -z)))
    const g = new THREE.ExtrudeGeometry(sh, { depth: b.height, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [b.pts, b.height])
  return (
    <mesh geometry={geo} castShadow
      onClick={(e) => {
        if (useStore.getState().tool.t !== 'select' || !isClick(e)) return
        e.stopPropagation()
        useStore.getState().set({ selected: b.id })
      }}>
      <meshStandardMaterial color={selected ? '#fdba74' : '#e7dcc8'} transparent opacity={glass ? 0.35 : 0.85} depthWrite={!glass} roughness={0.9} />
      <Edges color={selected ? '#f97316' : '#8a7f6a'} />
    </mesh>
  )
}

function FloorMesh({ f }: { f: Floor }) {
  const selected = useStore((s) => s.selected === f.id)
  const glass = useStore((s) => s.show.glass)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  // un techo visto desde arriba se vuelve translúcido para ver lo que hay dentro
  useFrame(({ camera }) => {
    if (!f.ceiling || !mat.current) return
    const above = camera.position.y > f.y
    const o = glass ? 0.25 : above ? 0.18 : 1
    if (mat.current.opacity !== o) { mat.current.opacity = o; mat.current.depthWrite = o === 1 }
  })
  const geo = useMemo(() => {
    const sh = new THREE.Shape(f.pts.map(([x, z]) => new THREE.Vector2(x, -z)))
    const g = new THREE.ExtrudeGeometry(sh, { depth: f.thickness, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [f.pts, f.thickness])
  return (
    <mesh geometry={geo} position-y={f.y - f.thickness} receiveShadow castShadow
      onClick={(e) => {
        if (useStore.getState().tool.t !== 'select' || !isClick(e)) return
        e.stopPropagation()
        useStore.getState().set({ selected: f.id })
      }}>
      <meshStandardMaterial ref={mat} color={selected ? '#fdba74' : f.ceiling ? '#cbd5e1' : '#8b8f96'} roughness={0.95} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1}
        transparent={!!f.ceiling} opacity={f.ceiling && glass ? 0.25 : 1} depthWrite={!(f.ceiling && glass)} />
      <Edges color={selected ? '#f97316' : '#5b6068'} />
    </mesh>
  )
}

function Contents() {
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const level = useStore((s) => s.level)
  const show = useStore((s) => s.show)
  return (
    <>
      {project.walls.filter((w) => view === '3d' || (w.base ?? 0) <= level).map((w) => <WallMesh key={w.id} w={w} />)}
      {(project.floors ?? []).filter((f) => view === '3d' || f.y <= level).map((f) => <FloorMesh key={f.id} f={f} />)}
      {project.devices.map((d) => <DeviceObj key={d.id} d={d} />)}
      {show.cables && project.conns.map((c) => <ConnLine key={c.id} c={c} />)}
      {show.coverage && <HeatLayer />}
      {show.coverage && project.devices.filter((d) => typeOf(project, d.typeId).kind === 'ap' && d.showCoverage !== false).map((d) => <ApExtras key={d.id} d={d} />)}
      {show.cones && project.devices.filter((d) => typeOf(project, d.typeId).kind === 'camera' && d.showCoverage !== false).map((d) => <CameraView key={'v' + d.id} d={d} t={typeOf(project, d.typeId)} />)}
      {project.ground && <GroundImage />}
      <FloorCeiling />
      {view === '3d' && <Lights />}
      {(project.buildings ?? []).map((b) => <BuildingMesh key={b.id} b={b} />)}
    </>
  )
}

export default function Scene() {
  const hasGround = useStore((s) => !!s.project.ground)
  useEffect(() => {
    const up = () => { const s = useStore.getState(); if (s.dragging || s.rotating || s.dragEnd || s.lightDrag) s.set({ dragging: null, rotating: null, dragEnd: null, lightDrag: null }) }
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [])
  return (
    <Canvas shadows dpr={[1, 2]} onPointerLeave={() => useStore.getState().set({ hover: null })}>
      <color attach="background" args={['#0e1116']} />
      <hemisphereLight args={['#ffffff', '#3b4252', 1.1]} />
      <directionalLight position={[20, 40, 15]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-50} shadow-camera-right={50} shadow-camera-top={50} shadow-camera-bottom={-50} />
      <Cameras />
      <AdaptiveGrid visible={!hasGround} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow position-y={-0.01} raycast={() => null}>
        <planeGeometry args={[4000, 4000]} />
        <meshStandardMaterial color="#12161c" roughness={1} />
      </mesh>
      <Ground />
      <Contents />
      <DrawPreview />
      <Projector />
      <RotateGizmo />
      <FocusController />
      <DragController />
      <NavBridge />
      <PickBridge />
      <WallHandles />
    </Canvas>
  )
}
