<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellInfo, cellKey, neighbors4 } from '@/game/core/state'
import {
  FIELD_SLOTS,
  STATION_BUILD_COST,
  fieldLodgingRisk,
  fieldPlantIds,
  fieldPopulation,
  fieldSowingLabel,
  plantsPerUnitOf,
  remainingGrowthDays,
  stationKnowledgePerSec,
  stationUpgradeCost,
} from '@/game/core/plants'
import {
  LAB_BUILD_COST,
  LAB_LEVEL_CAP,
  hasAdjacentLab,
  labShelfCapacity,
  labUpgradeCost,
} from '@/game/core/lab'
import { fmtAmount, fmtRate } from '@/game/config/format'
import { fastForwardCost } from '@/game/core/time'
import {
  TRIAL_BUILD_COST,
  trialPlotCount,
  trialUpgradeCost,
} from '@/game/core/breed'
import { getSpecies } from '@/game/config/species'
import { LAND_INFOS } from '@/game/config/landInfo'
import type { ILandInfo } from '@/game/core/landTypes'
import type { PlantState } from '@/game/core/types'
import AppIcon from './AppIcon.vue'
import CellFolds from './CellFolds.vue'

const game = useGameStore()
const ui = useUiStore()

// 选中面板高度写入 CSS 变量，供博导对话条避让（面板含可折叠详情时会长高）
const wrapRef = ref<HTMLElement | null>(null)
let wrapRo: ResizeObserver | undefined
function syncActionH() {
  const el = wrapRef.value?.querySelector('.action') as HTMLElement | null
  const h = el ? Math.round(el.getBoundingClientRect().height) : 0
  document.documentElement.style.setProperty('--action-h', `${h}px`)
}
onMounted(() => {
  wrapRo = new ResizeObserver(syncActionH)
  if (wrapRef.value) wrapRo.observe(wrapRef.value)
  syncActionH()
})
onBeforeUnmount(() => {
  wrapRo?.disconnect()
  document.documentElement.style.removeProperty('--action-h')
})
const selected = computed(() => ui.selected)
watch(selected, () => nextTick(syncActionH))
const field = computed(() => {
  const s = selected.value
  return s ? game.fields[cellKey(s.x, s.y)] : undefined
})
const plants = computed<PlantState[]>(() => {
  const f = field.value
  if (!f || f.use !== 'crop') return []
  return fieldPlantIds(f)
    .map((id) => game.plants[id])
    .filter((p): p is PlantState => !!p)
})
// 兼容单株操作：默认取本格第一株（单株卡里可前后切换同格各株）
const plant = computed(() => plants.value[0])
const species = computed(() => (plant.value ? getSpecies(plant.value.speciesId) : undefined))
const speciesCount = computed(() => new Set(plants.value.map((p) => p.speciesId)).size)
const cropTitle = computed(() => {
  const sp = species.value
  if (!sp) return ''
  return speciesCount.value > 1 ? `${sp.name} 等 ${speciesCount.value} 品系` : sp.name
})
const fieldCount = computed(() => plants.value.length)
const fieldEq = computed(() => (field.value ? fieldPopulation(game, field.value) : 0))
const sumYieldPerSec = computed(() =>
  plants.value.reduce((acc, p) => acc + (p.phenotype?.yieldPerSec ?? 0), 0),
)
const matureCount = computed(() => plants.value.filter((p) => p.stage === 'mature').length)
const firstMature = computed(() => plants.value.find((p) => p.stage === 'mature'))
const fieldUnit = computed(() => (plant.value ? plantsPerUnitOf(plant.value.speciesId) : 0))
const actionSowing = computed(() => fieldSowingLabel(game, field.value))
const actionLodgingPct = computed(() => Math.round(fieldLodgingRisk(field.value) * 100))
const allHarvested = computed(() => plants.value.length > 0 && plants.value.every((p) => p.seedHarvested))
const fieldRemainDays = computed(() => {
  const ds = plants.value
    .filter((p) => p.stage !== 'mature' && p.stage !== 'dead')
    .map((p) => remainingGrowthDays(p))
    .filter((d) => Number.isFinite(d)) as number[]
  return ds.length ? Math.min(...ds) : 0
})
const ghost = computed(() => {
  const s = selected.value
  if (!s || field.value) return null
  if (!game.frontierSet.has(cellKey(s.x, s.y))) return null
  return cellInfo(game, s.x, s.y)
})

