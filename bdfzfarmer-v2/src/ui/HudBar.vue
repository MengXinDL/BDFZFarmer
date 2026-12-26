<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'
import { fmtAmount, fmtRate } from '@/game/config/format'

const game = useGameStore()
const ui = useUiStore()

const hasActiveTask = computed(() => game.tutorial.tasks.T1 === 'active')
const center = computed(() => game.currentCenter)
const freq = computed({
  get: () => game.settings.dialogueFrequency,
  set: (v: 'full' | 'lite' | 'off') => game.setDialogueFrequency(v),
})


function onAutoHarvestChange(e: Event) {
  game.setAutoHarvest((e.target as HTMLInputElement).checked)
}

function toggleTask() {
  ui.taskOpen = !ui.taskOpen
  ui.settingsOpen = false
  ui.seedLibraryOpen = false
}

function toggleBreed() {
  if (ui.seedLibraryOpen) ui.closeSeedLibrary()
  if (ui.breedHub || ui.breedPlantId) ui.closeBreed()
  else ui.openBreedHub()
}

function toggleSettings() {
  ui.settingsOpen = !ui.settingsOpen
  ui.taskOpen = false
  ui.seedLibraryOpen = false
}

function toggleLibrary() {
  if (ui.seedLibraryOpen) ui.closeSeedLibrary()
  else ui.openSeedLibrary()
}

function replayHint() {
  ui.replayMentorHint()
  ui.settingsOpen = false
}

function askReset() {
  ui.settingsOpen = false
  ui.ask({
    title: '把存档抹了？',
    text: '浮岛、经费、种子、引导进度全清，重新从门口开始。',
    confirmText: '重置存档',
    danger: true,
    onConfirm: () => {
      game.resetAll()
      ui.resetUi()
      ui.initPanels()
    },
  })
}
</script>

<template>
  <header class="hud">
    <div class="hud-inner">
      <div class="brand">
        <div class="brand-logo"><AppIcon name="sprout" :size="26" /></div>
        <div class="brand-text">
          <div class="brand-title">BDFZFarmer <span>2.0</span></div>
          <div class="brand-sub">
            浮空育种站 · {{ center.name }} ({{ center.x }},{{ center.y }})
          </div>
        </div>
      </div>

      <div class="resources" role="group" aria-label="资源">
        <div class="res res-money">
          <span class="res-ico"><AppIcon name="coin" :size="26" /></span>
          <span class="res-body">
            <em>经费</em>
            <b>
              ¥{{ fmtAmount(game.money) }}
              <i v-if="game.moneyPerSec >= 0.005" class="rate">+{{ fmtRate(game.moneyPerSec) }}</i>
            </b>
          </span>
        </div>
        <div class="res res-know">
          <span class="res-ico"><AppIcon name="book" :size="26" /></span>
          <span class="res-body">
            <em>知识</em>
            <b>
              {{ fmtAmount(game.knowledge) }}
              <i v-if="game.knowledgePerSec >= 0.001" class="rate">+{{ fmtRate(game.knowledgePerSec) }}</i>
            </b>
          </span>
        </div>
        <button
          class="res res-seed"
          :class="{ 'is-on': ui.seedLibraryOpen }"
          type="button"
          title="打开种子库：看看存货，卖点种子"
          aria-label="种子库"
          @click="toggleLibrary"
        >
          <span class="res-ico"><AppIcon name="seed" :size="26" /></span>
          <span class="res-body"><em>种子</em><b>×{{ game.totalSeeds }}</b></span>
        </button>
        <button
          class="res res-clock"
          type="button"
          :title="`点一下换倍速（眼下 ×${game.userSpeed}）`"
          aria-label="切换游戏倍速"
          @click="game.cycleSpeed()"
        >
          <span class="res-ico"><AppIcon name="clock" :size="26" /></span>
          <span class="res-body">
            <em>第 {{ game.gameDay }} 日</em>
            <b>×{{ game.userSpeed }}</b>
          </span>
        </button>
        <div v-if="game.fastForwardTickets > 0" class="res res-ticket">
          <span class="res-ico"><AppIcon name="ticket" :size="26" /></span>
          <span class="res-body"><em>快进券</em><b>×{{ game.fastForwardTickets }}</b></span>
        </div>
      </div>

      <div class="hud-actions">
        <button
          class="hud-btn"
          :class="{ 'is-on': ui.breedHub || !!ui.breedPlantId }"
          type="button"
          aria-label="育种"
          @click="toggleBreed"
        >
          <span class="hud-btn-ico"><AppIcon name="sprout" :size="24" /></span>
          <span class="hud-btn-label">育种</span>
        </button>
        <button
          class="hud-btn"
          :class="{ 'is-on': ui.taskOpen }"
          type="button"
          aria-label="任务"
          @click="toggleTask"
        >
          <span class="hud-btn-ico"><AppIcon name="task" :size="24" /></span>
          <span class="hud-btn-label">任务</span>
          <i v-if="hasActiveTask" class="dot"></i>
        </button>
        <button
          class="hud-btn"
          :class="{ 'is-on': ui.settingsOpen }"
          type="button"
          aria-label="设置"
          @click="toggleSettings"
        >
          <span class="hud-btn-ico"><AppIcon name="gear" :size="24" /></span>
          <span class="hud-btn-label">设置</span>
        </button>
      </div>
    </div>
  </header>

  <div v-if="ui.settingsOpen" class="backdrop" @click="ui.settingsOpen = false"></div>
  <section v-if="ui.settingsOpen" class="settings farm-panel" aria-label="设置">
    <div class="set-head">
      <div class="set-title"><AppIcon name="gear" :size="20" /> 设置</div>
      <button class="farm-close" type="button" aria-label="关闭设置" @click="ui.settingsOpen = false">
        <AppIcon name="close" :size="15" />
      </button>
    </div>

    <label class="set-row">
      <span>成熟自动收割</span>
      <input
        class="set-check"
        type="checkbox"
        :checked="game.settings.autoHarvest"
        aria-label="成熟自动收割"
        @change="onAutoHarvestChange"
      />
    </label>
    <p class="set-hint">关着（默认）：熟了留在田里，选中田按「收割」；打开：熟一株自动收一株，卖粮留种一并结清。</p>

    <label class="set-row">
      <span>博导话痨程度</span>
      <select v-model="freq">
        <option value="full">完整</option>
        <option value="lite">精简</option>
        <option value="off">关闭</option>
      </select>
    </label>
    <p class="set-hint">完整：博导句句不落；精简：只听开场和要紧的；关闭：把嘴闭上。</p>
    <p class="set-hint">点顶栏时钟切换 ×1 / ×2 / ×4 倍速。</p>

    <button class="farm-btn farm-btn--cream set-btn" type="button" @click="replayHint">
      重听博导提示
    </button>
    <button class="farm-btn farm-btn--danger set-btn" type="button" @click="askReset">
      重置存档
    </button>
  </section>
