import { describe, expect, it } from 'vitest'
import { createInitialState, makeField } from '@/game/core/state'
import type { GameState } from '@/game/core/state'
import { makeGenotype, isFertile, allelesAt } from '@/game/core/genetics'
import { calcPurity } from '@/game/core/purity'
import { plantFromLot, computePlantPhenotype } from '@/game/core/plants'
import {
  buildTrial,
  plantInPlot,
  plantInSmallField,
  selfPlantLot,
  crossPlantLots,
  backcrossPlantLots,
  promoteTrialLot,
  CROSS_KNOWLEDGE_COST,
} from '@/game/core/breed'
import {
  LAB_BUILD_COST,
  INOCULATE_KNOWLEDGE_COST,
  COLCHICINE_KNOWLEDGE_COST,
  COLCHICINE_MONEY_COST,
  RECIPES,
  buildLab,
  upgradeLab,
  labUpgradeCost,
  labShelfCapacity,
  setLabRecipe,
  setLabSettings,
  sanitizeOutcome,
  colchicineOutcome,
  sampleBlockReason,
  inoculateCulture,
  cultureStepAll,
  changeCultureMedium,
  fastForwardCulture,
  discardCulture,
  colchicineCulture,
  canDoubleCulture,
  transplantCulture,
  transplantTargets,
  stageSuccessChance,
  coefKeyFor,
  hasAdjacentLab,
  findSamplingLabs,
  ensureSmallField,
  tempProfile,
  photoProfile,
  photoLabel,
  LAB_TEMP_MIN,
  LAB_TEMP_MAX,
  labKnowledgePerSec,
  type TransplantTarget,
} from '@/game/core/lab'
import type { SeedLot } from '@/game/core/types'

function addField(s: GameState, x: number, y: number) {
  s.fields[`${x},${y}`] = makeField(s.worldSeed, x, y, 1)
}

