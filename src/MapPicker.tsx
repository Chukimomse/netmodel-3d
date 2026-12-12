import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import { uid } from './geometry'
import { useStore } from './store'
import type { Building, Vec2, Wall } from './types'

const TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const ATTR = 'Imágenes © Esri, Maxar, Earthstar Geographics · Edificios © OpenStreetMap'
const MAX_SIDE = 1500

const mPerLat = 110540
const mPerLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

function lon2px(lon: number, z: number) { return ((lon + 180) / 360) * 256 * 2 ** z }
function lat2px(lat: number, z: number) {
  const s = Math.sin((lat * Math.PI) / 180)
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z
}

function loadImg(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => res(im)
    im.onerror = () => rej(new Error('tile'))
    im.src = url
  })
}

/** Descarga las teselas del recuadro y las une en una sola imagen recortada. */
async function captureImagery(b: L.LatLngBounds, onProgress: (k: number) => void) {
  const n = b.getNorth(), s = b.getSouth(), w = b.getWest(), e = b.getEast()
  let z = 19
  for (; z > 10; z--) if (lon2px(e, z) - lon2px(w, z) <= 2048 && lat2px(s, z) - lat2px(n, z) <= 2048) break
  const px0 = lon2px(w, z), px1 = lon2px(e, z), py0 = lat2px(n, z), py1 = lat2px(s, z)
  const tx0 = Math.floor(px0 / 256), tx1 = Math.floor(px1 / 256), ty0 = Math.floor(py0 / 256), ty1 = Math.floor(py1 / 256)
  const cv = document.createElement('canvas')
  cv.width = Math.round(px1 - px0)
  cv.height = Math.round(py1 - py0)
  const ctx = cv.getContext('2d')!
  const jobs: Promise<void>[] = []
  const total = (tx1 - tx0 + 1) * (ty1 - ty0 + 1)
  let done = 0
  for (let x = tx0; x <= tx1; x++)
    for (let y = ty0; y <= ty1; y++) {
      const url = TILE.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
      jobs.push(loadImg(url).then((im) => { ctx.drawImage(im, x * 256 - px0, y * 256 - py0); onProgress(++done / total) }))
    }
  await Promise.all(jobs)
  return cv.toDataURL('image/jpeg', 0.85)
}

/** Pide a OpenStreetMap (Overpass) los contornos de edificios del recuadro. */
async function fetchBuildings(b: L.LatLngBounds, lat0: number, lon0: number): Promise<Building[]> {
  const q = `[out:json][timeout:25];way["building"](${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()});out geom;`
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
  if (!r.ok) throw new Error('overpass')
  const j = await r.json() as { elements: { geometry?: { lat: number; lon: number }[]; tags?: Record<string, string> }[] }
  const kx = mPerLon(lat0)
  return j.elements.filter((el) => el.geometry && el.geometry.length > 3).map((el) => {
    const tags = el.tags ?? {}
    const h = parseFloat(tags.height ?? '') || (parseFloat(tags['building:levels'] ?? '') * 3) || 4
    const pts: Vec2[] = el.geometry!.slice(0, -1).map((g) => [+((g.lon - lon0) * kx).toFixed(2), +(-(g.lat - lat0) * mPerLat).toFixed(2)])
    return { id: 'b_' + uid(), pts, height: Math.min(80, h), name: tags.name }
  })
}

export function buildingToWalls(b: Building): Wall[] {
  return b.pts.map((a, i) => ({ id: uid(), a, b: b.pts[(i + 1) % b.pts.length], height: b.height, thickness: 0.2, loss: 12 }))
}

