import type {
  Allele,
  Environment,
  GeneEffects,
  Genotype,
  GrainColor,
  IndividualTraits,
  Phenotype,
  PhenotypeOptions,
  SpeciesDef,
} from './types'
import { getAlleleDef, getLocus, LOCUS_IDS } from '@/game/config/loci'
import { allelesAt, effectiveFertility, isFertile, pollenFertile } from './genetics'
import { calcPurity, heterosisFromPurity } from './purity'
import { effectiveEnv } from './individual'

const NUMERIC_KEYS = [
  'yieldPct',
  'seedYieldPct',
  'growthDays',
  'heightPct',
  'tempLo',
  'tempMid',
  'tempHi',
  'moistLo',
  'moistMid',
  'moistHi',
  'saltTolerance',
  'pestResistance',
  'diseaseResistance',
] as const

const FLAG_KEYS = ['shatter', 'grainColor', 'waxy', 'awn', 'restorer', 'maleSterile'] as const

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

function addEffects(acc: GeneEffects, eff: GeneEffects, factor = 1): GeneEffects {
  for (const key of NUMERIC_KEYS) {
    const v = eff[key]
    if (v !== undefined) (acc as Record<string, unknown>)[key] = ((acc as Record<string, number>)[key] ?? 0) + v * factor
  }
  for (const key of FLAG_KEYS) {
    const v = eff[key]
    if (v !== undefined) (acc as Record<string, unknown>)[key] = v
  }
  return acc
}

/**
 * 把一个位点的所有等位拷贝解析成表型效应：
 * - additive：每份拷贝累加（多倍体剂量效应）
 * - dominant：取显性等级最高的等位
 * - recessive：全部为隐性等位时才表达隐性效应，否则表达显性等位效应
 */
export function resolveLocusEffects(locusId: string, alleles: Allele[]): GeneEffects {
  const acc: GeneEffects = {}
  if (alleles.length === 0) return acc
  const locus = getLocus(locusId)

  if (locus.kind === 'additive') {
    for (const code of alleles) addEffects(acc, getAlleleDef(locusId, code).effects)
    return acc
  }

  if (locus.kind === 'dominant') {
    let best = getAlleleDef(locusId, alleles[0]!)
    let bestRank = best.dominance ?? best.code
    for (let i = 1; i < alleles.length; i++) {
      const def = getAlleleDef(locusId, alleles[i]!)
      const rank = def.dominance ?? def.code
      if (rank > bestRank) {
        best = def
        bestRank = rank
      }
    }
    addEffects(acc, best.effects)
    return acc
  }

  // recessive
  const first = getAlleleDef(locusId, alleles[0]!)
  const allRecessiveSame = alleles.every((a) => a === alleles[0]) && first.dominant === false
  if (allRecessiveSame) {
    addEffects(acc, first.effects)
  } else {
    const dom = locus.alleles.find((a) => a.dominant === true)
    if (dom) addEffects(acc, dom.effects)
  }
  return acc
}

export interface ResponseRange {
  lo: number
  mid: number
  hi: number
}

/** 1.x 的钟形响应曲线：mid 处 1，lo/hi 处 0，区间外 0（余弦钟形，平滑且闭式可逆） */
export function bellResponse(value: number, range: ResponseRange): number {
  const { lo, mid, hi } = range
  if (!(value > lo && value < hi)) return 0
  if (value === mid) return 1
  if (value < mid) {
    const span = Math.max(1e-6, mid - lo)
    return 0.5 * (1 + Math.cos((Math.PI * (mid - value)) / span))
  }
  const span = Math.max(1e-6, hi - mid)
  return 0.5 * (1 + Math.cos((Math.PI * (value - mid)) / span))
}

function adjustRange(base: ResponseRange, dLo = 0, dMid = 0, dHi = 0, minBound: number, maxBound: number): ResponseRange {
  let lo = Math.max(minBound, base.lo + dLo)
  let hi = Math.min(maxBound, base.hi + dHi)
  let mid = base.mid + dMid
  if (mid <= lo) mid = lo + Math.max(0.02, (hi - lo) * 0.25)
  if (mid >= hi) mid = hi - Math.max(0.02, (hi - lo) * 0.25)
  if (hi <= lo) hi = lo + 0.05
  return { lo, mid, hi }
}

function grainColorHex(color: GrainColor, shade: number): string {
  const palette: Record<GrainColor, [number, number, number]> = {
    white: [236, 228, 205],
    red: [176, 58, 42],
    black: [42, 38, 34],
  }
  const [r, g, b] = palette[color]
  const factor = clamp(0.72 + shade * 0.56, 0.6, 1.3)
  const ch = (v: number) => clamp(Math.round(v * factor), 0, 255).toString(16).padStart(2, '0')
  return `#${ch(r)}${ch(g)}${ch(b)}`
}

