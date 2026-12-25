<script setup lang="ts">
/**
 * 试验田近景子场景（相机推进视图）：
 * - 打开时把 3D 相机平滑推进到该试验田；关闭后回到原视角
 * - 每个小区 = 1 个品系群体（约 1 万株），把小区拖入母本/父本框做品系间杂交（或自交）
 * - 右侧「本试验田独立种子池」：留种只进这里不进球库，「投入生产」可改名（或沿用默认名）后进主种子库
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import { getSpecies } from '@/game/config/species'
import { CROSS_KNOWLEDGE_COST, plotLabel, trialGrid } from '@/game/core/breed'
import type { PlantState, TrialPlot, TrialPoolLot } from '@/game/core/types'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const cell = computed(() => ui.trialScene)
const field = computed(() => (cell.value ? game.fields[cellKey(cell.value.x, cell.value.y)] : undefined))
const trial = computed(() => field.value?.trial)
const plots = computed<TrialPlot[]>(() => trial.value?.plots ?? [])
const grid = computed(() => trialGrid(plots.value.length))
const pool = computed<TrialPoolLot[]>(() => trial.value?.pool ?? [])

function plotPlantList(plot: TrialPlot): PlantState[] {
  const out: PlantState[] = []
  for (const id of plot.plantIds) {
    const p = game.plants[id]
    if (p) out.push(p)
  }
  return out
}

function slotPlant(plot: TrialPlot, slot: number): PlantState | undefined {
  const id = plot.plantIds[slot]
  return id ? game.plants[id] : undefined
}

function speciesOfPlant(p: PlantState | undefined) {
  return p ? getSpecies(p.speciesId) : undefined
}

function plotTitle(plot: TrialPlot): string {
  const first = slotPlant(plot, 0) ?? plotPlantList(plot)[0]
  const sp = speciesOfPlant(first)
  return sp ? `${sp.name} · 约 1 万株` : '空小区'
}

function stageMark(p: PlantState): string {
  if (p.stage === 'mature') return '熟'
  if (p.stage === 'dead') return '枯'
  return `${Math.floor(p.growth * 100)}%`
}

// ---------- 选择母本 / 父本 ----------
interface Sel {
  plantId: string
  label: string
  /** 小区品系拖入时记录小区序号 */
  groupPlot?: number
}
const mother = ref<Sel | null>(null)
const father = ref<Sel | null>(null)
const motherPlant = computed(() => (mother.value ? game.plants[mother.value.plantId] : undefined))
const fatherPlant = computed(() => (father.value ? game.plants[father.value.plantId] : undefined))

const actionMode = computed<'none' | 'self' | 'cross'>(() => {
  const m = motherPlant.value
  if (!m) return 'none'
  const f = fatherPlant.value
  if (!f) return 'self'
  return m.id === f.id ? 'self' : 'cross'
})
const actionLabel = computed(() => {
  if (actionMode.value === 'none') return '拖入母本框 / 父本框'
  if (actionMode.value === 'self') return '自交留种'
  return `杂交留种（花 ${CROSS_KNOWLEDGE_COST} 知识）`
})
const actionHint = computed(() => {
  if (actionMode.value === 'none') return '把品系小区拖到下面两个框里'
  if (actionMode.value === 'self') {
    return father.value
      ? '同一株 / 同一列放两边 = 自交'
      : '母本框单放 = 自交；右框再拖个不同父本就能杂交'
  }
  return '母本 × 父本 → F1（细胞质随母本）'
})

function clearSel() {
  mother.value = null
  father.value = null
}

function executeBreed() {
  const m = motherPlant.value
  if (!m) return
  const f = fatherPlant.value
  const res =
    !f || f.id === m.id ? game.selfHarvest(m.id) : game.crossHarvest(m.id, f.id)
  if (!res.ok) {
    ui.toast(res.reason ?? '留种失败', 'warn')
    return
  }
  clearSel()
}

// 小区品系 → 取该小区代表株作为亲本
function pickGroupPlant(plot: TrialPlot): Sel | null {
  const list = plotPlantList(plot)
  if (!list.length) return null
  const rep =
    list.find((p) => p.stage === 'mature' && !p.seedHarvested) ??
    list.find((p) => p.stage === 'mature') ??
    list[0]!
  return {
    plantId: rep.id,
    label: `${plotLabel(plot.index)} 品系小区`,
    groupPlot: plot.index,
  }
}

