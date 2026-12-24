/**
 * M4 实验室 I（纯数据函数，可 vitest 测试）：
 * - 实验室建筑（占 1 格浮岛；Lv1 配液台/超净台/培养架，Lv2 加倍槽；Lv3/4 在 M5 开放）
 * - 配液台：培养基配方（愈伤诱导 / 芽分化 / 生根 / 通用）
 * - 超净工作台：取材（花药培养 → 单倍体 n / 茎尖快繁 → 无性系）+ 消毒（酒精/次氯酸钠时长）→ 污染/死亡风险
 * - 培养架：接种 → 愈伤 → 分化(芽) → 生根 → 成苗；温度/光周期；按日污染与阶段成功率（确定性随机）
 * - 加倍槽（Lv2）：秋水仙素 浓度×时长 → DH（100% 纯合）或异源多倍体（部分不育，自交逐代稳定）
 * - 移栽：成苗 → 生成 1 粒批次并种进浮岛普通农田 / 试验田小区
 * - 幼胚拯救：跨物种远缘杂交的幼胚直接进入培养架（breed.ts 调用 createEmbryoCulture）
 * 规则见设计文档 §6.5 / §6.7 / §6.8
 */
import { getSpecies } from '@/game/config/species'
import {
  cloneGenotype,
  crossGenotypes,
  doubleGenome,
  haploidGamete,
  isFertile,
} from './genetics'
import { calcPurity } from './purity'
import { rngFor } from './rng'
import { fastForwardCost } from './time'
import { cellKey, neighbors4 } from './state'
import { plantFromLot } from './plants'
import { plantInPlot, plantInSmallField } from './breed'
import type { FieldState, GameState } from './state'
import type {
  Culture,
  CultureKind,
  CultureStage,
  Cytoplasm,
  Genotype,
  LabLogEntry,
  LabState,
  Medium,
  MediumRecipe,
  PlantState,
  SeedLot,
  SmallFieldState,
  TransgeneEvent,
} from './types'

// ---------- 数值常量 ----------

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** 建实验室 Lv1（1 格浮岛；同时承担原「试验站」的知识产出） */
export const LAB_BUILD_COST = 30000
/** 实验室等级上限（Lv1~Lv4；更高等级设备待开放） */
export const LAB_MAX_LEVEL = 4
/** 实验室小田地基础床位数（随实验室等级扩展：Lv1 4 床，每级 +2，最多 10 床） */
export const SMALL_FIELD_BASE_BEDS = 4
export function smallFieldCapacity(level: number): number {
  return SMALL_FIELD_BASE_BEDS + (Math.max(1, Math.min(LAB_MAX_LEVEL, level)) - 1) * 2
}
/** 取（必要时初始化）实验室小田地，保证床位数量与等级匹配 */
export function ensureSmallField(lab: LabState): SmallFieldState {
  const cap = smallFieldCapacity(lab.level)
  if (!lab.smallField) lab.smallField = { beds: [] }
  const beds = lab.smallField.beds
  while (beds.length < cap) beds.push(null)
  if (beds.length > cap) beds.length = cap
  return lab.smallField
}
/** 当前最高可升等级：Lv2 = 秋水仙素加倍槽 */
export const LAB_LEVEL_CAP = 2

/** 实验室每秒知识产出（原试验站公式并入实验室）：Lv1 ≈ 8.89/s，Lv2 ×2.8 */
export function labKnowledgePerSec(level: number): number {
  return (80 / 9) * Math.pow(2.8, Math.max(1, Math.floor(level)) - 1)
}

/** 实验室升级费用：Lv1→2 ¥4万，Lv2→3 ¥8万，Lv3→4 ¥16万 */
export function labUpgradeCost(level: number): number {
  return Math.round(40000 * Math.pow(2, Math.max(1, level) - 1))
}

/** 培养架皿位容量：Lv1 8 / Lv2 12 / Lv3 16 / Lv4 20 */
export function labShelfCapacity(level: number): number {
  return 8 + (Math.max(1, Math.min(LAB_MAX_LEVEL, Math.floor(level))) - 1) * 4
}

/** 接种 1 皿的知识/耗材（耗材按配方另计） */
export const INOCULATE_KNOWLEDGE_COST = 1200
/** 转接（更换）培养基耗材 */
export const RECIPE_SWITCH_COST = 300
/** 秋水仙素加倍一次：知识 + 试剂耗材 */
export const COLCHICINE_KNOWLEDGE_COST = 1500
export const COLCHICINE_MONEY_COST = 600

/** 新合成异源多倍体（如 AABB 野生二粒）的起始结实率；自交每代 +0.15 直至稳定 */
export const POLYPLOID_FERTILITY_BASE = 0.35
export const POLYPLOID_FERTILITY_GAIN = 0.15

// ---------- 培养基配方 ----------

export interface RecipeDef {
  id: MediumRecipe
  name: string
  short: string
  desc: string
  /** 2,4-D mg/L */
  auxin: number
  /** 6-BA mg/L */
  cytokinin: number
  sucrose: number
  agar: number
  /** 每皿耗材（money） */
  cost: number
  /** 各阶段转换系数 0~1：callus=愈伤诱导 / shoot=芽分化 / root=生根 */
  coef: { callus: number; shoot: number; root: number }
}

export const RECIPES: Record<MediumRecipe, RecipeDef> = {
  callus: {
    id: 'callus',
    name: '愈伤诱导型',
    short: '愈伤',
    desc: '高生长素 + 低细胞分裂素：促脱分化、长愈伤；后续出芽/生根会吃力',
    auxin: 2.0,
    cytokinin: 0.2,
    sucrose: 30,
    agar: 7,
    cost: 900,
    coef: { callus: 0.9, shoot: 0.35, root: 0.3 },
  },
  shoot: {
    id: 'shoot',
    name: '芽分化型',
    short: '芽分化',
    desc: '高细胞分裂素 + 低生长素：促愈伤分化出芽',
    auxin: 0.2,
    cytokinin: 2.0,
    sucrose: 30,
    agar: 7,
    cost: 800,
    coef: { callus: 0.45, shoot: 0.9, root: 0.35 },
  },
  root: {
    id: 'root',
    name: '生根型',
    short: '生根',
    desc: '低激素：促芽生根长成完整小苗',
    auxin: 0.5,
    cytokinin: 0.05,
    sucrose: 20,
    agar: 7,
    cost: 700,
    coef: { callus: 0.3, shoot: 0.4, root: 0.9 },
  },
  universal: {
    id: 'universal',
    name: '通用型',
    short: '通用',
    desc: '激素均衡：各阶段都八成左右，但都不拔尖',
    auxin: 0.8,
    cytokinin: 0.8,
    sucrose: 30,
    agar: 7,
    cost: 750,
    coef: { callus: 0.68, shoot: 0.68, root: 0.68 },
  },
}