export function calcPhenotype(
  species: SpeciesDef,
  genotype: Genotype,
  individual: IndividualTraits,
  env: Environment,
  opts: PhenotypeOptions = {},
): Phenotype {
  // 1) 汇集全部位点的主效效应
  const effects: GeneEffects = {}
  for (const locusId of LOCUS_IDS) {
    const sub = resolveLocusEffects(locusId, allelesAt(genotype, locusId))
    addEffects(effects, sub)
  }

  // 2) 转基因事件（独立于常规位点）
  const transgenes = opts.transgenes ?? []
  const hasActive = (gene: string) =>
    transgenes.some((t) => t.gene === gene && t.expressed && t.copyNumber >= 1)

  const bt = hasActive('Bt') ? 1 : 0
  const rGene = hasActive('R') ? 1 : 0
  const dreb = hasActive('DREB')
  const saltTolerance = clamp((effects.saltTolerance ?? 0) + (dreb ? 0.2 : 0), 0, 1)

  const tempRange = adjustRange(
    species.temp,
    effects.tempLo ?? 0,
    effects.tempMid ?? 0,
    effects.tempHi ?? 0,
    -1,
    4,
  )
  const moistRange = adjustRange(
    species.moist,
    (effects.moistLo ?? 0) + (dreb ? -0.08 : 0),
    (effects.moistMid ?? 0) + (dreb ? -0.03 : 0),
    effects.moistHi ?? 0,
    0,
    1.0000001,
  )

  // 3) 环境响应（叠加个体微环境）
  const e = effectiveEnv(env, individual)
  const tempResp = bellResponse(e.temp, tempRange)
  const moistResp = bellResponse(e.moist, moistRange)
  const envCombined = tempResp * moistResp
  const viable = envCombined >= 0.05

  // 4) 抗性与病虫害损失
  const pestResistance = clamp((effects.pestResistance ?? 0) + bt, 0, 1)
  const diseaseResistance = clamp((effects.diseaseResistance ?? 0) + rGene, 0, 1)
  const pestPressure = clamp(env.pestPressure ?? 0, 0, 1)
  const diseasePressure = clamp(env.diseasePressure ?? 0, 0, 1)
  const pestDamage = clamp(pestPressure * (1 - pestResistance), 0, 1)
  const diseaseDamage = clamp(diseasePressure * (1 - diseaseResistance), 0, 1)

  // 5) 盐碱/干热胁迫（炎热 + 干燥 → 盐胁迫，耐盐等位与 DREB 缓解）
  const heat = clamp((e.temp - 2) / 1.5, 0, 1)
  const dry = clamp((0.4 - e.moist) / 0.4, 0, 1)
  const saltStress = heat * dry
  const saltMod = 1 - 0.6 * saltStress * (1 - saltTolerance)

  // 6) 育性、纯度、杂种优势
  const fertility = isFertile(genotype)
  const fertilityProb = effectiveFertility(genotype, opts.fertilityProb)
  const pollen = pollenFertile(genotype, opts.cytoplasm ?? 'N')
  const purity = clamp(opts.purity ?? calcPurity(genotype), 0, 100)
  const heterosisPct = opts.isF1 ? heterosisFromPurity(purity) : 0

  const stressFactor = viable ? envCombined * saltMod * (1 - pestDamage) * (1 - diseaseDamage) : 0
  const vigor = individual.vigor
  const yieldFactor = 1 + (effects.yieldPct ?? 0) + individual.polygenes.yield
  const seedFactor = 1 + (effects.seedYieldPct ?? 0) + individual.polygenes.seedYield
  const heterosisFactor = 1 + heterosisPct / 100

  const yieldPerSec =
    species.base.yield * Math.max(0, yieldFactor) * vigor * stressFactor * heterosisFactor * fertilityProb
  const seedPerSec =
    species.base.seedYield * Math.max(0, seedFactor) * vigor * stressFactor * heterosisFactor * fertilityProb

  const growthDays = Math.max(
    0.5,
    species.base.growthDays * (1 + individual.polygenes.days) +
      (effects.growthDays ?? 0) +
      individual.daysBias,
  )
  const height = Math.max(
    5,
    species.base.height * (1 + (effects.heightPct ?? 0) + individual.polygenes.height) * individual.heightBias,
  )

  const grainColor: GrainColor = (effects.grainColor as GrainColor | undefined) ?? 'white'
  const waxy = effects.waxy ?? false
  const awn = effects.awn ?? false
  const shatter = effects.shatter ?? false

  const labels: string[] = []
  const glAlleles = allelesAt(genotype, 'GL')
  const bigDoses = glAlleles.filter((a) => a === 1).length
  const hugeDoses = glAlleles.filter((a) => a === 2).length
  if (hugeDoses > 0) labels.push('超大粒')
  else if (bigDoses >= 2) labels.push('大粒')
  else if (bigDoses === 1) labels.push('中大粒')
  if (grainColor === 'black') labels.push('黑粒')
  else if (grainColor === 'red') labels.push('红粒')
  if (waxy) labels.push('糯')
  if (awn) labels.push('有芒')
  labels.push(shatter ? '落粒' : '不落粒')
  if (!pollen) labels.push('雄性不育')
  if (!fertility) labels.push('倍性不育')
  if (fertility && fertilityProb < 0.999) labels.push(`部分不育 ${Math.round(fertilityProb * 100)}%`)
  if (!viable) labels.push('环境不适')
  if (pestDamage > 0.01) labels.push('虫害')
  if (diseaseDamage > 0.01) labels.push('病害')
  if (heterosisPct > 0.5) labels.push(`杂种优势 +${Math.round(heterosisPct)}%`)
  if (saltTolerance >= 0.5) labels.push('耐盐')

  return {
    yieldPerSec,
    seedPerSec,
    growthDays,
    height,
    tempResp: tempRange,
    moistResp: moistRange,
    envFactor: { temp: tempResp, moist: moistResp, combined: envCombined },
    lodgingRisk: 0,
    lodged: false,
    fertility,
    fertilityProb,
    pollenFertile: pollen,
    pestResistance,
    pestDamage,
    diseaseResistance,
    diseaseDamage,
    purity,
    heterosisPct,
    shatter,
    grainColor,
    waxy,
    awn,
    appearance: {
      heightScale: height / species.base.height,
      grainColorHex: grainColorHex(grainColor, individual.colorShade),
      awn,
      leafHealth: 1 - pestDamage,
      leafLesions: diseaseDamage,
      vigorScale: vigor,
    },
    labels,
  }
}