function addLot(s: GameState, speciesId: string, genomes: string[], count = 20): SeedLot {
  s.seq.lot += 1
  const id = `lot-${s.seq.lot}`
  const genotype = makeGenotype(genomes)
  const lot: SeedLot = {
    id,
    speciesId,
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

/** 一台现金/知识充足、带 5 块田的试验环境（(4,0) 留给实验室） */
function fresh(seed = 7): GameState {
  const s = createInitialState(seed)
  s.money = 1_000_000
  s.knowledge = 1_000_000
  addField(s, 1, 0)
  addField(s, 2, 0)
  addField(s, 3, 0)
  addField(s, 4, 0)
  return s
}

/** 在 (4,0) 实验室小田地种 1 株可育种单株（自动复用已留种/枯死床位） */
function plantBed(s: GameState, lotId: string) {
  const lab = s.fields['4,0']!.lab!
  const sf = ensureSmallField(lab)
  let idx = sf.beds.findIndex((id) => !id || s.plants[id]?.seedHarvested || s.plants[id]?.stage === 'dead')
  if (idx < 0) {
    lab.level = 4 as typeof lab.level
    ensureSmallField(lab)
    idx = lab.smallField!.beds.findIndex((id) => !id || s.plants[id]?.seedHarvested || s.plants[id]?.stage === 'dead')
  }
  if (idx < 0) throw new Error('small field full')
  sf.beds[idx] = null
  const r = plantInSmallField(s, 4, 0, idx, lotId)
  if (!r.ok) throw new Error(r.reason)
  return s.plants[r.plantId!]!
}

function grow(s: GameState, plantId: string, accum = 3) {
  const p = s.plants[plantId]!
  p.growth = 1
  p.stage = 'mature'
  p.seedAccum = accum
  p.phenotype = computePlantPhenotype(s, p)
  return p
}

function makeGrowing(s: GameState, plantId: string, growth = 0.7) {
  const p = s.plants[plantId]!
  p.growth = growth
  p.stage = 'growing'
  p.phenotype = computePlantPhenotype(s, p)
  return p
}

/** 把某个培养物推进到成苗（按当前阶段切换对型配方；失败/污染则返回 false） */
function advanceToPlantlet(s: GameState, lx: number, ly: number, cid: string): boolean {
  const lab = s.fields[`${lx},${ly}`]!.lab!
  for (let guard = 0; guard < 400; guard++) {
    const c = lab.shelves.find((x) => x.id === cid)
    if (!c) return false
    if (c.stage === 'plantlet') return true
    if (c.stage === 'dead' || c.stage === 'contaminated') return false
    const want = coefKeyFor(c.kind, c.stage)
    if (want && c.medium.recipe !== want) {
      const r = changeCultureMedium(s, lx, ly, cid, want)
      if (!r.ok) throw new Error(r.reason)
    }
    // 直接推进培养物（不推进田间植株，避免取材株在重试中成熟）
    cultureStepAll(s, 0.25)
  }
  return false
}

/** 反复接种/清理，直到得到一个成苗；返回培养物 id */
function makePlantlet(s: GameState, lx: number, ly: number, plantId: string, kind: 'anther' | 'shootTip'): string {
  const lab = s.fields[`${lx},${ly}`]!.lab!
  for (let attempt = 0; attempt < 60; attempt++) {
    for (const c of [...lab.shelves]) {
      if (c.stage === 'dead' || c.stage === 'contaminated') discardCulture(s, lx, ly, c.id)
    }
    const res = inoculateCulture(s, lx, ly, plantId, kind, { alcoholSec: 30, naclMin: 8 })
    if (!res.ok) throw new Error(`接种失败：${res.reason}`)
    if (res.cultureId && advanceToPlantlet(s, lx, ly, res.cultureId)) return res.cultureId
  }
  throw new Error('60 次接种都没成苗')
}

describe('M4 培养参数连续调节', () => {
  it('温度 18~30℃ 连续：25℃ 最优，偏离越远越慢/成功率越低；偏热更易污染', () => {
    expect(tempProfile(25).speed).toBe(1)
    expect(tempProfile(24.5).speed).toBeGreaterThan(tempProfile(22).speed)
    expect(tempProfile(22).speed).toBeGreaterThan(tempProfile(18).speed)
    expect(tempProfile(26).speed).toBeLessThan(1)
    expect(tempProfile(26).speed).toBeGreaterThan(tempProfile(30).speed)
    expect(tempProfile(25).succ).toBeGreaterThan(tempProfile(22).succ)
    expect(tempProfile(28).contamPerDay).toBeGreaterThan(0)
    expect(tempProfile(22).contamPerDay).toBeGreaterThan(0)
    expect(tempProfile(28).contamPerDay).toBeGreaterThan(tempProfile(22).contamPerDay)
  })

  it('光周期 0~24h 连续插值；暗培养利愈伤、光照利芽/根；标签跟随', () => {
    expect(photoLabel(0)).toBe('暗培养')
    expect(photoLabel(24)).toBe('全光照 24h')
    expect(photoLabel(6)).toBe('6h 光')
    const dark = photoProfile(0)
    const mid = photoProfile(12)
    const full = photoProfile(24)
    expect(dark.succ.callus).toBeGreaterThan(mid.succ.callus)
    expect(dark.succ.shoot).toBeLessThan(mid.succ.shoot)
    expect(full.succ.shoot).toBeGreaterThan(mid.succ.shoot)
    expect(photoProfile(6).succ.callus).toBeGreaterThan(photoProfile(12).succ.callus)
    expect(photoProfile(18).succ.shoot).toBeGreaterThan(photoProfile(12).succ.shoot)
    expect(full.contamPerDay).toBeGreaterThan(0)
  })

  it('setLabSettings 校验范围并保留 1 位小数', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const ok = setLabSettings(s, 4, 0, { temp: 27.46, photoperiod: 13.26 })
    expect(ok.ok).toBe(true)
    expect(s.fields['4,0']!.lab!.settings.temp).toBe(27.5)
    expect(s.fields['4,0']!.lab!.settings.photoperiod).toBe(13.3)
    expect(setLabSettings(s, 4, 0, { temp: LAB_TEMP_MIN - 0.1 }).ok).toBe(false)
    expect(setLabSettings(s, 4, 0, { temp: LAB_TEMP_MAX + 0.1 }).ok).toBe(false)
    expect(setLabSettings(s, 4, 0, { photoperiod: -1 }).ok).toBe(false)
    expect(setLabSettings(s, 4, 0, { photoperiod: 25 }).ok).toBe(false)
    // 合法边界
    expect(setLabSettings(s, 4, 0, { temp: LAB_TEMP_MIN, photoperiod: 0 }).ok).toBe(true)
    expect(s.fields['4,0']!.lab!.settings.temp).toBe(18)
  })
})

describe('M4 实验室建筑', () => {
  it('占 1 格建实验室 ¥3万；Lv1→Lv2 加倍槽 ¥4万；Lv3 尚未开放；Lv1 8 皿位、Lv2 12 皿位', () => {
    const s = fresh()
    expect(buildLab(s, 9, 9).ok).toBe(false) // 未解锁
    expect(buildLab(s, 4, 0).ok).toBe(true)
    expect(s.money).toBe(1_000_000 - LAB_BUILD_COST)
    expect(s.fields['4,0']!.use).toBe('lab')
    expect(s.fields['4,0']!.lab!.level).toBe(1)
    expect(labShelfCapacity(1)).toBe(8)
    expect(labShelfCapacity(2)).toBe(12)
    expect(labKnowledgePerSec(1)).toBeCloseTo(80 / 9, 6)
    expect(labKnowledgePerSec(2)).toBeGreaterThan(labKnowledgePerSec(1))

    // 已占格不能再建
    expect(buildLab(s, 4, 0).ok).toBe(false)

    // 经费不足
    s.money = 100
    expect(upgradeLab(s, 4, 0).ok).toBe(false)
    s.money = 500_000
    const up = upgradeLab(s, 4, 0)
    expect(up.ok).toBe(true)
    expect(s.money).toBe(500_000 - labUpgradeCost(1))
    expect(s.fields['4,0']!.lab!.level).toBe(2)
    // Lv3 在 M5 才开放
    const again = upgradeLab(s, 4, 0)
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('尚未开放')
  })

  it('试验田需紧邻（上下左右）1 座实验室；四邻多座实验室可挑', () => {
    const s = fresh()
    addField(s, 0, 0)
    addField(s, 5, 0)
    // 无实验室时建田被拒
    const noLab = buildTrial(s, 3, 0)
    expect(noLab.ok).toBe(false)
    expect(noLab.reason).toContain('实验室')
    // (4,0) 建实验室后，(3,0) 紧邻实验室 → 可建田
    expect(buildLab(s, 4, 0).ok).toBe(true)
    expect(hasAdjacentLab(s, 3, 0)).toBe(true)
    expect(buildTrial(s, 3, 0).ok).toBe(true)
    // (1,0) 不邻实验室 → 仍不可建
    expect(buildTrial(s, 1, 0).ok).toBe(false)

    // 组培取材“运送到相邻实验室”：试验田植株只列四邻实验室
    s.lots['lot-0']!.count = 10
    const pr = plantInPlot(s, 3, 0, 0, 'lot-0')
    expect(pr.ok).toBe(true)
    const tp = s.plants[pr.plantIds![0]!]!
    tp.stage = 'mature'
    tp.growth = 1
    const choices = findSamplingLabs(s, tp.id)
    expect(choices.map((c) => [c.x, c.y])).toEqual([[4, 0]])
    // 再在试验田另一侧 (3,1) 建第二座实验室 → 两座可选
    addField(s, 3, 1)
    expect(buildLab(s, 3, 1).ok).toBe(true)
    const choices2 = findSamplingLabs(s, tp.id)
    expect(choices2.map((c) => [c.x, c.y]).sort()).toEqual([
      [3, 1],
      [4, 0],
    ])
  })
})

describe('M4 配液台 / 超净台 / 消毒', () => {
  it('配液台：默认愈伤诱导型；切换配方计入配液次数', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    expect(lab.recipe).toBe('callus')
    expect(setLabRecipe(s, 4, 0, 'universal').ok).toBe(true)
    expect(lab.recipe).toBe('universal')
    expect(lab.stats.media).toBe(1)
    // 同配方重复选不重复计数
    expect(setLabRecipe(s, 4, 0, 'universal').ok).toBe(true)
    expect(lab.stats.media).toBe(1)
    expect(setLabRecipe(s, 4, 0, 'shoot').ok).toBe(true)
    expect(lab.stats.media).toBe(2)
    expect(RECIPES.callus.cost).toBe(900)
  })

  it('消毒滑条：30s + 8min 最佳（污染 5%、死亡 2%）；太短污染↑、太长死亡↑', () => {
    const good = sanitizeOutcome(30, 8)
    expect(good.contamination).toBeCloseTo(0.05, 3)
    expect(good.death).toBeCloseTo(0.02, 3)
    const tooShort = sanitizeOutcome(10, 3)
    expect(tooShort.contamination).toBeGreaterThan(0.3)
    expect(tooShort.death).toBeCloseTo(0.02, 3)
    const tooLong = sanitizeOutcome(60, 20)
    expect(tooLong.death).toBeGreaterThan(0.5)
    expect(tooLong.contamination).toBeCloseTo(0.05, 3)
  })

  it('取材条件：花药要 50%~99% 生长期；茎尖 10% 以上均可', () => {
    const s = fresh()
    s.lots['lot-0']!.count = 10
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.3)
    expect(sampleBlockReason(p, 'anther')).toContain('孕穗')
    expect(sampleBlockReason(p, 'shootTip')).toBeNull()
    p.growth = 0.7
    expect(sampleBlockReason(p, 'anther')).toBeNull()
    p.growth = 1
    p.stage = 'mature'
    expect(sampleBlockReason(p, 'anther')).toContain('错过')
    expect(sampleBlockReason(p, 'shootTip')).toBeNull()
  })

  it('接种：扣知识 1200 + 配方耗材；花药→单倍体 n（每组单拷贝）；知识不足/皿位满则拒绝', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 10
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)

    const before = { money: s.money, knowledge: s.knowledge }
    const res = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    expect(res.ok).toBe(true)
    expect(res.dead).toBe(false)
    expect(lab.shelves).toHaveLength(1)
    expect(s.money).toBe(before.money - RECIPES.callus.cost)
    expect(s.knowledge).toBe(before.knowledge - INOCULATE_KNOWLEDGE_COST)
    expect(lab.stats.inoculated).toBe(1)
    const c = lab.shelves[0]!
    expect(c.kind).toBe('anther')
    expect(c.ploidy).toBe('n')
    expect(c.origin).toBe('haploid')
    expect(c.stage).toBe('inoculated')
    expect(c.medium.recipe).toBe('callus')
    // 单倍体：每组每个位点只有 1 个等位拷贝
    for (const genome of Object.keys(c.genotype)) {
      for (const pair of Object.values(c.genotype[genome]!)) expect(pair).toHaveLength(1)
    }
    expect(isFertile(c.genotype)).toBe(false)
    expect(canDoubleCulture(c)).toBe(true)

    // 知识不足
    s.knowledge = 10
    const poor = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    expect(poor.ok).toBe(false)
    expect(poor.reason).toContain('知识不够')

    // 皿位满（把 8 个皿位占满）
    s.knowledge = 1_000_000
    while (lab.shelves.length < 8) {
      const rr = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
      expect(rr.ok).toBe(true)
    }
    const full = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    expect(full.ok).toBe(false)
    expect(full.reason).toContain('皿位已满')
  })
})