</template>

<style scoped>
.hud {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 30;
  padding: calc(var(--safe-top) + 12px) calc(var(--safe-right) + 16px) 0 calc(var(--safe-left) + 16px);
  pointer-events: none;
  font-family: var(--font-game);
}
.hud-inner {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  max-width: 1500px;
  margin: 0 auto;
}
.hud-inner > * {
  pointer-events: auto;
}

/* 木牌标题 */
.brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 6px 14px 6px 7px;
  border-radius: 18px;
  border: 3px solid var(--brown-700);
  background:
    repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.08) 0 2px, transparent 2px 22px),
    linear-gradient(180deg, #e5a660 0%, #cb8745 55%, #b97034 100%);
  box-shadow:
    inset 0 2px 0 rgba(255, 240, 205, 0.5),
    0 4px 0 var(--brown-800),
    0 10px 18px rgba(40, 50, 70, 0.2);
  color: #fffaf0;
}
.brand-logo {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 13px;
  border: 2px solid #8a5528;
  background: linear-gradient(180deg, #fff5b8, #ffd04c);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.7);
}
.brand-text {
  min-width: 0;
}
.brand-title {
  font-size: 16px;
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.2px;
  white-space: nowrap;
  text-shadow: 0 1px 0 rgba(80, 40, 10, 0.55);
}
.brand-title span {
  display: inline-block;
  margin-left: 2px;
  padding: 1px 6px;
  border-radius: 999px;
  background: linear-gradient(180deg, #fff0a0, #ffd04c);
  color: #6b3b10;
  font-size: 11px;
  font-weight: 900;
  vertical-align: 1px;
  text-shadow: none;
  box-shadow: inset 0 1px 0 #fff7cf;
}
.brand-sub {
  margin-top: 2px;
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
  opacity: 0.95;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 资源托盘 */
.resources {
  justify-self: center;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: 18px;
  border: 3px solid var(--brown-700);
  background: linear-gradient(180deg, #fffdf6 0%, #fff3d3 100%);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.9),
    0 4px 0 var(--brown-800),
    0 10px 18px rgba(40, 50, 70, 0.18);
}
.res {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 3px 10px 3px 6px;
  border-radius: 12px;
  border: 1.5px solid rgba(182, 120, 64, 0.35);
  background: #fff4cf;
}
.res-money {
  background: #fff2bf;
  border-color: #e8bd55;
}
.res-know {
  background: #e4f4ff;
  border-color: #8cc8f0;
}
.res-seed {
  background: #eafad6;
  border-color: #a4d678;
}
.res-ticket {
  background: #ffeadd;
  border-color: #f0aa7d;
}
.res-clock {
  appearance: none;
  background: #efe9ff;
  border-color: #b7a6ee;
  cursor: pointer;
  font-family: inherit;
  transition: filter 0.12s ease;
}
.res-clock:hover {
  filter: brightness(1.04);
}
.res-clock:active {
  transform: translateY(1px);
}
.slow-tag {
  color: #6a3fd0;
  font-weight: 900;
  white-space: nowrap;
}
.rate {
  font-style: normal;
  font-size: 10px;
  font-weight: 800;
  margin-left: 3px;
  color: var(--blue-600);
  letter-spacing: 0;
}
.res-ico {
  display: grid;
  place-items: center;
  flex: none;
}
.res-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.1;
}
.res-body em {
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
  color: var(--ink-soft);
  white-space: nowrap;
}
.res-body b {
  font-size: 15px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  white-space: nowrap;
}

/* 右上按钮 */
.hud-actions {
  display: flex;
  gap: 8px;
}
.hud-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 46px;
  padding: 0 14px 0 10px;
  border-radius: 16px;
  border: 2.5px solid var(--brown-700);
  background: linear-gradient(180deg, #fffdf6 0%, #ffedc0 100%);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.9),
    0 4px 0 #a96f35,
    0 8px 12px rgba(50, 35, 10, 0.18);
  color: var(--brown-800);
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 0.08s ease,
    box-shadow 0.08s ease,
    filter 0.12s ease;
}
.hud-btn:hover {
  filter: brightness(1.04);
}
.hud-btn:active {
  transform: translateY(2px);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.8),
    0 2px 0 #a96f35;
}
.hud-btn.is-on {
  background: linear-gradient(180deg, #fff1a8 0%, #ffd35a 100%);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.75),
    0 2px 0 #b0771a;
  transform: translateY(2px);
}
.hud-btn-ico {
  display: grid;
  place-items: center;
}
.dot {
  position: absolute;
  top: -4px;
  right: -4px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: linear-gradient(180deg, #ff8a5c, #ef4a2f);
  border: 2px solid #fff8e8;
  box-shadow: 0 2px 4px rgba(120, 30, 10, 0.35);
}

/* 设置面板 */
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 63;
}
.settings {
  position: fixed;
  top: calc(var(--safe-top) + 84px);
  right: calc(var(--safe-right) + 16px);
  z-index: 64;
  width: 292px;
  padding: 12px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-family: var(--font-game);
}
.set-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 2px dashed var(--brown-300);
}
.set-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 16px;
  font-weight: 900;
  color: var(--brown-800);
}
.set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}
.set-check {
  width: 22px;
  height: 22px;
  margin: 0;
  accent-color: #5f9b46;
  cursor: pointer;
}
.set-row select {
  min-height: 38px;
  padding: 0 10px;
  border-radius: 11px;
  border: 2px solid var(--brown-500);
  background: #fffdf6;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  box-shadow: inset 0 2px 3px rgba(120, 80, 40, 0.12);
  cursor: pointer;
}
.set-hint {
  margin: -2px 0 2px;
  padding: 7px 9px;
  border-radius: 10px;
  background: var(--gold-50);
  border: 1.5px dashed var(--gold-400);
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--ink-soft);
}
.set-btn {
  width: 100%;
}

