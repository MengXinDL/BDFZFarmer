<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { plotLabel } from '@/game/core/breed'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const picker = computed(() => ui.seedPicker)
const lots = computed(() => Object.values(game.lots))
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
  const res =
    p.plotIndex !== undefined
      ? game.plantInPlot(p.x, p.y, p.plotIndex, lotId)
      : game.plantSeed(p.x, p.y, lotId)
  if (res.ok) ui.closeSeedPicker()
  else ui.toast(res.reason ?? '种不下去', 'warn')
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
          <template v-else>选一份种子 · ({{ picker.x }}, {{ picker.y }})</template>
        </div>
        <button class="close" type="button" aria-label="关闭选种" @click="close">
          <AppIcon name="close" :size="14" />
        </button>
      </div>
      <p class="hint">
        <template v-if="picker.plotIndex !== undefined">
          小区播 3 株（不足 3 粒按现有粒数）；试验田不产经费，只出数据与留种材料。
        </template>
        <template v-else>每格播 1 粒成一片田（3×3 穴 × 每穴 10 株 ≈ 90 株）；同批各株有独立个体差异。</template>
      </p>

      <div v-if="lots.length" class="lot-list">
        <button
          v-for="lot in lots"
          :key="lot.id"
          class="lot"
          type="button"
          :disabled="lot.count <= 0"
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
              {{ getSpecies(lot.speciesId).base.growthDays }} 游戏日成熟
            </span>
          </span>
          <span class="lot-count">×{{ lot.count }}</span>
        </button>
      </div>
      <div v-else class="empty">还没有任何种子</div>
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
