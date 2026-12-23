<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  x: number
  y: number
  level: number
}>()

const px = computed(() => props.x * 2)
const pz = computed(() => props.y * 2)
const roofColor = computed(() => (props.level >= 3 ? '#f0b21e' : props.level >= 2 ? '#d9813f' : '#c25a3a'))
</script>

<template>
  <TresGroup :position="[px, 0.4, pz]">
    <!-- 木地基 -->
    <TresMesh :position="[0, 0.04, 0]">
      <TresBoxGeometry :args="[0.64, 0.08, 0.64]" />
      <TresMeshStandardMaterial color="#b67840" :roughness="0.9" />
    </TresMesh>
    <!-- 站房主体 -->
    <TresMesh :position="[0, 0.23, 0]">
      <TresBoxGeometry :args="[0.42, 0.3, 0.42]" />
      <TresMeshStandardMaterial color="#fff0cd" :roughness="0.85" />
    </TresMesh>
    <!-- 四棱屋顶 -->
    <TresMesh :position="[0, 0.44, 0]" :rotation-y="Math.PI / 4">
      <TresConeGeometry :args="[0.38, 0.2, 4]" />
      <TresMeshStandardMaterial :color="roofColor" :roughness="0.8" :flat-shading="true" />
    </TresMesh>
    <!-- 门 -->
    <TresMesh :position="[0, 0.18, 0.215]">
      <TresBoxGeometry :args="[0.12, 0.17, 0.02]" />
      <TresMeshStandardMaterial color="#7a4a22" :roughness="0.9" />
    </TresMesh>
    <!-- 天线 -->
    <TresMesh :position="[0.13, 0.58, 0.13]">
      <TresCylinderGeometry :args="[0.008, 0.01, 0.3, 5]" />
      <TresMeshStandardMaterial color="#5b3518" :roughness="0.8" />
    </TresMesh>
    <!-- 等级指示灯（Lv2 变大金球，Lv3 发光） -->
    <TresMesh :position="[0.13, 0.75, 0.13]">
      <TresSphereGeometry :args="[level >= 2 ? 0.05 : 0.032, 8, 6]" />
      <TresMeshStandardMaterial
        :color="level >= 2 ? '#ffd23f' : '#e0553a'"
        :emissive="level >= 3 ? '#ffd23f' : '#000000'"
        :emissive-intensity="level >= 3 ? 0.6 : 0"
        :roughness="0.5"
      />
    </TresMesh>
  </TresGroup>
</template>