export default function MapPicker({ onClose }: { onClose: () => void }) {
  const div = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const rect = useRef<L.Rectangle | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [bounds, setBounds] = useState<L.LatLngBounds | null>(null)
  const [q, setQ] = useState('')
  const [withB, setWithB] = useState(true)
  const [asWalls, setAsWalls] = useState(false)
  const [status, setStatus] = useState('')
  const [tilesFail, setTilesFail] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const g = useStore.getState().project.ground
    const m = L.map(div.current!, { zoomControl: true }).setView(g?.lat ? [g.lat, g.lon!] : [-23.65, -70.4], g?.lat ? 17 : 5)
    const layer = L.tileLayer(TILE, { maxZoom: 19, attribution: ATTR }).addTo(m)
    let fails = 0
    layer.on('tileerror', () => { if (++fails > 3) setTilesFail(true) })
    map.current = m
    return () => { m.remove() }
  }, [])

  // Dibujo del recuadro con el mouse
  useEffect(() => {
    const m = map.current
    if (!m || !drawing) return
    m.dragging.disable()
    let start: L.LatLng | null = null
    const down = (e: L.LeafletMouseEvent) => { start = e.latlng; rect.current?.remove(); rect.current = L.rectangle(L.latLngBounds(start, start), { color: '#f97316', weight: 2 }).addTo(m) }
    const move = (e: L.LeafletMouseEvent) => { if (start) rect.current!.setBounds(L.latLngBounds(start, e.latlng)) }
    const up = (e: L.LeafletMouseEvent) => {
      if (!start) return
      const bb = L.latLngBounds(start, e.latlng)
      start = null
      setBounds(bb)
      setDrawing(false)
    }
    m.on('mousedown', down); m.on('mousemove', move); m.on('mouseup', up)
    return () => { m.off('mousedown', down); m.off('mousemove', move); m.off('mouseup', up); m.dragging.enable() }
  }, [drawing])

  const size = bounds ? { w: (bounds.getEast() - bounds.getWest()) * mPerLon(bounds.getCenter().lat), d: (bounds.getNorth() - bounds.getSouth()) * mPerLat } : null
  const tooBig = size && (size.w > MAX_SIDE || size.d > MAX_SIDE)

  const search = async () => {
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    if (m) return map.current!.setView([+m[1], +m[2]], 17)
    try {
      setStatus('Buscando…')
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q))
      const j = await r.json() as { lat: string; lon: string }[]
      if (!j.length) return setStatus('No encontré ese lugar.')
      map.current!.setView([+j[0].lat, +j[0].lon], 17)
      setStatus('')
    } catch { setStatus('La búsqueda no está disponible aquí. Escribe coordenadas: -23.65, -70.40') }
  }

  const importArea = async () => {
    if (!bounds || !size) return
    setBusy(true)
    const c = bounds.getCenter()
    try {
      setStatus('Descargando imagen satelital…')
      const image = await captureImagery(bounds, (k) => setStatus(`Descargando imagen satelital… ${Math.round(k * 100)}%`))
      let buildings: Building[] = []
      if (withB) {
        setStatus('Leyendo edificios de OpenStreetMap…')
        try { buildings = await fetchBuildings(bounds, c.lat, c.lng) } catch { setStatus('No se pudieron leer los edificios; se importa solo la imagen.') }
      }
      const s = useStore.getState()
      s.commit((p) => ({
        ...p,
        ground: { image, w: size.w, d: size.d, lat: c.lat, lon: c.lng, opacity: 1, source: 'Esri World Imagery' },
        buildings: asWalls ? [] : buildings,
        walls: asWalls ? [...p.walls, ...buildings.flatMap(buildingToWalls)] : p.walls,
      }))
      s.set({ view: '2d' })
      onClose()
    } catch {
      setStatus('No se pudo descargar la imagen. En el visor de Claude las imágenes externas están bloqueadas: usa la versión local (npm run dev) o "Subir imagen de plano".')
    } finally { setBusy(false) }
  }

  return (
    <div className="modal" onClick={onClose}>
      <div className="box map" onClick={(e) => e.stopPropagation()}>
        <h2>Seleccionar lugar del mapa</h2>
        <div className="row">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="Busca un lugar o pega coordenadas (lat, lon)" style={{ flex: 1 }} />
          <button onClick={search}>Buscar</button>
          <button className={drawing ? 'pri' : ''} onClick={() => setDrawing(!drawing)}>{drawing ? 'Arrastra en el mapa…' : 'Dibujar recuadro'}</button>
        </div>
        <div ref={div} className={'mapdiv' + (drawing ? ' drawing' : '')} />
        {tilesFail && <p className="warnbox">El mapa no carga aquí: el visor de Claude bloquea imágenes de otros sitios. Funciona en la versión local (npm run dev). Mientras tanto puedes usar "Subir imagen de plano" con una captura.</p>}
        {size && <p className={tooBig ? 'warnbox' : 'hint'}>Área: {size.w.toFixed(0)} × {size.d.toFixed(0)} m{tooBig ? ` · máximo ${MAX_SIDE} m por lado` : ''}</p>}
        <div className="row">
          <label className="fld chk"><input type="checkbox" checked={withB} onChange={(e) => setWithB(e.target.checked)} /><span>Traer edificios de OpenStreetMap en 3D</span></label>
          {withB && <label className="fld chk"><input type="checkbox" checked={asWalls} onChange={(e) => setAsWalls(e.target.checked)} /><span>Convertirlos en muros (afectan al Wi‑Fi)</span></label>}
        </div>
        {status && <p className="hint">{status}</p>}
        <div className="row">
          <button className="pri" disabled={!bounds || !!tooBig || busy} onClick={importArea}>Importar al proyecto</button>
          <button onClick={onClose}>Cancelar</button>
        </div>
        <p className="hint">La imagen se coloca como suelo a escala real, con el norte hacia arriba en la planta. Los edificios salen de OpenStreetMap: una foto satelital no trae alturas, así que se usa la altura registrada o 4 m.</p>
      </div>
    </div>
  )
}