export const RECIPE_IDS: MediumRecipe[] = ['callus', 'shoot', 'root', 'universal']

export function makeMedium(recipe: MediumRecipe): Medium {
  const r = RECIPES[recipe]
  return {
    base: 'MS',
    recipe,
    auxin: r.auxin,
    cytokinin: r.cytokinin,
    sucrose: r.sucrose,
    agar: r.agar,
  }
}

export function mediumRecipeName(recipe: MediumRecipe): string {
  return RECIPES[recipe].name
}

// ---------- 阶段与温光 ----------

/** 阶段顺序（花药/茎尖：接种→愈伤→分化(芽)→生根→成苗；幼胚拯救跳过愈伤） */
export const STAGE_FLOW: Record<CultureKind, CultureStage[]> = {
  anther: ['inoculated', 'callus', 'shoot', 'root', 'plantlet'],
  shootTip: ['inoculated', 'callus', 'shoot', 'root', 'plantlet'],
  embryo: ['inoculated', 'shoot', 'root', 'plantlet'],
}

export const KIND_LABEL: Record<CultureKind, string> = {
  anther: '花药培养',
  shootTip: '茎尖快繁',
  embryo: '幼胚拯救',
}

export const KIND_SHORT: Record<CultureKind, string> = {
  anther: '花药',
  shootTip: '茎尖',
  embryo: '幼胚',
}

export const STAGE_LABEL: Record<CultureStage, string> = {
  inoculated: '接种',
  callus: '愈伤',
  shoot: '分化(芽)',
  root: '生根',
  plantlet: '成苗',
  contaminated: '污染',
  dead: '褐化死亡',
}

/** 各阶段基准天数（游戏日；受温度速度修正）：总 2.5 日（幼胚 1.7 日） */
export const STAGE_DAYS: Record<CultureStage, number> = {
  inoculated: 0.6,
  callus: 0.8,
  shoot: 0.6,
  root: 0.5,
  plantlet: 0,
  contaminated: 0,
  dead: 0,
}

export interface LabTempProfile {
  temp: number
  speed: number
  /** 阶段成功率修正 */
  succ: number
  /** 培养中每日额外污染风险 */
  contamPerDay: number
}

/** 培养温度连续可调范围（℃） */
export const LAB_TEMP_MIN = 18
export const LAB_TEMP_MAX = 30
/** 最适培养温度（℃） */
export const LAB_TEMP_OPT = 25

/**
 * 温度 → 速度/成功率/污染修正（连续函数，25℃ 最适）：
 * - 低于 25℃ 每低 1℃ 慢 5%；高于 25℃ 每高 1℃ 慢 1.67%（更易污染）
 * - 偏离 25℃ 越远成功率越低；偏热污染上升更快
 */
export function tempProfile(temp: number): LabTempProfile {
  const t = clamp(Number.isFinite(temp) ? temp : LAB_TEMP_OPT, LAB_TEMP_MIN, LAB_TEMP_MAX)
  const d = t - LAB_TEMP_OPT
  const speed = d < 0 ? clamp(1 + d * 0.05, 0.5, 1) : clamp(1 - d * 0.0167, 0.5, 1)
  const succ = clamp(0.04 - Math.abs(d) * 0.02, -0.12, 0.04)
  const contamPerDay = d > 0 ? d * 0.002 : -d * 0.000333
  const r4 = (v: number) => Math.round(v * 10000) / 10000
  return { temp: r4(t), speed: r4(speed), succ: r4(succ), contamPerDay: r4(contamPerDay) }
}

export interface PhotoProfile {
  hours: number
  label: string
  succ: { callus: number; shoot: number; root: number }
  /** 每日额外污染风险 */
  contamPerDay: number
}

/** 光周期连续可调范围（小时/日） */
export const LAB_PHOTO_MIN = 0
export const LAB_PHOTO_MAX = 24

/** 光周期连续插值节点：暗培养利愈伤、光照利芽/根 */
const PHOTO_KNOTS: ReadonlyArray<{
  hours: number
  callus: number
  shoot: number
  root: number
  contamPerDay: number
}> = [
  { hours: 0, callus: 0.08, shoot: -0.05, root: -0.02, contamPerDay: 0 },
  { hours: 12, callus: 0.02, shoot: 0.02, root: 0.02, contamPerDay: 0 },
  { hours: 24, callus: -0.04, shoot: 0.06, root: 0.04, contamPerDay: 0.004 },
]

export function photoLabel(hours: number): string {
  const h = clamp(Number.isFinite(hours) ? hours : 12, LAB_PHOTO_MIN, LAB_PHOTO_MAX)
  if (h <= 0) return '暗培养'
  if (h >= 24) return '全光照 24h'
  return `${Math.round(h * 10) / 10}h 光`
}

/** 光周期（0~24h 连续）→ 各阶段成功率修正与污染附加 */
export function photoProfile(hours: number): PhotoProfile {
  const h = clamp(Number.isFinite(hours) ? hours : 12, LAB_PHOTO_MIN, LAB_PHOTO_MAX)
  let a = PHOTO_KNOTS[0]!
  let b = PHOTO_KNOTS[PHOTO_KNOTS.length - 1]!
  for (let i = 0; i < PHOTO_KNOTS.length - 1; i++) {
    if (h >= PHOTO_KNOTS[i]!.hours && h <= PHOTO_KNOTS[i + 1]!.hours) {
      a = PHOTO_KNOTS[i]!
      b = PHOTO_KNOTS[i + 1]!
      break
    }
  }
  const span = b.hours - a.hours || 1
  const t = (h - a.hours) / span
  const lerp = (x: number, y: number) => Math.round((x + (y - x) * t) * 10000) / 10000
  return {
    hours: Math.round(h * 100) / 100,
    label: photoLabel(h),
    succ: {
      callus: lerp(a.callus, b.callus),
      shoot: lerp(a.shoot, b.shoot),
      root: lerp(a.root, b.root),
    },
    contamPerDay: lerp(a.contamPerDay, b.contamPerDay),
  }
}

/** 当前阶段 → 下一阶段的转换系数键（'root' 阶段完成自动成苗，返回 null） */
export function coefKeyFor(kind: CultureKind, stage: CultureStage): 'callus' | 'shoot' | 'root' | null {
  if (stage === 'inoculated') return kind === 'embryo' ? 'shoot' : 'callus'
  if (stage === 'callus') return 'shoot'
  if (stage === 'shoot') return 'root'
  return null
}

