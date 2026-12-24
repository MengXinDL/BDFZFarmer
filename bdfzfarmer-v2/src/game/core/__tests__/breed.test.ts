import { describe, expect, it } from 'vitest'
import { createInitialState, makeField } from '@/game/core/state'
import type { GameState } from '@/game/core/state'
import { makeGenotype } from '@/game/core/genetics'
import { calcPurity } from '@/game/core/purity'
import { advanceGame, computePlantPhenotype, plantFromLot } from '@/game/core/plants'
import {
  CROSS_KNOWLEDGE_COST,
  TRIAL_BUILD_COST,
  TRIAL_PLANTS_PER_PLOT,
  backcrossPlantLots,
  buildTrial,
  crossPlantLots,
  moveTrialPlant,
  plantInPlot,
  promoteTrialLot,
  selfPlantLot,
  trialPlotCount,
  trialUpgradeCost,
  upgradeTrial,
} from '@/game/core/breed'
import type { Genotype, SeedLot } from '@/game/core/types'
import type { Allele } from '@/game/core/types'

function addField(s: GameState, x: number, y: number) {
  s.fields[`${x},${y}`] = makeField(s.worldSeed, x, y, 1)
}

function addLot(s: GameState, overrides: Record<string, Allele | Allele[]>, count = 5): SeedLot {
  s.seq.lot += 1
  const id = `lot-${s.seq.lot}`
  const genotype = makeGenotype(['A'], overrides)
  const lot: SeedLot = {
    id,
    speciesId: 'foxtail',
    genotype,
    cytoplasm: 'N',
    transgenes: [],
    generation: 0,
    purity: calcPurity(genotype),
    origin: 'import',
    count,
    mode: 'store',
  }
  s.lots[id] = lot
  return lot
}

function grow(s: GameState, plantId: string, accum = 3) {
  const p = s.plants[plantId]!
  p.growth = 1
  p.stage = 'mature'
  p.seedAccum = accum
  p.phenotype = computePlantPhenotype(s, p)
  return p
}

function fresh(): GameState {
  const s = createInitialState(7)
  s.money = 1_000_000
  s.knowledge = 1_000_000
  addField(s, 1, 0)
  addField(s, 2, 0)
  addField(s, 3, 0)
  addField(s, 4, 0)
  // (0,0) 旁边放一座实验室：试验田需紧邻实验室（v0.21）
  s.fields['-1,0'] = { ...makeField(s.worldSeed, -1, 0, 1), use: 'lab' }
  return s
}

