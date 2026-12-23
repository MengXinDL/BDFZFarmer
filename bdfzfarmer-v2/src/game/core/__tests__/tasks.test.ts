import { describe, expect, it } from 'vitest'
import { createInitialState } from '../state'
import { taskProgress } from '../tasks'
import { plantFromLot, buildStation, advanceGame } from '../plants'
import { STARTER_LOT_ID } from '../lots'

function fresh() {
  const s = createInitialState(7)
  s.tutorial.introDone = true
  s.tutorial.mode = 'task'
  s.tutorial.tasks.T1 = 'active'
  s.money = 1000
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

  it('其它任务返回 null', () => {
    expect(taskProgress(fresh(), 'T2')).toBeNull()
  })
})
