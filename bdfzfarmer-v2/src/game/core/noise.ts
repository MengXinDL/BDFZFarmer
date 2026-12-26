import alea from 'alea'
import { createNoise2D } from 'simplex-noise'

/**
 * 温湿度双噪声（确定性：同一 worldSeed 永远得到同一世界）
 * - 湿度：小尺度斑块（约十几格），(noise+1)/2 → [0,1]
 * - 温度：大尺度气候带（约上百格），noise*2.5+1.5 → [-1,4)
 */

export const MOISTURE_SCALE = 0.0611278593659617
export const TEMPERATURE_SCALE = 0.00552341122384621

/** 湿度整形指数：>1 时把分布往 0.5（适中）集中，减少极干/极湿（v0.9） */
export const MOISTURE_CENTERING = 1.8

const TEMP_MIN = -1
const TEMP_MAX = 4
const MOISTURE_MAX = 0.999999999

/**
 * 湿度整形：raw ∈ [0,1] → 保持 0.5 不动，向中间压缩。
 * m' = 0.5 + 0.5 · sign(2raw-1) · |2raw-1|^1.8
 * 实测五档占比约：ARID 3.2% / DRY 19.3% / NORMAL 55.1% / WET 19.4% / FLOODED 3.0%
 */
export function shapeMoisture(raw: number): number {
  const t = raw * 2 - 1
  const shaped = 0.5 + 0.5 * Math.sign(t) * Math.abs(t) ** MOISTURE_CENTERING
  return clamp(shaped, 0, MOISTURE_MAX)
}

export interface WorldNoise {
  readonly seed: number
  getMoisture(x: number, y: number): number
  getTemperature(x: number, y: number): number
}

const cache = new Map<number, WorldNoise>()

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

export function createWorldNoise(seed: number): WorldNoise {
  const s = Math.trunc(seed) >>> 0
  const moistureRng = alea(`${s}:moisture`)
  const temperatureRng = alea(`${s}:temperature`)
  const moistureNoise = createNoise2D(moistureRng)
  const temperatureNoise = createNoise2D(temperatureRng)

  return {
    seed: s,
    getMoisture(x: number, y: number): number {
      const raw = (moistureNoise(x * MOISTURE_SCALE, y * MOISTURE_SCALE) + 1) / 2
      // 先整形（向适中集中），再夹到 [0,1) 保证 FLOODED 可命中
      return shapeMoisture(raw)
    },
    getTemperature(x: number, y: number): number {
      const v = temperatureNoise(x * TEMPERATURE_SCALE, y * TEMPERATURE_SCALE) * 2.5 + 1.5
      return clamp(v, TEMP_MIN, TEMP_MAX - 1e-9)
    },
  }
}

export function getWorldNoise(seed: number): WorldNoise {
  const s = Math.trunc(seed) >>> 0
  let n = cache.get(s)
  if (!n) {
    n = createWorldNoise(s)
    cache.set(s, n)
  }
  return n
}

export function getPosMoisture(seed: number, x: number, y: number): number {
  return getWorldNoise(seed).getMoisture(x, y)
}

export function getPosTemperature(seed: number, x: number, y: number): number {
  return getWorldNoise(seed).getTemperature(x, y)
}

/** 清空世界缓存（测试用） */
export function clearNoiseCache(): void {
  cache.clear()
}
