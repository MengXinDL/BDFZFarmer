/**
 * 存档（M1 简化版）：localStorage 持久化，file:// 与 http(s) 都可用。
 * 关键操作立即存；其余靠 store 的节流/周期保存。
 * M6 再按设计补 IndexedDB(web)/localStorage(file) 双通道与 .save 导出导入。
 */
import { ECONOMY_VERSION, createInitialState, type GameState } from './state'
import { STARTER_LOT_ID } from './lots'
import { FIELD_SLOTS, computePlantPhenotype } from './plants'
import { cloneGenotype } from './genetics'
import { makeIndividual } from './individual'

export const SAVE_KEY = 'bdfzfarmer2.save.v2'

export function serialize(state: GameState): string {
  return JSON.stringify(state)
}

/**
 * v0.18 → v0.19 迁移（全尺度缩放 + 一粒一株）：
 * - 货币/知识 ÷9；种子粒数 ×9；植物自身 seedAccum / earned ÷9
 * - 旧普通农田「1 个群体对象（90 株当量）」拆成 3×3 共 9 株（每株当量 10 株），
 *   原植株保留在中心株位（4 号），其余 8 株克隆基因型并各带独立个体差异；总产出保持等价
 * - 试验田植株不拆（原本就是 3 株/小区），只缩放 seedAccum
 * 幂等：仅 economyVersion 缺失/过旧时调用一次。
 */
export function migrateEconomy(state: GameState): void {
  // 1) 货币 / 知识 ÷9
  state.money = Math.round((state.money / 9) * 100) / 100
  state.knowledge = Math.round((state.knowledge / 9) * 100) / 100

  // 2) 种子粒数 ×9（含试验田独立种子池）
  for (const lot of Object.values(state.lots)) lot.count = Math.round(lot.count * 9)
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'trial' || !f.trial?.pool) continue
    for (const entry of f.trial.pool) entry.count = Math.round(entry.count * 9)
  }
  const starter = state.lots[STARTER_LOT_ID]
  state.starterSeeds = starter
    ? starter.count
    : Math.round((state.starterSeeds ?? 0) * 9)

  // 3) 植物历史累积（原为 90 株群体尺度）÷9
  for (const p of Object.values(state.plants)) {
    p.seedAccum = (p.seedAccum ?? 0) / 9
    p.earned = (p.earned ?? 0) / 9
  }

  // 4) 旧普通农田单株对象 → 9 个株位（中心保留原株，其余克隆）
  if (!state.seq) state.seq = { plant: 0, lot: 0, culture: 0, field: 0 }
  for (const field of Object.values(state.fields)) {
    if (field.use !== 'crop') {
      delete field.plantIds
      delete field.plantId
      continue
    }
    if (Array.isArray(field.plantIds)) continue
    const oldId = field.plantId
    const old = oldId ? state.plants[oldId] : undefined
    if (!old) {
      field.use = 'empty'
      delete field.plantId
      delete field.plantIds
      continue
    }
    const slots: Array<string | null> = Array(FIELD_SLOTS).fill(null)
    const center = 4
    old.slotInField = center
    old.x = field.x
    old.y = field.y
    slots[center] = old.id
    for (let sIdx = 0; sIdx < FIELD_SLOTS; sIdx++) {
      if (sIdx === center) continue
      state.seq.plant += 1
      const id = `p${state.seq.plant}`
      const clone = {
        ...old,
        id,
        genotype: cloneGenotype(old.genotype),
        transgenes: old.transgenes.map((t) => ({ ...t })),
        individual: makeIndividual(state.worldSeed, id),
        earned: 0,
        seedAccum: old.seedAccum,
        seedHarvested: old.seedHarvested,
        slotInField: sIdx,
        x: field.x,
        y: field.y,
      } as typeof old
      state.plants[id] = clone
      slots[sIdx] = id
    }
    field.plantIds = slots
    field.plantId = slots.find((x): x is string => !!x)
  }

  // 5) 按新物种数值 + 当量重新计算表型
  for (const p of Object.values(state.plants)) {
    if (p.stage === 'dead') continue
    p.phenotype = computePlantPhenotype(state, p)
  }
  state.economyVersion = ECONOMY_VERSION
}

export function parseSave(raw: string): GameState | null {
  try {
    const data = JSON.parse(raw) as Partial<GameState>
    if (!data || data.version !== 2 || typeof data.worldSeed !== 'number') return null
    // 与初始结构合并，兼容后续里程碑新增字段
    const base = createInitialState(data.worldSeed)

    // 品系库：旧存档（M1）没有 lots，把 starterSeeds 折算进野生狗尾草批次
    const hasLots = !!data.lots && typeof data.lots === 'object' && Object.keys(data.lots).length > 0
    const lots: GameState['lots'] = hasLots ? { ...base.lots, ...data.lots } : { ...base.lots }
    if (!hasLots && lots[STARTER_LOT_ID]) {
      const n = typeof data.starterSeeds === 'number' ? data.starterSeeds : 0
      lots[STARTER_LOT_ID] = { ...lots[STARTER_LOT_ID]!, count: Math.max(0, n) }
    }

    const merged = {
      ...base,
      ...data,
      lots,
      plants: data.plants ?? base.plants,
      outbreak: { ...base.outbreak, ...(data.outbreak ?? {}) },
      fields: data.fields ?? base.fields,
      centers: data.centers?.length ? data.centers : base.centers,
      tutorial: { ...base.tutorial, ...(data.tutorial ?? {}) },
      dialogue: { ...base.dialogue, ...(data.dialogue ?? {}) },
      settings: { ...base.settings, ...(data.settings ?? {}) },
      seq: { ...base.seq, ...(data.seq ?? {}) },
    } as GameState
    if (data.economyVersion !== ECONOMY_VERSION) migrateEconomy(merged)
    return merged
  } catch {
    return null
  }
}

export function loadGame(): GameState | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return null
    return parseSave(raw)
  } catch {
    return null
  }
}

export function saveGame(state: GameState): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(SAVE_KEY, serialize(state))
  } catch {
    /* 忽略配额/隐私模式错误 */
  }
}

export function clearSave(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SAVE_KEY)
  } catch {
    /* ignore */
  }
}
