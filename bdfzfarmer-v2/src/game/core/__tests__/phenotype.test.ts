import { describe, expect, it } from 'vitest'
import { calcPhenotype } from '@/game/core/phenotype'
import { makeGenotype, crossGenotypes, doubleGenome, selfGenotype } from '@/game/core/genetics'
import { makeIndividual, neutralIndividual } from '@/game/core/individual'
import { createRng } from '@/game/core/rng'
import { SPECIES } from '@/game/config/species'
import { cloneGenotype } from '@/game/core/genetics'
import { LOCUS_IDS, LOCI } from '@/game/config/loci'
import type { Environment, TransgeneEvent } from '@/game/core/types'

const foxtail = SPECIES.foxtail!
const atOptimum = (species = foxtail): Environment => ({ temp: species.temp.mid, moist: species.moist.mid })
const neutral = neutralIndividual()

const transgene = (gene: TransgeneEvent['gene']): TransgeneEvent => ({
  id: `${gene}#1`,
  gene,
  copyNumber: 1,
  expressed: true,
  generation: 0,
})

describe('表型基线：基因型 × 环境 × 个体', () => {
  it('最适环境、中性个体：产量/种子/熟期/株高等于物种基线', () => {
    const p = calcPhenotype(foxtail, makeGenotype(['A']), neutral, atOptimum())
    expect(p.yieldPerSec).toBeCloseTo(foxtail.base.yield, 8)
    expect(p.seedPerSec).toBeCloseTo(foxtail.base.seedYield, 8)
    expect(p.growthDays).toBeCloseTo(foxtail.base.growthDays, 8)
    expect(p.height).toBeCloseTo(foxtail.base.height, 8)
    expect(p.fertility).toBe(true)
    expect(p.fertilityProb).toBe(1)
    expect(p.pollenFertile).toBe(true)
    expect(p.purity).toBe(100)
    expect(p.heterosisPct).toBe(0)
    expect(p.envFactor.combined).toBeCloseTo(1, 8)
  })

  it('GL 大粒位点加性：dd 产量 +40%，DD +70%', () => {
    const wild = calcPhenotype(foxtail, makeGenotype(['A']), neutral, atOptimum())
    const dd = calcPhenotype(foxtail, makeGenotype(['A'], { GL: [1, 1] }), neutral, atOptimum())
    const DD = calcPhenotype(foxtail, makeGenotype(['A'], { GL: [2, 2] }), neutral, atOptimum())
    expect(dd.yieldPerSec).toBeCloseTo(wild.yieldPerSec * 1.4, 8)
    expect(DD.yieldPerSec).toBeCloseTo(wild.yieldPerSec * 1.7, 8)
    expect(dd.labels).toContain('大粒')
    expect(DD.labels).toContain('超大粒')
  })

  it('环境不适（超出温湿区间）→ 产量与种子为 0，标记环境不适', () => {
    const p = calcPhenotype(foxtail, makeGenotype(['A']), neutral, { temp: 3.8, moist: 0.48 })
    expect(p.envFactor.temp).toBe(0)
    expect(p.yieldPerSec).toBe(0)
    expect(p.seedPerSec).toBe(0)
    expect(p.labels).toContain('环境不适')
  })

  it('同一基因型种在红土地 vs 沙漠：产量差数倍', () => {
    const good = calcPhenotype(foxtail, makeGenotype(['A']), neutral, { temp: 1.5, moist: 0.48 })
    const desert = calcPhenotype(foxtail, makeGenotype(['A']), neutral, { temp: 2.5, moist: 0.1 })
    expect(good.yieldPerSec).toBeGreaterThan(0)
    expect(desert.yieldPerSec).toBe(0) // 沙漠处湿度在响应区间外
    expect(good.yieldPerSec).toBeGreaterThan(desert.yieldPerSec)
  })

  it('同基因型不同个体：逐株产量不同且可复现', () => {
    const g = makeGenotype(['A'], { GL: [1, 0] })
    const a1 = makeIndividual(2026, 'p-1')
    const a2 = makeIndividual(2026, 'p-2')
    const p1 = calcPhenotype(foxtail, g, a1, atOptimum())
    const p1b = calcPhenotype(foxtail, g, a1, atOptimum())
    const p2 = calcPhenotype(foxtail, g, a2, atOptimum())
    expect(p1.yieldPerSec).toBeCloseTo(p1b.yieldPerSec, 12)
    expect(p1.height).not.toBe(p2.height)
    expect(p1.yieldPerSec).not.toBe(p2.yieldPerSec)
  })
})

