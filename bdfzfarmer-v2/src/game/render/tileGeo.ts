import { BoxGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { BufferGeometry } from 'three'

/**
 * 浮岛共享几何（按圆角档位缓存，所有地块复用同一份，不逐格建几何）。
 * 缩小视野时圆角逐档收小（0.32 → 0.05）并降低细分，
 * 收到最小圆角后才进入精简档，直接换成 12 个三角面的纯方块。
 */
interface RadiusStep {
  r: number
  seg: number
}

const STEPS: RadiusStep[] = [
  { r: 0.32, seg: 5 },
  { r: 0.27, seg: 4 },
  { r: 0.22, seg: 4 },
  { r: 0.17, seg: 3 },
  { r: 0.12, seg: 2 },
  { r: 0.08, seg: 2 },
  { r: 0.05, seg: 1 },
]

/** 圆角开始收小的缩放、收到最小圆角的缩放（与精简档阈值对齐） */
const ZOOM_RADIUS_MAX = 0.9
const ZOOM_RADIUS_MIN = 0.68

export interface TileGeoSet {
  main: BufferGeometry
  belly: BufferGeometry
}

const cache = new Map<number, TileGeoSet>()

/** 当前缩放对应哪一档圆角（0 = 最饱满，末档 = 最小最省） */
export function tileRadiusStep(zoom: number): number {
  const t = Math.min(1, Math.max(0, (ZOOM_RADIUS_MAX - zoom) / (ZOOM_RADIUS_MAX - ZOOM_RADIUS_MIN)))
  return Math.round(t * (STEPS.length - 1))
}

export function tileGeoSet(step: number): TileGeoSet {
  const i = Math.max(0, Math.min(STEPS.length - 1, step))
  let set = cache.get(i)
  if (!set) {
    const { r, seg } = STEPS[i]!
    set = {
      main: new RoundedBoxGeometry(1.86, 0.76, 1.86, seg, r),
      belly: new RoundedBoxGeometry(1.62, 0.52, 1.62, Math.max(1, Math.min(seg, 3)), r * 0.78),
    }
    cache.set(i, set)
  }
  return set
}

let simpleGeo: BufferGeometry | null = null

/** 精简档共享方块（普通 BoxGeometry，仅 12 个三角面，顶面高度与主体一致） */
export function tileSimpleGeometry(): BufferGeometry {
  if (!simpleGeo) simpleGeo = new BoxGeometry(1.86, 0.76, 1.86)
  return simpleGeo
}
