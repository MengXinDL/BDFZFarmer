import { describe, expect, it } from 'vitest'
import {
  cellInfo,
  cellKey,
  createInitialState,
  frontierCells,
  grantReward,
  GUIDE_STEPS,
  GUIDE_TOTAL_REWARD,
  guideStepDef,
  isFrontier,
  makeField,
  nextGuideStep,
  remainingGuideReward,
} from '@/game/core/state'
import { parseSave, serialize } from '@/game/core/save'
import { LAND_INFOS } from '@/game/config/landInfo'

describe('M1 状态与浮岛', () => {
  it('初始存档：主岛 (0,0) 红土地、主站中心、引导第一步', () => {
    const s = createInitialState()
    expect(s.version).toBe(2)
    const origin = s.fields[cellKey(0, 0)]!
    expect(origin.unlocked).toBe(true)
    expect(origin.info ?? LAND_INFOS[origin.landType]!.name).toBeDefined()
    expect(LAND_INFOS[origin.landType]!.name).toBe('红土地')
    expect(s.centers).toHaveLength(1)
    expect(s.centers[0]).toMatchObject({ x: 0, y: 0, tier: 1 })
    expect(s.tutorial.mode).toBe('guided')
    expect(s.tutorial.guideStep).toBe('pan')
    expect(s.money).toBe(0)
  })

  it('待购格是最初主岛的上下左右四格', () => {
    const s = createInitialState()
    const front = frontierCells(s)
    expect(front).toHaveLength(4)
    for (const c of front) expect(Math.abs(c.x) + Math.abs(c.y)).toBe(1)
    expect(isFrontier(s.fields, 1, 0)).toBe(true)
    expect(isFrontier(s.fields, 0, 0)).toBe(false)
    expect(isFrontier(s.fields, 2, 0)).toBe(false)
  })

  it('买下一格后待购圈扩展（3 新邻格，去重）', () => {
    const s = createInitialState()
    s.fields[cellKey(1, 0)] = makeField(s.worldSeed, 1, 0, Date.now())
    const front = frontierCells(s)
    const keys = new Set(front.map((c) => cellKey(c.x, c.y)))
    expect(front).toHaveLength(6) // 原左/上/下 + (2,0)/(1,1)/(1,-1)
    expect(keys.has('2,0')).toBe(true)
    expect(keys.has('1,1')).toBe(true)
    expect(keys.has('1,-1')).toBe(true)
    expect(keys.has('1,0')).toBe(false)
  })

  it('cellInfo：价格取最近中心、含地形、可买价为正且取整到 5', () => {
    const s = createInitialState()
    const info = cellInfo(s, 1, 0)
    expect(info.price % 1).toBe(0)
    expect(info.price).toBeGreaterThan(0)
    expect(info.center.id).toBe('center-0')
    expect(info.info.name.length).toBeGreaterThan(0)
    expect(info.landFactor).toBeGreaterThanOrEqual(0.75)
    expect(info.landFactor).toBeLessThanOrEqual(1.6)
  })
})

describe('引导配置与奖励', () => {
  it('M2 引导七步：平移 → 缩放 → 选中主岛 → 种下第一株 → 看单株 → 收第一茬 → 买第一块新岛', () => {
    expect(GUIDE_STEPS.map((s) => s.id)).toEqual([
      'pan',
      'zoom',
      'select-origin',
      'plant-seed',
      'view-card',
      'harvest-crop',
      'buy-neighbor',
    ])
    expect(guideStepDef('zoom').title).toBe('看仔细点')
    expect(guideStepDef('harvest-crop').title).toBe('收第一茬')
    expect(nextGuideStep('pan')).toBe('zoom')
    expect(nextGuideStep('select-origin')).toBe('plant-seed')
    expect(nextGuideStep('view-card')).toBe('harvest-crop')
    expect(nextGuideStep('harvest-crop')).toBe('buy-neighbor')
    expect(nextGuideStep('buy-neighbor')).toBeNull()
  })

  it('初始设置：成熟自动收割默认关（玩家点「收割」）', () => {
    expect(createInitialState().settings.autoHarvest).toBe(false)
  })

  it('引导总奖励 = 经费 4.2 万 + 种子袋 27 + 知识 1.1 万（v0.20 尺度）', () => {
    expect(GUIDE_TOTAL_REWARD).toEqual({
      money: 42000,
      knowledge: 11000,
      starterSeeds: 27,
      fastForwardTickets: 0,
    })
  })

  it('跳过引导只补发还没领过的步骤奖励，并同步进狗尾草种子批次', () => {
    const s = createInitialState()
    s.tutorial.guideRewarded = ['pan', 'zoom']
    const rest = remainingGuideReward(s.tutorial)
    expect(rest.money).toBe(30000)
    expect(rest.starterSeeds).toBe(27)
    expect(rest.knowledge).toBe(11000)
    grantReward(s, rest)
    expect(s.money).toBe(30000)
    expect(s.starterSeeds).toBe(43) // 初始 16 粒 + 引导奖励 27 粒
    expect(s.knowledge).toBe(11000)
    expect(s.lots['lot-0']!.count).toBe(43)
  })
})

describe('M1 存档（localStorage JSON 兼容）', () => {
  it('序列化 → 解析 往返一致（含新买浮岛与任务进度）', () => {
    const s = createInitialState(4321)
    s.fields[cellKey(1, 0)] = makeField(4321, 1, 0, 1700000000000)
    s.money = 160
    s.tutorial.mode = 'task'
    s.tutorial.introDone = true
    s.tutorial.tasks.T1 = 'active'
    const back = parseSave(serialize(s))
    expect(back).not.toBeNull()
    expect(back!.worldSeed).toBe(4321)
    expect(Object.keys(back!.fields).sort()).toEqual(['0,0', '1,0'])
    expect(back!.fields['1,0']!.unlockedAt).toBe(1700000000000)
    expect(back!.tutorial.mode).toBe('task')
    expect(back!.tutorial.tasks.T1).toBe('active')
    expect(back!.money).toBe(160)
  })

  it('拒绝非法/旧版本存档', () => {
    expect(parseSave('not json')).toBeNull()
    expect(parseSave(JSON.stringify({ version: 1 }))).toBeNull()
    expect(parseSave(JSON.stringify({ version: 2 }))).toBeNull() // 缺 worldSeed
  })
})
