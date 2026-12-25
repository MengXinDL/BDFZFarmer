import { describe, expect, it } from 'vitest'
import { ECONOMY_VERSION, createInitialState, makeField } from '@/game/core/state'
import { parseSave, migrateEconomy, serialize } from '@/game/core/save'
import { FIELD_SLOTS, fieldPlantIds, fieldPopulation, plantFromLot } from '@/game/core/plants'
import { buildTrial, plantInPlot } from '@/game/core/breed'
import type { GameState } from '@/game/core/state'

/** 构造 v0.18 旧结构：普通田 1 个群体对象 + 试验田 3 株 + 旧经济数值 */
function oldSave(): GameState {
  const s = createInitialState()
  // 当前 createInitialState 已是 v3；改回旧档：缺 economyVersion、旧价格
  s.economyVersion = undefined
  s.money = 100_000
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
  // 试验田：1 块已建 + 1 个小区（品系群体）
  s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
  // v0.21：试验田需紧邻实验室
  s.fields['2,0'] = makeField(s.worldSeed, 2, 0)
  s.fields['2,0']!.use = 'lab'
  expect(buildTrial(s, 1, 0).ok).toBe(true)
  const pr = plantInPlot(s, 1, 0, 0, 'lot-0')
  expect(pr.ok).toBe(true)
  for (const id of pr.plantIds ?? []) {
    const tp = s.plants[id]!
    tp.seedAccum = 9
  }
  // 旧档数值：旧钱 900、旧知识 900、旧种子 8 粒
  s.money = 900
  s.knowledge = 900
  return s
}

