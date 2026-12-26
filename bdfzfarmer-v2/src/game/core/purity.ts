import type { Genotype } from './types'
import { isLocusHomozygous } from './genetics'

/**
 * 纯度（0~100）：一个数同时表达纯种度、杂种优势与品系辨识（设计文档 §6.8）
 */

export interface PurityOptions {
  /** DH / 秋水仙素加倍系：锁定 100% */
  purityLocked?: boolean
}

/** 纯度 = 等权纯合位点数 / 总位点数 × 100（四舍五入整数） */
export function calcPurity(genotype: Genotype, opts: PurityOptions = {}): number {
  if (opts.purityLocked) return 100
  let total = 0
  let pure = 0
  for (const genome of Object.keys(genotype)) {
    const loci = genotype[genome]!
    for (const locusId of Object.keys(loci)) {
      total++
      if (isLocusHomozygous(loci[locusId]!)) pure++
    }
  }
  if (total === 0) return 0
  return Math.round((pure / total) * 100)
}

/**
 * 杂种优势（%）= 25 × (1 - 纯度/100)，封顶 +25%
 * 0% 纯度 → +25%；50% → +12.5%；100% → 0
 */
export function heterosisFromPurity(purity: number): number {
  const p = Math.min(100, Math.max(0, purity))
  return 25 * (1 - p / 100)
}

/** 单株有效纯度：芽变/体细胞突变让该株略低于批次基线（纯合系锁定也会被芽变拉低） */
export function effectivePurity(basePurity: number, somaMutationCount: number): number {
  const p = Math.min(100, Math.max(0, basePurity))
  return Math.max(0, Math.round(p - Math.max(0, somaMutationCount) * 2))
}

/** 是否可视为稳定纯系（展示/筛选用） */
export function isPureLine(purity: number): boolean {
  return purity >= 100
}
