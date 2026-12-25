/**
 * 存档（M1 简化版）：localStorage 持久化，file:// 与 http(s) 都可用。
 * 关键操作立即存；其余靠 store 的节流/周期保存。
 * M6 再按设计补 IndexedDB(web)/localStorage(file) 双通道与 .save 导出导入。
 */
import { ECONOMY_VERSION, createInitialState, type GameState } from './state'
import { STARTER_LOT_ID } from './lots'
import { FIELD_SLOTS, computePlantPhenotype, fieldSlotIds } from './plants'
import { cloneGenotype } from './genetics'
import { makeIndividual } from './individual'
import { ensureSmallField, newLabState } from './lab'

export const SAVE_KEY = 'bdfzfarmer2.save.v2'

export function serialize(state: GameState): string {
  return JSON.stringify(state)
}

/**
 * 经济/株位尺度迁移（幂等，按 fromVersion 逐步升级）：
 * - v0.18 → v0.19（version < 2）：货币/知识 ÷9；种子粒数 ×9；植物 seedAccum/earned ÷9；
 *   旧单株田（1 个群体对象=90 株当量）拆成 3×3 共 9 株（中心 4 号保留原株，其余克隆）。
 * - v0.19 → v0.20（version < 3）：货币/知识/植株 earned（及表型产出）×1000（麦子为基本单位）：
 *   每格 9 株位扩成 4×4 共 16 个单元位（1 单元 = 1 万株麦子，满格 16 万株≈一亩）；
 *   种子仍是「1 粒 = 1 个播种单元」，粒数与 seedAccum 不变（种子经济不膨胀）。
 */
export function migrateEconomy(state: GameState, fromVersion?: number): void {
  const from = fromVersion ?? state.economyVersion ?? 0
  if (from >= ECONOMY_VERSION) return
  if (!state.seq) state.seq = { plant: 0, lot: 0, culture: 0, field: 0 }

  if (from < 2) {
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
      const slots: Array<string | null> = Array(9).fill(null)
      const center = 4
      old.slotInField = center
      old.x = field.x
      old.y = field.y
      slots[center] = old.id
      for (let sIdx = 0; sIdx < 9; sIdx++) {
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
    state.economyVersion = 2
  }

  if (from < 3) {
    // 1) 货币 / 知识 / 植株已产经费 ×1000（产量表型在末尾按新物种数值重算）
    state.money = Math.round(state.money * 1000 * 100) / 100
    state.knowledge = Math.round(state.knowledge * 1000 * 100) / 100
    for (const p of Object.values(state.plants)) {
      p.earned = Math.round((p.earned ?? 0) * 1000 * 100) / 100
    }

    // 2) 普通农田株位扩成 4×4 共 16 个单元位（旧 9 株位保留在原序号，空位补 null）
    for (const field of Object.values(state.fields)) {
      if (field.use !== 'crop') continue
      const slots = fieldSlotIds(field)
      if (!Array.isArray(field.plantIds) || field.plantIds.length !== FIELD_SLOTS) {
        field.plantIds = slots
        const first = slots.find((x): x is string => !!x)
        if (first) field.plantId = first
        else delete field.plantId
      }
    }
    state.economyVersion = 3
  }

  // 按新物种数值 + 当量重新计算表型（倒伏等也一并刷新）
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
      germplasm: Array.isArray(data.germplasm) ? data.germplasm : base.germplasm,
      plants: data.plants ?? base.plants,
      outbreak: { ...base.outbreak, ...(data.outbreak ?? {}) },
      fields: data.fields ?? base.fields,
      centers: data.centers?.length ? data.centers : base.centers,
      tutorial: { ...base.tutorial, ...(data.tutorial ?? {}) },
      dialogue: { ...base.dialogue, ...(data.dialogue ?? {}) },
      settings: { ...base.settings, ...(data.settings ?? {}) },
      seq: { ...base.seq, ...(data.seq ?? {}) },
    } as GameState
    // v0.22：旧「试验站」格并入实验室（保留等级，其余按新实验室初始化）
    for (const f of Object.values(merged.fields)) {
      const legacy = f as typeof f & { use: string; stationLevel?: number }
      const legacyUse: string = (f as { use: string }).use
      if (legacyUse === 'station') {
        const lv = Math.max(1, Math.min(4, Math.floor(legacy.stationLevel ?? 1)))
        f.use = 'lab'
        f.lab = newLabState()
        f.lab.level = lv as 1 | 2 | 3 | 4
        delete legacy.stationLevel
      }
      if (f.use === 'lab' && f.lab) {
        ensureSmallField(f.lab)
      }
    }
    if (data.economyVersion !== ECONOMY_VERSION) {
      migrateEconomy(merged, typeof data.economyVersion === 'number' ? data.economyVersion : 0)
    }
    // v0.29：新增引导步骤「收第一茬」（harvest-crop，排在 view-card 与 buy-neighbor 之间）
    // 旧档若已走到 buy-neighbor（旧版没有这一步），补记为已领奖，避免进度点错位/重复发奖
    if (merged.tutorial.mode === 'guided' && merged.tutorial.guideStep === 'buy-neighbor') {
      if (!merged.tutorial.guideRewarded.includes('harvest-crop')) {
        merged.tutorial.guideRewarded.push('harvest-crop')
      }
    }
    // 兼容旧档：修复前引导「种下狗尾草」自动快进的熟株会被自动收割，存档可能卡在「翻翻底细」且田里已空 → 退回上一步重种
    if (merged.tutorial.mode === 'guided' && merged.tutorial.guideStep === 'view-card') {
      const hasCrop = Object.values(merged.fields).some(
        (f) => f.use === 'crop' && f.plantIds?.some((id) => !!id),
      )
      if (!hasCrop) merged.tutorial.guideStep = 'plant-seed'
    }
    // 旧档卡在「收第一茬」但田里没有成熟株（比如熟株没了）→ 退回「种下狗尾草」重种一株（引导会快进到熟）
    if (merged.tutorial.mode === 'guided' && merged.tutorial.guideStep === 'harvest-crop') {
      const hasMature = Object.values(merged.plants).some(
        (p) => p && !p.inTrial && !p.inLabBed && p.stage === 'mature' && p.growth >= 1,
      )
      if (!hasMature) {
        merged.tutorial.guideStep = 'plant-seed'
        merged.tutorial.guideRewarded = merged.tutorial.guideRewarded.filter((id) => id !== 'harvest-crop')
      }
    }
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
