<script setup lang="ts">
/**
 * 实验室设备面板（M4）：
 * - 配液台：选培养基配方（愈伤/芽分化/生根/通用）
 * - 超净工作台：选材（花药/茎尖）→ 消毒滑条 → 消毒并接种（进度条）
 * - 培养架：温光 + 皿位格；点皿 → 培养物详情（转接培养基/快进/移栽/清理）
 * - 加倍槽（Lv2）：秋水仙素 浓度×时长 → DH / 异源多倍体
 * 面板遵循「子面板关闭回到上一级」：详情关闭回培养架；设备面板关闭回实验室室内。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore, type LabStationKey } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import { getSpecies } from '@/game/config/species'
import {
  RECIPES,
  RECIPE_IDS,
  LAB_TEMP_MIN,
  LAB_TEMP_MAX,
  LAB_PHOTO_MIN,
  LAB_PHOTO_MAX,
  photoLabel,
  STAGE_LABEL,
  KIND_LABEL,
  KIND_SHORT,
  INOCULATE_KNOWLEDGE_COST,
  RECIPE_SWITCH_COST,
  COLCHICINE_KNOWLEDGE_COST,
  COLCHICINE_MONEY_COST,
  labShelfCapacity,
  labUpgradeCost,
  ensureSmallField,
  smallFieldCapacity,
  sanitizeOutcome,
  colchicineOutcome,
  stageSuccessChance,
  coefKeyFor,
  cultureStageProgress,
  cultureRemainingDays,
  cultureDaysToPlantlet,
  canDoubleCulture,
  sampleBlockReason,
  transplantTargets,
  makeMedium,
  type TransplantTarget,
} from '@/game/core/lab'
import { fmtAmount } from '@/game/config/format'
import type { Culture, CultureKind, MediumRecipe, PlantState } from '@/game/core/types'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const cell = computed(() => ui.labScene)
const field = computed(() => (cell.value ? game.fields[cellKey(cell.value.x, cell.value.y)] : undefined))
const lab = computed(() => (field.value?.use === 'lab' ? field.value.lab : undefined))
const capacity = computed(() => (lab.value ? labShelfCapacity(lab.value.level) : 0))
const station = computed<LabStationKey | null>(() => ui.labStation)
const smallCap = computed(() => (lab.value ? smallFieldCapacity(lab.value.level) : 0))
const smallBeds = computed<Array<string | null>>(() => {
  const l = lab.value
  if (!l) return []
  return ensureSmallField(l).beds.slice()
})
const smallUsed = computed(() => smallBeds.value.filter(Boolean).length)
const smallVariants = computed(() => smallBeds.value.filter((id) => (id ? isVariantPlant(game.plants[id]) : false)).length)
function isVariantPlant(p: PlantState | undefined): boolean {
  if (!p) return false
  const ind = p.individual
  if (!ind) return false
  const pg = ind.polygenes
  const dev =
    Math.abs(pg.yield) +
    Math.abs(pg.seedYield) +
    Math.abs(pg.height) +
    Math.abs(ind.heightBias - 1) +
    Math.abs(ind.vigor - 1)
  return dev >= 0.22
}
function bedPlant(i: number): PlantState | undefined {
  const id = smallBeds.value[i - 1]
  return id ? game.plants[id] : undefined
}
function plantPos(p: PlantState): string {
  if (p.inLabBed) return `实验室小田地 床位 ${(p.labBed ?? 0) + 1}`
  if (p.inTrial) return `试验田(${p.x},${p.y}) ${plotTag(p.plotIndex ?? 0)}`
  return `(${p.x},${p.y}) 单元 ${(p.slotInField ?? 0) + 1}`
}
function pickBed(bedIndex: number) {
  if (!cell.value) return
  ui.closeLabStation()
  ui.openBedPicker(cell.value.x, cell.value.y, bedIndex)
}
function harvestBed(p: PlantState) {
  const res = game.selfHarvest(p.id)
  if (!res.ok) ui.toast(res.reason ?? '留种失败', 'warn')
}
function openBedPlantCard(p: PlantState) {
  const c = cell.value
  if (!c) return
  ui.openPlantCard(p.id)
  ui.closeLabStation()
}
const culture = computed<Culture | undefined>(() =>
  ui.labCultureId ? lab.value?.shelves.find((c) => c.id === ui.labCultureId) : undefined,
)

const panelTitle = computed(() => {
  if (culture.value) return `培养物 #${culture.value.id}`
  switch (station.value) {
    case 'media':
      return '配液台 · 培养基'
    case 'bench':
      return '超净工作台 · 取材接种'
    case 'shelf':
      return '培养架'
    case 'field':
      return '实验室小田地'
    case 'colchicine':
      return '秋水仙素加倍槽'
    default:
      return ''
  }
})

// ---------- 配液台 ----------
function chooseRecipe(rid: MediumRecipe) {
  if (!cell.value) return
  game.setLabRecipe(cell.value.x, cell.value.y, rid)
}

// ---------- 超净工作台 ----------
const sampleKind = ref<CultureKind>('anther')
const selectedPlantId = ref<string | null>(null)
const alcoholSec = ref(30)
const naclMin = ref(8)
const busy = ref(false)
let busyTimer: number | undefined
onBeforeUnmount(() => {
  if (busyTimer !== undefined) window.clearTimeout(busyTimer)
})

function initBench() {
  const pre = ui.labSourcePlantId
  if (pre && game.plants[pre]) {
    selectedPlantId.value = pre
    const p = game.plants[pre]
    sampleKind.value = sampleBlockReason(p, 'anther') === null ? 'anther' : 'shootTip'
  } else {
    selectedPlantId.value = null
    sampleKind.value = 'anther'
  }
}

watch(
  () => [ui.labStation, ui.labSourcePlantId] as const,
  ([st]) => {
    busy.value = false
    if (busyTimer !== undefined) {
      window.clearTimeout(busyTimer)
      busyTimer = undefined
    }
    if (st === 'bench') initBench()
  },
  { immediate: true },
)

interface SourceRow {
  p: PlantState
  name: string
  pos: string
  stageText: string
  block: string | null
}

function plotTag(index: number): string {
  return `${String.fromCharCode(65 + Math.floor(index / 4))}${(index % 4) + 1}`
}

function plantStageText(p: PlantState): string {
  if (p.stage === 'mature') return '成熟'
  if (p.stage === 'seedling') return `苗期 ${Math.floor(p.growth * 100)}%`
  return `生长期 ${Math.floor(p.growth * 100)}%`
}

const sourceRows = computed<SourceRow[]>(() => {
  const kind = sampleKind.value as 'anther' | 'shootTip'
  const rows: SourceRow[] = []
  for (const p of Object.values(game.plants)) {
    if (p.stage === 'dead' || p.stage === 'shattered') continue
    const sp = getSpecies(p.speciesId)
    const pos = plantPos(p)
    rows.push({
      p,
      name: `${sp.name} #${p.id}`,
      pos,
      stageText: plantStageText(p),
      block: sampleBlockReason(p, kind),
    })
  }
  // 适采优先、新株优先；最多列 60 条
  rows.sort((a, b) => Number(!!a.block) - Number(!!b.block) || b.p.id.localeCompare(a.p.id))
  const pre = selectedPlantId.value
  if (pre) {
    const i = rows.findIndex((r) => r.p.id === pre)
    if (i > 0) rows.unshift(rows.splice(i, 1)[0]!)
  }
  return rows.slice(0, 60)
})

const selectedSource = computed(() =>
  selectedPlantId.value ? game.plants[selectedPlantId.value] : undefined,
)
const selectedBlock = computed(() =>
  selectedSource.value ? sampleBlockReason(selectedSource.value, sampleKind.value) : '先选一株来源植株',
)
const sanitize = computed(() => sanitizeOutcome(alcoholSec.value, naclMin.value))
const benchRecipe = computed(() => RECIPES[lab.value?.recipe ?? 'callus'])

const benchReason = computed(() => {
  if (!lab.value) return '这里没有实验室'
  if (busy.value) return '正在消毒接种…'
  if (!selectedSource.value) return '先选一株来源植株'
  if (selectedBlock.value) return selectedBlock.value
  if (lab.value.shelves.length >= capacity.value) return `培养架 ${capacity.value} 个皿位已满（先移栽成苗或清理废皿）`
  if (Math.floor(game.knowledge) < INOCULATE_KNOWLEDGE_COST) return `知识不够（需 ${INOCULATE_KNOWLEDGE_COST}）`
  if (Math.floor(game.money) < benchRecipe.value.cost) return `经费不够（耗材 ¥${benchRecipe.value.cost}）`
  return ''
})

function setSanitize(a: number, n: number) {
  alcoholSec.value = a
  naclMin.value = n
}

function doInoculate() {
  if (!cell.value || benchReason.value || busy.value) return
  busy.value = true
  busyTimer = window.setTimeout(() => {
    busy.value = false
    busyTimer = undefined
    if (!cell.value || !selectedPlantId.value) return
    const res = game.inoculate(cell.value.x, cell.value.y, selectedPlantId.value, sampleKind.value as 'anther' | 'shootTip', {
      alcoholSec: alcoholSec.value,
      naclMin: naclMin.value,
    })
    if (res.ok) {
      ui.openLabStation('shelf')
    } else {
      ui.toast(res.reason ?? '接种失败', 'warn')
    }
  }, 650)
}

// ---------- 培养架 / 培养物详情 ----------
function progressPct(c: Culture): number {
  return lab.value ? Math.round(cultureStageProgress(c, lab.value) * 100) : 0
}

function ploidyText(c: Culture): string {
  if (c.ploidy === 'n') return '单倍体 n'
  if (c.ploidy === '2n') return c.origin === 'dh' ? 'DH 2n' : '2n'
  return c.doubled ? '多倍体 x' : '杂种/多倍体 x'
}

function stageTone(c: Culture): string {
  if (c.stage === 'plantlet') return 'is-done'
  if (c.stage === 'dead' || c.stage === 'contaminated') return 'is-bad'
  return 'is-run'
}

function setTemp(t: number) {
  if (cell.value) game.setLabSettings(cell.value.x, cell.value.y, { temp: t })
}
function setPhoto(p: number) {
  if (cell.value) game.setLabSettings(cell.value.x, cell.value.y, { photoperiod: p })
}
function onTempInput(e: Event) {
  setTemp(Number((e.target as HTMLInputElement).value))
}
function onPhotoInput(e: Event) {
  setPhoto(Number((e.target as HTMLInputElement).value))
}
function onConcInput(e: Event) {
  conc.value = Number((e.target as HTMLInputElement).value)
}
function onHoursInput(e: Event) {
  hours.value = Number((e.target as HTMLInputElement).value)
}

function isActiveStage(c: Culture): boolean {
  return c.stage === 'inoculated' || c.stage === 'callus' || c.stage === 'shoot' || c.stage === 'root'
}

const detailProgress = computed(() => (culture.value && lab.value ? Math.round(cultureStageProgress(culture.value, lab.value) * 100) : 0))
const detailChance = computed(() =>
  culture.value && lab.value && isActiveStage(culture.value) ? stageSuccessChance(culture.value, lab.value.settings) : 1,
)
const detailRemain = computed(() =>
  culture.value && lab.value ? cultureRemainingDays(culture.value, lab.value) : 0,
)
const detailToPlantlet = computed(() =>
  culture.value && lab.value ? cultureDaysToPlantlet(culture.value, lab.value) : 0,
)
const detailFFDays = computed(() => Math.max(1, Math.ceil(detailRemain.value)))
const detailFFCost = computed(() => Math.max(1000, Math.ceil(detailFFDays.value * 3000)))
const desiredRecipe = computed(() => {
  const c = culture.value
  if (!c) return null
  const key = coefKeyFor(c.kind, c.stage)
  return key as MediumRecipe | null
})
const desiredText = computed(() => {
  if (!culture.value) return ''
  if (culture.value.stage === 'root') return '生根完成后自动成苗，无需转换系数'
  const k = desiredRecipe.value
  return k ? RECIPES[k].name : '—'
})

function chanceWith(c: Culture, rid: MediumRecipe): number {
  if (!lab.value) return 0
  return stageSuccessChance({ ...c, medium: makeMedium(rid) }, lab.value.settings)
}

function switchMedium(rid: MediumRecipe) {
  if (!cell.value || !culture.value) return
  const res = game.changeCultureMedium(cell.value.x, cell.value.y, culture.value.id, rid)
  if (!res.ok) ui.toast(res.reason ?? '无法转接', 'warn')
}

function fastForward() {
  if (!cell.value || !culture.value) return
  const res = game.fastForwardCulture(cell.value.x, cell.value.y, culture.value.id)
  if (!res.ok) ui.toast(res.reason ?? '无法快进', 'warn')
}

function askDiscard() {
  if (!cell.value || !culture.value) return
  const c = culture.value
  const x = cell.value.x
  const y = cell.value.y
  ui.ask({
    title: `清理培养皿 #${c.id}？`,
    text: `当前阶段「${STAGE_LABEL[c.stage]}」。清理后培养物直接丢弃、不返还耗材；成苗请先移栽。`,
    confirmText: '清理',
    danger: true,
    onConfirm: () => {
      const res = game.discardCulture(x, y, c.id)
      if (!res.ok) ui.toast(res.reason ?? '清理失败', 'warn')
      else if (ui.labCultureId === c.id) ui.closeLabCulture()
    },
  })
}

// 移栽目标
const pickingTarget = ref(false)
const targets = computed<TransplantTarget[]>(() =>
  ui.labCultureId && cell.value ? transplantTargets(game.$state, cell.value.x, cell.value.y) : [],
)
watch(
  () => ui.labCultureId,
  () => {
    pickingTarget.value = false
  },
)
function doTransplant(t: TransplantTarget) {
  if (!cell.value || !culture.value) return
  const res = game.transplantCulture(cell.value.x, cell.value.y, culture.value.id, t)
  if (res.ok) {
    pickingTarget.value = false
    ui.openLabStation('shelf')
  } else {
    ui.toast(res.reason ?? '移栽失败', 'warn')
  }
}

// ---------- 加倍槽 ----------
const colchTargetId = ref<string | null>(null)
const conc = ref(0.15)
const hours = ref(18)

const doubleables = computed<Culture[]>(() =>
  (lab.value?.shelves ?? []).filter((c) => canDoubleCulture(c)),
)
const colchTarget = computed<Culture | undefined>(() => {
  const list = doubleables.value
  if (!list.length) return undefined
  return list.find((c) => c.id === colchTargetId.value) ?? list[0]
})
const colchOut = computed(() => colchicineOutcome(conc.value, hours.value))
const colchReason = computed(() => {
  if (!lab.value) return '这里没有实验室'
  if (lab.value.level < 2) return '需要实验室 Lv2'
  if (!colchTarget.value) return '没有可加倍的培养物'
  if (Math.floor(game.knowledge) < COLCHICINE_KNOWLEDGE_COST) return `知识不够（需 ${COLCHICINE_KNOWLEDGE_COST}）`
  if (Math.floor(game.money) < COLCHICINE_MONEY_COST) return `经费不够（试剂 ¥${COLCHICINE_MONEY_COST}）`
  return ''
})

function pickColch(cid: string) {
  colchTargetId.value = cid
}

function doColchicine() {
  if (!cell.value || colchReason.value || !colchTarget.value) return
  const cid = colchTarget.value.id
  const res = game.colchicine(cell.value.x, cell.value.y, cid, conc.value, hours.value)
  if (res.ok && res.status === 'doubled') {
    ui.openLabStation('shelf')
    ui.openLabCulture(cid)
  }
}

// 详情里「送加倍槽」
function sendToColchicine() {
  if (!culture.value) return
  colchTargetId.value = culture.value.id
}

const pct = (v: number) => `${Math.round(v * 100)}%`
</script>

<template>
  <div v-if="station && lab" class="station-mask" @click.self="ui.closeLabStation()">
    <section class="station-panel farm-panel" role="dialog" :aria-label="panelTitle">
      <header class="sp-head">
        <button v-if="culture" class="sp-back" type="button" @click="ui.closeLabCulture()">‹ 培养架</button>
        <b class="sp-title">{{ panelTitle }}</b>
        <button class="farm-close sp-close" type="button" aria-label="关闭面板" @click="ui.closeLabStation()">
          <AppIcon name="close" :size="15" />
        </button>
      </header>

      <div class="sp-body">
        <!-- ============ 配液台 ============ -->
        <template v-if="station === 'media' && !culture">
          <p class="sp-note">
            接种时按当前配方扣耗材；不同阶段用对型配方成功率更高，可在培养物详情里「转接培养基」（¥{{ RECIPE_SWITCH_COST }}/次）。
          </p>
          <div v-for="rid in RECIPE_IDS" :key="rid" class="recipe-card" :class="{ active: lab.recipe === rid }">
            <div class="rc-top">
              <b>{{ RECIPES[rid].name }}</b>
              <span class="rc-cost">¥{{ RECIPES[rid].cost }}/皿</span>
              <i v-if="lab.recipe === rid" class="rc-cur">当前选用</i>
            </div>
            <p class="rc-desc">{{ RECIPES[rid].desc }}</p>
            <div class="rc-mix">
              <span>2,4-D {{ RECIPES[rid].auxin }} mg/L</span>
              <span>6-BA {{ RECIPES[rid].cytokinin }} mg/L</span>
              <span>蔗糖 {{ RECIPES[rid].sucrose }} g/L</span>
              <span>琼脂 {{ RECIPES[rid].agar }} g/L</span>
            </div>
            <div class="rc-bars">
              <span class="rc-bar">愈伤诱导 <b>{{ pct(RECIPES[rid].coef.callus) }}</b></span>
              <span class="rc-bar">芽分化 <b>{{ pct(RECIPES[rid].coef.shoot) }}</b></span>
              <span class="rc-bar">生根 <b>{{ pct(RECIPES[rid].coef.root) }}</b></span>
            </div>
            <button
              class="farm-btn farm-btn--sm rc-btn"
              type="button"
              :disabled="lab.recipe === rid"
              @click="chooseRecipe(rid)"
            >
              {{ lab.recipe === rid ? '已选用' : '选用此配方' }}
            </button>
          </div>
        </template>

        <!-- ============ 超净工作台 ============ -->
        <template v-else-if="station === 'bench' && !culture">
          <div class="kind-tabs" role="tablist" aria-label="外植体类型">
            <button
              class="kind-tab"
              :class="{ active: sampleKind === 'anther' }"
              type="button"
              :disabled="busy"
              @click="sampleKind = 'anther'"
            >
              花药培养
              <small>单倍体苗 n → 加倍成 DH</small>
            </button>
            <button
              class="kind-tab"
              :class="{ active: sampleKind === 'shootTip' }"
              type="button"
              :disabled="busy"
              @click="sampleKind = 'shootTip'"
            >
              茎尖快繁
              <small>无性系苗 · 保留原株核基因型</small>
            </button>
          </div>
          <p class="sp-note">
            <template v-if="sampleKind === 'anther'">
              取生长期的花药（已成熟会错过）：培养成单倍体苗，不育；在 Lv2 加倍槽加倍后成为纯合 DH 纯系。
            </template>
            <template v-else>
              取茎尖/侧芽：苗期、生长期或成熟株均可；成苗后是与来源株一致的无性系苗。
            </template>
          </p>

          <h5 class="sp-h">① 选来源植株（{{ sourceRows.length }}）<em v-if="selectedSource">已选 {{ selectedSource.speciesId }} #{{ selectedSource.id }}</em></h5>
          <div class="src-list" role="listbox" aria-label="来源植株">
            <button
              v-for="r in sourceRows"
              :key="r.p.id"
              class="src-row"
              :class="{ active: selectedPlantId === r.p.id, blocked: !!r.block, picked: r.p.id === ui.labSourcePlantId }"
              type="button"
              :disabled="busy"
              :title="r.block || '适采'"
              @click="selectedPlantId = r.p.id"
            >
              <span class="src-main">
                <b>{{ r.name }}</b>
                <small>{{ r.pos }} · {{ r.stageText }}</small>
              </span>
              <span class="src-tag" :class="r.block ? 'bad' : 'ok'">{{ r.block ? r.block : '适采' }}</span>
            </button>
            <p v-if="!sourceRows.length" class="empty-line">田里还没有植株——先去浮岛种上作物。</p>
          </div>

          <h5 class="sp-h">② 消毒（75% 酒精 → 2% 次氯酸钠 → 无菌水洗）</h5>
          <div class="sani-row">
            <label for="sani-alc">酒精 {{ alcoholSec }}s</label>
            <input id="sani-alc" v-model.number="alcoholSec" type="range" min="10" max="60" step="5" :disabled="busy" />
          </div>
          <div class="sani-row">
            <label for="sani-nacl">次氯酸钠 {{ naclMin }}min</label>
            <input id="sani-nacl" v-model.number="naclMin" type="range" min="3" max="20" step="1" :disabled="busy" />
          </div>
          <div class="sani-presets">
            <button type="button" class="mini-pill" :disabled="busy" @click="setSanitize(30, 8)">标准 30s / 8min</button>
            <button type="button" class="mini-pill" :disabled="busy" @click="setSanitize(20, 6)">轻消毒 20s / 6min</button>
            <button type="button" class="mini-pill" :disabled="busy" @click="setSanitize(45, 12)">重消毒 45s / 12min</button>
            <button type="button" class="mini-pill" :disabled="busy" @click="setSanitize(60, 20)">极限 60s / 20min</button>
          </div>
          <p class="sani-out">
            预计
            <b :class="{ warn: sanitize.contamination > 0.15 }">污染风险 {{ pct(sanitize.contamination) }}</b>
            ·
            <b :class="{ warn: sanitize.death > 0.15 }">外植体死亡 {{ pct(sanitize.death) }}</b>
            <small>（时间太短易污染，太长伤外植体）</small>
          </p>

          <h5 class="sp-h">③ 培养基与接种</h5>
          <div class="bench-summary">
            <div><em>培养基</em><b>{{ benchRecipe.name }}（¥{{ benchRecipe.cost }}/皿）</b></div>
            <div><em>消耗</em><b>知识 {{ INOCULATE_KNOWLEDGE_COST }} · 经费 ¥{{ fmtAmount(benchRecipe.cost) }}</b></div>
            <div><em>皿位</em><b>{{ lab.shelves.length }}/{{ capacity }}（占 1 格）</b></div>
            <div><em>当前温度 / 光照</em><b>{{ lab.settings.temp.toFixed(1) }}℃ · {{ photoLabel(lab.settings.photoperiod) }}</b></div>
          </div>
          <div v-if="benchReason" class="sp-block">{{ benchReason }}</div>
          <div v-if="busy" class="sp-progress" aria-label="消毒接种中"><i></i></div>
          <button class="farm-btn farm-btn--green sp-main-btn" type="button" :disabled="!!benchReason" @click="doInoculate">
            <AppIcon name="flask" :size="18" />
            <span>{{ busy ? '消毒接种中…' : '消毒并接种' }}</span>
            <span v-if="!busy" class="price">-{{ INOCULATE_KNOWLEDGE_COST }} 知识 · -¥{{ benchRecipe.cost }}</span>
          </button>
        </template>

        <!-- ============ 培养架 ============ -->
        <template v-else-if="station === 'shelf' && !culture">
          <div class="env-row">
            <div class="env-group">
              <span class="env-label">温度</span>
              <input
                class="env-range"
                type="range"
                aria-label="培养温度"
                :min="LAB_TEMP_MIN"
                :max="LAB_TEMP_MAX"
                step="0.5"
                :value="lab.settings.temp"
                @input="onTempInput"
              />
              <b class="env-val">{{ lab.settings.temp.toFixed(1) }}℃</b>
            </div>
            <div class="env-group">
              <span class="env-label">光周期</span>
              <input
                class="env-range"
                type="range"
                aria-label="光周期"
                :min="LAB_PHOTO_MIN"
                :max="LAB_PHOTO_MAX"
                step="1"
                :value="lab.settings.photoperiod"
                @input="onPhotoInput"
              />
              <b class="env-val">{{ photoLabel(lab.settings.photoperiod) }}</b>
            </div>
          </div>
          <p class="sp-note">
            拖动滑条随时调温光；点皿位查看培养物，可快进、转接或移栽。皿位 {{ lab.shelves.length }}/{{ capacity }}。
          </p>

          <div class="shelf-grid" :style="{ gridTemplateColumns: capacity > 8 ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))' }">
            <button
              v-for="i in capacity"
              :key="`slot-${i}`"
              class="slot-card"
              :class="lab.shelves[i - 1] ? stageTone(lab.shelves[i - 1]!) : 'is-empty'"
              type="button"
              :disabled="!lab.shelves[i - 1]"
              @click="lab.shelves[i - 1] && ui.openLabCulture(lab.shelves[i - 1]!.id)"
            >
              <template v-if="lab.shelves[i - 1]">
                <div class="slot-top">
                  <b>#{{ lab.shelves[i - 1]!.id }}</b>
                  <span class="slot-kind">{{ KIND_SHORT[lab.shelves[i - 1]!.kind] }}</span>
                  <i class="slot-ploidy">{{ ploidyText(lab.shelves[i - 1]!) }}</i>
                </div>
                <div class="slot-stage">{{ STAGE_LABEL[lab.shelves[i - 1]!.stage] }}</div>
                <div class="slot-bar"><i :style="{ width: progressPct(lab.shelves[i - 1]!) + '%' }"></i></div>
                <div class="slot-foot">{{ lab.shelves[i - 1]!.day.toFixed(1) }} 日 · {{ RECIPES[lab.shelves[i - 1]!.medium.recipe].short }}型</div>
              </template>
              <template v-else>
                <span class="slot-empty-mark">＋</span>
                <span class="slot-empty-text">空皿位</span>
              </template>
            </button>
          </div>
          <p v-if="lab.shelves.some((c) => c.stage === 'plantlet')" class="sp-note ok-note">
            有 {{ lab.shelves.filter((c) => c.stage === 'plantlet').length }} 皿已成苗：点开可移栽到普通农田 / 试验田小区。
          </p>
        </template>

        <!-- ============ 培养物详情 ============ -->
        <template v-else-if="culture">
          <div class="cd-top">
            <span class="cd-kind">{{ KIND_LABEL[culture.kind] }} · {{ culture.sourceLabel }}</span>
            <span class="cd-chip" :class="stageTone(culture)">{{ STAGE_LABEL[culture.stage] }}</span>
            <span class="cd-chip ploidy">{{ ploidyText(culture) }}</span>
            <span class="cd-chip purity">纯度 {{ culture.purityLocked ? 100 : culture.purity }}%{{ culture.purityLocked ? '（锁定）' : '' }}</span>
          </div>

          <template v-if="isActiveStage(culture)">
            <div class="cd-progress">
              <div class="bar"><i :style="{ width: detailProgress + '%' }"></i></div>
              <span>{{ STAGE_LABEL[culture.stage] }} {{ detailProgress }}%</span>
            </div>
          </template>

          <div class="cd-sec">
            <h5>培养数据</h5>
            <div class="kvs">
              <div><em>来源</em><b>{{ culture.sourceLabel }}{{ culture.inTrial ? '（试验田材料）' : '' }}</b></div>
              <div><em>代次</em><b>第 {{ culture.generation }} 代</b></div>
              <div><em>培养基</em><b>{{ RECIPES[culture.medium.recipe].name }}（2,4-D {{ culture.medium.auxin }} / 6-BA {{ culture.medium.cytokinin }}）</b></div>
              <div><em>已培养</em><b>{{ culture.day.toFixed(1) }} 游戏日</b></div>
              <template v-if="isActiveStage(culture)">
                <div><em>当前阶段剩余</em><b>约 {{ detailRemain.toFixed(2) }} 游戏日</b></div>
                <div>
                  <em>阶段成功率</em>
                  <b :class="{ warn: detailChance < 0.8 }">{{ pct(detailChance) }}</b>
                </div>
                <div>
                  <em>污染风险</em>
                  <b :class="{ warn: culture.contamination > 0.12 }">{{ pct(culture.contamination) }}</b>
                </div>
                <div><em>预计到成苗</em><b>约 {{ detailToPlantlet.toFixed(1) }} 游戏日</b></div>
              </template>
              <template v-if="culture.stage === 'plantlet'">
                <div><em>结实率</em><b>{{ culture.doubled && culture.ploidy === 'x' ? `部分不育 ${pct(culture.fertilityProb)}` : culture.ploidy === 'n' ? '单倍体不育（需加倍）' : '可育' }}</b></div>
                <div><em>状态</em><b>{{ culture.origin === 'dh' ? 'DH 纯合系 · 可直接移栽留种' : culture.clone ? '无性系苗 · 核基因型与原株一致' : '成苗 · 可移栽' }}</b></div>
              </template>
            </div>
          </div>

          <div v-if="isActiveStage(culture)" class="cd-sec">
            <h5>转接培养基（¥{{ RECIPE_SWITCH_COST }}/次）</h5>
            <p class="cd-tip">当前阶段「{{ STAGE_LABEL[culture.stage] }}」对型配方：<b>{{ desiredText }}</b>。换对配方可提高下一阶段成功率。</p>
            <div class="chip-row">
              <button
                v-for="rid in RECIPE_IDS"
                :key="rid"
                class="rec-chip"
                :class="{ active: culture.medium.recipe === rid }"
                type="button"
                @click="switchMedium(rid)"
              >
                {{ RECIPES[rid].short }}型
                <small>{{ pct(chanceWith(culture, rid)) }}</small>
              </button>
            </div>
          </div>

          <p v-if="culture.stage === 'plantlet' && culture.ploidy === 'n'" class="sp-note warn-note">
            这是单倍体苗（不育）：送 Lv2 加倍槽加倍成 DH（100% 纯合）才可正常自交留种；直接移栽也能活，但只能当材料。
          </p>
          <p v-if="culture.stage === 'contaminated'" class="sp-note warn-note">
            整皿被污染，不能继续培养——请清理丢弃（不占皿位）。
          </p>
          <p v-if="culture.stage === 'dead'" class="sp-note warn-note">
            外植体褐化死亡（消毒过度、配方不适或环境不利）——请清理丢弃。
          </p>

          <div class="cd-btns">
            <button
              v-if="isActiveStage(culture)"
              class="farm-btn farm-btn--green"
              type="button"
              @click="fastForward"
            >
              快进到下一阶段 ¥{{ fmtAmount(detailFFCost) }}
            </button>
            <button
              v-if="culture.stage === 'plantlet'"
              class="farm-btn farm-btn--green"
              type="button"
              @click="pickingTarget = !pickingTarget"
            >
              {{ pickingTarget ? '收起移栽目标' : '移栽到田里' }}
            </button>
            <button
              v-if="canDoubleCulture(culture)"
              class="farm-btn"
              type="button"
              :disabled="lab.level < 2"
              :title="lab.level < 2 ? '需要实验室 Lv2 加倍槽' : '送加倍槽做秋水仙素加倍'"
              @click="sendToColchicine(); ui.openLabStation('colchicine')"
            >
              送加倍槽
            </button>
            <button class="farm-btn farm-btn--cream" type="button" @click="askDiscard">清理</button>
          </div>

          <div v-if="pickingTarget && culture.stage === 'plantlet'" class="target-list">
            <h5>选择移栽目标（{{ targets.length }} 处可选）</h5>
            <button
              v-for="t in targets"
              :key="t.label"
              class="target-btn"
              type="button"
              @click="doTransplant(t)"
            >
              {{ t.label }}
            </button>
            <p v-if="!targets.length" class="empty-line">没有可用目标：先解锁空地、清出普通农田空单元，或给试验田留空小区。</p>
          </div>
        </template>

        <!-- ============ 小田地 ============ -->
        <template v-else-if="station === 'field' && !culture">
          <p class="sp-note">
            小田地 {{ smallCap }} 床 · 已种 {{ smallUsed }} 床（变异株 {{ smallVariants }}）。每床 1 粒 → 1 株单株，成熟后可「自交留种」扩繁（种子直接进主库）；点植株卡可看性状并去育种台杂交。
          </p>
          <div class="bed-grid">
            <div
              v-for="i in smallCap"
              :key="`bed-${i}`"
              class="bed-card"
              :class="{ 'is-empty': !bedPlant(i), 'is-variant': isVariantPlant(bedPlant(i)) }"
            >
              <template v-if="bedPlant(i)">
                <button class="bed-main" type="button" @click="openBedPlantCard(bedPlant(i)!)">
                  <span class="bed-top">
                    <b>床 {{ i }} · #{{ bedPlant(i)!.id }}</b>
                    <i v-if="isVariantPlant(bedPlant(i))" class="bed-var">变异株</i>
                  </span>
                  <small>{{ getSpecies(bedPlant(i)!.speciesId).name }} · {{ plantStageText(bedPlant(i)!) }} · 纯度 {{ bedPlant(i)!.purity }}%</small>
                  <span class="slot-bar"><i :style="{ width: Math.round(bedPlant(i)!.growth * 100) + '%' }"></i></span>
                  <span class="bed-seed">种子累积 {{ bedPlant(i)!.seedAccum.toFixed(1) }} 粒{{ bedPlant(i)!.seedHarvested ? ' · 已留种' : '' }}</span>
                </button>
                <button
                  class="farm-btn farm-btn--green bed-btn"
                  type="button"
                  :disabled="bedPlant(i)!.stage !== 'mature' || !!bedPlant(i)!.seedHarvested"
                  @click="harvestBed(bedPlant(i)!)"
                >
                  自交留种
                </button>
              </template>
              <template v-else>
                <button class="bed-empty" type="button" @click="pickBed(i - 1)">
                  <span class="bed-plus">＋</span>
                  <b>床位 {{ i }}</b>
                  <small>选一份种子播 1 株</small>
                </button>
              </template>
            </div>
          </div>
          <p class="sp-note ok-note" v-if="smallVariants > 0">
            变异株 {{ smallVariants }} 株：点开植株卡查看性状，成熟留种即可把变异扩繁成新品系。
          </p>
        </template>

        <!-- ============ 加倍槽 ============ -->
        <template v-else-if="station === 'colchicine'">
          <div v-if="lab.level < 2" class="lock-box">
            <AppIcon name="lock" :size="20" />
            <div>
              <b>秋水仙素加倍槽需要实验室 Lv2</b>
              <p>回到浮岛选中实验室，点「升级」（¥{{ fmtAmount(labUpgradeCost(lab.level)) }}）：解锁加倍槽，培养架扩到 12 皿位。</p>
            </div>
          </div>
          <template v-else>
            <p class="sp-note">
              对象为不育的单倍体苗或远缘杂种苗。浓度越高、时间越长，成功与死亡风险都越高；成功可得到纯合 DH 或可育的异源多倍体。
            </p>
            <h5 class="sp-h">① 选材料（可加倍 {{ doubleables.length }} 皿）</h5>
            <div class="colch-list">
              <button
                v-for="c in doubleables"
                :key="c.id"
                class="src-row"
                :class="{ active: colchTarget?.id === c.id }"
                type="button"
                @click="pickColch(c.id)"
              >
                <span class="src-main">
                  <b>#{{ c.id }} {{ KIND_LABEL[c.kind] }} · {{ c.sourceLabel }}</b>
                  <small>{{ STAGE_LABEL[c.stage] }} · {{ c.ploidy === 'n' ? '单倍体 n' : '杂种/多倍体 x（不育）' }} · 纯度 {{ c.purityLocked ? 100 : c.purity }}% · {{ c.doubled ? '已加倍' : '未加倍' }}</small>
                </span>
                <span class="src-tag ok">{{ c.doubled ? '已加倍' : '可加倍' }}</span>
              </button>
              <p v-if="!doubleables.length" class="empty-line">
                还没有可加倍的材料：先在超净台做「花药培养」并养到成苗，或做跨物种杂交拿幼胚。
              </p>
            </div>

            <h5 class="sp-h">② 秋水仙素浓度 × 时长</h5>
            <div class="env-group">
              <span class="env-label">浓度</span>
              <input
                class="env-range"
                type="range"
                aria-label="秋水仙素浓度"
                min="0.05"
                max="0.2"
                step="0.01"
                :value="conc"
                @input="onConcInput"
              />
              <b class="env-val">{{ conc.toFixed(2) }}%</b>
            </div>
            <div class="env-group">
              <span class="env-label">时长</span>
              <input
                class="env-range"
                type="range"
                aria-label="处理时长"
                min="12"
                max="24"
                step="1"
                :value="hours"
                @input="onHoursInput"
              />
              <b class="env-val">{{ hours }}h</b>
            </div>
            <p class="sani-out">
              预计
              <b :class="{ warn: colchOut.success < 0.5 }">加倍成功 {{ pct(colchOut.success) }}</b>
              ·
              <b :class="{ warn: colchOut.death > 0.2 }">苗死亡 {{ pct(colchOut.death) }}</b>
              <small>（其余为存活但未加倍，可再试）</small>
            </p>
            <div class="bench-summary">
              <div><em>消耗</em><b>知识 {{ COLCHICINE_KNOWLEDGE_COST }} · 试剂 ¥{{ fmtAmount(COLCHICINE_MONEY_COST) }}</b></div>
              <div><em>选中材料</em><b>{{ colchTarget ? `#${colchTarget.id} ${KIND_LABEL[colchTarget.kind]}` : '—' }}</b></div>
            </div>
            <div v-if="colchReason" class="sp-block">{{ colchReason }}</div>
            <button class="farm-btn farm-btn--green sp-main-btn" type="button" :disabled="!!colchReason" @click="doColchicine">
              <AppIcon name="flask" :size="18" />
              <span>秋水仙素处理（{{ conc }}% × {{ hours }}h）</span>
              <span class="price">-{{ COLCHICINE_KNOWLEDGE_COST }} 知识 · -¥{{ COLCHICINE_MONEY_COST }}</span>
            </button>
          </template>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.station-mask {
  position: fixed;
  inset: 0;
  z-index: 72;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 12px calc(var(--safe-right) + 16px) 12px 16px;
  background: rgba(38, 28, 16, 0.32);
  font-family: var(--font-game);
}
.station-panel {
  width: min(470px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 22px;
  background: linear-gradient(180deg, #fff9ec, #fff1d4);
}
.sp-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: linear-gradient(180deg, #b67840, #99602e);
  color: #fff6df;
  flex: none;
}
.sp-back {
  border: 2px solid #6e401c;
  background: #fff4da;
  color: var(--brown-800);
  border-radius: 10px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  padding: 6px 9px;
  cursor: pointer;
  box-shadow: 0 2px 0 #6e401c;
}
.sp-back:active {
  transform: translateY(1px);
  box-shadow: none;
}
.sp-title {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 900;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-close {
  flex: none;
}
.sp-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px 13px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sp-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink-soft);
  background: rgba(255, 255, 255, 0.6);
  border: 1.5px solid rgba(182, 120, 64, 0.28);
  border-radius: 12px;
  padding: 7px 9px;
}
.sp-note.ok-note {
  background: #ecf9d8;
  border-color: #a4d678;
  color: #2f6d19;
  font-weight: 800;
}
.sp-note.warn-note {
  background: #fff1d6;
  border-color: #e9b155;
  color: #7a4a00;
  font-weight: 800;
}
.sp-h {
  margin: 4px 0 0;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.sp-h em {
  font-style: normal;
  font-weight: 700;
  font-size: 10.5px;
  color: var(--ink-faint);
}
.sp-block {
  font-size: 11.5px;
  font-weight: 800;
  color: #a33a1a;
  background: #ffe6dc;
  border: 1.5px solid #e08a6c;
  border-radius: 10px;
  padding: 6px 9px;
}
.sp-main-btn {
  width: 100%;
  justify-content: center;
  gap: 6px;
  min-height: 46px;
}
.sp-progress {
  height: 10px;
  border-radius: 999px;
  background: #efd9b4;
  border: 1.5px solid var(--brown-500);
  overflow: hidden;
}
.sp-progress i {
  display: block;
  height: 100%;
  width: 35%;
  border-radius: 999px;
  background: linear-gradient(90deg, #8ad84e, #3c9224);
  animation: sp-slide 0.65s ease-in-out infinite alternate;
}
@keyframes sp-slide {
  from {
    transform: translateX(-30%);
  }
  to {
    transform: translateX(230%);
  }
}

/* 配方卡 */
.recipe-card {
  border: 2px solid rgba(182, 120, 64, 0.35);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.62);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.recipe-card.active {
  border-color: #6aae3c;
  background: #f3fbe6;
  box-shadow: 0 0 0 2px rgba(106, 174, 60, 0.18);
}
.rc-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.rc-top b {
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
}
.rc-cost {
  font-size: 11px;
  font-weight: 800;
  color: var(--ink-soft);
}
.rc-cur {
  margin-left: auto;
  font-style: normal;
  font-size: 10px;
  font-weight: 900;
  color: #2f6d19;
  background: #dcf5c4;
  border: 1.5px solid #8cc85c;
  border-radius: 999px;
  padding: 1px 7px;
}
.rc-desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.4;
  color: var(--ink-soft);
}
.rc-mix {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-faint);
}
.rc-bars {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.rc-bar {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  background: #fff7e3;
  border: 1.5px solid rgba(182, 120, 64, 0.3);
  border-radius: 8px;
  padding: 2px 7px;
}
.rc-bar b {
  color: var(--brown-800);
  margin-left: 2px;
}
.rc-btn {
  align-self: flex-start;
}

/* 超净台 */
.kind-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.kind-tab {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 7px 9px;
  border-radius: 12px;
  border: 2px solid var(--brown-500, #b67d47);
  background: #fffaf0;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 900;
  cursor: pointer;
  text-align: left;
}
.kind-tab small {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
}
.kind-tab.active {
  border-color: #4f9a2b;
  background: #e8f9d4;
  color: #2f6d19;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.8);
}
.src-list,
.colch-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 190px;
  overflow-y: auto;
  padding-right: 2px;
}
.src-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border-radius: 11px;
  border: 1.5px solid rgba(182, 120, 64, 0.32);
  background: rgba(255, 255, 255, 0.72);
  font-family: inherit;
  color: var(--ink);
  cursor: pointer;
}
.src-row.active {
  border-color: #4f9a2b;
  background: #eaf9d8;
  box-shadow: 0 0 0 2px rgba(79, 154, 43, 0.16);
}
.src-row.blocked {
  opacity: 0.72;
}
.src-row.picked .src-main b::after {
  content: ' · 取材株';
  color: #2f6d19;
  font-size: 10px;
}
.src-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.src-main b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.src-main small {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.src-tag {
  flex: none;
  max-width: 46%;
  font-size: 9.5px;
  font-weight: 800;
  border-radius: 8px;
  padding: 2px 6px;
  line-height: 1.25;
  text-align: right;
}
.src-tag.ok {
  color: #2f6d19;
  background: #dff5c8;
  border: 1px solid #94cc62;
}
.src-tag.bad {
  color: #8c2e14;
  background: #ffe1d6;
  border: 1px solid #e08a6c;
}
.sani-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sani-row label {
  flex: none;
  width: 112px;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
  font-variant-numeric: tabular-nums;
}
.sani-row input[type='range'] {
  flex: 1;
  min-width: 0;
  accent-color: #4f9a2b;
  height: 24px;
}
.sani-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.mini-pill {
  padding: 5px 9px;
  border-radius: 999px;
  border: 1.5px solid var(--brown-500, #b67d47);
  background: #fffaf0;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
}
.mini-pill.active {
  background: #ffe08a;
  border-color: #b8770a;
  color: #5c3a00;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.65);
}
.mini-pill:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.sani-out {
  margin: 0;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.5;
  background: #fff7e3;
  border-radius: 10px;
  padding: 6px 9px;
  border: 1.5px solid rgba(182, 120, 64, 0.28);
}
.sani-out b {
  color: #1f6b16;
}
.sani-out b.warn {
  color: #b03a16;
}
.sani-out small {
  display: block;
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-faint);
}
.bench-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 7px;
}
.bench-summary > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 5px 7px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.6);
  border: 1.5px solid rgba(182, 120, 64, 0.26);
  min-width: 0;
}
.bench-summary em {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
}
.bench-summary b {
  font-size: 11px;
  font-weight: 900;
  color: var(--brown-800);
  line-height: 1.35;
}

