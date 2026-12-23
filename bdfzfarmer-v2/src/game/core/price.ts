/**
 * 浮岛地价、土地质量浮动与远方分中心费用（§6.15）
 * 全部为纯函数，便于单测与存档迁移。
 *
 * 地价 = 多项式基础价（距最近中心距离） × 土地质量系数 × 中心阶梯系数
 * 新中心 = 固定建设费 + 距离费，再乘「第几个中心」的递增系数
 */

export interface CenterLike {
  x: number
  y: number
  /** 第几个中心（1 = 初始中心，2 = 第一个新建中心…） */
  tier: number
}

// v0.20 全尺度 ×1000（相对 v0.19 的 1 / 1.3 / 0.44）
export const UNLOCK_BASE = 1000
export const UNLOCK_LINEAR = 1300
export const UNLOCK_QUAD = 440

/** 土地质量 → 价格浮动范围 0.75 ~ 1.60 */
export const LAND_PRICE_MIN = 0.65
export const LAND_PRICE_SPAN = 0.95

/** 新中心建设：固定费 + 每格距离费（多项式：线性项 + 小二次项） */
// v0.20 全尺度 ×1000（相对 v0.19 的 133 / 6.7 / 0.11）
export const CENTER_BASE_FEE = 133000
export const CENTER_DISTANCE_FEE = 6700
export const CENTER_DISTANCE_QUAD = 110
/** 第 n 个中心的递增系数：1 + 0.5 × (n - 1) */
export const CENTER_TIER_STEP = 0.5
/** 新中心与最近已有中心的最小距离（格） */
export const CENTER_MIN_DISTANCE = 12

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function roundTo(v: number, step: number): number {
  return Math.round(v / step) * step
}

/** 距最近中心 d 格、该中心 tier 时的基础地价（不含土地质量） */
export function unlockBaseCost(distance: number, tier: number): number {
  const d = Math.max(0, distance)
  const poly = UNLOCK_BASE + UNLOCK_LINEAR * d + UNLOCK_QUAD * d * d
  const tierFactor = 1 + CENTER_TIER_STEP * Math.max(0, tier - 1)
  return poly * tierFactor
}

/** 土地质量评分 0~1（温度峰值 1.5、湿度峰值 0.5；越不适宜越便宜） */
export function landQualityScore(temp: number, moist: number): number {
  const tempScore = clamp(1 - Math.abs(temp - 1.5) / 2.2, 0.3, 1)
  const moistScore = clamp(1 - Math.abs(moist - 0.5) / 0.42, 0.35, 1)
  return tempScore * moistScore
}

/** 土地质量价格系数：好地贵、盐碱/冻土/熔岩便宜 */
export function landPriceFactor(temp: number, moist: number): number {
  return Math.round((LAND_PRICE_MIN + LAND_PRICE_SPAN * landQualityScore(temp, moist)) * 100) / 100
}

/** 解锁某格的价格（取最近中心 + 该格温湿度） */
export function unlockCost(
  x: number,
  y: number,
  nearestCenter: CenterLike,
  temp: number,
  moist: number,
): number {
  const d = Math.hypot(x - nearestCenter.x, y - nearestCenter.y)
  return Math.max(1000, roundTo(unlockBaseCost(d, nearestCenter.tier) * landPriceFactor(temp, moist), 1))
}

/** 是否允许在此处开辟新中心（离最近中心至少 CENTER_MIN_DISTANCE 格） */
export function canEstablishCenter(distanceToNearest: number): boolean {
  return distanceToNearest >= CENTER_MIN_DISTANCE
}

/** 开辟新中心的费用：距离最近中心越远越贵，且第 n 个中心整体更贵 */
export function centerEstablishCost(distanceToNearest: number, existingCenterCount: number): number {
  const d = Math.max(0, distanceToNearest)
  const distanceFee = CENTER_DISTANCE_FEE * d + CENTER_DISTANCE_QUAD * d * d
  const tierFactor = 1 + CENTER_TIER_STEP * existingCenterCount
  return Math.max(1000, roundTo((CENTER_BASE_FEE + distanceFee) * tierFactor, 1))
}
