<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()
const game = useGameStore()

/** 引导条可见时，移动端飘字要排在引导条下方，避免叠在引导文字上 */
const guideVisible = computed(() => game.tutorial.mode === 'guided' && game.tutorial.introDone)
</script>

<template>
  <div class="toasts" :class="{ 'under-guide': guideVisible, 'trial-focus': !!ui.trialScene }">
    <transition-group name="toast">
      <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.tone">
        <span class="toast-ico">
          <AppIcon :name="t.tone === 'success' ? 'check' : t.tone === 'warn' ? 'help' : 'sprout'" :size="19" />
        </span>
        <span class="toast-text">{{ t.text }}</span>
      </div>
    </transition-group>
  </div>
</template>

<style scoped>
/* 桌面：飘字放在左下角，避开右上角的单株卡与右下角操作条 */
.toasts {
  position: fixed;
  top: auto;
  right: auto;
  bottom: calc(var(--safe-bottom) + 18px);
  left: calc(var(--safe-left) + 16px);
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  pointer-events: none;
  font-family: var(--font-game);
}
.toast {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: min(340px, calc(100vw - 24px));
  padding: 6px 13px 6px 7px;
  border-radius: 16px;
  border: 2.5px solid var(--brown-700);
  background: linear-gradient(180deg, #fffef8, #fff4d8);
  box-shadow:
    0 3px 0 var(--brown-800),
    0 8px 16px rgba(30, 50, 75, 0.2);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 800;
  line-height: 1.45;
}
.toast-ico {
  display: grid;
  place-items: center;
  flex: none;
}
.toast-text {
  min-width: 0;
  word-break: break-word;
}
.toast.success {
  border-color: #4c9e2d;
  background: linear-gradient(180deg, #fbfff4, #e9f9d4);
  box-shadow:
    0 3px 0 #3f8a25,
    0 8px 16px rgba(30, 70, 20, 0.2);
  color: #2e6b18;
}
.toast.warn {
  border-color: #c47a16;
  background: linear-gradient(180deg, #fffdf4, #ffefc7);
  box-shadow:
    0 3px 0 #b46c0e,
    0 8px 16px rgba(90, 50, 10, 0.2);
  color: #8a4c00;
}
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}

/* 试验田近景：飘字让开底部操作条 */
.toasts.trial-focus {
  bottom: calc(var(--safe-bottom) + 112px);
}

/* 手机竖屏：飘字挂在 HUD 下方（引导中则挂在引导条下方），不压对话条与底部操作条 */
@media (max-width: 860px), (max-height: 500px) {
  .toasts {
    top: calc(var(--safe-top) + 110px);
    right: calc(var(--safe-right) + 10px);
    bottom: auto;
    left: calc(var(--safe-left) + 10px);
    align-items: center;
  }
  .toasts.under-guide {
    top: calc(var(--safe-top) + 270px);
  }
  .toasts.trial-focus {
    top: calc(var(--safe-top) + 154px);
    bottom: auto;
  }
  .toast {
    max-width: min(100%, 350px);
    font-size: 12px;
  }
}

/* 手机横屏：右上角挂在 HUD 下方，引导中挂在引导条下沿与对话条之间的空档 */
@media (max-height: 520px) and (min-width: 640px) {
  .toasts,
  .toasts.under-guide {
    top: calc(var(--safe-top) + 54px);
    right: calc(var(--safe-right) + 10px);
    left: auto;
    align-items: flex-end;
  }
  .toasts.under-guide,
  .toasts.trial-focus {
    top: calc(var(--safe-top) + 104px);
  }
  .toast {
    max-width: 270px;
    padding: 4px 10px 4px 5px;
    font-size: 11px;
  }
}
</style>
