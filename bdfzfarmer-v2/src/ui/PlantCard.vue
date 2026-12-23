<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { FIELD_POP_PER_CELL, remainingGrowthDays } from '@/game/core/plants'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const plant = computed(() => (ui.plantCardId ? game.plants[ui.plantCardId] : undefined))
const species = computed(() => (plant.value ? getSpecies(plant.value.speciesId) : undefined))
const ph = computed(() => plant.value?.phenotype)

const stageLabel = computed(() => {
  const p = plant.value
  if (!p) return ''
  if (p.stage === 'mature') return '成熟'
  if (p.stage === 'seedling') return '苗期'
  if (p.stage === 'growing') return '生长期'
  return '枯死'
})

const purityTone = computed(() => {
  const p = plant.value?.purity ?? 0
  return p >= 100 ? 'is-pure' : p >= 80 ? 'is-near' : 'is-mix'
})
const purityLabel = computed(() => {
  const p = plant.value?.purity ?? 0
  return p >= 100 ? '纯系' : p >= 80 ? '近纯' : '杂合/待纯化'
})

const remainText = computed(() => {
  const p = plant.value
  if (!p) return ''
  if (p.stage === 'mature') return `种子累积 ${p.seedAccum.toFixed(1)} 粒`
  const d = remainingGrowthDays(p)
  return Number.isFinite(d) ? `剩余约 ${d.toFixed(1)} 游戏日成熟` : '环境不适，停止生长'
})

const tags = computed(() => {
  const t = ph.value?.labels ?? []
  return t.filter((x) => x !== '落粒' && x !== '不落粒')
})
</script>

<template>
  <section v-if="plant && species && ph" class="plant-card farm-panel" aria-label="单株卡">
    <div class="pc-head">
      <div class="pc-title"><AppIcon name="sprout" :size="19" /> 单株卡</div>
      <button class="pc-close" type="button" aria-label="关闭单株卡" @click="ui.closePlantCard()">
        <AppIcon name="close" :size="14" />
      </button>
    </div>

    <div class="pc-name">
      <b>{{ species.name }}</b>
      <span class="pc-id">#{{ plant.id }}</span>
      <span class="pc-purity" :class="purityTone">纯度 {{ ph.purity }}% · {{ purityLabel }}</span>
    </div>

    <div class="pc-progress">
      <div class="bar"><i :style="{ width: Math.round(plant.growth * 100) + '%' }"></i></div>
      <span>{{ stageLabel }} {{ Math.floor(plant.growth * 100) }}%</span>
    </div>

    <div class="pc-grid">
      <div><em>株高</em><b>{{ ph.height.toFixed(1) }} cm</b></div>
      <div><em>熟期</em><b>{{ ph.growthDays.toFixed(1) }} 游戏日</b></div>
      <div><em>产出</em><b>¥{{ ph.yieldPerSec.toFixed(2) }}/秒</b></div>
      <div><em>产种</em><b>{{ ph.seedPerSec.toFixed(2) }} 粒/秒</b></div>
      <div><em>环境系数</em><b>×{{ ph.envFactor.combined.toFixed(2) }}</b></div>
      <div><em>已产经费</em><b>¥{{ plant.earned.toFixed(1) }}</b></div>
      <div><em>群体</em><b>{{ plant.inTrial ? '试验小区 1 品系' : `约 ${FIELD_POP_PER_CELL} 株/格` }}</b></div>
      <div><em>受损株</em><b>约 {{ Math.round((ph.pestDamage + ph.diseaseDamage) * (plant.inTrial ? 3 : FIELD_POP_PER_CELL)) }} 株</b></div>
    </div>

    <div class="pc-sec">
      <h4>外观 / 性状</h4>
      <div class="chips">
        <span class="chip chip-color">
          <i class="dot" :style="{ background: ph.appearance.grainColorHex }"></i>{{ ph.grainColor === 'white' ? '白粒' : ph.grainColor === 'red' ? '红粒' : '黑粒' }}
        </span>
        <span v-for="l in tags" :key="l" class="chip">{{ l }}</span>
        <span class="chip">{{ ph.shatter ? '落粒' : '不落粒' }}</span>
      </div>
    </div>

    <div class="pc-sec">
      <h4>这株的个体差异</h4>
      <div class="pc-diff">
        <span>生长势 ×{{ plant.individual.vigor.toFixed(2) }}</span>
        <span>株高偏差 ×{{ plant.individual.heightBias.toFixed(2) }}</span>
        <span>熟期偏差 {{ plant.individual.daysBias >= 0 ? '+' : '' }}{{ plant.individual.daysBias.toFixed(2) }} 天</span>
        <span>粒色深浅 {{ plant.individual.colorShade.toFixed(2) }}</span>
        <span>
          微环境 {{ plant.individual.microEnv.temp >= 0 ? '+' : '' }}{{ plant.individual.microEnv.temp.toFixed(2) }}℃ /
          {{ plant.individual.microEnv.moist >= 0 ? '+' : '' }}{{ plant.individual.microEnv.moist.toFixed(2) }}湿
        </span>
      </div>
    </div>

    <div class="pc-sec">
      <h4>抗性与当前受害</h4>
      <div class="pc-res">
        <span>抗虫 {{ Math.round(ph.pestResistance * 100) }}% · 虫害损伤 {{ Math.round(ph.pestDamage * 100) }}%</span>
        <span>抗病 {{ Math.round(ph.diseaseResistance * 100) }}% · 病害损伤 {{ Math.round(ph.diseaseDamage * 100) }}%</span>
      </div>
    </div>

    <div class="pc-foot">
      <span>{{ remainText }}</span>
      <span>基因型未知（需检测揭示）</span>
    </div>
  </section>
