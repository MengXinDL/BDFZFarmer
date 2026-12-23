/** 温度带 / 湿度带 / 25 种土地类型（位编码），沿用 react 分支的数据设计 */

export enum Temperatures {
  NONE = 0,
  FROZEN = 1 << 0,
  COLD = 1 << 1,
  WARM = 1 << 2,
  HOT = 1 << 3,
  BURNING = 1 << 4,
}

export enum Moistures {
  NONE = 0,
  ARID = 1 << 0,
  DRY = 1 << 1,
  NORMAL = 1 << 2,
  WET = 1 << 3,
  FLOODED = 1 << 4,
}

export enum LandTypes {
  NONE = 0,

  FROZEN_ARID = (1 << 16) | 1,
  FROZEN_DRY = (1 << 16) | 2,
  FROZEN_NORMAL = (1 << 16) | 4,
  FROZEN_WET = (1 << 16) | 8,
  FROZEN_FLOODED = (1 << 16) | 16,

  COLD_ARID = (1 << 17) | 1,
  COLD_DRY = (1 << 17) | 2,
  COLD_NORMAL = (1 << 17) | 4,
  COLD_WET = (1 << 17) | 8,
  COLD_FLOODED = (1 << 17) | 16,

  WARM_ARID = (1 << 18) | 1,
  WARM_DRY = (1 << 18) | 2,
  WARM_NORMAL = (1 << 18) | 4,
  WARM_WET = (1 << 18) | 8,
  WARM_FLOODED = (1 << 18) | 16,

  HOT_ARID = (1 << 19) | 1,
  HOT_DRY = (1 << 19) | 2,
  HOT_NORMAL = (1 << 19) | 4,
  HOT_WET = (1 << 19) | 8,
  HOT_FLOODED = (1 << 19) | 16,

  BURNING_ARID = (1 << 20) | 1,
  BURNING_DRY = (1 << 20) | 2,
  BURNING_NORMAL = (1 << 20) | 4,
  BURNING_WET = (1 << 20) | 8,
  BURNING_FLOODED = (1 << 20) | 16,
}

export interface ILand {
  position: [number, number]
  type: LandTypes
  moisture: number
  temperature: number
}

export interface ILandInfo {
  color: number
  name: string
  description: string
}

export const MOISTURE_RANGE: Record<Exclude<Moistures, Moistures.NONE>, [number, number]> = {
  [Moistures.ARID]: [0, 0.2],
  [Moistures.DRY]: [0.2, 0.4],
  [Moistures.NORMAL]: [0.4, 0.6],
  [Moistures.WET]: [0.6, 0.8],
  [Moistures.FLOODED]: [0.8, 1.0000001],
}

export const TEMPERATURE_RANGE: Record<Exclude<Temperatures, Temperatures.NONE>, [number, number]> = {
  [Temperatures.FROZEN]: [-1, 0],
  [Temperatures.COLD]: [0, 1],
  [Temperatures.WARM]: [1, 2],
  [Temperatures.HOT]: [2, 3],
  [Temperatures.BURNING]: [3, 4],
}

export const TEMPERATURE_NAMES: Record<Exclude<Temperatures, Temperatures.NONE>, string> = {
  [Temperatures.FROZEN]: '极寒',
  [Temperatures.COLD]: '寒冷',
  [Temperatures.WARM]: '温暖',
  [Temperatures.HOT]: '炎热',
  [Temperatures.BURNING]: '灼热',
}

export const MOISTURE_NAMES: Record<Exclude<Moistures, Moistures.NONE>, string> = {
  [Moistures.ARID]: '干旱',
  [Moistures.DRY]: '干燥',
  [Moistures.NORMAL]: '适中',
  [Moistures.WET]: '潮湿',
  [Moistures.FLOODED]: '水浸',
}
