<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { plotLabel } from '@/game/core/breed'
import { cellKey } from '@/game/core/state'
import type { PlantState } from '@/game/core/types'
import AppIcon from './AppIcon.vue'
import { fmtRate } from '@/game/config/format'

const game = useGameStore()
const ui = useUiStore()

// 选中株放在 ui store：单株卡关闭返回试验田时可恢复选中状态
const pickedId = computed<string | null>({
  get: () => ui.trialPickedId,
  set: (v) => {
    ui.trialPickedId = v
  },
})
function pick(id: string) {
  pickedId.value = id
}

const cell = computed(() => ui.trialPanel)
const field = computed(() => (cell.value ? game.fields[cellKey(cell.value.x, cell.value.y)] : undefined))
const trial = computed(() => field.value?.trial)
const level = computed(() => trial.value?.level ?? 1)
const plantedCount = computed(() => trial.value?.plots.filter((p) => p.plantIds.length > 0).length ?? 0)

function stageShort(p: PlantState): string {
  if (p.stage === 'mature') return '成熟'
  if (p.stage === 'seedling') return '苗期'
  return '生长'
}

function speciesOfLot(lotId?: string) {
  const lot = lotId ? game.lots[lotId] : undefined
  return lot ? getSpecies(lot.speciesId) : undefined
}

function plotSpecies(plot: { lotId?: string; plantIds: string[] }) {
  if (plot.lotId) return speciesOfLot(plot.lotId)
  const first = plot.plantIds[0]
  const p = first ? game.plants[first] : undefined
  return p ? getSpecies(p.speciesId) : undefined
}

const allPlants = computed<PlantState[]>(() => {
  const t = trial.value
  if (!t) return []
  const out: PlantState[] = []
  for (const plot of t.plots) {
    for (const id of plot.plantIds) {
      const p = game.plants[id]
      if (p) out.push(p)
    }
  }
  return out
})

const picked = computed<PlantState | undefined>(() =>
  pickedId.value ? game.plants[pickedId.value] : undefined,
)

function plantTag(p: PlantState): string {
  return `${plotLabel(p.plotIndex ?? 0)}·#${p.id}`
}

/** 散点图：x = 株高，y = 测产（表型每秒产出，试验田只做指标） */
interface Dot {
  id: string
  cx: number
  cy: number
  mature: boolean
  picked: boolean
}
const scatter = computed(() => {
  const pts = allPlants.value
  if (!pts.length) return { dots: [] as Dot[], minH: 0, maxH: 0, minY: 0, maxY: 0 }
  const hs = pts.map((p) => p.phenotype.height)
  const ys = pts.map((p) => p.phenotype.yieldPerSec)
  let minH = Math.min(...hs)
  let maxH = Math.max(...hs)
  let minY = Math.min(...ys)
  let maxY = Math.max(...ys)
  if (maxH - minH < 1) {
    minH -= 1
    maxH += 1
  }
  if (maxY - minY < 1e-6) {
    minY -= 0.05
    maxY += 0.05
  }
  const W = 320
  const H = 150
  const padL = 30
  const padR = 10
  const padT = 10
  const padB = 22
  const dots = pts.map((p) => {
    const cx = padL + ((p.phenotype.height - minH) / (maxH - minH)) * (W - padL - padR)
    const cy = padT + (1 - (p.phenotype.yieldPerSec - minY) / (maxY - minY)) * (H - padT - padB)
    return {
      id: p.id,
      cx: Math.round(cx * 10) / 10,
      cy: Math.round(cy * 10) / 10,
      mature: p.stage === 'mature',
      picked: p.id === pickedId.value,
    }
  })
  return { dots, minH, maxH, minY, maxY }
})

function harvest(p: PlantState) {
  const res = game.selfHarvest(p.id)
  if (!res.ok) ui.toast(res.reason ?? '留种失败', 'warn')
  else pickedId.value = null
}

function openCard(p: PlantState) {
  const c = cell.value
  if (!c) return
  // 记录来源：单株卡关闭后回到试验田面板并保持选中的这株
  ui.openPlantCard(p.id, { kind: 'trial', x: c.x, y: c.y, pickedId: p.id })
  ui.closeTrialPanel()
}

function close() {
  ui.closeTrialPanel()
}

function openScene() {
  const c = cell.value
  if (!c) return
  ui.openTrialScene(c.x, c.y)
}

function sow(plotIndex: number) {
  const f = field.value
  if (f) ui.openPlotPicker(f.x, f.y, plotIndex)
}
</script>

