import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { addCeilingLights } from './actions'
import { buildingBoxes } from './geometry'
export { buildingBoxes }
import { useStore } from './store'

/** Piso (losa) y techo de cada edificio dibujado con muros. */
export function FloorCeiling() {
  const walls = useStore((s) => s.project.walls)
  const show = useStore((s) => s.show)
  const view = useStore((s) => s.view)
  const boxes = useMemo(() => buildingBoxes(walls), [walls])
  // al activar el techo, cada recinto sin luces recibe sus luces (luego se pueden mover o borrar)
  useEffect(() => {
    if (!show.ceiling) return
    const lights = useStore.getState().project.lights ?? []
    for (const b of boxes) {
      if (lights.some((l) => l.x >= b.x0 && l.x <= b.x1 && l.z >= b.z0 && l.z <= b.z1)) continue
      addCeilingLights([[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]], b.h)
    }
  }, [show.ceiling, boxes])
  return (
    <>
      {boxes.map((b, i) => {
        const w = b.x1 - b.x0 + 0.3, d = b.z1 - b.z0 + 0.3, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
        return (
          <group key={i}>
            {show.floor && (
              <mesh position={[cx, -0.06, cz]} receiveShadow raycast={() => null}>
                <boxGeometry args={[w, 0.12, d]} />
                <meshStandardMaterial color="#59616d" roughness={0.95} />
              </mesh>
            )}
            {show.ceiling && view === '3d' && (
              <mesh position={[cx, b.h + 0.04, cz]} castShadow raycast={() => null}>
                <boxGeometry args={[w, 0.08, d]} />
                <CeilMat top={b.h + 0.08} glass={show.glass} />
              </mesh>
            )}
          </group>
        )
      })}
    </>
  )
}

/** Material del techo: translúcido cuando la cámara está por encima, para ver el interior. */
function CeilMat({ top, glass }: { top: number; glass: boolean }) {
  const m = useRef<THREE.MeshStandardMaterial>(null)
  useFrame(({ camera }) => {
    if (!m.current) return
    const o = glass ? 0.25 : camera.position.y > top ? 0.18 : 0.95
    if (m.current.opacity !== o) { m.current.opacity = o; m.current.depthWrite = o > 0.9 }
  })
  return <meshStandardMaterial ref={m} color="#cbd5e1" roughness={0.9} transparent opacity={0.95} />
}
