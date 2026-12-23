import { describe, expect, it } from 'vitest'
import { createInitialState, grantReward, makeField } from '@/game/core/state'
import {
  FIELD_HILL_LAYOUT,
  FIELD_HILLS,
  FIELD_PLANTS_PER_HILL,
  FIELD_POP_PER_CELL,
  STATION_BUILD_COST,
  advanceGame,
  buildStation,
  computePlantPhenotype,
  fastForwardPlant,
  outbreakPressureAt,
  plantFromLot,
  remainingGrowthDays,
  removePlantFromField,
  stationKnowledgePerSec,
  stationUpgradeCost,
  upgradeStation,
} from '@/game/core/plants'
import { fastForwardCost } from '@/game/core/time'

function fresh(seeds = 3) {
  const s = createInitialState()
  s.starterSeeds = seeds
  s.lots['lot-0']!.count = seeds
  return s
}

describe('M2 种子批次与种植', () => {
  it('初始种子库有 1 份野生狗尾草纯合品系，引导发种后种进浮岛', () => {
    const s = fresh(3)
    const lot = s.lots['lot-0']!
    expect(lot.speciesId).toBe('foxtail')
    expect(lot.purity).toBe(100)
    expect(lot.count).toBe(3)

    const res = plantFromLot(s, 0, 0, 'lot-0')
    expect(res.ok).toBe(true)
    expect(lot.count).toBe(2)
    expect(s.starterSeeds).toBe(2)
    const field = s.fields['0,0']!
    expect(field.use).toBe('crop')
    expect(field.plantId).toBe(res.plantId)
    const plant = s.plants[res.plantId!]!
    expect(plant.growth).toBe(0)
    expect(plant.stage).toBe('seedling')
    expect(plant.purity).toBe(100)
    expect(plant.phenotype.purity).toBe(100)

    // 同格不能重复种
    expect(plantFromLot(s, 0, 0, 'lot-0').ok).toBe(false)
    // 种子用完不能种
    s.lots['lot-0']!.count = 0
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    expect(plantFromLot(s, 1, 0, 'lot-0').ok).toBe(false)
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
    s.money = 500
    s.fields['1,0'] = makeField(s.worldSeed, 1, 0)
    const res = buildStation(s, 1, 0)
    expect(res.ok).toBe(true)
    expect(s.money).toBe(500 - STATION_BUILD_COST)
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

  it('Lv1 知识产出克制（1 游戏日 < 60 知识），离线结算不产知识但照常长株产钱', () => {
    const s = fresh(1)
    // 1 游戏日 = 600s，Lv1 产出约 48 知识
    expect(stationKnowledgePerSec(1) * s.gameDaySeconds).toBeLessThan(60)
    expect(stationKnowledgePerSec(1)).toBeCloseTo(0.08, 6)

    s.money = 500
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
    s.money = 500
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

describe('普通农田群体与病虫害扩散（v0.18）', () => {
  it('每格显示 3×3 穴，每显示一株代表 10 株 → 每格约 90 株', () => {
    expect(FIELD_HILLS).toBe(9)
    expect(FIELD_PLANTS_PER_HILL).toBe(10)
    expect(FIELD_POP_PER_CELL).toBe(90)
    expect(FIELD_HILL_LAYOUT).toHaveLength(9)
    // 穴位互不重叠且分布在格内
    const set = new Set(FIELD_HILL_LAYOUT.map((h) => `${h.ox.toFixed(2)},${h.oz.toFixed(2)}`))
    expect(set.size).toBe(9)
    expect(FIELD_HILL_LAYOUT.every((h) => Math.abs(h.ox) < 0.45 && Math.abs(h.oz) < 0.45)).toBe(true)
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
})
