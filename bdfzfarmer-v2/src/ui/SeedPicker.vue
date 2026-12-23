<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { plotLabel } from '@/game/core/breed'
import { FIELD_SLOTS, fieldPlantIds } from '@/game/core/plants'
import { cellKey } from '@/game/core/state'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const picker = computed(() => ui.seedPicker)
const lots = computed(() => Object.values(game.lots))
const guided = computed(() => game.tutorial.mode === 'guided')
const pickerField = computed(() => (picker.value ? game.fields[cellKey(picker.value.x, picker.value.y)] : undefined))
const filled = computed(() => (picker.value && picker.value.plotIndex === undefined ? fieldPlantIds(pickerField.value).length : 0))
const freeSlots = computed(() => (picker.value && picker.value.plotIndex === undefined ? Math.max(0, FIELD_SLOTS - filled.value) : 0))
const originLabel: Record<string, string> = {
  self: '自交后代',
  cross: '杂交后代',
  backcross: '回交后代',
  dh: '单倍体加倍',
  mutagen: '诱变',
  transgenic: '转基因',
  fusion: '体细胞融合',
  clone: '组培无性系',
  import: '野生引种',
}

function purityTone(p: number): string {
  return p >= 100 ? 'is-pure' : p >= 80 ? 'is-near' : 'is-mix'
}

function purityText(lot: (typeof lots.value)[number]): string {
  const sp = getSpecies(lot.speciesId)
  return `${sp.name} · 纯度 ${lot.purity}%`
}

function plant(lotId: string) {
  const p = picker.value
  if (!p) return
  if (p.plotIndex === undefined && freeSlots.value <= 0) {
    ui.toast('本格 9 个株位已满（可铲除或换一块岛）', 'warn')
    ui.closeSeedPicker()
    return
  }
  const res =
    p.plotIndex !== undefined
      ? game.plantInPlot(p.x, p.y, p.plotIndex, lotId)
      : game.plantSeed(p.x, p.y, lotId)
  if (!res.ok) {
    ui.toast(res.reason ?? '种不下去', 'warn')
    return
  }
  if (p.plotIndex !== undefined) {
    ui.closeSeedPicker()
    return
  }
  // 普通田：一粒一株；还有空位且种子未用完时保持选种器可继续播
  const lot = lots.value.find((l) => l.id === lotId)
  const left = freeSlots.value
  if (guided.value || left <= 0 || !lot || lot.count <= 0) ui.closeSeedPicker()
}

function fill(lotId: string) {
  const p = picker.value
  if (!p || p.plotIndex !== undefined) return
  const lot = lots.value.find((l) => l.id === lotId)
  if (!lot) return
  const n = Math.min(lot.count, freeSlots.value)
  if (n <= 0) {
    ui.toast(freeSlots.value <= 0 ? '本格 9 个株位已满' : '这份种子用完了', 'warn')
    return
  }
  const res = game.sowMany(p.x, p.y, lotId, n)
  if (!res.ok) ui.toast(res.reason ?? '播不下去', 'warn')
  else if (freeSlots.value <= 0) ui.closeSeedPicker()
}

function close() {
  ui.closeSeedPicker()
}
</script>

