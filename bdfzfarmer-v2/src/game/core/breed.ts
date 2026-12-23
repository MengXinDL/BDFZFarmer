/**
 * M3 基础育种 + 试验田（纯数据函数，可 vitest 测试）：
 * - 自交留种 / 杂交 / 回交（每粒独立减数分离；同基因型合并为同一批次）
 * - 试验田：建/升级（4/8/16 小区）、小区播种（每小区 1 品系 × 3 株）、单株留种
 * 规则见设计文档 §6.5 / §6.6 / §6.8
 */
import { rngFor } from './rng'
import {
  cloneGenotype,
  crossGenotypes,
  effectiveFertility,
  pollenFertile,
  selfGenotype,
} from './genetics'
import { calcPurity } from './purity'
import { makeIndividual } from './individual'
import { computePlantPhenotype } from './plants'
import { cellKey } from './state'
import { STARTER_LOT_ID } from './lots'
import type { Cytoplasm, Genotype, PlantState, SeedLot, TransgeneEvent, TrialPlot, TrialState } from './types'
import type { GameState } from './state'

// ---------- 数值常量 ----------

/** 杂交 / 回交每次消耗的知识 */
export const CROSS_KNOWLEDGE_COST = 20
/** 建试验田费用 */
export const TRIAL_BUILD_COST = 300
/** 试验田每小区播种株数 */
export const TRIAL_PLANTS_PER_PLOT = 3

/** 试验田等级对应小区数：Lv1 4 / Lv2 8 / Lv3 16 */
export function trialPlotCount(level: number): number {
  return 4 * Math.pow(2, Math.max(1, level) - 1)
}

/** 试验田升级费用：300 × 2^(level-1)（Lv1→2 花 300，Lv2→3 花 600） */
export function trialUpgradeCost(level: number): number {
  return TRIAL_BUILD_COST * Math.pow(2, Math.max(1, level) - 1)
}

function makePlots(n: number, from = 0): TrialPlot[] {
  const out: TrialPlot[] = []
  for (let i = from; i < n; i++) out.push({ index: i, plantIds: [] })
  return out
}

function plotLabel(index: number): string {
  const row = String.fromCharCode(65 + Math.floor(index / 4))
  return `${row}${(index % 4) + 1}`
}

export { plotLabel }

/** 试验田网格：列数（4 小区 2×2；8/16 小区 4 列） */
export function trialGrid(plotCount: number): { cols: number; rows: number } {
  const cols = plotCount <= 4 ? 2 : 4
  const rows = Math.max(1, Math.ceil(plotCount / cols))
  return { cols, rows }
}

/** 小区在 3D 里的中心偏移（相对田格中心）+ 区内第 slot 株的偏移 */
export function trialPlotOffset(plotIndex: number, plotCount: number): { ox: number; oz: number } {
  const { cols, rows } = trialGrid(plotCount)
  const usable = cols <= 2 ? 0.9 : 1.5
  const stepX = usable / cols
  const stepZ = usable / rows
  const col = plotIndex % cols
  const row = Math.floor(plotIndex / cols)
  return { ox: (col - (cols - 1) / 2) * stepX, oz: (row - (rows - 1) / 2) * stepZ }
}

export function trialPlantOffset(
  plotIndex: number,
  plotCount: number,
  slot: number,
): { ox: number; oz: number } {
  const c = trialPlotOffset(plotIndex, plotCount)
  const { cols } = trialGrid(plotCount)
  const spread = cols <= 2 ? 0.16 : 0.11
  return { ox: c.ox + (slot - 1) * spread, oz: c.oz }
}

// ---------- 收种 / 留种 ----------

/** 这一株这次能收多少粒种子（成熟累积种子 + 基础一穗，再乘结实率） */
export function harvestSeedCount(plant: PlantState): number {
  const ph = plant.phenotype
  if (!ph) return 0
  const base = Math.floor(Math.max(0, plant.seedAccum)) + 1
  return Math.max(0, Math.round(base * ph.fertilityProb))
}