<template>
  <div v-if="field && trial" class="mask" @click.self="close">
    <section class="trial-panel farm-panel" role="dialog" aria-label="试验田">
      <div class="head">
        <div class="title">
          <AppIcon name="sprout" :size="20" /> 试验田 Lv{{ level }} · ({{ field.x }}, {{ field.y }})
        </div>
        <div class="head-btns">
          <button class="near-btn" type="button" @click="openScene">详细查看</button>
          <button class="close" type="button" aria-label="关闭试验田" @click="close">
            <AppIcon name="close" :size="14" />
          </button>
        </div>
      </div>
      <p class="sub">
        小区 {{ plantedCount }}/{{ trial.plots.length }} 已播 · 每小区 1 个品系 × 3 株 ·
        试验田不产经费，只出数据与留种材料
      </p>

      <div class="plot-grid">
        <div v-for="plot in trial.plots" :key="plot.index" class="plot" :class="{ sown: plot.plantIds.length > 0 }">
          <div class="plot-head">
            <b class="plot-no">{{ plotLabel(plot.index) }}</b>
            <span v-if="plotSpecies(plot)" class="plot-sp">{{ plotSpecies(plot)?.name }}</span>
            <span v-else class="plot-empty">空小区</span>
          </div>
          <template v-if="plot.plantIds.length">
            <div class="plot-meta">
              纯度 {{ plot.lotId ? game.lots[plot.lotId]?.purity : '?' }}% ·
              {{ plot.plantIds.length }} 株
            </div>
            <div class="plant-rows">
              <button
                v-for="pid in plot.plantIds"
                :key="pid"
                class="p-row"
                type="button"
                :class="{ picked: pickedId === pid }"
                @click="pick(pid)"
              >
                <span class="p-id">#{{ pid }}</span>
                <span class="p-stage" :class="{ mature: game.plants[pid]?.stage === 'mature' }">
                  {{ game.plants[pid] ? stageShort(game.plants[pid]!) : '' }}
                  <template v-if="(game.plants[pid]?.growth ?? 0) < 1">
                    {{ Math.floor((game.plants[pid]?.growth ?? 0) * 100) }}%
                  </template>
                </span>
                <span class="p-h">{{ game.plants[pid]?.phenotype.height.toFixed(0) }}cm</span>
                <span v-if="game.plants[pid]?.seedHarvested" class="p-done" title="已留过种">已留</span>
              </button>
            </div>
          </template>
          <button v-else class="sow-btn farm-btn farm-btn--green" type="button" @click="sow(plot.index)">
            <AppIcon name="seed" :size="16" /> 播种
          </button>
        </div>
      </div>

      <div v-if="allPlants.length" class="chart-wrap">
        <div class="chart-head">
          <b>单株散点</b>
          <span>横轴 株高 · 纵轴 测产 ¥/秒 · 点一下选株</span>
        </div>
        <svg class="scatter" viewBox="0 0 320 150" role="img" aria-label="试验田单株散点图">
          <rect x="30" y="10" width="280" height="118" rx="8" fill="#fffaf0" stroke="#e7b981" stroke-width="1.5" />
          <line x1="30" y1="128" x2="310" y2="128" stroke="#cba97c" stroke-width="1.2" />
          <line x1="30" y1="10" x2="30" y2="128" stroke="#cba97c" stroke-width="1.2" />
          <text x="170" y="145" text-anchor="middle" class="ax">株高 {{ scatter.minH.toFixed(0) }}–{{ scatter.maxH.toFixed(0) }} cm</text>
          <text x="6" y="70" text-anchor="middle" transform="rotate(-90 6 70)" class="ax">
            测产 {{ fmtRate(scatter.minY) }}–{{ fmtRate(scatter.maxY) }}
          </text>
          <circle
            v-for="d in scatter.dots"
            :key="d.id"
            :cx="d.cx"
            :cy="d.cy"
            :r="d.picked ? 7 : 5"
            :fill="d.mature ? '#59b62f' : '#f0b040'"
            :stroke="d.picked ? '#5b3518' : '#ffffff'"
            stroke-width="2"
            class="dot"
            @click="pick(d.id)"
          />
        </svg>
      </div>

      <div v-if="picked" class="picked-bar">
        <div class="pk-main">
          <b>{{ plantTag(picked) }} · {{ getSpecies(picked.speciesId).name }}</b>
          <span>
            纯度 {{ picked.purity }}% · {{ stageShort(picked) }} {{ Math.floor(picked.growth * 100) }}% ·
            株高 {{ picked.phenotype.height.toFixed(1) }}cm · 测产 ¥{{ fmtRate(picked.phenotype.yieldPerSec) }}/秒 ·
            种子累积 {{ picked.seedAccum.toFixed(1) }}
          </span>
        </div>
        <div class="pk-btns">
          <button class="farm-btn farm-btn--cream farm-btn--sm" type="button" @click="openCard(picked)">单株卡</button>
          <button
            class="farm-btn farm-btn--green farm-btn--sm"
            type="button"
            :disabled="picked.stage !== 'mature' || !!picked.seedHarvested"
            :title="picked.stage !== 'mature' ? '成熟后才能留种' : picked.seedHarvested ? '这株已留过种' : '自交留种，新批次入品系库'"
            @click="harvest(picked)"
          >
            单株留种
          </button>
        </div>
      </div>
      <p v-else-if="allPlants.length" class="tip">点散点或小区里的株号，查看这株的数值并留种。</p>
    </section>
  </div>
