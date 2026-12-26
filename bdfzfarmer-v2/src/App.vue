<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import GameCanvas from '@/game/render/GameCanvas.vue'
import HudBar from '@/ui/HudBar.vue'
import GuideBar from '@/ui/GuideBar.vue'
import ActionBar from '@/ui/ActionBar.vue'
import MentorDialogue from '@/ui/MentorDialogue.vue'
import IntroOverlay from '@/ui/IntroOverlay.vue'
import TaskPanel from '@/ui/TaskPanel.vue'
import ConfirmDialog from '@/ui/ConfirmDialog.vue'
import PlantCard from '@/ui/PlantCard.vue'
import SeedPicker from '@/ui/SeedPicker.vue'
import BreedingPanel from '@/ui/BreedingPanel.vue'
import TrialPanel from '@/ui/TrialPanel.vue'
import TrialScene from '@/ui/TrialScene.vue'
import LabScene from '@/ui/LabScene.vue'
import SeedLibrary from '@/ui/SeedLibrary.vue'
import Toasts from '@/ui/Toasts.vue'

const game = useGameStore()
const ui = useUiStore()

function onKeydown(e: KeyboardEvent) {
  // 输入框内不处理 Esc 之外的快捷键
  const target = e.target as HTMLElement | null
  const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
  if (e.key === 'Escape') {
    if (ui.confirm) {
      ui.closeConfirm()
      return
    }
    if (ui.introOpen) return
    if (ui.seedPicker) {
      ui.closeSeedPicker()
      return
    }
    if (ui.breedPlantId || ui.breedHub) {
      ui.closeBreed()
      return
    }
    if (ui.labTransfer) {
      ui.cancelLabTransfer()
      return
    }
    if (ui.labScene && ui.labStation) {
      if (ui.labCultureId) ui.closeLabCulture()
      else ui.closeLabStation()
      return
    }
    if (ui.labScene) {
      ui.closeLabScene()
      return
    }
    if (ui.trialScene) {
      ui.closeTrialScene()
      return
    }
    if (ui.trialPanel) {
      ui.closeTrialPanel()
      return
    }
    if (ui.plantCardId) {
      ui.closePlantCard()
      return
    }
    if (ui.taskOpen || ui.settingsOpen || ui.seedLibraryOpen) {
      ui.taskOpen = false
      ui.settingsOpen = false
      ui.seedLibraryOpen = false
      return
    }
    ui.clearSelection()
    return
  }
  if (typing) return
}

function onBeforeUnload() {
  game.persist()
}

let autosave = 0
let ticker = 0

onMounted(() => {
  ui.initPanels()
  game.settleOffline()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
  autosave = window.setInterval(() => game.persist(), 10_000)
  ticker = window.setInterval(() => game.tick(), 250)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.clearInterval(autosave)
  window.clearInterval(ticker)
})
</script>

<template>
  <div class="app-root">
    <GameCanvas />
    <HudBar />
    <GuideBar />
    <ActionBar v-if="!ui.trialScene" />
    <PlantCard />
    <BreedingPanel />
    <TrialPanel />
    <TrialScene />
    <LabScene />
    <SeedPicker />
    <SeedLibrary />
    <MentorDialogue />
    <Toasts />
    <TaskPanel />
    <IntroOverlay v-if="ui.introOpen" />
    <ConfirmDialog />
  </div>
</template>

<style scoped>
.app-root {
  position: fixed;
  inset: 0;
  overflow: hidden;
  font-family: var(--font-game);
  color: var(--ink);
}
</style>
