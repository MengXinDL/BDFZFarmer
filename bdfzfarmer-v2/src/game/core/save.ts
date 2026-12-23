/**
 * 存档（M1 简化版）：localStorage 持久化，file:// 与 http(s) 都可用。
 * 关键操作立即存；其余靠 store 的节流/周期保存。
 * M6 再按设计补 IndexedDB(web)/localStorage(file) 双通道与 .save 导出导入。
 */
import { createInitialState, type GameState } from './state'
import { STARTER_LOT_ID } from './lots'

export const SAVE_KEY = 'bdfzfarmer2.save.v2'

export function serialize(state: GameState): string {
  return JSON.stringify(state)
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

    return {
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
