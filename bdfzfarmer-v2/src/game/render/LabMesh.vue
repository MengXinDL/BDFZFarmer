<script setup lang="ts">
import { computed } from 'vue'

/**
 * 实验室建筑（占 1 格浮岛，v0.21 / M4）：
 * 温室感玻璃小楼 + 内部培养架灯管（等级越高越亮、设备越多；Lv2 加倍槽小罐）。
 */
const props = defineProps<{
  x: number
  y: number
  level: number
}>()

const px = computed(() => props.x * 2)
const pz = computed(() => props.y * 2)
const lampRows = computed(() => (props.level >= 2 ? [0.11, 0.21, 0.31] : [0.14, 0.26]))
const lampGlow = computed(() => (props.level >= 3 ? 1.1 : props.level >= 2 ? 0.85 : 0.55))
const lampColor = computed(() => (props.level >= 2 ? '#b4ff8a' : '#d6ffb0'))
const beaconColor = computed(() => (props.level >= 3 ? '#ffd23f' : props.level >= 2 ? '#ffcf4a' : '#6fe06a'))
</script>

<template>
  <TresGroup :position="[px, 0.4, pz]">
    <!-- 木地基 -->
    <TresMesh :position="[0, 0.035, 0]">
      <TresBoxGeometry :args="[0.72, 0.07, 0.72]" />
      <TresMeshStandardMaterial color="#b67840" :roughness="0.9" />
    </TresMesh>

    <!-- 玻璃主体 -->
    <TresMesh :position="[0, 0.2, 0]">
      <TresBoxGeometry :args="[0.56, 0.3, 0.56]" />
      <TresMeshStandardMaterial
        color="#d8f3ff"
        :transparent="true"
        :opacity="0.4"
        :roughness="0.12"
        :metalness="0.08"
      />
    </TresMesh>

    <!-- 四角白柱 -->
    <TresMesh v-for="(c, i) in [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]" :key="`col-${i}`" :position="[c[0]!, 0.2, c[1]!]">
      <TresBoxGeometry :args="[0.03, 0.32, 0.03]" />
      <TresMeshStandardMaterial color="#fff8e6" :roughness="0.8" />
    </TresMesh>

    <!-- 顶板 -->
    <TresMesh :position="[0, 0.375, 0]">
      <TresBoxGeometry :args="[0.64, 0.05, 0.64]" />
      <TresMeshStandardMaterial color="#fff4da" :roughness="0.8" />
    </TresMesh>

    <!-- 屋顶通风/水箱 -->
    <TresMesh :position="[0.15, 0.445, 0.12]">
      <TresBoxGeometry :args="[0.2, 0.09, 0.2]" />
      <TresMeshStandardMaterial color="#cfe9ff" :roughness="0.5" />
    </TresMesh>

    <!-- 培养架灯管（透出玻璃的灯光；等级越高行数越多、越亮） -->
    <TresMesh v-for="(y, i) in lampRows" :key="`lamp-${i}`" :position="[0, y, i % 2 === 0 ? -0.1 : 0.1]">
      <TresBoxGeometry :args="[0.36, 0.022, 0.035]" />
      <TresMeshStandardMaterial
        :color="lampColor"
        :emissive="lampColor"
        :emissive-intensity="lampGlow"
        :roughness="0.4"
      />
    </TresMesh>

    <!-- 玻璃门 -->
    <TresMesh :position="[0, 0.18, 0.285]">
      <TresBoxGeometry :args="[0.13, 0.19, 0.02]" />
      <TresMeshStandardMaterial color="#6d8fd8" :roughness="0.25" :metalness="0.1" />
    </TresMesh>

    <!-- Lv2：秋水仙素加倍槽（门前小罐） -->
    <TresGroup v-if="level >= 2" :position="[-0.2, 0.08, 0.36]">
      <TresMesh :position="[0, 0.02, 0]">
        <TresCylinderGeometry :args="[0.085, 0.095, 0.05, 10]" />
        <TresMeshStandardMaterial color="#6b4a8a" :roughness="0.8" />
      </TresMesh>
      <TresMesh :position="[0, 0.11, 0]">
        <TresCylinderGeometry :args="[0.055, 0.062, 0.14, 10]" />
        <TresMeshStandardMaterial color="#b28cf0" :emissive="'#6a3fd0'" :emissive-intensity="0.25" :roughness="0.35" />
      </TresMesh>
    </TresGroup>

    <!-- 等级指示灯 -->
    <TresMesh :position="[0.24, 0.46, -0.24]">
      <TresSphereGeometry :args="[level >= 2 ? 0.052 : 0.038, 8, 6]" />
      <TresMeshStandardMaterial
        :color="beaconColor"
        :emissive="beaconColor"
        :emissive-intensity="level >= 2 ? 0.7 : 0.35"
        :roughness="0.4"
      />
    </TresMesh>
  </TresGroup>
</template>
