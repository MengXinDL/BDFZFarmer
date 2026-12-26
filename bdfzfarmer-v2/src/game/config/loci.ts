import type { Allele, AlleleDef, LocusDef, LocusKind } from '@/game/core/types'

/**
 * 位点与等位基因定义（M0 最小完整集，见设计文档 §6.3）
 * 每个染色体组各携带一份位点集合；加性位点按拷贝累加（多倍体天然剂量效应）。
 */

const L = (id: string, name: string, kind: LocusKind, alleles: AlleleDef[]): LocusDef => ({
  id,
  name,
  kind,
  alleles,
})

export const LOCI: Record<string, LocusDef> = {
  GL: L('GL', '粒重', 'additive', [
    { code: 0, symbol: 'w', name: '野生小粒', effects: {} },
    { code: 1, symbol: 'd', name: '大粒', effects: { yieldPct: 0.2, seedYieldPct: 0.15 } },
    { code: 2, symbol: 'D', name: '超大粒', effects: { yieldPct: 0.35, seedYieldPct: 0.25 } },
  ]),
  SH: L('SH', '落粒性', 'dominant', [
    { code: 0, symbol: 's', name: '不落粒', effects: {}, dominance: 0 },
    { code: 1, symbol: 'S', name: '落粒', effects: { shatter: true }, dominance: 1 },
  ]),
  DT: L('DT', '熟期', 'additive', [
    { code: 0, symbol: 'E', name: '早熟', effects: { growthDays: -1.0 } },
    { code: 1, symbol: 'M', name: '中熟', effects: { growthDays: 0 } },
    { code: 2, symbol: 'L', name: '晚熟', effects: { growthDays: 1.5 } },
  ]),
  PH: L('PH', '株高', 'additive', [
    { code: 0, symbol: 'd', name: '矮秆', effects: { heightPct: -0.12 } },
    { code: 1, symbol: 'm', name: '中秆', effects: { heightPct: 0 } },
    { code: 2, symbol: 'T', name: '高秆', effects: { heightPct: 0.12 } },
  ]),
  CT: L('CT', '耐寒', 'additive', [
    { code: 0, symbol: 'c0', name: '不耐寒', effects: {} },
    { code: 1, symbol: 'c1', name: '耐寒 1 级', effects: { tempLo: -0.08, tempMid: -0.03 } },
    { code: 2, symbol: 'c2', name: '耐寒 2 级', effects: { tempLo: -0.16, tempMid: -0.06 } },
    { code: 3, symbol: 'c3', name: '耐寒 3 级', effects: { tempLo: -0.24, tempMid: -0.09 } },
  ]),
  DH: L('DH', '耐旱', 'additive', [
    { code: 0, symbol: 'd0', name: '不耐旱', effects: {} },
    { code: 1, symbol: 'd1', name: '耐旱 1 级', effects: { moistLo: -0.05, moistMid: -0.02 } },
    { code: 2, symbol: 'd2', name: '耐旱 2 级', effects: { moistLo: -0.1, moistMid: -0.04 } },
    { code: 3, symbol: 'd3', name: '耐旱 3 级', effects: { moistLo: -0.15, moistMid: -0.06 } },
  ]),
  ST: L('ST', '耐盐', 'additive', [
    { code: 0, symbol: 's0', name: '不耐盐', effects: {} },
    { code: 1, symbol: 's1', name: '耐盐 1 级', effects: { saltTolerance: 0.2 } },
    { code: 2, symbol: 's2', name: '耐盐 2 级', effects: { saltTolerance: 0.4 } },
    { code: 3, symbol: 's3', name: '耐盐 3 级', effects: { saltTolerance: 0.6 } },
  ]),
  GC: L('GC', '粒色', 'dominant', [
    { code: 0, symbol: 'W', name: '白粒', effects: { grainColor: 'white' }, dominance: 0 },
    { code: 1, symbol: 'R', name: '红粒', effects: { grainColor: 'red' }, dominance: 1 },
    { code: 2, symbol: 'K', name: '黑粒（稀有）', effects: { grainColor: 'black' }, dominance: 2 },
  ]),
  WX: L('WX', '糯性', 'recessive', [
    { code: 1, symbol: 'Wx', name: '非糯', effects: { waxy: false }, dominant: true },
    { code: 0, symbol: 'wx', name: '糯', effects: { waxy: true }, dominant: false },
  ]),
  AW: L('AW', '芒', 'dominant', [
    { code: 0, symbol: 'a', name: '无芒', effects: { awn: false }, dominance: 0 },
    { code: 1, symbol: 'A', name: '有芒', effects: { awn: true }, dominance: 1 },
  ]),
  PI: L('PI', '抗虫性', 'additive', [
    { code: 0, symbol: 'p0', name: '感虫', effects: {} },
    { code: 1, symbol: 'p1', name: '中抗虫', effects: { pestResistance: 0.25 } },
    { code: 2, symbol: 'p2', name: '高抗虫', effects: { pestResistance: 0.5 } },
  ]),
  DR: L('DR', '抗病性', 'additive', [
    { code: 0, symbol: 'r0', name: '感病', effects: {} },
    { code: 1, symbol: 'r1', name: '中抗病', effects: { diseaseResistance: 0.25 } },
    { code: 2, symbol: 'r2', name: '高抗病', effects: { diseaseResistance: 0.5 } },
  ]),
  MS: L('MS', '核雄性不育', 'recessive', [
    { code: 1, symbol: 'Ms', name: '可育', effects: {}, dominant: true },
    { code: 0, symbol: 'ms', name: '不育', effects: { maleSterile: true }, dominant: false },
  ]),
  RF: L('RF', '恢复基因', 'dominant', [
    { code: 0, symbol: 'rf', name: '不恢复', effects: {}, dominance: 0 },
    { code: 1, symbol: 'Rf', name: '恢复', effects: { restorer: true }, dominance: 1 },
  ]),
}

export const LOCUS_IDS = Object.keys(LOCI)

/** 野生型/初始默认等位（用于快速构造基础基因型） */
export const WILD_ALLELE: Record<string, Allele> = {
  GL: 0,
  SH: 1,
  DT: 1,
  PH: 1,
  CT: 0,
  DH: 0,
  ST: 0,
  GC: 0,
  WX: 1,
  AW: 1,
  PI: 0,
  DR: 0,
  MS: 1,
  RF: 0,
}

export function getLocus(id: string): LocusDef {
  const locus = LOCI[id]
  if (!locus) throw new Error(`未知位点: ${id}`)
  return locus
}

export function getAlleleDef(locusId: string, code: Allele): AlleleDef {
  const def = getLocus(locusId).alleles.find((a) => a.code === code)
  if (!def) throw new Error(`位点 ${locusId} 不存在等位基因 ${code}`)
  return def
}