export interface LotHarvestResult {
  ok: boolean
  reason?: string
  /** 新入库批次 ID（按分离出的不同基因型各一批） */
  lotIds?: string[]
  /** 总粒数 */
  seeds?: number
}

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

function checkHarvestable(plant: PlantState, label = ''): string | null {
  if (plant.stage !== 'mature' || plant.growth < 1) return `${label}还没成熟，成熟后才能留种`
  if (plant.seedHarvested) return `${label}已经留过种了（每株只能收一次）`
  const ph = plant.phenotype
  if (!ph || ph.fertilityProb <= 0 || !ph.fertility) {
    return `${label}不育（倍性/结实率 0），不能留种`
  }
  return null
}

function pushGroupedLots(
  state: GameState,
  groups: Map<string, { genotype: Genotype; count: number }>,
  meta: {
    speciesId: string
    generation: number
    origin: SeedLot['origin']
    parents: [string, string]
    cytoplasm: Cytoplasm
    transgenes: TransgeneEvent[]
    backgroundRecovery?: number
  },
): { lotIds: string[]; seeds: number } {
  const lotIds: string[] = []
  let seeds = 0
  for (const { genotype, count } of groups.values()) {
    state.seq.lot += 1
    const id = `lot-${state.seq.lot}`
    const lot: SeedLot = {
      id,
      speciesId: meta.speciesId,
      genotype,
      cytoplasm: meta.cytoplasm,
      transgenes: meta.transgenes.map((t) => ({ ...t })),
      generation: meta.generation,
      parents: meta.parents,
      backgroundRecovery: meta.backgroundRecovery,
      purity: calcPurity(genotype),
      origin: meta.origin,
      count,
      mode: 'store',
    }
    state.lots[id] = lot
    lotIds.push(id)
    seeds += count
  }
  return { lotIds, seeds }
}

/** 自交留种：成熟可育单株 → 每粒独立分离 → 相同基因型合并成批次入库 */
export function selfPlantLot(state: GameState, plantId: string): LotHarvestResult {
  const plant = state.plants[plantId]
  if (!plant) return { ok: false, reason: '找不到这株作物' }
  const err = checkHarvestable(plant)
  if (err) return { ok: false, reason: err }
  if (!pollenFertile(plant.genotype, plant.cytoplasm)) {
    return { ok: false, reason: '这株花粉不育（CMS/ms），不能自交，只能作母本' }
  }
  const seeds = harvestSeedCount(plant)
  if (seeds <= 0) return { ok: false, reason: '结实率太低，没收到种子' }

  const rng = rngFor(state.worldSeed, 'harvest', 'self', plant.id, state.seq.lot)
  const groups = new Map<string, { genotype: Genotype; count: number }>()
  for (let i = 0; i < seeds; i++) {
    const g = selfGenotype(plant.genotype, rng)
    const k = genotypeKey(g)
    const hit = groups.get(k)
    if (hit) hit.count += 1
    else groups.set(k, { genotype: g, count: 1 })
  }
  const { lotIds } = pushGroupedLots(state, groups, {
    speciesId: plant.speciesId,
    generation: plant.generation + 1,
    origin: 'self',
    parents: [plant.id, plant.id],
    cytoplasm: plant.cytoplasm,
    transgenes: plant.transgenes,
    backgroundRecovery: plant.backgroundRecovery,
  })
  plant.seedHarvested = true
  plant.seedAccum = 0
  return { ok: true, lotIds, seeds }
}

