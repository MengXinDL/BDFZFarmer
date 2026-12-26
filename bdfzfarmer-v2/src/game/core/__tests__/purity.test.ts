import { describe, expect, it } from 'vitest'
import { calcPurity, effectivePurity, heterosisFromPurity, isPureLine } from '@/game/core/purity'
import { cloneGenotype, crossGenotypes, makeGenotype, selfGenotype } from '@/game/core/genetics'
import { createRng } from '@/game/core/rng'
import { LOCUS_IDS, LOCI } from '@/game/config/loci'

describe('纯度 0~100', () => {
  it('全纯合 = 100；任意位点杂合按等权比例下降', () => {
    expect(calcPurity(makeGenotype(['A']))).toBe(100)
    const g = makeGenotype(['A'], { GL: [1, 0] })
    // 14 个位点中 13 个纯合
    expect(calcPurity(g)).toBe(Math.round((13 / 14) * 100))
    expect(calcPurity(g)).toBe(93)
  })

  it('purityLocked（DH/加倍系）锁定 100', () => {
    const g = makeGenotype(['A'], { GL: [1, 0] })
    expect(calcPurity(g, { purityLocked: true })).toBe(100)
  })

  it('单拷贝/全杂合 = 0（0% 锚点）', () => {
    const base = makeGenotype(['A'])
    const alt = cloneGenotype(base)
    for (const id of LOCUS_IDS) {
      const other = LOCI[id]!.alleles.find((a) => a.code !== base.A![id]![0])!
      alt.A![id] = [other.code, other.code]
    }
    const f1 = crossGenotypes(base, alt, createRng(8))
    expect(calcPurity(f1)).toBe(0)
    // 单拷贝配子/单倍体也不纯合
    expect(calcPurity(makeGenotype(['A'], { GL: [0] }))).toBeLessThan(100)
  })

  it('杂种优势 = 25 × (1 - 纯度/100)', () => {
    expect(heterosisFromPurity(0)).toBe(25)
    expect(heterosisFromPurity(50)).toBe(12.5)
    expect(heterosisFromPurity(100)).toBe(0)
    expect(heterosisFromPurity(-10)).toBe(25)
    expect(heterosisFromPurity(120)).toBe(0)
  })

  it('F1 自交 F2：每位点 1/2 纯合 → 平均纯度约 50%', () => {
    const base = makeGenotype(['A'])
    const alt = cloneGenotype(base)
    for (const id of LOCUS_IDS) {
      const other = LOCI[id]!.alleles.find((a) => a.code !== base.A![id]![0])!
      alt.A![id] = [other.code, other.code]
    }
    const rng = createRng(2026)
    const f1 = crossGenotypes(base, alt, rng)
    const N = 3000
    let sum = 0
    for (let i = 0; i < N; i++) sum += calcPurity(selfGenotype(f1, rng))
    const avg = sum / N
    expect(avg).toBeGreaterThan(46)
    expect(avg).toBeLessThan(54)
  })

  it('芽变/突变使单株有效纯度略低；纯系判定', () => {
    expect(effectivePurity(100, 0)).toBe(100)
    expect(effectivePurity(100, 1)).toBe(98)
    expect(effectivePurity(100, 3)).toBe(94)
    expect(effectivePurity(0, 0)).toBe(0)
    expect(effectivePurity(10, 99)).toBe(0)
    expect(isPureLine(100)).toBe(true)
    expect(isPureLine(99)).toBe(false)
  })
})