</template>

<style scoped>
.head-btns {
  display: flex;
  align-items: center;
  gap: 8px;
}
.near-btn {
  min-height: 38px;
  padding: 0 12px;
  border-radius: 12px;
  border: 2px solid var(--green-700, #2c731b);
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}
.near-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #2c731b;
}
.mask {
  position: fixed;
  inset: 0;
  z-index: 68;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(24, 30, 42, 0.42);
  font-family: var(--font-game);
}
.trial-panel {
  width: min(600px, 100%);
  max-height: 84dvh;
  overflow-y: auto;
  padding: 14px 16px 16px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
}
.close {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 13px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  box-shadow: 0 3px 0 var(--brown-700);
  color: var(--brown-800);
  cursor: pointer;
}
.close:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 var(--brown-700);
}
.sub {
  margin: 6px 0 10px;
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-soft);
  line-height: 1.5;
}
.plot-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 8px;
}
.plot {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 9px;
  border-radius: 14px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf5, #fff1d4);
  box-shadow: 0 3px 0 rgba(122, 74, 34, 0.45);
}
.plot.sown {
  background: linear-gradient(180deg, #f8ffe9, #e9f7cf);
  border-color: #6aae3c;
}
.plot-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.plot-no {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  height: 22px;
  padding: 0 6px;
  border-radius: 7px;
  background: #7a4a22;
  color: #fff3d4;
  font-size: 11px;
  font-weight: 900;
}
.plot-sp {
  font-size: 12.5px;
  font-weight: 900;
  color: var(--brown-800);
}
.plot-empty {
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-faint);
}
.plot-meta {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
}
.plant-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.p-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 30px;
  padding: 3px 6px;
  border-radius: 10px;
  border: 1.5px solid #cba97c;
  background: #fffdf5;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  cursor: pointer;
  white-space: nowrap;
}
.p-row.picked {
  border-color: var(--brown-800);
  background: #ffe9b8;
}
.p-id {
  font-weight: 900;
  color: var(--brown-800);
}
.p-stage {
  flex: none;
  padding: 0 4px;
  border-radius: 999px;
  background: #fff0c4;
  color: #8a5a00;
}
.p-stage.mature {
  background: #d7f0ba;
  color: #2f6c19;
}
.p-h {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.p-done {
  flex: none;
  padding: 0 4px;
  border-radius: 999px;
  background: #e7e0d2;
  color: #7d6a4c;
  font-size: 9.5px;
}
.sow-btn {
  min-height: 36px;
  font-size: 12.5px;
  border-radius: 11px;
  justify-content: center;
}
.chart-wrap {
  margin-top: 11px;
  padding: 8px 10px 6px;
  border-radius: 14px;
  border: 2px solid var(--brown-500);
  background: #fffaf0;
}
.chart-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}
.chart-head b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.chart-head span {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
}
.scatter {
  display: block;
  width: 100%;
  max-width: 380px;
  height: auto;
  margin: 0 auto;
}
.dot {
  cursor: pointer;
}
.ax {
  font-size: 8.5px;
  font-weight: 700;
  fill: #8a6a48;
}
.picked-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 14px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff6dc, #ffe7b4);
}
.pk-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}
.pk-main b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.pk-main span {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.45;
}
.pk-btns {
  display: flex;
  gap: 6px;
  flex: none;
}
.tip {
  margin: 9px 0 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-soft);
}
@media (max-width: 860px), (max-height: 500px) {
  .mask {
    align-items: flex-end;
    padding: 0;
  }
  .trial-panel {
    width: 100%;
    max-height: 86dvh;
    border-radius: 22px 22px 0 0;
    padding: 14px calc(var(--safe-right) + 12px) calc(var(--safe-bottom) + 14px)
      calc(var(--safe-left) + 12px);
  }
  .plot-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