function crossLots(
  state: GameState,
  motherId: string,
  fatherId: string,
  kind: 'cross' | 'backcross',
): LotHarvestResult {
  if (motherId === fatherId) return { ok: false, reason: '亲本不能是同一株（自交请用「自交留种」）' }
  const mother = state.plants[motherId]
  const father = state.plants[fatherId]
  if (!mother || !father) return { ok: false, reason: '找不到亲本植株' }
  const motherErr = checkHarvestable(mother, '母本')
  if (motherErr) return { ok: false, reason: motherErr }
  if (father.stage !== 'mature' || father.growth < 1) {
    return { ok: false, reason: '父本还没成熟' }
  }
  if (mother.speciesId !== father.speciesId) {
    return { ok: false, reason: '不同物种的远缘杂交需要实验室幼胚拯救（后续里程碑开放）' }
  }
  if (effectiveFertility(mother.genotype, mother.fertilityProb) <= 0) {
    return { ok: false, reason: '母本倍性不育，不能结种' }
  }
  if (!pollenFertile(father.genotype, father.cytoplasm)) {
    return { ok: false, reason: '父本花粉不育（CMS/ms），不能提供花粉' }
  }
  if (Math.floor(state.knowledge) < CROSS_KNOWLEDGE_COST) {
    return {
      ok: false,
      reason: `知识不够，${kind === 'cross' ? '杂交' : '回交'}需要 ${CROSS_KNOWLEDGE_COST} 知识（还差 ${CROSS_KNOWLEDGE_COST - Math.floor(state.knowledge)}）`,
    }
  }
  const seeds = harvestSeedCount(mother)
  if (seeds <= 0) return { ok: false, reason: '母本结实率太低，没收到种子' }

  state.knowledge -= CROSS_KNOWLEDGE_COST
  const rng = rngFor(state.worldSeed, 'harvest', kind, motherId, fatherId, state.seq.lot)
  const groups = new Map<string, { genotype: Genotype; count: number }>()
  for (let i = 0; i < seeds; i++) {
    const g = crossGenotypes(mother.genotype, father.genotype, rng)
    const k = genotypeKey(g)
    const hit = groups.get(k)
    if (hit) hit.count += 1
    else groups.set(k, { genotype: g, count: 1 })
  }
  const backgroundRecovery =
    kind === 'backcross'
      ? Math.min(1, 0.5 + 0.5 * (mother.backgroundRecovery ?? 0.5))
      : undefined
  const { lotIds } = pushGroupedLots(state, groups, {
    speciesId: mother.speciesId,
    generation: Math.max(mother.generation, father.generation) + 1,
    origin: kind,
    parents: [mother.id, father.id],
    cytoplasm: mother.cytoplasm,
    transgenes: mother.transgenes,
    backgroundRecovery,
  })
  mother.seedHarvested = true
  mother.seedAccum = 0
  return { ok: true, lotIds, seeds }
}

/** 杂交：母本 × 父本 → F1 种子（细胞质母系遗传、杂种优势按纯度生效） */
export function crossPlantLots(state: GameState, motherId: string, fatherId: string): LotHarvestResult {
  return crossLots(state, motherId, fatherId, 'cross')
}

/** 回交：母本 × 轮回亲本 → 回交后代（轮回到背景回收率递增） */
export function backcrossPlantLots(state: GameState, motherId: string, fatherId: string): LotHarvestResult {
  return crossLots(state, motherId, fatherId, 'backcross')
}

// ---------- 试验田 ----------

export interface TrialBuildResult {
  ok: boolean
  reason?: string
  cost?: number
}

export function buildTrial(state: GameState, x: number, y: number): TrialBuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field) return { ok: false, reason: '这块浮岛还没解锁' }
  if (field.use !== 'empty' || field.plantId) {
    return { ok: false, reason: field.use === 'crop' ? '这格已经种了作物' : '这格已经有建筑了' }
  }
  if (Math.floor(state.money) < TRIAL_BUILD_COST) {
    return { ok: false, reason: `经费不够，还差 ¥${TRIAL_BUILD_COST - Math.floor(state.money)}` }
  }
  state.money -= TRIAL_BUILD_COST
  field.use = 'trial'
  const level = 1
  field.trial = { level, plots: makePlots(trialPlotCount(level)) }
  return { ok: true, cost: TRIAL_BUILD_COST }
}

