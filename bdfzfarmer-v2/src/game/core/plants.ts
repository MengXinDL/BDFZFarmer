/**
 * M2 种植循环（纯数据函数，可 vitest 测试）：
 * SeedLot 进田 → 逐株生长/产出 → 成熟累积种子；
 * 试验站产 knowledge；虫害/病害事件；快进收费结算。
 */
import { getSpecies } from '@/game/config/species'
import { rngFor } from './rng'
import { fastForwardCost } from './time'
import { cloneGenotype } from './genetics'
import { makeIndividual } from './individual'
import { calcPhenotype } from './phenotype'
import { STARTER_LOT_ID } from './lots'
import { cellKey, emptyOutbreak } from './state'
import type { Environment, Outbreak, OutbreakState, Phenotype, PlantState, SeedLot } from './types'
import type { GameState } from './state'

export type { Outbreak, OutbreakState }

// ---------- 数值常量 ----------

/** 建试验站费用（money） */
export const STATION_BUILD_COST = 120
/** 试验站升级费用：100 × e^level（level 为当前等级） */
export function stationUpgradeCost(level: number): number {
  return Math.round(100 * Math.exp(level))
}
/** 试验站每秒知识产出：0.08 × 2.8^(level-1)（Lv1 ≈ 0.08/s，1 游戏日约 48 知识） */
export function stationKnowledgePerSec(level: number): number {
  return 0.08 * Math.pow(2.8, level - 1)
}

// ---------- 普通农田群体（每格一小片田） ----------

/** 每格显示 3×3 穴；每显示一株代表 10 株真实作物 → 每格约 90 株 */
export const FIELD_HILL_GRID = 3
export const FIELD_PLANTS_PER_HILL = 10
export const FIELD_HILLS = FIELD_HILL_GRID * FIELD_HILL_GRID
export const FIELD_POP_PER_CELL = FIELD_HILLS * FIELD_PLANTS_PER_HILL

/** 3×3 穴在田格内的偏移与缩放（渲染用；让每格看起来是一片田而不是一株） */
export const FIELD_HILL_LAYOUT: ReadonlyArray<{ ox: number; oz: number; scale: number }> = (() => {
  const out: Array<{ ox: number; oz: number; scale: number }> = []
  const coords = [-0.27, 0, 0.27]
  const scales = [0.52, 0.46, 0.5, 0.47, 0.54, 0.48, 0.5, 0.45, 0.51]
  let k = 0
  for (const oz of coords) {
    for (const ox of coords) {
      out.push({ ox, oz, scale: scales[k % scales.length]! })
      k += 1
    }
  }
  return out
})()

// ---------- 环境与表型 ----------

export function currentOutbreaks(
  state: Pick<GameState, 'outbreak' | 'gameTimeDays'>,
): { pest: Outbreak | null; disease: Outbreak | null } {
  const day = state.gameTimeDays
  const o = state.outbreak
  return {
    pest: o?.pest && day < o.pest.untilDay ? o.pest : null,
    disease: o?.disease && day < o.disease.untilDay ? o.disease : null,
  }
}

/** 按距爆发原点的曼哈顿距离衰减（原地 100%，邻格 60%，2 格 32%，3 格 16%，更远 4%） */
const SPREAD_FALLOFF = [1, 0.6, 0.32, 0.16] as const

/**
 * 某格受到的病虫害压力：爆发从原点株/地块向相邻地块逐格扩散衰减。
 * 旧存档没有 origin 时沿用全图同压。
 */
export function outbreakPressureAt(
  state: Pick<GameState, 'outbreak' | 'gameTimeDays'>,
  x: number,
  y: number,
  kind: 'pest' | 'disease',
): number {
  const o = currentOutbreaks(state)[kind]
  if (!o) return 0
  if (o.ox === undefined || o.oy === undefined) return o.pressure
  const d = Math.abs(x - o.ox) + Math.abs(y - o.oy)
  const f = d < SPREAD_FALLOFF.length ? SPREAD_FALLOFF[d]! : 0.04
  return o.pressure * f
}

