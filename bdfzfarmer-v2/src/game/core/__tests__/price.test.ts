import { describe, expect, it } from 'vitest'
import {
  CENTER_MIN_DISTANCE,
  canEstablishCenter,
  centerEstablishCost,
  landPriceFactor,
  landQualityScore,
  unlockBaseCost,
  unlockCost,
} from '@/game/core/price'
import { getLandTypeFromPos } from '@/game/core/land'
import { getPosMoisture, getPosTemperature, shapeMoisture } from '@/game/core/noise'

const origin = { x: 0, y: 0, tier: 1 }

describe('湿度分布整形（v0.9）', () => {
  it('shapeMoisture 保持 0.5 不动、把两端往中间压、值域仍在 [0,1]', () => {
    expect(shapeMoisture(0.5)).toBeCloseTo(0.5, 10)
    expect(shapeMoisture(0.85)).toBeLessThan(0.85)
    expect(shapeMoisture(0.85)).toBeGreaterThan(0.5)
    expect(shapeMoisture(0.15)).toBeGreaterThan(0.15)
    expect(shapeMoisture(0.15)).toBeLessThan(0.5)
    expect(shapeMoisture(0)).toBeGreaterThanOrEqual(0)
    expect(shapeMoisture(1)).toBeLessThan(1)
    expect(shapeMoisture(1)).toBeGreaterThan(0.999)
  })

  it('实际世界地图中 NORMAL 档占比约一半，ARID+FLOODED 明显减少', () => {
    const bins = [0, 0, 0, 0, 0]
    let total = 0
    for (let x = -150; x < 150; x += 2) {
      for (let y = -150; y < 150; y += 2) {
        const m = getPosMoisture(2026, x, y)
        const i = m < 0.2 ? 0 : m < 0.4 ? 1 : m < 0.6 ? 2 : m < 0.8 ? 3 : 4
        bins[i]++
        total++
      }
    }
    const pct = bins.map((b) => b / total)
    expect(pct[2]).toBeGreaterThan(0.45) // NORMAL 适中
    expect(pct[0] + pct[4]).toBeLessThan(0.1) // 极干 + 水浸
    expect(pct[0]).toBeGreaterThan(0) // 极端地形仍可达
    expect(getLandTypeFromPos(2026, 0, 0)).toBeGreaterThan(0)
  })
})

describe('地价：多项式上涨 + 土地质量浮动', () => {
  it('基础价是距离的多项式（无指数），随距离单调上升', () => {
    let prev = -1
    for (let d = 0; d <= 30; d++) {
      const c = unlockBaseCost(d, 1)
      expect(c).toBeGreaterThan(prev)
      expect(c).toBeCloseTo(1000 + 1300 * d + 440 * d * d, 10)
      prev = c
    }
    // 二次增长而非指数爆炸：30 格基础价仍只有几千
    expect(unlockBaseCost(30, 1)).toBeLessThan(5_000_000)
  })

  it('中心阶梯系数：第 2/3 个中心的地价更贵', () => {
    const d = 5
    const b1 = 1000 + 1300 * d + 440 * d * d
    expect(unlockBaseCost(d, 1)).toBeCloseTo(b1, 10)
    expect(unlockBaseCost(d, 2)).toBeCloseTo(b1 * 1.5, 10)
    expect(unlockBaseCost(d, 3)).toBeCloseTo(b1 * 2, 10)
  })

  it('土地质量：适温适中湿最贵，极端冷热/干湿更便宜', () => {
    const best = landPriceFactor(1.5, 0.5)
    const cold = landPriceFactor(-0.5, 0.5)
    const desert = landPriceFactor(3.4, 0.05)
    const burning = landPriceFactor(3.6, 0.95)
    expect(best).toBeCloseTo(1.6, 2)
    expect(cold).toBeLessThan(best)
    expect(desert).toBeLessThan(best)
    expect(burning).toBeLessThan(best)
    expect(landPriceFactor(-1, 0)).toBeGreaterThanOrEqual(0.75)
    expect(landQualityScore(1.5, 0.5)).toBeCloseTo(1, 5)
  })

  it('unlockCost 按最近中心计算并取整到 1（v0.20 尺度）', () => {
    const c = unlockCost(1, 0, origin, 1.5, 0.5)
    expect(c % 1).toBe(0)
    expect(c).toBe(4384) // 2740 × 1.6 = 4384
    const far = unlockCost(10, 0, origin, 1.5, 0.5)
    expect(far).toBeGreaterThan(c)
    // 同样的相对位置，若中心在 (20,0) tier 2，价格用新中心距离与阶梯
    const aroundNew = unlockCost(21, 0, { x: 20, y: 0, tier: 2 }, 1.5, 0.5)
    expect(aroundNew).toBe(round1(unlockBaseCost(1, 2) * 1.6))
  })
})

function round1(v: number) {
  return Math.round(v)
}

describe('远方新中心', () => {
  it('距离不足时不允许开辟，至少 12 格', () => {
    expect(canEstablishCenter(CENTER_MIN_DISTANCE - 1)).toBe(false)
    expect(canEstablishCenter(CENTER_MIN_DISTANCE)).toBe(true)
  })

  it('距离越远越贵，且新建中心数量越多整体越贵', () => {
    const near = centerEstablishCost(15, 0)
    const far = centerEstablishCost(30, 0)
    expect(far).toBeGreaterThan(near)
    expect(near % 1).toBe(0)
    // 第一个新建中心（existing=1，因为已有初始中心）
    const second = centerEstablishCost(15, 1)
    const third = centerEstablishCost(15, 2)
    expect(second).toBeGreaterThan(near)
    expect(third).toBeGreaterThan(second)
    expect(second).toBeCloseTo(round10((133000 + 6700 * 15 + 110 * 225) * 1.5), 10)
  })

  it('真实坐标下的解锁价格与地形一致（陆地非零、均可负担范围内）', () => {
    for (let x = 1; x <= 6; x++) {
      const t = getPosTemperature(2026, x, 0)
      const m = getPosMoisture(2026, x, 0)
      const cost = unlockCost(x, 0, origin, t, m)
      expect(cost).toBeGreaterThan(0)
      expect(cost).toBeLessThan(1_000_000)
    }
  })
})

function round10(v: number) {
  return Math.round(v)
}
