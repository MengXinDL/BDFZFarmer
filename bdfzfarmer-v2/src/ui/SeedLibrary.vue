<script setup lang="ts">
/**
 * 种子库：两个页签——
 * - 种子库：查看所有可售卖种子批次 → 按粒单价卖种子换经费；
 * - 种质资源库：花知识 + 经费引进地表毁灭后仅存的野生种质（山羊草、野生一粒、节节麦、野生稻、杂草稻）。
 * 入口：顶栏「种子 ×N」资源按钮。
 */
import { computed, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { seedPotency, seedSellPrice } from '@/game/core/plants'
import { GERMPLASM_CATALOG, isIntroduced, type GermplasmEntry } from '@/game/core/germplasm'
import { fmtAmount } from '@/game/config/format'
import type { SeedLot } from '@/game/core/types'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()
const tab = ref<'seeds' | 'germplasm'>('seeds')

const lots = computed<SeedLot[]>(() =>
  Object.values(game.lots)
    .filter((l) => l.count > 0)
    .sort((a, b) => seedSellPrice(b) * b.count - seedSellPrice(a) * a.count),
)

function priceOf(lot: SeedLot): number {
  return seedSellPrice(lot)
}
function potencyOf(lot: SeedLot) {
  return seedPotency(lot)
}
function sellAll(lotId: string) {
  const res = game.sellSeeds(lotId)
  if (!res.ok) ui.toast(res.reason ?? '这点东西没人收', 'warn')
}
function sellSome(lotId: string, n: number) {
  const res = game.sellSeeds(lotId, n)
  if (!res.ok) ui.toast(res.reason ?? '这点东西没人收', 'warn')
}
function owned(speciesId: string): boolean {
  return isIntroduced(game, speciesId)
}
function canAfford(entry: GermplasmEntry): boolean {
  return Math.floor(game.knowledge) >= entry.costKnowledge && Math.floor(game.money) >= entry.costMoney
}
function introduce(entry: GermplasmEntry) {
  const res = game.introduceSpecies(entry.speciesId)
  if (!res.ok) ui.toast(res.reason ?? '家底不够，领不出来', 'warn')
}
</script>

<template>
  <div v-if="ui.seedLibraryOpen" class="lib-scrim" @click="ui.closeSeedLibrary()"></div>
  <aside v-if="ui.seedLibraryOpen" class="library farm-panel" role="dialog" aria-label="种子库与种质资源库">
    <div class="lib-head">
      <div class="lib-title"><AppIcon name="seed" :size="20" /> 种子库</div>
      <button class="farm-close lib-close" type="button" aria-label="关闭种子库" @click="ui.closeSeedLibrary()">
        <AppIcon name="close" :size="15" />
      </button>
    </div>
    <div class="lib-tabs" role="tablist">
      <button
        class="lib-tab"
        :class="{ 'is-on': tab === 'seeds' }"
        type="button"
        role="tab"
        :aria-selected="tab === 'seeds'"
        @click="tab = 'seeds'"
      >
        种子库
      </button>
      <button
        class="lib-tab"
        :class="{ 'is-on': tab === 'germplasm' }"
        type="button"
        role="tab"
        :aria-selected="tab === 'germplasm'"
        @click="tab = 'germplasm'"
      >
        种质资源库
      </button>
    </div>

    <template v-if="tab === 'seeds'">
      <p class="lib-note">别光盯着纯度。产能潜力硬、杂种优势足的种子才卖得上价，纯度只添个整齐钱。一次卖 10 粒，或者整车包圆。</p>
      <div class="lib-list">
        <div v-if="!lots.length" class="lib-empty">一粒能卖的都没有。先去种点东西出来。</div>
        <div v-for="lot in lots" :key="lot.id" class="lib-row">
          <div class="lib-info">
            <b>{{ lot.name || getSpecies(lot.speciesId).name }}</b>
            <span>
              {{ getSpecies(lot.speciesId).name }} · 纯度 {{ lot.purity }}%<template v-if="potencyOf(lot).heterosisPct > 0">
                · 杂种优势 +{{ Math.round(potencyOf(lot).heterosisPct) }}%</template
              >
              · 产能 ×{{ potencyOf(lot).multiplier.toFixed(2) }} · 单价 ¥{{ fmtAmount(priceOf(lot)) }}/粒
            </span>
          </div>
          <div class="lib-count">×{{ lot.count }}</div>
          <div class="lib-acts">
            <button v-if="lot.count > 10" class="sbtn" type="button" @click="sellSome(lot.id, 10)">卖 10 粒</button>
            <button class="sbtn sbtn-go" type="button" @click="sellAll(lot.id)">
              全卖 ¥{{ fmtAmount(priceOf(lot) * lot.count) }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="lib-note">
        逃上来时只抢出这么几份野种，全塞在冷藏柜里。拿知识和经费把它们的领出来——小麦、水稻的祖宗全在这儿。
        领到的 3 粒直接进种子库；想留种就去试验田小区或实验室小田地，普通农田熟了连粮带种一起收，轮不到你挑。
      </p>
      <div class="lib-list">
        <div
          v-for="entry in GERMPLASM_CATALOG"
          :key="entry.speciesId"
          class="g-row"
          :class="{ 'is-owned': owned(entry.speciesId) }"
        >
          <div class="g-top">
            <b>{{ getSpecies(entry.speciesId).name }}</b>
            <span class="g-genome">{{ getSpecies(entry.speciesId).genomes.join('+') }} 组</span>
            <span v-if="owned(entry.speciesId)" class="g-owned">已引进</span>
          </div>
          <p class="g-desc">{{ getSpecies(entry.speciesId).description }}</p>
          <p class="g-role">{{ entry.role }}</p>
          <div class="g-foot">
            <span class="g-cost">¥{{ fmtAmount(entry.costMoney) }} + {{ fmtAmount(entry.costKnowledge) }} 知识 · 得 {{ entry.seeds }} 粒</span>
            <button
              v-if="!owned(entry.speciesId)"
              class="sbtn sbtn-go g-btn"
              type="button"
              :disabled="!canAfford(entry)"
              @click="introduce(entry)"
            >
              {{ canAfford(entry) ? '引进' : '资源不足' }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.lib-scrim {
  position: fixed;
  inset: 0;
  z-index: 63;
  background: rgba(60, 40, 20, 0.18);
}
.library {
  position: fixed;
  top: calc(var(--safe-top) + 84px);
  left: calc(var(--safe-left) + 16px);
  z-index: 64;
  width: min(420px, calc(100vw - 32px));
  max-height: calc(100dvh - 108px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: var(--font-game);
}
.lib-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 11px;
  border-bottom: 3px solid var(--brown-700);
  background: linear-gradient(180deg, #e2a35d 0%, #c88342 60%, #b97034 100%);
  color: #fffaf0;
}
.lib-title {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 900;
  text-shadow: 0 1px 0 rgba(80, 40, 10, 0.55);
}
.lib-close {
  border-color: #7a4a22;
  background: linear-gradient(180deg, #fffdf7, #ffe7b4);
}
.lib-tabs {
  display: flex;
  gap: 6px;
  padding: 6px 9px;
  background: rgba(255, 244, 219, 0.92);
  border-bottom: 1.5px solid rgba(182, 120, 64, 0.3);
}
.lib-tab {
  flex: 1;
  padding: 6px 8px;
  border-radius: 10px;
  border: 1.5px solid #c99a5e;
  background: linear-gradient(180deg, #fffdf7, #ffeecb);
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 900;
  cursor: pointer;
}
.lib-tab.is-on {
  border-color: #8a5a24;
  background: linear-gradient(180deg, #ffd98a, #f2b45c);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5);
  color: #4c2e12;
}
.lib-note {
  margin: 0;
  padding: 7px 11px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--ink-soft);
  background: rgba(255, 248, 230, 0.7);
  border-bottom: 1.5px solid rgba(182, 120, 64, 0.25);
}
.lib-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 9px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  overscroll-behavior: contain;
}
.lib-empty {
  padding: 18px 8px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-soft);
}
.lib-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  padding: 7px 8px;
  border-radius: 12px;
  border: 1.5px solid var(--brown-150);
  background: #fffdf7;
}
.lib-info {
  flex: 1 1 150px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lib-info b {
  font-size: 12.5px;
  font-weight: 900;
  color: var(--brown-800);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lib-info span {
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink-soft);
}
.lib-count {
  flex: none;
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-700);
}
.lib-acts {
  flex: 1 1 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}
.sbtn {
  padding: 5px 9px;
  border-radius: 9px;
  border: 1.5px solid #c99a5e;
  background: linear-gradient(180deg, #fffdf7, #ffeecb);
  color: var(--brown-800);
  font-family: inherit;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}
.sbtn:active {
  transform: translateY(1px);
}
.sbtn-go {
  border-color: #8fb85c;
  background: linear-gradient(180deg, #f6ffe8, #d8f0b2);
  color: #35601c;
}
.sbtn:disabled {
  border-color: #c9bca4;
  background: #f1ece1;
  color: #9a8f7d;
  cursor: not-allowed;
  transform: none;
}
/* ---- 种质资源库 ---- */
.g-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 9px;
  border-radius: 12px;
  border: 1.5px solid var(--brown-150);
  background: #fffdf7;
}
.g-row.is-owned {
  background: #f6fbf0;
  border-color: #b9d59b;
}
.g-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.g-top b {
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
}
.g-genome {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: #e8f2ff;
  border: 1px solid #a9c6e8;
  font-size: 9px;
  font-weight: 800;
  color: #36597f;
}
.g-owned {
  margin-left: auto;
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: #d8f0b2;
  border: 1px solid #8fb85c;
  font-size: 9.5px;
  font-weight: 900;
  color: #35601c;
}
.g-desc {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink-soft);
}
.g-role {
  margin: 0;
  padding: 4px 6px;
  border-radius: 8px;
  background: rgba(255, 244, 219, 0.8);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  color: #7a5528;
}
.g-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  margin-top: 2px;
}
.g-cost {
  flex: 1 1 140px;
  min-width: 0;
  font-size: 10px;
  font-weight: 800;
  color: var(--brown-700);
}
.g-btn {
  flex: none;
  min-width: 58px;
}
@media (max-width: 560px) {
  .library {
    top: calc(var(--safe-top) + 78px);
    left: 12px;
    right: 12px;
    width: auto;
    max-height: calc(100dvh - 94px);
  }
}
</style>
