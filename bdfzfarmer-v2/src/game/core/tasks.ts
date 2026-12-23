/**
 * 任务系统（M2 过渡版）：先落地 T1 的可结算进度。
 * T2~T7 依赖育种台/试验田/实验室，随后续里程碑接入。
 */
import type { GameState, TaskId } from './state'
import type { Reward } from '@/game/config/guide'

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
  T1: { knowledge: 200 },
}

export function stationCount(state: Pick<GameState, 'fields'>): number {
  return Object.values(state.fields).filter((f) => f.use === 'station').length
}

export function maturePlantCount(state: Pick<GameState, 'plants'>): number {
  return Object.values(state.plants).filter((p) => p.stage === 'mature').length
}

export function taskProgress(state: GameState, id: TaskId): TaskProgress | null {
  if (id !== 'T1') return null
  const stations = stationCount(state)
  const mature = maturePlantCount(state)
  const steps: TaskStep[] = [
    { label: '建 1 座试验站', done: stations >= 1, count: Math.min(1, stations), target: 1 },
    { label: '让 1 株作物长到成熟', done: mature >= 1, count: Math.min(1, mature), target: 1 },
  ]
  return { steps, ready: steps.every((s) => s.done) }
}
