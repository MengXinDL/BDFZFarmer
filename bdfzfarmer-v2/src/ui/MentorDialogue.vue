<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import mentorAvatar from '@/assets/mentor-avatar.svg'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()
const game = useGameStore()

const typed = ref('')
const typing = ref(false)
let timer: number | undefined

const hasAction = computed(() => {
  const s = ui.selected
  if (!s) return false
  const k = cellKey(s.x, s.y)
  return !!game.fields[k] || game.frontierSet.has(k)
})

function stopTimer() {
  if (timer !== undefined) {
    window.clearInterval(timer)
    timer = undefined
  }
}

function startTyping() {
  stopTimer()
  const cur = ui.current
  typed.value = ''
  typing.value = false
  if (!cur) return
  if (cur.choice) {
    typed.value = cur.text
    return
  }
  const full = cur.text
  let i = 0
  typing.value = true
  timer = window.setInterval(() => {
    i += 1
    typed.value = full.slice(0, i)
    if (i >= full.length) {
      stopTimer()
      typing.value = false
    }
  }, 22)
}

watch(
  () => ui.current?.serial,
  () => startTyping(),
  { immediate: true },
)

onBeforeUnmount(stopTimer)

function onBoxClick() {
  if (!ui.current) return
  if (typing.value) {
    stopTimer()
    typed.value = ui.current.text
    typing.value = false
    return
  }
  if (ui.current.choice) return
  ui.advanceDialogue()
}

function choose(label: string) {
  ui.chooseDialogueOption(label)
}
</script>

<template>
  <div
    v-if="ui.current && !ui.introOpen"
    class="dialogue-wrap"
    :class="{ choice: !!ui.current.choice, 'has-action': hasAction }"
  >
    <div class="dialogue farm-panel">
      <div class="portrait">
        <div class="avatar-ring">
          <img :src="mentorAvatar" alt="博导" class="avatar-img" draggable="false" />
        </div>
        <span class="portrait-badge"><AppIcon name="sprout" :size="15" /></span>
      </div>

      <div class="speech">
        <div class="name-row">
          <span class="name-pill">博导</span>
          <span class="name-sub">返聘博导 · 育种指导</span>
          <span v-if="ui.current.choice" class="choice-tag">请选择</span>
          <button class="farm-close dlg-close" type="button" aria-label="关闭对话" @click.stop="ui.closeDialogue()">
            <AppIcon name="close" :size="14" />
          </button>
        </div>

        <div class="bubble" :class="{ clickable: !ui.current.choice }" @click="onBoxClick">
          <div class="text">{{ typed }}<span v-if="typing" class="caret"></span></div>

          <div v-if="ui.current.choice && !typing" class="choices">
            <button
              v-for="opt in ui.current.choice.options"
              :key="opt.label"
              type="button"
              class="choice-btn farm-btn farm-btn--green"
              @click.stop="choose(opt.label)"
            >
              {{ opt.label }}
            </button>
          </div>
          <div v-else-if="!typing" class="continue-hint">点击继续 <span class="tri">▸</span></div>
        </div>
      </div>
    </div>
    <div v-if="!ui.current.choice" class="hint">轻点对话框继续</div>
  </div>
</template>

<style scoped>
.dialogue-wrap {
  position: fixed;
  left: 50%;
  bottom: calc(var(--safe-bottom) + 104px);
  transform: translateX(-50%);
  z-index: 26;
  width: min(680px, calc(100vw - 28px));
  font-family: var(--font-game);
}
.dialogue {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 11px 13px 12px 11px;
  border-radius: 24px;
}

/* 头像：插画图片 + 金边木框 */
.portrait {
  position: relative;
  flex: none;
  width: 66px;
  height: 66px;
  margin-top: 2px;
}
.avatar-ring {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  border: 3px solid var(--brown-700);
  background: linear-gradient(180deg, #d8f4ff, #9edfff);
  box-shadow:
    inset 0 0 0 3px #ffe071,
    0 3px 0 rgba(91, 53, 24, 0.55),
    0 5px 10px rgba(40, 30, 10, 0.2);
}
.avatar-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.portrait-badge {
  position: absolute;
  right: -4px;
  bottom: -4px;
  display: grid;
  place-items: center;
  width: 25px;
  height: 25px;
  border-radius: 50%;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff3a8, #ffcc48);
  box-shadow: 0 2px 0 rgba(122, 74, 34, 0.7);
}

.speech {
  flex: 1;
  min-width: 0;
}
.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
  min-height: 30px;
}
.name-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 12px;
  border-radius: 999px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff08f 0%, #ffc63d 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    0 2px 0 #a96a12;
  color: var(--brown-900);
  font-size: 13px;
  font-weight: 900;
  line-height: 1.3;
  white-space: nowrap;
}
.name-sub {
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.choice-tag {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--green-500);
  border: 1.5px solid var(--green-700);
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.5;
  white-space: nowrap;
}
.dlg-close {
  margin-left: auto;
  width: 40px;
  height: 40px;
  border-width: 2px;
  box-shadow: 0 2px 0 #b4834a;
}
.bubble {
  padding: 9px 12px 8px;
  border-radius: 16px;
  border: 2px solid var(--brown-300);
  background: #fffdf7;
  box-shadow: inset 0 2px 4px rgba(150, 110, 60, 0.08);
  cursor: default;
}
.bubble.clickable {
  cursor: pointer;
}
.bubble.clickable:hover {
  border-color: var(--gold-500);
}
.text {
  min-height: 23px;
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.65;
  color: var(--ink);
  word-break: break-word;
}
.caret {
  display: inline-block;
  width: 7px;
  height: 15px;
  margin-left: 2px;
  vertical-align: -2px;
  border-radius: 2px;
  background: var(--gold-500);
  animation: blink 0.75s steps(1) infinite;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
.continue-hint {
  margin-top: 3px;
  text-align: right;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-faint);
  line-height: 1.2;
}
.tri {
  color: var(--green-600);
  margin-left: 2px;
}
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 9px;
}
.choice-btn {
  flex: 1 1 210px;
  min-height: 44px;
  padding: 7px 14px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.35;
  white-space: normal;
  text-align: left;
  justify-content: flex-start;
}
.hint {
  margin-top: 4px;
  text-align: center;
  font-size: 10.5px;
  font-weight: 700;
  color: #5d4a2f;
  text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
}

