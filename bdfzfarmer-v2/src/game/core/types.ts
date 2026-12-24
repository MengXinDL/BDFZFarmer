// BDFZFarmer 2.0 — 核心数据类型（M0 内核）
// 纯类型与接口，不依赖 Vue / Three / DOM，便于 vitest 直接测试。

/** 等位基因编码（每个位点内部自定含义，见 config/loci.ts） */
export type Allele = number

/** 位点基因型：单拷贝（单倍/单价）或双拷贝 */
export type LocusGenotype = [Allele] | [Allele, Allele]

/** 一个染色体组：位点 id -> 基因型 */
export type Genome = Record<string, LocusGenotype>

/** 整株/批次的基因型：染色体组名 -> 该组全部位点 */
export type Genotype = Record<string, Genome>

/** 可复现随机数发生器（返回 [0,1)） */
export type Rng = () => number

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

export interface SpeciesDef {
  id: string
  name: string
  rarity: Rarity
  /** 染色体组：['A'](2x) / ['A','B'](4x) / ['A','B','D'](6x) */
  genomes: string[]
  /**
   * 每个显示/播种的「一单元」代表多少真实株（株数当量）。
   * v0.20：麦子为基本单位，大田密植作物 10000 株/单元（4×4=16 单元满格 = 16 万株 ≈ 一亩）；
   * 果树等单株管理作物约 1000 株/单元（一颗果树占地抵千株麦子）；缺省按 1000。
   */
  plantsPerUnit?: number
  base: {
    /** 最适环境下每株每秒产出的货币 */
    yield: number
    /** 最适环境下每株每秒产出的种子数 */
    seedYield: number
    /** 最适环境下从种下到成熟的游戏日 */
    growthDays: number
    /** 基准株高（cm） */
    height: number
  }
  /** 温度响应区间（噪声温标 [-1,4)） */
  temp: { lo: number; mid: number; hi: number }
  /** 湿度响应区间（[0,1]） */
  moist: { lo: number; mid: number; hi: number }
  description: string
}

/** 单等位基因对表型的影响（加性位点按拷贝累加；显/隐性位点取表达等位基因的效果） */
export interface GeneEffects {
  /** 产量加成（比例，0.2 = +20%） */
  yieldPct?: number
  /** 种子产量加成（比例） */
  seedYieldPct?: number
  /** 熟期修正（游戏日，负=早熟） */
  growthDays?: number
  /** 株高修正（比例） */
  heightPct?: number
  /** 温度响应下界/最适点/上界修正 */
  tempLo?: number
  tempMid?: number
  tempHi?: number
  /** 湿度响应下界/最适点/上界修正 */
  moistLo?: number
  moistMid?: number
  moistHi?: number
  /** 耐盐 0~1 */
  saltTolerance?: number
  /** 抗虫 0~1 */
  pestResistance?: number
  /** 抗病 0~1 */
  diseaseResistance?: number
  /** 落粒性（显性等位为 true 则落粒） */
  shatter?: boolean
  /** 粒色：white | red | black */
  grainColor?: GrainColor
  /** 糯性 */
  waxy?: boolean
  /** 有芒 */
  awn?: boolean
  /** 恢复基因 Rf（CMS 恢复） */
  restorer?: boolean
  /** 核雄性不育（msms 纯合时表达） */
  maleSterile?: boolean
}

export type GrainColor = 'white' | 'red' | 'black'

export interface AlleleDef {
  code: Allele
  symbol: string
  name: string
  effects: GeneEffects
  /** 显性位点：数值越大越显性（多等位如粒色 白<红<黑） */
  dominance?: number
  /** 隐性位点：true=显性等位，false=隐性等位（纯合隐性时表达） */
  dominant?: boolean
}

export type LocusKind = 'additive' | 'dominant' | 'recessive'

export interface LocusDef {
  id: string
  name: string
  kind: LocusKind
  alleles: AlleleDef[]
}

