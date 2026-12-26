<script setup lang="ts">
/**
 * 试验田近景（相机推近后的现场操作层）：
 * - 不再盖一块 HTML 面板：相机推近到 3D 试验田，小区上的牌子跟着模型走
 * - 直接点模型上的小区：点空小区 = 播种；点已种小区 = 轮流设为母本、父本（再点一次取消）
 * - 底部只留一条细操作条；种子池按需从右侧拉出，收起来就不挡田
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Vector3 } from 'three'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import { getSpecies } from '@/game/config/species'
import { LOT_ORIGIN_SHORT, stageLabelShort } from '@/game/config/labels'
import { CROSS_KNOWLEDGE_COST, plotLabel, trialPlotOffset, trialPlotRepresentative } from '@/game/core/breed'
import { cameraRef } from '@/game/render/cameraRef'
import type { PlantState, TrialPlot, TrialPoolLot } from '@/game/core/types'

const game = useGameStore()
const ui = useUiStore()

const cell = computed(() => ui.trialScene)
const field = computed(() => (cell.value ? game.fields[cellKey(cell.value.x, cell.value.y)] : undefined))
const trial = computed(() => field.value?.trial)
const plots = computed<TrialPlot[]>(() => trial.value?.plots ?? [])
const pool = computed<TrialPoolLot[]>(() => trial.value?.pool ?? [])

// ---------- 小区信息 ----------
function firstPlant(plot: TrialPlot): PlantState | undefined {
  return trialPlotRepresentative(plot, game.plants)
}

function speciesName(plot: TrialPlot): string {
  const p = firstPlant(plot)
  return p ? getSpecies(p.speciesId).name : ''
}

function tagText(plot: TrialPlot): string {
  const p = firstPlant(plot)
  if (!p) return '空着'
  return `${getSpecies(p.speciesId).name} · ${stageLabelShort(p.stage)}`
}

function tagTitle(plot: TrialPlot): string {
  const p = firstPlant(plot)
  if (!p) return `${plotLabel(plot.index)} 小区 · 空着，点一下播种`
  return `${plotLabel(plot.index)} 小区 · ${getSpecies(p.speciesId).name}（点一下选作母本 / 父本）`
}

function roleOf(plot: TrialPlot): 'mother' | 'father' | 'none' {
  if (ui.trialMotherPlot === plot.index) return 'mother'
  if (ui.trialFatherPlot === plot.index) return 'father'
  return 'none'
}

function tagClass(plot: TrialPlot): string[] {
  const role = roleOf(plot)
  return [
    role === 'mother' ? 'is-mother' : '',
    role === 'father' ? 'is-father' : '',
    role === 'none' && ui.trialHoverPlot === plot.index ? 'is-hover' : '',
    plot.plantIds.length ? '' : 'is-empty',
  ]
}

function pickPlot(plotIndex: number) {
  const c = cell.value
  if (!c) return
  ui.trialPickPlot(c.x, c.y, plotIndex)
}

function hoverIn(plotIndex: number) {
  ui.trialHoverPlot = plotIndex
}
function hoverOut(plotIndex: number) {
  if (ui.trialHoverPlot === plotIndex) ui.trialHoverPlot = null
}

// ---------- 母本 / 父本（小区序号） ----------
const motherPlot = computed<TrialPlot | undefined>(() =>
  plots.value.find((p) => p.index === ui.trialMotherPlot),
)
const fatherPlot = computed<TrialPlot | undefined>(() =>
  plots.value.find((p) => p.index === ui.trialFatherPlot),
)

const actionMode = computed<'none' | 'self' | 'cross'>(() => {
  if (!motherPlot.value) return 'none'
  if (fatherPlot.value && fatherPlot.value.index !== motherPlot.value.index) return 'cross'
  return 'self'
})

const actionLabel = computed(() => {
  if (actionMode.value === 'none') return '先点一块小区'
  if (actionMode.value === 'self') return '自交留种'
  return `杂交留种（花 ${CROSS_KNOWLEDGE_COST} 知识）`
})

function parentLabel(plot: TrialPlot): string {
  const sp = speciesName(plot)
  return `${plotLabel(plot.index)} ${sp || '小区'}`
}

/** 当前关注的小区（优先母本，其次父本）里的代表株：用来查看植株详情 */
const focusPlant = computed<PlantState | undefined>(() => {
  const plot = motherPlot.value ?? fatherPlot.value
  return plot ? trialPlotRepresentative(plot, game.plants) : undefined
})

