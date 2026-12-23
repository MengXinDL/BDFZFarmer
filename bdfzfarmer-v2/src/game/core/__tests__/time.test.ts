import { describe, expect, it } from 'vitest'
import { fastForwardCost, gameDaysToRealSeconds, realSecondsToGameDays, SCENE_TIME_SCALE } from '@/game/core/time'

describe('时间系统', () => {
  it('快进收费 = max(5, ceil(跳过天数 × 25))', () => {
    expect(fastForwardCost(0)).toBe(5)
    expect(fastForwardCost(-3)).toBe(5)
    expect(fastForwardCost(0.1)).toBe(5)
    expect(fastForwardCost(0.2)).toBe(5)
    expect(fastForwardCost(0.21)).toBe(6)
    expect(fastForwardCost(1)).toBe(25)
    expect(fastForwardCost(2.4)).toBe(60)
    expect(fastForwardCost(10)).toBe(250)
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
})