describe('显隐性：粒色 / 糯性 / 芒 / 落粒', () => {
  it('粒色 白 < 红 < 黑（显性层级）', () => {
    const white = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [0, 0] }), neutral, atOptimum())
    const red = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [1, 0] }), neutral, atOptimum())
    const blackFromRed = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [2, 1] }), neutral, atOptimum())
    expect(white.grainColor).toBe('white')
    expect(red.grainColor).toBe('red')
    expect(blackFromRed.grainColor).toBe('black')
    expect(red.labels).toContain('红粒')
    expect(blackFromRed.labels).toContain('黑粒')
    expect(white.appearance.grainColorHex).not.toBe(blackFromRed.appearance.grainColorHex)
  })

  it('糯性隐性：Wx 显性非糯，wxwx 才糯', () => {
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { WX: [1, 1] }), neutral, atOptimum()).waxy).toBe(false)
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { WX: [1, 0] }), neutral, atOptimum()).waxy).toBe(false)
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { WX: [0, 0] }), neutral, atOptimum()).waxy).toBe(true)
  })

  it('芒与落粒显性', () => {
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { AW: [1, 0] }), neutral, atOptimum()).awn).toBe(true)
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { AW: [0, 0] }), neutral, atOptimum()).awn).toBe(false)
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { SH: [1, 0] }), neutral, atOptimum()).shatter).toBe(true)
    expect(calcPhenotype(foxtail, makeGenotype(['A'], { SH: [0, 0] }), neutral, atOptimum()).shatter).toBe(false)
  })
})

describe('抗虫 / 抗病 / 抗逆', () => {
  it('虫害压力下：感虫减产，PI 高抗不减产，Bt 转基因等效高抗', () => {
    const env: Environment = { ...atOptimum(), pestPressure: 0.8 }
    const sus = calcPhenotype(foxtail, makeGenotype(['A']), neutral, env)
    const mid = calcPhenotype(foxtail, makeGenotype(['A'], { PI: [1, 1] }), neutral, env)
    const high = calcPhenotype(foxtail, makeGenotype(['A'], { PI: [2, 2] }), neutral, env)
    const bt = calcPhenotype(foxtail, makeGenotype(['A']), neutral, env, {
      transgenes: [transgene('Bt')],
    })
    expect(sus.pestDamage).toBeCloseTo(0.8, 8)
    expect(sus.yieldPerSec).toBeLessThan(mid.yieldPerSec)
    expect(mid.yieldPerSec).toBeLessThan(high.yieldPerSec)
    expect(high.pestDamage).toBe(0)
    expect(high.yieldPerSec).toBeCloseTo(foxtail.base.yield, 8)
    expect(bt.pestDamage).toBe(0)
    expect(bt.pestResistance).toBe(1)
    expect(sus.labels).toContain('虫害')
    expect(bt.appearance.leafHealth).toBe(1)
    expect(sus.appearance.leafHealth).toBeCloseTo(0.2, 8)
  })

  it('病害压力下：DR 高抗 / 转基因 R 高抗，叶片病斑减少', () => {
    const env: Environment = { ...atOptimum(), diseasePressure: 0.6 }
    const sus = calcPhenotype(foxtail, makeGenotype(['A']), neutral, env)
    const high = calcPhenotype(foxtail, makeGenotype(['A'], { DR: [2, 2] }), neutral, env)
    const r = calcPhenotype(foxtail, makeGenotype(['A']), neutral, env, {
      transgenes: [transgene('R')],
    })
    expect(sus.diseaseDamage).toBeCloseTo(0.6, 8)
    expect(sus.yieldPerSec).toBeLessThan(high.yieldPerSec)
    expect(high.diseaseDamage).toBe(0)
    expect(r.diseaseDamage).toBe(0)
    expect(sus.appearance.leafLesions).toBeCloseTo(0.6, 8)
    expect(high.appearance.leafLesions).toBe(0)
  })

  it('耐盐位点与 DREB 可在干热盐碱环境减轻损失', () => {
    // 用一个温湿区间更宽的测试物种，确保同时「炎热 + 干燥」且响应系数非 0
    const wide = {
      ...foxtail,
      id: 'wideTest',
      temp: { lo: 0, mid: 1.5, hi: 3.6 },
      moist: { lo: 0.05, mid: 0.45, hi: 0.9 },
    }
    const env: Environment = { temp: 2.4, moist: 0.22 }
    const plain = calcPhenotype(wide, makeGenotype(['A']), neutral, env)
    const saltTol = calcPhenotype(wide, makeGenotype(['A'], { ST: [3, 3] }), neutral, env)
    expect(plain.yieldPerSec).toBeGreaterThan(0)
    expect(saltTol.yieldPerSec).toBeGreaterThan(plain.yieldPerSec)
    expect(saltTol.labels).toContain('耐盐')

    const dryEnv: Environment = { temp: foxtail.temp.mid, moist: 0.18 }
    const noDreb = calcPhenotype(foxtail, makeGenotype(['A']), neutral, dryEnv)
    const withDreb = calcPhenotype(foxtail, makeGenotype(['A']), neutral, dryEnv, {
      transgenes: [transgene('DREB')],
    })
    expect(noDreb.yieldPerSec).toBe(0)
    expect(withDreb.yieldPerSec).toBeGreaterThan(0)
  })

  it('EPSPS 无表型差异（抗除草剂不体现在外观/产量）', () => {
    const a = calcPhenotype(foxtail, makeGenotype(['A']), neutral, atOptimum())
    const b = calcPhenotype(foxtail, makeGenotype(['A']), neutral, atOptimum(), {
      transgenes: [transgene('EPSPS')],
    })
    expect(b.yieldPerSec).toBeCloseTo(a.yieldPerSec, 10)
  })
})

