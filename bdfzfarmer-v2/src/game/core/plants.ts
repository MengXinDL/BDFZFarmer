/**
 * M2 种植循环（纯数据函数，可 vitest 测试）：
 * SeedLot 进田 → 逐株生长/产出 → 成熟累积种子；
 * 试验站产 knowledge；虫害/病害事件；快进收费结算。
 */
import { getSpecies } from '@/game/config/species'
import { rngFor } from './rng'
import { fastForwardCost } from './time'
import { cloneGenotype } from './genetics'
import { cultureStepAll, type CultureEvent } from './lab'
import { makeIndividual } from './individual'
import { calcPhenotype } from './phenotype'
import { STARTER_LOT_ID } from './lots'
import { cellKey, emptyOutbreak } from './state'
import type { Environment, Outbreak, OutbreakState, Phenotype, PlantState, SeedLot } from './types'
import type { FieldState, GameState } from './state'

export type { Outbreak, OutbreakState }

// ---------- 数值常量 ----------

/** 建试验站费用（money；v0.20 全尺度 ×1000：13 → 13000） */
export const STATION_BUILD_COST = 13000
/** 试验站升级费用：v0.19 公式 ×1000（Lv1→2 约 30214） */
export function stationUpgradeCost(level: number): number {
  return Math.round((100000 * Math.exp(level)) / 9)
}
/** 试验站每秒知识产出：v0.19 公式 ×1000（Lv1 ≈ 8.89/s，1 游戏日约 5333 知识） */
export function stationKnowledgePerSec(level: number): number {
  return (80 / 9) * Math.pow(2.8, level - 1)
}

// ---------- 普通农田：4×4 共 16 个播种单元（1 单元 = 1 万株麦子，满格 16 万株 ≈ 一亩） ----------

/** 每格 4×4 共 16 个单元（每单元一个独立植株对象，播种 1 粒长 1 单元） */
export const FIELD_SLOT_GRID = 4
export const FIELD_SLOTS = FIELD_SLOT_GRID * FIELD_SLOT_GRID

/** 16 个单元在田格内的偏移与渲染缩放（显示越多 = 种得越密；多种作物各自可见） */
export const FIELD_SLOT_LAYOUT: ReadonlyArray<{ ox: number; oz: number; scale: number }> = (() => {
  const out: Array<{ ox: number; oz: number; scale: number }> = []
  const coords = [-0.31, -0.103, 0.103, 0.31]
  const scales = [
    0.5, 0.45, 0.48, 0.43, 0.44, 0.51, 0.43, 0.47, 0.48, 0.43, 0.5, 0.45, 0.43, 0.47, 0.46, 0.49,
  ]
  let k = 0
  for (const oz of coords) {
    for (const ox of coords) {
      out.push({ ox, oz, scale: scales[k % scales.length]! })
      k += 1
    }
  }
  return out
})()
/** 旧名兼容（v0.18 曾称“穴”）；等同于 FIELD_SLOT_LAYOUT */
export const FIELD_HILL_LAYOUT = FIELD_SLOT_LAYOUT

/** 稀疏/密植对病虫害的放大：1 单元时 ×0.65，满 16 单元 ×1.0（线性插值，体现疏密差异） */
export const FIELD_DENSITY_MIN_FACTOR = 0.65
/** 同格 2 个及以上品系（间行混种）时的病虫害压力系数（多样性屏障） */
export const FIELD_DIVERSITY_PRESSURE_FACTOR = 0.75

/** 倒伏：≤8 单元/亩（半格）不倒伏；超过后随密度线性上升，满 16 单元时单株倒伏概率 32% */
export const FIELD_LODGING_SAFE_UNITS = 8
export const FIELD_LODGING_MAX_RISK = 0.32
/** 倒伏株的产出/产种折减 */
export const FIELD_LODGING_YIELD_FACTOR = 0.55
export const FIELD_LODGING_SEED_FACTOR = 0.6

/** 某物种每个「一单元」对象代表多少真实株（v0.20：缺省 1000，如果树占千株麦子地；大田作物配置 10000） */
export function plantsPerUnitOf(speciesId: string): number {
  return getSpecies(speciesId).plantsPerUnit ?? 1000
}

/** 本格当前倒伏风险（仅普通农田按播种密度计算；试验田/空地 0） */
export function fieldLodgingRisk(field: FieldState | undefined): number {
  if (!field || field.use !== 'crop') return 0
  const n = fieldPlantCount(field)
  if (n <= FIELD_LODGING_SAFE_UNITS) return 0
  const t = (n - FIELD_LODGING_SAFE_UNITS) / (FIELD_SLOTS - FIELD_LODGING_SAFE_UNITS)
  return Math.min(1, Math.max(0, t)) * FIELD_LODGING_MAX_RISK
}