const guided = computed(() => game.tutorial.mode === 'guided')
// 桌面端右侧有地块详情悬浮面板时，操作条让出右侧 330px+间距，避免互相遮挡
const foldsVisible = computed(() => !guided.value && (!!field.value || !!ghost.value))

function guideBlock(step?: string): string {
  if (game.tutorial.mode !== 'guided') return ''
  if (step && game.tutorial.guideStep === step) return ''
  return `先完成当前引导步骤：${game.guideDef.title}`
}

// ---------- 空地 ----------
const plantBlock = computed(() => guideBlock('plant-seed'))
const stationBlock = computed(() => {
  if (guided.value) return `先完成当前引导步骤：${game.guideDef.title}`
  const f = field.value
  if (!f || f.use !== 'empty') return ''
  if (Math.floor(game.money) < STATION_BUILD_COST) {
    return `经费不够，还差 ¥${fmtAmount(STATION_BUILD_COST - Math.floor(game.money))}`
  }
  return ''
})

const trialBlock = computed(() => {
  if (guided.value) return `先完成当前引导步骤：${game.guideDef.title}`
  const f = field.value
  if (!f || f.use !== 'empty') return ''
  if (!hasAdjacentLab(game, f.x, f.y)) return '试验田需紧邻（上下左右）1 座实验室'
  if (Math.floor(game.money) < TRIAL_BUILD_COST) {
    return `经费不够，还差 ¥${fmtAmount(TRIAL_BUILD_COST - Math.floor(game.money))}`
  }
  return ''
})

// ---------- 实验室（M4） ----------
const labBlock = computed(() => {
  if (guided.value) return `先完成当前引导步骤：${game.guideDef.title}`
  const f = field.value
  if (!f || f.use !== 'empty') return ''
  if (Math.floor(game.money) < LAB_BUILD_COST) {
    return `经费不够，还差 ¥${fmtAmount(LAB_BUILD_COST - Math.floor(game.money))}`
  }
  return ''
})

const labInfo = computed(() => {
  const f = field.value
  if (!f || f.use !== 'lab' || !f.lab) return null
  const lab = f.lab
  const cap = labShelfCapacity(lab.level)
  const upCost = labUpgradeCost(lab.level)
  let upReason = ''
  if (guided.value) upReason = `先完成当前引导步骤：${game.guideDef.title}`
  else if (lab.level >= LAB_LEVEL_CAP) upReason = `Lv${lab.level + 1} 设备（诱变/检测/转化/融合）将在后续里程碑 M5 开放`
  else if (Math.floor(game.money) < upCost) upReason = `经费不够，还差 ¥${fmtAmount(upCost - Math.floor(game.money))}`
  const plantlets = lab.shelves.filter((c) => c.stage === 'plantlet').length
  return { lab, cap, upCost, upReason, plantlets, active: lab.shelves.length - plantlets }
})

const adjacentLabs = computed(() => {
  const f = field.value
  if (!f) return 0
  return neighbors4(f.x, f.y).filter((n) => game.fields[cellKey(n.x, n.y)]?.use === 'lab').length
})

// ---------- 作物 ----------
const ffInfo = computed(() => {
  const list = plants.value.filter((p) => p.stage !== 'mature' && p.stage !== 'dead')
  if (!list.length) return { visible: false, label: '', disabled: true, reason: '' }
  const growable = list
    .map((p) => ({ p, days: remainingGrowthDays(p) }))
    .filter((x) => Number.isFinite(x.days)) as Array<{ p: PlantState; days: number }>
  if (!growable.length) {
    return { visible: true, label: '快进', disabled: true, reason: '环境不适，未熟株停止生长，快进也没用' }
  }
  const tickets = game.fastForwardTickets
  const useTickets = Math.min(tickets, growable.length)
  const cost = growable
    .slice(useTickets)
    .reduce((acc, x) => acc + fastForwardCost(x.days), 0)
  const label =
    useTickets >= growable.length
      ? `快进（券×${growable.length}）`
      : useTickets > 0
        ? `快进 ¥${fmtAmount(cost)}（券×${useTickets}）`
        : `快进 ¥${fmtAmount(cost)}`
  if (guided.value) {
    return { visible: true, label, disabled: true, reason: '引导期会免费自动快进，先按引导走' }
  }
  if (useTickets < growable.length && Math.floor(game.money) < cost) {
    return {
      visible: true,
      label,
      disabled: true,
      reason: `经费不够，快进需要 ¥${fmtAmount(cost)}（或 ${growable.length} 张快进券）`,
    }
  }
  return { visible: true, label, disabled: false, reason: '' }
})