/** 转基因插入事件（不占常规位点，按插入拷贝分离） */
export interface TransgeneEvent {
  id: string
  gene: TransgeneGene
  copyNumber: number
  expressed: boolean
  generation: number
}

export type TransgeneGene = 'Bt' | 'EPSPS' | 'DREB' | 'R'

export interface TransgeneDef {
  gene: TransgeneGene
  name: string
  effects: {
    pestResistance?: number
    diseaseResistance?: number
    tempLo?: number
    moistLo?: number
    herbicideSave?: boolean
  }
  description: string
}

export type Cytoplasm = 'N' | 'S'

// ---------- 实验室（M4：组培流程） ----------

/** 培养基配方：愈伤诱导 / 芽分化 / 生根 / 通用 */
export type MediumRecipe = 'callus' | 'shoot' | 'root' | 'universal'

export interface Medium {
  base: 'MS'
  recipe: MediumRecipe
  /** 2,4-D / NAA mg/L（促愈伤） */
  auxin: number
  /** 6-BA mg/L（促芽） */
  cytokinin: number
  /** 蔗糖 g/L */
  sucrose: number
  /** 琼脂 g/L */
  agar: number
}

/** 外植体/培养类型：花药（单倍体）、茎尖快繁（无性系）、幼胚拯救（远缘杂交） */
export type CultureKind = 'anther' | 'shootTip' | 'embryo'

export type CultureStage =
  | 'inoculated'
  | 'callus'
  | 'shoot'
  | 'root'
  | 'plantlet'
  | 'contaminated'
  | 'dead'

export type CultureOrigin = SeedLot['origin']

/** 培养皿/瓶：一个皿位一个 Culture（记录来源、基因型、倍性、培养基、阶段、天数、污染） */
export interface Culture {
  id: string
  kind: CultureKind
  sourcePlantId: string
  sourceSpeciesId: string
  /** 展示用来源（如「狗尾草 #p3」「野生一粒 #p5 × 山羊草 #p6」） */
  sourceLabel: string
  genotype: Genotype
  cytoplasm: Cytoplasm
  transgenes: TransgeneEvent[]
  fertilityProb: number
  purity: number
  purityLocked?: boolean
  generation: number
  parents?: [string, string]
  backgroundRecovery?: number
  origin: CultureOrigin
  /** 倍性标签：n=单倍体苗；2n=双单倍体/正常可育；x=多倍体/异源杂种（需加倍） */
  ploidy: 'n' | '2n' | 'x'
  /** 已经过秋水仙素加倍成功 */
  doubled?: boolean
  medium: Medium
  stage: CultureStage
  /** 已培养游戏日 */
  day: number
  /** 进入当前阶段时的 day（用于计算剩余时长） */
  stageAt: number
  /** 污染风险 0~1（接种消毒质量 + 温度累积） */
  contamination: number
  /** 最近一次做「按日污染判定」的整数日 */
  lastCheckDay: number
  /** 茎尖快繁（无性系） */
  clone: boolean
  /** 来源植株在试验田时记录（用于运送/溯源展示） */
  inTrial?: boolean
}

export interface LabLogEntry {
  day: number
  text: string
  tone?: 'info' | 'success' | 'warn'
}

/** 实验室「小田地」：若干单株育苗床位（选变异单株、扩繁留种） */
export interface SmallFieldState {
  beds: Array<string | null>
}

export interface LabState {
  level: 1 | 2 | 3 | 4
  shelves: Culture[]
  /** 实验室小田地（单株床位；旧存档缺省时按容量补齐） */
  smallField?: SmallFieldState
  /** 培养温度（18~30℃，连续）与光周期（0~24h，连续） */
  settings: { temp: number; photoperiod: number }
  /** 配液台当前选用的培养基配方（接种时按它扣耗材） */
  recipe: MediumRecipe
  /** 最近动态（最多保留 10 条） */
  log?: LabLogEntry[]
  /** 统计（任务/成就用） */
  stats: { media: number; inoculated: number; plantlets: number; transplanted: number; doubled: number; embryos: number }
}

