<script setup lang="ts">
/**
 * 缩略视图聚合层（v0.20）：相机拉远（ui.zoom < AGGREGATE_ZOOM）时替代精确植株：
 * - 相连且种植相同物种集合的地块合成一个区域，沿外边界画一个框；
 * - 区域中心用图标标注作物类型，多种作物并排都标；
 * - 试验田同样参与聚合；实验室不单独框选，只在相邻试验田中间显示一个小标志。
 */
import { computed } from 'vue'
import { BoxGeometry, MeshStandardMaterial } from 'three'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { buildAggregates, type CropAggregate, type AggSegment } from '@/game/core/aggregate'
import { cropIconOf } from '@/game/config/cropIcons'
import { getCropIconTexture, getLabMarkTexture } from './canvasTex'

const game = useGameStore()
const ui = useUiStore()
const aggregates = computed<CropAggregate[]>(() => buildAggregates(game.$state))
/** 缩得越小/越远，图标略放大（保持可读），最多 1.5 倍 */
const iconScale = computed(() => Math.min(1.5, Math.max(1, 0.85 / Math.max(0.3, ui.zoom))))

const boxGeo = new BoxGeometry(1, 1, 1)
const shadowMat = new MeshStandardMaterial({ color: '#5b3a1a', roughness: 0.9 })
const frameMat = new MeshStandardMaterial({ color: '#fff6d5', roughness: 0.6, emissive: '#6b4a20', emissiveIntensity: 0.18 })

/** 边界线段 → 扁盒子的位置与缩放（底下一层深棕托边 + 上面奶白框线，浅色地块上也看得清） */
function segBoxes(s: AggSegment) {
  const horizontal = Math.abs(s.z2 - s.z1) < 1e-6
  const len = horizontal ? Math.abs(s.x2 - s.x1) : Math.abs(s.z2 - s.z1)
  const mx = (s.x1 + s.x2) / 2
  const mz = (s.z1 + s.z2) / 2
  const a = (extra: number, thickness: number, height: number) =>
    horizontal
      ? {
          pos: [mx, 0, mz] as [number, number, number],
          scale: [len + extra, height, thickness] as [number, number, number],
        }
      : {
          pos: [mx, 0, mz] as [number, number, number],
          scale: [thickness, height, len + extra] as [number, number, number],
        }
  return { shadow: a(0.14, 0.14, 0.02), frame: a(0.06, 0.065, 0.035) }
}

/** 屏幕水平方向在世界地面上的投影（yaw 45° 相机）：多种作物图标排成一行 */
const ROW_DIR = { x: Math.SQRT1_2, z: -Math.SQRT1_2 }
function iconSprites(agg: CropAggregate) {
  const n = agg.speciesIds.length
  const spacing = 0.98
  return agg.speciesIds.map((sid, i) => {
    const off = (i - (n - 1) / 2) * spacing
    const icon = cropIconOf(sid)
    return {
      key: sid,
      x: agg.cx + ROW_DIR.x * off,
      z: agg.cz + ROW_DIR.z * off,
      tex: getCropIconTexture(icon.label, icon.color),
    }
  })
}

const labTex = getLabMarkTexture()
</script>

<template>
  <TresGroup>
    <template v-for="agg in aggregates" :key="agg.key">
      <!-- 连通区域外框：深棕托边 + 奶白框线 -->
      <template v-for="(s, i) in agg.segments" :key="`seg-${agg.key}-${i}`">
        <TresMesh
          :geometry="boxGeo"
          :material="shadowMat"
          :position="[segBoxes(s).shadow.pos[0], 0.445, segBoxes(s).shadow.pos[2]]"
          :scale="segBoxes(s).shadow.scale"
        />
        <TresMesh
          :geometry="boxGeo"
          :material="frameMat"
          :position="[segBoxes(s).frame.pos[0], 0.47, segBoxes(s).frame.pos[2]]"
          :scale="segBoxes(s).frame.scale"
        />
      </template>

      <!-- 区域中心：作物类型图标（多种都标） -->
      <TresSprite
        v-for="ic in iconSprites(agg)"
        :key="`ico-${agg.key}-${ic.key}`"
        :position="[ic.x, 0.72, ic.z]"
        :scale="[1.02 * iconScale, 1.02 * iconScale, 1]"
        :render-order="24"
      >
        <TresSpriteMaterial :map="ic.tex" :transparent="true" :depth-test="false" :depth-write="false" />
      </TresSprite>

      <!-- 相邻有实验室的试验田：中间挂实验室小标志 -->
      <TresSprite
        v-for="(b, i) in agg.labBadges"
        :key="`lab-${agg.key}-${i}`"
        :position="[b.x, 0.8, b.z]"
        :scale="[0.64 * iconScale, 0.64 * iconScale, 1]"
        :render-order="26"
      >
        <TresSpriteMaterial :map="labTex" :transparent="true" :depth-test="false" :depth-write="false" />
      </TresSprite>
    </template>
  </TresGroup>
</template>
