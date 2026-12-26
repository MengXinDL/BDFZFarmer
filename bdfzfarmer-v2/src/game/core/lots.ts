import type { SeedLot } from './types'
import { makeGenotype } from './genetics'
import { calcPurity } from './purity'

/** 初始野生狗尾草品系的固定批次 ID（M2 只有这一份品系） */
export const STARTER_LOT_ID = 'lot-0'

/**
 * 初始野生狗尾草品系（设计文档 §6.2/§6.9）：
 * 基因组 A 组、全野生等位、纯合 → 纯度 100%，落粒、小粒。
 */
export function makeWildFoxtailLot(): SeedLot {
  const genotype = makeGenotype(['A'])
  return {
    id: STARTER_LOT_ID,
    speciesId: 'foxtail',
    genotype,
    cytoplasm: 'N',
    transgenes: [],
    generation: 0,
    purity: calcPurity(genotype),
    origin: 'import',
    count: 0,
    mode: 'store',
  }
}