export function stageSuccessChance(c: Culture, settings: LabState['settings']): number {
  const key = coefKeyFor(c.kind, c.stage)
  if (!key) return 1
  const r = RECIPES[c.medium.recipe]
  const tp = tempProfile(settings.temp)
  const pp = photoProfile(settings.photoperiod)
  return clamp(0.6 + 0.32 * r.coef[key] + tp.succ + pp.succ[key], 0.05, 0.96)
}

/** 当前阶段时长（游戏日，含温度速度修正） */
export function stageDuration(c: Culture, lab: LabState): number {
  const base = STAGE_DAYS[c.stage]
  if (!base) return 0
  return base / tempProfile(lab.settings.temp).speed
}

/** 当前阶段进度 0~1（成苗/污染/死亡返回 0 或 1） */
export function cultureStageProgress(c: Culture, lab: LabState): number {
  if (c.stage === 'plantlet') return 1
  if (c.stage === 'contaminated' || c.stage === 'dead') return 0
  const dur = stageDuration(c, lab)
  if (dur <= 0) return 1
  return clamp((c.day - c.stageAt) / dur, 0, 1)
}

/** 距离下一阶段还需多少游戏日（非活跃阶段返回 0） */
export function cultureRemainingDays(c: Culture, lab: LabState): number {
  if (c.stage === 'plantlet' || c.stage === 'contaminated' || c.stage === 'dead') return 0
  const dur = stageDuration(c, lab)
  return Math.max(0, c.stageAt + dur - c.day)
}

/** 预计到成苗还需多少游戏日（理想情况、不失败；用于详情提示） */
export function cultureDaysToPlantlet(c: Culture, lab: LabState): number {
  if (c.stage === 'plantlet') return 0
  if (c.stage === 'contaminated' || c.stage === 'dead') return 0
  const speed = tempProfile(lab.settings.temp).speed
  const flow = STAGE_FLOW[c.kind]
  const i = flow.indexOf(c.stage)
  if (i < 0) return 0
  let days = cultureRemainingDays(c, lab)
  for (let k = i + 1; k < flow.length; k++) {
    days += (STAGE_DAYS[flow[k]!] ?? 0) / speed
  }
  return days
}

function nextStageOf(kind: CultureKind, stage: CultureStage): CultureStage | null {
  const flow = STAGE_FLOW[kind]
  const i = flow.indexOf(stage)
  if (i < 0 || i + 1 >= flow.length) return null
  return flow[i + 1]!
}

function isActiveStage(stage: CultureStage): boolean {
  return stage === 'inoculated' || stage === 'callus' || stage === 'shoot' || stage === 'root'
}

export function isCultureActive(c: Culture): boolean {
  return isActiveStage(c.stage)
}

/** 可秋水仙素加倍：仍在培养/成苗、未加倍过、且当前倍性不育（单拷贝组） */
export function canDoubleCulture(c: Culture): boolean {
  if (c.doubled) return false
  if (!isActiveStage(c.stage) && c.stage !== 'plantlet') return false
  return !isFertile(c.genotype)
}

// ---------- 消毒（超净工作台） ----------

export interface SanitizeOutcome {
  /** 接种后皿的初始污染风险 0~1 */
  contamination: number
  /** 外植体被消毒剂杀死概率 0~1 */
  death: number
}

/**
 * 消毒时长 → 污染/死亡风险：
 * - 75% 酒精：最佳约 25~35s；太短污染↑、太长外植体死↑
 * - 2% 次氯酸钠：最佳约 6~10min；太短污染↑、太长外植体死↑
 */
export function sanitizeOutcome(alcoholSec: number, naclMin: number): SanitizeOutcome {
  const a = clamp(alcoholSec, 10, 60)
  const n = clamp(naclMin, 3, 20)
  const contamination = clamp(
    0.05 + Math.max(0, 25 - a) * 0.012 + Math.max(0, 6 - n) * 0.045,
    0.02,
    0.8,
  )
  const death = clamp(0.02 + Math.max(0, a - 35) * 0.012 + Math.max(0, n - 10) * 0.03, 0.01, 0.7)
  return { contamination: Math.round(contamination * 1000) / 1000, death: Math.round(death * 1000) / 1000 }
}

// ---------- 秋水仙素加倍 ----------

export interface ColchicineOutcome {
  /** 加倍成功概率 0~1 */
  success: number
  /** 死亡率 0~1（浓度/时长越高越高） */
  death: number
}

/** 浓度（0.05~0.2%）× 时长（12~24h）→ 成功率 / 死亡率 */
export function colchicineOutcome(conc: number, hours: number): ColchicineOutcome {
  const c = clamp(conc, 0.05, 0.2)
  const h = clamp(hours, 12, 24)
  const cr = c / 0.2
  const hr = (h - 12) / 12
  const success = clamp(0.22 + cr * 0.42 + hr * 0.22, 0, 0.9)
  const death = clamp(cr * 0.12 + hr * 0.2, 0, 0.5)
  return { success: Math.round(success * 1000) / 1000, death: Math.round(death * 1000) / 1000 }
}

// ---------- 实验室建筑 ----------

export function newLabState(): LabState {
  return {
    level: 1,
    shelves: [],
    smallField: { beds: Array(SMALL_FIELD_BASE_BEDS).fill(null) },
    settings: { temp: 25, photoperiod: 12 },
    recipe: 'callus',
    log: [],
    stats: { media: 0, inoculated: 0, plantlets: 0, transplanted: 0, doubled: 0, embryos: 0 },
  }
}

function ensureLabStats(lab: LabState): LabState['stats'] {
  if (!lab.stats) {
    lab.stats = { media: 0, inoculated: 0, plantlets: 0, transplanted: 0, doubled: 0, embryos: 0 }
  }
  return lab.stats
}

export function addLabLog(lab: LabState, day: number, text: string, tone: LabLogEntry['tone'] = 'info'): void {
  if (!lab.log) lab.log = []
  lab.log.push({ day: Math.floor(day * 10) / 10, text, tone })
  if (lab.log.length > 10) lab.log.splice(0, lab.log.length - 10)
}

export interface LabBuildResult {
  ok: boolean
  reason?: string
  cost?: number
}

export function buildLab(state: GameState, x: number, y: number): LabBuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field) return { ok: false, reason: '这块浮岛还没解锁' }
  const hasPlant = field.use === 'crop' && (field.plantId || field.plantIds?.some(Boolean))
  if (field.use !== 'empty' || hasPlant) {
    return { ok: false, reason: field.use === 'crop' ? '这格已经种了作物' : '这格已经有建筑了' }
  }
  if (Math.floor(state.money) < LAB_BUILD_COST) {
    return { ok: false, reason: `经费不够，还差 ¥${LAB_BUILD_COST - Math.floor(state.money)}` }
  }
  state.money -= LAB_BUILD_COST
  field.use = 'lab'
  field.lab = newLabState()
  return { ok: true, cost: LAB_BUILD_COST }
}