// ---------- 试验站 ----------
const stationLevel = computed(() => field.value?.stationLevel ?? 1)
const stationRate = computed(() => stationKnowledgePerSec(stationLevel.value))
const upgradeInfo = computed(() => {
  const f = field.value
  if (!f || f.use !== 'station') return { cost: 0, disabled: true, reason: '' }
  const cost = stationUpgradeCost(f.stationLevel ?? 1)
  if (guided.value) return { cost, disabled: true, reason: `先完成当前引导步骤：${game.guideDef.title}` }
  if (Math.floor(game.money) < cost) {
    return { cost, disabled: true, reason: `经费不够，还差 ¥${fmtAmount(cost - Math.floor(game.money))}` }
  }
  return { cost, disabled: false, reason: '' }
})

// ---------- 试验田 ----------
const trialLevel = computed(() => field.value?.trial?.level ?? 1)
const trialPlots = computed(() => field.value?.trial?.plots ?? [])
const trialPlanted = computed(() => trialPlots.value.filter((p) => p.plantIds.length > 0).length)
const trialUpgradeInfo = computed(() => {
  const f = field.value
  if (!f || f.use !== 'trial' || !f.trial) return { cost: 0, disabled: true, reason: '' }
  const cost = trialUpgradeCost(f.trial.level)
  if (guided.value) return { cost, disabled: true, reason: `先完成当前引导步骤：${game.guideDef.title}` }
  if (Math.floor(game.money) < cost) {
    return { cost, disabled: true, reason: `经费不够，还差 ¥${fmtAmount(cost - Math.floor(game.money))}` }
  }
  return { cost, disabled: false, reason: '' }
})

// ---------- 待购虚影 ----------
const buyBlockedReason = computed(() => {
  if (!ghost.value) return ''
  if (game.tutorial.mode === 'guided' && game.tutorial.guideStep !== 'buy-neighbor') {
    return `先完成当前引导步骤：${game.guideDef.title}`
  }
  if (Math.floor(game.money) < ghost.value.price) {
    return `经费不够，还差 ¥${fmtAmount(ghost.value.price - Math.floor(game.money))}`
  }
  return ''
})

function buy() {
  const s = selected.value
  if (!s || !ghost.value) return
  const res = game.buyCell(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '无法购买', 'warn')
}

function openPlant() {
  const s = selected.value
  if (s) ui.openSeedPicker(s.x, s.y)
}

function buildStation() {
  const s = selected.value
  if (!s) return
  const res = game.buildStation(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '建不了试验站', 'warn')
}

function upgradeStation() {
  const s = selected.value
  if (!s) return
  const res = game.upgradeStation(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '升级失败', 'warn')
}

function openCard() {
  if (plant.value) ui.openPlantCard(plant.value.id)
}

function openSowMore() {
  const s = selected.value
  if (s) ui.openSeedPicker(s.x, s.y)
}

function openBreed() {
  if (firstMature.value) ui.openBreed(firstMature.value.id)
}

function buildTrial() {
  const s = selected.value
  if (!s) return
  const res = game.buildTrial(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '建不了试验田', 'warn')
}

function upgradeTrial() {
  const s = selected.value
  if (!s) return
  const res = game.upgradeTrial(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '升级失败', 'warn')
}

function openTrial() {
  const s = selected.value
  if (s) ui.openTrialPanel(s.x, s.y)
}

function openTrialScene() {
  const s = selected.value
  if (s) ui.openTrialScene(s.x, s.y)
}

function buildLab() {
  const s = selected.value
  if (!s) return
  const res = game.buildLab(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '建不了实验室', 'warn')
}

function upgradeLab() {
  const s = selected.value
  if (!s) return
  const res = game.upgradeLab(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '升级失败', 'warn')
}

function openLab() {
  const s = selected.value
  if (s) ui.openLabScene(s.x, s.y)
}

function fastForward() {
  const s = selected.value
  if (!s || !plants.value.length || ffInfo.value.disabled) return
  const res = game.fastForwardField(s.x, s.y)
  if (!res.ok) ui.toast(res.reason ?? '无法快进', 'warn')
}

