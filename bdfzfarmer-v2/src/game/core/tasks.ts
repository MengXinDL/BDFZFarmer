/**
 * 任务系统（M3）：T1 建实验室与第一株成熟、T2 试验田与单株选择可结算；
 * T3~T7 依赖实验室/诱变/转基因/三系，随后续里程碑接入。
 */
import type { GameState, TaskId } from './state'
import type { Reward } from '@/game/config/guide'
import { trialCounts } from './breed'

export interface TaskStep {
  label: string
  done: boolean
  /** 可选进度计数，如 0/1 */
  count?: number
  target?: number
}

export interface TaskProgress {
  steps: TaskStep[]
  ready: boolean
}

/** 当前可结算任务的奖励（与任务面板文案保持一致） */
export const TASK_REWARDS: Partial<Record<TaskId, Reward>> = {
  // v0.20 全尺度 ×1000（v0.19 的 22 / 56）
  T1: { knowledge: 22000 },
  T2: { money: 56000 },
}

/** 任务链：完成一个后解锁下一个 */
export const NEXT_TASK: Partial<Record<TaskId, TaskId>> = {
  T1: 'T2',
  T2: 'T3',
  T3: 'T4',
  T4: 'T5',
  T5: 'T6',
  T6: 'T7',
}

export function labCount(state: Pick<GameState, 'fields'>): number {
  return Object.values(state.fields).filter((f) => f.use === 'lab').length
}

/** 成熟过的作物数：田里当前成熟的 + 已成熟自动收割过的累计 */
export function maturePlantCount(state: Pick<GameState, 'plants' | 'harvestCount'>): number {
  const live = Object.values(state.plants).filter((p) => p.stage === 'mature').length
  return live + (state.harvestCount ?? 0)
}

/** 从试验田单株留种（新批次 parents 指向试验田植株）的次数：主库批次 + 各试验田独立种子池批次 */
export function trialHarvestCount(state: Pick<GameState, 'lots' | 'plants' | 'fields'>): number {
  let n = 0
  for (const lot of Object.values(state.lots)) {
    if (lot.parents?.some((pid) => state.plants[pid]?.inTrial)) n += 1
  }
  for (const f of Object.values(state.fields)) {
    if (f.use !== 'trial' || !f.trial?.pool) continue
    for (const entry of f.trial.pool) {
      if (entry.parents?.some((pid) => state.plants[pid]?.inTrial)) n += 1
    }
  }
  return n
}

export function taskProgress(state: GameState, id: TaskId): TaskProgress | null {
  if (id === 'T1') {
    const labs = labCount(state)
    const mature = maturePlantCount(state)
    const steps: TaskStep[] = [
      { label: '建 1 座实验室', done: labs >= 1, count: Math.min(1, labs), target: 1 },
      { label: '让 1 株作物长到成熟', done: mature >= 1, count: Math.min(1, mature), target: 1 },
    ]
    return { steps, ready: steps.every((s) => s.done) }
  }
  if (id === 'T2') {
    const tc = trialCounts(state)
    const harvested = trialHarvestCount(state)
    const steps: TaskStep[] = [
      { label: '建 1 块试验田', done: tc.trials >= 1, count: Math.min(1, tc.trials), target: 1 },
      { label: '在试验田播下 1 个小区', done: tc.plantedPlots >= 1, count: Math.min(1, tc.plantedPlots), target: 1 },
      { label: '从试验田留种 1 次', done: harvested >= 1, count: Math.min(1, harvested), target: 1 },
    ]
    return { steps, ready: steps.every((s) => s.done) }
  }
  return null
}
