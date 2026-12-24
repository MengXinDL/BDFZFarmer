import { describe, expect, it } from 'vitest'
import {
  fastForwardCost,
  gameDaysToRealSeconds,
  OFFLINE_EFFECTIVE_CAP_SECONDS,
  OFFLINE_FULL_SPEED_SECONDS,
  offlineEffectiveSeconds,
  offlineRateFactor,
  realSecondsToGameDays,
  SCENE_TIME_SCALE,
} from '@/game/core/time'

describe('时间系统', () => {
  it('快进收费 = max(1000, ceil(跳过天数 × 3000))（v0.20 尺度）', () => {
    expect(fastForwardCost(0)).toBe(1000)
    expect(fastForwardCost(-3)).toBe(1000)
    expect(fastForwardCost(0.1)).toBe(1000)
    expect(fastForwardCost(0.33)).toBe(1000)
    expect(fastForwardCost(0.35)).toBe(1050)
    expect(fastForwardCost(1)).toBe(3000)
    expect(fastForwardCost(2.4)).toBe(7200)
    expect(fastForwardCost(10)).toBe(30000)
  })

  it('默认 1 游戏日 = 600 现实秒（10 分钟）', () => {
    expect(realSecondsToGameDays(600, 600)).toBe(1)
    expect(realSecondsToGameDays(300, 600)).toBe(0.5)
    expect(gameDaysToRealSeconds(1, 600)).toBe(600)
  })

  it('实验室慢放 0.2×：同样现实时间只推进 0.2 倍游戏日', () => {
    expect(SCENE_TIME_SCALE.lab).toBe(0.2)
    expect(realSecondsToGameDays(600, 600, SCENE_TIME_SCALE.lab)).toBeCloseTo(0.2, 10)
    expect(gameDaysToRealSeconds(1, 600, 0.2)).toBe(3000)
  })

  it('用户倍速与场景慢放直接相乘', () => {
    expect(realSecondsToGameDays(60, 600, 2)).toBeCloseTo(0.2, 10)
    expect(realSecondsToGameDays(60, 600, 4 * 0.2)).toBeCloseTo(0.08, 10)
  })

  it('非法输入安全返回', () => {
    expect(realSecondsToGameDays(100, 0)).toBe(0)
    expect(gameDaysToRealSeconds(1, 600, 0)).toBe(Infinity)
  })

  it('离线结算：收益折算为 0.1，4 小时后衰减，渐近上限 1.2h', () => {
    const H = 3600
    // 非法/极短
    expect(offlineEffectiveSeconds(0)).toBe(0)
    expect(offlineEffectiveSeconds(-10)).toBe(0)
    expect(offlineEffectiveSeconds(Number.NaN)).toBe(0)
    // 4h 内按 1:1 再 ×0.1
    expect(offlineEffectiveSeconds(30)).toBe(3)
    expect(offlineEffectiveSeconds(OFFLINE_FULL_SPEED_SECONDS)).toBeCloseTo(OFFLINE_FULL_SPEED_SECONDS * 0.1, 6)
    expect(offlineRateFactor(OFFLINE_FULL_SPEED_SECONDS)).toBeCloseTo(0.1, 6)
    // 超过 4h：继续累计但小于真实时长
    const e8 = offlineEffectiveSeconds(8 * H)
    const e12 = offlineEffectiveSeconds(12 * H)
    const e24 = offlineEffectiveSeconds(24 * H)
    const e72 = offlineEffectiveSeconds(72 * H)
    expect(e8).toBeGreaterThan(4 * H * 0.1)
    expect(e8).toBeLessThan(8 * H * 0.1)
    expect(e12).toBeGreaterThan(e8)
    expect(e24).toBeGreaterThan(e12)
    expect(e72).toBeGreaterThanOrEqual(e24)
    // 渐近上限 1.2h
    expect(OFFLINE_EFFECTIVE_CAP_SECONDS).toBeCloseTo(1.2 * H, 6)
    expect(e72).toBeLessThan(OFFLINE_EFFECTIVE_CAP_SECONDS)
    expect(e72).toBeCloseTo(OFFLINE_EFFECTIVE_CAP_SECONDS, -2)
    // 瞬时速率从 0.1 逐渐衰减到 0
    expect(offlineRateFactor(8 * H)).toBeCloseTo(0.1 * Math.exp(-0.5), 6)
    expect(offlineRateFactor(24 * H)).toBeLessThan(0.1)
    expect(offlineRateFactor(24 * H)).toBeGreaterThan(0)
  })
})
