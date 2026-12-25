/**
 * M2 种植循环（纯数据函数，可 vitest 测试）：
 * SeedLot 进田 → 逐单元生长 → 成熟时一次性收割：按留种率卖粮换钱 + 留种（默认自动播种下一季）；
 * 实验室产 knowledge；虫害/病害事件；快进收费结算；种子可售卖。
 */
import { getSpecies } from '@/game/config/species'
import { rngFor } from './rng'
import { fastForwardCost } from './time'
import { cloneGenotype, crossGenotypes, genotypeKey, selfGenotype } from './genetics'
import { calcPurity } from './purity'
import { cultureStepAll, labKnowledgePerSec, type CultureEvent } from './lab'
import { neutralIndividual } from './individual'
import { calcPhenotype } from './phenotype'
import { STARTER_LOT_ID } from './lots'
import { cellKey, emptyOutbreak } from './state'
import type { Cytoplasm, Environment, Genotype, Outbreak, OutbreakState, Phenotype, PlantState, SeedLot } from './types'
import type { FieldState, GameState } from './state'

export type { Outbreak, OutbreakState }

// ---------- 数值常量 ----------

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
  // 普通农田按单元群体平均：过密只体现为期望折减（不抽单株随机倒伏）
  const risk = field && field.use === 'crop' && !plant.inTrial ? fieldLodgingRisk(field) : 0
  ph.lodgingRisk = risk
  if (risk > 0) {
    ph.yieldPerSec *= 1 - risk * (1 - FIELD_LODGING_YIELD_FACTOR)
    ph.seedPerSec *= 1 - risk * (1 - FIELD_LODGING_SEED_FACTOR)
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

// ---------- 普通农田：留种率 / 自动播种 / 成熟一次性收割 ----------

/** 普通农田默认留种率：0 = 全部卖粮（不留种） */
export const DEFAULT_SEED_RETENTION = 0

function clampRetention(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_SEED_RETENTION
  return Math.min(1, Math.max(0, v))
}

/** 普通农田格当前留种率 0~1（非普通农田为 0） */
export function fieldSeedRetention(field: Pick<FieldState, 'use' | 'seedRetention'> | undefined): number {
  if (!field || field.use !== 'crop') return DEFAULT_SEED_RETENTION
  return clampRetention(field.seedRetention ?? DEFAULT_SEED_RETENTION)
}

/** 留种后是否自动播种（缺省 true：收割后留种自动补回本格续下一季） */
export function fieldAutoSow(field: Pick<FieldState, 'autoSow'> | undefined): boolean {
  return field?.autoSow !== false
}

export interface RetentionResult {
  ok: boolean
  reason?: string
  retention?: number
}

/** 设置普通农田留种率（0~1）：收割时按此比例留种（默认自动播回田里），其余卖粮换钱 */
export function setFieldSeedRetention(state: GameState, x: number, y: number, rate: number): RetentionResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'crop') return { ok: false, reason: '只有普通农田可以设置留种率' }
  field.seedRetention = clampRetention(rate)
  return { ok: true, retention: field.seedRetention }
}

export interface AutoSowResult {
  ok: boolean
  reason?: string
  autoSow?: boolean
}

/** 设置普通农田收割留种后是否自动播回本格 */
export function setFieldAutoSow(state: GameState, x: number, y: number, on: boolean): AutoSowResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'crop') return { ok: false, reason: '只有普通农田可以设置自动播种' }
  field.autoSow = !!on
  return { ok: true, autoSow: field.autoSow }
}

/** 一季收成的粮食价值（成熟时一次性售卖；普通农田不再按秒给钱） */
export function harvestGrainValue(plant: Pick<PlantState, 'phenotype'>, gameDaySeconds: number): number {
  const ph = plant.phenotype
  if (!ph) return 0
  return ph.yieldPerSec * ph.growthDays * gameDaySeconds
}

/** 一季收成能结的种子总数（用于留种；常规 1 粒种子 = 1 个播种单元） */
export function harvestSeedYield(plant: Pick<PlantState, 'phenotype'>, gameDaySeconds: number): number {
  const ph = plant.phenotype
  if (!ph || !ph.fertility || ph.fertilityProb <= 0) return 0
  const raw = ph.seedPerSec * ph.growthDays * gameDaySeconds * (ph.shatter ? 0.35 : 1)
  return Math.max(0, Math.round(raw))
}

