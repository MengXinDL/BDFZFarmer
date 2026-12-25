/**
 * 种质资源库：地表生态毁灭后，站里冷藏柜中仅存的几份野生种质。
 * 花 knowledge + money 引进（每个物种引进一次），产出 3 粒野生种子入主种子库。
 * 引进是小麦 / 水稻等驯化链的起点（设计文档 §6.9 / §6.10）。
 */
import type { GameState } from './state'
import type { SeedLot } from './types'
import { getSpecies } from '@/game/config/species'
import { makeGenotype } from './genetics'
import { calcPurity } from './purity'

export interface GermplasmEntry {
  speciesId: string
  /** 引进所需经费 */
  costMoney: number
  /** 引进所需知识 */
  costKnowledge: number
  /** 引进后入主种子库的野生种子粒数 */
  seeds: number
  /** 一句话说明它在驯化链里的位置 */
  role: string
}

export const GERMPLASM_SEEDS = 3

export const GERMPLASM_CATALOG: GermplasmEntry[] = [
  {
    speciesId: 'wildEinkorn',
    costMoney: 20000,
    costKnowledge: 6000,
    seeds: GERMPLASM_SEEDS,
    role: 'A 组起点：驯化成了一粒小麦，也能和山羊草远缘杂交合成二粒小麦。',
  },
  {
    speciesId: 'goatgrass',
    costMoney: 20000,
    costKnowledge: 6000,
    seeds: GERMPLASM_SEEDS,
    role: 'B 组供体：和野生一粒小麦杂交 → 幼胚拯救 → 加倍，得到 AABB 野生二粒。',
  },
  {
    speciesId: 'aegilopsTauschii',
    costMoney: 40000,
    costKnowledge: 10000,
    seeds: GERMPLASM_SEEDS,
    role: 'D 组供体：和二粒小麦（AABB）杂交加倍，补上普通小麦的最后一块拼图。',
  },
  {
    speciesId: 'wildRice',
    costMoney: 30000,
    costKnowledge: 8000,
    seeds: GERMPLASM_SEEDS,
    role: '喜温喜水：栽培稻的祖先，可向耐热长粒或耐寒短粒方向选育。',
  },
  {
    speciesId: 'weedyRice',
    costMoney: 24000,
    costKnowledge: 6000,
    seeds: GERMPLASM_SEEDS,
    role: '野生近缘分离系：落粒强、分蘖多，可用来导入抗逆基因。',
  },
]

export function getGermplasmEntry(speciesId: string): GermplasmEntry | undefined {
  return GERMPLASM_CATALOG.find((e) => e.speciesId === speciesId)
}

export function isIntroduced(state: Pick<GameState, 'germplasm'>, speciesId: string): boolean {
  return (state.germplasm ?? []).includes(speciesId)
}

export interface IntroduceResult {
  ok: boolean
  reason?: string
  lotId?: string
  seeds?: number
}

/** 构造一份野生种质种子批次（全野生等位、纯合、纯度高） */
export function makeWildLot(id: string, speciesId: string, count: number): SeedLot {
  const def = getSpecies(speciesId)
  const genotype = makeGenotype(def.genomes)
  return {
    id,
    speciesId,
    genotype,
    cytoplasm: 'N',
    transgenes: [],
    generation: 0,
    purity: calcPurity(genotype),
    origin: 'import',
    count,
    mode: 'store',
  }
}

/** 从种质资源库引进一份野生种质：扣知识 + 经费，种子入主种子库 */
export function introduceGermplasm(state: GameState, speciesId: string): IntroduceResult {
  const entry = getGermplasmEntry(speciesId)
  if (!entry) return { ok: false, reason: '种质资源库里没有这一份' }
  if (isIntroduced(state, speciesId)) {
    return { ok: false, reason: `${getSpecies(speciesId).name}已经引进过了` }
  }
  if (Math.floor(state.knowledge) < entry.costKnowledge) {
    return {
      ok: false,
      reason: `知识不够，引进${getSpecies(speciesId).name}需要 ${entry.costKnowledge} 知识（还差 ${entry.costKnowledge - Math.floor(state.knowledge)}）`,
    }
  }
  if (Math.floor(state.money) < entry.costMoney) {
    return {
      ok: false,
      reason: `经费不够，引进${getSpecies(speciesId).name}需要 ¥${entry.costMoney}（还差 ¥${entry.costMoney - Math.floor(state.money)}）`,
    }
  }
  state.knowledge -= entry.costKnowledge
  state.money -= entry.costMoney
  state.seq.lot += 1
  const lotId = `lot-${state.seq.lot}`
  state.lots[lotId] = makeWildLot(lotId, speciesId, entry.seeds)
  state.germplasm = [...(state.germplasm ?? []), speciesId]
  return { ok: true, lotId, seeds: entry.seeds }
}
