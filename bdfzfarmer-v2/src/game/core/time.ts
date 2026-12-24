/**
 * 时间系统纯函数（设计文档 §6.14）
 * 游戏日与现实解耦；快进/略过等待收费 = max(1000, ceil(跳过游戏天数 × 3000)) money（v0.20 全尺度 ×1000）。
 */

export const DEFAULT_GAME_DAY_SECONDS = 600
export const FAST_FORWARD_COST_PER_DAY = 3000
export const FAST_FORWARD_MIN_COST = 1000

export function fastForwardCost(daysSkipped: number): number {
  if (!Number.isFinite(daysSkipped) || daysSkipped <= 0) return FAST_FORWARD_MIN_COST
  return Math.max(FAST_FORWARD_MIN_COST, Math.ceil(daysSkipped * FAST_FORWARD_COST_PER_DAY))
}

/** 现实秒 → 游戏日（乘以用户倍速与场景慢放） */
export function realSecondsToGameDays(realSeconds: number, gameDaySeconds: number, timeScale = 1): number {
  if (gameDaySeconds <= 0) return 0
  return (realSeconds * timeScale) / gameDaySeconds
}

/** 游戏日 → 现实秒（用于展示等待时间） */
export function gameDaysToRealSeconds(gameDays: number, gameDaySeconds: number, timeScale = 1): number {
  if (timeScale <= 0) return Infinity
  return (gameDays * gameDaySeconds) / timeScale
}

/** 场景慢放系数：浮岛 1×，实验室内 0.2× */
export const SCENE_TIME_SCALE = {
  map: 1,
  lab: 0.2,
} as const

// ---------- 离线结算（v0.16）：长时间可挂机，但速率逐渐减慢 ----------

/** 离线前 4 小时按全速结算（基础时长） */
export const OFFLINE_FULL_SPEED_SECONDS = 4 * 3600
/** 超出部分按指数衰减，时间常数 8 小时（基础等效上限约 12 小时） */
export const OFFLINE_DECAY_TAU_SECONDS = 8 * 3600
/** 基础等效时长渐近上限：4h + 8h = 12h */
export const OFFLINE_BASE_CAP_SECONDS = OFFLINE_FULL_SPEED_SECONDS + OFFLINE_DECAY_TAU_SECONDS
/** 挂机收益系数：离线结算折算为十分之一（v0.22） */
export const OFFLINE_YIELD_FACTOR = 0.1
/** 折算后的等效结算时长渐近上限（1.2h） */
export const OFFLINE_EFFECTIVE_CAP_SECONDS = OFFLINE_BASE_CAP_SECONDS * OFFLINE_YIELD_FACTOR

/**
 * 离线现实秒 → 等效结算秒（已乘挂机收益系数 0.1）：
 * - 0~4h：全速（1:1），再乘 0.1
 * - 超过 4h：基础部分有效速率 = e^(-超出/8h)，再乘 0.1
 *   （基础渐近 12h，折算后渐近 1.2h）
 */
export function offlineEffectiveSeconds(realSeconds: number): number {
  if (!Number.isFinite(realSeconds) || realSeconds <= 0) return 0
  let raw: number
  if (realSeconds <= OFFLINE_FULL_SPEED_SECONDS) {
    raw = realSeconds
  } else {
    const over = realSeconds - OFFLINE_FULL_SPEED_SECONDS
    raw = OFFLINE_FULL_SPEED_SECONDS + OFFLINE_DECAY_TAU_SECONDS * (1 - Math.exp(-over / OFFLINE_DECAY_TAU_SECONDS))
  }
  return raw * OFFLINE_YIELD_FACTOR
}

/** 离线结算时的实时收益速率倍率（相对全速，0~0.1） */
export function offlineRateFactor(realSeconds: number): number {
  if (!Number.isFinite(realSeconds) || realSeconds <= 0) return OFFLINE_YIELD_FACTOR
  if (realSeconds <= OFFLINE_FULL_SPEED_SECONDS) return OFFLINE_YIELD_FACTOR
  const over = realSeconds - OFFLINE_FULL_SPEED_SECONDS
  return OFFLINE_YIELD_FACTOR * Math.exp(-over / OFFLINE_DECAY_TAU_SECONDS)
}