export function upgradeLab(state: GameState, x: number, y: number): LabBuildResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  const level = lab.level
  if (level >= LAB_LEVEL_CAP) {
    return { ok: false, reason: '更高等级的实验室设备尚未开放' }
  }
  const cost = labUpgradeCost(level)
  if (Math.floor(state.money) < cost) {
    return { ok: false, reason: `经费不够，还差 ¥${cost - Math.floor(state.money)}` }
  }
  state.money -= cost
  lab.level = (level + 1) as LabState['level']
  ensureSmallField(lab)
  addLabLog(lab, state.gameTimeDays, `实验室升级到 Lv${lab.level} · 秋水仙素加倍槽启用`, 'success')
  return { ok: true, cost }
}

/** 四邻（上下左右）是否有实验室（试验田建造前置） */
export function hasAdjacentLab(state: Pick<GameState, 'fields'>, x: number, y: number): boolean {
  return neighbors4(x, y).some((n) => state.fields[cellKey(n.x, n.y)]?.use === 'lab')
}

export interface LabBrief {
  x: number
  y: number
  level: number
  used: number
  capacity: number
}

export function listLabs(state: Pick<GameState, 'fields'>): LabBrief[] {
  const out: LabBrief[] = []
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'lab' || !f.lab) continue
    out.push({
      x: f.x,
      y: f.y,
      level: f.lab.level,
      used: f.lab.shelves.length,
      capacity: labShelfCapacity(f.lab.level),
    })
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

export interface SamplingLabChoice {
  x: number
  y: number
  label: string
}

/** 某植株在哪个试验田（不在试验田返回 null） */
export function trialFieldOfPlant(
  state: Pick<GameState, 'fields'>,
  plantId: string,
): FieldState | null {
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'trial' || !f.trial) continue
    if (f.trial.plots.some((p) => p.plantIds.includes(plantId))) return f
  }
  return null
}

/**
 * 「组培取材 / 运送到相邻实验室」的目标候选：
 * - 试验田里的植株：只能送往该试验田四邻的实验室（多座则让玩家挑）；
 * - 其它（普通农田）植株：可送往任意一座实验室（多座则挑）。
 */
export function findSamplingLabs(state: Pick<GameState, 'fields'>, plantId: string): SamplingLabChoice[] {
  const trial = trialFieldOfPlant(state, plantId)
  if (trial) {
    const near: SamplingLabChoice[] = []
    for (const n of neighbors4(trial.x, trial.y)) {
      const f = state.fields[cellKey(n.x, n.y)]
      if (f?.use === 'lab' && f.lab) {
        near.push({ x: f.x, y: f.y, label: `相邻实验室 (${f.x},${f.y}) · Lv${f.lab.level}` })
      }
    }
    if (near.length) return near
  }
  return listLabs(state).map((l) => ({
    x: l.x,
    y: l.y,
    label: `实验室 (${l.x},${l.y}) · Lv${l.level}`,
  }))
}

// ---------- 取材条件 ----------

/**
 * 某株能否取某种外植体：可采返回 null，否则返回原因。
 * - 花药培养：需在孕穗—抽穗期（生长期 50%~99%）；已成熟则错过
 * - 茎尖快繁：苗期/生长期/成熟均可（生长 ≥10%）
 * - 幼胚：只在远缘杂交时由实验室自动产生（不从这里取）
 */
export function sampleBlockReason(plant: PlantState | undefined, kind: CultureKind): string | null {
  if (!plant) return '找不到这株作物'
  if (plant.stage === 'dead' || plant.stage === 'shattered') return '这株已经死亡'
  if (kind === 'anther') {
    if (plant.stage === 'growing' && plant.growth >= 0.5 && plant.growth < 1) return null
    if (plant.stage === 'mature' || plant.growth >= 1) return '已成熟，错过孕穗—抽穗期（花药培养需生长期 50%~99%）'
    return '还没到孕穗—抽穗期（需生长到 50% 以上）'
  }
  if (kind === 'shootTip') {
    if (plant.growth < 0.1) return '还太小，长到 10% 以上再取茎尖'
    return null
  }
  return '幼胚只在远缘杂交时由实验室产生'
}

// ---------- 接种（超净工作台） ----------

export interface InoculateOptions {
  alcoholSec: number
  naclMin: number
  /** 缺省用实验室当前配方（配液台选用） */
  recipe?: MediumRecipe
}

export interface InoculateResult {
  ok: boolean
  reason?: string
  cultureId?: string
  contamination?: number
  death?: number
  /** 是否因消毒过度直接死亡 */
  dead?: boolean
  stage?: CultureStage
}

