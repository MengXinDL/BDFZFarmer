/**
 * 时间系统纯函数（设计文档 §6.14）
 * 游戏日与现实解耦；快进/略过等待收费 = max(5, ceil(跳过游戏天数 × 25)) money。
 */

export const DEFAULT_GAME_DAY_SECONDS = 600
export const FAST_FORWARD_COST_PER_DAY = 25
export const FAST_FORWARD_MIN_COST = 5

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
