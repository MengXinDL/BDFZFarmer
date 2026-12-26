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
  TRIAL_POPULATION_PER_PLOT,
  backcrossPlantLots,
  buildTrial,
  crossPlantLots,
  moveTrialPlant,
  plantInPlot,
  plantInSmallField,
  promoteTrialLot,
  selfPlantLot,
  trialPatchSize,
  trialPlotRepresentative,
  trialPlotAtPoint,
  trialPlotOffset,
  trialPlotCount,
  trialUpgradeCost,
  upgradeTrial,
} from '@/game/core/breed'
import { ensureSmallField, newLabState, smallFieldCapacity } from '@/game/core/lab'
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
  // (0,0) 旁边放一座 Lv4 实验室：试验田需紧邻实验室；小田地用于单株选育/育种测试
  const lab = newLabState()
  lab.level = 4
  ensureSmallField(lab)
  s.fields['-1,0'] = { ...makeField(s.worldSeed, -1, 0, 1), use: 'lab', lab }
  return s
}

/** 在实验室小田地种 1 株真实单株（可育种） */
function bedPlant(s: GameState, lotId: string, bed = 0) {
  const r = plantInSmallField(s, -1, 0, bed, lotId)
  if (!r.ok) throw new Error(r.reason ?? 'bed plant failed')
  return s.plants[r.plantId!]!
}