const pureD = (): Genotype => makeGenotype(['A'], { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
const pureW = (): Genotype => makeGenotype(['A'], { GL: [0, 0], COLOR: [0, 0], SH: [0, 0] })

describe('M3 自交留种', () => {
  it('纯系自交 → 1 个纯合后代批次，每株只能收一次', () => {
    const s = fresh()
    const r = plantFromLot(s, 0, 0, 'lot-0')
    const p = grow(s, r.plantId!, 4)
    const res = selfPlantLot(s, p.id)
    expect(res.ok).toBe(true)
    expect(res.seeds).toBe(5)
    expect(res.lotIds).toHaveLength(1)
    const lot = s.lots[res.lotIds![0]!]!
    expect(lot.origin).toBe('self')
    expect(lot.generation).toBe(1)
    expect(lot.purity).toBe(100)
    expect(lot.count).toBe(5)
    expect(lot.parents).toEqual([p.id, p.id])
    expect(p.seedHarvested).toBe(true)
    // 再收一次失败
    expect(selfPlantLot(s, p.id).ok).toBe(false)
  })

  it('未成熟不能留种，不育/花粉不育不能自交', () => {
    const s = fresh()
    const r = plantFromLot(s, 0, 0, 'lot-0')
    const p = s.plants[r.plantId!]!
    expect(selfPlantLot(s, p.id).ok).toBe(false)
    grow(s, p.id)
    // 核不育 msms：花粉不育
    const g = makeGenotype(['A'], { MS: [0, 0] })
    const ms = addLot(s, { MS: [0, 0] }, 2)
    expect(ms.genotype).toEqual(g)
    addField(s, 5, 0)
    const r2 = plantFromLot(s, 5, 0, ms.id)
    grow(s, r2.plantId!)
    const res = selfPlantLot(s, r2.plantId!)
    expect(res.ok).toBe(false)
    expect(res.reason).toContain('花粉不育')
  })

  it('杂合 F1 自交 → 分离出多个基因型批次，最高纯度上升', () => {
    const s = fresh()
    const a = addLot(s, { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
    const b = addLot(s, { GL: [0, 0], COLOR: [0, 0], SH: [0, 0] })
    plantFromLot(s, 0, 0, a.id)
    plantFromLot(s, 1, 0, b.id)
    plantFromLot(s, 2, 0, 'lot-0')
    const pa = s.fields['0,0']!.plantId!
    const pb = s.fields['1,0']!.plantId!
    grow(s, pa, 6)
    grow(s, pb, 2)
    const cross = crossPlantLots(s, pa, pb)
    expect(cross.ok).toBe(true)
    expect(cross.lotIds).toHaveLength(1)
    const f1 = s.lots[cross.lotIds![0]!]!
    expect(f1.origin).toBe('cross')
    expect(f1.generation).toBe(1)
    expect(f1.count).toBe(7)
    expect(f1.purity).toBeLessThan(100)
    expect(s.knowledge).toBe(1_000_000 - CROSS_KNOWLEDGE_COST)

    // F1 播下 → 成熟自交 → F2 分离
    plantFromLot(s, 3, 0, f1.id)
    const pf1 = s.fields['3,0']!.plantId!
    const selfRes = selfPlantLot(s, grow(s, pf1, 7).id)
    expect(selfRes.ok).toBe(true)
    expect(selfRes.seeds).toBe(8)
    expect(selfRes.lotIds!.length).toBeGreaterThan(1)
    expect(selfRes.lotIds!.length).toBeLessThanOrEqual(8)
    const total = selfRes.lotIds!.reduce((n, id) => n + s.lots[id]!.count, 0)
    expect(total).toBe(8)
    const starPurity = Math.max(...selfRes.lotIds!.map((id) => s.lots[id]!.purity))
    expect(starPurity).toBeGreaterThan(f1.purity)
    // 清一色 F2 基因型集合符合分离
    expect(selfRes.lotIds!.every((id) => s.lots[id]!.origin === 'self')).toBe(true)
  })

  it('两纯系杂交 F1 纯度低、具杂种优势；母本细胞质遗传', () => {
    const s = fresh()
    const a = addLot(s, { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
    const b = addLot(s, { GL: [0, 0], COLOR: [0, 0], SH: [0, 0] })
    plantFromLot(s, 0, 0, a.id)
    plantFromLot(s, 1, 0, b.id)
    const pa = s.plants[s.fields['0,0']!.plantId!]!
    const pb = s.plants[s.fields['1,0']!.plantId!]!
    pa.cytoplasm = 'S'
    grow(s, pa.id)
    grow(s, pb.id)
    const res = crossPlantLots(s, pa.id, pb.id)
    expect(res.ok).toBe(true)
    const f1 = s.lots[res.lotIds![0]!]!
    expect(f1.cytoplasm).toBe('S')
    expect(f1.purity).toBeLessThan(100)
    plantFromLot(s, 2, 0, f1.id)
    const pf = s.plants[s.fields['2,0']!.plantId!]!
    expect(pf.phenotype.heterosisPct).toBeGreaterThan(0)
  })

  it('回交 BC1→BC4 背景回收率递增并逼近 1', () => {
    const s = fresh()
    const donor = addLot(s, { GL: [1, 1], COLOR: [1, 1] })
    const recurrent = addLot(s, { GL: [0, 0], COLOR: [0, 0] })
    plantFromLot(s, 0, 0, donor.id)
    plantFromLot(s, 1, 0, recurrent.id)
    const pd = s.plants[s.fields['0,0']!.plantId!]!
    const pr = s.plants[s.fields['1,0']!.plantId!]!
    grow(s, pd.id, 2)
    grow(s, pr.id)
    const f1Res = crossPlantLots(s, pd.id, pr.id)
    expect(f1Res.ok).toBe(true)

    let lots = f1Res.lotIds!
    const bgs: number[] = []
    for (let i = 0; i < 4; i++) {
      const nextField = 2 + i
      if (!s.fields[`${nextField},0`]) addField(s, nextField, 0)
      plantFromLot(s, nextField, 0, lots[0]!)
      const mother = grow(s, s.fields[`${nextField},0`]!.plantId!, 2)
      const bc = backcrossPlantLots(s, mother.id, pr.id)
      expect(bc.ok).toBe(true)
      lots = bc.lotIds!
      bgs.push(s.lots[lots[0]!]!.backgroundRecovery!)
    }
    expect(bgs).toEqual([0.75, 0.875, 0.9375, 0.96875])
    for (let i = 1; i < bgs.length; i++) expect(bgs[i]!).toBeGreaterThan(bgs[i - 1]!)
  })

  it('不同物种、知识不足、同株杂交均被拒绝', () => {
    const s = fresh()
    plantFromLot(s, 0, 0, 'lot-0')
    const p = grow(s, s.fields['0,0']!.plantId!)
    expect(crossPlantLots(s, p.id, p.id).ok).toBe(false)

    // 远缘物种
    const other = addLot(s, { GL: [1, 1] })
    other.speciesId = 'goatgrass'
    other.genotype = makeGenotype(['B'], { GL: [1, 1] })
    plantFromLot(s, 1, 0, other.id)
    const po = grow(s, s.fields['1,0']!.plantId!)
    const far = crossPlantLots(s, p.id, po.id)
    expect(far.ok).toBe(false)
    expect(far.reason).toContain('幼胚拯救')

    // 知识不足
    const b = addLot(s, { GL: [0, 0] })
    addField(s, 5, 0)
    plantFromLot(s, 5, 0, b.id)
    const pb = grow(s, s.fields['5,0']!.plantId!)
    s.knowledge = CROSS_KNOWLEDGE_COST - 1
    const poor = crossPlantLots(s, p.id, pb.id)
    expect(poor.ok).toBe(false)
    expect(poor.reason).toContain('知识不够')
  })
})

describe('M3 试验田', () => {
  it('建田扣 3.3 万、4 小区；升级扩到 8 小区扣 3.33 万（v0.20 尺度）', () => {
    const s = fresh()
    s.money = TRIAL_BUILD_COST - 1
    expect(buildTrial(s, 0, 0).ok).toBe(false)
    s.money = TRIAL_BUILD_COST + 100_000
    const res = buildTrial(s, 0, 0)
    expect(res.ok).toBe(true)
    expect(s.money).toBe(100_000)
    const f = s.fields['0,0']!
    expect(f.use).toBe('trial')
    expect(f.trial!.level).toBe(1)
    expect(f.trial!.plots).toHaveLength(4)
    expect(trialPlotCount(1)).toBe(4)
    const up = upgradeTrial(s, 0, 0)
    expect(up.ok).toBe(true)
    expect(s.money).toBe(100_000 - trialUpgradeCost(1))
    expect(f.trial!.level).toBe(2)
    expect(f.trial!.plots).toHaveLength(8)
    expect(trialUpgradeCost(2)).toBe(66667)
  })

  it('小区播种 3 株、逐株个体不同、不产经费、成熟可单株留种', () => {
    const s = fresh()
    buildTrial(s, 0, 0)
    const lot = addLot(s, { GL: [1, 1], COLOR: [1, 1] }, 10)
    const res = plantInPlot(s, 0, 0, 0, lot.id)
    expect(res.ok).toBe(true)
    expect(res.plantIds).toHaveLength(TRIAL_PLANTS_PER_PLOT)
    expect(lot.count).toBe(7)
    // 同小区不能重复播
    expect(plantInPlot(s, 0, 0, 0, lot.id).ok).toBe(false)

    const plants = res.plantIds!.map((id) => s.plants[id]!)
    expect(plants.every((p) => p.inTrial && p.plotIndex === 0)).toBe(true)
    // 同批 3 株个体数值不同
    expect(new Set(plants.map((p) => p.phenotype.height.toFixed(2))).size).toBeGreaterThan(1)

    // 试验田不产经费，但会生长
    const before = s.money
    const summary = advanceGame(s, s.gameDaySeconds * 2)
    expect(summary.moneyGained).toBe(0)
    expect(s.money).toBe(before)
    expect(plants[0]!.growth).toBeGreaterThan(0)

    // 成熟后单株留种：试验田留种只进本试验田独立种子池，不进球库
    const lotsBefore = Object.keys(s.lots).length
    const p0 = grow(s, plants[0]!.id, 2)
    const selfRes = selfPlantLot(s, p0.id)
    expect(selfRes.ok).toBe(true)
    const pool = s.fields['0,0']!.trial!.pool!
    expect(pool).toHaveLength(1)
    expect(Object.keys(s.lots)).toHaveLength(lotsBefore)
    const entry = pool[0]!
    expect(entry.id).toBe(selfRes.lotIds![0])
    expect(entry.parents).toContain(p0.id)
    expect(entry.origin).toBe('self')
    expect(entry.defaultName).toBe('TH(0,0)-A1-01')

    // 投入生产：默认名 → 主种子库；可选改名
    const p1 = grow(s, plants[1]!.id, 2)
    expect(selfPlantLot(s, p1.id).ok).toBe(true)
    const entry2 = s.fields['0,0']!.trial!.pool![1]!
    expect(entry2.defaultName).toBe('TH(0,0)-A1-02')
    const prom1 = promoteTrialLot(s, 0, 0, entry2.id, '')
    expect(prom1.ok).toBe(true)
    expect(prom1.name).toBe('TH(0,0)-A1-02')
    expect(s.lots[prom1.lotId!]!.name).toBe('TH(0,0)-A1-02')
    expect(s.lots[prom1.lotId!]!.count).toBe(entry2.count)
    expect(s.fields['0,0']!.trial!.pool!.map((e) => e.id)).not.toContain(entry2.id)

    const prom2 = promoteTrialLot(s, 0, 0, entry.id, '  抗病早熟-1  ')
    expect(prom2.ok).toBe(true)
    expect(prom2.name).toBe('抗病早熟-1')
    expect(s.lots[prom2.lotId!]!.name).toBe('抗病早熟-1')
    expect(s.fields['0,0']!.trial!.pool).toHaveLength(0)
    expect(promoteTrialLot(s, 0, 0, entry.id).ok).toBe(false)
  })

  it('试验田植株可拖动调整位置：同小区重排 / 跨小区交换，并同步 plotIndex 与株序', () => {
    const s = fresh()
    buildTrial(s, 0, 0)
    const lot = addLot(s, { GL: [1, 1], COLOR: [1, 1] }, 10)
    const r0 = plantInPlot(s, 0, 0, 0, lot.id)
    const r1 = plantInPlot(s, 0, 0, 1, lot.id)
    const ids0 = r0.plantIds!
    const ids1 = r1.plantIds!
    // 跨小区交换：0 区第 0 株 ↔ 1 区第 1 株
    const mv = moveTrialPlant(s, 0, 0, ids0[0]!, 1, 1)
    expect(mv.ok).toBe(true)
    const p0 = s.fields['0,0']!.trial!.plots
    expect(p0[0]!.plantIds[0]).toBe(ids1[1])
    expect(p0[1]!.plantIds[1]).toBe(ids0[0])
    expect(s.plants[ids0[0]!]!.plotIndex).toBe(1)
    expect(s.plants[ids0[0]!]!.slotInPlot).toBe(1)
    expect(s.plants[ids1[1]!]!.plotIndex).toBe(0)
    expect(s.plants[ids1[1]!]!.slotInPlot).toBe(0)
    // 同小区重排：把第 0 株移到第 2 位
    const a = p0[0]!.plantIds[0]!
    const b = p0[0]!.plantIds[1]!
    expect(moveTrialPlant(s, 0, 0, a, 0, 2).ok).toBe(true)
    expect(p0[0]!.plantIds[2]).toBe(a)
    expect(p0[0]!.plantIds[0]).toBe(b)
  })
})