// ---------- 个体差异（每株独有） ----------

export interface MicroEnv {
  /** 3×3 微位温度偏差（温标单位） */
  temp: number
  /** 3×3 微位湿度偏差 */
  moist: number
}

export interface SomaMutation {
  genome: string
  locus: string
  from: Allele
  to: Allele
  atDay: number
}

export interface IndividualTraits {
  /** 由 hash(worldSeed, plantId) 派生，本株所有随机流用 */
  seed: number
  /** 微效多基因：比例偏差，均落在 ±0.05~0.15 内 */
  polygenes: {
    yield: number
    seedYield: number
    grainWeight: number
    height: number
    days: number
  }
  /** 生长势 0.9~1.1 */
  vigor: number
  /** 株高个体偏差（乘性，约 0.92~1.08） */
  heightBias: number
  /** 熟期个体偏差（±0.5~1 游戏日） */
  daysBias: number
  /** 粒色深浅 0~1（0.5 为中性） */
  colorShade: number
  microEnv: MicroEnv
  somaMutations: SomaMutation[]
  /** 组培快繁来源（无性系） */
  cloneOf?: string
}

// ---------- 种子批次 / 植株 ----------

export interface SeedLot {
  id: string
  speciesId: string
  genotype: Genotype
  cytoplasm: Cytoplasm
  transgenes: TransgeneEvent[]
  /** 多倍体部分不育：缺省按倍性算；新合成多倍体 0.2~0.6 逐代↑ */
  fertilityProb?: number
  generation: number
  /** 父/母本单株 ID（自交=同一） */
  parents?: [string, string]
  /** 回交后代：轮回亲本背景占比 0~1 */
  backgroundRecovery?: number
  /** 纯度 0~100 */
  purity: number
  /** DH/加倍系 100% 锁定 */
  purityLocked?: boolean
  origin:
    | 'self'
    | 'cross'
    | 'backcross'
    | 'dh'
    | 'haploid'
    | 'mutagen'
    | 'transgenic'
    | 'fusion'
    | 'clone'
    | 'import'
  count: number
  mode: 'store' | 'sell'
  /** 投产时命名的批次名（主库种子；未命名为 undefined） */
  name?: string
}

/** 试验田独立种子池批次：不自动进主种子库，需「投入生产」命名后才进库 */
export interface TrialPoolLot extends SeedLot {
  /** 默认名（如 TH(1,0)-A1-01），投产时可沿用或另起名 */
  defaultName: string
  /** 来源小区序号 */
  sourcePlot: number
}

export interface PlantState {
  id: string
  lotId: string
  speciesId: string
  genotype: Genotype
  cytoplasm: Cytoplasm
  transgenes: TransgeneEvent[]
  fertilityProb: number
  individual: IndividualTraits
  generation: number
  /** 所在浮岛格坐标 */
  x: number
  y: number
  /** 所属品系纯度快照 0~100 */
  purity: number
  /** 0~1 生长进度 */
  growth: number
  stage: 'seedling' | 'growing' | 'mature' | 'dead' | 'shattered'
  phenotype: Phenotype
  /** 成熟后累积的种子数（M3 收种用） */
  seedAccum: number
  /** 普通农田格内株位序号 0..15（4×4，空位 null）；试验田/旧数据可缺省 */
  slotInField?: number
  /** 已累计产出的经费 */
  earned: number
  /** 回交背景回收率 0~1（来自批次的轮回亲本背景占比） */
  backgroundRecovery?: number
  /** 是否种在试验田小区里（不产经费，只出数据与种子） */
  inTrial?: boolean
  /** 试验田小区代表的品系群体株数（不逐株模拟，按品系平均表现） */
  population?: number
  /** 是否种在实验室小田地的单株床位里（可选可育、可留种扩繁，不产经费） */
  inLabBed?: boolean
  /** 实验室小田地床位序号 */
  labBed?: number
  /** 试验田内的小区序号 */
  plotIndex?: number
  /** 小区内第几株 */
  slotInPlot?: number
  /** 是否已收种/留种过（每株一次） */
  seedHarvested?: boolean
  selected?: boolean
}

