<script setup lang="ts">
/**
 * 地块详情可折叠区：选中任意地块/虚影时，在操作条下方列出这块地及上面所有对象的完整数据。
 * 每个区块都可点击标题折叠/展开；引导期由 ActionBar 控制不渲染（保持引导简洁）。
 */
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellInfo, cellKey, neighbors4 } from '@/game/core/state'
import { getSpecies } from '@/game/config/species'
import {
  FIELD_LODGING_SAFE_UNITS,
  FIELD_SLOTS,
  fieldDensityFactor,
  fieldDiversityFactor,
  fieldLodgingRisk,
  fieldPlantIds,
  fieldPopulation,
  fieldPressureAt,
  fieldSlotIds,
  fieldSowingLabel,
  plantsPerUnitOf,
  remainingGrowthDays,
  stageYieldFactor,
  stationKnowledgePerSec,
  stationUpgradeCost,
} from '@/game/core/plants'
import { cropIconOf } from '@/game/config/cropIcons'
import { fmtAmount, fmtRate } from '@/game/config/format'
import type { PlantState } from '@/game/core/types'
import { trialUpgradeCost } from '@/game/core/breed'
import {
  KIND_SHORT,
  LAB_LEVEL_CAP,
  RECIPES,
  STAGE_LABEL,
  labShelfCapacity,
  labUpgradeCost,
} from '@/game/core/lab'
import { LAND_INFOS } from '@/game/config/landInfo'
import type { ILandInfo } from '@/game/core/landTypes'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

type FoldKey = 'cell' | 'crop' | 'station' | 'trial' | 'lab' | 'ghost'
// 桌面端默认展开；手机/矮屏默认折叠成标题行，避免一选中就盖住浮岛
const mq =
  typeof window !== 'undefined'
    ? window.matchMedia('(max-width: 860px), (max-height: 500px)')
    : null
const compact = mq?.matches ?? false
// 桌面：Teleport 到 body，避免被操作条的 transform 劫持 fixed 定位（右侧悬浮面板）；
// 窄屏/矮屏：不 teleport，作为操作条内的一排折叠标题行
const narrow = ref(compact)
function onMq(e: MediaQueryListEvent) {
  narrow.value = e.matches
}
mq?.addEventListener('change', onMq)
onBeforeUnmount(() => mq?.removeEventListener('change', onMq))
const folds = reactive<Record<FoldKey, boolean>>({
  cell: !compact,
  crop: !compact,
  station: !compact,
  trial: !compact,
  lab: !compact,
  ghost: !compact,
})
function toggle(k: FoldKey) {
  folds[k] = !folds[k]
}

const sel = computed(() => ui.selected)
// 其它面板（任务/设置/确认/单株卡/选种器/育种台/试验田）打开时隐藏，避免遮挡
const blocked = computed(
  () =>
    ui.introOpen ||
    ui.taskOpen ||
    ui.settingsOpen ||
    !!ui.confirm ||
    !!ui.plantCardId ||
    !!ui.seedPicker ||
    !!ui.breedPlantId ||
    ui.breedHub ||
    !!ui.trialPanel ||
    !!ui.trialScene ||
    !!ui.labScene
)
const field = computed(() => (sel.value ? game.fields[cellKey(sel.value.x, sel.value.y)] : undefined))
const info = computed(() => (sel.value ? cellInfo(game, sel.value.x, sel.value.y) : null))
const isGhost = computed(() => {
  const s = sel.value
  if (!s || field.value) return false
  return game.frontierSet.has(cellKey(s.x, s.y))
})