function askRemove() {
  const s = selected.value
  if (!s || !plants.value.length) return
  ui.ask({
    title: `铲除本格 ${fieldCount.value} 株作物？`,
    text: '整格铲除后不返还种子；如只想处理单株，可进「单株」查看。',
    confirmText: '铲除',
    danger: true,
    onConfirm: () => game.removePlant(s.x, s.y),
  })
}

function cancel() {
  ui.clearSelection()
}

function landName(landType: number): string {
  return (LAND_INFOS as Record<number, ILandInfo>)[landType]?.name ?? '未知'
}

function colorHex(landType: number): string {
  return ((LAND_INFOS as Record<number, ILandInfo>)[landType]?.color ?? 0xffffff)
    .toString(16)
    .padStart(6, '0')
}
</script>

<template>
  <div v-if="!ui.labScene" ref="wrapRef" class="action-wrap" :class="{ 'has-panel': !!selected, 'has-folds': foldsVisible }">
    <div v-if="!selected" class="hint-pill">
      <span class="hint-ico"><AppIcon name="sprout" :size="18" /></span>
      <span>拖动平移 · 双指/滚轮缩放 · 点按浮岛、作物或云中虚影</span>
    </div>

    <!-- 已解锁的浮岛格 -->
    <div v-else-if="field" class="action farm-panel">
      <!-- 空地 -->
      <template v-if="field.use === 'empty' && !plants.length">
        <div class="action-badge"><AppIcon name="sprout" :size="26" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-owned"><AppIcon name="check" :size="13" /> 空地</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
            <span class="terrain">
              <i class="swatch" :style="{ background: '#' + colorHex(field.landType) }"></i>
              {{ landName(field.landType) }}
            </span>
          </div>
          <div class="line2">
            <span>温度 {{ field.temp.toFixed(2) }}</span>
            <span class="dot-sep">·</span>
            <span>湿度 {{ field.moist.toFixed(2) }}</span>
          </div>
          <div v-if="plantBlock" class="blocked">{{ plantBlock }}</div>
          <div v-else-if="stationBlock" class="blocked">{{ stationBlock }}</div>
          <div v-else-if="trialBlock" class="blocked">{{ trialBlock }}</div>
          <div v-else-if="labBlock" class="blocked">{{ labBlock }}</div>
          <div v-else class="line3">种植作物，或建试验站 / 试验田 / 实验室（一格只能选一样）</div>
        </div>
        <div class="btns">
          <button
            class="farm-btn farm-btn--green"
            type="button"
            :disabled="!!plantBlock"
            :title="plantBlock || '选种子种下 1 株'"
            @click="openPlant"
          >
            <AppIcon name="seed" :size="18" />
            <span>种植</span>
          </button>
          <button
            class="farm-btn"
            type="button"
            :disabled="!!stationBlock"
            :title="stationBlock || '建试验站（产知识）'"
            @click="buildStation"
          >
            <span>试验站</span>
            <span class="price">¥{{ fmtAmount(STATION_BUILD_COST) }}</span>
          </button>
          <button
            class="farm-btn farm-btn--cream"
            type="button"
            :disabled="!!trialBlock"
            :title="trialBlock || '建试验田（品比 / 单株选择 / 留种；需紧邻实验室）'"
            @click="buildTrial"
          >
            <span>试验田</span>
            <span class="price">¥{{ fmtAmount(TRIAL_BUILD_COST) }}</span>
          </button>
          <button
            class="farm-btn farm-btn--cream"
            type="button"
            :disabled="!!labBlock"
            :title="labBlock || '建实验室（配液台 / 超净台 / 培养架；升级解锁加倍槽）'"
            @click="buildLab"
          >
            <span>实验室</span>
            <span class="price">¥{{ fmtAmount(LAB_BUILD_COST) }}</span>
          </button>
        </div>
      </template>

      <!-- 作物（一格 16 个播种单元（一亩），一粒一单元，可疏可密 / 间行 / 调密度） -->
      <template v-else-if="plants.length && species">
        <div class="action-badge action-badge--green"><AppIcon name="sprout" :size="26" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-crop">{{ cropTitle }}</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
            <span
              v-if="speciesCount === 1"
              class="purity"
              :class="plant.purity >= 100 ? 'is-pure' : plant.purity >= 80 ? 'is-near' : 'is-mix'"
            >
              纯度 {{ plant.purity }}%
            </span>
            <span v-else class="purity is-mix">间行混种 {{ speciesCount }} 品系</span>
          </div>
          <div class="line2">
            <span>单元 {{ fieldCount }}/{{ FIELD_SLOTS }}（约 {{ fieldEq }} 株当量）</span>
            <span class="dot-sep">·</span>
            <span class="sowing-mini">{{ actionSowing }}</span>
            <span class="dot-sep">·</span>
            <span>熟 {{ matureCount }}/{{ fieldCount }}</span>
            <span class="dot-sep">·</span>
            <span>合计产 ¥{{ fmtRate(sumYieldPerSec) }}/秒</span>
            <template v-if="actionLodgingPct > 0">
              <span class="dot-sep">·</span>
              <span class="lodging-mini">倒伏 {{ actionLodgingPct }}%</span>
            </template>
          </div>
          <div v-if="matureCount === fieldCount" class="line3">
            <template v-if="allHarvested">全部成熟 · 已留过种（每株一次）</template>
            <template v-else>
              全部成熟 · 每单元当量 {{ fieldUnit }} 株 · 可查看单株 / 育种留种
            </template>
          </div>
          <div v-else-if="ffInfo.reason" class="blocked">{{ ffInfo.reason }}</div>
          <div v-else class="line3">
            未熟株最快约 {{ fieldRemainDays.toFixed(1) }} 游戏日成熟 · 每单元当量 {{ fieldUnit }} 株
          </div>
        </div>
        <div class="btns">
          <button class="farm-btn farm-btn--green" type="button" @click="openCard">
            <span>单株</span>
          </button>
          <button
            v-if="matureCount > 0"
            class="farm-btn"
            type="button"
            title="自交 / 杂交 / 回交"
            @click="openBreed"
          >
            <span>育种</span>
          </button>
          <button
            v-if="fieldCount < FIELD_SLOTS"
            class="farm-btn"
            type="button"
            :title="`再播 1 粒长 1 单元（约 1 万株麦子），本格还有 ${FIELD_SLOTS - fieldCount} 个空单元`"
            @click="openSowMore"
          >
            <span>补种</span>
          </button>
          <button
            v-if="ffInfo.visible"
            class="farm-btn farm-btn--cream"
            type="button"
            :disabled="ffInfo.disabled"
            :title="ffInfo.reason"
            @click="fastForward"
          >
            <span>{{ ffInfo.label }}</span>
          </button>
          <button class="farm-btn farm-btn--cream" type="button" @click="askRemove">铲除</button>
        </div>
      </template>

      <!-- 试验田 -->
      <template v-else-if="field.use === 'trial' && field.trial">
        <div class="action-badge action-badge--green"><AppIcon name="sprout" :size="26" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-crop">试验田 Lv{{ trialLevel }}</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
            <span class="purity is-near">小区 {{ trialPlanted }}/{{ trialPlots.length }}</span>
          </div>
          <div class="line2">
            <span>小区 {{ trialPlots.length }} 个（Lv{{ trialLevel + 1 }} → {{ trialPlotCount(trialLevel + 1) }} 个）</span>
            <span class="dot-sep">·</span>
            <span>不产经费，只出数据与种子</span>
            <span class="dot-sep">·</span>
            <span>相邻实验室 {{ adjacentLabs }} 座</span>
          </div>
          <div v-if="trialUpgradeInfo.reason" class="blocked">{{ trialUpgradeInfo.reason }}</div>
          <div v-else class="line3">「详细查看」进近景拖拽育种；「小区」看散点/播种/单株留种</div>
        </div>
        <div class="btns">
          <button class="farm-btn farm-btn--green" type="button" title="进入试验田近景：看每株位置、拖拽排位与拖入亲本框育种" @click="openTrialScene">
            <span>详细查看</span>
          </button>
          <button class="farm-btn" type="button" @click="openTrial">
            <span>小区</span>
          </button>
          <button
            class="farm-btn farm-btn--cream"
            type="button"
            :disabled="trialUpgradeInfo.disabled"
            :title="trialUpgradeInfo.reason"
            @click="upgradeTrial"
          >
            <span>升级</span>
            <span class="price">¥{{ fmtAmount(trialUpgradeInfo.cost) }}</span>
          </button>
        </div>
      </template>

      <!-- 实验室（M4） -->
      <template v-else-if="labInfo">
        <div class="action-badge action-badge--green"><AppIcon name="flask" :size="26" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-station">实验室 Lv{{ labInfo.lab.level }}</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
            <span class="purity is-near">培养架 {{ labInfo.lab.shelves.length }}/{{ labInfo.cap }}</span>
          </div>
          <div class="line2">
            <span>设备：配液台 / 超净台 / 培养架{{ labInfo.lab.level >= 2 ? ' / 加倍槽' : '' }}</span>
            <span class="dot-sep">·</span>
            <span>成苗 {{ labInfo.plantlets }} 皿可移栽</span>
          </div>
          <div v-if="labInfo.upReason" class="blocked">{{ labInfo.upReason }}</div>
          <div v-else class="line3">进入室内做组培（自动 0.2× 慢放，可快进培养）</div>
        </div>
        <div class="btns">
          <button class="farm-btn farm-btn--green" type="button" title="进入实验室室内：配液台 / 超净台 / 培养架 / 加倍槽" @click="openLab">
            <span>进入实验室</span>
          </button>
          <button
            class="farm-btn"
            type="button"
            :disabled="!!labInfo.upReason"
            :title="labInfo.upReason"
            @click="upgradeLab"
          >
            <span>升级</span>
            <span class="price">¥{{ fmtAmount(labInfo.upCost) }}</span>
          </button>
          <button class="farm-btn farm-btn--cream" type="button" @click="cancel">取消</button>
        </div>
      </template>

      <!-- 试验站 -->
      <template v-else-if="field.use === 'station'">
        <div class="action-badge action-badge--gold"><AppIcon name="book" :size="26" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-station">试验站 Lv{{ stationLevel }}</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
          </div>
          <div class="line2">
            <span>产出 知识 +{{ fmtRate(stationRate) }}/秒</span>
          </div>
          <div v-if="upgradeInfo.reason" class="blocked">{{ upgradeInfo.reason }}</div>
          <div v-else class="line3">升级后知识产出翻倍（×2.8）</div>
        </div>
        <div class="btns">
          <button
            class="farm-btn"
            type="button"
            :disabled="upgradeInfo.disabled"
            :title="upgradeInfo.reason"
            @click="upgradeStation"
          >
            <span>升级</span>
            <span class="price">¥{{ fmtAmount(upgradeInfo.cost) }}</span>
          </button>
          <button class="farm-btn farm-btn--cream" type="button" @click="cancel">取消</button>
        </div>
      </template>

      <!-- 其它建筑占位（M3+） -->
      <template v-else>
        <div class="action-badge"><AppIcon name="star" :size="24" /></div>
        <div class="info">
          <div class="line1">
            <span class="tag tag-owned">建筑</span>
            <b class="coord">({{ field.x }}, {{ field.y }})</b>
          </div>
          <div class="line2">后续版本开放</div>
        </div>
        <div class="btns">
          <button class="farm-btn farm-btn--cream" type="button" @click="cancel">取消选中</button>
        </div>
      </template>

      <!-- 地块与上面所有对象的数据（可折叠；引导期从简不显示） -->
      <CellFolds v-if="!guided" />
    </div>

    <!-- 待购虚影 -->
    <div v-else-if="ghost" class="action locked farm-panel">
      <div class="action-badge action-badge--gold"><AppIcon name="coin" :size="26" /></div>
      <div class="info">
        <div class="line1">
          <span class="tag tag-ghost">待购浮岛</span>
          <b class="coord">({{ ghost.x }}, {{ ghost.y }})</b>
          <span class="terrain">
            <i class="swatch" :style="{ background: '#' + ghost.info.color.toString(16).padStart(6, '0') }"></i>
            {{ ghost.info.name }}
          </span>
        </div>
        <div class="line2">
          <span>温度 {{ ghost.temp.toFixed(2) }}</span>
          <span class="dot-sep">·</span>
          <span>湿度 {{ ghost.moist.toFixed(2) }}</span>
          <span class="dot-sep">·</span>
          <span>地价系数 ×{{ ghost.landFactor.toFixed(2) }}</span>
        </div>
        <div v-if="buyBlockedReason" class="blocked">{{ buyBlockedReason }}</div>
        <div v-else class="line3">买下后立即“啪”地浮上来，成为你的新浮岛</div>
      </div>
      <div class="btns">
        <button class="farm-btn" type="button" :disabled="!!buyBlockedReason" @click="buy">
          <AppIcon name="coin" :size="19" />
          <span>买下这块浮岛</span>
          <span class="price">¥{{ fmtAmount(ghost.price) }}</span>
        </button>
        <button class="farm-btn farm-btn--cream" type="button" @click="cancel">取消</button>
      </div>
      <CellFolds v-if="!guided" />
    </div>
  </div>
