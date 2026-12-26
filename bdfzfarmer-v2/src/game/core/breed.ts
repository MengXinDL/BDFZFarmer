/**
 * M3 基础育种 + 试验田（纯数据函数，可 vitest 测试）：
 * - 自交留种 / 杂交 / 回交（每粒独立减数分离；同基因型合并为同一批次）
 * - 试验田：建/升级（4/8/16 小区）、小区播种（每小区 1 个品系群体，品系间杂交）
 * - 实验室小田地：单株床位播种，挑选变异单株、自交/杂交扩繁（种子进主库）
 * 规则见设计文档 §6.5 / §6.6 / §6.8
 */
import { rngFor } from './rng'
import {
  cloneGenotype,
  crossGenotypes,
  effectiveFertility,
  genotypeKey,
  pollenFertile,
  selfGenotype,
} from './genetics'
import { calcPurity } from './purity'
import { makeIndividual, neutralIndividual } from './individual'
import { POLYPLOID_FERTILITY_GAIN, createEmbryoCulture, hasAdjacentLab } from './lab'
import { computePlantPhenotype } from './plants'
import { cellKey } from './state'
import { STARTER_LOT_ID } from './lots'
import type { Cytoplasm, Genotype, PlantState, SeedLot, TransgeneEvent, TrialPlot, TrialPoolLot, TrialState } from './types'
import type { GameState } from './state'

// ---------- 数值常量 ----------

/** 杂交 / 回交每次消耗的知识（v0.20 全尺度 ×1000：2 → 2000） */
export const CROSS_KNOWLEDGE_COST = 2000
/** 建试验田费用（v0.20 全尺度 ×1000：33 → 33000） */
export const TRIAL_BUILD_COST = 33000
/** 试验田每小区播种株数（v0.22：小区 = 1 个品系群体，不再逐株拆分） */
export const TRIAL_PLANTS_PER_PLOT = 1
/** 试验田每小区代表的品系群体株数（与普通农田 1 单元当量同尺度） */
export const TRIAL_POPULATION_PER_PLOT = 10000

/**
 * 部分不育（新合成多倍体）自交/杂交后代的结实率：
 * 每代 +0.15 直至 1（约 5 代稳定）：0.35 → 0.50 → 0.65 → 0.80 → 0.95 → 1
 */
export function nextGenerationFertility(fp: number | undefined): number {
  const f = fp === undefined || !Number.isFinite(fp) ? 1 : Math.min(1, Math.max(0, fp))
  if (f >= 1) return 1
  if (f <= 0) return 0
  return Math.min(1, Math.round((f + POLYPLOID_FERTILITY_GAIN) * 100) / 100)
}

/** 试验田等级对应小区数：Lv1 4 / Lv2 8 / Lv3 16 */
export function trialPlotCount(level: number): number {
  return 4 * Math.pow(2, Math.max(1, level) - 1)
}

