/**
 * 数值展示格式（v0.20 经济膨胀 ×1000 后：金额/知识常达万级，统一用「万/亿」压缩，避免 HUD 溢出）
 */

/** 金额 / 知识等累计量：≥1 亿 → X.XX亿；≥1 万 → X.XX万；≥100 → 整数；小额保留 1 位小数 */
export function fmtAmount(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const v = Math.max(0, n)
  if (v >= 1e8) return `${(v / 1e8).toFixed(2)}亿`
  if (v >= 1e4) return `${(v / 1e4).toFixed(v >= 1e6 ? 1 : 2)}万`
  if (v >= 100) return String(Math.floor(v))
  const r = Math.round(v * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

/** 每秒产出速率（¥/秒、知识/秒）：大数压缩，小数保留到 3 位 */
export function fmtRate(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const v = Math.abs(n)
  if (v >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
  if (v >= 1e4) return `${(n / 1e4).toFixed(2)}万`
  if (v >= 100) return n.toFixed(0)
  if (v >= 10) return n.toFixed(1)
  if (v >= 0.1) return n.toFixed(2)
  return n.toFixed(3)
}
