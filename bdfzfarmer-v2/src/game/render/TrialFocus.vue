<script setup lang="ts">
import { computed } from 'vue'
import { trialPatchSize, trialPlotOffset } from '@/game/core/breed'
import { cellKey } from '@/game/core/state'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getFrameTexture } from './canvasTex'

/**
 * 试验田近景：直接在 3D 小区上做选中反馈。
 * 母本 = 粉框、父本 = 蓝框、悬停 = 米白框，贴着小区垄块铺一层，跟模型一起动。
 */
const game = useGameStore()
const ui = useUiStore()

const field = computed(() =>
  ui.trialScene ? game.fields[cellKey(ui.trialScene.x, ui.trialScene.y)] : undefined,
)
const plots = computed(() => field.value?.trial?.plots ?? [])
const patchSize = computed(() => trialPatchSize(plots.value.length) + 0.1)

interface Frame {
  index: number
  ox: number
  oz: number
  color: string
}

const frames = computed<Frame[]>(() => {
  const out: Frame[] = []
  const n = plots.value.length
  for (const p of plots.value) {
    let color = ''
    if (ui.trialMotherPlot === p.index) color = '#ff5f95'
    else if (ui.trialFatherPlot === p.index) color = '#3f8cff'
    else if (ui.trialHoverPlot === p.index) color = 'rgba(255,251,232,0.95)'
    if (!color) continue
    const off = trialPlotOffset(p.index, n)
    out.push({ index: p.index, ox: off.ox, oz: off.oz, color })
  }
  return out
})
</script>

<template>
  <TresGroup v-if="field" :position="[field.x * 2, 0.4, field.y * 2]">
    <TresMesh
      v-for="fr in frames"
      :key="`trial-frame-${fr.index}`"
      :position="[fr.ox, 0.115, fr.oz]"
      :rotation-x="-Math.PI / 2"
      :render-order="14"
    >
      <TresPlaneGeometry :args="[patchSize, patchSize]" />
      <TresMeshBasicMaterial
        :map="getFrameTexture(fr.color)"
        :transparent="true"
        :depth-test="false"
        :depth-write="false"
      />
    </TresMesh>
  </TresGroup>
</template>
