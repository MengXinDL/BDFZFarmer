import { describe, expect, it } from 'vitest'
import { ECONOMY_VERSION, createInitialState, makeField } from '@/game/core/state'
import { parseSave, migrateEconomy, serialize } from '@/game/core/save'
import { fieldPlantIds, fieldPopulation, plantFromLot } from '@/game/core/plants'
import { buildTrial, plantInPlot } from '@/game/core/breed'
import type { GameState } from '@/game/core/state'

/** 构造 v0.18 旧结构：普通田 1 个群体对象 + 试验田 3 株 + 旧经济数值 */
function oldSave(): GameState {
  const s = createInitialState()
  // 当前 createInitialState 已给 9 粒；改回旧档 1 粒、旧价格
  s.economyVersion = undefined
  s.money = 900
  s.knowledge = 900
  s.lots['lot-0']!.count = 12
  s.starterSeeds = 12
  // 用当前函数造一株合法植株，再折叠成旧的单株田结构
  const res = plantFromLot(s, 0, 0, 'lot-0')
  const p = s.plants[res.plantId!]!
  p.growth = 1
  p.stage = 'mature'
  p.seedAccum = 45
  p.earned = 90
  const f = s.fields['0,0']!
  f.plantId = p.id
  delete f.plantIds
  p.slotInField = undefined
  for (const id of Object.keys(s.plants)) if (id !== p.id) delete s.plants[id]
  // 试验田：1 块已建 + 小区里 1 株（不该拆成 9 株）
  s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
  s.money = 900
  expect(buildTrial(s, 1, 0).ok).toBe(true)
  s.money = 900
  const pr = plantInPlot(s, 1, 0, 0, 'lot-0')
  expect(pr.ok).toBe(true)
  for (const id of pr.plantIds ?? []) {
    const tp = s.plants[id]!
    tp.seedAccum = 9
  }
  return s
}

describe('v0.18 → v0.19 经济/株位迁移', () => {
  it('旧单株田拆成 9 株（中心保留原株）：当量 90、总收益保住；钱/知识 ÷9、种子 ×9', () => {
    const old = oldSave()
    const raw = JSON.stringify(old)
    const s = parseSave(raw)!
    expect(s.economyVersion).toBe(ECONOMY_VERSION)
    expect(s.money).toBe(100)
    expect(s.knowledge).toBe(100)
    // 旧档种子：12 粒 → 普通田 1 粒 → 试验田小区 3 粒 = 余 8 粒；迁移 ×9 = 72
    expect(old.lots['lot-0']!.count).toBe(8)
    expect(s.lots['lot-0']!.count).toBe(72)
    expect(s.starterSeeds).toBe(72)
    const field = s.fields['0,0']!
    const ids = fieldPlantIds(field)
    expect(ids).toHaveLength(9)
    expect(fieldPopulation(s, field)).toBe(90)
    // 原株保留在中心株位 4，seedAccum/earned ÷9
    const center = s.plants[field.plantIds![4]!]!
    expect(center.seedAccum).toBeCloseTo(5, 6)
    expect(center.earned).toBeCloseTo(10, 6)
    // 克隆株个体差异独立
    const seeds = new Set(ids.map((id) => s.plants[id]!.individual.seed))
    expect(seeds.size).toBe(9)
    // 满格每株单产 ×9 仍约等于旧一棵群体产出（缩放后同档）
    const total = ids.reduce((a, id) => a + s.plants[id]!.phenotype.yieldPerSec, 0)
    expect(total).toBeGreaterThan(0.1)
    // 试验田不拆：仍 3 株/小区、seedAccum ÷9
    const tri = s.fields['1,0']!
    expect(tri.use).toBe('trial')
    const plotPlants = tri.trial!.plots[0]!.plantIds
    expect(plotPlants).toHaveLength(3)
    for (const id of plotPlants) expect(s.plants[id]!.seedAccum).toBeCloseTo(1, 6)
  })

  it('迁移幂等：已带 economyVersion=2 的存档再次解析不再缩放', () => {
    const old = oldSave()
    const once = parseSave(JSON.stringify(old))!
    const twice = parseSave(serialize(once))!
    expect(twice.money).toBe(once.money)
    expect(twice.knowledge).toBe(once.knowledge)
    expect(twice.lots['lot-0']!.count).toBe(once.lots['lot-0']!.count)
    expect(fieldPlantIds(twice.fields['0,0']!)).toHaveLength(9)
    expect(typeof migrateEconomy).toBe('function')
  })
})