export function inoculateCulture(
  state: GameState,
  labX: number,
  labY: number,
  sourcePlantId: string,
  kind: CultureKind,
  opts: InoculateOptions,
): InoculateResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  if (kind === 'embryo') return { ok: false, reason: '幼胚来自远缘杂交，直接在实验室培养架产生' }
  const plant = state.plants[sourcePlantId]
  const block = sampleBlockReason(plant, kind)
  if (block || !plant) return { ok: false, reason: block ?? '找不到这株作物' }
  if (lab.shelves.length >= labShelfCapacity(lab.level)) {
    return { ok: false, reason: `培养架 ${labShelfCapacity(lab.level)} 个皿位已满（先移栽成苗或清理废弃皿）` }
  }
  const recipe: MediumRecipe = opts.recipe ?? lab.recipe
  const mediaCost = RECIPES[recipe].cost
  if (Math.floor(state.knowledge) < INOCULATE_KNOWLEDGE_COST) {
    return {
      ok: false,
      reason: `知识不够，接种需要 ${INOCULATE_KNOWLEDGE_COST} 知识（还差 ${INOCULATE_KNOWLEDGE_COST - Math.floor(state.knowledge)}）`,
    }
  }
  if (Math.floor(state.money) < mediaCost) {
    return { ok: false, reason: `经费不够，${RECIPES[recipe].name}培养基耗材需 ¥${mediaCost}` }
  }

  const sanitize = sanitizeOutcome(opts.alcoholSec, opts.naclMin)
  const species = getSpecies(plant.speciesId)
  state.knowledge -= INOCULATE_KNOWLEDGE_COST
  state.money -= mediaCost
  state.seq.culture += 1
  const cid = `c${state.seq.culture}`
  const rng = rngFor(state.worldSeed, 'culture-inoc', cid)

  let genotype: Genotype
  let ploidy: Culture['ploidy']
  let origin: Culture['origin']
  let clone = false
  let purityLocked: boolean | undefined
  let fertilityProb = plant.fertilityProb ?? 1
  if (kind === 'anther') {
    genotype = haploidGamete(plant.genotype, rng)
    ploidy = 'n'
    origin = 'haploid'
    fertilityProb = 0
  } else {
    genotype = cloneGenotype(plant.genotype)
    ploidy = isFertile(genotype) ? '2n' : 'x'
    origin = 'clone'
    clone = true
  }
  const purity = calcPurity(genotype)

  const deadRoll = rngFor(state.worldSeed, 'culture-sanitize', cid)()
  const dead = deadRoll < sanitize.death

  const culture: Culture = {
    id: cid,
    kind,
    sourcePlantId,
    sourceSpeciesId: plant.speciesId,
    sourceLabel: `${species.name} #${plant.id}`,
    genotype,
    cytoplasm: plant.cytoplasm,
    transgenes: plant.transgenes.map((t) => ({ ...t })),
    fertilityProb,
    purity,
    purityLocked,
    generation: plant.generation,
    parents: kind === 'shootTip' ? [plant.id, plant.id] : [plant.id, plant.id],
    backgroundRecovery: plant.backgroundRecovery,
    origin,
    ploidy,
    medium: makeMedium(recipe),
    stage: dead ? 'dead' : 'inoculated',
    day: 0,
    stageAt: 0,
    contamination: sanitize.contamination,
    lastCheckDay: 0,
    clone,
    inTrial: plant.inTrial,
  }
  lab.shelves.push(culture)
  ensureLabStats(lab).inoculated += 1
  addLabLog(
    lab,
    state.gameTimeDays,
    dead
      ? `接种 #${cid}（${KIND_SHORT[kind]} ${species.name} #${plant.id}）— 消毒过度，外植体死亡`
      : `接种 #${cid}：${KIND_LABEL[kind]} · ${species.name} #${plant.id} · ${RECIPES[recipe].short}培养基`,
    dead ? 'warn' : 'info',
  )
  return { ok: true, cultureId: cid, contamination: sanitize.contamination, death: sanitize.death, dead, stage: culture.stage }
}

// ---------- 幼胚拯救（远缘杂交产物，由 breed.ts 调用） ----------

export interface EmbryoResult {
  ok: boolean
  reason?: string
  cultureId?: string
  labX?: number
  labY?: number
}

/** 找一个有空皿位的实验室（按坐标排序） */
export function findLabWithSpace(state: Pick<GameState, 'fields'>): { x: number; y: number; lab: LabState; field: FieldState } | null {
  for (const f of listLabs(state)) {
    if (f.used >= f.capacity) continue
    const field = state.fields[cellKey(f.x, f.y)]!
    if (field.lab) return { x: f.x, y: f.y, lab: field.lab, field }
  }
  return null
}

/**
 * 远缘杂交（跨物种）的幼胚：直接接种到有空皿位的实验室培养架（幼胚拯救）。
 * 不扣知识（调用方 breed.crossLots 负责校验并扣费）。
 */
export function createEmbryoCulture(
  state: GameState,
  mother: PlantState,
  father: PlantState,
): EmbryoResult {
  const spot = findLabWithSpace(state)
  if (!spot) {
    return { ok: false, reason: '远缘杂交需要幼胚拯救：先建实验室 Lv1，并给培养架留 1 个空皿位' }
  }
  const { lab, x, y } = spot
  state.seq.culture += 1
  const cid = `c${state.seq.culture}`
  const rng = rngFor(state.worldSeed, 'culture-embryo', cid)
  const genotype = crossGenotypes(mother.genotype, father.genotype, rng)
  const fertile = isFertile(genotype)
  const ms = getSpecies(mother.speciesId)
  const fs = getSpecies(father.speciesId)
  const purity = calcPurity(genotype)
  const culture: Culture = {
    id: cid,
    kind: 'embryo',
    sourcePlantId: mother.id,
    sourceSpeciesId: mother.speciesId,
    sourceLabel: `${ms.name} #${mother.id} × ${fs.name} #${father.id}`,
    genotype,
    cytoplasm: mother.cytoplasm,
    transgenes: mother.transgenes.map((t) => ({ ...t })),
    fertilityProb: fertile ? 1 : 0,
    purity,
    generation: Math.max(mother.generation, father.generation) + 1,
    parents: [mother.id, father.id],
    backgroundRecovery: undefined,
    origin: 'cross',
    ploidy: fertile ? '2n' : 'x',
    medium: makeMedium(lab.recipe),
    stage: 'inoculated',
    day: 0,
    stageAt: 0,
    contamination: 0.04,
    lastCheckDay: 0,
    clone: false,
    inTrial: !!mother.inTrial,
  }
  lab.shelves.push(culture)
  ensureLabStats(lab).embryos += 1
  addLabLog(
    lab,
    state.gameTimeDays,
    `幼胚拯救 #${cid}：${ms.name} × ${fs.name}（${fertile ? '可育' : '不育，需加倍'}）`,
    'info',
  )
  return { ok: true, cultureId: cid, labX: x, labY: y }
}

// ---------- 培养推进 ----------

export interface CultureEvent {
  kind: 'plantlet' | 'contaminated' | 'dead'
  cultureId: string
  labX: number
  labY: number
  label: string
}

/**
 * 推进单个培养物：按日污染判定 + 阶段到点转换判定（全部确定性 rng，与调用节奏无关）。
 * labX/labY 用于事件定位。
 */