.dialogue-wrap.has-action {
  bottom: calc(var(--safe-bottom) + max(104px, var(--action-h, 104px) + 12px));
}

@media (max-width: 860px), (max-height: 500px) {
  .dialogue-wrap {
    left: calc(var(--safe-left) + 6px);
    right: calc(var(--safe-right) + 6px);
    bottom: calc(var(--safe-bottom) + 12px);
    width: auto;
    transform: none;
  }
  .dialogue-wrap.has-action {
    bottom: calc(var(--safe-bottom) + max(142px, var(--action-h, 142px) + 12px));
  }
  .dialogue {
    gap: 8px;
    padding: 9px 10px 10px 9px;
    border-radius: 20px;
  }
  .portrait {
    width: 50px;
    height: 50px;
    margin-top: 4px;
  }
  .portrait-badge {
    width: 21px;
    height: 21px;
    right: -3px;
    bottom: -3px;
  }
  .portrait-badge :deep(.app-icon) {
    width: 12px;
    height: 12px;
  }
  .name-row {
    margin-bottom: 4px;
    min-height: 28px;
    gap: 5px;
  }
  .name-pill {
    padding: 1px 10px;
    font-size: 12px;
  }
  .name-sub {
    font-size: 10px;
  }
  .dlg-close {
    width: 40px;
    height: 40px;
  }
  .bubble {
    padding: 8px 10px 7px;
    border-radius: 14px;
  }
  .text {
    font-size: 13.5px;
    line-height: 1.6;
    min-height: 21px;
  }
  .choice-btn {
    flex-basis: 100%;
    min-height: 44px;
  }
  .continue-hint {
    display: none;
  }
  .hint {
    display: none;
  }
}

/* 手机横屏：对话条压成矮条，选中时抬到单行操作条上方，给浮岛留视野 */
@media (max-height: 520px) and (min-width: 640px) {
  .dialogue-wrap {
    left: 50%;
    right: auto;
    bottom: calc(var(--safe-bottom) + 10px);
    width: min(680px, calc(100vw - 24px));
    transform: translateX(-50%);
  }
  .dialogue-wrap.has-action {
    bottom: calc(var(--safe-bottom) + max(88px, var(--action-h, 88px) + 10px));
  }
  .dialogue {
    align-items: center;
    gap: 7px;
    padding: 6px 9px 7px 7px;
    border-radius: 18px;
  }
  .portrait {
    width: 34px;
    height: 34px;
    margin-top: 0;
  }
  .portrait-badge {
    display: none;
  }
  .name-row {
    min-height: 24px;
    margin-bottom: 2px;
    gap: 4px;
  }
  /* 横屏矮视口：非选择对话隐去名牌行，单行气泡尽量少挡浮岛 */
  .dialogue-wrap:not(.choice) .name-row {
    display: none;
  }
  .name-pill {
    padding: 0 8px;
    font-size: 11px;
  }
  .name-sub {
    display: none;
  }
  .dlg-close {
    width: 32px;
    height: 32px;
  }
  .bubble {
    padding: 4px 8px;
    border-radius: 12px;
  }
  .text {
    min-height: 18px;
    font-size: 12px;
    line-height: 1.5;
  }
  /* 2 选 1 时恢复常规尺寸，保证选项好点 */
  .dialogue-wrap.choice .dialogue {
    align-items: flex-start;
    padding: 8px 10px 9px;
  }
  .dialogue-wrap.choice .portrait {
    width: 44px;
    height: 44px;
    margin-top: 2px;
  }
  .dialogue-wrap.choice .name-row {
    min-height: 28px;
    margin-bottom: 4px;
  }
  .dialogue-wrap.choice .name-sub {
    display: inline;
    font-size: 10px;
  }
  .dialogue-wrap.choice .dlg-close {
    width: 36px;
    height: 36px;
  }
  .dialogue-wrap.choice .bubble {
    padding: 7px 9px;
    border-radius: 14px;
  }
  .dialogue-wrap.choice .text {
    font-size: 12.5px;
    line-height: 1.55;
  }
  .choice-btn {
    flex: 1 1 180px;
    min-height: 40px;
    padding: 5px 10px;
    font-size: 12px;
  }
}

/* 矮屏竖屏：对话条更紧凑，选中浮岛时中部仍能看到岛 */
@media (max-width: 860px) and (max-height: 640px) {
  .portrait {
    width: 42px;
    height: 42px;
    margin-top: 2px;
  }
  .name-sub {
    display: none;
  }
  .name-row {
    min-height: 26px;
    margin-bottom: 3px;
  }
  .bubble {
    padding: 6px 9px;
  }
  .text {
    font-size: 13px;
    line-height: 1.55;
  }
}
</style>