describe('M4 培养架：阶段推进 / 污染 / 配方', () => {
  it('阶段成功率：对型配方 > 通用 > 错配；温度 25℃ 最适', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 5
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)
    const res = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    const c = lab.shelves.find((x) => x.id === res.cultureId)!
    const settings = lab.settings
    // 接种→愈伤（callus 系数）：愈伤型配方（0.9）优于通用（0.68）优于生根型（0.3）
    c.medium = { ...c.medium, recipe: 'callus' }
    const good = stageSuccessChance(c, settings)
    c.medium = { ...c.medium, recipe: 'universal' }
    const mid = stageSuccessChance(c, settings)
    c.medium = { ...c.medium, recipe: 'root' }
    const bad = stageSuccessChance(c, settings)
    expect(good).toBeGreaterThan(mid)
    expect(mid).toBeGreaterThan(bad)
    // 25℃ 比 22/28℃ 高
    c.medium = { ...c.medium, recipe: 'callus' }
    const c25 = stageSuccessChance(c, { temp: 25, photoperiod: 12 })
    expect(c25).toBeGreaterThan(stageSuccessChance(c, { temp: 22, photoperiod: 12 }))
    expect(c25).toBeGreaterThan(stageSuccessChance(c, { temp: 28, photoperiod: 12 }))
  })

  it('花药培养 → 愈伤 → 芽 → 生根 → 成苗；确定性推进可复现', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 5
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)
    const cid = makePlantlet(s, 4, 0, p.id, 'anther')
    const c = lab.shelves.find((x) => x.id === cid)!
    expect(c.stage).toBe('plantlet')
    expect(c.day).toBeGreaterThan(2)
    expect(lab.stats.plantlets).toBeGreaterThanOrEqual(1)
    expect(canDoubleCulture(c)).toBe(true)

    // 再跑一遍同样种子：同样的接种序列 → 同样的成苗结果
    const run = (): string => {
      const s2 = fresh()
      buildLab(s2, 4, 0)
      s2.lots['lot-0']!.count = 5
      const rr = plantFromLot(s2, 1, 0, 'lot-0')
      const pp = makeGrowing(s2, rr.plantId!, 0.7)
      const cid2 = makePlantlet(s2, 4, 0, pp.id, 'anther')
      const cc = s2.fields['4,0']!.lab!.shelves.find((x) => x.id === cid2)!
      return `${cc.genotype ? JSON.stringify(cc.genotype) : ''}|${cc.day}`
    }
    expect(run()).toBe(run())
  })

  it('转接培养基扣 ¥300；快进培养按剩余天数收费并推进阶段', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 5
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)
    const res = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    const cid = res.cultureId!
    const before = s.money
    const sw = changeCultureMedium(s, 4, 0, cid, 'shoot')
    expect(sw.ok).toBe(true)
    expect(s.money).toBe(before - 300)
    expect(lab.shelves[0]!.medium.recipe).toBe('shoot')

    // 快进：扣费或券，day 增加、可能进入下一阶段
    const day0 = lab.shelves[0]!.day
    const ff = fastForwardCulture(s, 4, 0, cid)
    expect(ff.ok).toBe(true)
    expect(ff.cost!).toBeGreaterThanOrEqual(1000)
    expect(lab.shelves[0]!.day).toBeGreaterThan(day0)

    // 经费与券都没有 → 拒绝
    const s2 = fresh()
    buildLab(s2, 4, 0)
    s2.lots['lot-0']!.count = 5
    const r2 = plantFromLot(s2, 1, 0, 'lot-0')
    const p2 = makeGrowing(s2, r2.plantId!, 0.7)
    const res2 = inoculateCulture(s2, 4, 0, p2.id, 'anther', { alcoholSec: 30, naclMin: 8 })
    s2.money = 0
    s2.fastForwardTickets = 0
    const poor = fastForwardCulture(s2, 4, 0, res2.cultureId!)
    expect(poor.ok).toBe(false)
    expect(poor.reason).toContain('经费不够')
  })

  it('培养到整数日会按日判定污染（消毒太差污染风险显著更高）', () => {
    // 10s/3min 消毒：初污染 0.36 → 第 1 日污染概率约 0.09+
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 5
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)
    let contaminated = 0
    for (let i = 0; i < 20; i++) {
      const rr = inoculateCulture(s, 4, 0, p.id, 'anther', { alcoholSec: 10, naclMin: 3 })
      if (!rr.ok) break
      const c = lab.shelves.find((x) => x.id === rr.cultureId)!
      const events = cultureStepAll(s, 1.0)
      if (c.stage === 'contaminated') contaminated += 1
      else if (c.stage === 'dead') {
        // 阶段判定也可能褐化，不计入污染
      }
      discardCulture(s, 4, 0, c.id)
    }
    expect(contaminated).toBeGreaterThan(0)
  })
})