export function computePlantPhenotype(state: GameState, plant: PlantState): Phenotype {
  const species = getSpecies(plant.speciesId)
  const field = state.fields[cellKey(plant.x, plant.y)]
  const env: Environment = {
    temp: field?.temp ?? 1.4,
    moist: field?.moist ?? 0.5,
    pestPressure: outbreakPressureAt(state, plant.x, plant.y, 'pest'),
    diseasePressure: outbreakPressureAt(state, plant.x, plant.y, 'disease'),
  }
  const lot = state.lots?.[plant.lotId]
  const isF1 = lot?.origin === 'cross' && lot.generation === 1
  return calcPhenotype(species, plant.genotype, plant.individual, env, {
    cytoplasm: plant.cytoplasm,
    transgenes: plant.transgenes,
    fertilityProb: plant.fertilityProb,
    purity: plant.purity,
    isF1,
  })
}

/** 事件开始/结束时刷新所有植株的表型（含病虫害损失与外观） */
export function refreshPhenotypes(state: GameState): void {
  for (const plant of Object.values(state.plants)) {
    if (plant.stage === 'dead') continue
    plant.phenotype = computePlantPhenotype(state, plant)
  }
}

// ---------- 种植 ----------

export function stageForGrowth(growth: number): PlantState['stage'] {
  if (growth >= 1) return 'mature'
  if (growth < 0.25) return 'seedling'
  return 'growing'
}

/** 各生长阶段的产出/生长系数 */
export function stageYieldFactor(stage: PlantState['stage']): number {
  switch (stage) {
    case 'seedling':
      return 0.25
    case 'growing':
      return 0.6
    case 'mature':
      return 1
    default:
      return 0
  }
}

export interface PlantResult {
  ok: boolean
  reason?: string
  plantId?: string
}

/** 从品系批次取 1 粒种子种到指定浮岛格（每格 1 株） */
export function plantFromLot(state: GameState, x: number, y: number, lotId: string): PlantResult {
  const field = state.fields[cellKey(x, y)]
  if (!field) return { ok: false, reason: '这块浮岛还没解锁' }
  if (field.use !== 'empty' || field.plantId) {
    return { ok: false, reason: field.use === 'station' ? '这格已经建了试验站' : '这格已经种了作物' }
  }
  const lot: SeedLot | undefined = state.lots[lotId]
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
    x,
    y,
    purity: lot.purity,
    growth: 0,
    stage: 'seedling',
    seedAccum: 0,
    earned: 0,
  } as PlantState
  plant.phenotype = computePlantPhenotype(state, plant)
  field.use = 'crop'
  field.plantId = id
  state.plants[id] = plant
  return { ok: true, plantId: id }
}

export function removePlantFromField(state: GameState, x: number, y: number): boolean {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'crop' || !field.plantId) return false
  delete state.plants[field.plantId]
  delete field.plantId
  field.use = 'empty'
  return true
}

// ---------- 试验站 ----------

export interface BuildResult {
  ok: boolean
  reason?: string
  cost?: number
}

export function buildStation(state: GameState, x: number, y: number): BuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field) return { ok: false, reason: '这块浮岛还没解锁' }
  if (field.use !== 'empty' || field.plantId) {
    return { ok: false, reason: field.use === 'crop' ? '这格已经种了作物' : '这格已经有建筑了' }
  }
  if (Math.floor(state.money) < STATION_BUILD_COST) {
    return { ok: false, reason: `经费不够，还差 ¥${STATION_BUILD_COST - Math.floor(state.money)}` }
  }
  state.money -= STATION_BUILD_COST
  field.use = 'station'
  field.stationLevel = 1
  return { ok: true, cost: STATION_BUILD_COST }
}

export function upgradeStation(state: GameState, x: number, y: number): BuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'station') return { ok: false, reason: '这里没有试验站' }
  const level = field.stationLevel ?? 1
  const cost = stationUpgradeCost(level)
  if (Math.floor(state.money) < cost) {
    return { ok: false, reason: `经费不够，还差 ¥${cost - Math.floor(state.money)}` }
  }
  state.money -= cost
  field.stationLevel = level + 1
  return { ok: true, cost }
}

// ---------- 快进（收费） ----------

