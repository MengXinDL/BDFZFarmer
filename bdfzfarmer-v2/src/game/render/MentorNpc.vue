<script setup lang="ts">
import { computed } from 'vue'
import { getBadgeTexture } from './canvasTex'

const props = defineProps<{ hasHint: boolean }>()

const badgeMap = computed(() => getBadgeTexture(props.hasHint ? '!' : '…', props.hasHint ? '#ffd45a' : '#e6eef8', '#4a3600'))
</script>

<template>
  <!-- 站在主岛 (0,0) 靠右一角（对角视角下略偏右，不挡住岛心）：草帽 + 白大褂 + 眼镜的博导低模小人 -->
  <TresGroup :position="[0.66, 0.405, -0.35]" :scale="0.92">
    <TresMesh :rotation-x="-Math.PI / 2" :position="[0, 0.01, 0]">
      <TresCircleGeometry :args="[0.26, 20]" />
      <TresMeshBasicMaterial color="#2f4058" :transparent="true" :opacity="0.18" :depth-write="false" />
    </TresMesh>
    <!-- 腿 -->
    <TresMesh :position="[-0.075, 0.12, 0]">
      <TresCylinderGeometry :args="[0.06, 0.07, 0.24, 8]" />
      <TresMeshStandardMaterial color="#3e4c63" :roughness="0.9" />
    </TresMesh>
    <TresMesh :position="[0.075, 0.12, 0]">
      <TresCylinderGeometry :args="[0.06, 0.07, 0.24, 8]" />
      <TresMeshStandardMaterial color="#3e4c63" :roughness="0.9" />
    </TresMesh>
    <!-- 白大褂 -->
    <TresMesh :position="[0, 0.47, 0]">
      <TresCylinderGeometry :args="[0.14, 0.21, 0.46, 12]" />
      <TresMeshStandardMaterial color="#f7f9fc" :roughness="0.85" />
    </TresMesh>
    <!-- 手臂 -->
    <TresMesh :position="[-0.2, 0.5, 0]" :rotation-z="0.22">
      <TresCylinderGeometry :args="[0.05, 0.055, 0.4, 8]" />
      <TresMeshStandardMaterial color="#f7f9fc" :roughness="0.85" />
    </TresMesh>
    <TresMesh :position="[0.2, 0.5, 0]" :rotation-z="-0.22">
      <TresCylinderGeometry :args="[0.05, 0.055, 0.4, 8]" />
      <TresMeshStandardMaterial color="#f7f9fc" :roughness="0.85" />
    </TresMesh>
    <!-- 头 -->
    <TresMesh :position="[0, 0.82, 0]">
      <TresSphereGeometry :args="[0.155, 18, 14]" />
      <TresMeshStandardMaterial color="#f0c7a0" :roughness="0.8" />
    </TresMesh>
    <!-- 草帽 -->
    <TresMesh :position="[0, 0.94, 0]">
      <TresCylinderGeometry :args="[0.3, 0.32, 0.035, 18]" />
      <TresMeshStandardMaterial color="#d9b36a" :roughness="0.95" />
    </TresMesh>
    <TresMesh :position="[0, 1.06, 0]">
      <TresConeGeometry :args="[0.18, 0.22, 14]" />
      <TresMeshStandardMaterial color="#d9b36a" :roughness="0.95" />
    </TresMesh>
    <!-- 头顶提示徽章 -->
    <TresSprite :position="[0, 1.5, 0]" :scale="[0.52, 0.52, 1]" :render-order="30">
      <TresSpriteMaterial :map="badgeMap" :transparent="true" :depth-test="false" :depth-write="false" />
    </TresSprite>
  </TresGroup>
</template>
