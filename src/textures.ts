import * as THREE from 'three'
import { KIND_ABBR, KIND_COLOR } from './catalog'
import type { DeviceType } from './types'
import { portLayout } from './ports'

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

function drawPorts(c: CanvasRenderingContext2D, W: number, H: number, t: DeviceType, used: Map<number, string>) {
  c.fillStyle = t.color
  c.fillRect(0, 0, W, H)
  // orejas de montaje
  c.fillStyle = 'rgba(255,255,255,.08)'
  c.fillRect(0, 0, W * 0.03, H); c.fillRect(W * 0.97, 0, W * 0.03, H)
  c.fillStyle = 'rgba(255,255,255,.85)'
  c.font = `bold ${Math.round(H * 0.26)}px system-ui, sans-serif`
  c.textBaseline = 'middle'
  if (t.kind !== 'server') c.fillText(t.name.slice(0, 20), W * 0.05, H * 0.5)
  for (const [i, L] of portLayout(t).entries()) {
    const x = (L.u - L.w / 2) * W, y = (L.v - L.h / 2) * H, w = L.w * W, h = L.h * H
    const plug = used.get(i)
    c.fillStyle = L.kind === 'sfp' ? '#1e293b' : '#07090c'
    c.fillRect(x, y, w, h)
    c.strokeStyle = L.kind === 'sfp' ? '#94a3b8' : '#4b5563'
    c.lineWidth = Math.max(1, H * 0.015)
    c.strokeRect(x, y, w, h)
    if (plug) {
      c.fillStyle = plug
      c.fillRect(x + w * 0.12, y + h * 0.15, w * 0.76, h * 0.7)
      c.fillStyle = '#4ade80'
      c.fillRect(x + w * 0.1, y - h * 0.02, w * 0.22, h * 0.1)
    } else {
      c.fillStyle = L.kind === 'sfp' ? '#475569' : '#a37f12'
      c.fillRect(x + w * 0.25, y + h * 0.15, w * 0.5, h * 0.1)
    }
  }
  if (t.kind === 'ups') {
    c.fillStyle = '#0c4a6e'; c.fillRect(W * 0.62, H * 0.2, W * 0.16, H * 0.6)
    c.fillStyle = '#7dd3fc'; c.font = `bold ${Math.round(H * 0.3)}px monospace`; c.fillText('230V 100%', W * 0.625, H * 0.5)
    c.fillStyle = '#22c55e'; c.beginPath(); c.arc(W * 0.82, H * 0.5, H * 0.1, 0, Math.PI * 2); c.fill()
  }
  if (t.kind === 'server') {
    // bahías de discos a la izquierda, botón de encendido
    const rowsN = Math.max(1, Math.round(t.h / 0.0445))
    const bw = W * 0.07, bh = (H * 0.84) / rowsN
    for (let r = 0; r < rowsN; r++) for (let k = 0; k < 6; k++) {
      const x = W * 0.05 + k * (bw + W * 0.008), y = H * 0.08 + r * bh
      c.fillStyle = '#0b0e12'; c.fillRect(x, y + bh * 0.08, bw, bh * 0.84)
      c.fillStyle = '#3f4652'; c.fillRect(x + bw * 0.06, y + bh * 0.2, bw * 0.88, bh * 0.6)
      c.fillStyle = '#22c55e'; c.fillRect(x + bw * 0.78, y + bh * 0.3, bw * 0.1, bh * 0.14)
    }
    c.fillStyle = '#38bdf8'; c.beginPath(); c.arc(W * 0.6, H * 0.5, Math.min(H * 0.12, 14), 0, Math.PI * 2); c.fill()
  }
  if (t.kind === 'switch' || t.kind === 'router' || t.kind === 'nvr') {
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i ? '#22c55e' : '#38bdf8'
      c.beginPath(); c.arc(W * 0.24 + i * W * 0.014, H * 0.5, H * 0.06, 0, Math.PI * 2); c.fill()
    }
  }
}

/** Textura de la cara frontal (+Z). */
export function frontTex(t: DeviceType, used: Map<number, string> = new Map()): THREE.Texture | null {
  if (t.image) return imageTex(t.image)
  if (t.kind === 'switch' || t.kind === 'router' || t.kind === 'patch' || t.kind === 'nvr' || t.kind === 'ups' || t.kind === 'server') {
    const W = 1024, H = Math.max(96, Math.min(1024, Math.round((W * t.h) / t.w)))
    const sig = [...used].map(([k, v]) => k + v).join(',')
    return canvasTex(`f:${t.id}:${t.color}:${sig}`, W, H, (c) => drawPorts(c, W, H, t, used))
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