/** 每粒种子的售卖价基数（按物种产量尺度折算） */
export const SEED_SELL_YIELD_FACTOR = 100

export type SeedPriceInput = Pick<SeedLot, 'speciesId' | 'purity' | 'genotype'> &
  Partial<Pick<SeedLot, 'cytoplasm' | 'transgenes' | 'fertilityProb'>>

export interface SeedPotency {
  /** 相对物种基线的产能倍数（标准环境、中性个体；含优良等位与杂种优势） */
  multiplier: number
  /** 杂种优势（%） */
  heterosisPct: number
}

/** 批次种子的产能潜力：在物种最适温湿、无病虫害、中性个体下能打出多少粮 */
export function seedPotency(lot: SeedPriceInput): SeedPotency {
  const sp = getSpecies(lot.speciesId)
  const ph = calcPhenotype(
    sp,
    lot.genotype,
    neutralIndividual(),
    { temp: sp.temp.mid, moist: sp.moist.mid },
    {
      cytoplasm: lot.cytoplasm,
      transgenes: lot.transgenes,
      fertilityProb: lot.fertilityProb,
      purity: lot.purity,
    },
  )
  return { multiplier: ph.yieldPerSec / sp.base.yield, heterosisPct: ph.heterosisPct }
}

/**
 * 每粒种子的售卖价：按「种出来能打多少粮」定价——
 * 以基因型产能潜力（优良等位、杂种优势）为主，纯度只是小幅的种子整齐度加成（0.9~1.1）。
 * 刚配出的强优势 F1 可以卖得不比纯系便宜，不再唯纯度论。
 */
export function seedSellPrice(lot: SeedPriceInput): number {
  const sp = getSpecies(lot.speciesId)
  const potency = seedPotency(lot)
  const purityPct = Math.min(100, Math.max(0, lot.purity))
  const uniformity = 0.9 + 0.2 * (purityPct / 100)
  return Math.max(1, Math.round(sp.base.yield * SEED_SELL_YIELD_FACTOR * potency.multiplier * uniformity))
}

export interface SellSeedsResult {
  ok: boolean
  reason?: string
  seeds?: number
  money?: number
  price?: number
}

/** 售卖种子批次：count 缺省=全卖 */
export function sellLotSeeds(state: GameState, lotId: string, count?: number): SellSeedsResult {
  const lot = state.lots[lotId]
  if (!lot) return { ok: false, reason: '找不到这份种子' }
  if (lot.count <= 0) return { ok: false, reason: '这批种子已经用完了' }
  const n = count === undefined ? lot.count : Math.min(lot.count, Math.max(0, Math.floor(count)))
  if (n <= 0) return { ok: false, reason: '至少卖 1 粒' }
  const price = seedSellPrice(lot)
  const money = price * n
  lot.count -= n
  state.money += money
  return { ok: true, seeds: n, money, price }
}

function openPollFertility(fp: number | undefined): number | undefined {
  if (fp === undefined || fp >= 1) return undefined
  return Math.min(1, fp + 0.15)
}

export interface OrdinaryHarvestResult {
  plantId: string
  speciesId: string
  soldMoney: number
  seedsTotal: number
  seedsRetained: number
  autoSown: number
  lotIds: string[]
  crossedWith?: string
}

/**
 * 普通农田成熟收割：
 * - 粮食按 (1-留种率) 一次性卖给经费；
 * - 留种部分（留种率 > 0 至少留 1 粒）按未去雄随机串粉产生后代：
 *   本格有其他同种活株时随机选一株作父本杂交；否则自交；
 * - 留种默认自动播种回本格（续下一季），剩余种子入主种子库批次；
 * - 收割后原株移除。
 */
