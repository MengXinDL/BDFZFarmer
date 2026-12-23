import { describe, expect, it } from 'vitest'
import { makeIndividual, neutralIndividual } from '@/game/core/individual'

describe('个体差异', () => {
  it('同一 worldSeed + plantId 完全确定、可复现', () => {
    const a = makeIndividual(2026, 'p-001')
    const b = makeIndividual(2026, 'p-001')
    expect(a).toEqual(b)
    const c = makeIndividual(2027, 'p-001')
    const d = makeIndividual(2026, 'p-002')
    expect(c).not.toEqual(a)
    expect(d).not.toEqual(a)
  })

  it('各性状落在设计范围内', () => {
    for (let i = 0; i < 300; i++) {
      const ind = makeIndividual(99, `plant-${i}`)
      expect(ind.vigor).toBeGreaterThanOrEqual(0.9)
      expect(ind.vigor).toBeLessThanOrEqual(1.1)
      expect(ind.heightBias).toBeGreaterThanOrEqual(0.92)
      expect(ind.heightBias).toBeLessThanOrEqual(1.08)
      expect(ind.daysBias).toBeGreaterThanOrEqual(-1)
      expect(ind.daysBias).toBeLessThanOrEqual(1)
      expect(ind.colorShade).toBeGreaterThanOrEqual(0)
      expect(ind.colorShade).toBeLessThanOrEqual(1)
      for (const key of ['yield', 'seedYield', 'grainWeight', 'height', 'days'] as const) {
        expect(Math.abs(ind.polygenes[key])).toBeLessThanOrEqual(0.15)
      }
      expect(Math.abs(ind.microEnv.temp)).toBeLessThanOrEqual(0.04)
      expect(Math.abs(ind.microEnv.moist)).toBeLessThanOrEqual(0.03)
      expect(ind.somaMutations).toEqual([])
    }
  })

  it('微效多基因确有差异（不是全部为 0）', () => {
    const vals = Array.from({ length: 100 }, (_, i) => makeIndividual(7, `x${i}`).polygenes.yield)
    const max = Math.max(...vals.map(Math.abs))
    const meanAbs = vals.reduce((s, v) => s + Math.abs(v), 0) / vals.length
    expect(max).toBeGreaterThan(0.1)
    expect(meanAbs).toBeGreaterThan(0.02)
  })

  it('cloneOf 可记录组培快繁来源', () => {
    const ind = makeIndividual(2026, 'clone-1', { cloneOf: 'plant-9' })
    expect(ind.cloneOf).toBe('plant-9')
  })

  it('neutralIndividual 为全中性值', () => {
    const n = neutralIndividual()
    expect(n.vigor).toBe(1)
    expect(n.polygenes.yield).toBe(0)
    expect(n.microEnv).toEqual({ temp: 0, moist: 0 })
  })
})
