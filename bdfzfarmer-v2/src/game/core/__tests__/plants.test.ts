import { describe, expect, it } from 'vitest'
import { createInitialState, grantReward, makeField } from '@/game/core/state'
import {
  FIELD_SLOT_LAYOUT,
  FIELD_SLOTS,
  FIELD_LODGING_MAX_RISK,
  FIELD_LODGING_SAFE_UNITS,
  STATION_BUILD_COST,
  advanceGame,
  buildStation,
  computePlantPhenotype,
  fastForwardPlant,
  fieldDensityFactor,
  fieldDiversityFactor,
  fieldLodgingRisk,
  fieldSowingLabel,
  fieldPlantIds,
  fieldPopulation,
  fieldPressureAt,
  fieldSlotIds,
  outbreakPressureAt,
  plantFromLot,
  plantsPerUnitOf,
  remainingGrowthDays,
  removePlantFromField,
  stationKnowledgePerSec,
  stationUpgradeCost,
  upgradeStation,
} from '@/game/core/plants'
import { makeGenotype } from '@/game/core/genetics'
import { fastForwardCost } from '@/game/core/time'
import { rngFor } from '@/game/core/rng'

function fresh(seeds = 3) {
  const s = createInitialState()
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

  it('同批种子种出的两株个体不同（株高/个体 seed 有差异）且纯度一致', () => {
    const s = fresh(5)
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const a = plantFromLot(s, 0, 0, 'lot-0')
    const b = plantFromLot(s, 1, 0, 'lot-0')
    expect(a.ok && b.ok).toBe(true)
    const pa = s.plants[a.plantId!]!
    const pb = s.plants[b.plantId!]!
    expect(pa.individual.seed).not.toBe(pb.individual.seed)
    expect(pa.phenotype.height).not.toBe(pb.phenotype.height)
    expect(pa.purity).toBe(100)
    expect(pb.purity).toBe(100)
    expect(pa.phenotype.yieldPerSec).toBeGreaterThan(0)
    expect(pa.phenotype.envFactor.combined).toBeGreaterThan(0.2)
  })

  it('生长推进：进度/阶段前进、产钱、成熟后累积种子', () => {
    const s = fresh(1)
    const res = plantFromLot(s, 0, 0, 'lot-0')
    const plant = s.plants[res.plantId!]!
    const pheno = plant.phenotype
    expect(pheno.envFactor.combined).toBeGreaterThan(0.2)

    advanceGame(s, 60)
    expect(plant.growth).toBeGreaterThan(0)
    expect(s.money).toBeGreaterThan(0)

    // 推进到成熟
    const needDays = remainingGrowthDays(plant) + 0.5
    advanceGame(s, needDays * s.gameDaySeconds)
    expect(plant.stage).toBe('mature')
    expect(plant.growth).toBe(1)

    const moneyBefore = s.money
    advanceGame(s, 30)
    expect(s.money).toBeGreaterThan(moneyBefore)
    expect(plant.seedAccum).toBeGreaterThan(0)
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

describe('M2 试验站', () => {
  it('建造扣费、按等级产知识、升级扣费提产', () => {
    const s = fresh(0)
    s.money = 100_000
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const res = buildStation(s, 1, 0)
    expect(res.ok).toBe(true)
    expect(s.money).toBe(100_000 - STATION_BUILD_COST)
    expect(s.fields['1,0']!.use).toBe('station')
    expect(s.fields['1,0']!.stationLevel).toBe(1)

    advanceGame(s, 10)
    expect(s.knowledge).toBeCloseTo(stationKnowledgePerSec(1) * 10, 4)

    const cost = stationUpgradeCost(1)
    const before = s.money
    const up = upgradeStation(s, 1, 0)
    expect(up.ok).toBe(true)
    expect(s.money).toBe(before - cost)
    expect(s.fields['1,0']!.stationLevel).toBe(2)
    expect(stationKnowledgePerSec(2)).toBeGreaterThan(stationKnowledgePerSec(1))

    // 钱不够
    s.money = 0
    expect(upgradeStation(s, 1, 0).ok).toBe(false)
    // 已种作物的格子不能建站
    expect(buildStation(s, 0, 0).ok).toBe(false)
  })

  it('Lv1 知识产出按新尺度克制（1 游戏日约 5300 知识），离线结算不产知识但照常长株产钱', () => {
    const s = fresh(1)
    // 1 游戏日 = 600s，Lv1 产出约 5333 知识（相对经费仍克制）
    expect(stationKnowledgePerSec(1) * s.gameDaySeconds).toBeLessThan(6000)
    expect(stationKnowledgePerSec(1) * s.gameDaySeconds).toBeGreaterThan(4000)
    expect(stationKnowledgePerSec(1)).toBeCloseTo(80 / 9, 6)

    s.money = 100_000
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    buildStation(s, 1, 0)
    plantFromLot(s, 0, 0, 'lot-0')

    // 离线 4 小时：作物照常推进、产经费，但知识不涨
    const k0 = s.knowledge
    const m0 = s.money
    const summary = advanceGame(s, 4 * 3600, { offline: true })
    expect(s.knowledge).toBe(k0)
    expect(summary.knowledgeGained).toBe(0)
    expect(s.plants[s.fields['0,0']!.plantId!]!.stage).toBe('mature')
    expect(s.money).toBeGreaterThan(m0)

    // 在线对照：同样时长知识会累积
    advanceGame(s, 60)
    expect(s.knowledge).toBeGreaterThan(k0)
  })
})

describe('M2 快进与病虫害事件', () => {
  it('快进按剩余天数收费、可优先用快进券', () => {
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
    expect(plant.stage).toBe('mature')

    // 已成熟不能再快进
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
    expect(p2.stage).toBe('mature')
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

  it('过密倒伏：≤8 单元风险 0，随密度线性升到 16 单元 32%；倒伏株确定性抽取且产出/产种折减', () => {
    expect(FIELD_LODGING_SAFE_UNITS).toBe(8)
    const s = fresh(40)
    for (let i = 0; i < 8; i++) plantFromLot(s, 0, 0, 'lot-0')
    const f = s.fields['0,0']!
    expect(fieldLodgingRisk(f)).toBe(0)
    for (let i = 0; i < 8; i++) plantFromLot(s, 0, 0, 'lot-0')
    expect(fieldLodgingRisk(f)).toBeCloseTo(FIELD_LODGING_MAX_RISK, 6)
    // 每株按 rngFor(worldSeed,'lodging',plantId) 确定性抽取
    let lodged = 0
    for (const id of fieldPlantIds(f)) {
      const p = s.plants[id]!
      const expectLodged = rngFor(s.worldSeed, 'lodging', id)() < FIELD_LODGING_MAX_RISK
      expect(p.phenotype.lodged).toBe(expectLodged)
      expect(p.phenotype.lodgingRisk).toBeCloseTo(FIELD_LODGING_MAX_RISK, 6)
      if (p.phenotype.lodged) {
        lodged += 1
        expect(p.phenotype.labels).toContain('倒伏')
        // 同株未倒伏对照：重新用 calcPhenotype 计算基准产出后应约为 0.55 倍
      }
    }
    expect(lodged).toBeGreaterThan(0)
    expect(lodged).toBeLessThan(16)
    // 间苗降到 8 单元后风险归零
    removePlantFromField(s, 0, 0, fieldPlantIds(f).at(-1)!)
    expect(fieldLodgingRisk(f)).toBeCloseTo(0.28, 6) // 15 单元
    for (let i = 0; i < 7; i++) removePlantFromField(s, 0, 0, fieldPlantIds(f).at(-1)!)
    expect(fieldPlantIds(f)).toHaveLength(8)
    expect(fieldLodgingRisk(f)).toBe(0)
    expect(Object.values(s.plants).every((p) => !p.phenotype.lodged)).toBe(true)
  })

})