@media (max-width: 860px), (max-height: 500px) {
  .hud {
    padding: calc(var(--safe-top) + 6px) calc(var(--safe-right) + 8px) 0 calc(var(--safe-left) + 8px);
  }
  .hud-inner {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'brand actions'
      'resources resources';
    gap: 6px;
  }
  .brand {
    grid-area: brand;
    justify-self: start;
    gap: 6px;
    padding: 4px 10px 4px 5px;
    border-width: 2.5px;
    border-radius: 15px;
    box-shadow:
      inset 0 2px 0 rgba(255, 240, 205, 0.5),
      0 3px 0 var(--brown-800);
  }
  .brand-logo {
    width: 34px;
    height: 34px;
    border-radius: 11px;
  }
  .brand-logo :deep(.app-icon) {
    width: 22px;
    height: 22px;
  }
  .brand-title {
    font-size: 14px;
  }
  .brand-title span {
    padding: 0 5px;
    font-size: 10px;
  }
  .brand-sub {
    font-size: 9px;
    margin-top: 1px;
  }
  .hud-actions {
    grid-area: actions;
    gap: 6px;
  }
  .hud-btn {
    gap: 4px;
    min-height: 44px;
    padding: 0 10px 0 7px;
    border-radius: 14px;
    font-size: 12px;
    box-shadow:
      inset 0 2px 0 rgba(255, 255, 255, 0.9),
      0 3px 0 #a96f35;
  }
  .hud-btn-ico :deep(.app-icon) {
    width: 21px;
    height: 21px;
  }
  .resources {
    grid-area: resources;
    justify-self: stretch;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 4px;
    padding: 4px;
    border-width: 2.5px;
    border-radius: 15px;
    box-shadow:
      inset 0 2px 0 rgba(255, 255, 255, 0.9),
      0 3px 0 var(--brown-800);
  }
  .res {
    gap: 4px;
    padding: 3px 5px;
    border-radius: 10px;
  }
  .res-ico :deep(.app-icon) {
    width: 23px;
    height: 23px;
  }
  .res-body em {
    font-size: 9px;
  }
  .res-body b {
    font-size: 13px;
  }
  .settings {
    top: auto;
    left: calc(var(--safe-left) + 8px);
    right: calc(var(--safe-right) + 8px);
    bottom: calc(var(--safe-bottom) + 8px);
    width: auto;
    max-height: 72dvh;
    overflow-y: auto;
    border-radius: 22px;
  }
}