/* 培养架 */
.env-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.env-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.env-label {
  width: 44px;
  flex: none;
  font-size: 11px;
  font-weight: 900;
  color: var(--brown-800);
}
.shelf-grid {
  display: grid;
  gap: 7px;
}
.slot-card {
  min-height: 98px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 3px;
  padding: 7px 8px;
  border-radius: 13px;
  border: 2px solid rgba(122, 74, 34, 0.45);
  background: rgba(255, 255, 255, 0.78);
  font-family: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.slot-card.is-empty {
  justify-content: center;
  align-items: center;
  border-style: dashed;
  border-color: rgba(122, 74, 34, 0.3);
  background: rgba(255, 255, 255, 0.4);
  color: var(--ink-faint);
  cursor: default;
}
.slot-card.is-done {
  border-color: #4f9a2b;
  background: #effbe0;
}
.slot-card.is-bad {
  border-color: #d07a58;
  background: #fff0e8;
}
.slot-empty-mark {
  font-size: 18px;
  font-weight: 900;
  line-height: 1;
}
.slot-empty-text {
  font-size: 10.5px;
  font-weight: 800;
}
.slot-top {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.slot-top b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.slot-kind {
  font-size: 10px;
  font-weight: 800;
  color: var(--ink-soft);
}
.slot-ploidy {
  margin-left: auto;
  font-style: normal;
  font-size: 9px;
  font-weight: 900;
  color: #5a3b80;
  background: #efe6ff;
  border-radius: 6px;
  padding: 1px 4px;
  white-space: nowrap;
}
.slot-stage {
  font-size: 11.5px;
  font-weight: 900;
  color: #2f6d19;
}
.slot-card.is-bad .slot-stage {
  color: #a33a1a;
}
.slot-bar {
  height: 7px;
  border-radius: 999px;
  background: #ecd8b5;
  overflow: hidden;
}
.slot-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #8ad84e, #3c9224);
  border-radius: 999px;
}
.slot-foot {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 培养物详情 */
.cd-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.cd-kind {
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
  flex: 1 1 100%;
}
.cd-chip {
  font-size: 10px;
  font-weight: 900;
  border-radius: 999px;
  padding: 2px 8px;
  border: 1.5px solid;
  white-space: nowrap;
}
.cd-chip.is-run {
  background: #e4f4ff;
  border-color: #8cc8f0;
  color: #1f5f8f;
}
.cd-chip.is-done {
  background: #dcf5c4;
  border-color: #8cc85c;
  color: #2f6d19;
}
.cd-chip.is-bad {
  background: #ffe1d6;
  border-color: #e08a6c;
  color: #8c2e14;
}
.cd-chip.ploidy {
  background: #efe6ff;
  border-color: #b7a6ee;
  color: #4a2f80;
}
.cd-chip.purity {
  background: #fff3c4;
  border-color: #d9a11a;
  color: #7a5200;
}
.cd-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 900;
  color: var(--ink-soft);
}
.cd-progress .bar {
  flex: 1;
  height: 11px;
  border-radius: 999px;
  background: #efd9b4;
  border: 1.5px solid var(--brown-500, #b67d47);
  overflow: hidden;
}
.cd-progress .bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #8ad84e, #3c9224);
  border-radius: 999px;
}
.cd-sec h5 {
  margin: 2px 0 4px;
  font-size: 11px;
  font-weight: 900;
  color: var(--brown-800);
}
.kvs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 7px;
}
.kvs > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 5px 7px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.62);
  border: 1.5px solid rgba(182, 120, 64, 0.26);
  min-width: 0;
}
.kvs em {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
}
.kvs b {
  font-size: 11px;
  font-weight: 900;
  color: var(--brown-800);
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.kvs b.warn {
  color: #b03a16;
}
.cd-tip {
  margin: 0 0 5px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--ink-soft);
}
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.rec-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 5px 8px;
  border-radius: 10px;
  border: 1.5px solid var(--brown-500, #b67d47);
  background: #fffaf0;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}
.rec-chip small {
  font-size: 9.5px;
  font-weight: 800;
  color: var(--ink-soft);
}
.rec-chip.active {
  background: #ffe08a;
  border-color: #b8770a;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.6);
}
.cd-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 3px;
}
.cd-btns .farm-btn {
  flex: 1 1 46%;
  justify-content: center;
}
.target-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  border-top: 1.5px dashed rgba(182, 120, 64, 0.4);
  padding-top: 7px;
}
.target-list h5 {
  margin: 0;
  font-size: 11px;
  font-weight: 900;
  color: var(--brown-800);
}
.target-btn {
  width: 100%;
  text-align: left;
  padding: 7px 9px;
  border-radius: 10px;
  border: 1.5px solid #8cc85c;
  background: #f1fbe4;
  color: #2f5119;
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.target-btn:hover {
  filter: brightness(0.98);
}
.empty-line {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-faint);
  padding: 4px 2px;
}