// ---------- 指针拖拽（鼠标 + 触屏） ----------
interface DragPayload {
  kind: 'plant' | 'group'
  plantId?: string
  plotIndex: number
  fromSlot?: number
  label: string
}
let pending: DragPayload | null = null
const dragging = ref<DragPayload | null>(null)
let startX = 0
let startY = 0
const ghost = reactive({ show: false, x: 0, y: 0, label: '', drop: '' })

function cleanupPointer() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
}

function dropAt(x: number, y: number): { drop: string; plot: number; slot: number } {
  const el = document.elementFromPoint(x, y) as HTMLElement | null
  const zone = el?.closest('[data-drop]') as HTMLElement | null
  return {
    drop: zone?.dataset.drop ?? '',
    plot: Number(zone?.dataset.plot ?? -1),
    slot: Number(zone?.dataset.slot ?? -1),
  }
}

function onPointerDown(e: PointerEvent, payload: DragPayload) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  e.preventDefault()
  pending = payload
  startX = e.clientX
  startY = e.clientY
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
  if (!pending) return
  if (!dragging.value) {
    if (Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return
    dragging.value = pending
    ghost.show = true
    ghost.label = pending.label
  }
  e.preventDefault()
  ghost.x = e.clientX
  ghost.y = e.clientY
  ghost.drop = dropAt(e.clientX, e.clientY).drop
}

function onPointerUp(e: PointerEvent) {
  cleanupPointer()
  const payload = dragging.value
  const { drop, plot, slot } = dropAt(e.clientX, e.clientY)
  pending = null
  dragging.value = null
  ghost.show = false
  ghost.drop = ''
  if (!payload) return
  handleDrop(payload, drop, plot, slot)
}

function handleDrop(payload: DragPayload, drop: string, plot: number, slot: number) {
  const c = cell.value
  if (!c) return
  if (drop === 'mother' || drop === 'father') {
    let sel: Sel | null = null
    if (payload.kind === 'plant' && payload.plantId) {
      const p = game.plants[payload.plantId]
      if (p) sel = { plantId: p.id, label: `${plotLabel(p.plotIndex ?? 0)}·#${p.id}` }
    } else if (payload.kind === 'group') {
      const pl = plots.value.find((x) => x.index === payload.plotIndex)
      if (pl) sel = pickGroupPlant(pl)
    }
    if (!sel) return
    if (drop === 'mother') mother.value = sel
    else father.value = sel
    return
  }
  if (drop === 'slot' && payload.kind === 'plant' && payload.plantId && plot >= 0) {
    const res = game.moveTrialPlant(c.x, c.y, payload.plantId, plot, Math.max(0, slot))
    if (!res.ok) ui.toast(res.reason ?? '移动失败', 'warn')
  }
}

onBeforeUnmount(() => cleanupPointer())

// ---------- 种子池：投入生产（改名 / 默认名） ----------
const renameTarget = ref<TrialPoolLot | null>(null)
const renameValue = ref('')

const originLabel: Record<string, string> = {
  self: '自交',
  cross: '杂交',
  backcross: '回交',
  dh: '加倍',
  mutagen: '诱变',
  transgenic: '转基因',
  fusion: '融合',
  clone: '组培',
  import: '引种',
}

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
      clearSel()
      renameTarget.value = null
    }
  },
)
</script>