const plants = computed<PlantState[]>(() => {
  const f = field.value
  if (!f || f.use !== 'crop') return []
  return fieldPlantIds(f)
    .map((id) => game.plants[id])
    .filter((p): p is PlantState => !!p)
})
// 首株（详细数据默认展示它；其它株在列表里点开单株卡）
const plant = computed(() => plants.value[0])
const species = computed(() => (plant.value ? getSpecies(plant.value.speciesId) : undefined))
const ph = computed(() => plant.value?.phenotype)
const cropCount = computed(() => plants.value.length)
const cropSpeciesCount = computed(() => new Set(plants.value.map((p) => p.speciesId)).size)
const cropTitle = computed(() => {
  const sp = species.value
  if (!sp) return ''
  return cropSpeciesCount.value > 1 ? `${sp.name} 等 ${cropSpeciesCount.value} 品系` : sp.name
})
const cropEq = computed(() => (field.value ? fieldPopulation(game, field.value) : 0))
const cropUnit = computed(() => (plant.value ? plantsPerUnitOf(plant.value.speciesId) : 1000))
// v0.20：当前播种方式（稀植/常规/密植 + 单作/间行混种）、倒伏风险与单元示意
const guided = computed(() => game.tutorial.mode === 'guided')
const sowingLabel = computed(() => fieldSowingLabel(game, field.value))
const lodgingRiskPct = computed(() => Math.round(fieldLodgingRisk(field.value) * 100))
const lodgedCount = computed(() => plants.value.filter((p) => p.phenotype?.lodged).length)
const sowPips = computed(() =>
  fieldSlotIds(field.value).map((id) => {
    const p = id ? game.plants[id] : undefined
    return { filled: !!p, color: p ? cropIconOf(p.speciesId).color : '' }
  }),
)
function openSeedPickerMore() {
  const f = field.value
  if (f) ui.openSeedPicker(f.x, f.y)
}
function thinOne() {
  const f = field.value
  if (!f) return
  const res = game.thinField(f.x, f.y)
  if (!res.ok && res.reason) ui.toast(res.reason, 'warn')
}
const cropMature = computed(() => plants.value.filter((p) => p.stage === 'mature').length)
const cropSumYield = computed(() =>
  plants.value.reduce((acc, p) => acc + (p.phenotype?.yieldPerSec ?? 0), 0),
)
const cropSumEarned = computed(() => plants.value.reduce((acc, p) => acc + p.earned, 0))
const densityFactor = computed(() => fieldDensityFactor(field.value))
const diversityFactor = computed(() => (field.value ? fieldDiversityFactor(game, field.value) : 1))
// 本格实际病虫害压力（爆发扩散 × 疏密 × 间行多样性）
const pestPressurePct = computed(() => {
  const f = field.value
  return f ? Math.round(fieldPressureAt(game, f, 'pest') * 100) : 0
})
const diseasePressurePct = computed(() => {
  const f = field.value
  return f ? Math.round(fieldPressureAt(game, f, 'disease') * 100) : 0
})
function stageOf(p: PlantState): string {
  if (p.stage === 'mature') return '成熟'
  if (p.stage === 'seedling') return '苗期'
  if (p.stage === 'growing') return '生长期'
  return '枯死'
}
function spOf(p: PlantState) {
  return getSpecies(p.speciesId)
}
function openPlant(p: PlantState) {
  ui.openPlantCard(p.id)
}
const purityTone = computed(() => {
  const p = plant.value?.purity ?? 0
  return p >= 100 ? 'is-pure' : p >= 80 ? 'is-near' : 'is-mix'
})
const purityLabel = computed(() => {
  const p = plant.value?.purity ?? 0
  return p >= 100 ? '纯系' : p >= 80 ? '近纯' : '杂合/待纯化'
})
const stageLabel = computed(() => {
  const p = plant.value
  if (!p) return ''
  if (p.stage === 'mature') return '成熟'
  if (p.stage === 'seedling') return '苗期'
  if (p.stage === 'growing') return '生长期'
  return '枯死'
})
const remainText = computed(() => {
  const p = plant.value
  if (!p) return ''
  if (p.stage === 'mature') return `已成熟 · 种子累积 ${p.seedAccum.toFixed(2)} 粒`
  const d = remainingGrowthDays(p)
  return Number.isFinite(d) ? `剩余约 ${d.toFixed(1)} 游戏日成熟` : '环境不适，停止生长'
})
const cropTags = computed(() => (ph.value?.labels ?? []).filter((x) => x !== '落粒' && x !== '不落粒'))

const stationLevel = computed(() => field.value?.stationLevel ?? 1)
const stationRate = computed(() => stationKnowledgePerSec(stationLevel.value))
const stationNext = computed(() => stationKnowledgePerSec(stationLevel.value + 1))
const stationUpCost = computed(() => stationUpgradeCost(stationLevel.value))

const trial = computed(() => field.value?.trial)
const trialPlanted = computed(() => trial.value?.plots.filter((p) => p.plantIds.length > 0).length ?? 0)
const trialUpCost = computed(() => (trial.value ? trialUpgradeCost(trial.value.level) : 0))
const plotSummary = computed(() => {
  const t = trial.value
  if (!t) return []
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P']
  const cols = t.plots.length <= 4 ? 2 : 4
  return t.plots.map((p, i) => {
    const lot = p.lotId ? game.lots[p.lotId] : undefined
    const firstPid = p.plantIds[0]
    const sp = lot
      ? getSpecies(lot.speciesId)
      : firstPid && game.plants[firstPid]
        ? getSpecies(game.plants[firstPid]!.speciesId)
        : undefined
    const label = `${letters[i % cols] ?? '?'}${Math.floor(i / cols) + 1}`
    const mature = p.plantIds.filter((id) => game.plants[id]?.stage === 'mature').length
    return {
      index: p.index,
      label,
      name: sp?.name ?? '',
      count: p.plantIds.length,
      mature,
      purity: lot?.purity ?? game.plants[firstPid ?? '']?.purity,
    }
  })
})

