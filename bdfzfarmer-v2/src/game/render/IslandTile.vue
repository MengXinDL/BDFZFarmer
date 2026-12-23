<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { FieldState } from '@/game/core/state'
import { useUiStore } from '@/stores/ui'
import { getFrameTexture } from './canvasTex'
import { tileGeoSet, tileRadiusStep, tileSimpleGeometry } from './tileGeo'

const props = defineProps<{
  field: FieldState
  color: number
  selected: boolean
  hovered: boolean
}>()

const ui = useUiStore()

/**
 * 缩到较小时停掉逐格上下漂浮（省掉每格一帧的位移计算），
 * 再缩小时切到精简几何（只留主体板，省掉土边与碎石）。
 * 圆角本身随 zoom 逐档收小（见 tileGeo.ts），不会突然从圆角变方角。
 */
const ZOOM_NO_FLOAT = 0.8
const ZOOM_SIMPLE = 0.68

/** 0 = 完整造型 + 漂浮；1 = 完整造型、不漂浮；2 = 精简板 */
const lod = computed(() => (ui.zoom < ZOOM_SIMPLE ? 2 : ui.zoom < ZOOM_NO_FLOAT ? 1 : 0))
/** 圆角档位（所有地块共享缓存的几何） */
const geos = computed(() => tileGeoSet(tileRadiusStep(ui.zoom)))
/** 精简档用的共享纯方块（12 三角面，省算力） */
const simpleGeo = tileSimpleGeometry()

const group = ref<any>(null)
const x = computed(() => props.field.x * 2)
const z = computed(() => props.field.y * 2)
const phase = computed(() => props.field.x * 0.7 + props.field.y * 1.3)

const frameMap = computed(() => getFrameTexture(props.selected ? '#ffb21a' : '#ffffff'))
const overlayOpacity = computed(() => (props.selected ? 0.95 : props.hovered ? 0.62 : 0))

// ---------- 边缘碎石：按格坐标确定性随机，只挂在朝向相机的两条边（+x / +z） ----------
function hash01(x: number, y: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const PEBBLE_COLORS = ['#a06c48', '#96633f', '#b07a52', '#8a5e3c']

interface Pebble {
  x: number
  y: number
  z: number
  r: number
  color: string
  rx: number
  ry: number
  rz: number
}

const pebbles = computed<Pebble[]>(() => {
  const gx = props.field.x
  const gy = props.field.y
  const out: Pebble[] = []
  for (let edge = 0; edge < 2; edge++) {
    // 每边随机 1~2 颗，数量/位置/大小/颜色/朝向都随格坐标变化
    const count = 1 + Math.floor(hash01(gx, gy, edge * 97 + 3) * 2)
    for (let k = 0; k < count; k++) {
      const salt = edge * 100 + k * 10
      const along = (hash01(gx, gy, salt + 1) * 2 - 1) * 0.46
      // 碎石飘到岛缘外侧、斜下方，才有悬浮感（不再贴着岛肚皮）
      const outDist = 1.0 + hash01(gx, gy, salt + 2) * 0.22
      const yy = -0.52 - hash01(gx, gy, salt + 3) * 0.38
      const rr = 0.05 + hash01(gx, gy, salt + 4) * 0.075
      const color = PEBBLE_COLORS[Math.floor(hash01(gx, gy, salt + 5) * PEBBLE_COLORS.length)]!
      const rx = hash01(gx, gy, salt + 6) * Math.PI
      const ry = hash01(gx, gy, salt + 7) * Math.PI
      const rz = hash01(gx, gy, salt + 8) * Math.PI
      // edge 0 → +x 边（沿 z 排开）；edge 1 → +z 边（沿 x 排开）
      if (edge === 0) out.push({ x: outDist, y: yy, z: along, r: rr, color, rx, ry, rz })
      else out.push({ x: along, y: yy, z: outDist, r: rr, color, rx, ry, rz })
    }
  }
  return out
})

let raf = 0

function stopSway() {
  if (raf) {
    cancelAnimationFrame(raf)
    raf = 0
  }
}

function resetPose() {
  const g = group.value
  if (!g) return
  g.position.y = 0
  g.scale.setScalar(1)
}

function runSway() {
  stopSway()
  const g = group.value
  if (!g) return
  // 缩小后不再跑逐帧动画
  if (lod.value >= 1) {
    resetPose()
    return
  }
  // 刚买下的岛：从下方“啪”地弹起（弹簧过冲 + 缩放回弹）
  const storedElapsed = props.field.unlockedAt ? Math.max(0, (Date.now() - props.field.unlockedAt) / 1000) : 99
  const startedPerf = performance.now()
  const tick = () => {
    if (!group.value) {
      raf = 0
      return
    }
    const t = storedElapsed + (performance.now() - startedPerf) / 1000
    let yOff = 0
    let scale = 1
    if (t < 1.25) {
      yOff = -2.4 * Math.exp(-5.2 * t) * Math.cos(8.5 * t)
      const p = Math.min(1, t / 0.55)
      const c1 = 1.70158
      const c3 = c1 + 1
      scale = p >= 1 ? 1 : 0.55 + 0.45 * (1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2))
    } else {
      // 落位后轻微漂浮（Levioso 感，逐岛相位错开）
      yOff = Math.sin(t * 1.1 + phase.value) * 0.035
    }
    group.value.position.y = yOff
    group.value.scale.setScalar(scale)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}

onMounted(runSway)
watch(lod, runSway)
onBeforeUnmount(stopSway)
</script>

<template>
  <TresGroup ref="group" :position="[x, 0, z]">
    <!-- 圆润大陆主体（共享圆角几何，顶面高度恒为 0.4）；精简档换共享纯方块 -->
    <TresMesh :geometry="lod === 2 ? simpleGeo : geos.main" :position="[0, 0.02, 0]">
      <TresMeshStandardMaterial :color="color" :roughness="0.9" />
    </TresMesh>

    <!-- 完整造型：下缘土色圆边 + 仅朝相机两侧边缘的随机小碎石 -->
    <template v-if="lod < 2">
      <TresMesh :geometry="geos.belly" :position="[0, -0.3, 0]">
        <TresMeshStandardMaterial color="#bd7f50" :roughness="0.95" />
      </TresMesh>
      <TresMesh
        v-for="(p, i) in pebbles"
        :key="i"
        :position="[p.x, p.y, p.z]"
        :rotation="[p.rx, p.ry, p.rz]"
      >
        <TresDodecahedronGeometry :args="[p.r, 0]" />
        <TresMeshStandardMaterial :color="p.color" :roughness="1" :flat-shading="true" />
      </TresMesh>
    </template>

    <!-- 选中（金框）/ 悬停（白框）描边：只在可见时才创建，省掉大量透明绘制 -->
    <TresMesh
      v-if="overlayOpacity > 0"
      :rotation-x="-Math.PI / 2"
      :position="[0, 0.403, 0]"
      :render-order="2"
    >
      <TresPlaneGeometry :args="[2.02, 2.02]" />
      <TresMeshBasicMaterial
        :map="frameMap"
        :transparent="true"
        :opacity="overlayOpacity"
        :depth-write="false"
      />
    </TresMesh>
  </TresGroup>
</template>