<template>
  <div v-if="picker" class="mask" @click.self="close">
    <section class="seed-panel farm-panel" role="dialog" aria-label="选择种子">
      <div class="head">
        <div class="title">
          <AppIcon name="seed" :size="20" />
          <template v-if="picker.plotIndex !== undefined">
            选一份种子 · 试验田 {{ plotLabel(picker.plotIndex) }} 小区
          </template>
          <template v-else>播种 · ({{ picker.x }}, {{ picker.y }}) · 株位 {{ filled }}/{{ FIELD_SLOTS }}</template>
        </div>
        <button class="close" type="button" aria-label="关闭选种" @click="close">
          <AppIcon name="close" :size="14" />
        </button>
      </div>
      <p class="hint">
        <template v-if="picker.plotIndex !== undefined">
          小区播 3 株（不足 3 粒按现有粒数）；试验田不产经费，只出数据与留种材料。
        </template>
        <template v-else>
          一粒种子长 1 株：本格 3×3 共 {{ FIELD_SLOTS }} 个株位（还剩 {{ freeSlots }} 个空位）。点种子播 1 株可连续点；「种满」按空位一次播完（逐粒扣种）——疏密与间行都会影响病虫害压力。
        </template>
      </p>

      <div v-if="lots.length" class="lot-list">
        <div v-for="lot in lots" :key="lot.id" class="lot-row">
          <button
            class="lot"
            type="button"
            :disabled="lot.count <= 0 || (picker.plotIndex === undefined && freeSlots <= 0)"
            @click="plant(lot.id)"
          >
            <span class="lot-ico"><AppIcon name="seed" :size="24" /></span>
            <span class="lot-main">
              <span class="lot-line1">
                <b>{{ lot.name || getSpecies(lot.speciesId).name }}</b>
                <span v-if="lot.name" class="lot-sp">{{ getSpecies(lot.speciesId).name }}</span>
                <i class="purity" :class="purityTone(lot.purity)">纯度 {{ lot.purity }}%</i>
                <span v-if="lot.purity >= 100" class="pure-tag">纯系</span>
              </span>
              <span class="lot-line2">
                {{ originLabel[lot.origin] ?? lot.origin }} · 第 {{ lot.generation }} 代 · 约
                {{ getSpecies(lot.speciesId).base.growthDays }} 游戏日成熟 · 每株当量
                {{ getSpecies(lot.speciesId).plantsPerUnit ?? 1 }} 株
              </span>
            </span>
            <span class="lot-count">×{{ lot.count }}</span>
          </button>
          <button
            v-if="picker.plotIndex === undefined"
            class="lot-fill"
            type="button"
            :disabled="guided || lot.count <= 0 || freeSlots <= 0"
            :title="guided ? '引导期先亲手种 1 株' : `按空位一次播满（最多 ${Math.min(lot.count, freeSlots)} 粒）`"
            @click="fill(lot.id)"
          >
            <span>种满</span>
            <b>×{{ Math.min(lot.count, freeSlots) }}</b>
          </button>
        </div>
      </div>
      <div v-else class="empty">还没有任何种子</div>
      <button v-if="picker.plotIndex === undefined" class="done-btn" type="button" @click="close">
        完成 · 本格 {{ filled }}/{{ FIELD_SLOTS }} 株位
      </button>
    </section>
  </div>
</template>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(24, 30, 42, 0.42);
  font-family: var(--font-game);
}
.seed-panel {
  width: min(440px, 100%);
  max-height: 76dvh;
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
.hint {
  margin: 6px 0 10px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-soft);
  line-height: 1.5;
}
.lot-row {
  display: flex;
  align-items: stretch;
  gap: 6px;
}
.lot-row .lot {
  flex: 1;
  min-width: 0;
  width: auto;
}
.lot-fill {
  flex: none;
  width: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 4px 2px;
  border-radius: 14px;
  border: 2px solid var(--green-700, #2c731b);
  background: linear-gradient(180deg, #8ed957, #59b62f);
  box-shadow: 0 3px 0 #2c731b;
  color: #fff;
  font-family: inherit;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}
.lot-fill b {
  font-size: 10px;
}
.lot-fill:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.lot-fill:not(:disabled):active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #2c731b;
}
.done-btn {
  display: block;
  width: 100%;
  min-height: 44px;
  margin-top: 10px;
  border-radius: 15px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  box-shadow: 0 3px 0 rgba(122, 74, 34, 0.55);
  color: var(--brown-800);
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}
.done-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 rgba(122, 74, 34, 0.55);
}
.lot-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lot {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 10px 8px 8px;
  border-radius: 16px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf5, #fff1d4);
  box-shadow: 0 3px 0 rgba(122, 74, 34, 0.55);
  text-align: left;
  cursor: pointer;
  min-height: 56px;
}
.lot:not(:disabled):hover {
  filter: brightness(1.03);
}
.lot:not(:disabled):active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 rgba(122, 74, 34, 0.55);
}
.lot:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.lot-ico {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  border: 2px solid #6aae3c;
  background: linear-gradient(180deg, #eafbc9, #b7ea83);
}
.lot-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.lot-line1 {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 14px;
  color: var(--brown-800);
  line-height: 1.3;
}
.lot-line2 {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ink-soft);
  line-height: 1.4;
}
.lot-sp {
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 999px;
  background: #f1e7cf;
  color: var(--ink-soft);
}
.purity {
  font-style: normal;
  display: inline-flex;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  border: 1.5px solid;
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
.pure-tag {
  padding: 0 6px;
  border-radius: 999px;
  background: #2f6d19;
  color: #f0ffe0;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1.6;
}
.lot-count {
  flex: none;
  font-size: 16px;
  font-weight: 900;
  color: var(--brown-800);
  font-variant-numeric: tabular-nums;
}
.empty {
  padding: 18px 6px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-soft);
}
@media (max-width: 860px) {
  .mask {
    padding: 12px;
  }
  .seed-panel {
    width: 100%;
    max-height: 70dvh;
  }
}
</style>