export function harvestOrdinaryPlant(state: GameState, plantId: string): OrdinaryHarvestResult | null {
  const p = state.plants[plantId]
  if (!p || p.inTrial || p.inLabBed) return null
  if (p.stage !== 'mature' || p.growth < 1) return null
  const field = state.fields[cellKey(p.x, p.y)]
  if (!field || field.use !== 'crop') return null
  const r = fieldSeedRetention(field)
  const soldMoney = harvestGrainValue(p, state.gameDaySeconds) * (1 - r)
  state.money += soldMoney
  p.earned += soldMoney

  const seedsTotal = harvestSeedYield(p, state.gameDaySeconds)
  const seedsRetained =
    r > 0 && seedsTotal > 0 ? Math.min(seedsTotal, Math.max(1, Math.round(seedsTotal * r))) : 0

  // 同格其他同种活株：未去雄 → 随机串粉
  const donors: Array<{ id: string; genotype: Genotype }> = []
  for (const id of fieldPlantIds(field)) {
    if (id === plantId) continue
    const q = state.plants[id]
    if (q && q.speciesId === p.speciesId && q.stage !== 'dead') {
      donors.push({ id: q.id, genotype: q.genotype })
    }
  }

  const x = p.x
  const y = p.y
  const speciesId = p.speciesId
  const generation = p.generation
  const cytoplasm: Cytoplasm = p.cytoplasm
  const transgenes = p.transgenes.map((t) => ({ ...t }))
  const parentFertility = p.fertilityProb
  const parentGenotype = cloneGenotype(p.genotype)

  removePlantFromField(state, x, y, plantId)

  const lotIds: string[] = []
  let crossedWith: string | undefined
  if (seedsRetained > 0) {
    const rng = rngFor(state.worldSeed, 'open-poll', plantId, state.seq.lot)
    const groups = new Map<string, { genotype: Genotype; count: number; donorId?: string }>()
    for (let i = 0; i < seedsRetained; i++) {
      let donor: { id: string; genotype: Genotype } | undefined
      if (donors.length) donor = donors[Math.floor(rng() * donors.length) % donors.length]
      const g = donor
        ? crossGenotypes(parentGenotype, donor.genotype, rng)
        : selfGenotype(parentGenotype, rng)
      const k = genotypeKey(g)
      const hit = groups.get(k)
      if (hit) hit.count += 1
      else groups.set(k, { genotype: g, count: 1, donorId: donor?.id })
    }
    for (const grp of groups.values()) {
      state.seq.lot += 1
      const id = `lot-${state.seq.lot}`
      const lot: SeedLot = {
        id,
        speciesId,
        genotype: grp.genotype,
        cytoplasm,
        transgenes: transgenes.map((t) => ({ ...t })),
        generation: generation + 1,
        parents: [plantId, grp.donorId ?? plantId],
        fertilityProb: openPollFertility(parentFertility),
        purity: calcPurity(grp.genotype),
        origin: grp.donorId ? 'cross' : 'self',
        count: grp.count,
        mode: 'store',
      }
      state.lots[id] = lot
      lotIds.push(id)
      if (grp.donorId && !crossedWith) crossedWith = grp.donorId
    }
  }

  let autoSown = 0
  if (seedsRetained > 0 && fieldAutoSow(field)) {
    for (const lotId of lotIds) {
      const res = plantFromLot(state, x, y, lotId)
      if (res.ok) {
        autoSown += 1
        break
      }
    }
  }

  state.harvestCount = (state.harvestCount ?? 0) + 1
  return {
    plantId,
    speciesId,
    soldMoney,
    seedsTotal,
    seedsRetained,
    autoSown,
    lotIds,
    crossedWith,
  }
}

export interface HarvestFieldResult {
  ok: boolean
  reason?: string
  /** 本次收割的成熟株数 */
  harvested: number
  soldMoney: number
  seedsRetained: number
  autoSown: number
  plantIds: string[]
}