</template>

<style scoped>
.plant-card {
  position: fixed;
  z-index: 28;
  right: calc(var(--safe-right) + 16px);
  top: calc(var(--safe-top) + 92px);
  width: 306px;
  max-height: calc(100dvh - 130px);
  overflow-y: auto;
  padding: 12px 14px 13px;
  border-radius: 20px;
  font-family: var(--font-game);
}
.pc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pc-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 900;
  color: var(--brown-800);
}
.pc-close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 12px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  box-shadow: 0 3px 0 var(--brown-700);
  color: var(--brown-800);
  cursor: pointer;
}
.pc-close:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 var(--brown-700);
}
.pc-name {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
  font-size: 14px;
  color: var(--brown-800);
}
.pc-name b {
  font-size: 17px;
  font-weight: 900;
}
.pc-id {
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-faint);
}
.pc-purity {
  display: inline-flex;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  border: 1.5px solid;
  white-space: nowrap;
}
.pc-purity.is-pure {
  background: #e3f9d2;
  border-color: #6aae3c;
  color: #2f6d19;
}
.pc-purity.is-near {
  background: #fff3c4;
  border-color: #d9a11a;
  color: #7a5200;
}
.pc-purity.is-mix {
  background: #ffe1d6;
  border-color: #e08a6c;
  color: #8c2e14;
}
.pc-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 11px;
  font-weight: 800;
  color: var(--ink-soft);
  white-space: nowrap;
}
.bar {
  flex: 1;
  height: 10px;
  border-radius: 999px;
  background: #efd9b4;
  border: 1.5px solid var(--brown-500);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #8ad84e, #3c9224);
}
.pc-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 8px;
  margin-top: 9px;
}
.pc-grid > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 5px 7px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.55);
  border: 1.5px solid rgba(182, 120, 64, 0.3);
  min-width: 0;
}
.pc-grid em {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 700;
  color: var(--ink-faint);
}
.pc-grid b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pc-sec {
  margin-top: 9px;
}
.pc-sec h4 {
  margin: 0 0 4px;
  font-size: 10.5px;
  font-weight: 900;
  color: var(--ink-soft);
  letter-spacing: 0.3px;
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
  border: 1.5px solid #d8b277;
  background: #fff7df;
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.6;
  white-space: nowrap;
}
.chip-color .dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1px solid rgba(70, 40, 10, 0.35);
}
.pc-diff,
.pc-res {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ink-soft);
  line-height: 1.5;
}
.pc-foot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 9px;
  padding-top: 7px;
  border-top: 1.5px dashed var(--brown-300);
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-faint);
}

@media (max-width: 860px) {
  .plant-card {
    left: auto;
    right: 8px;
    top: auto;
    bottom: calc(var(--safe-bottom) + 148px);
    width: min(240px, 64vw);
    max-height: 44dvh;
    padding: 10px 11px 11px;
    border-radius: 18px;
  }
  .pc-close {
    width: 40px;
    height: 40px;
  }
  .pc-name b {
    font-size: 15px;
  }
  .pc-grid {
    grid-template-columns: 1fr;
  }
}
</style>