export function stepCultureOne(
  state: Pick<GameState, 'worldSeed' | 'gameTimeDays'>,
  lab: LabState,
  labX: number,
  labY: number,
  c: Culture,
  dtDays: number,
  events: CultureEvent[],
): void {
  if (!isActiveStage(c.stage) || !(dtDays > 0)) return
  const dayStart = c.day
  c.day += dtDays
  const tp = tempProfile(lab.settings.temp)
  const pp = photoProfile(lab.settings.photoperiod)
  const stats = ensureLabStats(lab)

  // 1) 按整数日做污染判定（每皿每日一次，只 roll 尚未检查的日）
  const dayBound = Math.floor(c.day + 1e-9)
  while (isActiveStage(c.stage) && c.lastCheckDay < dayBound) {
    c.lastCheckDay += 1
    const daily = clamp(c.contamination * 0.25 + tp.contamPerDay + pp.contamPerDay, 0, 0.65)
    const r = rngFor(state.worldSeed, 'culture-contam', c.id, c.lastCheckDay)()
    if (r < daily) {
      c.stage = 'contaminated'
      addLabLog(lab, state.gameTimeDays, `#${c.id} 污染（培养第 ${c.lastCheckDay} 日）— 整皿丢弃`, 'warn')
      events.push({
        kind: 'contaminated',
        cultureId: c.id,
        labX,
        labY,
        label: `培养皿 #${c.id} 污染了（${labX},${labY} 实验室）`,
      })
      break
    }
  }

  // 2) 阶段转换（可能一次跨过多个阶段；失败 → 褐化死亡）
  let guard = 0
  while (isActiveStage(c.stage) && guard++ < 8) {
    const dur = stageDuration(c, lab)
    const threshold = c.stageAt + dur
    if (c.day + 1e-9 < threshold) break
    const key = coefKeyFor(c.kind, c.stage)
    const next = nextStageOf(c.kind, c.stage)
    if (!next) break
    if (!key) {
      // 生根完成 → 自动成苗
      c.stage = next
      c.stageAt = threshold
      if (next === 'plantlet') {
        stats.plantlets += 1
        addLabLog(lab, state.gameTimeDays, `#${c.id} 成苗（${KIND_LABEL[c.kind]}）· 可移栽`, 'success')
        events.push({
          kind: 'plantlet',
          cultureId: c.id,
          labX,
          labY,
          label: `培养皿 #${c.id} 成苗了（${labX},${labY} 实验室）· 可移栽`,
        })
      }
      continue
    }
    const chance = stageSuccessChance(c, lab.settings)
    const r = rngFor(state.worldSeed, 'culture-stage', c.id, c.stage, Math.round(c.stageAt * 1000))()
    if (r < chance) {
      c.stage = next
      c.stageAt = threshold
      if (next === 'plantlet') {
        stats.plantlets += 1
        addLabLog(lab, state.gameTimeDays, `#${c.id} 成苗（${KIND_LABEL[c.kind]}）· 可移栽`, 'success')
        events.push({
          kind: 'plantlet',
          cultureId: c.id,
          labX,
          labY,
          label: `培养皿 #${c.id} 成苗了（${labX},${labY} 实验室）· 可移栽`,
        })
      }
    } else {
      c.stage = 'dead'
      c.stageAt = threshold
      addLabLog(
        lab,
        state.gameTimeDays,
        `#${c.id} 褐化死亡（${STAGE_LABEL[coefKeyFor(c.kind, c.stage) ? c.stage : 'dead']}阶段 · 配方不适或环境不利）`,
        'warn',
      )
      events.push({
        kind: 'dead',
        cultureId: c.id,
        labX,
        labY,
        label: `培养皿 #${c.id} 褐化死亡（${labX},${labY} 实验室）`,
      })
      break
    }
  }
  void dayStart
}

/** 推进全部实验室培养架（由 plants.applyGrowth 每段调用） */
export function cultureStepAll(state: GameState, dtDays: number): CultureEvent[] {
  const events: CultureEvent[] = []
  if (!(dtDays > 0)) return events
  for (const field of Object.values(state.fields)) {
    if (field.use !== 'lab' || !field.lab) continue
    const lab = field.lab
    for (const c of lab.shelves) {
      stepCultureOne(state, lab, field.x, field.y, c, dtDays, events)
    }
  }
  return events
}

// ---------- 培养架/详情操作 ----------

export interface LabActionResult {
  ok: boolean
  reason?: string
  cost?: number
}

export function setLabRecipe(state: GameState, x: number, y: number, recipe: MediumRecipe): LabActionResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  if (!RECIPES[recipe]) return { ok: false, reason: '没有这种培养基配方' }
  const lab = field.lab
  if (lab.recipe === recipe) return { ok: true, cost: 0 }
  lab.recipe = recipe
  const stats = ensureLabStats(lab)
  stats.media += 1
  addLabLog(lab, state.gameTimeDays, `配液台配制培养基：${RECIPES[recipe].name}`, 'info')
  return { ok: true }
}

export function setLabSettings(
  state: GameState,
  x: number,
  y: number,
  patch: Partial<LabState['settings']>,
): LabActionResult {
  const field = state.fields[cellKey(x, y)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  if (patch.temp !== undefined) {
    if (!Number.isFinite(patch.temp) || patch.temp < LAB_TEMP_MIN || patch.temp > LAB_TEMP_MAX) {
      return { ok: false, reason: `温度需在 ${LAB_TEMP_MIN}~${LAB_TEMP_MAX}℃ 之间` }
    }
    lab.settings.temp = Math.round(patch.temp * 10) / 10
  }
  if (patch.photoperiod !== undefined) {
    if (
      !Number.isFinite(patch.photoperiod) ||
      patch.photoperiod < LAB_PHOTO_MIN ||
      patch.photoperiod > LAB_PHOTO_MAX
    ) {
      return { ok: false, reason: `光周期需在 ${LAB_PHOTO_MIN}~${LAB_PHOTO_MAX} 小时之间` }
    }
    lab.settings.photoperiod = Math.round(patch.photoperiod * 10) / 10
  }
  return { ok: true }
}

function findCulture(lab: LabState, cid: string): Culture | undefined {
  return lab.shelves.find((c) => c.id === cid)
}

export function changeCultureMedium(
  state: GameState,
  labX: number,
  labY: number,
  cid: string,
  recipe: MediumRecipe,
): LabActionResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  const c = findCulture(lab, cid)
  if (!c) return { ok: false, reason: '找不到这个培养物' }
  if (!isActiveStage(c.stage)) return { ok: false, reason: '这个培养物已经不能转接培养基了' }
  if (c.medium.recipe === recipe) return { ok: true, cost: 0 }
  if (Math.floor(state.money) < RECIPE_SWITCH_COST) {
    return { ok: false, reason: `经费不够，转接培养基需要 ¥${RECIPE_SWITCH_COST}` }
  }
  state.money -= RECIPE_SWITCH_COST
  c.medium = makeMedium(recipe)
  addLabLog(lab, state.gameTimeDays, `#${c.id} 转接 ${RECIPES[recipe].name} 培养基（¥${RECIPE_SWITCH_COST}）`, 'info')
  return { ok: true, cost: RECIPE_SWITCH_COST }
}

export interface FastForwardCultureResult {
  ok: boolean
  reason?: string
  cost?: number
  usedTicket?: boolean
  stage?: CultureStage
  dead?: boolean
  contaminated?: boolean
  plantlet?: boolean
}

