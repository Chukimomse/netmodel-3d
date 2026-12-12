import * as THREE from 'three'
import { KIND_ABBR, KIND_COLOR } from './catalog'
import type { DeviceType } from './types'

const cache = new Map<string, THREE.Texture>()

function canvasTex(key: string, W: number, H: number, draw: (c: CanvasRenderingContext2D) => void) {
  const hit = cache.get(key)
  if (hit) return hit
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d')!
  draw(ctx)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  cache.set(key, t)
  return t
}

function imageTex(url: string) {
  const hit = cache.get(url)
  if (hit) return hit
  const t = new THREE.TextureLoader().load(url)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  cache.set(url, t)
  return t
}

function drawPorts(c: CanvasRenderingContext2D, W: number, H: number, t: DeviceType, fiber: boolean) {
  c.fillStyle = t.color
  c.fillRect(0, 0, W, H)
  c.fillStyle = 'rgba(255,255,255,.85)'
  c.font = `bold ${Math.round(H * 0.32)}px system-ui, sans-serif`
  c.textBaseline = 'middle'
  c.fillText(t.name.slice(0, 18), W * 0.02, H * 0.5)
  const n = t.ports ?? 8
  const rows = n > 12 ? 2 : 1
  const cols = Math.ceil(n / rows)
  const x0 = W * 0.3, area = W * 0.66
  const cw = area / cols, rh = (H * 0.8) / rows
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < cols; i++) {
      const x = x0 + i * cw + cw * 0.12, y = H * 0.1 + r * rh + rh * 0.12
      c.fillStyle = fiber ? '#1e3a8a' : '#0b0d10'
      c.fillRect(x, y, cw * 0.76, rh * 0.76)
      c.fillStyle = fiber ? '#93c5fd' : '#d4a017'
      c.fillRect(x + cw * 0.2, y + rh * 0.15, cw * 0.36, rh * 0.12)
    }
  if (t.kind === 'switch' || t.kind === 'router') {
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#22c55e' : '#84cc16'
      c.fillRect(W * 0.24 + i * W * 0.012, H * 0.4, W * 0.006, H * 0.2)
    }
  }
}

/** Textura de la cara frontal (+Z). */
export function frontTex(t: DeviceType): THREE.Texture | null {
  if (t.image) return imageTex(t.image)
  if (t.kind === 'switch' || t.kind === 'router' || t.kind === 'patch') {
    const W = 1024, H = Math.max(64, Math.min(1024, Math.round((W * t.h) / t.w)))
    return canvasTex(`f:${t.id}:${t.color}`, W, H, (c) => drawPorts(c, W, H, t, t.id.startsWith('odf')))
  }
  if (t.kind === 'ptp') {
    return canvasTex(`f:${t.id}`, 256, 256, (c) => {
      c.fillStyle = t.color; c.fillRect(0, 0, 256, 256)
      c.strokeStyle = '#cbd5e1'; c.lineWidth = 10
      for (const r of [40, 80, 115]) { c.beginPath(); c.arc(128, 128, r, 0, Math.PI * 2); c.stroke() }
      c.fillStyle = '#475569'; c.font = 'bold 34px system-ui'; c.textAlign = 'center'; c.fillText('5 GHz', 128, 140)
    })
  }
  return null
}

/** Textura de la cara superior (+Y): es el símbolo que se ve en la vista de planta 2D. */
export function topTex(t: DeviceType): THREE.Texture | null {
  if (t.image) return imageTex(t.image)
  if (t.kind === 'rack') return null
  if (t.kind === 'ap') {
    return canvasTex(`t:${t.id}`, 256, 256, (c) => {
      c.fillStyle = t.color; c.fillRect(0, 0, 256, 256)
      c.strokeStyle = '#10b981'; c.lineWidth = 16; c.lineCap = 'round'
      for (const r of [30, 62, 94]) { c.beginPath(); c.arc(128, 170, r, -Math.PI * 0.8, -Math.PI * 0.2); c.stroke() }
      c.fillStyle = '#10b981'; c.beginPath(); c.arc(128, 170, 12, 0, Math.PI * 2); c.fill()
    })
  }
  return canvasTex(`t:${t.id}:${t.color}`, 256, 256, (c) => {
    c.fillStyle = t.color; c.fillRect(0, 0, 256, 256)
    c.fillStyle = KIND_COLOR[t.kind]; c.fillRect(0, 0, 256, 36)
    c.fillStyle = '#fff'; c.font = 'bold 72px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(KIND_ABBR[t.kind], 128, 146)
  })
}

/** Reduce una foto a máx. 512 px y la devuelve como data URL JPEG + proporción alto/ancho. */
export function shrinkImage(file: Blob): Promise<{ url: string; ratio: number }> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 512 / Math.max(img.width, img.height))
      const cv = document.createElement('canvas')
      cv.width = Math.round(img.width * k)
      cv.height = Math.round(img.height * k)
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
      URL.revokeObjectURL(url)
      res({ url: cv.toDataURL('image/jpeg', 0.85), ratio: img.height / img.width })
    }
    img.onerror = rej
    img.src = url
  })
}
