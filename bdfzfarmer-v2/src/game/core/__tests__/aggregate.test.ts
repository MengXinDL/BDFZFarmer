import { describe, expect, it } from 'vitest'
import { AGGREGATE_ZOOM, AGG_HALF, buildAggregates, fieldCropSpecies } from '@/game/core/aggregate'
import { createInitialState, makeField } from '@/game/core/state'
import type { GameState } from '@/game/core/state'
import { plantFromLot } from '@/game/core/plants'
import { buildTrial, plantInPlot } from '@/game/core/breed'
import { makeGenotype } from '@/game/core/genetics'
import type { SeedLot } from '@/game/core/types'

function addField(s: GameState, x: number, y: number) {
  s.fields[`${x},${y}`] = makeField(s.worldSeed, x, y, 1)
}

function addLot(s: GameState, speciesId: string, count = 20): SeedLot {
  s.seq.lot += 1
  const id = `lot-${s.seq.lot}`
  const lot: SeedLot = {
    id,
    speciesId,
    genotype: makeGenotype(['A']),
    cytoplasm: 'N',
    transgenes: [],
    generation: 0,
    purity: 100,
    origin: 'import',
    count,
    mode: 'store',
  }
  s.lots[id] = lot
  return lot
}

describe('缩略视图聚合（v0.20）', () => {
  it('阈值 0.8：小于该缩放才进入聚合显示', () => {
    expect(AGGREGATE_ZOOM).toBe(0.8)
    expect(AGG_HALF).toBeLessThan(1)
  })

  it('相连且种相同作物的地块合成一个框；不同作物/不相连各自成区', () => {
    const s = createInitialState()
    s.lots['lot-0']!.count = 50
    addField(s, 1, 0)
    addField(s, 1, 1)
    addField(s, 2, 0)
    addField(s, 5, 0) // 不相连
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [2, 0], [5, 0]] as const) {
      expect(plantFromLot(s, x, y, 'lot-0').ok).toBe(true)
    }
    const aggs = buildAggregates(s)
    expect(aggs).toHaveLength(2)
    const big = aggs.find((a) => a.cellCount === 4)!
    expect(big).toBeTruthy()
    expect(big.speciesIds).toEqual(['foxtail'])
    expect(big.cells.map((c) => `${c.x},${c.y}`).sort()).toEqual(['0,0', '1,0', '1,1', '2,0'])
    // 中心 = 四格世界坐标均值
    expect(big.cx).toBeCloseTo(2, 6)
    expect(big.cz).toBeCloseTo(0.5, 6)
    // 4 格 L 形连通区外边界：4+... 周长计数 10 段
    expect(big.segments.length).toBe(10)
    expect(big.hasTrial).toBe(false)
    const single = aggs.find((a) => a.cellCount === 1)!
    expect(single.cells[0]).toEqual({ x: 5, y: 0 })
    expect(single.segments).toHaveLength(4)
  })

  it('同格多种作物 → 图标列出全部物种；与只有其中一种的相邻格不合并', () => {
    const s = createInitialState()
    s.lots['lot-0']!.count = 50
    const other = addLot(s, 'giantFoxtail')
    addField(s, 1, 0)
    addField(s, 2, 0)
    plantFromLot(s, 0, 0, 'lot-0')
    plantFromLot(s, 0, 0, other.id) // (0,0) 混种 2 种
    plantFromLot(s, 1, 0, 'lot-0')
    plantFromLot(s, 2, 0, 'lot-0')
    plantFromLot(s, 2, 0, other.id) // (2,0) 也混种 2 种，但不与 (0,0) 直接相连 → 各自成区
    const aggs = buildAggregates(s)
    // (1,0) 单种，与两侧都不同签 → 3 个区域
    expect(aggs).toHaveLength(3)
    const mixed = aggs.filter((a) => a.speciesIds.length === 2)
    expect(mixed).toHaveLength(2)
    expect(mixed[0]!.speciesIds).toEqual(['foxtail', 'giantFoxtail'])
  })

  it('试验田同样聚合；实验室不单独框选，只在相邻试验田中间挂小标志', () => {
    const s = createInitialState()
    s.money = 1_000_000
    s.lots['lot-0']!.count = 50
    addField(s, 1, 0)
    // (0,0) 试验田
    expect(buildTrial(s, 0, 0).ok).toBe(true)
    expect(plantInPlot(s, 0, 0, 0, 'lot-0').ok).toBe(true)
    // (1,0) 试验田（4 邻接，同作物 → 与 (0,0) 合并；其中 (1,0) 邻实验室）
    addField(s, 1, 0)
    expect(buildTrial(s, 1, 0).ok).toBe(true)
    expect(plantInPlot(s, 1, 0, 0, 'lot-0').ok).toBe(true)
    // (1,1) 实验室：不参与聚合，也不单独成框
    addField(s, 1, 1)
    s.fields['1,1']!.use = 'lab'
    const aggs = buildAggregates(s)
    expect(aggs).toHaveLength(1)
    const a = aggs[0]!
    expect(a.hasTrial).toBe(true)
    expect(a.cellCount).toBe(2)
    expect(a.speciesIds).toEqual(['foxtail'])
    // 只有 (1,0) 试验田四邻有实验室 → 一个标志，坐标 = 该试验田中心
    expect(a.labBadges).toHaveLength(1)
    expect(a.labBadges[0]).toEqual({ x: 2, z: 0 })
    // 实验室自身不被当作作物聚合
    expect(fieldCropSpecies(s, s.fields['1,1']!)).toEqual([])
  })
})
