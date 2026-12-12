import { Edges } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { U } from './catalog'
import type { DeviceType } from './types'

/** Textura de riel de rack: 3 agujeros cuadrados por U. */
function railTexture(units: number) {
  const cv = document.createElement('canvas')
  cv.width = 16; cv.height = 48
  const c = cv.getContext('2d')!
  c.fillStyle = '#9aa3ad'; c.fillRect(0, 0, 16, 48)
  c.fillStyle = '#0b0d10'
  for (let i = 0; i < 3; i++) c.fillRect(5, 4 + i * 16, 6, 6)
  const t = new THREE.CanvasTexture(cv)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1, units)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Rack o gabinete: estructura, rieles de 19" con agujeros, techo, base y paneles laterales translúcidos. */
export function RackModel({ t, highlight, hl, glass, open }: { t: DeviceType; highlight: boolean; hl: string; glass: boolean; open: boolean }) {
  const units = Math.floor((t.h - 0.12) / U)
  const rail = useMemo(() => railTexture(units), [units])
  const post = 0.035
  const railX = 0.4826 / 2 + 0.008
  const usable = units * U
  const frame = '#1f2329'
  return (
    <group>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (t.w / 2 - post / 2), t.h / 2, sz * (t.d / 2 - post / 2)]} castShadow>
          <boxGeometry args={[post, t.h, post]} />
          <meshStandardMaterial color={frame} metalness={0.4} roughness={0.5} />
        </mesh>
      ))}
      {[0.025, t.h - 0.025].map((y, i) => (
        <mesh key={i} position-y={y} castShadow>
          <boxGeometry args={[t.w, 0.05, t.d]} />
          <meshStandardMaterial color={frame} metalness={0.4} roughness={0.5} />
        </mesh>
      ))}
      {[-1, 1].flatMap((sx) => [1, -1].map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * railX, 0.1 + usable / 2, sz * (t.d / 2 - 0.05)]}>
          <boxGeometry args={[0.016, usable, 0.012]} />
          <meshStandardMaterial map={rail} metalness={0.5} roughness={0.4} />
        </mesh>
      )))}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * (t.w / 2 - 0.002), t.h / 2, 0]} raycast={() => null}>
          <boxGeometry args={[0.004, t.h - 0.1, t.d - 0.04]} />
          <meshStandardMaterial color="#334155" transparent opacity={glass ? 0.08 : 0.22} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <RackDoor t={t} open={open} />
      {highlight && (
        <mesh position-y={t.h / 2} raycast={() => null}>
          <boxGeometry args={[t.w, t.h, t.d]} />
          <meshBasicMaterial visible={false} />
          <Edges color={hl} />
        </mesh>
      )}
    </group>
  )
}

/** Puerta frontal de vidrio con bisagra a la izquierda; se abre al hacer doble clic en el rack. */
function RackDoor({ t, open }: { t: DeviceType; open: boolean }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (!g.current) return
    const target = open ? -1.95 : 0
    g.current.rotation.y += (target - g.current.rotation.y) * Math.min(1, dt * 8)
  })
  const w = t.w - 0.01, h = t.h - 0.1
  return (
    <group ref={g} position={[-t.w / 2 + 0.005, t.h / 2, t.d / 2 + 0.006]}>
      <mesh position-x={w / 2} raycast={() => null}>
        <boxGeometry args={[w, h, 0.006]} />
        <meshStandardMaterial color="#64748b" transparent opacity={0.18} metalness={0.3} roughness={0.1} depthWrite={false} />
      </mesh>
      {[[w / 2, h / 2 - 0.015, w, 0.03], [w / 2, -h / 2 + 0.015, w, 0.03], [0.015, 0, 0.03, h], [w - 0.015, 0, 0.03, h]].map(([x, y, sw, sh], i) => (
        <mesh key={i} position={[x, y, 0.004]} raycast={() => null}>
          <boxGeometry args={[sw, sh, 0.012]} />
          <meshStandardMaterial color="#1f2329" metalness={0.4} />
        </mesh>
      ))}
      <mesh position={[w - 0.04, 0, 0.02]} raycast={() => null}>
        <boxGeometry args={[0.02, 0.14, 0.02]} />
        <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  )
}

/** Bandeja fija de rack (1U): placa con pestaña frontal y ranuras de ventilación. */
export function ShelfModel({ t }: { t: DeviceType }) {
  return (
    <group>
      <mesh position={[0, 0.004, 0]} castShadow receiveShadow>
        <boxGeometry args={[t.w, 0.004, t.d]} />
        <meshStandardMaterial color={t.color} metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[0, t.h / 2, t.d / 2 - 0.002]}>
        <boxGeometry args={[t.w, t.h, 0.004]} />
        <meshStandardMaterial color={t.color} metalness={0.5} roughness={0.45} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (t.w / 2 + 0.0085), t.h / 2, t.d / 2 - 0.004]}>
          <boxGeometry args={[0.017, t.h, 0.003]} />
          <meshStandardMaterial color="#8b949e" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

