import { Edges } from '@react-three/drei'
import { useMemo } from 'react'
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
export function RackModel({ t, highlight, hl, glass }: { t: DeviceType; highlight: boolean; hl: string; glass: boolean }) {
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
      {/* volumen invisible para seleccionar y arrastrar */}
      <mesh position-y={t.h / 2} userData={{ hit: true }}>
        <boxGeometry args={[t.w, t.h, t.d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        {highlight && <Edges color={hl} />}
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
      <mesh position={[0, U / 2, t.d / 2 - 0.002]}>
        <boxGeometry args={[t.w, U, 0.004]} />
        <meshStandardMaterial color={t.color} metalness={0.5} roughness={0.45} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (t.w / 2 + 0.0085), U / 2, t.d / 2 - 0.004]}>
          <boxGeometry args={[0.017, U, 0.003]} />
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