/** 试验田升级费用：v0.19 公式 ×1000（Lv1→2 约 33333，Lv2→3 约 66667） */
export function trialUpgradeCost(level: number): number {
  return Math.round((300000 * Math.pow(2, Math.max(1, level) - 1)) / 9)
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

/** 小区垄块边长（4 小区 2×2 用 0.36，8/16 小区用 0.32，避免相邻小区穿模） */
export function trialPatchSize(plotCount: number): number {
  return plotCount <= 4 ? 0.36 : 0.32
}

/**
 * 按田格内的局部偏移 (dx, dz) 点选小区：
 * 返回命中的小区序号（小区块 + 周边一圈透明缝隙都算），没命中返回 null。
 */
export function trialPlotAtPoint(
  plots: Array<{ index: number }>,
  dx: number,
  dz: number,
): number | null {
  const n = plots.length
  if (n <= 0) return null
  const half = trialPatchSize(n) / 2 + 0.05
  let best: number | null = null
  let bestD = Infinity
  for (const p of plots) {
    const off = trialPlotOffset(p.index, n)
    const ax = Math.abs(dx - off.ox)
    const az = Math.abs(dz - off.oz)
    if (ax <= half && az <= half) {
      const d = ax + az
      if (d < bestD) {
        bestD = d
        best = p.index
      }
    }
  }
  return best
}

export function trialPlantOffset(
  plotIndex: number,
  plotCount: number,
  slot: number,
): { ox: number; oz: number } {
  const c = trialPlotOffset(plotIndex, plotCount)
  const { cols } = trialGrid(plotCount)
  const spread = cols <= 2 ? 0.16 : 0.11
  return { ox: c.ox + (slot - (TRIAL_PLANTS_PER_PLOT - 1) / 2) * spread, oz: c.oz }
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
  /** 远缘杂交：产出的幼胚培养物（在实验室培养架；需幼胚拯救） */
  cultureId?: string
  labX?: number
  labY?: number
  embryo?: boolean
}

function isBreedablePlant(plant: PlantState): boolean {
  return !!plant.inTrial || !!plant.inLabBed
}

function checkHarvestable(plant: PlantState, label = ''): string | null {
  if (!isBreedablePlant(plant)) {
    return `${label}来自普通农田（群体单元），不能用来育种——请到实验室小田地或试验田选品系`
  }
  if (plant.stage !== 'mature' || plant.growth < 1) return `${label}还没成熟，成熟后才能留种`
  if (plant.seedHarvested) return `${label}已经留过种了（每株只能收一次）`
  const ph = plant.phenotype
  if (!ph || ph.fertilityProb <= 0 || !ph.fertility) {
    return `${label}不育（倍性/结实率 0），不能留种`
  }
  return null
}

/** 找到植株所在的试验田（返回田块坐标/小区与它的独立种子池；不在试验田返回 null） */
export function trialLocOfPlant(
  state: Pick<GameState, 'fields'>,
  plantId: string,
): { x: number; y: number; plotIndex: number; pool: TrialPoolLot[] } | null {
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'trial' || !f.trial) continue
    for (const plot of f.trial.plots) {
      if (plot.plantIds.includes(plantId)) {
        if (!f.trial.pool) f.trial.pool = []
        return { x: f.x, y: f.y, plotIndex: plot.index, pool: f.trial.pool }
      }
    }
  }
  return null
}