export interface FastForwardResult {
  ok: boolean
  reason?: string
  cost?: number
  usedTicket?: boolean
  gain?: number
}

/** 剩余成熟所需游戏日（环境不适返回 Infinity） */
export function remainingGrowthDays(plant: PlantState): number {
  const ph = plant.phenotype
  if (!ph) return Infinity
  if (plant.stage === 'mature' || plant.growth >= 1) return 0
  const env = ph.envFactor.combined
  if (env <= 0.02) return Infinity
  return ((1 - plant.growth) * ph.growthDays) / env
}

/**
 * 快速推进一株到成熟：
 * 收费 = max(5, ceil(跳过游戏天数 × 25)) money，有快进券优先用券；
 * 期间产出按平均阶段系数 0.6 结算，不推进全局时间。
 */
export function fastForwardPlant(state: GameState, plantId: string): FastForwardResult {
  const plant = state.plants[plantId]
  if (!plant) return { ok: false, reason: '找不到这株作物' }
  if (plant.stage === 'mature' || plant.growth >= 1) return { ok: false, reason: '已经成熟了' }
  const days = remainingGrowthDays(plant)
  if (!Number.isFinite(days)) return { ok: false, reason: '环境不适，植株停止生长，快进也没用' }
  const cost = fastForwardCost(days)
  let usedTicket = false
  if (state.fastForwardTickets > 0) {
    state.fastForwardTickets -= 1
    usedTicket = true
  } else if (Math.floor(state.money) >= cost) {
    state.money -= cost
  } else {
    return { ok: false, reason: `经费不够，快进需要 ¥${cost}（或 1 张快进券）`, cost }
  }
  const ph = plant.phenotype!
  const remainSec = days * state.gameDaySeconds
  const gain = ph.yieldPerSec * 0.6 * remainSec
  state.money += gain
  plant.earned += gain
  plant.growth = 1
  plant.stage = 'mature'
  return { ok: true, cost, usedTicket, gain }
}

// ---------- 时间推进 ----------

export interface TickSummary {
  moneyGained: number
  knowledgeGained: number
  matured: string[]
  events: Array<{ kind: 'pest' | 'disease'; pressure: number; untilDay: number }>
  ended: Array<'pest' | 'disease'>
}

function emptySummary(): TickSummary {
  return { moneyGained: 0, knowledgeGained: 0, matured: [], events: [], ended: [] }
}

/** 跨过某个整数游戏日时检查事件过期并确定性 roll 新事件 */
function crossDay(state: GameState, day: number, summary: TickSummary): void {
  if (!state.outbreak) state.outbreak = emptyOutbreak()
  const o = state.outbreak
  if (o.pest && day >= o.pest.untilDay) {
    o.pest = null
    summary.ended.push('pest')
  }
  if (o.disease && day >= o.disease.untilDay) {
    o.disease = null
    summary.ended.push('disease')
  }
  const rng = rngFor(state.worldSeed, 'outbreak', day)
  // 爆发起点：随机落在某块已种作物的田格上（有虫/病源才会向外扩散）
  const cropCells = Object.values(state.fields)
    .filter((f) => f.unlocked && f.use === 'crop' && !!f.plantId)
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const pickOrigin = (kind: 'pest' | 'disease'): { ox?: number; oy?: number } => {
    if (!cropCells.length) return {}
    const r = rngFor(state.worldSeed, 'outbreak-origin', day, kind)()
    const c = cropCells[Math.min(cropCells.length - 1, Math.floor(r * cropCells.length))]!
    return { ox: c.x, oy: c.y }
  }
  let changed = false
  if (!o.pest && rng() < 0.16) {
    const pressure = 0.45 + rng() * 0.4
    o.pest = { startedDay: day, untilDay: day + 1, pressure, ...pickOrigin('pest') }
    summary.events.push({ kind: 'pest', pressure, untilDay: day + 1 })
    changed = true
  }
  if (!o.disease && rng() < 0.13) {
    const pressure = 0.4 + rng() * 0.4
    o.disease = { startedDay: day, untilDay: day + 1, pressure, ...pickOrigin('disease') }
    summary.events.push({ kind: 'disease', pressure, untilDay: day + 1 })
    changed = true
  }
  if (changed) refreshPhenotypes(state)
}