/* 小屏三按钮（育种/任务/设置）：只留图标，避免挤压品牌区 */
@media (max-width: 399px) {
  .brand {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
  }
  .brand-text {
    min-width: 0;
    overflow: hidden;
  }
  .brand-title {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hud-btn {
    width: 44px;
    padding: 0;
    justify-content: center;
    gap: 0;
  }
  .hud-btn-label {
    display: none;
  }
}

@media (max-width: 350px) {
  .hud-btn {
    width: 44px;
    padding: 0;
    justify-content: center;
  }
  .hud-btn-label {
    display: none;
  }
  .brand {
    padding-right: 8px;
  }
  .brand-title {
    font-size: 13px;
  }
}

/* 手机横屏（高度很矮）：回到单行 HUD，给世界留出视野 */
@media (max-height: 520px) and (min-width: 640px) {
  .hud {
    padding: calc(var(--safe-top) + 6px) calc(var(--safe-right) + 10px) 0 calc(var(--safe-left) + 10px);
  }
  .hud-inner {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: none;
    gap: 8px;
  }
  .brand {
    grid-area: auto;
    gap: 6px;
    padding: 3px 10px 3px 4px;
    border-width: 2.5px;
    border-radius: 14px;
    box-shadow:
      inset 0 2px 0 rgba(255, 240, 205, 0.5),
      0 3px 0 var(--brown-800);
  }
  .brand-logo {
    width: 30px;
    height: 30px;
    border-radius: 10px;
  }
  .brand-logo :deep(.app-icon) {
    width: 20px;
    height: 20px;
  }
  .brand-title {
    font-size: 13px;
  }
  .brand-title span {
    padding: 0 5px;
    font-size: 9.5px;
  }
  .brand-sub {
    font-size: 8.5px;
    margin-top: 1px;
  }
  .resources {
    grid-area: auto;
    justify-self: center;
    display: flex;
    gap: 4px;
    padding: 3px 4px;
    border-width: 2.5px;
    border-radius: 14px;
    box-shadow:
      inset 0 2px 0 rgba(255, 255, 255, 0.9),
      0 3px 0 var(--brown-800);
  }
  .res {
    gap: 4px;
    padding: 2px 8px 2px 4px;
    border-radius: 10px;
  }
  .res-ico :deep(.app-icon) {
    width: 22px;
    height: 22px;
  }
  .res-body em {
    font-size: 9px;
  }
  .res-body b {
    font-size: 13px;
  }
  .hud-actions {
    grid-area: auto;
    gap: 6px;
  }
  .hud-btn {
    width: auto;
    min-height: 42px;
    padding: 0 10px 0 7px;
    gap: 4px;
    font-size: 12px;
    border-radius: 13px;
    box-shadow:
      inset 0 2px 0 rgba(255, 255, 255, 0.9),
      0 3px 0 #a96f35;
  }
  .hud-btn-ico :deep(.app-icon) {
    width: 20px;
    height: 20px;
  }
  .hud-btn-label {
    display: inline;
  }
  .settings {
    top: calc(var(--safe-top) + 58px);
    bottom: auto;
    left: auto;
    right: calc(var(--safe-right) + 10px);
    width: 280px;
    max-height: calc(100dvh - 66px);
  }
}
</style>