/** 试验田独立种子池的默认批次名：TH(1,0)-A1-01 */
export function trialDefaultLotName(x: number, y: number, plotIndex: number, seq: number): string {
  return `TH(${x},${y})-${plotLabel(plotIndex)}-${String(seq).padStart(2, '0')}`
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
    /** 结实率系数（部分不育多倍体 <1；普通批次缺省 1） */
    fertilityProb?: number
    /** 母本在试验田时：留种只进该试验田独立池，不进主库 */
    trial?: { x: number; y: number; plotIndex: number; pool: TrialPoolLot[] } | null
  },
): { lotIds: string[]; seeds: number } {
  const lotIds: string[] = []
  let seeds = 0
  for (const { genotype, count } of groups.values()) {
    state.seq.lot += 1
    if (meta.trial) {
      const pool = meta.trial.pool
      const pid = `tp-${state.seq.lot}`
      const defaultName = trialDefaultLotName(
        meta.trial.x,
        meta.trial.y,
        meta.trial.plotIndex,
        pool.length + 1,
      )
      const entry: TrialPoolLot = {
        id: pid,
        speciesId: meta.speciesId,
        genotype,
        cytoplasm: meta.cytoplasm,
        transgenes: meta.transgenes.map((t) => ({ ...t })),
        generation: meta.generation,
        parents: meta.parents,
        backgroundRecovery: meta.backgroundRecovery,
        fertilityProb: meta.fertilityProb !== undefined && meta.fertilityProb < 1 ? meta.fertilityProb : undefined,
        purity: calcPurity(genotype),
        origin: meta.origin,
        count,
        mode: 'store',
        defaultName,
        sourcePlot: meta.trial.plotIndex,
      }
      pool.push(entry)
      lotIds.push(pid)
      seeds += count
      continue
    }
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
      fertilityProb: meta.fertilityProb !== undefined && meta.fertilityProb < 1 ? meta.fertilityProb : undefined,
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
  const trial = trialLocOfPlant(state, plant.id)
  const { lotIds } = pushGroupedLots(state, groups, {
    speciesId: plant.speciesId,
    generation: plant.generation + 1,
    origin: 'self',
    parents: [plant.id, plant.id],
    cytoplasm: plant.cytoplasm,
    transgenes: plant.transgenes,
    backgroundRecovery: plant.backgroundRecovery,
    fertilityProb: nextGenerationFertility(plant.fertilityProb),
    trial,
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
  if (!isBreedablePlant(father)) {
    return { ok: false, reason: '父本来自普通农田（群体单元），不能用来育种——请到实验室小田地或试验田选品系' }
  }
  if (father.stage !== 'mature' || father.growth < 1) {
    return { ok: false, reason: '父本还没成熟' }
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
  // 远缘杂交（跨物种）：不结种子，改为在实验室做「幼胚拯救」（需 Lv1 实验室 + 空皿位）
  if (mother.speciesId !== father.speciesId) {
    if (kind === 'backcross') {
      return { ok: false, reason: '回交需要同物种的轮回亲本；远缘杂交请用「杂交」走幼胚拯救' }
    }
    const emb = createEmbryoCulture(state, mother, father)
    if (!emb.ok) return { ok: false, reason: emb.reason }
    state.knowledge -= CROSS_KNOWLEDGE_COST
    mother.seedHarvested = true
    mother.seedAccum = 0
    return { ok: true, seeds: 0, lotIds: [], cultureId: emb.cultureId, labX: emb.labX, labY: emb.labY, embryo: true }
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
  const trial = trialLocOfPlant(state, mother.id)
  const { lotIds } = pushGroupedLots(state, groups, {
    speciesId: mother.speciesId,
    generation: Math.max(mother.generation, father.generation) + 1,
    origin: kind,
    parents: [mother.id, father.id],
    cytoplasm: mother.cytoplasm,
    transgenes: mother.transgenes,
    backgroundRecovery,
    fertilityProb: nextGenerationFertility(mother.fertilityProb),
    trial,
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
  // v0.21：试验田需紧邻（上下左右）至少 1 座实验室（组培/检测/取材支撑）
  if (!hasAdjacentLab(state, x, y)) {
    return { ok: false, reason: '试验田需紧邻（上下左右）1 座实验室——先在相邻空地建实验室 Lv1' }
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

/** 在试验田某小区播一个品系：1 粒种子 → 1 个品系群体（约 1 万株，按品系平均表现） */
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

  // 小区 = 一个品系群体：每次播 1 粒（代表约 1 万株），不拆成单株对象
  lot.count -= 1
  if (lotId === STARTER_LOT_ID) state.starterSeeds = Math.max(0, state.starterSeeds - 1)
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
    individual: neutralIndividual(),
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
    slotInPlot: 0,
    population: TRIAL_POPULATION_PER_PLOT,
  } as PlantState
  plant.phenotype = computePlantPhenotype(state, plant)
  state.plants[id] = plant
  plot.plantIds.push(id)
  plot.lotId = lotId
  return { ok: true, plantIds: [id] }
}

export interface SmallFieldPlantResult {
  ok: boolean
  reason?: string
  plantId?: string
}

/**
 * 实验室「小田地」单株床位播种：1 粒种子 → 1 株真实单株（保留个体差异，可选变异株、扩繁留种）。
 * 床位归属实验室地块 (labX, labY) 的 lab.smallField.beds[bedIndex]。
 */
export function plantInSmallField(
  state: GameState,
  labX: number,
  labY: number,
  bedIndex: number,
  lotId: string,
): SmallFieldPlantResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const sf = field.lab.smallField ?? (field.lab.smallField = { beds: [] })
  if (bedIndex < 0 || bedIndex >= sf.beds.length) return { ok: false, reason: '没有这个床位' }
  if (sf.beds[bedIndex]) return { ok: false, reason: '这个床位已经种了' }
  const lot = state.lots[lotId]
  if (!lot) return { ok: false, reason: '找不到这份种子' }
  if (lot.count <= 0) return { ok: false, reason: '这份种子已经用完了' }

  lot.count -= 1
  if (lotId === STARTER_LOT_ID) state.starterSeeds = Math.max(0, state.starterSeeds - 1)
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
    x: labX,
    y: labY,
    purity: lot.purity,
    growth: 0,
    stage: 'seedling',
    seedAccum: 0,
    earned: 0,
    inLabBed: true,
    labBed: bedIndex,
  } as PlantState
  plant.phenotype = computePlantPhenotype(state, plant)
  state.plants[id] = plant
  sf.beds[bedIndex] = id
  return { ok: true, plantId: id }
}

/** 小区代表株：优先成熟未留种 → 成熟 → 第一株（近景选亲本 / 查看详情共用） */
export function trialPlotRepresentative(
  plot: Pick<TrialPlot, 'plantIds'>,
  plants: Record<string, PlantState>,
): PlantState | undefined {
  const list: PlantState[] = []
  for (const id of plot.plantIds) {
    const p = plants[id]
    if (p) list.push(p)
  }
  return (
    list.find((p) => p.stage === 'mature' && !p.seedHarvested) ??
    list.find((p) => p.stage === 'mature') ??
    list[0]
  )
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



// ---------- 试验田独立种子池：投产 / 植株排位 ----------

export interface PromoteResult {
  ok: boolean
  reason?: string
  lotId?: string
  name?: string
}

/**
 * 将试验田种子池中的一批种子「投入生产」：
 * 可选改名（留空或沿用默认名），复制为新批次进入主种子库并从池中移除。
 */
export function promoteTrialLot(
  state: GameState,
  x: number,
  y: number,
  poolId: string,
  customName?: string,
): PromoteResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'trial' || !field.trial) return { ok: false, reason: '这里没有试验田' }
  const pool = field.trial.pool
  if (!pool || !pool.length) return { ok: false, reason: '本试验田的种子池是空的' }
  const idx = pool.findIndex((p) => p.id === poolId)
  if (idx < 0) return { ok: false, reason: '找不到这批种子' }
  const entry = pool[idx]!
  const name = (customName ?? '').trim() || entry.defaultName
  if (name.length > 24) return { ok: false, reason: '名称最多 24 个字' }
  state.seq.lot += 1
  const lotId = `lot-${state.seq.lot}`
  const { defaultName: _dn, sourcePlot: _sp, ...rest } = entry
  const lot: SeedLot = { ...rest, id: lotId, count: entry.count, mode: 'store', name }
  state.lots[lotId] = lot
  pool.splice(idx, 1)
  return { ok: true, lotId, name }
}

export interface MovePlantResult {
  ok: boolean
  reason?: string
}

/**
 * 调整试验田里植株的位置：拖到同小区另一株位（重排）或别的小区株位（空位则移入，有株则交换）。
 * 不改变小区归属品系之外的基因型，只更新 plotIndex / slotInPlot 与 plantIds 顺序。
 */
export function moveTrialPlant(
  state: GameState,
  x: number,
  y: number,
  plantId: string,
  toPlotIndex: number,
  toSlot: number,
): MovePlantResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'trial' || !field.trial) return { ok: false, reason: '这里没有试验田' }
  const trial = field.trial
  const plant = state.plants[plantId]
  if (!plant) return { ok: false, reason: '找不到这株植株' }
  let fromPlot: TrialPlot | undefined
  let fromSlot = -1
  for (const plot of trial.plots) {
    const i = plot.plantIds.indexOf(plantId)
    if (i >= 0) {
      fromPlot = plot
      fromSlot = i
      break
    }
  }
  if (!fromPlot) return { ok: false, reason: '这株不在本试验田里' }
  const target = trial.plots.find((p) => p.index === toPlotIndex)
  if (!target) return { ok: false, reason: '没有这个小区' }
  const slot = Math.max(0, Math.min(TRIAL_PLANTS_PER_PLOT - 1, toSlot))
  if (fromPlot.index === target.index && fromSlot === Math.min(slot, fromPlot.plantIds.length - 1)) {
    return { ok: true }
  }
  if (fromPlot.index === target.index) {
    const arr = [...fromPlot.plantIds]
    const [moved] = arr.splice(fromSlot, 1)
    if (!moved) return { ok: false, reason: '植株位置异常' }
    const at = Math.min(slot, arr.length)
    arr.splice(at, 0, moved)
    fromPlot.plantIds = arr
  } else {
    const occupant = target.plantIds[slot]
    if (occupant) {
      fromPlot.plantIds[fromSlot] = occupant
      target.plantIds[slot] = plantId
    } else {
      fromPlot.plantIds.splice(fromSlot, 1)
      const at = Math.min(slot, target.plantIds.length)
      target.plantIds.splice(at, 0, plantId)
      if (!target.lotId) target.lotId = plant.lotId
    }
    if (fromPlot.plantIds.length === 0) delete fromPlot.lotId
  }
  for (const plot of [fromPlot, target]) {
    plot.plantIds.forEach((id, i) => {
      const p = state.plants[id]
      if (p) {
        p.plotIndex = plot.index
        p.slotInPlot = i
      }
    })
  }
  return { ok: true }
}
