/** 可复现随机工具：所有随机性都从确定 seed 派生 */

export type Rng = () => number

/** 32 位字符串/数字哈希（cyrb53 简化版） */
export function hashString(str: string): number {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)) >>> 0
}

/** 数字哈希混合 */
export function mixSeed(a: number, b: number): number {
  let h = (Math.trunc(a) ^ 0x9e3779b9) >>> 0
  h = Math.imul(h ^ Math.trunc(b), 0x85ebca6b) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35) >>> 0
  h ^= h >>> 16
  return h >>> 0
}

/** mulberry32：返回 [0,1) */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createRng(seed: number | string): Rng {
  return mulberry32(typeof seed === 'string' ? hashString(seed) : seed >>> 0)
}

export function rngFor(worldSeed: number, ...keys: Array<string | number>): Rng {
  let h = hashString(String(worldSeed))
  for (const k of keys) {
    h = typeof k === 'number' ? mixSeed(h, k) : mixSeed(h, hashString(k))
  }
  return mulberry32(h)
}

export function randRange(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min)
}

/** 近似正态（3 次均匀平均），范围约 [-1,1] */
export function randNormalish(rng: Rng): number {
  return ((rng() + rng() + rng()) / 3) * 2 - 1
}

export function randInt(rng: Rng, min: number, maxInclusive: number): number {
  return Math.floor(randRange(rng, min, maxInclusive + 1))
}

export function pickOne<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length] as T
}
