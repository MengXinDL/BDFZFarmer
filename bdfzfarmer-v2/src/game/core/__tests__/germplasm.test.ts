import { describe, expect, it } from 'vitest'
import { createInitialState } from '@/game/core/state'
import { parseSave, serialize } from '@/game/core/save'
import {
  GERMPLASM_CATALOG,
  GERMPLASM_SEEDS,
  introduceGermplasm,
  isIntroduced,
  makeWildLot,
} from '@/game/core/germplasm'
import { getSpecies } from '@/game/config/species'
import { calcPurity } from '@/game/core/purity'

function rich(): ReturnType<typeof createInitialState> {
  const s = createInitialState()
  s.money = 1_000_000
  s.knowledge = 1_000_000
  return s
}

describe('种质资源库（除狗尾草外的野生物种来源）', () => {
  it('目录含 5 份野生种质（山羊草 / 节节麦 / 野生一粒 / 野生稻 / 杂草稻），各有知识与经费价格', () => {
    const ids = GERMPLASM_CATALOG.map((e) => e.speciesId)
    expect(ids).toEqual(['wildEinkorn', 'goatgrass', 'aegilopsTauschii', 'wildRice', 'weedyRice'])
    for (const e of GERMPLASM_CATALOG) {
      expect(e.costMoney).toBeGreaterThan(0)
      expect(e.costKnowledge).toBeGreaterThan(0)
      expect(e.seeds).toBe(GERMPLASM_SEEDS)
      expect(getSpecies(e.speciesId).name).toBeTruthy()
    }
    // 初始没有任何引进记录
    expect(createInitialState().germplasm).toEqual([])
  })

  it('资源不足拒绝且不扣费；足够时扣费并把 3 粒野生种子入主种子库', () => {
    const s = createInitialState()
    s.money = 0
    s.knowledge = 0
    const fail = introduceGermplasm(s, 'wildEinkorn')
    expect(fail.ok).toBe(false)
    expect(fail.reason).toContain('知识不够')
    expect(isIntroduced(s, 'wildEinkorn')).toBe(false)

    s.knowledge = 10_000
    s.money = 100
    const failMoney = introduceGermplasm(s, 'wildEinkorn')
    expect(failMoney.ok).toBe(false)
    expect(failMoney.reason).toContain('经费不够')
    expect(s.knowledge).toBe(10_000)
    expect(s.money).toBe(100)

    const ok = rich()
    const beforeLots = Object.keys(ok.lots).length
    const entry = GERMPLASM_CATALOG.find((e) => e.speciesId === 'goatgrass')!
    const res = introduceGermplasm(ok, 'goatgrass')
    expect(res.ok).toBe(true)
    expect(res.seeds).toBe(GERMPLASM_SEEDS)
    expect(ok.money).toBe(1_000_000 - entry.costMoney)
    expect(ok.knowledge).toBe(1_000_000 - entry.costKnowledge)
    expect(isIntroduced(ok, 'goatgrass')).toBe(true)
    expect(Object.keys(ok.lots)).toHaveLength(beforeLots + 1)
    const lot = ok.lots[res.lotId!]!
    expect(lot.speciesId).toBe('goatgrass')
    expect(lot.origin).toBe('import')
    expect(lot.count).toBe(3)
    expect(lot.generation).toBe(0)
    expect(lot.purity).toBe(100)
    expect(lot.genotype.B).toBeTruthy()
    expect(lot.name).toBeUndefined()
  })

  it('每个物种只能引进一次；未知物种拒绝', () => {
    const s = rich()
    expect(introduceGermplasm(s, 'goatgrass').ok).toBe(true)
    const again = introduceGermplasm(s, 'goatgrass')
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已经引进过')
    expect(isIntroduced(s, 'goatgrass')).toBe(true)

    const unknown = introduceGermplasm(s, 'breadWheat')
    expect(unknown.ok).toBe(false)
    expect(unknown.reason).toContain('没有这一份')
    // 未解锁物种不会被造出来
    expect(Object.values(s.lots).some((l) => l.speciesId === 'breadWheat')).toBe(false)
  })

  it('野生种子批次：全野生等位、纯合、纯度 100，可多次构造', () => {
    const lot = makeWildLot('lot-x', 'wildRice', 3)
    expect(lot.speciesId).toBe('wildRice')
    expect(lot.count).toBe(3)
    expect(lot.origin).toBe('import')
    expect(lot.purity).toBe(calcPurity(lot.genotype))
    expect(lot.purity).toBe(100)
    expect(lot.genotype.A!.SH).toEqual([1, 1]) // 野生落粒等位
  })

  it('存档往返保留已引进列表；旧存档缺字段解析为 []', () => {
    const s = rich()
    introduceGermplasm(s, 'wildEinkorn')
    introduceGermplasm(s, 'wildRice')
    const back = parseSave(serialize(s))!
    expect(back.germplasm).toEqual(['wildEinkorn', 'wildRice'])

    const legacy = JSON.parse(serialize(createInitialState())) as Record<string, unknown>
    delete legacy.germplasm
    const parsed = parseSave(JSON.stringify(legacy))!
    expect(parsed.germplasm).toEqual([])
  })
})
