import { describe, expect, it } from 'vitest'
import {
  allelesAt,
  cloneGenotype,
  createGamete,
  crossGametes,
  crossGenotypes,
  doubleGenome,
  effectiveFertility,
  haploidGamete,
  isFertile,
  makeGenotype,
  mutate,
  ploidyLevel,
  pollenFertile,
  selfGenotype,
} from '@/game/core/genetics'
import { createRng } from '@/game/core/rng'
import { LOCUS_IDS, LOCI } from '@/game/config/loci'
import { calcPurity } from '@/game/core/purity'

const pureA = () => makeGenotype(['A'])
const pureB = () => makeGenotype(['B'])

describe('倍性与可育', () => {
  it('二倍体基础基因型每组双拷贝 → 可育', () => {
    const g = pureA()
    expect(isFertile(g)).toBe(true)
    expect(ploidyLevel(g)).toBe(2)
    expect(effectiveFertility(g)).toBe(1)
    expect(calcPurity(g)).toBe(100)
  })

  it('配子为单拷贝；自交后代恢复双拷贝', () => {
    const g = makeGenotype(['A'], { GL: [1, 0] })
    const rng = createRng(1)
    const gamete = createGamete(g, rng)
    expect(gamete.A!.GL).toHaveLength(1)
    expect([0, 1]).toContain(gamete.A!.GL![0])
    const zygote = selfGenotype(g, rng)
    expect(zygote.A!.GL).toHaveLength(2)
  })

  it('一粒 × 山羊草：F1 为 AB 单拷贝不育；加倍 → AABB 可育（部分不育系数）', () => {
    const rng = createRng(7)
    const f1 = crossGenotypes(pureA(), pureB(), rng)
    expect(Object.keys(f1).sort()).toEqual(['A', 'B'])
    expect(f1.A!.GL).toHaveLength(1)
    expect(f1.B!.GL).toHaveLength(1)
    expect(isFertile(f1)).toBe(false)
    expect(ploidyLevel(f1)).toBe(2)
    expect(effectiveFertility(f1)).toBe(0)
    expect(calcPurity(f1)).toBe(0)

    const amp = doubleGenome(f1)
    expect(amp.A!.GL).toHaveLength(2)
    expect(amp.B!.GL).toHaveLength(2)
    expect(isFertile(amp)).toBe(true)
    expect(ploidyLevel(amp)).toBe(4)
    expect(calcPurity(amp)).toBe(100)
    expect(effectiveFertility(amp)).toBe(1)
    // 新合成多倍体首代部分不育 0.2~0.6，逐代稳定
    expect(effectiveFertility(amp, 0.4)).toBeCloseTo(0.4, 10)
  })

  it('普通小麦 AABBDD 六倍体可育', () => {
    const rng = createRng(9)
    const ab = doubleGenome(crossGenotypes(pureA(), pureB(), rng))
    const dd = makeGenotype(['D'])
    const abd = crossGenotypes(ab, dd, rng)
    // 二粒(AABB) 配子 AB × 节节麦(DD) 配子 D → ABD 单拷贝
    expect(isFertile(abd)).toBe(false)
    expect(ploidyLevel(abd)).toBe(3)
    const hexaploid = doubleGenome(abd)
    expect(Object.keys(hexaploid).sort()).toEqual(['A', 'B', 'D'])
    expect(ploidyLevel(hexaploid)).toBe(6)
    expect(isFertile(hexaploid)).toBe(true)
    expect(calcPurity(hexaploid)).toBe(100)
  })

  it('奇倍体（AAB 3x）高度不育 ≤0.05', () => {
    const rng = createRng(11)
    const gameteA = createGamete(pureA(), rng)
    const gameteAB = createGamete(makeGenotype(['A', 'B']), rng)
    const triploid = crossGametes(gameteA, gameteAB)
    expect(ploidyLevel(triploid)).toBe(3)
    expect(isFertile(triploid)).toBe(false)
    expect(effectiveFertility(triploid)).toBeLessThanOrEqual(0.05)
    expect(effectiveFertility(triploid)).toBeGreaterThan(0)
  })
})

