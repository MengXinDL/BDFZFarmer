<script setup lang="ts">
import { computed } from 'vue'
import { trialGrid, trialPlotOffset } from '@/game/core/breed'
import type { TrialPlot } from '@/game/core/types'

const props = defineProps<{
  x: number
  y: number
  plots: TrialPlot[]
}>()

const px = computed(() => props.x * 2)
const pz = computed(() => props.y * 2)

interface Patch {
  index: number
  ox: number
  oz: number
  hasLot: boolean
  color: string
}

const patches = computed<Patch[]>(() => {
  return props.plots.map((p, i) => {
    const off = trialPlotOffset(p.index, props.plots.length)
    return {
      index: p.index,
      ox: off.ox,
      oz: off.oz,
      hasLot: p.plantIds.length > 0,
      color: p.plantIds.length > 0 ? '#76873d' : i % 2 === 0 ? '#7a4d30' : '#84573a',
    }
  })
})

const patchSize = computed(() => {
  const { cols } = trialGrid(props.plots.length)
  // 4 小区（2×2）间距 0.45，垄块不能超过 ~0.4，否则相互穿模
  const size = cols <= 2 ? 0.36 : 0.32
  return size
})
</script>

<template>
  <TresGroup :position="[px, 0.4, pz]">
    <!-- 试验田木框围边 -->
    <TresMesh :position="[0, 0.0, 0]">
      <TresBoxGeometry :args="[1.74, 0.075, 1.74]" />
      <TresMeshStandardMaterial color="#c58b52" :roughness="0.95" />
    </TresMesh>
    <!-- 田面土床 -->
    <TresMesh :position="[0, 0.028, 0]">
      <TresBoxGeometry :args="[1.54, 0.07, 1.54]" />
      <TresMeshStandardMaterial color="#a5754a" :roughness="0.95" />
    </TresMesh>
    <!-- 小区垄块 -->
    <TresMesh
      v-for="p in patches"
      :key="`plot-${p.index}`"
      :position="[p.ox, 0.085, p.oz]"
    >
      <TresBoxGeometry :args="[patchSize, 0.05, patchSize]" />
      <TresMeshStandardMaterial :color="p.color" :roughness="0.95" />
    </TresMesh>
    <!-- 四角木桩 -->
    <TresMesh v-for="(c, i) in [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]" :key="`stake-${i}`" :position="[c[0]!, 0.15, c[1]!]">
      <TresCylinderGeometry :args="[0.025, 0.03, 0.24, 5]" />
      <TresMeshStandardMaterial color="#7a4a22" :roughness="0.9" />
    </TresMesh>
  </TresGroup>
</template>