/** 手动收割本格（普通农田）：把本格所有成熟株一次收掉（卖粮 + 留种） */
export function harvestField(state: GameState, x: number, y: number): HarvestFieldResult {
  const empty: HarvestFieldResult = {
    ok: false,
    harvested: 0,
    soldMoney: 0,
    seedsRetained: 0,
    autoSown: 0,
    plantIds: [],
  }
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'crop') return { ...empty, reason: '这格没有普通农田的作物' }
  const ready = fieldPlantIds(field).filter((id) => {
    const p = state.plants[id]
    return !!p && p.stage === 'mature' && p.growth >= 1
  })
  if (!ready.length) {
    const hasAny = fieldPlantIds(field).length > 0
    return { ...empty, reason: hasAny ? '还没熟，等它长熟再收' : '这格没有普通农田的作物' }
  }
  let harvested = 0
  let soldMoney = 0
  let seedsRetained = 0
  let autoSown = 0
  const done: string[] = []
  for (const id of ready) {
    const res = harvestOrdinaryPlant(state, id)
    if (!res) continue
    harvested += 1
    soldMoney += res.soldMoney
    seedsRetained += res.seedsRetained
    autoSown += res.autoSown
    done.push(id)
  }
  if (!harvested) return { ...empty, reason: '还没熟，等它长熟再收' }
  return { ok: true, harvested, soldMoney, seedsRetained, autoSown, plantIds: done }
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
    // 普通农田一单元=大量株，取群体平均：不生成个体差异（只体现品系特性）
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
 * 普通农田在「自动收割」开着时成熟即收（卖粮/留种），gain 为本次卖粮所得；关着时只催熟。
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
  plant.growth = 1
  plant.stage = 'mature'
  let gain = 0
  // 自动收割开着：快进到熟即收；关着（默认）：催熟后留田里，等玩家点「收割」
  if (!plant.inTrial && !plant.inLabBed && state.settings?.autoHarvest === true) {
    const res = harvestOrdinaryPlant(state, plantId)
    gain = res?.soldMoney ?? 0
  }
  return { ok: true, cost, usedTicket, gain }
}

// ---------- 时间推进 ----------

export interface TickSummary {
  moneyGained: number
  knowledgeGained: number
  matured: string[]
  /** 普通农田成熟自动收割的株数 / 留种粒数 */
  harvested: number
  seedsRetained: number
  events: Array<{ kind: 'pest' | 'disease'; pressure: number; untilDay: number }>
  ended: Array<'pest' | 'disease'>
  /** M4：实验室培养架事件（成苗 / 污染 / 褐化死亡） */
  cultures: CultureEvent[]
}

function emptySummary(): TickSummary {
  return {
    moneyGained: 0,
    knowledgeGained: 0,
    matured: [],
    harvested: 0,
    seedsRetained: 0,
    events: [],
    ended: [],
    cultures: [],
  }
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
  const toHarvest: string[] = []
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
    if (!plant.inTrial && !plant.inLabBed && plant.stage === 'mature' && plant.growth >= 1) {
      // 普通农田成熟后：默认不自动收（熟株留在田里，玩家点「收割」）；
      // 设置里打开「自动收割」才熟一株收一株。引导期先不收：播种会快进成熟，留给「翻翻底细 / 收第一茬」
      if (state.tutorial.mode !== 'guided' && state.settings?.autoHarvest === true) toHarvest.push(plant.id)
    } else if (plant.stage === 'mature' && (plant.inTrial || plant.inLabBed)) {
      // 试验田品系小区 / 实验室小田地单株累积可留种的种子
      const seedGain = ph.seedPerSec * dtSec * (ph.shatter ? 0.35 : 1)
      if (seedGain > 0) plant.seedAccum += seedGain
    }
  }
  for (const id of toHarvest) {
    const res = harvestOrdinaryPlant(state, id)
    if (res) {
      summary.harvested += 1
      summary.seedsRetained += res.seedsRetained
      summary.moneyGained += res.soldMoney
    }
  }
  if (!opts.offline) {
    for (const field of Object.values(state.fields)) {
      if (field.use === 'lab') {
        const k = labKnowledgePerSec(field.lab?.level ?? 1) * dtSec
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
    if (f.use === 'lab') rate += labKnowledgePerSec(f.lab?.level ?? 1)
  }
  return rate
}

/** 普通农田不再按秒产钱：成熟时一次性售粮（此接口保留给 HUD，恒为 0） */
export function moneyPerSec(_state: Pick<GameState, 'plants' | 'fields'>): number {
  return 0
}
