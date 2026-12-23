<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRenderLoop } from '@tresjs/core'
import { getFrameTexture } from './canvasTex'

const props = defineProps<{ x: number; y: number }>()

const posX = computed(() => props.x * 2)
const posZ = computed(() => props.y * 2)
const map = getFrameTexture('#ffc83d')
const meshRef = ref<any>(null)

const { onLoop } = useRenderLoop()
onLoop(({ elapsed }) => {
  const m = meshRef.value
  if (!m) return
  const p = 0.5 + 0.5 * Math.sin(elapsed * 4.5)
  m.material.opacity = 0.55 + 0.45 * p
  const s = 1 + 0.025 * Math.sin(elapsed * 4.5)
  m.scale.set(s, s, 1)
})
</script>

<template>
  <TresMesh ref="meshRef" :rotation-x="-Math.PI / 2" :position="[posX, 0.412, posZ]" :render-order="4">
    <TresPlaneGeometry :args="[2.08, 2.08]" />
    <TresMeshBasicMaterial :map="map" :transparent="true" :opacity="0.8" :depth-write="false" />
  </TresMesh>
</template>