export function upgradeTrial(state: GameState, x: number, y: number): TrialBuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'trial' || !field.trial) return { ok: false, reason: '这里没有试验田' }
  const trial = field.trial
  const cost = trialUpgradeCost(trial.level)
  if (Math.floor(state.money) < cost) {
    return { ok: false, reason: `经费不够，还差 ¥${cost - Math.floor(state.money)}` }
  }
  state.money -= cost
  trial.level += 1
  const want = trialPlotCount(trial.level)
  trial.plots.push(...makePlots(want, trial.plots.length))
  return { ok: true, cost }
}

export interface PlotResult {
  ok: boolean
  reason?: string
  plantIds?: string[]
}

/** 在试验田某小区播一个品系（最多 3 株；不足 3 粒就按现有粒数播） */
export function plantInPlot(
  state: GameState,
  x: number,
  y: number,
  plotIndex: number,
  lotId: string,
): PlotResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'trial' || !field.trial) return { ok: false, reason: '这里没有试验田' }
  const plot = field.trial.plots.find((p) => p.index === plotIndex)
  if (!plot) return { ok: false, reason: '没有这个小区' }
  if (plot.plantIds.length > 0) return { ok: false, reason: '这个小区已经播过了' }
  const lot = state.lots[lotId]
  if (!lot) return { ok: false, reason: '找不到这份种子' }
  if (lot.count <= 0) return { ok: false, reason: '这份种子已经用完了' }

  const n = Math.min(TRIAL_PLANTS_PER_PLOT, lot.count)
  lot.count -= n
  if (lotId === STARTER_LOT_ID) state.starterSeeds = Math.max(0, state.starterSeeds - n)
  const plantIds: string[] = []
  for (let slot = 0; slot < n; slot++) {
    state.seq.plant += 1
    const id = `p${state.seq.plant}`
    const plant = {
      id,
      lotId: lot.id,
      speciesId: lot.speciesId,
      genotype: cloneGenotype(lot.genotype),
      cytoplasm: lot.cytoplasm,
      transgenes: lot.transgenes.map((t) => ({ ...t })),
      fertilityProb: lot.fertilityProb ?? 1,
      individual: makeIndividual(state.worldSeed, id),
      generation: lot.generation,
      backgroundRecovery: lot.backgroundRecovery,
      x,
      y,
      purity: lot.purity,
      growth: 0,
      stage: 'seedling',
      seedAccum: 0,
      earned: 0,
      inTrial: true,
      plotIndex,
      slotInPlot: slot,
    } as PlantState
    plant.phenotype = computePlantPhenotype(state, plant)
    state.plants[id] = plant
    plot.plantIds.push(id)
    plantIds.push(id)
  }
  plot.lotId = lotId
  return { ok: true, plantIds }
}

/** 取试验田里所有植株（按小区、株序） */
export function trialPlants(state: Pick<GameState, 'fields' | 'plants'>, x: number, y: number): PlantState[] {
  const trial: TrialState | undefined = state.fields[cellKey(x, y)]?.trial
  if (!trial) return []
  const out: PlantState[] = []
  for (const plot of trial.plots) {
    for (const id of plot.plantIds) {
      const p = state.plants[id]
      if (p) out.push(p)
    }
  }
  return out
}

/** 试验田播种后的统计（供面板/任务进度） */
export function trialCounts(state: Pick<GameState, 'fields'>): { trials: number; plantedPlots: number; maxLevel: number } {
  let trials = 0
  let plantedPlots = 0
  let maxLevel = 0
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'trial' || !f.trial) continue
    trials += 1
    maxLevel = Math.max(maxLevel, f.trial.level)
    plantedPlots += f.trial.plots.filter((p) => p.plantIds.length > 0).length
  }
  return { trials, plantedPlots, maxLevel }
}