// ---------- 实验室（M4） ----------
const lab = computed(() => (field.value?.use === 'lab' ? field.value.lab : undefined))
const labCap = computed(() => (lab.value ? labShelfCapacity(lab.value.level) : 0))
const labUpCost = computed(() => (lab.value ? labUpgradeCost(lab.value.level) : 0))
const labShelfSummary = computed(() =>
  (lab.value?.shelves ?? []).map((c) => ({
    id: c.id,
    kind: KIND_SHORT[c.kind],
    stage: STAGE_LABEL[c.stage],
    day: Math.floor(c.day * 10) / 10,
    recipe: RECIPES[c.medium.recipe].short,
    ploidy: c.ploidy,
    done: c.stage === 'plantlet',
    bad: c.stage === 'dead' || c.stage === 'contaminated',
  })),
)
const adjacentLabCount = computed(() => {
  const f = field.value
  if (!f) return 0
  return neighbors4(f.x, f.y).filter((n) => game.fields[cellKey(n.x, n.y)]?.use === 'lab').length
})

const useLabel = computed(() => {
  const f = field.value
  if (!f) return '待购'
  if (f.use === 'station') return '试验站'
  if (f.use === 'trial') return '试验田'
  if (f.use === 'lab') return '实验室'
  if (f.use === 'crop' || plant.value) return '作物'
  return '空地'
})

function colorHex(landType: number): string {
  return ((LAND_INFOS as Record<number, ILandInfo>)[landType]?.color ?? 0xffffff)
    .toString(16)
    .padStart(6, '0')
}
function landName(landType: number): string {
  return (LAND_INFOS as Record<number, ILandInfo>)[landType]?.name ?? '未知地形'
}
function landDesc(landType: number): string {
  return (LAND_INFOS as Record<number, ILandInfo>)[landType]?.description ?? ''
}
function fmtDays(sec: number): string {
  const d = sec / game.gameDaySeconds
  return d < 1 ? `${(d * 24).toFixed(1)} 游戏时` : `${d.toFixed(1)} 游戏日`
}
</script>