/** 快进培养物到下一阶段（按剩余游戏日收费；快进券优先） */
export function fastForwardCulture(
  state: GameState,
  labX: number,
  labY: number,
  cid: string,
): FastForwardCultureResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  const c = findCulture(lab, cid)
  if (!c) return { ok: false, reason: '找不到这个培养物' }
  if (!isActiveStage(c.stage)) return { ok: false, reason: '这个培养物不在培养中，无需快进' }
  const remain = cultureRemainingDays(c, lab)
  const days = Math.max(0.05, remain + 0.001)
  const cost = fastForwardCost(Math.ceil(days))
  let usedTicket = false
  if (state.fastForwardTickets > 0) {
    state.fastForwardTickets -= 1
    usedTicket = true
  } else if (Math.floor(state.money) >= cost) {
    state.money -= cost
  } else {
    return { ok: false, reason: `经费不够，快进需要 ¥${cost}（或 1 张快进券）`, cost }
  }
  const events: CultureEvent[] = []
  stepCultureOne(state, lab, field.x, field.y, c, days, events)
  const plantlet = c.stage === 'plantlet'
  const dead = c.stage === 'dead'
  const contaminated = c.stage === 'contaminated'
  addLabLog(
    lab,
    state.gameTimeDays,
    `#${cid} 快进培养 → ${STAGE_LABEL[c.stage]}${usedTicket ? '（用券）' : `（¥${cost}）`}`,
    dead || contaminated ? 'warn' : 'info',
  )
  return { ok: true, cost, usedTicket, stage: c.stage, dead, contaminated, plantlet }
}

export function discardCulture(state: GameState, labX: number, labY: number, cid: string): LabActionResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  const i = lab.shelves.findIndex((c) => c.id === cid)
  if (i < 0) return { ok: false, reason: '找不到这个培养物' }
  const c = lab.shelves[i]!
  if (isActiveStage(c.stage) && c.stage !== 'inoculated') {
    // 活跃培养物可丢弃但提示无返还；允许（玩家自行决定）
  }
  lab.shelves.splice(i, 1)
  addLabLog(lab, state.gameTimeDays, `清理培养皿 #${cid}（${STAGE_LABEL[c.stage]}）`, 'info')
  return { ok: true }
}

// ---------- 秋水仙素加倍 ----------

export interface ColchicineResult {
  ok: boolean
  reason?: string
  /** doubled=加倍成功；dead=苗死亡；failed=存活但未加倍（试剂白费） */
  status?: 'doubled' | 'dead' | 'failed'
  success?: number
  death?: number
  /** 加倍后是否 DH 纯合系 */
  dh?: boolean
  /** 加倍后是否异源多倍体（部分不育） */
  polyploid?: boolean
}

export function colchicineCulture(
  state: GameState,
  labX: number,
  labY: number,
  cid: string,
  conc: number,
  hours: number,
): ColchicineResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  if (lab.level < 2) return { ok: false, reason: '秋水仙素加倍槽需要实验室 Lv2（先在操作条升级实验室）' }
  const c = findCulture(lab, cid)
  if (!c) return { ok: false, reason: '找不到这个培养物' }
  if (c.stage === 'dead' || c.stage === 'contaminated') return { ok: false, reason: '这个培养皿已经报废' }
  if (c.doubled) return { ok: false, reason: '这个培养物已经加倍过了' }
  if (isFertile(c.genotype)) return { ok: false, reason: '这个培养物已是双拷贝可育，无需加倍' }
  if (Math.floor(state.knowledge) < COLCHICINE_KNOWLEDGE_COST) {
    return {
      ok: false,
      reason: `知识不够，加倍需要 ${COLCHICINE_KNOWLEDGE_COST} 知识（还差 ${COLCHICINE_KNOWLEDGE_COST - Math.floor(state.knowledge)}）`,
    }
  }
  if (Math.floor(state.money) < COLCHICINE_MONEY_COST) {
    return { ok: false, reason: `经费不够，秋水仙素试剂需要 ¥${COLCHICINE_MONEY_COST}` }
  }
  const outcome = colchicineOutcome(conc, hours)
  state.knowledge -= COLCHICINE_KNOWLEDGE_COST
  state.money -= COLCHICINE_MONEY_COST
  const r = rngFor(state.worldSeed, 'colchicine', cid, Math.round(conc * 100), Math.round(hours))()
  if (r < outcome.death) {
    c.stage = 'dead'
    addLabLog(lab, state.gameTimeDays, `#${cid} 秋水仙素 ${conc}% × ${hours}h：苗死亡`, 'warn')
    return { ok: true, status: 'dead', success: outcome.success, death: outcome.death }
  }
  if (r < outcome.death + outcome.success) {
    c.genotype = doubleGenome(c.genotype)
    c.doubled = true
    const wasHaploid = c.ploidy === 'n' || c.origin === 'haploid'
    if (wasHaploid) {
      // 单倍体 → 双单倍体（DH）：每组双拷贝且完全纯合，纯度锁定 100%
      c.ploidy = '2n'
      c.purityLocked = true
      c.purity = 100
      c.origin = 'dh'
      c.fertilityProb = 1
    } else {
      // 异源多倍体合成（如 AB → AABB）：可育但新合成多倍体部分不育，自交逐代稳定
      c.ploidy = 'x'
      c.fertilityProb = POLYPLOID_FERTILITY_BASE
      c.purity = calcPurity(c.genotype)
    }
    ensureLabStats(lab).doubled += 1
    addLabLog(
      lab,
      state.gameTimeDays,
      wasHaploid
        ? `#${cid} 加倍成功 → DH 苗（100% 纯合，可移栽）`
        : `#${cid} 加倍成功 → 异源多倍体（部分不育 ${Math.round(c.fertilityProb * 100)}%，自交逐代稳定）`,
      'success',
    )
    return {
      ok: true,
      status: 'doubled',
      success: outcome.success,
      death: outcome.death,
      dh: wasHaploid,
      polyploid: !wasHaploid,
    }
  }
  addLabLog(lab, state.gameTimeDays, `#${cid} 秋水仙素 ${conc}% × ${hours}h：未加倍（存活，可再试）`, 'info')
  return { ok: true, status: 'failed', success: outcome.success, death: outcome.death }
}

// ---------- 移栽 ----------

export interface TransplantTarget {
  kind: 'cell' | 'plot' | 'bed'
  x: number
  y: number
  plotIndex?: number
  bedIndex?: number
  label: string
}

function plotLabelOf(index: number): string {
  const row = String.fromCharCode(65 + Math.floor(index / 4))
  return `${row}${(index % 4) + 1}`
}