function openDetail() {
  const p = focusPlant.value
  if (p) ui.openPlantCard(p.id)
}

function executeBreed() {
  const c = cell.value
  if (!c || actionMode.value === 'none') return
  const res = ui.executeTrialBreed(c.x, c.y)
  if (!res.ok) {
    ui.toast(res.reason ?? '留种没成', 'warn')
    return
  }
  ui.toast('留种成功 · 种子进了本池', 'success')
}

// ---------- 小牌子投影：跟着 3D 小区走 ----------
const tagEls = new Map<number, HTMLElement>()
function setTagEl(index: number, el: unknown) {
  if (el instanceof HTMLElement) tagEls.set(index, el)
  else tagEls.delete(index)
}

const _v = new Vector3()
let raf = 0
function projectTags() {
  raf = requestAnimationFrame(projectTags)
  const cam = cameraRef.camera
  const dom = cameraRef.dom
  const f = field.value
  const n = plots.value.length
  if (!cam || !dom || !f || !n) return
  const rect = dom.getBoundingClientRect()
  for (const p of plots.value) {
    const el = tagEls.get(p.index)
    if (!el) continue
    const off = trialPlotOffset(p.index, n)
    _v.set(f.x * 2 + off.ox, 0.8, f.y * 2 + off.oz).project(cam)
    const sx = rect.left + (_v.x * 0.5 + 0.5) * rect.width
    const sy = rect.top + (-_v.y * 0.5 + 0.5) * rect.height
    el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`
  }
}

onMounted(() => {
  raf = requestAnimationFrame(projectTags)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  tagEls.clear()
})

// ---------- 种子池：拉出 / 投入生产（改名） ----------
const poolOpen = ref(false)
const renameTarget = ref<TrialPoolLot | null>(null)
const renameValue = ref('')

function askPromote(entry: TrialPoolLot) {
  renameTarget.value = entry
  renameValue.value = entry.defaultName
}
function cancelPromote() {
  renameTarget.value = null
}
function confirmPromote(useDefault: boolean) {
  const c = cell.value
  const e = renameTarget.value
  if (!c || !e) return
  const name = useDefault ? e.defaultName : renameValue.value.trim() || e.defaultName
  const res = game.promoteTrialLot(c.x, c.y, e.id, name)
  if (!res.ok) {
    ui.toast(res.reason ?? '投产失败', 'warn')
    return
  }
  renameTarget.value = null
}

function closeScene() {
  ui.closeTrialScene()
}

watch(
  () => ui.trialScene,
  (v) => {
    if (!v) {
      renameTarget.value = null
      poolOpen.value = false
      tagEls.clear()
    }
  },
)
</script>

<template>
  <Transition name="scene">
    <div v-if="cell && field && trial" class="trial-scene" role="dialog" aria-label="试验田近景">
      <!-- 顶部：返回与田块信息 -->
      <header class="scene-top">
        <button class="back-btn" type="button" @click="closeScene">← 返回浮岛</button>
        <div class="scene-title">
          <b>试验田</b>
          <span>({{ field.x }}, {{ field.y }}) · Lv{{ trial.level }} · {{ plots.length }} 个小区</span>
        </div>
      </header>

      <!-- 贴在 3D 小区上方的牌子：跟着模型走，点牌子等于点小区 -->
      <div class="tag-layer">
        <button
          v-for="plot in plots"
          :key="plot.index"
          :ref="(el) => setTagEl(plot.index, el)"
          class="plot-tag"
          :class="tagClass(plot)"
          type="button"
          :title="tagTitle(plot)"
          @click.stop="pickPlot(plot.index)"
          @mouseenter="hoverIn(plot.index)"
          @mouseleave="hoverOut(plot.index)"
        >
          <em v-if="roleOf(plot) === 'mother'" class="tag-role tag-role--mother">母</em>
          <em v-else-if="roleOf(plot) === 'father'" class="tag-role tag-role--father">父</em>
          <b>{{ plotLabel(plot.index) }}</b>
          <span>{{ tagText(plot) }}</span>
        </button>
      </div>

      <!-- 底部操作条 -->
      <div class="breed-dock">
        <div class="dock-row">
          <button
            class="parent-chip parent-chip--mother"
            :class="{ filled: !!motherPlot }"
            type="button"
            :disabled="!motherPlot"
            :title="motherPlot ? '点一下清掉母本' : '点田里的小区选作母本'"
            @click="ui.trialMotherPlot = null"
          >
            <em>母本</em>
            <b>{{ motherPlot ? parentLabel(motherPlot) : '点一块小区' }}</b>
            <i v-if="motherPlot" aria-hidden="true">×</i>
          </button>
          <button
            class="parent-chip parent-chip--father"
            :class="{ filled: !!fatherPlot }"
            type="button"
            :disabled="!fatherPlot"
            :title="fatherPlot ? '点一下清掉父本' : '再点一块已种小区当父本'"
            @click="ui.trialFatherPlot = null"
          >
            <em>父本</em>
            <b>{{ fatherPlot ? parentLabel(fatherPlot) : '可不选（自交）' }}</b>
            <i v-if="fatherPlot" aria-hidden="true">×</i>
          </button>
          <button
            class="exec-btn"
            type="button"
            :disabled="actionMode === 'none'"
            @click="executeBreed"
          >
            {{ actionLabel }}
          </button>
          <button
            class="info-btn"
            type="button"
            :disabled="!focusPlant"
            title="看这株的长势和性状"
            @click="openDetail"
          >
            详情
          </button>
          <button class="pool-btn" :class="{ on: poolOpen }" type="button" @click="poolOpen = !poolOpen">
            种子池 <b>{{ pool.length }}</b>
          </button>
        </div>
        <p class="dock-hint">
          <template v-if="actionMode === 'none'">直接点田里的小区选母本；点空格就能播种</template>
          <template v-else-if="actionMode === 'self'">再点一块就是杂交；只按「自交留种」也行 · 点「详情」看这株</template>
          <template v-else>母本 × 父本 → F1（细胞质随母本）· 点「详情」看这株</template>
        </p>
      </div>

      <!-- 本试验田独立种子池（按需拉出，不挡田） -->
      <aside v-if="poolOpen" class="pool-drawer farm-panel" role="dialog" aria-label="本试验田种子池">
        <div class="pool-head">
          <b>本试验田种子池</b>
          <span>{{ pool.length }} 批</span>
          <button class="drop-x" type="button" aria-label="收起种子池" @click="poolOpen = false">×</button>
        </div>
        <p class="pool-note">留下的种先进这块田的池子，不进主库；点「投入生产」改个名（或沿用默认），才送进种子库。</p>
        <div v-if="pool.length" class="pool-list">
          <div v-for="e in pool" :key="e.id" class="pool-item">
            <div class="pi-main">
              <b>{{ e.defaultName }}</b>
              <span>
                {{ getSpecies(e.speciesId).name }} · 纯度 {{ e.purity }}% · 第 {{ e.generation }} 代 ·
                {{ LOT_ORIGIN_SHORT[e.origin] ?? e.origin }} · {{ plotLabel(e.sourcePlot) }} 来源
              </span>
              <em>约 {{ e.count }} 粒</em>
            </div>
            <button class="promote-btn" type="button" @click="askPromote(e)">投入生产</button>
          </div>
        </div>
        <p v-else class="pool-empty">空的。点一块小区当选母本、再点一块当父本，按「杂交留种」；留的种先搁这儿。</p>
      </aside>

      <!-- 投产改名弹窗 -->
      <div v-if="renameTarget" class="rename-mask" @click.self="cancelPromote">
        <section class="rename-panel farm-panel" role="dialog" aria-label="投入生产">
          <div class="rn-head">
            <b>将种子投入生产</b>
            <button class="drop-x" type="button" aria-label="关闭" @click="cancelPromote">×</button>
          </div>
          <p class="rn-desc">
            批次 <b>{{ renameTarget.defaultName }}</b> · {{ renameTarget.count }} 粒 ·
            {{ getSpecies(renameTarget.speciesId).name }}。改不改名都行，进去就能在大田播。
          </p>
          <input
            v-model="renameValue"
            class="rn-input"
            type="text"
            maxlength="24"
            placeholder="输入批次名（最多 24 字）"
            aria-label="新批次名"
            @keydown.esc.stop="cancelPromote"
          />
          <div class="rn-btns">
            <button class="rn-btn rn-default" type="button" @click="confirmPromote(true)">使用默认名称</button>
            <button class="rn-btn rn-ok" type="button" @click="confirmPromote(false)">用这个名字投产</button>
          </div>
        </section>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.trial-scene {
  position: fixed;
  inset: 0;
  z-index: 56;
  font-family: var(--font-game);
  pointer-events: none;
  color: var(--ink);
}

/* ---------- 顶部 ---------- */
.scene-top {
  pointer-events: auto;
  position: absolute;
  top: calc(var(--safe-top) + 62px);
  left: calc(var(--safe-left) + 12px);
  display: flex;
  align-items: center;
  gap: 10px;
}
.back-btn {
  min-height: 40px;
  padding: 0 12px;
  border-radius: 13px;
  border: 2.5px solid var(--brown-700);
  background: linear-gradient(180deg, #fffdf6, #ffe9bd);
  box-shadow: 0 3px 0 #a96f35;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}
.back-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #a96f35;
}
.scene-title {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 11px 5px;
  border-radius: 12px;
  background: rgba(255, 251, 238, 0.82);
  border: 2px solid rgba(122, 74, 34, 0.55);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  pointer-events: none;
}
.scene-title b {
  font-size: 14px;
  font-weight: 900;
  color: var(--brown-800);
  line-height: 1.2;
}
.scene-title span {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.3;
}

/* ---------- 小区牌子（JS 每帧定位） ---------- */
.tag-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.plot-tag {
  position: absolute;
  left: 0;
  top: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 2px solid #a9741f;
  background: rgba(255, 248, 226, 0.96);
  color: #4a3018;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 800;
  line-height: 1;
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
  box-shadow: 0 2px 0 rgba(122, 74, 34, 0.55), 0 4px 10px rgba(40, 30, 15, 0.18);
  will-change: transform;
}
.plot-tag b {
  font-size: 11px;
  font-weight: 900;
  color: #8a5326;
}
.plot-tag span {
  font-size: 11px;
  font-weight: 800;
}
.plot-tag.is-empty {
  border-style: dashed;
  border-color: #a88862;
  background: rgba(248, 236, 216, 0.92);
  color: #7a5a3c;
}
.plot-tag.is-hover {
  border-color: #fffbe8;
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.85),
    0 2px 0 rgba(122, 74, 34, 0.55),
    0 6px 14px rgba(40, 30, 15, 0.22);
}
.plot-tag.is-mother {
  border-color: #d6417a;
  background: #ffe4ee;
  color: #8f1d47;
}
.plot-tag.is-father {
  border-color: #2f7bd6;
  background: #e2efff;
  color: #17447e;
}
.tag-role {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  font-style: normal;
  font-size: 9.5px;
  font-weight: 900;
  color: #fff;
}
.tag-role--mother {
  background: #e0487f;
}
.tag-role--father {
  background: #2f7bd6;
}

/* ---------- 底部操作条 ---------- */
.breed-dock {
  pointer-events: auto;
  position: absolute;
  left: 50%;
  bottom: calc(var(--safe-bottom) + 12px);
  transform: translateX(-50%);
  width: min(760px, calc(100% - 20px));
  box-sizing: border-box;
  padding: 8px 10px 7px;
  border-radius: 18px;
  border: 2.5px solid var(--brown-700);
  background: rgba(255, 251, 238, 0.86);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow:
    0 4px 0 rgba(122, 74, 34, 0.7),
    0 14px 28px rgba(30, 40, 60, 0.22);
}
.dock-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.parent-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 40px;
  padding: 0 9px;
  border-radius: 12px;
  border: 2px dashed #c9a273;
  background: #fffdf5;
  color: var(--ink-faint);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 800;
  cursor: default;
  min-width: 0;
}
.parent-chip em {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 900;
  padding: 2px 5px;
  border-radius: 7px;
  background: #f0e2cb;
  color: #8a6a44;
  flex: none;
}
.parent-chip b {
  font-size: 11.5px;
  font-weight: 900;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 126px;
}
.parent-chip i {
  font-style: normal;
  font-size: 13px;
  font-weight: 900;
  margin-left: 1px;
  opacity: 0.7;
}
.parent-chip.filled {
  cursor: pointer;
}
.parent-chip--mother.filled {
  border-style: solid;
  border-color: #d6417a;
  background: #ffe9f1;
  color: #8f1d47;
}
.parent-chip--mother.filled em {
  background: #ffd2e2;
  color: #8f1d47;
}
.parent-chip--father.filled {
  border-style: solid;
  border-color: #2f7bd6;
  background: #e8f2ff;
  color: #17447e;
}
.parent-chip--father.filled em {
  background: #cfe3ff;
  color: #17447e;
}
.exec-btn {
  flex: 1 1 150px;
  min-height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  border: 2px solid #2c731b;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 900;
  cursor: pointer;
}
.exec-btn:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #2c731b;
}
.exec-btn:disabled {
  border-color: #b9a98f;
  background: #e9e0cf;
  box-shadow: 0 3px 0 #b9a98f;
  color: #8f7a5c;
  cursor: default;
}
.info-btn {
  flex: none;
  min-height: 40px;
  padding: 0 11px;
  border-radius: 12px;
  border: 2px solid #b67840;
  background: #fff6e2;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 900;
  cursor: pointer;
}
.info-btn:disabled {
  border-color: #b9a98f;
  background: #ece4d3;
  color: #9a8a75;
  cursor: default;
}
.pool-btn {
  flex: none;
  min-height: 40px;
  padding: 0 11px;
  border-radius: 12px;
  border: 2px solid #6aae3c;
  background: #f2fce4;
  color: #2f6d19;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 900;
  cursor: pointer;
}
.pool-btn b {
  font-size: 12px;
  font-weight: 900;
}
.pool-btn.on {
  background: linear-gradient(180deg, #8ed957, #59b62f);
  border-color: #2c731b;
  color: #fff;
}
.dock-hint {
  margin: 5px 2px 0;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.45;
  text-align: center;
}

/* ---------- 种子池抽屉 ---------- */
.pool-drawer {
  pointer-events: auto;
  position: absolute;
  top: calc(var(--safe-top) + 62px);
  right: calc(var(--safe-right) + 12px);
  width: min(320px, calc(100% - 24px));
  box-sizing: border-box;
  max-height: min(56dvh, 460px);
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 10px 11px;
  border-radius: 16px;
  z-index: 2;
}
.pool-head {
  display: flex;
  align-items: center;
  gap: 7px;
}
.pool-head b {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
}
.pool-head span {
  flex: none;
  padding: 2px 7px;
  border-radius: 999px;
  background: #eefadc;
  border: 1.5px solid #6aae3c;
  color: #2f6d19;
  font-size: 10px;
  font-weight: 900;
}
.drop-x {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid #b67840;
  background: #fff5dd;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 14px;
  font-weight: 900;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.pool-note {
  margin: 0;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink-soft);
}
.pool-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 2px;
}
.pool-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border-radius: 12px;
  border: 1.5px solid #d3b185;
  background: #fff7e6;
}
.pi-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pi-main b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
  word-break: break-all;
}
.pi-main span {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.4;
}
.pi-main em {
  font-style: normal;
  font-size: 10px;
  font-weight: 900;
  color: #2f6d19;
}
.promote-btn {
  flex: none;
  min-height: 34px;
  padding: 0 9px;
  border-radius: 10px;
  border: 2px solid #2c731b;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 2px 0 #2c731b;
  color: #fff;
  font-family: inherit;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}
.promote-btn:active {
  transform: translateY(1px);
  box-shadow: 0 1px 0 #2c731b;
}
.pool-empty {
  margin: 2px 0 2px;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.55;
}

/* ---------- 投产改名弹窗 ---------- */
.rename-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(24, 30, 42, 0.45);
  pointer-events: auto;
}
.rename-panel {
  width: min(400px, 100%);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.rn-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 900;
  color: var(--brown-800);
}
.rn-desc {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.55;
  color: var(--ink-soft);
}
.rn-desc b {
  color: var(--brown-800);
}
.rn-input {
  width: 100%;
  box-sizing: border-box;
  min-height: 42px;
  padding: 0 10px;
  border-radius: 12px;
  border: 2px solid var(--brown-500);
  background: #fffdf5;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 13px;
  font-weight: 800;
  outline: none;
}
.rn-input:focus {
  border-color: #59b62f;
  box-shadow: 0 0 0 3px rgba(89, 182, 47, 0.18);
}
.rn-btns {
  display: flex;
  gap: 8px;
}
.rn-btn {
  flex: 1;
  min-height: 42px;
  padding: 0 8px;
  border-radius: 12px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}
.rn-default {
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  color: var(--brown-800);
}
.rn-ok {
  border: 2px solid #2c731b;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
}

/* ---------- 进出场：只淡入淡出，不整屏缩放 ---------- */
.scene-enter-active,
.scene-leave-active {
  transition: opacity 0.26s ease;
}
.scene-enter-from,
.scene-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .scene-top {
    top: calc(var(--safe-top) + 104px);
    left: calc(var(--safe-left) + 8px);
    gap: 7px;
  }
  .back-btn {
    min-height: 36px;
    padding: 0 9px;
    font-size: 12px;
  }
  .scene-title {
    padding: 3px 8px 4px;
  }
  .scene-title b {
    font-size: 12.5px;
  }
  .scene-title span {
    font-size: 9px;
  }
  .plot-tag {
    height: 21px;
    padding: 0 6px;
    gap: 3px;
    font-size: 10px;
    border-width: 1.5px;
  }
  .plot-tag b,
  .plot-tag span {
    font-size: 10px;
  }
  .tag-role {
    width: 14px;
    height: 14px;
    font-size: 8.5px;
  }
  .breed-dock {
    left: 8px;
    right: 8px;
    bottom: calc(var(--safe-bottom) + 8px);
    width: auto;
    transform: none;
    padding: 7px 7px 6px;
    border-radius: 15px;
  }
  .parent-chip {
    flex: 1 1 calc(50% - 4px);
    min-height: 36px;
    padding: 0 7px;
  }
  .parent-chip b {
    max-width: none;
  }
  .exec-btn {
    flex: 1 1 auto;
    min-height: 38px;
    font-size: 12px;
  }
  .pool-btn {
    min-height: 38px;
    padding: 0 9px;
  }
  .dock-hint {
    display: none;
  }
  .pool-drawer {
    top: calc(var(--safe-top) + 54px);
    left: 8px;
    right: 8px;
    width: auto;
    max-height: 44dvh;
  }
}
</style>