<template>
  <Transition name="scene">
    <div v-if="cell && field && trial" class="trial-scene" role="dialog" aria-label="试验田近景">
      <header class="scene-top">
        <button class="back-btn" type="button" @click="closeScene">← 返回浮岛</button>
        <div class="scene-title">
          <b>试验田近景</b>
          <span>Lv{{ trial.level }} · ({{ field.x }}, {{ field.y }}) · 小区 {{ plots.length }} 个</span>
        </div>
        <div class="scene-tag">种子池 {{ pool.length }} 批（这块田自己的）</div>
      </header>

      <div class="scene-body">
        <div class="field-wrap">
          <div class="plot-grid" :style="{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))` }">
            <div
              v-for="plot in plots"
              :key="plot.index"
              class="plot-card"
              :class="{ empty: !plot.plantIds.length }"
            >
              <div class="plot-head">
                <b class="plot-no">{{ plotLabel(plot.index) }}</b>
                <span class="plot-name">{{ plotTitle(plot) }}</span>
                <button
                  v-if="plot.plantIds.length"
                  class="group-handle"
                  type="button"
                  title="拖动本小区品系到母本/父本框"
                  @pointerdown="
                    onPointerDown($event, {
                      kind: 'group',
                      plotIndex: plot.index,
                      label: plotLabel(plot.index) + ' 品系',
                    })
                  "
                >
                  ⋮⋮ 品系
                </button>
              </div>

              <div v-if="plot.plantIds.length" class="slot-row">
                <template v-for="slot in 1" :key="slot">
                  <div
                    v-if="slotPlant(plot, slot - 1)"
                    class="tplant"
                    :class="{
                      mature: slotPlant(plot, slot - 1)!.stage === 'mature',
                      selected:
                        motherPlant?.id === slotPlant(plot, slot - 1)!.id ||
                        fatherPlant?.id === slotPlant(plot, slot - 1)!.id,
                    }"
                    data-drop="slot"
                    :data-plot="plot.index"
                    :data-slot="slot - 1"
                    :title="`拖动 ${plotLabel(plot.index)} 品系到母本/父本框`"
                    @pointerdown="
                      onPointerDown($event, {
                        kind: 'plant',
                        plantId: slotPlant(plot, slot - 1)!.id,
                        plotIndex: plot.index,
                        fromSlot: slot - 1,
                        label: `${plotLabel(plot.index)}·#${slotPlant(plot, slot - 1)!.id}`,
                      })
                    "
                  >
                    <span class="tp-ico"><AppIcon name="sprout" :size="22" /></span>
                    <b>#{{ slotPlant(plot, slot - 1)!.id }}</b>
                    <em>{{ stageMark(slotPlant(plot, slot - 1)!) }}</em>
                  </div>
                  <div
                    v-else
                    class="tplant ghost-slot"
                    data-drop="slot"
                    :data-plot="plot.index"
                    :data-slot="slot - 1"
                  >
                    <span>空格</span>
                  </div>
                </template>
              </div>
              <button
                v-else
                class="sow-btn"
                type="button"
                @click="ui.openPlotPicker(field.x, field.y, plot.index)"
              >
                ＋ 播种
              </button>
            </div>
          </div>

          <!-- 亲本拖放区 -->
          <div class="breed-bar">
            <div
              class="dropbox"
              :class="{ filled: !!mother, hover: ghost.drop === 'mother' }"
              data-drop="mother"
            >
              <em>母本框</em>
              <b>{{ mother ? mother.label : '拖品系小区到这里' }}</b>
              <button v-if="mother" class="drop-x" type="button" aria-label="清空母本" @click="mother = null">
                ×
              </button>
            </div>
            <div
              class="dropbox"
              :class="{ filled: !!father, hover: ghost.drop === 'father' }"
              data-drop="father"
            >
              <em>父本框</em>
              <b>{{ father ? father.label : '拖品系小区到这里' }}</b>
              <button v-if="father" class="drop-x" type="button" aria-label="清空父本" @click="father = null">
                ×
              </button>
            </div>
            <div class="breed-act">
              <button
                class="exec-btn"
                type="button"
                :disabled="actionMode === 'none'"
                @click="executeBreed"
              >
                {{ actionLabel }}
              </button>
              <button v-if="mother || father" class="clear-btn" type="button" @click="clearSel">清空</button>
              <span class="breed-hint">{{ actionHint }}</span>
            </div>
          </div>
          <p class="scene-note">一个小区就是一整个品系群体。把小区拖进母本框 / 父本框做品系间杂交（同一个小区放两边 = 自交）。想挑单株变异株，去实验室「小田地」。</p>
        </div>

        <!-- 本试验田独立种子池 -->
        <aside class="pool-panel">
          <div class="pool-head">
            <b>本试验田种子池</b>
            <span>{{ pool.length }} 批</span>
          </div>
          <p class="pool-note">留下的种先进这块田的池子，不进主库；点「投入生产」改个名（或沿用默认），才送进种子库。</p>
          <div v-if="pool.length" class="pool-list">
            <div v-for="e in pool" :key="e.id" class="pool-item">
              <div class="pi-main">
                <b>{{ e.defaultName }}</b>
                <span>
                  {{ getSpecies(e.speciesId).name }} · 纯度 {{ e.purity }}% · 第 {{ e.generation }} 代 ·
                  {{ originLabel[e.origin] ?? e.origin }} · {{ plotLabel(e.sourcePlot) }} 来源
                </span>
                <em>约 {{ e.count }} 粒</em>
              </div>
              <button class="promote-btn" type="button" @click="askPromote(e)">投入生产</button>
            </div>
          </div>
          <p v-else class="pool-empty">空的。把品系小区拖进母本 / 父本框杂交，收的种子先搁这儿。</p>
        </aside>
      </div>

      <!-- 拖拽中的幽灵标签 -->
      <div
        v-if="ghost.show"
        class="drag-ghost"
        :style="{ left: ghost.x + 'px', top: ghost.y + 'px' }"
      >
        {{ ghost.label }}
      </div>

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
  display: flex;
  flex-direction: column;
  background: radial-gradient(120% 80% at 50% 0%, rgba(197, 236, 255, 0.16), rgba(210, 235, 190, 0.12));
  font-family: var(--font-game);
  pointer-events: none;
  color: var(--ink);
  overflow: hidden;
}
.scene-top {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(var(--safe-top) + 10px) calc(var(--safe-right) + 14px) 8px calc(var(--safe-left) + 14px);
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
  min-width: 0;
  flex: 1;
}
.scene-title b {
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
}
.scene-title span {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
}
.scene-tag {
  flex: none;
  padding: 6px 10px;
  border-radius: 999px;
  border: 2px solid #6aae3c;
  background: #ecf9d8;
  color: #2f6d19;
  font-size: 11px;
  font-weight: 900;
  white-space: nowrap;
}
.scene-body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 12px;
  padding: 4px calc(var(--safe-right) + 14px) calc(var(--safe-bottom) + 12px) calc(var(--safe-left) + 14px);
}
.field-wrap {
  pointer-events: auto;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  overflow-y: auto;
  padding: 4px;
}
.plot-grid {
  display: grid;
  gap: 10px;
  width: min(100%, 760px);
  padding: 12px;
  border-radius: 22px;
  border: 4px solid #8a5326;
  background:
    repeating-linear-gradient(0deg, rgba(122, 74, 34, 0.12) 0 2px, transparent 2px 16px),
    linear-gradient(180deg, #b98251, #a2673b);
  box-shadow:
    inset 0 3px 0 rgba(255, 255, 255, 0.25),
    0 8px 0 #6e401c,
    0 18px 28px rgba(40, 30, 15, 0.28);
}
.plot-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 126px;
  padding: 7px 8px 8px;
  border-radius: 14px;
  border: 2px solid #6b4423;
  background: linear-gradient(180deg, #7d5231, #6c4527);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.16);
}
.plot-card.empty {
  background: repeating-linear-gradient(45deg, #8b5d38 0 8px, #845733 8px 16px);
}
.plot-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.plot-no {
  flex: none;
  padding: 1px 7px;
  border-radius: 8px;
  background: #ffe9a8;
  border: 1.5px solid #b97a12;
  color: #6b3d00;
  font-size: 11px;
  font-weight: 900;
}
.plot-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #fff4da;
  font-size: 10px;
  font-weight: 700;
}
.group-handle {
  flex: none;
  padding: 3px 7px;
  border-radius: 8px;
  border: 1.5px solid #d7a95e;
  background: rgba(255, 246, 220, 0.9);
  color: #6b3d00;
  font-family: inherit;
  font-size: 10px;
  font-weight: 900;
  cursor: grab;
  touch-action: none;
}
.slot-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  flex: 1;
  align-content: center;
}
.tplant {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-height: 74px;
  padding: 4px 2px;
  border-radius: 11px;
  border: 2px solid #dbc08e;
  background: linear-gradient(180deg, #fffdf3, #f3e2bc);
  box-shadow: 0 2px 0 rgba(60, 35, 12, 0.4);
  color: var(--brown-800);
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.tplant.mature {
  border-color: #59b62f;
  background: linear-gradient(180deg, #fbfff2, #d8f3b4);
}
.tplant.selected {
  box-shadow:
    0 0 0 2.5px #ffb02e,
    0 2px 0 rgba(60, 35, 12, 0.4);
}
.tplant b {
  font-size: 10px;
  font-weight: 900;
  line-height: 1.1;
}
.tplant em {
  font-style: normal;
  font-size: 9px;
  font-weight: 800;
  color: #3c7a20;
}
.tp-ico {
  display: grid;
  place-items: center;
  color: #3c8a22;
}
.tplant.ghost-slot {
  border-style: dashed;
  border-color: rgba(255, 240, 200, 0.55);
  background: rgba(255, 245, 215, 0.12);
  box-shadow: none;
  color: rgba(255, 240, 200, 0.7);
  font-size: 9.5px;
  font-weight: 700;
  cursor: default;
}
.sow-btn {
  flex: 1;
  min-height: 62px;
  border-radius: 11px;
  border: 2px dashed #e9c98d;
  background: rgba(255, 246, 220, 0.14);
  color: #ffefc8;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}
.sow-btn:hover {
  background: rgba(255, 246, 220, 0.26);
}
.breed-bar {
  display: flex;
  align-items: stretch;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: min(100%, 760px);
}
.dropbox {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-width: 172px;
  flex: 0 1 230px;
  min-height: 58px;
  padding: 6px 26px 6px 11px;
  border-radius: 15px;
  border: 2.5px dashed #b79260;
  background: rgba(255, 252, 242, 0.9);
  box-shadow: 0 3px 0 rgba(122, 74, 34, 0.45);
  color: var(--ink-soft);
  transition:
    border-color 0.12s ease,
    background 0.12s ease,
    transform 0.12s ease;
}
.dropbox em {
  font-style: normal;
  font-size: 10px;
  font-weight: 800;
  color: var(--ink-faint);
}
.dropbox b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dropbox.filled {
  border-style: solid;
  border-color: #59b62f;
  background: linear-gradient(180deg, #fbfff2, #e3f7c8);
}
.dropbox.hover {
  border-color: #ff9d2e;
  background: #fff1c9;
  transform: translateY(-2px);
  box-shadow: 0 0 0 3px rgba(255, 178, 46, 0.45);
}
.drop-x {
  position: absolute;
  top: 5px;
  right: 5px;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 0;
  background: rgba(122, 74, 34, 0.16);
  color: var(--brown-800);
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}
.breed-act {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 8px;
  flex: 1 1 240px;
  min-width: 0;
}
.exec-btn {
  min-height: 46px;
  padding: 0 14px;
  border-radius: 14px;
  border: 2.5px solid #2c731b;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}
.exec-btn:disabled {
  opacity: 0.55;
  filter: grayscale(0.35);
  cursor: not-allowed;
}
.clear-btn {
  min-height: 40px;
  padding: 0 10px;
  border-radius: 12px;
  border: 2px solid var(--brown-600);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.breed-hint {
  flex-basis: 100%;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
}
.scene-note {
  margin: 0;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  text-align: center;
}
.pool-panel {
  pointer-events: auto;
  width: 320px;
  flex: none;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-radius: 18px;
  border: 2.5px solid var(--brown-500);
  background: rgba(255, 252, 243, 0.94);
  box-shadow:
    0 4px 0 rgba(122, 74, 34, 0.55),
    0 14px 24px rgba(40, 50, 20, 0.18);
  overflow: hidden;
}
.pool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.pool-head b {
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
}
.pool-head span {
  padding: 1px 7px;
  border-radius: 999px;
  background: #ecf9d8;
  border: 1.5px solid #6aae3c;
  color: #2f6d19;
  font-size: 10px;
  font-weight: 900;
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
  margin: 8px 0 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.55;
}
.drag-ghost {
  position: fixed;
  z-index: 90;
  transform: translate(-50%, -50%) rotate(-3deg);
  padding: 5px 10px;
  border-radius: 10px;
  border: 2px solid #2c731b;
  background: #e9fbcf;
  color: #2f6d19;
  font-size: 11px;
  font-weight: 900;
  pointer-events: none;
  box-shadow: 0 6px 14px rgba(30, 40, 10, 0.28);
}
.rename-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(24, 30, 42, 0.45);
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
.rn-head .drop-x {
  position: static;
  flex: none;
  width: 28px;
  height: 28px;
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
  border: 2px solid var(--brown-600);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  color: var(--brown-800);
}
.rn-ok {
  border: 2px solid #2c731b;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
}

/* 相机推进式进出场 */
.scene-enter-active {
  transition: opacity 0.32s ease;
}
.scene-enter-active .plot-grid {
  transition:
    transform 0.5s cubic-bezier(0.2, 0.85, 0.25, 1),
    opacity 0.4s ease;
}
.scene-enter-active .pool-panel,
.scene-enter-active .breed-bar,
.scene-enter-active .scene-top {
  transition:
    transform 0.42s cubic-bezier(0.2, 0.85, 0.25, 1) 0.06s,
    opacity 0.35s ease 0.06s;
}
.scene-enter-from {
  opacity: 0;
}
.scene-enter-from .plot-grid {
  transform: scale(0.62) translateY(7%);
  opacity: 0.1;
}
.scene-enter-from .pool-panel {
  pointer-events: auto;
  transform: translateX(26px);
  opacity: 0;
}
.scene-enter-from .breed-bar,
.scene-enter-from .scene-top {
  transform: translateY(12px);
  opacity: 0;
}
.scene-leave-active {
  transition: opacity 0.24s ease;
}
.scene-leave-active .plot-grid {
  transition: transform 0.26s ease-in;
}
.scene-leave-to {
  opacity: 0;
}
.scene-leave-to .plot-grid {
  transform: scale(0.84);
}

@media (max-width: 860px), (max-height: 520px) and (min-width: 640px) {
  .scene-body {
    flex-direction: column;
    overflow-y: auto;
    gap: 8px;
  }
  .field-wrap {
  pointer-events: auto;
    overflow: visible;
    justify-content: flex-start;
    flex: none;
  }
  .plot-grid {
    padding: 8px;
    gap: 7px;
    border-radius: 16px;
    box-shadow:
      inset 0 2px 0 rgba(255, 255, 255, 0.25),
      0 5px 0 #6e401c;
  }
  .plot-card {
    min-height: 102px;
    padding: 5px 6px 6px;
  }
  .tplant {
    min-height: 58px;
  }
  .pool-panel {
  pointer-events: auto;
    width: 100%;
    max-height: 34dvh;
    flex: none;
  }
  .scene-tag {
    display: none;
  }
}

@media (max-width: 520px) {
  .dropbox {
    min-width: 0;
    flex: 1 1 calc(50% - 4px);
    padding: 5px 24px 5px 8px;
  }
  .breed-act {
    flex-basis: 100%;
  }
  .exec-btn {
    flex: 1;
  }
  .plot-card {
    min-height: 94px;
  }
  .tplant {
    min-height: 52px;
  }
  .tp-ico :deep(.app-icon) {
    width: 18px;
    height: 18px;
  }
}

/* 手机横屏极矮：田块与种子池并排，压缩田块与拖放条让一屏放下 */
@media (max-height: 520px) and (min-width: 640px) {
  .scene-body {
    flex-direction: row;
    overflow: hidden;
  }
  .field-wrap {
  pointer-events: auto;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    justify-content: flex-start;
    gap: 6px;
  }
  .plot-grid {
    gap: 6px;
    padding: 7px;
    border-width: 3px;
    border-radius: 15px;
  }
  .plot-card {
    min-height: 74px;
    padding: 4px 5px 5px;
    gap: 3px;
  }
  .tplant {
    min-height: 44px;
    padding: 2px 1px;
  }
  .tp-ico :deep(.app-icon) {
    width: 16px;
    height: 16px;
  }
  .breed-bar {
    gap: 6px;
  }
  .dropbox {
    min-height: 46px;
    flex-basis: 180px;
    padding: 3px 24px 3px 8px;
  }
  .exec-btn {
    min-height: 38px;
    padding: 0 10px;
    font-size: 12px;
  }
  .scene-note {
    display: none;
  }
  .pool-panel {
  pointer-events: auto;
    width: 260px;
    max-height: none;
    flex: none;
  }
  .scene-top {
    padding-top: calc(var(--safe-top) + 5px);
    padding-bottom: 4px;
  }
  .back-btn {
    min-height: 34px;
    font-size: 12px;
  }
  .scene-title span {
    display: none;
  }
}
</style>
