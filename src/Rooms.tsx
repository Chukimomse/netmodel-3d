import { useMemo } from 'react'
import { segHit } from './geometry'
import { useStore } from './store'
import type { Wall } from './types'

interface Box { x0: number; x1: number; z0: number; z1: number; h: number }

/** Agrupa los muros conectados (edificios) y devuelve el rectángulo que ocupa cada grupo. */
export function buildingBoxes(walls: Wall[]): Box[] {
  const n = walls.length
  const parent = walls.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (segHit(walls[i].a, walls[i].b, walls[j].a, walls[j].b) !== null) parent[find(i)] = find(j)
  const groups = new Map<number, Wall[]>()
  walls.forEach((w, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), w]) })
  const out: Box[] = []
  for (const g of groups.values()) {
    if (g.length < 3) continue
    const xs = g.flatMap((w) => [w.a[0], w.b[0]]), zs = g.flatMap((w) => [w.a[1], w.b[1]])
    out.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), h: Math.max(...g.map((w) => w.height)) })
  }
  return out
}

/** Piso (losa) y techo de cada edificio dibujado con muros. */
export function FloorCeiling() {
  const walls = useStore((s) => s.project.walls)
  const show = useStore((s) => s.show)
  const view = useStore((s) => s.view)
  const boxes = useMemo(() => buildingBoxes(walls), [walls])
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
                <meshStandardMaterial color="#cbd5e1" roughness={0.9} transparent opacity={show.glass ? 0.25 : 0.92} depthWrite={!show.glass} />
              </mesh>
            )}
          </group>
        )
      })}
    </>
  )
}