/** 本格播种方式速览：稀植/常规/密植 + 单作/间行混种（供详情与选种器显示） */
export function fieldSowingLabel(state: Pick<GameState, 'plants'>, field: FieldState | undefined): string {
  if (!field || field.use !== 'crop') return '未播种'
  const n = fieldPlantCount(field)
  if (n <= 0) return '未播种'
  const density = n <= 5 ? '稀植' : n <= 10 ? '常规' : '密植'
  const varieties = fieldVarietyCount(state, field)
  const pattern = varieties >= 2 ? `间行混种 ${varieties} 品系` : '单作品系'
  return `${density} · ${pattern}（${n}/${FIELD_SLOTS} 单元/亩）`
}

/** 读某格全部非空株位植株 ID（按株位 0..15 顺序） */
export function fieldPlantIds(field: FieldState | undefined): string[] {
  return fieldSlotIds(field).filter((x): x is string => !!x)
}

/** 读某格固定 16 株位（空位 null） */
export function fieldSlotIds(field: FieldState | undefined): Array<string | null> {
  const slots: Array<string | null> = Array(FIELD_SLOTS).fill(null)
  if (!field) return slots
  if (Array.isArray(field.plantIds)) {
    const n = Math.min(FIELD_SLOTS, field.plantIds.length)
    for (let i = 0; i < n; i++) slots[i] = field.plantIds[i] ?? null
  } else if (field.plantId) {
    // 旧结构（单株）兜底：放到 0 号株位
    slots[0] = field.plantId
  }
  return slots
}

/** 本格已种单元数（对象数，0..16） */
export function fieldPlantCount(field: FieldState | undefined): number {
  return fieldPlantIds(field).length
}

/** 下一个空株位序号；满格返回 -1 */
export function fieldFreeSlot(field: FieldState | undefined): number {
  return fieldSlotIds(field).indexOf(null)
}

export function fieldHasPlants(field: FieldState | undefined): boolean {
  return fieldPlantCount(field) > 0
}

/** 同步写入株位数组并维护兼容字段 plantId（首个非空株） */
function writeFieldSlots(field: FieldState, slots: Array<string | null>): void {
  field.plantIds = slots
  const first = slots.find((x): x is string => !!x)
  if (first) field.plantId = first
  else delete field.plantId
}

/** 本格当量群体（真实株数 = Σ 各单元所在物种 plantsPerUnit；16 单元麦子 = 16 万株/亩） */
export function fieldPopulation(state: Pick<GameState, 'plants'>, field: FieldState): number {
  let n = 0
  for (const id of fieldPlantIds(field)) {
    const p = state.plants[id]
    if (p) n += plantsPerUnitOf(p.speciesId)
  }
  return n
}

/** 疏密系数：稀植病虫害压力低、密植更易株间传播（仅普通农田生效） */
export function fieldDensityFactor(field: FieldState | undefined): number {
  if (!field || field.use !== 'crop') return 1
  const n = fieldPlantCount(field)
  if (n <= 0) return 1
  return FIELD_DENSITY_MIN_FACTOR + (1 - FIELD_DENSITY_MIN_FACTOR) * (n / FIELD_SLOTS)
}

/** 同格不同品系数（按物种 + 基因型区分；用于间行混种的多样性效应） */
export function fieldVarietyCount(state: Pick<GameState, 'plants'>, field: FieldState): number {
  const set = new Set<string>()
  for (const id of fieldPlantIds(field)) {
    const p = state.plants[id]
    if (!p) continue
    set.add(`${p.speciesId}|${JSON.stringify(p.genotype)}`)
  }
  return set.size
}

/** 间行系数：同格 ≥2 个品系混种 → 病虫害压力 ×0.75；单一品系 ×1 */
export function fieldDiversityFactor(state: Pick<GameState, 'plants'>, field: FieldState | undefined): number {
  if (!field || field.use !== 'crop') return 1
  return fieldVarietyCount(state, field) >= 2 ? FIELD_DIVERSITY_PRESSURE_FACTOR : 1
}