/** 列出可移栽目标：空地/普通农田空单元/试验田空小区/本实验室小田地空床位 */
export function transplantTargets(state: Pick<GameState, 'fields'>, labX?: number, labY?: number): TransplantTarget[] {
  const out: TransplantTarget[] = []
  if (labX !== undefined && labY !== undefined) {
    const lf = state.fields[cellKey(labX, labY)]
    if (lf && lf.use === 'lab' && lf.lab) {
      const sf = ensureSmallField(lf.lab)
      sf.beds.forEach((id, i) => {
        if (!id) {
          out.push({
            kind: 'bed',
            x: labX,
            y: labY,
            bedIndex: i,
            label: `(${labX},${labY}) 实验室小田地 · 床位 ${i + 1}（单株培养）`,
          })
        }
      })
    }
  }
  const fields = Object.values(state.fields)
    .filter((f) => f.unlocked)
    .sort((a, b) => a.y - b.y || a.x - b.x)
  for (const f of fields) {
    if (f.use === 'empty') {
      out.push({ kind: 'cell', x: f.x, y: f.y, label: `(${f.x},${f.y}) 空地 → 普通农田（1/16 单元）` })
    } else if (f.use === 'crop') {
      const slots = Array.isArray(f.plantIds) ? f.plantIds : []
      const used = slots.filter(Boolean).length
      const full = Array.isArray(f.plantIds) && f.plantIds.length >= 16 && used >= 16
      if (!full) out.push({ kind: 'cell', x: f.x, y: f.y, label: `(${f.x},${f.y}) 普通农田 · 空单元 ${used + 1}/16` })
    } else if (f.use === 'trial' && f.trial) {
      for (const p of f.trial.plots) {
        if (p.plantIds.length === 0) {
          out.push({
            kind: 'plot',
            x: f.x,
            y: f.y,
            plotIndex: p.index,
            label: `(${f.x},${f.y}) 试验田 ${plotLabelOf(p.index)} 小区（品系小区）`,
          })
        }
      }
    }
  }
  return out
}

export interface TransplantResult {
  ok: boolean
  reason?: string
  lotId?: string
  plantId?: string
  name?: string
}

/**
 * 移栽成苗：生成 1 粒批次（DH / 无性系 / 多倍体 …）并直接种到目标
 * - cell：普通农田空单元（或空地改成普通农田）
 * - plot：试验田空小区（播 1 株）
 */
export function transplantCulture(
  state: GameState,
  labX: number,
  labY: number,
  cid: string,
  target: TransplantTarget,
): TransplantResult {
  const field = state.fields[cellKey(labX, labY)]
  if (!field || field.use !== 'lab' || !field.lab) return { ok: false, reason: '这里没有实验室' }
  const lab = field.lab
  const c = findCulture(lab, cid)
  if (!c) return { ok: false, reason: '找不到这个培养物' }
  if (c.stage !== 'plantlet') return { ok: false, reason: '还没成苗，成苗后才能移栽' }
  const species = getSpecies(c.sourceSpeciesId)

  // 目标校验（先校验再建批次，失败不产生脏数据）
  const tf = state.fields[cellKey(target.x, target.y)]
  if (!tf) return { ok: false, reason: '目标浮岛还没解锁' }
  if (target.kind === 'cell') {
    if (tf.use !== 'empty' && tf.use !== 'crop') return { ok: false, reason: '目标必须是空地或普通农田' }
    const slots = Array.isArray(tf.plantIds) ? tf.plantIds : []
    if (tf.use === 'crop' && slots.length >= 16 && slots.every(Boolean)) {
      return { ok: false, reason: '这块普通农田 16 个单元已满（可先间苗）' }
    }
  } else if (target.kind === 'bed') {
    if (tf.use !== 'lab' || !tf.lab) return { ok: false, reason: '目标必须是实验室小田地' }
    const sf = ensureSmallField(tf.lab)
    const bi = target.bedIndex ?? -1
    if (bi < 0 || bi >= sf.beds.length) return { ok: false, reason: '没有这个床位' }
    if (sf.beds[bi]) return { ok: false, reason: '这个床位已经有植株了' }
  } else {
    if (tf.use !== 'trial' || !tf.trial) return { ok: false, reason: '目标必须是试验田' }
    const plot = tf.trial.plots.find((p) => p.index === target.plotIndex)
    if (!plot) return { ok: false, reason: '没有这个小区' }
    if (plot.plantIds.length > 0) return { ok: false, reason: '这个小区已经有植株了（请选空小区）' }
  }

  // 生成 1 粒批次（名字用于种子库/试验田种子池展示）
  state.seq.lot += 1
  const lotId = `lot-${state.seq.lot}`
  const purity = c.purityLocked ? 100 : calcPurity(c.genotype)
  const name =
    c.origin === 'dh'
      ? `DH苗 ${species.name} #${c.id}`
      : c.origin === 'clone'
        ? `无性系 ${species.name} #${c.id}`
        : `组培苗 ${species.name} #${c.id}`
  const lot: SeedLot = {
    id: lotId,
    speciesId: c.sourceSpeciesId,
    genotype: cloneGenotype(c.genotype),
    cytoplasm: c.cytoplasm,
    transgenes: c.transgenes.map((t) => ({ ...t })),
    fertilityProb: c.fertilityProb < 1 ? c.fertilityProb : undefined,
    generation: c.generation,
    parents: c.parents,
    backgroundRecovery: c.backgroundRecovery,
    purity,
    purityLocked: c.purityLocked,
    origin: c.origin,
    count: 1,
    mode: 'store',
    name,
  }
  state.lots[lotId] = lot

  let plantId: string | undefined
  if (target.kind === 'cell') {
    const res = plantFromLot(state, target.x, target.y, lotId)
    if (!res.ok) {
      delete state.lots[lotId]
      return { ok: false, reason: res.reason ?? '移栽失败' }
    }
    plantId = res.plantId
  } else if (target.kind === 'bed') {
    const res = plantInSmallField(state, target.x, target.y, target.bedIndex!, lotId)
    if (!res.ok) {
      delete state.lots[lotId]
      return { ok: false, reason: res.reason ?? '移栽失败' }
    }
    plantId = res.plantId
  } else {
    // 批次只有 1 粒 → 小区播 1 个品系
    const res = plantInPlot(state, target.x, target.y, target.plotIndex!, lotId)
    if (!res.ok) {
      delete state.lots[lotId]
      return { ok: false, reason: res.reason ?? '移栽失败' }
    }
    plantId = res.plantIds?.[0]
  }

  const i = lab.shelves.findIndex((x) => x.id === cid)
  if (i >= 0) lab.shelves.splice(i, 1)
  ensureLabStats(lab).transplanted += 1
  addLabLog(lab, state.gameTimeDays, `移栽 #${cid}（${name}）→ (${target.x},${target.y})`, 'success')
  return { ok: true, lotId, plantId, name }
}

export type { Cytoplasm, TransgeneEvent }