describe('M4 加倍槽（Lv2）→ DH / 异源多倍体', () => {
  it('Lv1 不能加倍；Lv2 秋水仙素成功 → DH 苗（100% 纯合、可育、可移栽）', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    s.lots['lot-0']!.count = 5
    const r = plantFromLot(s, 1, 0, 'lot-0')
    const p = makeGrowing(s, r.plantId!, 0.7)
    const cid = makePlantlet(s, 4, 0, p.id, 'anther')
    // Lv1 加倍被拒
    const noLv2 = colchicineCulture(s, 4, 0, cid, 0.1, 18)
    expect(noLv2.ok).toBe(false)
    expect(noLv2.reason).toContain('Lv2')
    // 升 Lv2
    s.money = 500_000
    expect(upgradeLab(s, 4, 0).ok).toBe(true)

    // 成功率为概率事件：失败/死亡就重新培养再试，直到拿到 doubled
    let status = ''
    let result = colchicineCulture(s, 4, 0, cid, 0.15, 18)
    status = result.status ?? ''
    let guard = 0
    while (status !== 'doubled' && guard++ < 30) {
      const deadC = lab.shelves.find((x) => x.stage === 'dead')
      if (deadC) discardCulture(s, 4, 0, deadC.id)
      const newCid = makePlantlet(s, 4, 0, p.id, 'anther')
      const beforeK = s.knowledge
      const beforeM = s.money
      result = colchicineCulture(s, 4, 0, newCid, 0.15, 18)
      expect(s.knowledge).toBe(beforeK - COLCHICINE_KNOWLEDGE_COST)
      expect(s.money).toBe(beforeM - COLCHICINE_MONEY_COST)
      status = result.status ?? ''
    }
    expect(status).toBe('doubled')
    expect(result.dh).toBe(true)
    const c = lab.shelves.find((x) => x.id !== cid && x.doubled)!
    expect(c.ploidy).toBe('2n')
    expect(c.origin).toBe('dh')
    expect(c.purityLocked).toBe(true)
    expect(c.purity).toBe(100)
    expect(isFertile(c.genotype)).toBe(true)
    // 每个位点双拷贝且两份相同（全纯合）
    for (const genome of Object.keys(c.genotype)) {
      for (const pair of Object.values(c.genotype[genome]!)) {
        expect(pair).toHaveLength(2)
        expect(pair[0]).toBe(pair[1])
      }
    }
    expect(lab.stats.doubled).toBeGreaterThanOrEqual(1)

    // 移栽到普通农田空地（(2,0) 还是空地）
    const targets = transplantTargets(s)
    expect(targets.length).toBeGreaterThan(0)
    const target: TransplantTarget = { kind: 'cell', x: 2, y: 0, label: '' }
    const tr = transplantCulture(s, 4, 0, c.id, target)
    expect(tr.ok).toBe(true)
    expect(tr.plantId).toBeTruthy()
    const planted = s.plants[tr.plantId!]!
    expect(planted.purity).toBe(100)
    expect(planted.speciesId).toBe('foxtail')
    expect(lab.shelves.find((x) => x.id === c.id)).toBeUndefined()
    expect(lab.stats.transplanted).toBe(1)
    expect(s.lots[tr.lotId!]!.origin).toBe('dh')
    expect(s.lots[tr.lotId!]!.name).toContain('DH')
  })

  it('秋水仙素：浓度/时长越高，成功率与死亡率同步上升', () => {
    const low = colchicineOutcome(0.05, 12)
    const high = colchicineOutcome(0.2, 24)
    expect(high.success).toBeGreaterThan(low.success)
    expect(high.death).toBeGreaterThan(low.death)
    expect(low.success).toBeGreaterThan(0.2)
    expect(high.success).toBeLessThanOrEqual(0.9)
  })

  it('茎尖快繁 → 无性系苗：核基因型与来源株完全一致，个体重新抽样', () => {
    const s = fresh()
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    const lot = addLot(s, 'foxtail', ['A'], 5)
    // 来源株用带大粒位点的纯合基因型：clone 必须原样保留
    lot.genotype = makeGenotype(['A'], { GL: [1, 1], COLOR: [1, 1] })
    const r = plantFromLot(s, 1, 0, lot.id)
    const src = grow(s, r.plantId!, 4)
    const cid = makePlantlet(s, 4, 0, src.id, 'shootTip')
    const c = lab.shelves.find((x) => x.id === cid)!
    expect(c.kind).toBe('shootTip')
    expect(c.clone).toBe(true)
    expect(c.origin).toBe('clone')
    expect(c.ploidy).toBe('2n')
    expect(c.genotype).toEqual(src.genotype)
    expect(allelesAt(c.genotype, 'GL')).toEqual([1, 1])

    const tr = transplantCulture(s, 4, 0, cid, { kind: 'bed', x: 4, y: 0, bedIndex: 0, label: '' })
    expect(tr.ok).toBe(true)
    const child = s.plants[tr.plantId!]!
    expect(child.genotype).toEqual(src.genotype)
    expect(child.id).not.toBe(src.id)
    // 个体差异重新抽样（不同 id → 不同 individual 数值）
    expect(JSON.stringify(child.individual)).not.toBe(JSON.stringify(src.individual))
  })
})