/** 本格实际病虫害压力（爆发扩散 × 疏密系数 × 间行多样性系数；试验田不叠加） */
export function fieldPressureAt(
  state: Pick<GameState, 'outbreak' | 'gameTimeDays' | 'plants'>,
  field: FieldState,
  kind: 'pest' | 'disease',
): number {
  const raw = outbreakPressureAt(state, field.x, field.y, kind)
  if (raw <= 0 || field.use !== 'crop') return raw
  return raw * fieldDensityFactor(field) * fieldDiversityFactor(state, field)
}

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
    // 普通农田按本格疏密/间行修正（株间 + 邻格扩散）；试验田直接用扩散压力
    pestPressure: field ? fieldPressureAt(state, field, 'pest') : outbreakPressureAt(state, plant.x, plant.y, 'pest'),
    diseasePressure: field ? fieldPressureAt(state, field, 'disease') : outbreakPressureAt(state, plant.x, plant.y, 'disease'),
  }
  const lot = state.lots?.[plant.lotId]
  const isF1 = lot?.origin === 'cross' && lot.generation === 1
  const ph = calcPhenotype(species, plant.genotype, plant.individual, env, {
    cytoplasm: plant.cytoplasm,
    transgenes: plant.transgenes,
    fertilityProb: plant.fertilityProb,
    purity: plant.purity,
    isF1,
  })
  // 倒伏（v0.20）：普通农田过密（>8 单元/亩）提高倒伏风险，按个体确定性抽取
  const risk = field && field.use === 'crop' && !plant.inTrial ? fieldLodgingRisk(field) : 0
  ph.lodgingRisk = risk
  if (risk > 0 && rngFor(state.worldSeed, 'lodging', plant.id)() < risk) {
    ph.lodged = true
    ph.yieldPerSec *= FIELD_LODGING_YIELD_FACTOR
    ph.seedPerSec *= FIELD_LODGING_SEED_FACTOR
    ph.appearance.heightScale *= 0.72
    ph.labels = [...ph.labels, '倒伏']
  }
  return ph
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

/**
 * 从品系批次取 1 粒种子种到指定浮岛格的一个单元位（一粒种子长 1 个单元）。
 * slot 缺省时自动找第一个空位；每格 4×4 共 16 个单元（每单元 1 万株麦子，满格 16 万株≈一亩），
 * 可只种几单元（稀）或种满（密）；超过 8 单元开始有倒伏风险。
 */
export function plantFromLot(state: GameState, x: number, y: number, lotId: string, slot?: number): PlantResult {
  const field = state.fields[cellKey(x, y)]
  if (!field) return { ok: false, reason: '这块浮岛还没解锁' }
  if (field.use === 'station') return { ok: false, reason: '这格已经建了试验站' }
  if (field.use === 'trial') return { ok: false, reason: '这格已经建了试验田' }
  if (field.use === 'lab') return { ok: false, reason: '这格已经建了实验室' }
  if (field.use !== 'empty' && field.use !== 'crop') return { ok: false, reason: '这格已经被占用了' }
  const slots = fieldSlotIds(field)
  const s = slot === undefined ? slots.indexOf(null) : slot
  if (s < 0 || s >= FIELD_SLOTS) {
    return { ok: false, reason: `这格 ${FIELD_SLOTS} 个单元已满（可间苗/铲除单株或换一块岛）` }
  }
  if (slots[s]) return { ok: false, reason: '这个株位已经种了作物' }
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
    slotInField: s,
  } as PlantState
  state.plants[id] = plant
  slots[s] = id
  writeFieldSlots(field, slots)
  field.use = 'crop'
  // 本格株数/品系变化会改变疏密与间行系数：同格及邻格（传播源）表型一并刷新
  refreshPhenotypes(state)
  return { ok: true, plantId: id }
}

/**
 * 移除作物：传 plantId 只铲那一株；不传则铲除本格全部植株。
 * 本格清空后恢复为空地。
 */
export function removePlantFromField(state: GameState, x: number, y: number, plantId?: string): boolean {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'crop') return false
  const slots = fieldSlotIds(field)
  let removed = false
  if (plantId) {
    const i = slots.indexOf(plantId)
    if (i < 0) return false
    slots[i] = null
    delete state.plants[plantId]
    removed = true
  } else {
    for (let i = 0; i < slots.length; i++) {
      const id = slots[i]
      if (id) {
        delete state.plants[id]
        slots[i] = null
        removed = true
      }
    }
  }
  if (!removed) return false
  writeFieldSlots(field, slots)
  if (!slots.some(Boolean)) field.use = 'empty'
  refreshPhenotypes(state)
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
  if (field.use !== 'empty' || fieldHasPlants(field)) {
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
  /** M4：实验室培养架事件（成苗 / 污染 / 褐化死亡） */
  cultures: CultureEvent[]
}

function emptySummary(): TickSummary {
  return { moneyGained: 0, knowledgeGained: 0, matured: [], events: [], ended: [], cultures: [] }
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
    .filter((f) => f.unlocked && f.use === 'crop' && fieldHasPlants(f))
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
  // M4：实验室培养架随游戏时间推进（离线也照常培养，只是不额外产知识）
  const cultureEvents = cultureStepAll(state, dtDays)
  if (cultureEvents.length) summary.cultures.push(...cultureEvents)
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
