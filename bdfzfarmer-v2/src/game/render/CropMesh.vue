<script setup lang="ts">
import { computed } from 'vue'
import type { PlantState } from '@/game/core/types'

const props = defineProps<{
  plant: PlantState
  x: number
  y: number
  /** 试验田内的额外位置偏移（世界单位） */
  ox?: number
  oz?: number
  /** 试验田里的小株缩放 */
  scale?: number
}>()

function parseHex(hex: string): [number, number, number] {
  const s = hex.replace('#', '')
  const full = s.length === 3 ? s.split('').map((c) => c + c).join('') : s
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a)
  const [br, bg, bb] = parseHex(b)
  const k = Math.min(1, Math.max(0, t))
  const ch = (x: number, y: number) =>
    Math.round(x + (y - x) * k)
      .toString(16)
      .padStart(2, '0')
  return `#${ch(ar, br)}${ch(ag, bg)}${ch(ab, bb)}`
}

const px = computed(() => props.x * 2 + (props.ox ?? 0))
const pz = computed(() => props.y * 2 + (props.oz ?? 0))
const ph = computed(() => props.plant.phenotype)
const growth = computed(() => props.plant.growth)

/** 阶段大小（苗期小 → 成熟满） */
const stageScale = computed(() => {
  const g = growth.value
  if (g < 0.25) return 0.3 + g * 1.2
  if (g < 0.75) return 0.6 + ((g - 0.25) / 0.5) * 0.3
  return 0.9 + ((g - 0.75) / 0.25) * 0.12
})

/** 表型株高（heightScale 已含个体 heightBias，同批各株有高矮差）；基准放大到岛屿上足够醒目 */
const totalScale = computed(
  () => 1.1 * (ph.value?.appearance.heightScale ?? 1) * stageScale.value * (props.scale ?? 1),
)

/** 叶片颜色：健康翠绿 → 虫害枯黄 → 病害褐斑 */
const leafColor = computed(() => {
  const a = ph.value?.appearance
  if (!a) return '#4f9c2f'
  const pest = Math.min(1, (1 - a.leafHealth) * 0.95)
  const les = Math.min(1, a.leafLesions * 0.9)
  let c = mixHex('#4f9c2f', '#b3a149', pest)
  c = mixHex(c, '#7a4a22', les)
  return c
})
const stemColor = computed(() => mixHex(leafColor.value, '#4a6b23', 0.35))
const grainColor = computed(() => ph.value?.appearance.grainColorHex ?? '#e8d89a')
const showHead = computed(() => growth.value >= 0.62)
const showAwn = computed(() => showHead.value && !!ph.value?.appearance.awn)
const headScaleY = computed(() => 1.6 + growth.value * 1.0)
const lesions = computed(() => ph.value?.appearance.leafLesions ?? 0)
</script>

<template>
  <TresGroup :position="[px, 0.4, pz]">
    <TresGroup :scale="[totalScale, totalScale, totalScale]">
      <!-- 茎 -->
      <TresMesh :position="[0, 0.21, 0]">
        <TresCylinderGeometry :args="[0.014, 0.024, 0.42, 6]" />
        <TresMeshStandardMaterial :color="stemColor" :roughness="0.85" />
      </TresMesh>
      <!-- 叶 ×3（压扁的椭球） -->
      <TresMesh :position="[0.13, 0.15, 0]" :rotation-z="0.5" :scale="[1.9, 0.26, 0.75]">
        <TresSphereGeometry :args="[0.085, 7, 4]" />
        <TresMeshStandardMaterial :color="leafColor" :roughness="0.8" />
      </TresMesh>
      <TresMesh :position="[-0.12, 0.22, 0.04]" :rotation-z="-0.55" :rotation-y="0.5" :scale="[1.8, 0.24, 0.7]">
        <TresSphereGeometry :args="[0.08, 7, 4]" />
        <TresMeshStandardMaterial :color="leafColor" :roughness="0.8" />
      </TresMesh>
      <TresMesh :position="[0.02, 0.3, -0.1]" :rotation-x="0.5" :scale="[1.4, 0.22, 0.65]">
        <TresSphereGeometry :args="[0.075, 7, 4]" />
        <TresMeshStandardMaterial :color="leafColor" :roughness="0.8" />
      </TresMesh>

      <!-- 病斑（病害损伤明显时贴在叶面） -->
      <template v-if="lesions > 0.08">
        <TresMesh :position="[0.16, 0.165, 0.02]" :scale="[0.5, 0.6, 0.5]">
          <TresSphereGeometry :args="[0.03, 5, 4]" />
          <TresMeshStandardMaterial color="#6b3a1a" :roughness="1" />
        </TresMesh>
        <TresMesh :position="[-0.14, 0.23, 0.06]" :scale="[0.5, 0.5, 0.5]">
          <TresSphereGeometry :args="[0.028, 5, 4]" />
          <TresMeshStandardMaterial color="#6b3a1a" :roughness="1" />
        </TresMesh>
      </template>

      <!-- 穗（抽穗后出现，粒色随表型） -->
      <template v-if="showHead">
        <TresMesh :position="[0, 0.47, 0]" :scale="[1, headScaleY, 1]">
          <TresSphereGeometry :args="[0.058, 7, 5]" />
          <TresMeshStandardMaterial :color="grainColor" :roughness="0.7" />
        </TresMesh>
        <!-- 芒 -->
        <template v-if="showAwn">
          <TresMesh :position="[0.02, 0.64, 0]" :rotation-z="-0.2">
            <TresCylinderGeometry :args="[0.004, 0.006, 0.16, 4]" />
            <TresMeshStandardMaterial color="#d9c47c" :roughness="0.8" />
          </TresMesh>
          <TresMesh :position="[-0.015, 0.65, 0.01]" :rotation-z="0.25">
            <TresCylinderGeometry :args="[0.004, 0.006, 0.16, 4]" />
            <TresMeshStandardMaterial color="#d9c47c" :roughness="0.8" />
          </TresMesh>
          <TresMesh :position="[0.01, 0.64, -0.02]" :rotation-x="0.3">
            <TresCylinderGeometry :args="[0.004, 0.006, 0.15, 4]" />
            <TresMeshStandardMaterial color="#d9c47c" :roughness="0.8" />
          </TresMesh>
        </template>
      </template>
    </TresGroup>
  </TresGroup>
</template>
