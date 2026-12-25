import { describe, expect, it } from 'vitest'
import { createInitialState, grantReward, makeField } from '@/game/core/state'
import {
  FIELD_SLOT_LAYOUT,
  FIELD_SLOTS,
  FIELD_LODGING_MAX_RISK,
  FIELD_LODGING_SAFE_UNITS,
  FIELD_LODGING_YIELD_FACTOR,
  FIELD_LODGING_SEED_FACTOR,
  advanceGame,
  computePlantPhenotype,
  fastForwardPlant,
  harvestField,
  fieldDensityFactor,
  fieldDiversityFactor,
  fieldLodgingRisk,
  fieldSowingLabel,
  fieldPlantIds,
  fieldPopulation,
  fieldPressureAt,
  fieldSlotIds,
  harvestGrainValue,
  harvestOrdinaryPlant,
  harvestSeedYield,
  outbreakPressureAt,
  plantFromLot,
  plantsPerUnitOf,
  remainingGrowthDays,
  removePlantFromField,
  seedPotency,
  seedSellPrice,
  sellLotSeeds,
  setFieldAutoSow,
  setFieldSeedRetention,
} from '@/game/core/plants'
import {
  LAB_BUILD_COST,
  buildLab,
  upgradeLab,
  labKnowledgePerSec,
  labUpgradeCost,
} from '@/game/core/lab'
import { makeGenotype } from '@/game/core/genetics'
import { calcPurity } from '@/game/core/purity'
import { fastForwardCost } from '@/game/core/time'

function fresh(seeds = 3) {
  const s = createInitialState()
  // 正常游玩态（引导结束后），并打开「自动收割」以验证原有的成熟自动结算路径
  s.tutorial.mode = 'task'
  s.settings.autoHarvest = true
  s.starterSeeds = seeds
  s.lots['lot-0']!.count = seeds
  return s
}

