import type {
  Allele,
  Cytoplasm,
  Genotype,
  Genome,
  LocusGenotype,
  PlantState,
  Rng,
  SpeciesDef,
} from './types'
import { getAlleleDef, getLocus, LOCUS_IDS, WILD_ALLELE } from '@/game/config/loci'

/**
 * 遗传内核：配子、杂交、自交、加倍、单倍体、突变、育性
 * 规则见设计文档 §6.2 / §6.8
 */

/** 稳定的基因型文本 key（用于把同基因型后代合并进同一批次） */
export function genotypeKey(g: Genotype): string {
  const parts: string[] = []
  for (const genome of Object.keys(g).sort()) {
    const loci = g[genome]!
    const ls: string[] = []
    for (const locusId of Object.keys(loci).sort()) {
      ls.push(`${locusId}:${loci[locusId]!.join('/')}`)
    }
    parts.push(`${genome}{${ls.join(',')}}`)
  }
  return parts.join('|')
}

/** 构造基础基因型：每个染色体组一套位点，默认野生等位，可覆盖 */
export function makeGenotype(
  genomes: string[],
  overrides: Record<string, Allele | Allele[]> = {},
): Genotype {
  const g: Genotype = {}
  for (const genome of genomes) {
    const gm: Genome = {}
    for (const locusId of LOCUS_IDS) {
      const ov = overrides[locusId]
      const wild = WILD_ALLELE[locusId] ?? 0
      let pair: LocusGenotype
      if (ov === undefined) pair = [wild, wild]
      else if (Array.isArray(ov)) {
        if (ov.length === 0) pair = [wild, wild]
        else if (ov.length === 1) pair = [ov[0]!]
        else pair = [ov[0]!, ov[1]!]
      } else pair = [ov, ov]
      gm[locusId] = [...pair] as LocusGenotype
    }
    g[genome] = gm
  }
  return g
}

/** 深拷贝基因型（避免共享数组引用） */
export function cloneGenotype(g: Genotype): Genotype {
  const out: Genotype = {}
  for (const [genome, loci] of Object.entries(g)) {
    const gm: Genome = {}
    for (const [locus, pair] of Object.entries(loci)) {
      gm[locus] = [...pair] as LocusGenotype
    }
    out[genome] = gm
  }
  return out
}

/** 收集某位点在所有染色体组里的全部等位拷贝 */
export function allelesAt(g: Genotype, locusId: string): Allele[] {
  const out: Allele[] = []
  for (const genome of Object.keys(g).sort()) {
    const pair = g[genome]?.[locusId]
    if (pair) out.push(...pair)
  }
  return out
}

/** 某组内某位点的拷贝数（1=单拷贝/单价，2=双拷贝） */
export function copyCount(g: Genotype, genome: string, locusId: string): number {
  return g[genome]?.[locusId]?.length ?? 0
}

/** 每个染色体组是否都为双拷贝（可育的倍性条件） */
export function hasAllGroupsDoubled(g: Genotype): boolean {
  const genomes = Object.keys(g)
  if (genomes.length === 0) return false
  for (const genome of genomes) {
    const loci = g[genome]!
    const ids = Object.keys(loci)
    if (ids.length === 0) return false
    for (const id of ids) {
      if (loci[id]!.length !== 2) return false
    }
  }
  return true
}

/** 倍性可育：每组都是双拷贝且至少有一个位点 */
export function isFertile(g: Genotype): boolean {
  return hasAllGroupsDoubled(g)
}

/** 倍性级别（染色体组总拷贝数：2/4/6；AB 不育 F1=2；AAB=3） */
export function ploidyLevel(g: Genotype): number {
  let copies = 0
  for (const genome of Object.keys(g)) {
    const loci = g[genome]!
    const ids = Object.keys(loci)
    if (ids.length === 0) continue
    const n = Math.max(...ids.map((id) => loci[id]!.length))
    copies += n
  }
  return copies
}

/**
 * 实际结实率系数 = 倍性可育 × 多倍体部分不育系数
 * - 每组双拷贝：fertilityProb（缺省 1）
 * - 奇倍体（3x/5x）：≤0.05
 * - 其它不育（远缘 F1 等）：0
 */
export function effectiveFertility(g: Genotype, fertilityProb?: number): number {
  const fp = fertilityProb === undefined ? 1 : Math.min(1, Math.max(0, fertilityProb))
  if (isFertile(g)) return fp
  const ploidy = ploidyLevel(g)
  if (ploidy % 2 === 1 && ploidy >= 3) return Math.min(0.05, fp)
  return 0
}

/** 配子：每个组内每位点随机取一个等位（结果为单拷贝） */
export function createGamete(g: Genotype, rng: Rng): Genotype {
  const out: Genotype = {}
  for (const [genome, loci] of Object.entries(g)) {
    const gm: Genome = {}
    for (const [locusId, pair] of Object.entries(loci)) {
      const allele = pair.length === 1 ? pair[0]! : pair[Math.floor(rng() * pair.length) % pair.length]!
      gm[locusId] = [allele]
    }
    out[genome] = gm
  }
  return out
}

