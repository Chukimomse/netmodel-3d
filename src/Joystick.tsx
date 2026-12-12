import { useEffect, useRef, useState } from 'react'
import { centerAll } from './actions'
import { navApi } from './Tools3D'

const R = 52 // radio del círculo grande (px)
const K = 20 // radio de la perilla

/**
 * Joystick de navegación: solo actúa si haces clic DENTRO del círculo y arrastras.
 * La perilla se mueve con el mouse y la cámara avanza en esa dirección, más rápido cuanto más lejos
 * del centro. Al soltar, la perilla vuelve al centro y la cámara se detiene.
 */
export default function Joystick() {
  const [k, setK] = useState<[number, number]>([0, 0])
  const vec = useRef<[number, number]>([0, 0])
  const active = useRef(false)
  const base = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0, last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (active.current) {
        const [x, y] = vec.current
        const m = Math.hypot(x, y)
        if (m > 0.08) {
          const s = dt * 2.2 * m // curva suave: poco recorrido = movimiento fino
          navApi.pan((x / m) * s * m, (-y / m) * s * m)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const move = (cx: number, cy: number) => {
    const r = base.current!.getBoundingClientRect()
    let x = cx - (r.left + r.width / 2), y = cy - (r.top + r.height / 2)
    const m = Math.hypot(x, y), max = R - K
    if (m > max) { x = (x / m) * max; y = (y / m) * max }
    setK([x, y])
    vec.current = [x / max, y / max]
  }
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const r = base.current!.getBoundingClientRect()
    if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > R) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    active.current = true
    move(e.clientX, e.clientY)
  }
  const up = () => { active.current = false; vec.current = [0, 0]; setK([0, 0]) }

  return (
    <div className="joy" aria-label="Navegación">
      <div ref={base} className={'joy-base' + (active.current ? ' on' : '')} onPointerDown={down}
        onPointerMove={(e) => active.current && move(e.clientX, e.clientY)} onPointerUp={up} onPointerCancel={up}
        title="Haz clic dentro del círculo y arrastra para moverte">
        <span className="joy-n">▲</span><span className="joy-s">▼</span><span className="joy-w">◀</span><span className="joy-e">▶</span>
        <div className="joy-knob" style={{ transform: `translate(${k[0]}px,${k[1]}px)` }} />
      </div>
      <div className="joy-side">
        <button onClick={() => navApi.zoom(0.74)} title="Acercar">＋</button>
        <button onClick={() => navApi.zoom(1.35)} title="Alejar">－</button>
        <button onClick={() => navApi.orbit(0.35)} title="Girar a la izquierda">⟲</button>
        <button onClick={() => navApi.orbit(-0.35)} title="Girar a la derecha">⟳</button>
        <button onClick={centerAll} title="Centrar (F)">◎</button>
      </div>
    </div>
  )
}
