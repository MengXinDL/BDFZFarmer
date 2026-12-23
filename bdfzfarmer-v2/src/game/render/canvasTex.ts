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

// ---------- 缩略聚合用的作物类型图标 / 实验室小标志（v0.20） ----------
const aggIconCache = new Map<string, CanvasTexture>()
let labMarkTex: CanvasTexture | null = null

/** 作物类型图标：奶白描边圆徽章 + 作物主题色 + 短名（如「小麦」「籼稻」）；多种作物则并排都标 */
export function getCropIconTexture(label: string, color: string): CanvasTexture {
  const key = `${label}|${color}`
  const hit = aggIconCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 160
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 160, 160)
  // 底部柔和投影
  ctx.fillStyle = 'rgba(60, 36, 12, 0.22)'
  ctx.beginPath()
  ctx.ellipse(80, 146, 44, 9, 0, 0, Math.PI * 2)
  ctx.fill()
  // 外圈奶白边
  ctx.beginPath()
  ctx.arc(78, 76, 66, 0, Math.PI * 2)
  ctx.fillStyle = '#fff7df'
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = '#6b4423'
  ctx.stroke()
  // 内圈主题色
  ctx.beginPath()
  ctx.arc(78, 76, 52, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  // 短名
  ctx.fillStyle = '#fffdf5'
  ctx.font = '900 40px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label.slice(0, 2), 78, 79)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  aggIconCache.set(key, tex)
  return tex
}

/** 实验室小标志：奶白圆徽章上一只蓝色锥形瓶（不单独框选实验室，挂在相邻试验田中间） */
export function getLabMarkTexture(): CanvasTexture {
  if (labMarkTex) return labMarkTex
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.beginPath()
  ctx.arc(62, 60, 48, 0, Math.PI * 2)
  ctx.fillStyle = '#f2fbff'
  ctx.fill()
  ctx.lineWidth = 7
  ctx.strokeStyle = '#3b78a8'
  ctx.stroke()
  // 锥形瓶
  ctx.strokeStyle = '#2f6f9e'
  ctx.fillStyle = '#bfe8ff'
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(52, 34)
  ctx.lineTo(72, 34)
  ctx.moveTo(56, 34)
  ctx.lineTo(56, 52)
  ctx.lineTo(40, 78)
  ctx.quadraticCurveTo(36, 86, 46, 86)
  ctx.lineTo(78, 86)
  ctx.quadraticCurveTo(88, 86, 84, 78)
  ctx.lineTo(68, 52)
  ctx.lineTo(68, 34)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(47, 70)
  ctx.lineTo(77, 70)
  ctx.lineTo(83, 80)
  ctx.quadraticCurveTo(86, 85, 78, 85)
  ctx.lineTo(46, 85)
  ctx.quadraticCurveTo(38, 85, 41, 80)
  ctx.closePath()
  ctx.fillStyle = '#7cc8f2'
  ctx.fill()
  // 气泡
  ctx.beginPath()
  ctx.arc(55, 62, 4, 0, Math.PI * 2)
  ctx.arc(67, 55, 3, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  labMarkTex = tex
  return tex
}
