/**
 * 2.0 游戏状态（M1：浮岛世界 + 买地 + 引导/任务骨架）
 * 纯数据与纯函数，不含 Vue / Three 依赖，便于 vitest 与存档。
 */
import { getLandTypeFromPos } from './land'
import { getPosMoisture, getPosTemperature } from './noise'
import { landPriceFactor, unlockCost } from './price'
import { LAND_INFOS } from '@/game/config/landInfo'
import type { ILandInfo } from './landTypes'
import type { LabState, OutbreakState, PlantState, SeedLot, TrialState } from './types'
import { GUIDE_STEPS, GUIDE_TOTAL_REWARD, type GuideStepId, type Reward } from '@/game/config/guide'
import { makeWildFoxtailLot, STARTER_LOT_ID } from './lots'

/** 当前经济尺度版本（v0.20：每亩 16 单元 × 1 万株，货币/知识类相对 v0.19 ×1000） */
export const ECONOMY_VERSION = 3

export function emptyOutbreak(): OutbreakState {
  return { pest: null, disease: null }
}

export type TaskId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7'
export const TASK_IDS: TaskId[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

export interface Center {
  id: string
  name: string
  x: number
  y: number
  tier: number
  createdAt: number
}

export interface FieldState {
  x: number
  y: number
  unlocked: boolean
  temp: number
  moist: number
  landType: number
  /** 空地 / 作物 / 实验室（产知识 + 组培）/ 试验田（试验站已并入实验室） */
  use: 'empty' | 'crop' | 'lab' | 'trial'
  /** use==='crop' 时本格第一株 ID（兼容字段，取 plantIds 首个非空） */
  plantId?: string
  /** use==='crop' 时 4×4 共 16 个单元位：空位为 null（一粒种子一单元=1万株麦子，满格16万株≈一亩） */
  plantIds?: (string | null)[]
  /** use==='trial' 时试验田（小区/等级） */
  trial?: TrialState
  /** use==='lab' 时实验室（等级/培养架/设备设置；M4） */
  lab?: LabState
  /** 普通农田留种率 0~1（缺省 0=全卖粮；成熟收割时按此比例留种、其余卖粮换钱） */
  seedRetention?: number
  /** 普通农田留种后是否自动播种（缺省 true：成熟收割后留种自动补回本格，续下一季） */
  autoSow?: boolean
  /** 购地时间（Date.now），用于“啪”弹出动画；初始主岛为 0 */
  unlockedAt: number
}

export interface TutorialState {
  mode: 'guided' | 'task' | 'free'
  introDone: boolean
  guideStep: GuideStepId
  guideSkipped: boolean
  guideRewarded: GuideStepId[]
  tasks: Record<TaskId, 'locked' | 'active' | 'done'>
  readHelp: string[]
}

export interface DialogueState {
  seen: string[]
  nickname: string
  choices: Record<string, string>
}

export interface SettingsState {
  dialogueFrequency: 'full' | 'lite' | 'off'
  /** 普通农田成熟自动收割（默认关：熟了留田里，玩家点「收割」收；设置里可打开） */
  autoHarvest: boolean
}

export interface GameState {
  version: 2
  worldSeed: number
  money: number
  knowledge: number
  /** 引导发的狗尾草种子袋数量（与 lot-0 的 count 保持同步） */
  starterSeeds: number
  /** 经济尺度版本：v0.19=2（÷9），v0.20=3（相对 v2 钱/知识/产出 ×1000、每格 16 单元/亩） */
  economyVersion?: number
  /** 品系/种子批次库（M2 起种子是真正的 SeedLot） */
  lots: Record<string, SeedLot>
  /** 种质资源库已引进的野生物种 id（每个物种只引进一次） */
  germplasm: string[]
  /** 田间植株（按 plantId） */
  plants: Record<string, PlantState>
  /** 当前病虫害事件 */
  outbreak: OutbreakState
  fields: Record<string, FieldState>
  centers: Center[]
  currentCenterId: string
  fastForwardTickets: number
  /** 已累计普通农田成熟收获次数（普通农田成熟即自动收割；T1/统计用） */
  harvestCount?: number
  gameTimeDays: number
  gameDaySeconds: number
  userSpeed: 1 | 2 | 4
  tutorial: TutorialState
  dialogue: DialogueState
  settings: SettingsState
  lastTickAt: number
  createdAt: number
  seq: { plant: number; lot: number; culture: number; field: number }
}

export interface CellPos {
  x: number
  y: number
}

export function cellKey(x: number, y: number): string {
  return `${x},${y}`
}

/** 邻接 4 格（上下左右），不含对角线 */
export function neighbors4(x: number, y: number): CellPos[] {
  return [
    { x: x + 1, y },
    { x: x - 1, y },
    { x, y: y + 1 },
    { x, y: y - 1 },
  ]
}

export function makeField(worldSeed: number, x: number, y: number, unlockedAt = 0): FieldState {
  const temp = getPosTemperature(worldSeed, x, y)
  const moist = getPosMoisture(worldSeed, x, y)
  const landType = getLandTypeFromPos(worldSeed, x, y)
  return { x, y, unlocked: true, temp, moist, landType, use: 'empty', unlockedAt }
}

export function createInitialState(worldSeed = 2026): GameState {
  const now = Date.now()
  const tasks = Object.fromEntries(TASK_IDS.map((id) => [id, 'locked'])) as Record<
    TaskId,
    'locked' | 'active' | 'done'
  >
  // 种子库初始有 1 粒野生狗尾草种子（设计文档：种子库只有 1 份野生品系）
  const starterLot = makeWildFoxtailLot()
  // v0.20：1 粒种子 = 1 个播种单元（1 万株），初始给 16 粒刚好种满一格 4×4 单元（一亩）
  starterLot.count = 16
  return {
    version: 2,
    economyVersion: ECONOMY_VERSION,
    worldSeed,
    money: 0,
    knowledge: 0,
    starterSeeds: 16,
    lots: { [STARTER_LOT_ID]: starterLot },
    germplasm: [],
    plants: {},
    outbreak: emptyOutbreak(),
    fields: { [cellKey(0, 0)]: makeField(worldSeed, 0, 0, 0) },
    centers: [{ id: 'center-0', name: '主站', x: 0, y: 0, tier: 1, createdAt: 0 }],
    currentCenterId: 'center-0',
    fastForwardTickets: 0,
    gameTimeDays: 0,
    gameDaySeconds: 600,
    userSpeed: 1,
    tutorial: {
      mode: 'guided',
      introDone: false,
      guideStep: GUIDE_STEPS[0]!.id,
      guideSkipped: false,
      guideRewarded: [],
      tasks,
      readHelp: [],
    },
    dialogue: { seen: [], nickname: '研究员', choices: {} },
    settings: { dialogueFrequency: 'full', autoHarvest: false },
    lastTickAt: now,
    createdAt: now,
    seq: { plant: 0, lot: 0, culture: 0, field: 1 },
  }
}

export function nearestCenter(state: Pick<GameState, 'centers'>, x: number, y: number): Center {
  let best = state.centers[0]!
  let bestD = Infinity
  for (const c of state.centers) {
    const d = (c.x - x) ** 2 + (c.y - y) ** 2
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

export interface CellInfo {
  x: number
  y: number
  temp: number
  moist: number
  landType: number
  info: ILandInfo
  price: number
  landFactor: number
  center: Center
}

export function cellInfo(state: Pick<GameState, 'worldSeed' | 'centers'>, x: number, y: number): CellInfo {
  const temp = getPosTemperature(state.worldSeed, x, y)
  const moist = getPosMoisture(state.worldSeed, x, y)
  const landType = getLandTypeFromPos(state.worldSeed, x, y)
  const center = nearestCenter(state, x, y)
  return {
    x,
    y,
    temp,
    moist,
    landType,
    info: (LAND_INFOS as Record<number, ILandInfo>)[landType]!,
    price: unlockCost(x, y, center, temp, moist),
    landFactor: landPriceFactor(temp, moist),
    center,
  }
}

/** 待购格：与任一已解锁格四邻接的未解锁格（供购买前预览） */
export function frontierCells(state: Pick<GameState, 'fields'>): CellPos[] {
  const seen = new Set<string>()
  const out: CellPos[] = []
  for (const f of Object.values(state.fields)) {
    for (const n of neighbors4(f.x, f.y)) {
      const k = cellKey(n.x, n.y)
      if (state.fields[k] || seen.has(k)) continue
      seen.add(k)
      out.push(n)
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

export function isFrontier(fields: Record<string, FieldState>, x: number, y: number): boolean {
  if (fields[cellKey(x, y)]) return false
  return neighbors4(x, y).some((n) => !!fields[cellKey(n.x, n.y)])
}

export function grantReward(state: GameState, reward: Reward): void {
  state.money += reward.money ?? 0
  state.knowledge += reward.knowledge ?? 0
  state.starterSeeds += reward.starterSeeds ?? 0
  state.fastForwardTickets += reward.fastForwardTickets ?? 0
  // 种子袋奖励同步进野生狗尾草种子批次（M2：种子是真正的 SeedLot）
  const n = reward.starterSeeds ?? 0
  if (n > 0) {
    const lot = state.lots?.[STARTER_LOT_ID]
    if (lot) lot.count += n
  }
}

export function guideStepDef(id: GuideStepId) {
  return GUIDE_STEPS.find((s) => s.id === id)!
}

export function guideStepIndex(id: GuideStepId): number {
  return GUIDE_STEPS.findIndex((s) => s.id === id)
}

export function nextGuideStep(id: GuideStepId): GuideStepId | null {
  const i = guideStepIndex(id)
  return (GUIDE_STEPS[i + 1]?.id as GuideStepId | undefined) ?? null
}

/** 跳过引导时应补发的剩余奖励（已发过的不重复发） */
export function remainingGuideReward(tutorial: Pick<TutorialState, 'guideRewarded'>): Reward {
  const granted = new Set(tutorial.guideRewarded)
  const rest = GUIDE_STEPS.filter((s) => !granted.has(s.id))
  return rest.reduce<Reward>(
    (acc, s) => ({
      money: (acc.money ?? 0) + (s.reward.money ?? 0),
      knowledge: (acc.knowledge ?? 0) + (s.reward.knowledge ?? 0),
      starterSeeds: (acc.starterSeeds ?? 0) + (s.reward.starterSeeds ?? 0),
      fastForwardTickets: (acc.fastForwardTickets ?? 0) + (s.reward.fastForwardTickets ?? 0),
    }),
    {},
  )
}

export { GUIDE_STEPS, GUIDE_TOTAL_REWARD }
export type { GuideStepId, Reward }