/** 两份配子结合（母本配子 × 父本配子）：共有组变双拷贝，仅一方有的组保持单拷贝 */
export function crossGametes(female: Genotype, male: Genotype): Genotype {
  const out: Genotype = {}
  const genomes = Array.from(new Set([...Object.keys(female), ...Object.keys(male)])).sort()
  for (const genome of genomes) {
    const fl = female[genome]
    const ml = male[genome]
    const gm: Genome = {}
    if (fl && ml) {
      const loci = Array.from(new Set([...Object.keys(fl), ...Object.keys(ml)])).sort()
      for (const locusId of loci) {
        const a = fl[locusId]?.[0]
        const b = ml[locusId]?.[0]
        if (a !== undefined && b !== undefined) {
          gm[locusId] = [a, b]
        } else if (a !== undefined) {
          gm[locusId] = [a]
        } else if (b !== undefined) {
          gm[locusId] = [b]
        }
      }
    } else {
      const src = (fl ?? ml)!
      for (const [locusId, pair] of Object.entries(src)) {
        gm[locusId] = [pair[0]!]
      }
    }
    out[genome] = gm
  }
  return out
}

/** 自交：同一株产生两个独立配子结合，得到一粒后代的基因型 */
export function selfGenotype(parent: Genotype, rng: Rng): Genotype {
  return crossGametes(createGamete(parent, rng), createGamete(parent, rng))
}

/** 杂交：母本配子 × 父本配子，得到一粒后代的基因型 */
export function crossGenotypes(female: Genotype, male: Genotype, rng: Rng): Genotype {
  return crossGametes(createGamete(female, rng), createGamete(male, rng))
}

/** 批量自交后代（每粒独立分离） */
export function selfPlant(_species: SpeciesDef, plant: Pick<PlantState, 'genotype'>, rng: Rng, count: number): Genotype[] {
  const out: Genotype[] = []
  for (let i = 0; i < count; i++) out.push(selfGenotype(plant.genotype, rng))
  return out
}

/** 批量杂交后代 */
export function crossPlants(
  a: Pick<PlantState, 'genotype'>,
  b: Pick<PlantState, 'genotype'>,
  rng: Rng,
  count: number,
): Genotype[] {
  const out: Genotype[] = []
  for (let i = 0; i < count; i++) out.push(crossGenotypes(a.genotype, b.genotype, rng))
  return out
}

/** 秋水仙素加倍：每个单拷贝 [a] → [a,a]；已是双拷贝的位点保持不变 */
export function doubleGenome(g: Genotype): Genotype {
  const out: Genotype = {}
  for (const [genome, loci] of Object.entries(g)) {
    const gm: Genome = {}
    for (const [locusId, pair] of Object.entries(loci)) {
      gm[locusId] = pair.length === 1 ? [pair[0]!, pair[0]!] : ([pair[0]!, pair[1]!] as LocusGenotype)
    }
    out[genome] = gm
  }
  return out
}

/** 花药培养：取一个随机配子（单倍体 n） */
export function haploidGamete(g: Genotype, rng: Rng): Genotype {
  return createGamete(g, rng)
}

export interface MutationResult {
  genotype: Genotype
  hits: number
}

/**
 * 逐拷贝突变：每份等位以 rate 概率变成同一位点的另一个等位（随机选）
 * 用于诱变（EMS/辐射）与极低概率自发突变。
 */
export function mutate(g: Genotype, rate: number, rng: Rng): MutationResult {
  const out = cloneGenotype(g)
  let hits = 0
  if (rate <= 0) return { genotype: out, hits: 0 }
  for (const genome of Object.keys(out)) {
    const loci = out[genome]!
    for (const locusId of Object.keys(loci)) {
      const def = getLocus(locusId)
      const pair = loci[locusId]!
      for (let i = 0; i < pair.length; i++) {
        if (rng() < rate) {
          const other = def.alleles.filter((a) => a.code !== pair[i])
          if (other.length === 0) continue
          const chosen = other[Math.floor(rng() * other.length) % other.length]!
          pair[i] = chosen.code
          hits++
        }
      }
    }
  }
  return { genotype: out, hits }
}

/** 取某株的有效基因型：批次基因型 + 体细胞芽变（已写入 genotype 时直接深拷贝） */
export function effectiveGenotype(plant: Pick<PlantState, 'genotype'>): Genotype {
  return cloneGenotype(plant.genotype)
}

/**
 * 花粉可育判定：
 * - 核不育 msms（所有拷贝都是 ms=0）→ 花粉不育
 * - 质核互作 CMS：细胞质 S 且没有恢复基因 Rf（所有 RF 拷贝都是 rf=0）→ 花粉不育
 */
export function pollenFertile(genotype: Genotype, cytoplasm: Cytoplasm = 'N'): boolean {
  const msAlleles = allelesAt(genotype, 'MS')
  const nuclearSterile = msAlleles.length > 0 && msAlleles.every((a) => a === 0)
  if (nuclearSterile) return false

  if (cytoplasm === 'S') {
    const rfAlleles = allelesAt(genotype, 'RF')
    const hasRestorer = rfAlleles.some((a) => a !== 0)
    if (!hasRestorer) return false
  }
  return true
}

/** 细胞质母系遗传 */
export function inheritCytoplasm(mother: Cytoplasm): Cytoplasm {
  return mother
}

/** 位点纯合判定：双拷贝且两份等位相同 */
export function isLocusHomozygous(pair: LocusGenotype): boolean {
  return pair.length === 2 && pair[0] === pair[1]
}

/** 等位符号（调试/展示用：比如 d/d、w/D） */
export function genotypeSymbols(g: Genotype, locusId: string): string {
  return allelesAt(g, locusId)
    .map((code) => getAlleleDef(locusId, code).symbol)
    .join('/')
}
