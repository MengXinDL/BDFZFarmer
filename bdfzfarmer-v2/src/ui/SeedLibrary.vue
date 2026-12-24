<script setup lang="ts">
/**
 * 种子库：查看所有可售卖种子批次 → 按粒单价卖种子换经费。
 * 入口：顶栏「种子 ×N」资源按钮。
 */
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { seedSellPrice } from '@/game/core/plants'
import { fmtAmount } from '@/game/config/format'
import type { SeedLot } from '@/game/core/types'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const lots = computed<SeedLot[]>(() =>
  Object.values(game.lots)
    .filter((l) => l.count > 0)
    .sort((a, b) => seedSellPrice(b) * b.count - seedSellPrice(a) * a.count),
)

function priceOf(lot: SeedLot): number {
  return seedSellPrice(lot)
}
function sellAll(lotId: string) {
  const res = game.sellSeeds(lotId)
  if (!res.ok) ui.toast(res.reason ?? '卖不出去', 'warn')
}
function sellSome(lotId: string, n: number) {
  const res = game.sellSeeds(lotId, n)
  if (!res.ok) ui.toast(res.reason ?? '卖不出去', 'warn')
}
</script>

<template>
  <div v-if="ui.seedLibraryOpen" class="lib-scrim" @click="ui.closeSeedLibrary()"></div>
  <aside v-if="ui.seedLibraryOpen" class="library farm-panel" role="dialog" aria-label="种子库">
    <div class="lib-head">
      <div class="lib-title"><AppIcon name="seed" :size="20" /> 种子库</div>
      <button class="farm-close lib-close" type="button" aria-label="关闭种子库" @click="ui.closeSeedLibrary()">
        <AppIcon name="close" :size="15" />
      </button>
    </div>
    <p class="lib-note">种子也能卖钱：按纯度折算每粒单价，可卖 10 粒或整批全卖。</p>
    <div class="lib-list">
      <div v-if="!lots.length" class="lib-empty">仓库里没有可卖的种子</div>
      <div v-for="lot in lots" :key="lot.id" class="lib-row">
        <div class="lib-info">
          <b>{{ lot.name || getSpecies(lot.speciesId).name }}</b>
          <span>
            {{ getSpecies(lot.speciesId).name }} · 纯度 {{ lot.purity }}% · 第 {{ lot.generation }} 代 · 单价 ¥{{
              fmtAmount(priceOf(lot))
            }}/粒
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
.lib-note {
  margin: 0;
  padding: 7px 11px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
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