export interface AdvanceOptions {
  /** 离线结算：只推进生长/经费/积种，不产知识（防止挂机刷育种资源） */
  offline?: boolean
}

function applyGrowth(
  state: GameState,
  dtSec: number,
  summary: TickSummary,
  opts: AdvanceOptions = {},
): void {
  const dtDays = dtSec / state.gameDaySeconds
  for (const plant of Object.values(state.plants)) {
    if (plant.stage === 'dead') continue
    const ph = plant.phenotype ?? (plant.phenotype = computePlantPhenotype(state, plant))
    if (plant.stage !== 'mature') {
      const env = ph.envFactor.combined
      if (env > 0) {
        plant.growth = Math.min(1, plant.growth + (dtDays * env) / Math.max(0.1, ph.growthDays))
      }
      const st = stageForGrowth(plant.growth)
      if (st !== plant.stage) {
        plant.stage = st
        if (st === 'mature') summary.matured.push(plant.id)
      }
    }
    const sf = stageYieldFactor(plant.stage)
    if (sf > 0 && !plant.inTrial) {
      const gain = ph.yieldPerSec * sf * dtSec
      if (gain > 0) {
        state.money += gain
        plant.earned += gain
        summary.moneyGained += gain
      }
    }
    if (plant.stage === 'mature') {
      const seedGain = ph.seedPerSec * dtSec * (ph.shatter ? 0.35 : 1)
      if (seedGain > 0) plant.seedAccum += seedGain
    }
  }
  if (!opts.offline) {
    for (const field of Object.values(state.fields)) {
      if (field.use === 'station') {
        const k = stationKnowledgePerSec(field.stationLevel ?? 1) * dtSec
        if (k > 0) {
          state.knowledge += k
          summary.knowledgeGained += k
        }
      }
    }
  }
}

/**
 * 推进游戏时间（游戏秒）：按整数游戏日边界切段，
 * 每段累积生长/产出/知识，跨日时 roll 病虫害事件。
 */
export function advanceGame(
  state: GameState,
  dtGameSec: number,
  opts: AdvanceOptions = {},
): TickSummary {
  const summary = emptySummary()
  if (!(dtGameSec > 0) || !(state.gameDaySeconds > 0)) return summary
  if (!state.outbreak) state.outbreak = emptyOutbreak()
  let remainDays = dtGameSec / state.gameDaySeconds
  let guard = 0
  while (remainDays > 1e-9 && guard++ < 10000) {
    const day = state.gameTimeDays
    const nextBoundary = Math.floor(day + 1e-9) + 1
    const untilBoundary = Math.max(0, nextBoundary - day)
    if (remainDays < untilBoundary) {
      applyGrowth(state, remainDays * state.gameDaySeconds, summary, opts)
      state.gameTimeDays += remainDays
      remainDays = 0
    } else {
      if (untilBoundary > 1e-9) applyGrowth(state, untilBoundary * state.gameDaySeconds, summary, opts)
      remainDays -= untilBoundary
      state.gameTimeDays = nextBoundary
      crossDay(state, nextBoundary, summary)
      if (remainDays < 1e-9) remainDays = 0
    }
  }
  return summary
}

/** 所有品系的种子总数 */
export function totalSeeds(state: Pick<GameState, 'lots'>): number {
  return Object.values(state.lots).reduce((acc, lot) => acc + lot.count, 0)
}

/** 当前每秒知识产出（供 HUD） */
export function knowledgePerSec(state: Pick<GameState, 'fields'>): number {
  let rate = 0
  for (const f of Object.values(state.fields)) {
    if (f.use === 'station') rate += stationKnowledgePerSec(f.stationLevel ?? 1)
  }
  return rate
}

/** 当前每秒经费产出（供 HUD） */
export function moneyPerSec(state: Pick<GameState, 'plants'>): number {
  let rate = 0
  for (const p of Object.values(state.plants)) {
    if (p.stage === 'dead' || !p.phenotype || p.inTrial) continue
    rate += p.phenotype.yieldPerSec * stageYieldFactor(p.stage)
  }
  return rate
}
