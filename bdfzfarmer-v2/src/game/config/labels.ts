/**
 * 展示文案映射：纯度档位、生长阶段、批次来源。
 * 原先在 SeedPicker / BreedingPanel / TrialScene / TrialPanel / PlantCard / CellFolds 各写一份，统一从这里取。
 */
import type { PlantState } from '@/game/core/types'

/** 批次来源（完整说法，用于批次列表 / 母本信息） */
export const LOT_ORIGIN_LABELS: Record<string, string> = {
  self: '自交后代',
  cross: '杂交后代',
  backcross: '回交后代',
  dh: '单倍体加倍',
  mutagen: '诱变',
  transgenic: '转基因',
  fusion: '体细胞融合',
  clone: '组培无性系',
  import: '野生引种',
}

/** 批次来源（紧凑说法，用于试验田种子池行内） */
export const LOT_ORIGIN_SHORT: Record<string, string> = {
  self: '自交',
  cross: '杂交',
  backcross: '回交',
  dh: '加倍',
  mutagen: '诱变',
  transgenic: '转基因',
  fusion: '融合',
  clone: '组培',
  import: '引种',
}

export type PurityTone = 'is-pure' | 'is-near' | 'is-mix'

/** 纯度色档：满纯 / 近纯 / 杂合 */
export function purityTone(purity: number): PurityTone {
  return purity >= 100 ? 'is-pure' : purity >= 80 ? 'is-near' : 'is-mix'
}

/** 纯度文字档 */
export function purityLabel(purity: number): string {
  return purity >= 100 ? '纯系' : purity >= 80 ? '近纯' : '杂合/待纯化'
}

/** 生长阶段（完整说法） */
export function stageLabel(stage: PlantState['stage']): string {
  if (stage === 'mature') return '成熟'
  if (stage === 'seedling') return '苗期'
  if (stage === 'growing') return '生长期'
  return '枯死'
}

/** 生长阶段（单字，用于试验田小区牌子） */
export function stageLabelShort(stage: PlantState['stage']): string {
  if (stage === 'mature') return '熟'
  if (stage === 'dead') return '枯'
  if (stage === 'seedling') return '苗'
  return '长'
}
