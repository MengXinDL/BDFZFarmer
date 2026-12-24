import { describe, expect, it } from 'vitest'
import { createInitialState } from '../state'
import { taskProgress } from '../tasks'
import { plantFromLot, buildStation, advanceGame } from '../plants'
import { STARTER_LOT_ID } from '../lots'
import { buildTrial, plantInPlot, selfPlantLot } from '../breed'
import { computePlantPhenotype } from '../plants'

function fresh() {
  const s = createInitialState(7)
  s.tutorial.introDone = true
  s.tutorial.mode = 'task'
  s.tutorial.tasks.T1 = 'active'
  s.money = 10_000_000
  s.lots[STARTER_LOT_ID]!.count = 2
  return s
}

describe('任务进度 T1（建站 + 第一株成熟）', () => {
  it('初始未完成，两步都未勾选', () => {
    const p = taskProgress(fresh(), 'T1')!
    expect(p.ready).toBe(false)
    expect(p.steps.map((s) => s.done)).toEqual([false, false])
  })

  it('建试验站与作物成熟后 ready', () => {
    const s = fresh()
    expect(buildStation(s, 0, 0).ok).toBe(true)
    const r = plantFromLot(s, 0, 0, STARTER_LOT_ID)
    // 试验站占格，种植应失败；换一块空地测作物成熟
    expect(r.ok).toBe(false)
    s.fields['1,0'] = { ...s.fields['0,0']!, x: 1, y: 0, use: 'empty', stationLevel: undefined }
    expect(plantFromLot(s, 1, 0, STARTER_LOT_ID).ok).toBe(true)
    let p = taskProgress(s, 'T1')!
    expect(p.ready).toBe(false)
    advanceGame(s, s.gameDaySeconds * 30)
    p = taskProgress(s, 'T1')!
    expect(p.steps.map((x) => x.done)).toEqual([true, true])
    expect(p.ready).toBe(true)
  })

  it('T2：建试验田 → 小区播种 → 单株留种后可结算', () => {
    const s = fresh()
    expect(taskProgress(s, 'T2')!.ready).toBe(false)
    expect(buildTrial(s, 1, 0).ok).toBe(false) // 该格还没解锁

    s.fields['1,0'] = { ...s.fields['0,0']!, x: 1, y: 0, use: 'empty', stationLevel: undefined }
    // 试验田需紧邻实验室：把 (0,0) 当相邻实验室（仅占格判定）
    s.fields['0,0'] = { ...s.fields['0,0']!, use: 'lab' }
    expect(buildTrial(s, 1, 0).ok).toBe(true)
    let p = taskProgress(s, 'T2')!
    expect(p.steps.map((x) => x.done)).toEqual([true, false, false])

    const planted = plantInPlot(s, 1, 0, 0, STARTER_LOT_ID)
    expect(planted.ok).toBe(true)
    p = taskProgress(s, 'T2')!
    expect(p.steps.map((x) => x.done)).toEqual([true, true, false])
    expect(p.ready).toBe(false)

    const plant = s.plants[planted.plantIds![0]!]!
    plant.growth = 1
    plant.stage = 'mature'
    plant.phenotype = computePlantPhenotype(s, plant)
    expect(selfPlantLot(s, plant.id).ok).toBe(true)
    p = taskProgress(s, 'T2')!
    expect(p.steps.map((x) => x.done)).toEqual([true, true, true])
    expect(p.ready).toBe(true)
  })

  it('其它任务返回 null', () => {
    expect(taskProgress(fresh(), 'T3')).toBeNull()
  })
})