describe('M4 远缘杂交：野生一粒 × 山羊草 → 幼胚拯救 → 加倍 → 野生二粒（逐代稳定）', () => {
  it('跨物种杂交产幼胚（AB 不育）→ 加倍 AABB 部分不育 35% → 自交 5 代稳定可育 → 移栽试验田', () => {
    const s = fresh(11)
    buildLab(s, 4, 0)
    const einkorn = addLot(s, 'wildEinkorn', ['A'], 5)
    const goat = addLot(s, 'goatgrass', ['B'], 5)
    einkorn.genotype = makeGenotype(['A'], { SH: [0, 0] }) // 不落粒，方便留种
    goat.genotype = makeGenotype(['B'])
    const mother = grow(s, plantBed(s, einkorn.id).id, 4)
    const father = grow(s, plantBed(s, goat.id).id, 4)

    // 无实验室空皿位/无实验室时：先看有实验室 → 跨物种杂交产生幼胚培养物
    const kBefore = s.knowledge
    const cross = crossPlantLots(s, mother.id, father.id)
    expect(cross.ok).toBe(true)
    expect(cross.embryo).toBe(true)
    expect(cross.cultureId).toBeTruthy()
    expect(s.knowledge).toBe(kBefore - CROSS_KNOWLEDGE_COST)
    expect(mother.seedHarvested).toBe(true)
    // 不产种子批次，只产幼胚
    expect(cross.seeds).toBe(0)

    const lab = s.fields['4,0']!.lab!
    let c = lab.shelves.find((x) => x.id === cross.cultureId)!
    expect(c.kind).toBe('embryo')
    expect(c.ploidy).toBe('x')
    expect(c.fertilityProb).toBe(0)
    expect(Object.keys(c.genotype).sort()).toEqual(['A', 'B'])
    for (const genome of ['A', 'B']) {
      for (const pair of Object.values(c.genotype[genome]!)) expect(pair).toHaveLength(1)
    }
    expect(isFertile(c.genotype)).toBe(false)
    expect(canDoubleCulture(c)).toBe(true)

    // 幼胚拯救：跳过愈伤，接种→芽→根→成苗（失败/污染则另取一株重新杂交）
    const getEmbryoPlantlet = (): string => {
      for (let attempt = 0; attempt < 60; attempt++) {
        for (const x of [...lab.shelves]) {
          if (x.stage === 'dead' || x.stage === 'contaminated') discardCulture(s, 4, 0, x.id)
        }
        let active = lab.shelves.find((x) => x.kind === 'embryo' && (x.stage === 'inoculated' || x.stage === 'shoot' || x.stage === 'root'))
        if (!active) {
          const m2 = grow(s, plantBed(s, einkorn.id).id, 4)
          const nc = crossPlantLots(s, m2.id, father.id)
          if (!nc.ok) throw new Error(nc.reason)
          active = lab.shelves.find((x) => x.id === nc.cultureId)!
        }
        if (advanceToPlantlet(s, 4, 0, active.id)) return active.id
      }
      throw new Error('幼胚拯救未成苗')
    }
    const embryoPlantlet = getEmbryoPlantlet()
    c = lab.shelves.find((x) => x.id === embryoPlantlet)!
    expect(c.stage).toBe('plantlet')
    expect(c.day).toBeGreaterThan(1)

    // Lv2 加倍：失败/死亡就重新拿一株幼胚苗再试
    s.money = 500_000
    s.knowledge = 1_000_000
    expect(upgradeLab(s, 4, 0).ok).toBe(true)
    let res = colchicineCulture(s, 4, 0, c.id, 0.15, 18)
    let doubledCid: string | null = res.status === 'doubled' ? c.id : null
    for (let guard = 0; !doubledCid && guard < 40; guard++) {
      discardCulture(s, 4, 0, c.id)
      const nextCid = getEmbryoPlantlet()
      c = lab.shelves.find((x) => x.id === nextCid)!
      res = colchicineCulture(s, 4, 0, c.id, 0.15, 18)
      if (res.status === 'doubled') doubledCid = c.id
    }
    expect(doubledCid).toBeTruthy()
    expect(res.status).toBe('doubled')
    expect(res.polyploid).toBe(true)
    expect(res.dh).toBeFalsy()
    expect(c.ploidy).toBe('x')
    expect(isFertile(c.genotype)).toBe(true)
    expect(c.fertilityProb).toBeCloseTo(0.35, 2)
    expect(c.purity).toBe(100)
    expect(c.origin).toBe('cross')

    // 移栽到试验田空小区（(3,0) 紧邻实验室 (4,0)）
    expect(buildTrial(s, 3, 0).ok).toBe(true)
    const tr = transplantCulture(s, 4, 0, c.id, { kind: 'plot', x: 3, y: 0, plotIndex: 0, label: '' })
    expect(tr.ok).toBe(true)
    const emmerLike = s.plants[tr.plantId!]!
    expect(emmerLike.inTrial).toBe(true)
    expect(emmerLike.phenotype.fertilityProb).toBeCloseTo(0.35, 2)
    expect(emmerLike.phenotype.fertility).toBe(true)
    expect(emmerLike.phenotype.labels).toContain('部分不育 35%')

    // 自交逐代稳定：0.35 → 0.50 → 0.65 → 0.80 → 0.95 → 1.00
    const fps: number[] = []
    let cur = emmerLike
    for (let gen = 0; gen < 6; gen++) {
      grow(s, cur.id, 20)
      const harv = selfPlantLot(s, cur.id)
      expect(harv.ok).toBe(true)
      expect(harv.lotIds!.length).toBeGreaterThan(0)
      // 母本在试验田 → 后代先入试验田种子池；投产进主库后播下一代
      let lotIdNext = harv.lotIds![0]!
      if (cur.inTrial) {
        const prom = promoteTrialLot(s, 3, 0, lotIdNext)
        expect(prom.ok).toBe(true)
        lotIdNext = prom.lotId!
      }
      const lot = s.lots[lotIdNext]!
      const fp = lot.fertilityProb ?? 1
      fps.push(fp)
      cur = plantBed(s, lotIdNext)
    }
    expect(fps).toEqual([0.5, 0.65, 0.8, 0.95, 1, 1])
  })

  it('远缘杂交需要 Lv1 实验室且培养架有空皿位；否则拒绝', () => {
    const s = fresh(11)
    const einkorn = addLot(s, 'wildEinkorn', ['A'], 5)
    const goat = addLot(s, 'goatgrass', ['B'], 5)
    buildLab(s, 4, 0)
    const lab = s.fields['4,0']!.lab!
    const m = grow(s, plantBed(s, einkorn.id).id, 4)
    const f = grow(s, plantBed(s, goat.id).id, 4)
    // 暂时移走实验室
    const savedLabField = s.fields['4,0']!
    delete s.fields['4,0']
    const noLab = crossPlantLots(s, m.id, f.id)
    expect(noLab.ok).toBe(false)
    expect(noLab.reason).toContain('实验室')
    s.fields['4,0'] = savedLabField
    // 建了实验室但没空位
    lab.shelves = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}` })) as never
    const full = crossPlantLots(s, m.id, f.id)
    expect(full.ok).toBe(false)
    expect(full.reason).toContain('空皿位')
  })

  it('回交不支持跨物种（远缘请用杂交）', () => {
    const s = fresh(11)
    buildLab(s, 4, 0)
    const a = addLot(s, 'wildEinkorn', ['A'], 5)
    const b = addLot(s, 'goatgrass', ['B'], 5)
    const m = grow(s, plantBed(s, a.id).id, 4)
    const f = grow(s, plantBed(s, b.id).id, 4)
    const r = backcrossPlantLots(s, m.id, f.id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('回交需要同物种')
  })
})