<template>
  <Teleport to="body" :disabled="narrow">
  <div v-if="sel && info && !blocked" class="fold-zone farm-panel" aria-label="地块详情">
    <!-- 地块本体 -->
    <section class="fold" :class="{ open: folds.cell }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.cell"
        aria-controls="fold-cell"
        @click="toggle('cell')"
      >
        <span class="fold-ico"><AppIcon name="star" :size="14" /></span>
        <span class="fold-t">地块</span>
        <span class="fold-s">
          ({{ sel.x }}, {{ sel.y }}) · {{ landName(info.landType) }} · {{ useLabel }}
        </span>
        <span class="fold-arrow" :class="{ closed: !folds.cell }">▾</span>
      </button>
      <div v-if="folds.cell" id="fold-cell" class="fold-body">
        <div class="kvs">
          <div><em>坐标</em><b>({{ sel.x }}, {{ sel.y }})</b></div>
          <div>
            <em>状态</em>
            <b>
              {{ isGhost ? '待购浮岛' : `已购 · ${useLabel}` }}
            </b>
          </div>
          <div>
            <em>地形</em>
            <b>
              <i class="swatch" :style="{ background: '#' + colorHex(info.landType) }"></i>
              {{ landName(info.landType) }}
            </b>
          </div>
          <div><em>温度</em><b>{{ info.temp.toFixed(2) }}</b></div>
          <div><em>湿度</em><b>{{ info.moist.toFixed(2) }}</b></div>
          <div><em>地价系数</em><b>×{{ info.landFactor.toFixed(2) }}</b></div>
          <div>
            <em>{{ isGhost ? '购买价' : '当前市价' }}</em>
            <b>¥{{ fmtAmount(info.price) }}</b>
          </div>
          <div v-if="isGhost"><em>最近站点</em><b>{{ info.center.name }}</b></div>
          <div v-else><em>购地时长</em><b>{{ field?.unlockedAt ? fmtDays((Date.now() - field.unlockedAt) / 1000) : '初始岛' }}</b></div>
        </div>
        <p class="fold-desc">{{ landDesc(info.landType) }}</p>
      </div>
    </section>

    <!-- 作物（4×4 共 16 个播种单元：一格=一亩，可疏可密 / 间行混种 / 调密度） -->
    <section v-if="plants.length && species && ph" class="fold" :class="{ open: folds.crop }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.crop"
        aria-controls="fold-crop"
        @click="toggle('crop')"
      >
        <span class="fold-ico"><AppIcon name="sprout" :size="14" /></span>
        <span class="fold-t">作物</span>
        <span class="fold-s">
          {{ cropTitle }} · {{ cropCount }}/{{ FIELD_SLOTS }} 单元 · 熟 {{ cropMature }}/{{ cropCount }} ·
          当量约 {{ cropEq }} 株
        </span>
        <span class="fold-arrow" :class="{ closed: !folds.crop }">▾</span>
      </button>
      <div v-if="folds.crop" id="fold-crop" class="fold-body">
        <!-- v0.20：当前播种方式 + 每亩播种量调整 + 倒伏 -->
        <div class="sow-box" role="group" aria-label="播种方式">
          <div class="sow-top">
            <b class="sow-title">当前播种方式</b>
            <span class="sow-label">{{ sowingLabel }}</span>
            <span class="sow-risk" :class="{ high: lodgingRiskPct > 0 }">
              倒伏风险 {{ lodgingRiskPct }}%
            </span>
          </div>
          <div class="sow-pips" :aria-label="`16 个播种单元，已种 ${cropCount} 个`">
            <i
              v-for="(pip, i) in sowPips"
              :key="i"
              class="sow-pip"
              :class="{ filled: pip.filled }"
              :style="pip.filled ? { background: pip.color } : undefined"
            />
            <span class="sow-count">{{ cropCount }}/{{ FIELD_SLOTS }} 单元 · 一格 = 一亩</span>
          </div>
          <div class="sow-actions">
            <button
              class="sow-btn"
              type="button"
              :disabled="guided || cropCount >= FIELD_SLOTS"
              :title="cropCount >= FIELD_SLOTS ? '本格 16 单元已满' : '打开选种器，按每亩播种量补种'"
              @click="openSeedPickerMore"
            >
              ＋ 补种
            </button>
            <button
              class="sow-btn sow-btn--thin"
              type="button"
              :disabled="guided || cropCount <= 0"
              title="间苗：移除最后播下的 1 个单元（降低密度/病虫害与倒伏风险）"
              @click="thinOne"
            >
              － 间苗（去 1 单元）
            </button>
            <span class="sow-hint">
              每单元约 {{ cropUnit }} 株 · ≤{{ FIELD_LODGING_SAFE_UNITS }} 单元无倒伏风险
            </span>
          </div>
        </div>

        <div class="kvs">
          <div><em>播种单元</em><b>{{ cropCount }}/{{ FIELD_SLOTS }}（空 {{ FIELD_SLOTS - cropCount }} 单元 · 一格=一亩）</b></div>
          <div><em>群体当量</em><b>约 {{ cropEq }} 株（每单元当量 {{ cropUnit }} 株）</b></div>
          <div><em>合计产出</em><b>¥{{ fmtRate(cropSumYield) }}/秒</b></div>
          <div><em>已产经费</em><b>¥{{ fmtAmount(cropSumEarned) }}</b></div>
          <div>
            <em>疏密系数</em>
            <b>×{{ densityFactor.toFixed(2) }}（{{ cropCount }} 单元：稀植病虫害压力更低）</b>
          </div>
          <div>
            <em>倒伏（过密）</em>
            <b>
              风险 {{ lodgingRiskPct }}%{{ lodgedCount ? ` · 已倒伏 ${lodgedCount} 株（产出×0.55 / 产种×0.60）` : ' · 当前未倒伏' }}
            </b>
          </div>
          <div>
            <em>间行效应</em>
            <b>{{ diversityFactor < 1 ? '混种 ≥2 品系 · 病虫害压力 ×0.75' : '单一品系 · 无间行屏障' }}</b>
          </div>
          <div>
            <em>本格虫害压力</em>
            <b>{{ pestPressurePct }}%{{ pestPressurePct > 0 ? `（约 ${Math.round((pestPressurePct / 100) * cropEq)} 株当量受害）` : '' }}</b>
          </div>
          <div>
            <em>本格病害压力</em>
            <b>{{ diseasePressurePct }}%{{ diseasePressurePct > 0 ? `（约 ${Math.round((diseasePressurePct / 100) * cropEq)} 株当量受害）` : '' }}</b>
          </div>
        </div>

        <div class="fold-sub">
          <h5>各株（{{ cropCount }} 株 · 点开单株卡可前后切换）</h5>
          <div class="cell-plants">
            <button
              v-for="p in plants"
              :key="p.id"
              class="cell-plant"
              type="button"
              @click="openPlant(p)"
            >
              <span class="cp-id">#{{ p.id }}</span>
              <span class="cp-name">{{ spOf(p).name }}</span>
              <span class="cp-meta">
                {{ stageOf(p) }} {{ Math.floor(p.growth * 100) }}% · 纯度 {{ p.purity }}% · ¥{{
                  fmtRate(p.phenotype?.yieldPerSec ?? 0)
                }}/秒{{ p.phenotype?.lodged ? ' · 倒伏' : '' }}{{ p.seedHarvested ? ' · 已留种' : '' }}
              </span>
              <span class="cp-arrow">›</span>
            </button>
          </div>
        </div>

        <div class="fold-sub">
          <h5>首株详情 #{{ plant.id }}（{{ species.name }}）</h5>
          <div class="kvs">
            <div><em>品种</em><b>{{ species.name }} · #{{ plant.id }} · 单元位 {{ (plant.slotInField ?? 0) + 1 }}</b></div>
            <div>
              <em>纯度</em>
              <b><span class="purity" :class="purityTone">{{ ph.purity }}% · {{ purityLabel }}</span></b>
            </div>
            <div><em>阶段</em><b>{{ stageLabel }} {{ Math.floor(plant.growth * 100) }}%</b></div>
            <div><em>熟期</em><b>{{ ph.growthDays.toFixed(1) }} 游戏日</b></div>
            <div><em>株高</em><b>{{ ph.height.toFixed(1) }} cm</b></div>
            <div><em>产出</em><b>¥{{ fmtRate(ph.yieldPerSec) }}/秒（本单元当量 {{ cropUnit }} 株）</b></div>
            <div><em>当前产出系数</em><b>×{{ stageYieldFactor(plant.stage).toFixed(2) }}</b></div>
            <div><em>产种</em><b>{{ ph.seedPerSec.toFixed(3) }} 粒/秒</b></div>
            <div><em>环境系数</em><b>×{{ ph.envFactor.combined.toFixed(2) }}</b></div>
            <div>
              <em>倒伏风险</em>
              <b>{{ Math.round(ph.lodgingRisk * 100) }}%{{ ph.lodged ? ' · 已倒伏（产出/产种已折减）' : '' }}</b>
            </div>
            <div><em>已产经费</em><b>¥{{ fmtAmount(plant.earned) }}</b></div>
            <div><em>种子累积</em><b>{{ plant.seedAccum.toFixed(2) }} 粒</b></div>
            <div>
              <em>留种</em>
              <b>{{ plant.seedHarvested ? '已留过种（每株一次）' : plant.stage === 'mature' ? '可留种 / 杂交' : '成熟后可留种' }}</b>
            </div>
            <div><em>杂种优势</em><b>+{{ (ph.heterosisPct ?? 0).toFixed(0) }}%</b></div>
            <div><em>进程</em><b>{{ remainText }}</b></div>
          </div>
        </div>

        <div class="fold-sub">
          <h5>外观 / 性状</h5>
          <div class="chips">
            <span class="chip chip-color">
              <i class="dot" :style="{ background: ph.appearance.grainColorHex }"></i>
              {{ ph.grainColor === 'white' ? '白粒' : ph.grainColor === 'red' ? '红粒' : '黑粒' }}
            </span>
            <span v-for="l in cropTags" :key="l" class="chip">{{ l }}</span>
            <span class="chip">{{ ph.shatter ? '落粒' : '不落粒' }}</span>
          </div>
        </div>

        <div class="fold-sub">
          <h5>个体差异</h5>
          <div class="kvs kvs--tight">
            <div><em>生长势</em><b>×{{ plant.individual.vigor.toFixed(2) }}</b></div>
            <div><em>株高偏差</em><b>×{{ plant.individual.heightBias.toFixed(2) }}</b></div>
            <div>
              <em>熟期偏差</em>
              <b>{{ plant.individual.daysBias >= 0 ? '+' : '' }}{{ plant.individual.daysBias.toFixed(2) }} 天</b>
            </div>
            <div><em>粒色深浅</em><b>{{ plant.individual.colorShade.toFixed(2) }}</b></div>
            <div>
              <em>微环境</em>
              <b>
                {{ plant.individual.microEnv.temp >= 0 ? '+' : '' }}{{ plant.individual.microEnv.temp.toFixed(2) }}℃ /
                {{ plant.individual.microEnv.moist >= 0 ? '+' : '' }}{{ plant.individual.microEnv.moist.toFixed(2) }}湿
              </b>
            </div>
          </div>
        </div>

        <div class="fold-sub">
          <h5>抗性与当前受害</h5>
          <div class="kvs kvs--tight">
            <div><em>抗虫</em><b>{{ Math.round(ph.pestResistance * 100) }}%</b></div>
            <div><em>虫害损伤</em><b>{{ Math.round(ph.pestDamage * 100) }}%</b></div>
            <div><em>抗病</em><b>{{ Math.round(ph.diseaseResistance * 100) }}%</b></div>
            <div><em>病害损伤</em><b>{{ Math.round(ph.diseaseDamage * 100) }}%</b></div>
          </div>
        </div>
        <p class="fold-note">
          1 粒种子 = 1 个播种单元（麦子 1 单元 = 1 万株）；每格 4×4 共 {{ FIELD_SLOTS }} 单元 = 16 万株 ≈ 一亩。
          过密（&gt;{{ FIELD_LODGING_SAFE_UNITS }} 单元）提高倒伏风险并放大病虫害；间行混种可压低病虫害压力。基因型未知（需在实验室检测揭示）。
        </p>
      </div>
    </section>

    <!-- 实验室（M4） -->
    <section v-if="field?.use === 'lab' && lab" class="fold" :class="{ open: folds.lab }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.lab"
        aria-controls="fold-lab"
        @click="toggle('lab')"
      >
        <span class="fold-ico"><AppIcon name="flask" :size="14" /></span>
        <span class="fold-t">实验室</span>
        <span class="fold-s">Lv{{ lab.level }} · 培养架 {{ lab.shelves.length }}/{{ labCap }}</span>
        <span class="fold-arrow" :class="{ closed: !folds.lab }">▾</span>
      </button>
      <div v-if="folds.lab" id="fold-lab" class="fold-body">
        <div class="kvs">
          <div><em>等级</em><b>Lv{{ lab.level }}（M4 上限 Lv{{ LAB_LEVEL_CAP }}）</b></div>
          <div><em>设备</em><b>{{ lab.level >= 2 ? '配液台 / 超净台 / 培养架 / 加倍槽' : '配液台 / 超净台 / 培养架' }}</b></div>
          <div><em>培养架皿位</em><b>{{ lab.shelves.length }}/{{ labCap }}（Lv1 8 · Lv2 12）</b></div>
          <div><em>当前培养基</em><b>{{ RECIPES[lab.recipe].name }}（¥{{ RECIPES[lab.recipe].cost }}/皿）</b></div>
          <div><em>培养温度 / 光照</em><b>{{ lab.settings.temp }}℃ · {{ lab.settings.photoperiod === 0 ? '暗培养' : lab.settings.photoperiod + 'h 光' }}</b></div>
          <div>
            <em>{{ lab.level >= LAB_LEVEL_CAP ? '升级' : '升级费用' }}</em>
            <b>{{ lab.level >= LAB_LEVEL_CAP ? 'Lv3 设备将在 M5 开放' : '¥' + fmtAmount(labUpCost) + ' → 加倍槽 + 12 皿位' }}</b>
          </div>
        </div>
        <div v-if="labShelfSummary.length" class="fold-sub">
          <h5>培养架皿位</h5>
          <div class="plot-tags">
            <span
              v-for="c in labShelfSummary"
              :key="c.id"
              class="plot-tag"
              :class="{ sown: c.done, bad: c.bad }"
            >
              <b>#{{ c.id }} {{ c.kind }}</b> {{ c.stage }} · {{ c.recipe }} · {{ c.ploidy }} · {{ c.day }}日
            </span>
          </div>
        </div>
        <button
          class="farm-btn farm-btn--green farm-btn--sm lab-enter-btn"
          type="button"
          @click="ui.openLabScene(field!.x, field!.y)"
        >
          <AppIcon name="flask" :size="16" />
          <span>进入实验室（0.2× 慢放）</span>
        </button>
        <p class="fold-note">实验室不产知识，只消耗知识 + 经费（培养基/试剂耗材）。进入室内会自动慢放到 0.2×，培养物随游戏日照常推进，可快进。</p>
      </div>
    </section>

    <!-- 试验站 -->
    <section v-if="field?.use === 'station'" class="fold" :class="{ open: folds.station }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.station"
        aria-controls="fold-station"
        @click="toggle('station')"
      >
        <span class="fold-ico"><AppIcon name="book" :size="14" /></span>
        <span class="fold-t">试验站</span>
        <span class="fold-s">Lv{{ stationLevel }} · 知识 +{{ fmtRate(stationRate) }}/秒</span>
        <span class="fold-arrow" :class="{ closed: !folds.station }">▾</span>
      </button>
      <div v-if="folds.station" id="fold-station" class="fold-body">
        <div class="kvs">
          <div><em>等级</em><b>Lv{{ stationLevel }}</b></div>
          <div><em>知识产出</em><b>+{{ fmtRate(stationRate) }}/秒</b></div>
          <div><em>1 游戏日产出</em><b>{{ Math.floor(stationRate * game.gameDaySeconds) }} 知识</b></div>
          <div><em>下一级产出</em><b>+{{ fmtRate(stationNext) }}/秒（×2.8）</b></div>
          <div><em>升级费用</em><b>¥{{ fmtAmount(stationUpCost) }}</b></div>
          <div><em>规则</em><b>1 格建筑 · 解锁杂交/回交与试验田</b></div>
        </div>
        <p class="fold-note">知识只在在线时产出。离线结算：作物生长与经费照常推进，前 4 小时全速、之后速率逐渐减慢（等效约 12 小时封顶），离线不产知识。</p>
      </div>
    </section>

    <!-- 试验田 -->
    <section v-if="field?.use === 'trial' && trial" class="fold" :class="{ open: folds.trial }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.trial"
        aria-controls="fold-trial"
        @click="toggle('trial')"
      >
        <span class="fold-ico"><AppIcon name="sprout" :size="14" /></span>
        <span class="fold-t">试验田</span>
        <span class="fold-s">
          Lv{{ trial.level }} · 小区 {{ trialPlanted }}/{{ trial.plots.length }} 已播
        </span>
        <span class="fold-arrow" :class="{ closed: !folds.trial }">▾</span>
      </button>
      <div v-if="folds.trial" id="fold-trial" class="fold-body">
        <div class="kvs">
          <div><em>等级</em><b>Lv{{ trial.level }}</b></div>
          <div><em>小区数</em><b>{{ trial.plots.length }} 个</b></div>
          <div><em>已播小区</em><b>{{ trialPlanted }} 个</b></div>
          <div><em>升级费用</em><b>¥{{ fmtAmount(trialUpCost) }}（→ {{ trial.plots.length * 2 }} 小区）</b></div>
          <div><em>产出</em><b>不产经费，只出数据与种子</b></div>
          <div><em>播种</em><b>每小区 1 品系 × 3 株</b></div>
          <div><em>相邻实验室</em><b>{{ adjacentLabCount }} 座（四邻；取材送往这里）</b></div>
        </div>
        <div v-if="plotSummary.length" class="fold-sub">
          <h5>小区清单</h5>
          <div class="plot-tags">
            <span
              v-for="p in plotSummary"
              :key="p.index"
              class="plot-tag"
              :class="{ sown: p.count > 0 }"
            >
              <b>{{ p.label }}</b>
              <template v-if="p.count > 0">
                {{ p.name }} ×{{ p.count }}<template v-if="p.purity !== undefined"> · {{ p.purity }}%</template>
                <template v-if="p.mature > 0"> · 熟{{ p.mature }}</template>
              </template>
              <template v-else>空</template>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- 待购虚影 -->
    <section v-if="isGhost" class="fold" :class="{ open: folds.ghost }">
      <button
        class="fold-head"
        type="button"
        :aria-expanded="folds.ghost"
        aria-controls="fold-ghost"
        @click="toggle('ghost')"
      >
        <span class="fold-ico"><AppIcon name="coin" :size="14" /></span>
        <span class="fold-t">待购浮岛</span>
        <span class="fold-s">¥{{ fmtAmount(info.price) }} · {{ landName(info.landType) }} · {{ info.center.name }}</span>
        <span class="fold-arrow" :class="{ closed: !folds.ghost }">▾</span>
      </button>
      <div v-if="folds.ghost" id="fold-ghost" class="fold-body">
        <div class="kvs">
          <div><em>购买价</em><b>¥{{ fmtAmount(info.price) }}</b></div>
          <div><em>地形</em><b>{{ landName(info.landType) }}</b></div>
          <div><em>温度</em><b>{{ info.temp.toFixed(2) }}</b></div>
          <div><em>湿度</em><b>{{ info.moist.toFixed(2) }}</b></div>
          <div><em>地价系数</em><b>×{{ info.landFactor.toFixed(2) }}</b></div>
          <div><em>最近站点</em><b>{{ info.center.name }}</b></div>
        </div>
        <p class="fold-desc">{{ landDesc(info.landType) }}</p>
      </div>
    </section>
  </div>
  </Teleport>
