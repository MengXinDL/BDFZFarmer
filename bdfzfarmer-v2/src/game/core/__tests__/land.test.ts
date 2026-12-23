import { describe, expect, it, beforeEach } from 'vitest'
import { clearNoiseCache, createWorldNoise, getPosMoisture, getPosTemperature, getWorldNoise } from '@/game/core/noise'
import {
  combineLandType,
  getLandTypeFromPos,
  getLandTypeFromValues,
  getMoisture,
  getTemperature,
} from '@/game/core/land'
import {
  LandTypes,
  MOISTURE_RANGE,
  Moistures,
  TEMPERATURE_RANGE,
  Temperatures,
} from '@/game/core/landTypes'
import { LAND_INFOS } from '@/game/config/landInfo'

describe('温湿度双噪声', () => {
  beforeEach(() => clearNoiseCache())

  it('同一 seed 完全确定，可复现', () => {
    const a = createWorldNoise(2026)
    const b = createWorldNoise(2026)
    for (const [x, y] of [
      [0, 0],
      [7, -3],
      [-25, 41],
      [120, 120],
    ] as const) {
      expect(a.getMoisture(x, y)).toBe(b.getMoisture(x, y))
      expect(a.getTemperature(x, y)).toBe(b.getTemperature(x, y))
      expect(getPosMoisture(2026, x, y)).toBe(a.getMoisture(x, y))
      expect(getPosTemperature(2026, x, y)).toBe(a.getTemperature(x, y))
    }
  })

  it('不同 seed 产生不同世界', () => {
    let diff = false
    for (let x = 0; x < 30 && !diff; x++) {
      if (getPosMoisture(1, x, 0) !== getPosMoisture(2, x, 0)) diff = true
    }
    expect(diff).toBe(true)
  })

  it('噪声值域：温度 [-1,4)，湿度 [0,1)', () => {
    const n = getWorldNoise(42)
    for (let x = -30; x <= 30; x += 3) {
      for (let y = -30; y <= 30; y += 3) {
        const t = n.getTemperature(x, y)
        const m = n.getMoisture(x, y)
        expect(t).toBeGreaterThanOrEqual(-1)
        expect(t).toBeLessThan(4)
        expect(m).toBeGreaterThanOrEqual(0)
        expect(m).toBeLessThan(1)
      }
    }
  })
})

describe('25 种地形编码', () => {
  it('位编码可组合/还原', () => {
    const t = combineLandType(Temperatures.WARM, Moistures.NORMAL)
    expect(t).toBe(LandTypes.WARM_NORMAL)
    expect(getTemperature(t)).toBe(Temperatures.WARM)
    expect(getMoisture(t)).toBe(Moistures.NORMAL)
    expect(combineLandType(Temperatures.NONE, Moistures.WET)).toBe(LandTypes.NONE)
  })

  it('5×5 温湿带组合得到 25 个互不相同的非 NONE 地形', () => {
    const temps = [-0.5, 0.5, 1.5, 2.5, 3.5]
    const moists = [0.1, 0.3, 0.5, 0.7, 0.9]
    const set = new Set<LandTypes>()
    for (const t of temps) for (const m of moists) set.add(getLandTypeFromValues(t, m))
    expect(set.size).toBe(25)
    expect(set.has(LandTypes.NONE)).toBe(false)
  })

  it('分档边界与代表值', () => {
    expect(getLandTypeFromValues(1.5, 0.5)).toBe(LandTypes.WARM_NORMAL)
    expect(getLandTypeFromValues(2.2, 0.1)).toBe(LandTypes.HOT_ARID)
    expect(getLandTypeFromValues(3.2, 0.9)).toBe(LandTypes.BURNING_FLOODED)
    expect(getLandTypeFromValues(0, 0)).toBe(LandTypes.COLD_ARID)
    expect(getLandTypeFromValues(-0.1, 0.95)).toBe(LandTypes.FROZEN_FLOODED)
    expect(getLandTypeFromValues(4, 0.5)).toBe(LandTypes.NONE)
  })

  it('getLandTypeFromPos 与噪声原值分档一致', () => {
    for (let x = -8; x <= 8; x++) {
      for (let y = -8; y <= 8; y++) {
        const t = getPosTemperature(2026, x, y)
        const m = getPosMoisture(2026, x, y)
        const lt = getLandTypeFromPos(2026, x, y)
        expect(lt).toBe(getLandTypeFromValues(t, m))
        expect(lt).not.toBe(LandTypes.NONE)
        const band = getTemperature(lt) as Exclude<Temperatures, Temperatures.NONE>
        const moistBand = getMoisture(lt) as Exclude<Moistures, Moistures.NONE>
        expect(TEMPERATURE_RANGE[band][0] <= t && t < TEMPERATURE_RANGE[band][1]).toBe(true)
        expect(MOISTURE_RANGE[moistBand][0] <= m && m < MOISTURE_RANGE[moistBand][1]).toBe(true)
      }
    }
  })

  it('25 种地形都有名称、描述与颜色', () => {
    const values = Object.values(LandTypes).filter((v) => typeof v === 'number') as LandTypes[]
    // 枚举反向映射会产生字符串键，这里只取数值
    const unique = Array.from(new Set(values)).filter((v) => v !== LandTypes.NONE)
    expect(unique.length).toBe(25)
    for (const v of unique) {
      const info = LAND_INFOS[v]
      expect(info).toBeTruthy()
      expect(info.name.length).toBeGreaterThan(0)
      expect(info.description.length).toBeGreaterThan(0)
      expect(typeof info.color).toBe('number')
    }
  })
})