/** Accesorios de montaje de un equipo dentro del rack: bandeja bajo él, u orejas con tornillos. */
export function MountExtras({ t, mount, rackDepth }: { t: DeviceType; mount: 'bandeja' | 'tornillos'; rackDepth: number }) {
  if (mount === 'tornillos') {
    return (
      <group position-y={t.h / 2}>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * (0.4826 / 2), 0, t.d / 2 - 0.002]}>
            <mesh>
              <boxGeometry args={[0.022, t.h * 0.95, 0.003]} />
              <meshStandardMaterial color="#8b949e" metalness={0.6} roughness={0.35} />
            </mesh>
            {[-0.25, 0.25].map((k) => (
              <mesh key={k} position={[0, k * t.h, 0.004]} rotation-x={Math.PI / 2}>
                <cylinderGeometry args={[0.0045, 0.0045, 0.004, 10]} />
                <meshStandardMaterial color="#d1d5db" metalness={0.9} roughness={0.2} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    )
  }
  const d = Math.max(t.d + 0.05, Math.min(rackDepth - 0.12, 0.55))
  return (
    <group>
      <mesh position={[0, -0.003, t.d / 2 - d / 2]} receiveShadow>
        <boxGeometry args={[0.48, 0.004, d]} />
        <meshStandardMaterial color="#2d333b" metalness={0.5} roughness={0.45} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (0.4826 / 2), -0.003 + U / 2 - 0.004, t.d / 2 + 0.012]}>
          <boxGeometry args={[0.022, U * 0.9, 0.003]} />
          <meshStandardMaterial color="#8b949e" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

/** Puesto de trabajo: escritorio, monitor, teclado y torre bajo la mesa. */
export function DeskModel({ t, highlight, hl }: { t: DeviceType; highlight: boolean; hl: string }) {
  const top = t.h - 0.015
  const legs: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
  return (
    <group>
      <mesh position-y={top} castShadow receiveShadow userData={{ hit: true }}>
        <boxGeometry args={[t.w, 0.03, t.d]} />
        <meshStandardMaterial color={t.color} roughness={0.7} />
        {highlight && <Edges color={hl} />}
      </mesh>
      {legs.map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (t.w / 2 - 0.04), top / 2, sz * (t.d / 2 - 0.04)]} castShadow>
          <boxGeometry args={[0.04, top, 0.04]} />
          <meshStandardMaterial color="#3f3f46" metalness={0.5} roughness={0.4} />
        </mesh>
      ))}
      {t.shape !== 'plain' && <DeskGear t={t} top={top} />}
    </group>
  )
}

function DeskGear({ t, top }: { t: DeviceType; top: number }) {
  return (
    <group>
      {/* monitor */}
      <mesh position={[0, top + 0.09, -t.d / 2 + 0.15]} castShadow>
        <boxGeometry args={[0.05, 0.16, 0.05]} />
        <meshStandardMaterial color="#27272a" />
      </mesh>
      <mesh position={[0, top + 0.33, -t.d / 2 + 0.15]} castShadow>
        <boxGeometry args={[0.6, 0.36, 0.025]} />
        <meshStandardMaterial color="#18181b" />
      </mesh>
      <mesh position={[0, top + 0.33, -t.d / 2 + 0.164]}>
        <planeGeometry args={[0.57, 0.32]} />
        <meshStandardMaterial color="#1e3a8a" emissive="#1d4ed8" emissiveIntensity={0.35} />
      </mesh>
      {/* teclado y mouse */}
      <mesh position={[0, top + 0.02, 0.08]}>
        <boxGeometry args={[0.44, 0.015, 0.14]} />
        <meshStandardMaterial color="#27272a" />
      </mesh>
      <mesh position={[0.32, top + 0.02, 0.1]}>
        <boxGeometry args={[0.06, 0.02, 0.1]} />
        <meshStandardMaterial color="#27272a" />
      </mesh>
      {/* torre PC */}
      <mesh position={[t.w * 0.38, 0.22, -t.d / 2 + 0.3]} castShadow>
        <boxGeometry args={[0.19, 0.44, 0.42]} />
        <meshStandardMaterial color="#111827" metalness={0.3} />
      </mesh>
    </group>
  )
}

/** Monitor suelto con su pie. */
export function MonitorModel({ t, highlight, hl }: { t: DeviceType; highlight: boolean; hl: string }) {
  return (
    <group>
      <mesh position={[0, 0.01, 0]}><boxGeometry args={[0.22, 0.02, 0.16]} /><meshStandardMaterial color="#27272a" /></mesh>
      <mesh position={[0, 0.1, -0.03]}><boxGeometry args={[0.04, 0.18, 0.03]} /><meshStandardMaterial color="#27272a" /></mesh>
      <mesh position={[0, t.h - 0.17, 0]} castShadow userData={{ hit: true }}>
        <boxGeometry args={[t.w, 0.34, 0.025]} />
        <meshStandardMaterial color="#18181b" />
        {highlight && <Edges color={hl} />}
      </mesh>
      <mesh position={[0, t.h - 0.17, 0.0135]}>
        <planeGeometry args={[t.w - 0.03, 0.31]} />
        <meshStandardMaterial color="#1e3a8a" emissive="#1d4ed8" emissiveIntensity={0.35} />
      </mesh>
    </group>
  )
}

/** Cámara domo: base y cúpula ahumada. */
export function DomeModel({ t, highlight, hl }: { t: DeviceType; highlight: boolean; hl: string }) {
  return (
    <group>
      <mesh position-y={t.h - 0.015} castShadow userData={{ hit: true }}>
        <cylinderGeometry args={[t.w / 2, t.w / 2, 0.03, 28]} />
        <meshStandardMaterial color={t.color} />
        {highlight && <Edges color={hl} />}
      </mesh>
      <mesh position-y={t.h - 0.03} rotation-x={Math.PI}>
        <sphereGeometry args={[t.w * 0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#111827" transparent opacity={0.85} metalness={0.4} roughness={0.15} />
      </mesh>
    </group>
  )
}