</template>

<style scoped>
/* 桌面：右侧悬浮详情面板（不挡底部操作条与地图中心） */
.fold-zone {
  position: fixed;
  right: calc(var(--safe-right) + 16px);
  top: calc(var(--safe-top) + 92px);
  z-index: 25;
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 330px;
  /* 给底部操作条动态让位：--action-h 由 ActionBar 的 ResizeObserver 写入 */
  max-height: max(120px, calc(100dvh - var(--safe-top) - 92px - var(--action-h, 90px) - 34px));
  overflow-y: auto;
  padding: 9px 9px 10px;
  font-family: var(--font-game);
}
.fold {
  border: 1.5px solid rgba(182, 120, 64, 0.45);
  border-radius: 12px;
  background: rgba(255, 252, 243, 0.82);
}
.fold.open {
  background: #fffcf3;
}
.fold-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 32px;
  padding: 4px 8px;
  border: 0;
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.fold-head:active {
  transform: translateY(1px);
}
.fold-ico {
  display: grid;
  place-items: center;
  flex: none;
  color: var(--brown-700);
}
.fold-t {
  flex: none;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
}
.fold-s {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fold-arrow {
  flex: none;
  width: 16px;
  text-align: center;
  font-size: 11px;
  color: var(--brown-600);
  transition: transform 0.15s ease;
}
.fold-arrow.closed {
  transform: rotate(-90deg);
}
.sow-box {
  margin: 0 0 10px;
  padding: 9px 10px;
  border-radius: 13px;
  border: 1.5px solid rgba(182, 120, 64, 0.45);
  background: linear-gradient(180deg, #fffdf4 0%, #fdf6e2 100%);
}
.sow-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 7px;
}
.sow-title {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.sow-label {
  padding: 1px 7px;
  border-radius: 999px;
  background: #e7f5d6;
  color: #2f6f1c;
  font-size: 10.5px;
  font-weight: 800;
}
.sow-risk {
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  background: #eaf5e3;
  color: #356d22;
  font-size: 10.5px;
  font-weight: 800;
}
.sow-risk.high {
  background: #ffe9c8;
  color: #a3560c;
}
.sow-pips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  margin-bottom: 7px;
}
.sow-pip {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: #ece0cb;
  box-shadow: inset 0 0 0 1px rgba(122, 74, 34, 0.18);
}
.sow-pip.filled {
  box-shadow:
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.65),
    0 1px 0 rgba(90, 50, 10, 0.25);
}
.sow-count {
  margin-left: 5px;
  font-size: 10.5px;
  font-weight: 700;
  color: #8a6a48;
}
.sow-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.sow-btn {
  padding: 5px 9px;
  border-radius: 10px;
  border: 1.5px solid #c99a5e;
  background: linear-gradient(180deg, #fffdf7, #ffeecb);
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 900;
  cursor: pointer;
}
.sow-btn:active {
  transform: translateY(1px);
}
.sow-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.sow-btn--thin {
  border-color: #c8a78a;
  background: #fffaf2;
}
.sow-hint {
  flex: 1 1 100%;
  font-size: 10.5px;
  font-weight: 600;
  color: #8a6a48;
}
.cell-plants {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cell-plant {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-height: 30px;
  padding: 3px 6px;
  border-radius: 9px;
  border: 1.5px solid rgba(182, 120, 64, 0.35);
  background: rgba(255, 255, 255, 0.72);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  color: var(--brown-800);
}
.cell-plant:active {
  transform: translateY(1px);
}
.cp-id {
  flex: none;
  font-size: 10px;
  font-weight: 900;
  color: var(--brown-700);
}
.cp-name {
  flex: none;
  font-size: 10.5px;
  font-weight: 900;
}
.cp-meta {
  flex: 1;
  min-width: 0;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.cp-arrow {
  flex: none;
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-600);
}
.fold-body {
  padding: 2px 8px 8px;
}
.kvs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 4px 6px;
}
.kvs--tight {
  grid-template-columns: repeat(auto-fill, minmax(94px, 1fr));
}
.kvs > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 3px 6px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.62);
  border: 1.5px solid rgba(182, 120, 64, 0.24);
}
.kvs em {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
  line-height: 1.35;
}
.kvs b {
  font-size: 11px;
  font-weight: 800;
  color: var(--brown-800);
  line-height: 1.35;
  word-break: break-word;
}
.kvs b .swatch {
  display: inline-block;
  margin-right: 4px;
  vertical-align: -1px;
}
.fold-desc,
.fold-note {
  margin: 6px 0 0;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink-soft);
}
.fold-sub {
  margin-top: 7px;
}
.fold-sub h5 {
  margin: 0 0 4px;
  font-size: 10px;
  font-weight: 900;
  color: var(--brown-700);
  letter-spacing: 0.02em;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1.5px solid #d3b185;
  background: #fff6e0;
  font-size: 10px;
  font-weight: 800;
  color: #6b451f;
  line-height: 1.55;
  white-space: nowrap;
}
.chip-color .dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 1px solid rgba(80, 50, 20, 0.35);
}
.purity {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  border-radius: 999px;
  border: 1.5px solid;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.55;
  white-space: nowrap;
}
.purity.is-pure {
  background: #e3f9d2;
  border-color: #6aae3c;
  color: #2f6d19;
}
.purity.is-near {
  background: #fff3c4;
  border-color: #d9a11a;
  color: #7a5200;
}
.purity.is-mix {
  background: #ffe1d6;
  border-color: #e08a6c;
  color: #8c2e14;
}
.swatch {
  width: 11px;
  height: 11px;
  border-radius: 4px;
  border: 1.5px solid rgba(70, 40, 10, 0.35);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.plot-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.plot-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 8px;
  border: 1.5px dashed #c9a87c;
  background: #fff7e8;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.55;
}
.plot-tag.sown {
  border-style: solid;
  border-color: #6aae3c;
  background: #ecf9d8;
  color: #2f6d19;
}
.plot-tag b {
  font-weight: 900;
  color: var(--brown-800);
}
@media (max-width: 860px), (max-height: 500px) {
  /* 手机/矮屏：回到操作条内部（底部抽屉），折叠成一排标题行 */
  .fold-zone {
    position: static;
    width: 100%;
    max-height: 36dvh;
    margin-top: 1px;
    padding: 4px 0 0;
    border: 0;
    border-top: 1.5px dashed rgba(182, 120, 64, 0.4);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .fold-head {
    min-height: 34px;
  }
}
/* 手机横屏极矮：操作条保持单行，详情不展开（避免遮挡浮岛） */
@media (max-height: 520px) and (min-width: 640px) {
  .fold-zone {
    display: none;
  }
}
.plot-tag.bad {
  background: #ffe1d6;
  border-color: #e08a6c;
  color: #8c2e14;
}
.lab-enter-btn {
  margin-top: 8px;
  width: 100%;
  justify-content: center;
}
</style>
