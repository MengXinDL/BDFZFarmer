<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRenderLoop } from '@tresjs/core'
import type { CellInfo } from '@/game/core/state'
import { getFrameTexture, getPriceTexture } from './canvasTex'
import { fmtAmount } from '@/game/config/format'

const props = defineProps<{
  cell: CellInfo
  hovered: boolean
  selected: boolean
  highlight: boolean
}>()

const x = computed(() => props.cell.x * 2)
const z = computed(() => props.cell.y * 2)
const priceText = computed(() => `¥${fmtAmount(props.cell.price)}`)
const priceMap = computed(() => getPriceTexture(priceText.value, props.highlight ? '#f0a000' : '#b97a4a'))
const frameMap = computed(() => getFrameTexture(props.highlight ? '#ffd45a' : '#ffffff'))

const fillRef = ref<any>(null)
const frameRef = ref<any>(null)

function applyBase() {
  if (fillRef.value?.material) {
    fillRef.value.material.opacity = props.hovered || props.selected ? 0.32 : 0.14
  }
  if (frameRef.value?.material) {
    frameRef.value.material.opacity = props.hovered || props.selected ? 0.85 : 0.35
  }
}
watch(() => [props.hovered, props.selected, props.cell.price], applyBase, { immediate: true, flush: 'post' })

const { onLoop } = useRenderLoop()
onLoop(({ elapsed }) => {
  if (!props.highlight) {
    if (frameRef.value?.material) frameRef.value.material.opacity = props.hovered || props.selected ? 0.85 : 0.35
    return
  }
  const p = 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(elapsed * 5))
  if (frameRef.value?.material) frameRef.value.material.opacity = p
  if (fillRef.value?.material) fillRef.value.material.opacity = 0.16 + 0.16 * p
})
</script>

<template>
  <TresGroup :position="[x, 0, z]">
    <TresMesh ref="fillRef" :rotation-x="-Math.PI / 2" :position="[0, -0.08, 0]">
      <TresPlaneGeometry :args="[1.78, 1.78]" />
      <TresMeshBasicMaterial color="#ffffff" :transparent="true" :opacity="0.14" :depth-write="false" />
    </TresMesh>
    <TresMesh ref="frameRef" :rotation-x="-Math.PI / 2" :position="[0, -0.06, 0]" :render-order="1">
      <TresPlaneGeometry :args="[1.86, 1.86]" />
      <TresMeshBasicMaterial
        :map="frameMap"
        :transparent="true"
        :opacity="0.35"
        :depth-write="false"
      />
    </TresMesh>
    <TresSprite :position="[0, 0.72, 0]" :scale="[1.42, 0.53, 1]" :render-order="20">
      <TresSpriteMaterial :map="priceMap" :transparent="true" :depth-test="false" :depth-write="false" />
    </TresSprite>
  </TresGroup>
</template>