const pureD = (): Genotype => makeGenotype(['A'], { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
const pureW = (): Genotype => makeGenotype(['A'], { GL: [0, 0], COLOR: [0, 0], SH: [0, 0] })

describe('M3 自交留种', () => {
  it('纯系自交 → 1 个纯合后代批次，每株只能收一次', () => {
    const s = fresh()
    const p = grow(s, bedPlant(s, 'lot-0', 0).id, 4)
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

  it('未成熟不能留种，不育/花粉不育不能自交；普通农田群体不能育种', () => {
    const s = fresh()
    const p = bedPlant(s, 'lot-0', 0)
    expect(selfPlantLot(s, p.id).ok).toBe(false)
    grow(s, p.id)
    // 核不育 msms：花粉不育
    const g = makeGenotype(['A'], { MS: [0, 0] })
    const ms = addLot(s, { MS: [0, 0] }, 2)
    expect(ms.genotype).toEqual(g)
    const pms = grow(s, bedPlant(s, ms.id, 1).id)
    const res = selfPlantLot(s, pms.id)
    expect(res.ok).toBe(false)
    expect(res.reason).toContain('花粉不育')
    // 普通农田植株是群体单元，明确拒绝育种
    const rField = plantFromLot(s, 0, 0, 'lot-0')
    const pf = grow(s, rField.plantId!)
    const bad = selfPlantLot(s, pf.id)
    expect(bad.ok).toBe(false)
    expect(bad.reason).toContain('普通农田')
  })

  it('杂合 F1 自交 → 分离出多个基因型批次，最高纯度上升', () => {
    const s = fresh()
    const a = addLot(s, { GL: [1, 1], COLOR: [1, 1], SH: [1, 1] })
    const b = addLot(s, { GL: [0, 0], COLOR: [0, 0], SH: [0, 0] })
    const pa = grow(s, bedPlant(s, a.id, 0).id, 6).id
    const pb = grow(s, bedPlant(s, b.id, 1).id, 2).id
    const cross = crossPlantLots(s, pa, pb)
    expect(cross.ok).toBe(true)
    expect(cross.lotIds).toHaveLength(1)
    const f1 = s.lots[cross.lotIds![0]!]!
    expect(f1.origin).toBe('cross')
    expect(f1.generation).toBe(1)
    expect(f1.count).toBe(7)
    expect(f1.purity).toBeLessThan(100)
    expect(s.knowledge).toBe(1_000_000 - CROSS_KNOWLEDGE_COST)

    // F1 种下 → 成熟自交 → F2 分离
    const pf1 = bedPlant(s, f1.id, 2)
    const selfRes = selfPlantLot(s, grow(s, pf1.id, 7).id)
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
    const pa = bedPlant(s, a.id, 0)
    const pb = bedPlant(s, b.id, 1)
    pa.cytoplasm = 'S'
    grow(s, pa.id)
    grow(s, pb.id)
    const res = crossPlantLots(s, pa.id, pb.id)
    expect(res.ok).toBe(true)
    const f1 = s.lots[res.lotIds![0]!]!
    expect(f1.cytoplasm).toBe('S')
    expect(f1.purity).toBeLessThan(100)
    const pf = bedPlant(s, f1.id, 2)
    expect(pf.phenotype.heterosisPct).toBeGreaterThan(0)
  })

  it('回交 BC1→BC4 背景回收率递增并逼近 1', () => {
    const s = fresh()
    const donor = addLot(s, { GL: [1, 1], COLOR: [1, 1] })
    const recurrent = addLot(s, { GL: [0, 0], COLOR: [0, 0] })
    const pd = grow(s, bedPlant(s, donor.id, 0).id, 2)
    const pr = grow(s, bedPlant(s, recurrent.id, 1).id)
    const f1Res = crossPlantLots(s, pd.id, pr.id)
    expect(f1Res.ok).toBe(true)

    let lots = f1Res.lotIds!
    const bgs: number[] = []
    for (let i = 0; i < 4; i++) {
      const mother = grow(s, bedPlant(s, lots[0]!, 2 + i).id, 2)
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
    const p = grow(s, bedPlant(s, 'lot-0', 0).id)
    expect(crossPlantLots(s, p.id, p.id).ok).toBe(false)

    // 远缘物种
    const other = addLot(s, { GL: [1, 1] })
    other.speciesId = 'goatgrass'
    other.genotype = makeGenotype(['B'], { GL: [1, 1] })
    const po = grow(s, bedPlant(s, other.id, 1).id)
    // 无可用实验室时：远缘杂交转为幼胚拯救被拒
    const labField = s.fields['-1,0']!
    delete s.fields['-1,0']
    const far = crossPlantLots(s, p.id, po.id)
    expect(far.ok).toBe(false)
    expect(far.reason).toContain('幼胚拯救')
    s.fields['-1,0'] = labField

    // 知识不足
    const b = addLot(s, { GL: [0, 0] })
    const pb = grow(s, bedPlant(s, b.id, 2).id)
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

  it('小区播种 1 个品系群体（约 1 万株、按品系平均）、不产经费、成熟可留种入本田池', () => {
    const s = fresh()
    buildTrial(s, 0, 0)
    const lot = addLot(s, { GL: [1, 1], COLOR: [1, 1] }, 10)
    const res = plantInPlot(s, 0, 0, 0, lot.id)
    expect(res.ok).toBe(true)
    expect(TRIAL_PLANTS_PER_PLOT).toBe(1)
    expect(res.plantIds).toHaveLength(1)
    expect(lot.count).toBe(9)
    // 同小区不能重复播
    expect(plantInPlot(s, 0, 0, 0, lot.id).ok).toBe(false)

    const plants = res.plantIds!.map((id) => s.plants[id]!)
    expect(plants.every((p) => p.inTrial && p.plotIndex === 0)).toBe(true)
    expect(plants[0]!.population).toBe(TRIAL_POPULATION_PER_PLOT)
    // 群体平均：无个体差异（neutral）
    expect(plants[0]!.individual.seed).toBe(0)
    expect(plants[0]!.individual.polygenes.yield).toBe(0)

    // 试验田不产经费，但会生长
    const before = s.money
    const summary = advanceGame(s, s.gameDaySeconds * 2)
    expect(summary.moneyGained).toBe(0)
    expect(s.money).toBe(before)
    expect(plants[0]!.growth).toBeGreaterThan(0)

    // 成熟后留种：试验田留种只进本试验田独立种子池，不进球库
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

    // 第二小区（B1 = index 1）留种 → 默认名按小区与池序号生成
    const r1 = plantInPlot(s, 0, 0, 1, lot.id)
    expect(r1.ok).toBe(true)
    const p1 = grow(s, r1.plantIds![0]!, 2)
    expect(selfPlantLot(s, p1.id).ok).toBe(true)
    const entry2 = s.fields['0,0']!.trial!.pool![1]!
    expect(entry2.defaultName).toBe('TH(0,0)-A2-02')
    const prom1 = promoteTrialLot(s, 0, 0, entry2.id, '')
    expect(prom1.ok).toBe(true)
    expect(prom1.name).toBe('TH(0,0)-A2-02')
    expect(s.lots[prom1.lotId!]!.name).toBe('TH(0,0)-A2-02')
    expect(s.lots[prom1.lotId!]!.count).toBe(entry2.count)
    expect(s.fields['0,0']!.trial!.pool!.map((e) => e.id)).not.toContain(entry2.id)

    const prom2 = promoteTrialLot(s, 0, 0, entry.id, '  抗病早熟-1  ')
    expect(prom2.ok).toBe(true)
    expect(prom2.name).toBe('抗病早熟-1')
    expect(s.lots[prom2.lotId!]!.name).toBe('抗病早熟-1')
    expect(s.fields['0,0']!.trial!.pool).toHaveLength(0)
    expect(promoteTrialLot(s, 0, 0, entry.id).ok).toBe(false)
  })

  it('试验田品系可在小区间移动/交换，并同步 plotIndex', () => {
    const s = fresh()
    buildTrial(s, 0, 0)
    const lot = addLot(s, { GL: [1, 1], COLOR: [1, 1] }, 10)
    const r0 = plantInPlot(s, 0, 0, 0, lot.id)
    const r1 = plantInPlot(s, 0, 0, 1, lot.id)
    const id0 = r0.plantIds![0]!
    const id1 = r1.plantIds![0]!
    const plots = s.fields['0,0']!.trial!.plots
    // 换到有品系的小区：两小区交换
    const mv = moveTrialPlant(s, 0, 0, id0, 1, 0)
    expect(mv.ok).toBe(true)
    expect(plots[0]!.plantIds[0]).toBe(id1)
    expect(plots[1]!.plantIds[0]).toBe(id0)
    expect(s.plants[id0]!.plotIndex).toBe(1)
    expect(s.plants[id0]!.slotInPlot).toBe(0)
    expect(s.plants[id1]!.plotIndex).toBe(0)
    expect(s.plants[id1]!.slotInPlot).toBe(0)
    // 移到空小区：直接从原小区迁走
    expect(moveTrialPlant(s, 0, 0, id0, 2, 0).ok).toBe(true)
    expect(plots[1]!.plantIds).toHaveLength(0)
    expect(plots[2]!.plantIds[0]).toBe(id0)
    expect(s.plants[id0]!.plotIndex).toBe(2)
  })
})

describe('小区代表株（近景选亲本 / 查看详情共用）', () => {
  it('优先成熟未留种 → 成熟 → 第一株；空小区返回 undefined', () => {
    const mk = (id: string, stage: PlantState['stage'], harvested = false) =>
      ({ id, stage, seedHarvested: harvested }) as PlantState
    const plants = {
      a: mk('a', 'growing'),
      b: mk('b', 'mature', true),
      c: mk('c', 'mature'),
      d: mk('d', 'mature', false),
    } as Record<string, PlantState>
    expect(trialPlotRepresentative({ plantIds: ['a'] }, plants)?.id).toBe('a')
    expect(trialPlotRepresentative({ plantIds: ['a', 'b'] }, plants)?.id).toBe('b')
    expect(trialPlotRepresentative({ plantIds: ['a', 'b', 'c'] }, plants)?.id).toBe('c')
    // 两株都成熟未留种时按株序取第一株
    expect(trialPlotRepresentative({ plantIds: ['a', 'b', 'd', 'c'] }, plants)?.id).toBe('d')
    expect(trialPlotRepresentative({ plantIds: ['missing'] }, plants)).toBeUndefined()
    expect(trialPlotRepresentative({ plantIds: [] }, plants)).toBeUndefined()
  })
})

describe('试验田近景：直接点在 3D 小区上（v0.26）', () => {
  it('每个小区中心都能点中自己，缝隙也算，田外返回 null', () => {
    const plots = [0, 1, 2, 3].map((index) => ({ index }))
    for (const p of plots) {
      const off = trialPlotOffset(p.index, 4)
      expect(trialPlotAtPoint(plots, off.ox, off.oz)).toBe(p.index)
    }
    // 相邻小区之间的缝也归最近的小区（不留点不到的空白）
    const a = trialPlotOffset(0, 4)
    const b = trialPlotOffset(1, 4)
    expect(trialPlotAtPoint(plots, (a.ox + b.ox) / 2, a.oz)).not.toBeNull()
    // 田外
    expect(trialPlotAtPoint(plots, 1.2, 1.2)).toBeNull()
    expect(trialPlotAtPoint([], 0, 0)).toBeNull()
    expect(trialPatchSize(4)).toBe(0.36)
    expect(trialPatchSize(8)).toBe(0.32)
  })
})

describe('实验室小田地（单株选育扩繁）', () => {
  it('每床 1 粒 → 1 株真实单株：有独立个体差异，成熟可自交留种，种子直接进主库', () => {
    const s = fresh()
    const lot = addLot(s, { GL: [1, 1], COLOR: [1, 1] }, 5)
    const r = plantInSmallField(s, -1, 0, 0, lot.id)
    expect(r.ok).toBe(true)
    expect(lot.count).toBe(4)
    const p0 = s.plants[r.plantId!]!
    expect(p0.inLabBed).toBe(true)
    expect(p0.inTrial).toBeFalsy()
    expect(p0.labBed).toBe(0)
    // 同床位不能重复播
    expect(plantInSmallField(s, -1, 0, 0, lot.id).ok).toBe(false)
    // 另一床个体差异不同（真实单株）
    const r1 = plantInSmallField(s, -1, 0, 1, lot.id)
    const p1 = s.plants[r1.plantId!]!
    expect(p0.individual.seed).not.toBe(p1.individual.seed)

    // 小田地不产经费，但会生长并累积种子
    const moneyBefore = s.money
    const summary = advanceGame(s, s.gameDaySeconds * 4)
    expect(summary.moneyGained).toBe(0)
    expect(s.money).toBe(moneyBefore)
    expect(p0.growth).toBeGreaterThan(0)
    grow(s, p0.id, 3)
    advanceGame(s, 30)
    expect(p0.seedAccum).toBeGreaterThan(0)

    // 自交留种：种子直接进主库（不进试验田池）
    const lotsBefore = Object.keys(s.lots).length
    const res = selfPlantLot(s, p0.id)
    expect(res.ok).toBe(true)
    expect(Object.keys(s.lots).length).toBeGreaterThan(lotsBefore)
    expect(s.lots[res.lotIds![0]!]).toBeTruthy()
  })

  it('小田地容量随实验室等级扩展（Lv1 4 床，Lv4 10 床）', () => {
    expect(smallFieldCapacity(1)).toBe(4)
    expect(smallFieldCapacity(4)).toBe(10)
  })
})