/* 加倍槽 */
.lock-box {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 10px;
  border-radius: 14px;
  background: #fff1d6;
  border: 2px solid #e9b155;
  color: #6b4300;
}
.lock-box b {
  font-size: 12.5px;
  font-weight: 900;
}
.lock-box p {
  margin: 3px 0 0;
  font-size: 11px;
  line-height: 1.45;
  font-weight: 700;
}


/* 小田地 */
.env-range {
  flex: 1;
  min-width: 80px;
  accent-color: #4f9a2b;
  height: 24px;
}
.env-val {
  flex: none;
  min-width: 68px;
  text-align: right;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
  font-variant-numeric: tabular-nums;
}
.bed-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.bed-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px;
  border-radius: 13px;
  border: 2px solid rgba(122, 74, 34, 0.4);
  background: rgba(255, 255, 255, 0.74);
}
.bed-card.is-variant {
  border-color: #d9a11a;
  background: #fff8e4;
}
.bed-card.is-empty {
  border-style: dashed;
  background: rgba(255, 255, 255, 0.4);
}
.bed-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  border: none;
  background: transparent;
  padding: 0;
  font-family: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.bed-top {
  display: flex;
  align-items: center;
  gap: 5px;
}
.bed-top b {
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
}
.bed-var {
  font-style: normal;
  font-size: 9px;
  font-weight: 900;
  color: #8a4a00;
  background: #ffe9b8;
  border: 1px solid #d9a11a;
  border-radius: 999px;
  padding: 1px 5px;
}
.bed-main small {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bed-seed {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
}
.bed-btn {
  width: 100%;
  justify-content: center;
  padding: 5px 8px;
  font-size: 11px;
  min-height: 30px;
}
.bed-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 118px;
  border: none;
  background: transparent;
  color: var(--ink-soft);
  font-family: inherit;
  cursor: pointer;
}
.bed-empty b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.bed-empty small {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-faint);
}
.bed-plus {
  font-size: 20px;
  font-weight: 900;
  line-height: 1;
  color: #4f9a2b;
}

@media (max-width: 720px) {
  .station-mask {
    align-items: flex-end;
    justify-content: center;
    padding: 0;
  }
  .station-panel {
    width: 100%;
    max-width: 100%;
    max-height: 88dvh;
    border-radius: 22px 22px 0 0;
    padding-bottom: var(--safe-bottom);
  }
  .kvs,
  .bench-summary {
    grid-template-columns: 1fr 1fr;
  }
  .sp-body {
    padding-bottom: 18px;
  }
}
</style>
