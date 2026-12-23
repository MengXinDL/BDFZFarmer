import { CanvasTexture, SRGBColorSpace } from 'three'

const frameCache = new Map<string, CanvasTexture>()
const priceCache = new Map<string, CanvasTexture>()
const badgeCache = new Map<string, CanvasTexture>()

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** 圆角方框描边贴图（选中/悬停/待购虚影框） */
export function getFrameTexture(color: string): CanvasTexture {
  const hit = frameCache.get(color)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.strokeStyle = color
  ctx.lineWidth = 7
  ctx.lineJoin = 'round'
  roundRect(ctx, 6, 6, 116, 116, 22)
  ctx.stroke()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  frameCache.set(color, tex)
  return tex
}

/** 价格气泡（Sprite） */
export function getPriceTexture(text: string, accent = '#7c96b4'): CanvasTexture {
  const key = `${text}|${accent}`
  const hit = priceCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 96
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 96)
  ctx.fillStyle = '#fff8e2'
  ctx.strokeStyle = accent
  ctx.lineWidth = 5
  roundRect(ctx, 8, 8, 240, 80, 26)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#4a3018'
  ctx.font = '700 44px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 50)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  priceCache.set(key, tex)
  return tex
}

/** 圆形徽章（博导头顶 ! / …） */
export function getBadgeTexture(text: string, bg = '#ffd45a', fg = '#4a3600'): CanvasTexture {
  const key = `${text}|${bg}|${fg}`
  const hit = badgeCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(64, 64, 54, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.fillStyle = fg
  ctx.font = '800 72px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 68)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  badgeCache.set(key, tex)
  return tex
}
