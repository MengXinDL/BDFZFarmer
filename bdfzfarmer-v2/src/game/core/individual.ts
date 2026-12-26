import type { Environment, IndividualTraits } from './types'
import { hashString, mixSeed, randNormalish, randRange, rngFor, type Rng } from './rng'

/**
 * 每株独特个体差异（设计文档 §6.4）
 * 全部由 hash(worldSeed, plantId) 确定性生成：同一存档刷新后完全复现。
 */

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export interface IndividualOptions {
  /** 组培快繁来源单株（无性系） */
  cloneOf?: string
}

export function makeIndividual(
  worldSeed: number,
  plantId: string,
  opts: IndividualOptions = {},
): IndividualTraits {
  const rng: Rng = rngFor(worldSeed, plantId, 'individual')

  const signed = (min: number, max: number) => randNormalish(rng) * randRange(rng, min, max)

  const polygenes = {
    yield: signed(0.05, 0.15),
    seedYield: signed(0.05, 0.15),
    grainWeight: signed(0.05, 0.15),
    height: signed(0.05, 0.15),
    days: signed(0.05, 0.15),
  }

  // 格内 3×3 微位置：靠边稍干/稍凉一些，邻株竞争略微压低长势
  const cellX = Math.floor(rng() * 3) - 1
  const cellY = Math.floor(rng() * 3) - 1
  const microEnv = {
    temp: cellX * 0.02 + randRange(rng, -0.01, 0.01),
    moist: cellY * 0.015 + randRange(rng, -0.01, 0.01),
  }

  return {
    seed: mixSeed(hashString(plantId), worldSeed),
    polygenes,
    vigor: randRange(rng, 0.9, 1.1),
    heightBias: randRange(rng, 0.92, 1.08),
    daysBias: randRange(rng, -1, 1),
    colorShade: clamp(0.5 + randNormalish(rng) * 0.5, 0, 1),
    microEnv,
    somaMutations: [],
    cloneOf: opts.cloneOf,
  }
}

/** 把个体微环境叠加到格子环境上（返回实际用于表型计算的环境） */
export function effectiveEnv(env: Environment, individual: Pick<IndividualTraits, 'microEnv'>): Environment {
  return {
    temp: env.temp + individual.microEnv.temp,
    moist: clamp(env.moist + individual.microEnv.moist, 0, 1),
    pestPressure: env.pestPressure,
    diseasePressure: env.diseasePressure,
  }
}

/** 测试/展示用：完全中性的个体（无微效偏差） */
export function neutralIndividual(): IndividualTraits {
  return {
    seed: 0,
    polygenes: { yield: 0, seedYield: 0, grainWeight: 0, height: 0, days: 0 },
    vigor: 1,
    heightBias: 1,
    daysBias: 0,
    colorShade: 0.5,
    microEnv: { temp: 0, moist: 0 },
    somaMutations: [],
  }
}