describe('M2 种子批次与种植', () => {
  it('初始种子库有 1 份野生狗尾草纯合品系（16 粒）；一粒种子 1 单元，同格最多 16 单元', () => {
    const s = fresh(20)
    const lot = s.lots['lot-0']!
    expect(lot.speciesId).toBe('foxtail')
    expect(lot.purity).toBe(100)
    expect(lot.count).toBe(20)

    const res = plantFromLot(s, 0, 0, 'lot-0')
    expect(res.ok).toBe(true)
    expect(lot.count).toBe(19)
    expect(s.starterSeeds).toBe(19)
    const field = s.fields['0,0']!
    expect(field.use).toBe('crop')
    expect(field.plantId).toBe(res.plantId)
    expect(fieldPlantIds(field)).toHaveLength(1)
    expect(fieldSlotIds(field)).toHaveLength(FIELD_SLOTS)
    const plant = s.plants[res.plantId!]!
    expect(plant.growth).toBe(0)
    expect(plant.stage).toBe('seedling')
    expect(plant.purity).toBe(100)
    expect(plant.phenotype.purity).toBe(100)
    expect(plant.slotInField).toBe(0)

    // 同一格可继续播到 16 单元（每粒 1 单元 = 1 万株麦子，各自独立对象）
    for (let i = 0; i < 15; i++) expect(plantFromLot(s, 0, 0, 'lot-0').ok).toBe(true)
    expect(fieldPlantIds(field)).toHaveLength(FIELD_SLOTS)
    expect(new Set(fieldPlantIds(field)).size).toBe(FIELD_SLOTS)
    expect(lot.count).toBe(4)
    // 第 17 单元：16 个单元位已满（16 万株/亩）
    const full = plantFromLot(s, 0, 0, 'lot-0')
    expect(full.ok).toBe(false)
    expect(full.reason).toContain('满')
    expect(lot.count).toBe(4)
    // 种子用完不能种
    s.lots['lot-0']!.count = 0
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    expect(plantFromLot(s, 1, 0, 'lot-0').ok).toBe(false)
  })

  it('单株可铲除并回收株位；全铲后恢复空地', () => {
    const s = fresh(9)
    for (let i = 0; i < 3; i++) plantFromLot(s, 0, 0, 'lot-0')
    const field = s.fields['0,0']!
    const ids = fieldPlantIds(field)
    expect(ids).toHaveLength(3)
    expect(removePlantFromField(s, 0, 0, ids[1])).toBe(true)
    expect(fieldPlantIds(field)).toEqual([ids[0], ids[2]])
    expect(fieldSlotIds(field)[1]).toBeNull()
    // 新播会补到空出来的 1 号株位
    const r2 = plantFromLot(s, 0, 0, 'lot-0')
    expect(r2.ok).toBe(true)
    expect(s.plants[r2.plantId!]!.slotInField).toBe(1)
    // 整格铲除
    expect(removePlantFromField(s, 0, 0)).toBe(true)
    expect(field.use).toBe('empty')
    expect(fieldPlantIds(field)).toHaveLength(0)
  })

  it('普通农田按群体平均：同批同格/跨格的单元无个体差异（只体现品系）', () => {
    const s = fresh(5)
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const a = plantFromLot(s, 0, 0, 'lot-0')
    const b = plantFromLot(s, 1, 0, 'lot-0')
    expect(a.ok && b.ok).toBe(true)
    const pa = s.plants[a.plantId!]!
    const pb = s.plants[b.plantId!]!
    expect(pa.individual.seed).toBe(pb.individual.seed)
    expect(pa.phenotype.height).toBeCloseTo(pb.phenotype.height, 6)
    expect(pa.purity).toBe(100)
    expect(pb.purity).toBe(100)
    expect(pa.phenotype.yieldPerSec).toBeGreaterThan(0)
    expect(pa.phenotype.envFactor.combined).toBeGreaterThan(0.2)
  })

  it('生长推进：进度/阶段前进；成熟时一次性收割卖粮（不再按秒给钱）', () => {
    const s = fresh(1)
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    const pheno = plant.phenotype
    expect(pheno.envFactor.combined).toBeGreaterThan(0.2)

    advanceGame(s, 60)
    expect(plant.growth).toBeGreaterThan(0)
    // 生长期间不再持续给钱
    expect(s.money).toBe(0)
    expect(s.harvestCount ?? 0).toBe(0)

    // 推进到成熟：普通农田成熟即自动收割（默认留种率 0 → 全卖粮，田空出）
    const needDays = remainingGrowthDays(plant) + 0.5
    advanceGame(s, needDays * s.gameDaySeconds)
    expect(s.plants[plant.id]).toBeUndefined()
    expect(s.money).toBeGreaterThan(0)
    expect(s.harvestCount).toBe(1)
    expect(s.fields['0,0']!.use).toBe('empty')
  })

  it('引导期成熟株留在田里不自动收割（留给「翻翻底细」点单株卡），引导结束后照常收割', () => {
    const s = createInitialState()
    expect(s.tutorial.mode).toBe('guided')
    s.starterSeeds = 1
    s.lots['lot-0']!.count = 1
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    // 模拟引导播种时的自动快进：直接成熟
    plant.growth = 1
    plant.stage = 'mature'
    plant.phenotype = computePlantPhenotype(s, plant)

    const t1 = advanceGame(s, 600)
    expect(t1.harvested).toBe(0)
    expect(s.plants[res.plantId!]).toBeDefined()
    expect(fieldPlantIds(s.fields['0,0']!)).toEqual([res.plantId])
    expect(s.money).toBe(0)

    // 引导结束进入正常游玩，默认自动收割仍是关 → 熟株仍留在田里
    s.tutorial.mode = 'task'
    expect(advanceGame(s, 1).harvested).toBe(0)
    expect(s.plants[res.plantId!]).toBeDefined()
    expect(s.money).toBe(0)

    // 打开自动收割后，下一次推进即自动收割卖粮
    s.settings.autoHarvest = true
    const t2 = advanceGame(s, 1)
    expect(t2.harvested).toBe(1)
    expect(s.plants[res.plantId!]).toBeUndefined()
    expect(s.money).toBeGreaterThan(0)
  })

  it('自动收割默认关：成熟后留在田里不自动收，手动 harvestField 一次收掉卖粮（未熟/非农田不可收）', () => {
    const s = createInitialState()
    s.tutorial.mode = 'task'
    expect(s.settings.autoHarvest).toBe(false)
    s.starterSeeds = 1
    s.lots['lot-0']!.count = 1
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!

    // 未熟不可收
    const early = harvestField(s, 0, 0)
    expect(early.ok).toBe(false)
    expect(early.harvested).toBe(0)

    // 推进到成熟：不自动收，熟株与田都在
    advanceGame(s, (remainingGrowthDays(plant) + 1) * s.gameDaySeconds)
    expect(plant.stage).toBe('mature')
    expect(s.plants[plant.id]).toBeDefined()
    expect(s.money).toBe(0)
    expect(s.harvestCount ?? 0).toBe(0)

    // 手动收割：卖粮入账、熟株移除、累计收割次数 +1
    const expectSale = harvestGrainValue(plant, s.gameDaySeconds)
    const got = harvestField(s, 0, 0)
    expect(got.ok).toBe(true)
    expect(got.harvested).toBe(1)
    expect(got.soldMoney).toBeCloseTo(expectSale, 6)
    expect(got.seedsRetained).toBe(0)
    expect(s.money).toBeCloseTo(expectSale, 6)
    expect(s.harvestCount).toBe(1)
    expect(s.plants[plant.id]).toBeUndefined()
    expect(s.fields['0,0']!.use).toBe('empty')

    // 再收空的：失败
    expect(harvestField(s, 0, 0).ok).toBe(false)
    // 非农田/不存在格子：失败
    expect(harvestField(s, 9, 9).ok).toBe(false)
  })

  it('自动收割关时快进只催熟不自动卖粮，熟株留田等「收割」', () => {
    const s = createInitialState()
    s.tutorial.mode = 'task'
    s.money = 100_000
    s.settings.autoHarvest = false
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    const ff = fastForwardPlant(s, plant.id)
    expect(ff.ok).toBe(true)
    expect(ff.gain).toBe(0)
    expect(plant.stage).toBe('mature')
    expect(s.plants[plant.id]).toBeDefined()
    expect(s.fields['0,0']!.use).toBe('crop')

    const got = harvestField(s, 0, 0)
    expect(got.ok).toBe(true)
    expect(got.harvested).toBe(1)
    expect(got.soldMoney).toBeGreaterThan(0)
  })

  it('普通农田留种率：成熟收割按比例卖粮/留种；默认自动播种下一季；默认 0 全卖', () => {
    // 基准：留种率 0（全卖粮，不留种，田空出）
    const base = fresh(5)
    const rb = plantFromLot(base, 0, 0, 'lot-0')
    const pb = base.plants[rb.plantId!]!
    pb.growth = 1
    pb.stage = 'mature'
    pb.phenotype = computePlantPhenotype(base, pb)
    const expectSale = harvestGrainValue(pb, base.gameDaySeconds)
    expect(base.fields['0,0']!.seedRetention ?? 0).toBe(0)
    const r0 = harvestOrdinaryPlant(base, pb.id)!
    expect(r0.soldMoney).toBeCloseTo(expectSale, 6)
    expect(base.money).toBeCloseTo(expectSale, 6)
    expect(r0.seedsRetained).toBe(0)
    expect(r0.lotIds).toEqual([])
    expect(base.fields['0,0']!.use).toBe('empty')
    expect(Object.keys(base.lots)).toHaveLength(1)

    // 空地/试验田不可设置
    expect(setFieldSeedRetention(base, 1, 0, 0.5).ok).toBe(false)

    // 留种率 50%：卖粮减半，留种默认自动播回本格续下一季
    const s = fresh(5)
    const r = plantFromLot(s, 0, 0, 'lot-0')
    const p = s.plants[r.plantId!]!
    p.growth = 1
    p.stage = 'mature'
    p.phenotype = computePlantPhenotype(s, p)
    const grainValue = harvestGrainValue(p, s.gameDaySeconds)
    const totalSeeds = harvestSeedYield(p, s.gameDaySeconds)
    expect(totalSeeds).toBeGreaterThan(1)
    const expectRetained = Math.max(1, Math.round(totalSeeds * 0.5))
    const res = setFieldSeedRetention(s, 0, 0, 0.5)
    expect(res.ok).toBe(true)
    expect(s.fields['0,0']!.seedRetention).toBe(0.5)
    expect(s.fields['0,0']!.autoSow).toBeUndefined() // 缺省即自动播种
    const hr = harvestOrdinaryPlant(s, p.id)!
    expect(hr.soldMoney).toBeCloseTo(grainValue * 0.5, 6)
    expect(s.money).toBeCloseTo(grainValue * 0.5, 6)
    expect(hr.seedsRetained).toBe(expectRetained)
    expect(hr.autoSown).toBe(1)
    // 自动播种：同格出现下一代 1 株
    const nextIds = fieldPlantIds(s.fields['0,0']!)
    expect(nextIds).toHaveLength(1)
    const np = s.plants[nextIds[0]!]!
    expect(np.generation).toBe(p.generation + 1)
    expect(np.stage).toBe('seedling')
    // 留种批次入主库：自动播掉 1 粒，剩余 retained-1 粒
    const newLots = Object.values(s.lots).filter((l) => l.id !== 'lot-0')
    expect(newLots).toHaveLength(1)
    expect(newLots[0]!.origin).toBe('self')
    expect(newLots[0]!.count).toBe(expectRetained - 1)
    expect(newLots[0]!.parents).toEqual([p.id, p.id])
    expect(np.lotId).toBe(newLots[0]!.id)

    // 上限夹紧到 100%：全留种不卖钱；关闭自动播种则留种全入种子库、田空出
    const s2 = fresh(5)
    const r2 = plantFromLot(s2, 0, 0, 'lot-0')
    const p2 = s2.plants[r2.plantId!]!
    p2.growth = 1
    p2.stage = 'mature'
    p2.phenotype = computePlantPhenotype(s2, p2)
    const total2 = harvestSeedYield(p2, s2.gameDaySeconds)
    expect(setFieldSeedRetention(s2, 0, 0, 99).retention).toBe(1)
    expect(setFieldAutoSow(s2, 0, 0, false).ok).toBe(true)
    const hr2 = harvestOrdinaryPlant(s2, p2.id)!
    expect(s2.money).toBe(0)
    expect(hr2.autoSown).toBe(0)
    expect(s2.fields['0,0']!.use).toBe('empty')
    const lots2 = Object.values(s2.lots).filter((l) => l.id !== 'lot-0')
    expect(lots2.reduce((acc, l) => acc + l.count, 0)).toBe(total2)
  })

  it('留种随机串粉：同田多个品系未去雄会杂交（杂合度/优势高）；同品系自交纯合化掉优势', () => {
    // 同田两个不同纯合品系：目标株成熟时另一品系还活着 → 随机串粉
    const s = fresh(10)
    const altGenotype = makeGenotype(['A'], { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
    s.lots['lot-alt'] = {
      ...s.lots['lot-0']!,
      id: 'lot-alt',
      genotype: altGenotype,
      purity: 100,
      count: 5,
    }
    const a = plantFromLot(s, 0, 0, 'lot-0')
    const b = plantFromLot(s, 0, 0, 'lot-alt')
    expect(a.ok && b.ok).toBe(true)
    const pa = s.plants[a.plantId!]!
    const pbb = s.plants[b.plantId!]!
    setFieldSeedRetention(s, 0, 0, 1)
    setFieldAutoSow(s, 0, 0, false)
    // 只让 a 接近成熟，b 仍是幼苗（留在田里当花粉供体）
    pa.growth = 0.9995
    pbb.growth = 0
    advanceGame(s, 60)
    expect(s.plants[pa.id]).toBeUndefined() // 已收割
    const crossLots = Object.values(s.lots).filter((l) => l.id !== 'lot-0' && l.id !== 'lot-alt')
    expect(crossLots.length).toBeGreaterThanOrEqual(1)
    const crossed = crossLots[0]!
    expect(crossed.origin).toBe('cross')
    expect(crossed.parents?.[0]).toBe(pa.id)
    expect(crossed.parents?.[1]).toBe(pbb.id)
    expect(crossed.purity).toBeLessThan(100)
    expect(crossed.generation).toBe(pa.generation + 1)

    // 同品系（单株自交）：杂合 F1 后代纯度上升 → 杂合度下降 → 杂种优势/产量下降
    const s2 = fresh(10)
    const f1Genotype = makeGenotype(['A'], { GL: [1, 0], COLOR: [1, 0], SH: [1, 0] })
    s2.lots['lot-f1'] = {
      ...s2.lots['lot-0']!,
      id: 'lot-f1',
      genotype: f1Genotype,
      purity: 0,
      count: 5,
    }
    const r = plantFromLot(s2, 0, 0, 'lot-f1')
    const p = s2.plants[r.plantId!]!
    const parentPurity = p.purity
    const parentHeterosis = p.phenotype.heterosisPct
    expect(parentPurity).toBeLessThan(100)
    expect(parentHeterosis).toBeGreaterThan(0)
    setFieldSeedRetention(s2, 0, 0, 1) // 默认自动播种
    advanceGame(s2, (remainingGrowthDays(p) + 0.5) * s2.gameDaySeconds)
    const nextIds = fieldPlantIds(s2.fields['0,0']!)
    expect(nextIds).toHaveLength(1)
    const np = s2.plants[nextIds[0]!]!
    expect(np.generation).toBe(p.generation + 1)
    expect(np.purity).toBeGreaterThan(parentPurity)
    expect(np.phenotype.heterosisPct).toBeLessThan(parentHeterosis)
  })

  it('种子可售卖：按纯度单价卖部分/整批；卖完不能再卖', () => {
    const s = fresh(10)
    const price = seedSellPrice(s.lots['lot-0']!)
    expect(price).toBeGreaterThan(0)
    const m0 = s.money
    const r1 = sellLotSeeds(s, 'lot-0', 4)
    expect(r1.ok).toBe(true)
    expect(r1.seeds).toBe(4)
    expect(r1.money).toBe(price * 4)
    expect(s.lots['lot-0']!.count).toBe(6)
    expect(s.money).toBe(m0 + price * 4)
    // 全卖
    const r2 = sellLotSeeds(s, 'lot-0')
    expect(r2.ok).toBe(true)
    expect(r2.seeds).toBe(6)
    expect(s.lots['lot-0']!.count).toBe(0)
    expect(s.money).toBe(m0 + price * 10)
    // 卖空后再卖失败
    expect(sellLotSeeds(s, 'lot-0', 1).ok).toBe(false)
    expect(sellLotSeeds(s, 'no-such').ok).toBe(false)
  })

  it('铲除作物清空格子', () => {
    const s = fresh(1)
    const res = plantFromLot(s, 0, 0, 'lot-0')
    expect(removePlantFromField(s, 0, 0)).toBe(true)
    expect(s.plants[res.plantId!]).toBeUndefined()
    expect(s.fields['0,0']!.use).toBe('empty')
    expect(s.fields['0,0']!.plantId).toBeUndefined()
  })
})

describe('M2 实验室知识产出（原试验站并入）', () => {
  it('建实验室扣费、按等级产知识、升级扣费提产', () => {
    const s = fresh(0)
    s.money = 100_000
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const res = buildLab(s, 1, 0)
    expect(res.ok).toBe(true)
    expect(s.money).toBe(100_000 - LAB_BUILD_COST)
    expect(s.fields['1,0']!.use).toBe('lab')
    expect(s.fields['1,0']!.lab!.level).toBe(1)

    advanceGame(s, 10)
    expect(s.knowledge).toBeCloseTo(labKnowledgePerSec(1) * 10, 4)

    const cost = labUpgradeCost(1)
    const before = s.money
    const up = upgradeLab(s, 1, 0)
    expect(up.ok).toBe(true)
    expect(s.money).toBe(before - cost)
    expect(s.fields['1,0']!.lab!.level).toBe(2)
    expect(labKnowledgePerSec(2)).toBeGreaterThan(labKnowledgePerSec(1))

    // 钱不够
    s.money = 0
    expect(upgradeLab(s, 1, 0).ok).toBe(false)
    // 已种作物的格子不能建实验室
    expect(buildLab(s, 0, 0).ok).toBe(false)
  })

  it('Lv1 知识产出按新尺度克制（1 游戏日约 5300 知识），离线结算不产知识但照常长株收割卖粮', () => {
    const s = fresh(1)
    // 1 游戏日 = 600s，Lv1 产出约 5333 知识
    expect(labKnowledgePerSec(1) * s.gameDaySeconds).toBeLessThan(6000)
    expect(labKnowledgePerSec(1) * s.gameDaySeconds).toBeGreaterThan(4000)
    expect(labKnowledgePerSec(1)).toBeCloseTo(80 / 9, 6)

    s.money = 100_000
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    buildLab(s, 1, 0)
    plantFromLot(s, 0, 0, 'lot-0')

    // 离线 4 小时：作物照常成熟收割卖粮，但知识不涨
    const k0 = s.knowledge
    const m0 = s.money
    const summary = advanceGame(s, 4 * 3600, { offline: true })
    expect(s.knowledge).toBe(k0)
    expect(summary.knowledgeGained).toBe(0)
    expect(summary.harvested).toBeGreaterThanOrEqual(1)
    expect(summary.moneyGained).toBeGreaterThan(0)
    expect(s.money).toBeGreaterThan(m0)
    expect(s.fields['0,0']!.use).toBe('empty')

    // 在线对照：同样时长知识会累积
    advanceGame(s, 60)
    expect(s.knowledge).toBeGreaterThan(k0)
  })
})

describe('M2 快进与病虫害事件', () => {
  it('快进按剩余天数收费、可优先用快进券；普通农田快进到成熟即自动收割', () => {
    const s = fresh(2)
    s.money = 100_000
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    const days = remainingGrowthDays(plant)
    expect(days).toBeGreaterThan(0)
    const expectCost = fastForwardCost(days)

    const ff = fastForwardPlant(s, plant.id)
    expect(ff.ok).toBe(true)
    expect(ff.cost).toBe(expectCost)
    expect(ff.usedTicket).toBe(false)
    expect(ff.gain).toBeGreaterThan(0)
    // 普通农田成熟即收割离场（默认留种率 0 → 全卖粮）
    expect(s.plants[plant.id]).toBeUndefined()
    expect(s.fields['0,0']!.use).toBe('empty')
    // 已收割（找不到这株）不能再快进
    expect(fastForwardPlant(s, plant.id).ok).toBe(false)

    // 用券优先
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const res2 = plantFromLot(s, 1, 0, 'lot-0')
    const p2 = s.plants[res2.plantId!]!
    s.fastForwardTickets = 1
    const moneyBefore = s.money
    const ff2 = fastForwardPlant(s, p2.id)
    expect(ff2.ok).toBe(true)
    expect(ff2.usedTicket).toBe(true)
    expect(s.fastForwardTickets).toBe(0)
    expect(s.plants[p2.id]).toBeUndefined()
    expect(ff2.gain).toBeGreaterThan(0)
    expect(s.money).toBeGreaterThanOrEqual(moneyBefore)
  })

  it('没有钱也没有券时快进失败', () => {
    const s = fresh(1)
    s.money = 0
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    const ff = fastForwardPlant(s, plant.id)
    expect(ff.ok).toBe(false)
    expect(plant.stage).toBe('seedling')
  })

  it('跨日会确定性触发虫害/病害事件，并影响植株表型与叶片外观', () => {
    const s = fresh(2)
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const r = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[r.plantId!]!
    let sawEvent = false
    for (let day = 0; day < 80 && !sawEvent; day++) {
      const sum = advanceGame(s, s.gameDaySeconds)
      if (sum.events.length > 0) {
        sawEvent = true
        const ev = sum.events[0]!
        expect(ev.pressure).toBeGreaterThan(0)
        if (ev.kind === 'pest') {
          expect(plant.phenotype.pestDamage).toBeGreaterThan(0)
          expect(plant.phenotype.appearance.leafHealth).toBeLessThan(1)
        } else {
          expect(plant.phenotype.diseaseDamage).toBeGreaterThan(0)
          expect(plant.phenotype.appearance.leafLesions).toBeGreaterThan(0)
        }
      }
    }
    expect(sawEvent).toBe(true)
  })
})

describe('普通农田株位、当量与病虫害扩散（v0.20：16 单元/亩）', () => {
  it('4×4 共 16 个单元；物种当量 10000 株/单元（满格 16 万株 = 一亩）', () => {
    expect(FIELD_SLOTS).toBe(16)
    expect(plantsPerUnitOf('foxtail')).toBe(10000)
    expect(plantsPerUnitOf('breadWheat')).toBe(10000)
    expect(FIELD_SLOT_LAYOUT).toHaveLength(16)
    // 单元位互不重叠且分布在格内
    const set = new Set(FIELD_SLOT_LAYOUT.map((h) => `${h.ox.toFixed(2)},${h.oz.toFixed(2)}`))
    expect(set.size).toBe(16)
    expect(FIELD_SLOT_LAYOUT.every((h) => Math.abs(h.ox) < 0.45 && Math.abs(h.oz) < 0.45)).toBe(true)
    // 满格 16 单元当量 = 16 万株；单产按当量缩放后满格合计 ≈ v0.19 ×1000
    const s = fresh(16)
    for (let i = 0; i < 16; i++) plantFromLot(s, 0, 0, 'lot-0')
    const f = s.fields['0,0']!
    expect(fieldPopulation(s, f)).toBe(160000)
    expect(fieldPlantIds(f)).toHaveLength(16)
    const total = fieldPlantIds(f).reduce((a, id) => a + s.plants[id]!.phenotype.yieldPerSec, 0)
    expect(total).toBeGreaterThan(100)
    expect(total).toBeLessThan(2000)
    expect(fieldSowingLabel(s, f)).toContain('密植')
    expect(fieldSowingLabel(s, f)).toContain('单作品系')
  })

  it('病虫害从爆发原点向四邻地块逐格衰减（扩散），并按本格压力影响表型', () => {
    const s = fresh(3)
    s.fields['0,0'] = makeField(s.worldSeed, 0, 0)
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    s.fields['3,0'] = makeField(s.worldSeed, 3, 0)
    const a = s.plants[plantFromLot(s, 0, 0, 'lot-0').plantId!]!
    const b = s.plants[plantFromLot(s, 1, 0, 'lot-0').plantId!]!
    const far = s.plants[plantFromLot(s, 3, 0, 'lot-0').plantId!]!
    // 无爆发时压力 0
    expect(outbreakPressureAt(s, 0, 0, 'pest')).toBe(0)
    // 原点在 (0,0)，压力 1：原地 1、邻格 0.6、3 格远 0.16
    s.outbreak.pest = { startedDay: s.gameTimeDays, untilDay: s.gameTimeDays + 1, pressure: 1, ox: 0, oy: 0 }
    expect(outbreakPressureAt(s, 0, 0, 'pest')).toBeCloseTo(1, 6)
    expect(outbreakPressureAt(s, 1, 0, 'pest')).toBeCloseTo(0.6, 6)
    expect(outbreakPressureAt(s, 3, 0, 'pest')).toBeCloseTo(0.16, 6)
    expect(outbreakPressureAt(s, 0, 0, 'disease')).toBe(0)
    // 表型按本格压力算：原地虫害损失 > 邻格 > 远格
    a.phenotype = computePlantPhenotype(s, a)
    b.phenotype = computePlantPhenotype(s, b)
    far.phenotype = computePlantPhenotype(s, far)
    expect(a.phenotype.pestDamage).toBeGreaterThan(b.phenotype.pestDamage)
    expect(b.phenotype.pestDamage).toBeGreaterThan(far.phenotype.pestDamage)
    expect(a.phenotype.pestDamage).toBeGreaterThan(0)
    // 旧存档（缺省 origin）回退全图同压
    delete s.outbreak.pest.ox
    delete s.outbreak.pest.oy
    expect(outbreakPressureAt(s, 3, 0, 'pest')).toBeCloseTo(1, 6)
  })

  it('疏密与间行影响病虫害压力：1 单元压力最低、16 单元最高；同格 ≥2 品系混种再 ×0.75', () => {
    const s = fresh(30)
    plantFromLot(s, 0, 0, 'lot-0')
    const sparse = s.fields['0,0']!
    expect(fieldDensityFactor(sparse)).toBeCloseTo(0.65 + 0.35 / 16, 6)
    expect(fieldDiversityFactor(s, sparse)).toBe(1)
    expect(fieldSowingLabel(s, sparse)).toBe('稀植 · 单作品系（1/16 单元/亩）')
    for (let i = 0; i < 15; i++) plantFromLot(s, 0, 0, 'lot-0')
    const dense = s.fields['0,0']!
    expect(fieldDensityFactor(dense)).toBeCloseTo(1, 6)
    expect(fieldDensityFactor(sparse) ?? 0).toBeGreaterThan(0)
    // 邻格加 1 株不同品系（同格间行混种）
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    s.lots['lot-x'] = {
      ...s.lots['lot-0']!,
      id: 'lot-x',
      speciesId: 'giantFoxtail',
      genotype: makeGenotype(['A']),
      count: 2,
    }
    plantFromLot(s, 1, 0, 'lot-x')
    plantFromLot(s, 1, 0, 'lot-0')
    const mixed = s.fields['1,0']!
    expect(fieldDiversityFactor(s, mixed)).toBeCloseTo(0.75, 6)
    expect(fieldSowingLabel(s, mixed)).toBe('稀植 · 间行混种 2 品系（2/16 单元/亩）')
    // 2 单元 + 混种：压力 = 原始 0.6 × 疏密(2/16) × 0.75
    s.outbreak.pest = { startedDay: s.gameTimeDays, untilDay: s.gameTimeDays + 1, pressure: 1, ox: 0, oy: 0 }
    const expected = 0.6 * (0.65 + 0.35 * (2 / 16)) * 0.75
    expect(fieldPressureAt(s, mixed, 'pest')).toBeCloseTo(expected, 6)
    expect(fieldPressureAt(s, dense, 'pest')).toBeCloseTo(1, 6)
  })

  it('过密倒伏：≤8 单元风险 0，随密度线性升到 16 单元 32%；按期望折减产出/产种（不抽单株）', () => {
    expect(FIELD_LODGING_SAFE_UNITS).toBe(8)
    const s = fresh(40)
    // 先取稀疏（8 单元）基准表型
    const base = fresh(40)
    for (let i = 0; i < 8; i++) plantFromLot(base, 0, 0, 'lot-0')
    const baseRows = fieldPlantIds(base.fields['0,0']!).map((id) => base.plants[id]!.phenotype)
    expect(fieldLodgingRisk(base.fields['0,0']!)).toBe(0)

    for (let i = 0; i < 16; i++) plantFromLot(s, 0, 0, 'lot-0')
    const f = s.fields['0,0']!
    expect(fieldLodgingRisk(f)).toBeCloseTo(FIELD_LODGING_MAX_RISK, 6)
    const risk = FIELD_LODGING_MAX_RISK
    const ids = fieldPlantIds(f)
    for (let i = 0; i < ids.length; i++) {
      const p = s.plants[ids[i]!]!
      expect(p.phenotype.lodged).toBe(false)
      expect(p.phenotype.lodgingRisk).toBeCloseTo(risk, 6)
      expect(p.phenotype.labels).not.toContain('倒伏')
      const ref = baseRows[0]!
      expect(p.phenotype.yieldPerSec).toBeCloseTo(ref.yieldPerSec * (1 - risk * (1 - FIELD_LODGING_YIELD_FACTOR)), 5)
      expect(p.phenotype.seedPerSec).toBeCloseTo(ref.seedPerSec * (1 - risk * (1 - FIELD_LODGING_SEED_FACTOR)), 5)
    }
    // 间苗降到 8 单元后风险归零
    removePlantFromField(s, 0, 0, ids.at(-1)!)
    expect(fieldLodgingRisk(f)).toBeCloseTo(0.28, 6) // 15 单元
    for (let i = 0; i < 7; i++) removePlantFromField(s, 0, 0, fieldPlantIds(f).at(-1)!)
    expect(fieldPlantIds(f)).toHaveLength(8)
    expect(fieldLodgingRisk(f)).toBe(0)
    expect(Object.values(s.plants).every((p) => !p.phenotype.lodged)).toBe(true)
  })
})

describe('种子定价（按产能潜力，不唯纯度）', () => {
  it('带杂种优势的 F1 比纯野生种更贵；改良纯系也更贵；纯度只是小幅加成', () => {
    const s = fresh(10)
    const wild = s.lots['lot-0']!
    const wildPrice = seedSellPrice(wild)
    expect(seedPotency(wild).multiplier).toBeCloseTo(1, 8)
    expect(seedPotency(wild).heterosisPct).toBe(0)

    // 只在一个位点杂合（大粒 d/w）：纯度下降，但有杂种优势 + 剂量效应
    const f1Geno = makeGenotype(['A'], { GL: [1, 0] })
    const f1Purity = calcPurity(f1Geno)
    expect(f1Purity).toBeLessThan(wild.purity)
    const f1 = { ...wild, id: 'lot-f1', genotype: f1Geno, purity: f1Purity, origin: 'cross' as const, count: 2 }
    s.lots['lot-f1'] = f1
    const pot = seedPotency(f1)
    expect(pot.heterosisPct).toBeGreaterThan(0)
    expect(pot.multiplier).toBeGreaterThan(1)
    expect(seedSellPrice(f1)).toBeGreaterThan(wildPrice)

    // 改良纯系（大粒纯合）产能更高也卖得更贵
    const improved = {
      ...wild,
      id: 'lot-imp',
      genotype: makeGenotype(['A'], { GL: [1, 1] }),
      purity: 100,
      count: 2,
    }
    s.lots['lot-imp'] = improved
    expect(seedPotency(improved).multiplier).toBeCloseTo(1.4, 6)
    expect(seedSellPrice(improved)).toBeGreaterThan(wildPrice)

    // 同样基因型下，纯度略高只带来很小的加价（不会翻倍）
    const pureF1 = { ...f1, purity: 100 }
    expect(seedSellPrice(pureF1) / seedSellPrice(f1)).toBeLessThan(1.25)
  })
})
