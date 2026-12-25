<script setup lang="ts">
import { computed } from 'vue'
import { TresCanvas } from '@tresjs/core'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { LAND_INFOS } from '@/game/config/landInfo'
import type { ILandInfo } from '@/game/core/landTypes'
import { cellKey } from '@/game/core/state'
import IslandTile from './IslandTile.vue'
import GhostTile from './GhostTile.vue'
import CloudSea from './CloudSea.vue'
import CameraRig from './CameraRig.vue'
import MentorNpc from './MentorNpc.vue'
import GuideRing from './GuideRing.vue'
import CropMesh from './CropMesh.vue'
import TrialMesh from './TrialMesh.vue'
import TrialFocus from './TrialFocus.vue'
import LabMesh from './LabMesh.vue'
import AggregateLayer from './AggregateLayer.vue'
import { trialPlantOffset } from '@/game/core/breed'
import { AGGREGATE_ZOOM } from '@/game/core/aggregate'
import { FIELD_SLOT_LAYOUT, fieldHasPlants, fieldSlotIds } from '@/game/core/plants'

const game = useGameStore()
const ui = useUiStore()

function isSelected(x: number, y: number): boolean {
  return ui.selected?.x === x && ui.selected?.y === y
}
function isHovered(x: number, y: number): boolean {
  return ui.hovered?.x === x && ui.hovered?.y === y
}

const guideBuyStep = computed(
  () => game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'buy-neighbor',
)
const guideOriginStep = computed(
  () => game.tutorial.mode === 'guided' && game.tutorial.guideStep === 'select-origin',
)
const npcHasHint = computed(
  () => game.tutorial.mode === 'guided' || game.tutorial.tasks.T1 === 'active',
)

function colorOf(landType: number): number {
  return (LAND_INFOS as Record<number, ILandInfo>)[landType]?.color ?? 0xffffff
}
function slotAt(slot: number) {
  return FIELD_SLOT_LAYOUT[slot] ?? { ox: 0, oz: 0, scale: 0.5 }
}

/** 缩略聚合模式：镜头拉远时不画精确植株，改为同作物相连地块的框 + 图标 */
const aggregateMode = computed(() => ui.zoom < AGGREGATE_ZOOM)

/** 试验田近景时收起可买虚影与价签，画面只留这块田 */
const trialFocusHidden = computed(() => !!ui.trialScene)

const ownedSelected = computed(() => {
  const s = ui.selected
  return s && !!game.fields[cellKey(s.x, s.y)]
})
</script>

<template>
  <div class="game-canvas">
    <TresCanvas clear-color="#9adcff">
      <!-- 相机由 CameraRig 每帧驱动（对角 45° 俯视） -->
      <CameraRig />

      <TresHemisphereLight :args="[0xfff6dc, 0x7fb5de, 0.9]" />
      <TresAmbientLight :intensity="0.5" />
      <TresDirectionalLight :position="[9, 19, 10]" :intensity="1.55" color="#fff0cc" />

      <CloudSea />

      <IslandTile
        v-for="f in game.ownedFields"
        :key="`tile-${f.x},${f.y}`"
        :field="f"
        :color="colorOf(f.landType)"
        :selected="isSelected(f.x, f.y)"
        :hovered="isHovered(f.x, f.y) && !ownedSelected"
      />

      <!-- M2：作物与建筑 -->
      <template v-for="f in game.ownedFields" :key="`obj-${f.x},${f.y}`">
        <!-- 普通农田：4×4 共 16 个单元位，一粒种子长 1 单元（满格 16 万株≈一亩；空位不渲染，越多越密） -->
        <template v-if="f.use === 'crop' && fieldHasPlants(f)">
          <template v-for="(pid, slot) in fieldSlotIds(f)" :key="`crop-${f.x},${f.y}-${slot}`">
            <CropMesh
              v-if="!aggregateMode && pid && game.plants[pid]"
              :plant="game.plants[pid]!"
              :x="f.x"
              :y="f.y"
              :ox="slotAt(slot).ox"
              :oz="slotAt(slot).oz"
              :scale="slotAt(slot).scale"
            />
          </template>
        </template>
        <TrialMesh v-else-if="f.use === 'trial' && f.trial" :x="f.x" :y="f.y" :plots="f.trial.plots" />
        <LabMesh v-else-if="f.use === 'lab'" :x="f.x" :y="f.y" :level="f.lab?.level ?? 1" />
      </template>

      <!-- M3：试验田小区作物 -->
      <template v-for="f in game.ownedFields" :key="`trial-crops-${f.x},${f.y}`">
        <template v-if="f.use === 'trial' && f.trial">
          <template v-for="p in f.trial.plots" :key="`plot-${f.x},${f.y}-${p.index}`">
            <template v-for="(pid, slot) in p.plantIds" :key="pid">
              <CropMesh
                v-if="!aggregateMode && game.plants[pid]"
                :plant="game.plants[pid]!"
                :x="f.x"
                :y="f.y"
                :ox="trialPlantOffset(p.index, f.trial.plots.length, slot).ox"
                :oz="trialPlantOffset(p.index, f.trial.plots.length, slot).oz"
                :scale="0.56"
              />
            </template>
          </template>
        </template>
      </template>

      <!-- 缩略视图：相连且同作物的地块 → 一个框 + 作物类型图标（试验田同样处理；实验室挂在试验田中间） -->
      <AggregateLayer v-if="aggregateMode" />

      <!-- 试验田近景：小区上的母本 / 父本 / 悬停描框 -->
      <TrialFocus />

      <GhostTile
        v-for="c in trialFocusHidden ? [] : game.frontierInfos"
        :key="`ghost-${c.x},${c.y}`"
        :cell="c"
        :hovered="isHovered(c.x, c.y)"
        :selected="isSelected(c.x, c.y)"
        :highlight="guideBuyStep"
      />

      <GuideRing v-if="guideOriginStep" :x="0" :y="0" />

      <MentorNpc :has-hint="npcHasHint" />
    </TresCanvas>
  </div>
</template>

<style scoped>
.game-canvas {
  position: fixed;
  inset: 0;
  background: linear-gradient(180deg, #6cc9ff 0%, #a9e2ff 45%, #dff4ff 100%);
  touch-action: none;
}
</style>