describe('育性、纯度与杂种优势', () => {
  it('远缘 F1（AB 单拷贝）不育：产量与种子为 0；加倍成 AABB 后按部分不育系数产出', () => {
    const rng = createRng(21)
    const f1 = crossGenotypes(makeGenotype(['A']), makeGenotype(['B']), rng)
    const pF1 = calcPhenotype(foxtail, f1, neutral, atOptimum())
    expect(pF1.fertility).toBe(false)
    expect(pF1.fertilityProb).toBe(0)
    expect(pF1.yieldPerSec).toBe(0)
    expect(pF1.seedPerSec).toBe(0)
    expect(pF1.labels).toContain('倍性不育')

    const emmer = SPECIES.wildEmmer!
    const amp = doubleGenome(f1)
    const env = atOptimum(emmer)
    const pAmp = calcPhenotype(emmer, amp, neutral, env, { fertilityProb: 0.4 })
    expect(pAmp.fertility).toBe(true)
    expect(pAmp.fertilityProb).toBeCloseTo(0.4, 10)
    expect(pAmp.yieldPerSec).toBeCloseTo(emmer.base.yield * 0.4, 8)
    expect(pAmp.seedPerSec).toBeCloseTo(emmer.base.seedYield * 0.4, 8)
    expect(pAmp.labels.some((l) => l.startsWith('部分不育'))).toBe(true)

    const pStable = calcPhenotype(emmer, amp, neutral, env, { fertilityProb: 1 })
    expect(pStable.yieldPerSec).toBeCloseTo(emmer.base.yield, 8)
  })

  it('杂种优势按基因型杂合度生效：purity=0 时 +25%，自交纯合化后回落（不再只看 F1）', () => {
    const base = makeGenotype(['A'])
    const alt = cloneGenotype(base)
    for (const id of LOCUS_IDS) {
      const other = LOCI[id]!.alleles.find((a) => a.code !== base.A![id]![0])!
      alt.A![id] = [other.code, other.code]
    }
    const f1 = crossGenotypes(base, alt, createRng(4))
    const normal = calcPhenotype(foxtail, f1, neutral, atOptimum())
    const asF1 = calcPhenotype(foxtail, f1, neutral, atOptimum(), { isF1: true })
    expect(asF1.purity).toBe(0)
    expect(normal.purity).toBe(0)
    expect(asF1.heterosisPct).toBe(25)
    expect(normal.heterosisPct).toBe(25)
    expect(asF1.yieldPerSec / normal.yieldPerSec).toBeCloseTo(1, 8)
    expect(asF1.labels.some((l) => l.includes('杂种优势'))).toBe(true)
    // 自交一代：杂合度下降（纯度上升）→ 杂种优势回落、产量降低
    const selfed = selfGenotype(f1, createRng(9))
    const p2 = calcPhenotype(foxtail, selfed, neutral, atOptimum())
    expect(p2.purity).toBeGreaterThan(0)
    expect(p2.heterosisPct).toBeLessThan(25)
    expect(p2.yieldPerSec).toBeLessThan(normal.yieldPerSec)
  })

  it('CMS 细胞质 S + 无恢复基因 → 花粉不育（只能做母本）；Rf 恢复；核不育 msms 同样不育', () => {
    const cms = calcPhenotype(foxtail, makeGenotype(['A'], { RF: [0, 0] }), neutral, atOptimum(), {
      cytoplasm: 'S',
    })
    expect(cms.pollenFertile).toBe(false)
    expect(cms.labels).toContain('雄性不育')
    expect(cms.fertility).toBe(true)

    const restored = calcPhenotype(foxtail, makeGenotype(['A'], { RF: [1, 1] }), neutral, atOptimum(), {
      cytoplasm: 'S',
    })
    expect(restored.pollenFertile).toBe(true)

    const nuclear = calcPhenotype(foxtail, makeGenotype(['A'], { MS: [0, 0] }), neutral, atOptimum())
    expect(nuclear.pollenFertile).toBe(false)
  })

  it('外观字段随表型变化：heightScale / leafHealth / 粒色深浅', () => {
    const shortInd = { ...neutral, heightBias: 0.95 }
    const p = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [2, 2] }), shortInd, atOptimum())
    expect(p.appearance.heightScale).toBeCloseTo(0.95, 8)
    const light = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [2, 2] }), { ...neutral, colorShade: 0.1 }, atOptimum())
    const dark = calcPhenotype(foxtail, makeGenotype(['A'], { GC: [2, 2] }), { ...neutral, colorShade: 0.9 }, atOptimum())
    expect(light.appearance.grainColorHex).not.toBe(dark.appearance.grainColorHex)
  })
})