</template>

<style scoped>
.action-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(var(--safe-bottom) + 18px);
  z-index: 22;
  display: flex;
  justify-content: center;
  padding: 0 12px;
  font-family: var(--font-game);
  pointer-events: none;
}
/* 桌面：右侧地块详情面板占位（330 面板 + 16 右边距 + 16 间隙 + 12 基础内边距） */
.action-wrap.has-folds {
  padding-right: calc(var(--safe-right) + 374px);
}
.action-wrap > * {
  pointer-events: auto;
}

/* 未选中时的操作提示气泡 */
.hint-pill {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0 auto;
  width: fit-content;
  max-width: 100%;
  padding: 7px 16px 7px 10px;
  border-radius: 999px;
  border: 2.5px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf5, #fff3d4);
  box-shadow:
    0 3px 0 rgba(122, 74, 34, 0.75),
    0 8px 16px rgba(30, 50, 75, 0.18);
  color: var(--ink-soft);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
}
.hint-ico {
  display: grid;
  place-items: center;
  flex: none;
}

/* 选中面板 */
.action {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  width: fit-content;
  max-width: 100%;
  padding: 10px 14px;
  border-radius: 22px;
}
.action.locked {
  box-shadow:
    0 5px 0 var(--brown-800),
    0 0 0 4px rgba(255, 205, 72, 0.62),
    0 16px 28px rgba(30, 50, 75, 0.25);
}
.action-badge {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 15px;
  border: 2px solid var(--green-700);
  background: linear-gradient(180deg, #eafbc9, #b7ea83);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.65);
}
.action-badge--gold {
  border-color: var(--brown-700);
  background: linear-gradient(180deg, #fff1a8, #ffce55);
}
.action-badge--green {
  border-color: var(--green-700);
  background: linear-gradient(180deg, #eafbc9, #b7ea83);
}
.info {
  min-width: 200px;
  flex: 1 1 220px;
}
.line1 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 14px;
  line-height: 1.35;
}
.coord {
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
  font-variant-numeric: tabular-nums;
}
.tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px 2px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  line-height: 1.5;
  white-space: nowrap;
}
.tag-ghost {
  padding-left: 8px;
  background: linear-gradient(180deg, #ffe786, #ffc93f);
  border: 1.5px solid #b97a12;
  color: #6b3d00;
}
.tag-owned {
  background: linear-gradient(180deg, #e6f9cb, #b9ea86);
  border: 1.5px solid #6aae3c;
  color: #2f6d19;
}
.tag-crop {
  background: linear-gradient(180deg, #e6f9cb, #b9ea86);
  border: 1.5px solid #6aae3c;
  color: #2f6d19;
}
.tag-station {
  background: linear-gradient(180deg, #ffe9c4, #ffd07a);
  border: 1.5px solid #b6772f;
  color: #6b3d00;
}
.purity {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.5;
  white-space: nowrap;
  border: 1.5px solid;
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
.terrain {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-soft);
  white-space: nowrap;
}
.swatch {
  width: 12px;
  height: 12px;
  border-radius: 4px;
  border: 1.5px solid rgba(70, 40, 10, 0.35);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.4);
}
.line2 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 3px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-soft);
  line-height: 1.45;
}
.dot-sep {
  color: var(--brown-300);
}
.sowing-mini {
  color: #2f6f1c;
  font-weight: 700;
}
.lodging-mini {
  color: #a3560c;
  font-weight: 800;
}
.line3 {
  margin-top: 3px;
  font-size: 11px;
  font-weight: 700;
  color: #3c7a20;
}
.blocked {
  display: inline-block;
  margin-top: 4px;
  padding: 1px 8px;
  border-radius: 8px;
  background: var(--red-100);
  border: 1.5px solid #f0a28c;
  color: #a13320;
  font-size: 11px;
  font-weight: 800;
  line-height: 1.55;
}
.btns {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.price {
  margin-left: 2px;
  padding: 2px 9px;
  border-radius: 999px;
  background: #7a3d0c;
  border: 1.5px solid rgba(255, 255, 255, 0.25);
  color: #fff3bd;
  font-size: 13px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 860px), (max-height: 500px) {
  .action-wrap,
  .action-wrap.has-folds {
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 22;
    display: block;
    width: 100%;
    padding: 0;
  }
  .hint-pill {
    margin: 0 auto calc(var(--safe-bottom) + 10px);
    max-width: calc(100vw - 20px);
    padding: 6px 12px 6px 9px;
    font-size: 11px;
  }
  .action {
    flex-wrap: wrap;
    gap: 7px 9px;
    width: 100%;
    max-width: none;
    padding: 9px calc(var(--safe-right) + 12px) calc(var(--safe-bottom) + 11px)
      calc(var(--safe-left) + 12px);
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    border-radius: 22px 22px 0 0;
    box-shadow: 0 -7px 22px rgba(30, 50, 75, 0.24);
  }
  .action.locked {
    box-shadow:
      0 -7px 22px rgba(30, 50, 75, 0.24),
      0 -3px 0 0 rgba(255, 205, 72, 0.7);
  }
  .action-badge {
    width: 40px;
    height: 40px;
    border-radius: 13px;
  }
  .info {
    flex: 1 1 0;
    min-width: 0;
  }
  .line1 {
    font-size: 13px;
    gap: 5px;
  }
  .coord {
    font-size: 14px;
  }
  .line2 {
    font-size: 11px;
    gap: 3px;
  }
  .sowing-mini {
  color: #2f6f1c;
  font-weight: 700;
}
.lodging-mini {
  color: #a3560c;
  font-weight: 800;
}
.line3 {
    font-size: 10.5px;
  }
  .btns {
    width: 100%;
    gap: 7px;
    flex-wrap: wrap;
  }
  .btns .farm-btn {
    flex: 1 1 auto;
    min-width: 0;
    white-space: nowrap;
    min-height: 46px;
    padding: 0 8px;
    font-size: 13.5px;
    border-radius: 14px;
  }
  .btns .farm-btn .price {
    font-size: 12px;
    padding: 2px 7px;
  }
}

/* 320 等超窄屏：压缩按钮间距与字号，三按钮不溢出 */
@media (max-width: 360px) {
  .btns {
    gap: 5px;
  }
  .btns .farm-btn {
    padding: 0 5px;
    font-size: 12.5px;
    gap: 3px;
  }
  .btns .farm-btn .price {
    padding: 2px 5px;
    font-size: 11px;
  }
}

/* 手机横屏：操作条改为单行，让出中部视野 */
@media (max-height: 520px) and (min-width: 640px) {
  .action {
    flex-wrap: nowrap;
    gap: 8px;
    padding: 6px calc(var(--safe-right) + 12px) calc(var(--safe-bottom) + 7px) calc(var(--safe-left) + 12px);
    border-radius: 18px 18px 0 0;
  }
  .action-badge {
    width: 36px;
    height: 36px;
    border-radius: 11px;
  }
  .action-badge :deep(.app-icon) {
    width: 22px;
    height: 22px;
  }
  .line1 {
    flex-wrap: nowrap;
    font-size: 12.5px;
    gap: 5px;
  }
  .coord {
    font-size: 13px;
  }
  .line2 {
    margin-top: 1px;
    flex-wrap: nowrap;
    overflow: hidden;
    font-size: 10.5px;
  }
  .sowing-mini {
  color: #2f6f1c;
  font-weight: 700;
}
.lodging-mini {
  color: #a3560c;
  font-weight: 800;
}
.line3 {
    margin-top: 1px;
    overflow: hidden;
    font-size: 10px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .blocked {
    margin-top: 1px;
    font-size: 10px;
  }
  .btns {
    width: auto;
    flex: none;
    gap: 6px;
  }
  .btns .farm-btn {
    flex: none;
    min-height: 42px;
    padding: 0 12px;
    border-radius: 13px;
    font-size: 12.5px;
  }
  .hint-pill {
    margin-bottom: calc(var(--safe-bottom) + 8px);
    padding: 5px 12px 5px 8px;
    font-size: 10.5px;
  }
}
</style>