// ---------- 表型 ----------

/** 病虫害爆发事件（持续若干游戏日，压力 0~1） */
export interface Outbreak {
  startedDay: number
  untilDay: number
  pressure: number
  /** 爆发起点地块（按曼哈顿距离向外扩散衰减）；旧存档缺省按全图同压处理 */
  ox?: number
  oy?: number
}

export interface OutbreakState {
  pest: Outbreak | null
  disease: Outbreak | null
}

/** 试验田小区（每小区播一个品系，多株并排） */
export interface TrialPlot {
  index: number
  lotId?: string
  plantIds: string[]
}

/** 试验田状态（挂在 FieldState.trial 上；4/8/16 小区随等级） */
export interface TrialState {
  level: number
  plots: TrialPlot[]
  /** 本试验田独立的种子暂存池（留种只进这里，不进球库） */
  pool?: TrialPoolLot[]
}

export interface Environment {
  /** 温度原值（噪声温标 [-1,4)） */
  temp: number
  /** 湿度原值 [0,1] */
  moist: number
  /** 虫害压力 0~1（事件脉冲；缺省 0） */
  pestPressure?: number
  /** 病害压力 0~1 */
  diseasePressure?: number
}

export interface PhenotypeOptions {
  cytoplasm?: Cytoplasm
  transgenes?: TransgeneEvent[]
  /** 多倍体部分不育系数（缺省按倍性算） */
  fertilityProb?: number
  /** 显式纯度（缺省由基因型算；芽变可降低） */
  purity?: number
  /** 亲本纯度 → 杂种优势（%）：不再只看 F1，凡基因型杂合就有优势（自交/同系交配会掉优势） */
  isF1?: boolean
}

export interface Appearance {
  /** 3D 株高缩放 = height / 物种基准株高 */
  heightScale: number
  /** 粒色十六进制（受 colorShade 影响深浅） */
  grainColorHex: string
  awn: boolean
  /** 叶片健康度 1 - pestDamage */
  leafHealth: number
  /** 病斑 0~1 = diseaseDamage */
  leafLesions: number
  /** 苗期大小/饱满度（vigor） */
  vigorScale: number
}

export interface Phenotype {
  yieldPerSec: number
  seedPerSec: number
  growthDays: number
  height: number
  /** 实际生效的温湿度响应区间（含耐寒/耐旱等位修正） */
  tempResp: { lo: number; mid: number; hi: number }
  moistResp: { lo: number; mid: number; hi: number }
  /** 当前环境温湿度响应系数（各自 0~1）与乘积 */
  envFactor: { temp: number; moist: number; combined: number }
  /** 本格过密引起的倒伏风险 0~1（仅普通农田；试验田为 0） */
  lodgingRisk: number
  /** 本株是否已倒伏（按个体确定性抽取；倒伏株产出/产种下降） */
  lodged: boolean
  /** 倍性可育（所有组双拷贝） */
  fertility: boolean
  /** 实际结实率系数（倍性 × 多倍体部分不育；奇倍体 ≤0.05） */
  fertilityProb: number
  /** 花粉可育（CMS/msms 雄性不育时 false：只能做母本） */
  pollenFertile: boolean
  pestResistance: number
  pestDamage: number
  diseaseResistance: number
  diseaseDamage: number
  purity: number
  heterosisPct: number
  shatter: boolean
  grainColor: GrainColor
  waxy: boolean
  awn: boolean
  appearance: Appearance
  labels: string[]
}