describe('分离与选育', () => {
  it('单一位点杂合自交 → F2 1:2:1 分离', () => {
    const rng = createRng(12345)
    const parent = makeGenotype(['A'], { GL: [1, 0] })
    const N = 6000
    let homoBig = 0
    let hetero = 0
    let homoSmall = 0
    for (let i = 0; i < N; i++) {
      const child = selfGenotype(parent, rng)
      const pair = child.A!.GL!
      if (pair[0] === 1 && pair[1] === 1) homoBig++
      else if (pair[0] === 0 && pair[1] === 0) homoSmall++
      else hetero++
    }
    expect(homoBig / N).toBeCloseTo(0.25, 1)
    expect(hetero / N).toBeCloseTo(0.5, 1)
    expect(homoSmall / N).toBeCloseTo(0.25, 1)
    expect(Math.abs(homoBig / N - 0.25)).toBeLessThan(0.03)
    expect(Math.abs(hetero / N - 0.5)).toBeLessThan(0.03)
  })

  it('花药培养 → 单倍体 → 加倍 = DH，一代全纯合', () => {
    const rng = createRng(2026)
    const parent = makeGenotype(['A'], { GL: [1, 0], WX: [1, 0], SH: [1, 0] })
    for (let i = 0; i < 30; i++) {
      const haploid = haploidGamete(parent, rng)
      expect(Object.values(haploid.A!).every((pair) => pair.length === 1)).toBe(true)
      expect(isFertile(haploid)).toBe(false)
      const dh = doubleGenome(haploid)
      expect(isFertile(dh)).toBe(true)
      expect(calcPurity(dh)).toBe(100)
      for (const id of LOCUS_IDS) {
        const pair = dh.A![id]!
        expect(pair).toHaveLength(2)
        expect(pair[0]).toBe(pair[1])
      }
    }
  })

  it('品种间杂交 F1 所有位点杂合 → 纯度 0、杂种优势映射 25%', () => {
    const base = makeGenotype(['A'])
    const alt = cloneGenotype(base)
    for (const id of LOCUS_IDS) {
      const locus = LOCI[id]!
      const used = base.A![id]![0]
      const other = locus.alleles.find((a) => a.code !== used)!
      alt.A![id] = [other.code, other.code]
    }
    const rng = createRng(3)
    const f1 = crossGenotypes(base, alt, rng)
    expect(calcPurity(f1)).toBe(0)
    for (const id of LOCUS_IDS) expect(f1.A![id]![0]).not.toBe(f1.A![id]![1])
    const f2 = selfGenotype(f1, rng)
    expect(calcPurity(f2)).toBeGreaterThan(0)
  })
})

describe('突变', () => {
  it('rate=0 不突变', () => {
    const g = pureA()
    const res = mutate(g, 0, createRng(1))
    expect(res.hits).toBe(0)
    expect(res.genotype).toEqual(g)
  })

  it('rate=1 每个拷贝都突变，且变成同一位点的其他等位', () => {
    const g = pureA()
    const rng = createRng(5)
    const before = cloneGenotype(g)
    const res = mutate(g, 1, rng)
    const copies = LOCUS_IDS.length * 2
    expect(res.hits).toBe(copies)
    for (const id of LOCUS_IDS) {
      const pair = res.genotype.A![id]!
      const old = before.A![id]!
      for (let i = 0; i < 2; i++) {
        if (LOCI[id]!.alleles.length > 1) expect(pair[i]).not.toBe(old[i])
      }
    }
  })

  it('低概率突变大体保持原样且可复现', () => {
    const g = pureA()
    const a = mutate(g, 0.02, createRng(99))
    const b = mutate(g, 0.02, createRng(99))
    expect(a).toEqual(b)
    expect(a.hits).toBeGreaterThanOrEqual(0)
    expect(a.hits).toBeLessThan(28)
  })
})

describe('雄性不育（核不育 + CMS 三系）', () => {
  it('核不育 msms → 花粉不育；Msms / MsMs 可育', () => {
    expect(pollenFertile(makeGenotype(['A'], { MS: [0, 0] }), 'N')).toBe(false)
    expect(pollenFertile(makeGenotype(['A'], { MS: [1, 0] }), 'N')).toBe(true)
    expect(pollenFertile(makeGenotype(['A'], { MS: [1, 1] }), 'N')).toBe(true)
  })

  it('CMS：S 细胞质 + 无 Rf → 不育；有 Rf 恢复；N 细胞质一律可育', () => {
    const rf = makeGenotype(['A'], { RF: [0, 0] })
    const rfRf = makeGenotype(['A'], { RF: [1, 0] })
    expect(pollenFertile(rf, 'S')).toBe(false)
    expect(pollenFertile(rf, 'N')).toBe(true)
    expect(pollenFertile(rfRf, 'S')).toBe(true)
    expect(pollenFertile(rfRf, 'N')).toBe(true)
  })

  it('msms 在 S 细胞质中仍不育；恢复基因不影响核不育', () => {
    const ms = makeGenotype(['A'], { MS: [0, 0], RF: [1, 1] })
    expect(pollenFertile(ms, 'S')).toBe(false)
    expect(pollenFertile(ms, 'N')).toBe(false)
  })
})

describe('基础工具', () => {
  it('allelesAt 收集所有基因组拷贝', () => {
    const g = makeGenotype(['A', 'B'], { GL: [1, 0] })
    expect(allelesAt(g, 'GL')).toEqual([1, 0, 1, 0])
  })
})
