import type { SpeciesDef } from '@/game/core/types'

/**
 * 14 个物种（见设计文档 §6.9）
 * 数值为 v0.20 尺度（麦子为基本单位）：最适环境下 base.yield = 每个「一单元」对象每秒货币
 * （v0.19 ×1000；一格 4×4=16 单元麦子满格 16 万株 = 一亩）。
 * plantsPerUnit 表示每个对象代表的真实株数当量：大田密植作物 10000 株/单元，
 * 果树等单株管理作物约 1000 株/单元（缺省 1000，占千株麦子地）。
 * base.seedYield 保持按「粒」：1 粒种子 = 1 个播种单元，种子经济不随货币膨胀。
 */
export const SPECIES: Record<string, SpeciesDef> = {
  foxtail: {
    id: 'foxtail',
    name: '狗尾草',
    rarity: 'common',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 56, seedYield: 0.009, growthDays: 4, height: 60 },
    temp: { lo: 0.5, mid: 1.4, hi: 2.5 },
    moist: { lo: 0.2, mid: 0.48, hi: 0.78 },
    description: '野生狗尾草，本站的起点种质；小粒、易落粒，但适应力强。',
  },
  giantFoxtail: {
    id: 'giantFoxtail',
    name: '大狗尾草',
    rarity: 'common',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 178, seedYield: 0.02, growthDays: 5, height: 90 },
    temp: { lo: 0.5, mid: 1.45, hi: 2.6 },
    moist: { lo: 0.18, mid: 0.46, hi: 0.78 },
    description: '由狗尾草多代选择而来：大穗、大粒、不落粒的驯化型。',
  },
  goatgrass: {
    id: 'goatgrass',
    name: '山羊草',
    rarity: 'uncommon',
    genomes: ['B'],
    plantsPerUnit: 10000,
    base: { yield: 44, seedYield: 0.007, growthDays: 5, height: 50 },
    temp: { lo: 0.1, mid: 1.2, hi: 2.3 },
    moist: { lo: 0.12, mid: 0.32, hi: 0.62 },
    description: '拟斯卑尔脱山羊草：B 染色体组供体，与一粒小麦远缘杂交可合成二粒小麦。',
  },
  aegilopsTauschii: {
    id: 'aegilopsTauschii',
    name: '节节麦',
    rarity: 'uncommon',
    genomes: ['D'],
    plantsPerUnit: 10000,
    base: { yield: 39, seedYield: 0.006, growthDays: 5, height: 45 },
    temp: { lo: 0.1, mid: 1.3, hi: 2.4 },
    moist: { lo: 0.08, mid: 0.28, hi: 0.58 },
    description: '粗山羊草（节节麦）：D 染色体组供体，普通小麦起源的最后一块拼图。',
  },
  wildEinkorn: {
    id: 'wildEinkorn',
    name: '野生一粒小麦',
    rarity: 'uncommon',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 67, seedYield: 0.011, growthDays: 5, height: 80 },
    temp: { lo: 0.3, mid: 1.3, hi: 2.3 },
    moist: { lo: 0.15, mid: 0.38, hi: 0.68 },
    description: '野生一粒小麦（AA）：穗小易落粒，是小麦驯化链的 A 组起点。',
  },
  einkorn: {
    id: 'einkorn',
    name: '一粒小麦',
    rarity: 'rare',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 144, seedYield: 0.02, growthDays: 5, height: 95 },
    temp: { lo: 0.35, mid: 1.35, hi: 2.4 },
    moist: { lo: 0.15, mid: 0.38, hi: 0.68 },
    description: '驯化型一粒小麦：不落粒、粒大，但仍是二倍体。',
  },
  wildEmmer: {
    id: 'wildEmmer',
    name: '野生二粒小麦',
    rarity: 'rare',
    genomes: ['A', 'B'],
    plantsPerUnit: 10000,
    base: { yield: 244, seedYield: 0.031, growthDays: 6, height: 100 },
    temp: { lo: 0.35, mid: 1.4, hi: 2.5 },
    moist: { lo: 0.15, mid: 0.4, hi: 0.72 },
    description: '异源四倍体野生二粒（AABB）：野生一粒 × 山羊草的不育 F1 经加倍而来，刚合成时部分不育。',
  },
  emmer: {
    id: 'emmer',
    name: '二粒小麦',
    rarity: 'rare',
    genomes: ['A', 'B'],
    plantsPerUnit: 10000,
    base: { yield: 444, seedYield: 0.05, growthDays: 6, height: 110 },
    temp: { lo: 0.35, mid: 1.4, hi: 2.5 },
    moist: { lo: 0.14, mid: 0.4, hi: 0.72 },
    description: '驯化型二粒小麦（AABB）：粒大、不落粒，是小麦驯化与 D 组渗入的桥梁。',
  },
  breadWheat: {
    id: 'breadWheat',
    name: '普通小麦',
    rarity: 'epic',
    genomes: ['A', 'B', 'D'],
    plantsPerUnit: 10000,
    base: { yield: 944, seedYield: 0.089, growthDays: 7, height: 100 },
    temp: { lo: 0.3, mid: 1.4, hi: 2.6 },
    moist: { lo: 0.15, mid: 0.4, hi: 0.72 },
    description: '异源六倍体普通小麦（AABBDD）：二粒小麦 × 节节麦加倍合成，三组各自配对后稳定可育。',
  },
  wildRice: {
    id: 'wildRice',
    name: '野生稻',
    rarity: 'uncommon',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 78, seedYield: 0.013, growthDays: 6, height: 100 },
    temp: { lo: 1.1, mid: 2.1, hi: 3.2 },
    moist: { lo: 0.45, mid: 0.8, hi: 1.0000001 },
    description: '普通野生稻：喜温喜水，是栽培稻的祖先。',
  },
  weedyRice: {
    id: 'weedyRice',
    name: '杂草稻',
    rarity: 'uncommon',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 56, seedYield: 0.011, growthDays: 6, height: 110 },
    temp: { lo: 1.0, mid: 2.0, hi: 3.1 },
    moist: { lo: 0.4, mid: 0.75, hi: 1.0000001 },
    description: '野生近缘分离系：落粒强、分蘖多，可用于导入抗逆基因。',
  },
  indica: {
    id: 'indica',
    name: '籼稻',
    rarity: 'rare',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 356, seedYield: 0.044, growthDays: 6, height: 105 },
    temp: { lo: 1.5, mid: 2.4, hi: 3.3 },
    moist: { lo: 0.5, mid: 0.8, hi: 1.0000001 },
    description: '籼稻：耐热耐湿、长粒，适合温暖湿润的浮岛。',
  },
  japonica: {
    id: 'japonica',
    name: '粳稻',
    rarity: 'rare',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 333, seedYield: 0.044, growthDays: 7, height: 95 },
    temp: { lo: 0.6, mid: 1.6, hi: 2.6 },
    moist: { lo: 0.45, mid: 0.78, hi: 1.0000001 },
    description: '粳稻：耐寒、短粒，适合温带偏凉气候。',
  },
  hybridRice: {
    id: 'hybridRice',
    name: '粳籼杂交稻',
    rarity: 'epic',
    genomes: ['A'],
    plantsPerUnit: 10000,
    base: { yield: 511, seedYield: 0.05, growthDays: 6.5, height: 105 },
    temp: { lo: 0.9, mid: 2.0, hi: 3.1 },
    moist: { lo: 0.45, mid: 0.8, hi: 1.0000001 },
    description: '籼 × 粳的亚种间杂交稻：F1 具杂种优势，F2 会分离；后期可用不育系制种。',
  },
}

export const SPECIES_IDS = Object.keys(SPECIES)

export function getSpecies(id: string): SpeciesDef {
  const s = SPECIES[id]
  if (!s) throw new Error(`未知物种: ${id}`)
  return s
}