describe('旧存档迁移（v0.18 → v0.19 → v0.20）', () => {
  it('旧单株田拆成 9 株再扩成 16 单元位：9 株/9 万株当量；钱/知识 ÷9 再 ×1000、种子 ×9 不再膨胀', () => {
    const old = oldSave()
    const raw = JSON.stringify(old)
    const s = parseSave(raw)!
    expect(s.economyVersion).toBe(ECONOMY_VERSION)
    // 900 ÷9 = 100 → ×1000 = 100000
    expect(s.money).toBe(100_000)
    expect(s.knowledge).toBe(100_000)
    // 旧档种子：12 粒 → 普通田 1 粒 → 试验田小区 1 粒 = 余 10 粒；v19 ×9 = 90，v20 保持粒数
    expect(old.lots['lot-0']!.count).toBe(10)
    expect(s.lots['lot-0']!.count).toBe(90)
    expect(s.starterSeeds).toBe(90)
    const field = s.fields['0,0']!
    const ids = fieldPlantIds(field)
    expect(ids).toHaveLength(9)
    expect(field.plantIds).toHaveLength(FIELD_SLOTS) // 9 → 16 单元位，空位补 null
    expect(field.plantIds!.slice(9).every((x) => x === null)).toBe(true)
    expect(fieldPopulation(s, field)).toBe(90_000)
    // 原株保留在中心单元位 4，seedAccum ÷9（种子不变），earned ÷9 再 ×1000
    const center = s.plants[field.plantIds![4]!]!
    expect(center.seedAccum).toBeCloseTo(5, 6)
    expect(center.earned).toBeCloseTo(10_000, 6)
    // 克隆株个体差异独立
    const seeds = new Set(ids.map((id) => s.plants[id]!.individual.seed))
    expect(seeds.size).toBe(9)
    // 表型按新物种数值重算（单产 ×1000 档）
    const total = ids.reduce((a, id) => a + s.plants[id]!.phenotype.yieldPerSec, 0)
    expect(total).toBeGreaterThan(100)
    expect(total).toBeLessThan(2000)
    // 试验田不拆：小区为 1 个品系群体、seedAccum 只 ÷9 不 ×1000
    const tri = s.fields['1,0']!
    expect(tri.use).toBe('trial')
    const plotPlants = tri.trial!.plots[0]!.plantIds
    expect(plotPlants).toHaveLength(1)
    for (const id of plotPlants) expect(s.plants[id]!.seedAccum).toBeCloseTo(1, 6)
  })

  it('v0.19 存档（9 株位）→ v0.20：钱/知识/已产经费 ×1000，种子粒数与 seedAccum 不变，株位扩到 16', () => {
    const s = createInitialState()
    s.economyVersion = 2
    s.money = 123.45
    s.knowledge = 67.8
    s.lots['lot-0']!.count = 9
    s.starterSeeds = 9
    const r1 = plantFromLot(s, 0, 0, 'lot-0')
    const r2 = plantFromLot(s, 0, 0, 'lot-0')
    const p1 = s.plants[r1.plantId!]!
    const p2 = s.plants[r2.plantId!]!
    p1.earned = 7
    p1.seedAccum = 2.5
    p2.earned = 0.5
    // 模拟旧版 9 槽
    s.fields['0,0']!.plantIds = s.fields['0,0']!.plantIds!.slice(0, 9)
    const parsed = parseSave(JSON.stringify(s))!
    expect(parsed.economyVersion).toBe(ECONOMY_VERSION)
    expect(parsed.money).toBe(123_450)
    expect(parsed.knowledge).toBe(67_800)
    expect(parsed.lots['lot-0']!.count).toBe(7) // 9 - 2 粒，不再 ×9
    expect(parsed.starterSeeds).toBe(7)
    expect(parsed.plants[p1.id]!.earned).toBe(7000)
    expect(parsed.plants[p1.id]!.seedAccum).toBeCloseTo(2.5, 6)
    expect(parsed.plants[p2.id]!.earned).toBe(500)
    const field = parsed.fields['0,0']!
    expect(field.plantIds).toHaveLength(FIELD_SLOTS)
    expect(fieldPlantIds(field)).toHaveLength(2)
    expect(fieldPopulation(parsed, field)).toBe(20_000)
    // 表型已按新尺度重算（单产从 0.05 档升到 50 档）
    expect(parsed.plants[p1.id]!.phenotype.yieldPerSec).toBeGreaterThan(10)
  })

  it('迁移幂等：已带 economyVersion=3 的存档再次解析不再缩放', () => {
    const old = oldSave()
    const once = parseSave(JSON.stringify(old))!
    const twice = parseSave(serialize(once))!
    expect(twice.money).toBe(once.money)
    expect(twice.knowledge).toBe(once.knowledge)
    expect(twice.lots['lot-0']!.count).toBe(once.lots['lot-0']!.count)
    expect(fieldPlantIds(twice.fields['0,0']!)).toHaveLength(9)
    expect(twice.fields['0,0']!.plantIds).toHaveLength(FIELD_SLOTS)
    expect(twice.economyVersion).toBe(ECONOMY_VERSION)
    expect(typeof migrateEconomy).toBe('function')
  })

  it('旧档卡在「翻翻底细」但田里已空（修复前熟株被自动收割）→ 解析后退回「种下狗尾草」重种', () => {
    const s = createInitialState()
    s.economyVersion = ECONOMY_VERSION
    s.tutorial.mode = 'guided'
    s.tutorial.guideStep = 'view-card'
    s.tutorial.guideRewarded = ['pan', 'zoom', 'select-origin', 'plant-seed']
    // 田里空空（引导播种的熟株已被自动收割）
    s.fields['0,0']!.use = 'empty'
    delete s.fields['0,0']!.plantIds
    const back = parseSave(JSON.stringify(s))!
    expect(back.tutorial.mode).toBe('guided')
    expect(back.tutorial.guideStep).toBe('plant-seed')
    expect(back.tutorial.guideRewarded).toContain('plant-seed')

    // 田里还有作物（正常存档）则不回退
    const s2 = createInitialState()
    s2.economyVersion = ECONOMY_VERSION
    s2.tutorial.mode = 'guided'
    s2.tutorial.guideStep = 'view-card'
    plantFromLot(s2, 0, 0, 'lot-0')
    const keep = parseSave(JSON.stringify(s2))!
    expect(keep.tutorial.guideStep).toBe('view-card')
  })

  it('v0.29 旧档在引导「买岛」步（旧版无收割步骤）→ 补记 harvest-crop 已领；卡在「收第一茬」却没熟株 → 退回重种', () => {
    // 旧档：已走到 buy-neighbor，没有 harvest-crop 记录
    const s = createInitialState()
    s.economyVersion = ECONOMY_VERSION
    s.tutorial.mode = 'guided'
    s.tutorial.guideStep = 'buy-neighbor'
    s.tutorial.guideRewarded = ['pan', 'zoom', 'select-origin', 'plant-seed', 'view-card']
    const back = parseSave(JSON.stringify(s))!
    expect(back.tutorial.guideStep).toBe('buy-neighbor')
    expect(back.tutorial.guideRewarded).toContain('harvest-crop')

    // 卡在 harvest-crop 但田里没有成熟株（作物未熟/空）→ 退回 plant-seed 并清掉该步记录
    const s2 = createInitialState()
    s2.economyVersion = ECONOMY_VERSION
    s2.tutorial.mode = 'guided'
    s2.tutorial.guideStep = 'harvest-crop'
    s2.tutorial.guideRewarded = ['pan', 'zoom', 'select-origin', 'plant-seed', 'view-card']
    plantFromLot(s2, 0, 0, 'lot-0')
    const back2 = parseSave(JSON.stringify(s2))!
    expect(back2.tutorial.guideStep).toBe('plant-seed')
    expect(back2.tutorial.guideRewarded).not.toContain('harvest-crop')

    // 田里有成熟株（正常存档）则保持 harvest-crop
    const s3 = createInitialState()
    s3.economyVersion = ECONOMY_VERSION
    s3.tutorial.mode = 'guided'
    s3.tutorial.guideStep = 'harvest-crop'
    s3.tutorial.guideRewarded = ['pan', 'zoom', 'select-origin', 'plant-seed', 'view-card']
    const r3 = plantFromLot(s3, 0, 0, 'lot-0')
    const p3 = s3.plants[r3.plantId!]!
    p3.growth = 1
    p3.stage = 'mature'
    const keep = parseSave(JSON.stringify(s3))!
    expect(keep.tutorial.guideStep).toBe('harvest-crop')
  })
})
