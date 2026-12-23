<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { GUIDE_TOTAL_REWARD } from '@/game/config/guide'
import AppIcon from './AppIcon.vue'
import { fmtAmount } from '@/game/config/format'

const game = useGameStore()
const ui = useUiStore()

const visible = computed(() => game.tutorial.mode === 'guided' && game.tutorial.introDone)
const step = computed(() => game.guideDef)
const index = computed(() => game.guideIndex)

function askSkip() {
  ui.ask({
    title: '跳过引导？',
    text: `将直接进入任务模式，并一次性补发全部引导奖励：经费 ¥${fmtAmount(GUIDE_TOTAL_REWARD.money)}、种子袋 ×${GUIDE_TOTAL_REWARD.starterSeeds}、知识 ${GUIDE_TOTAL_REWARD.knowledge}。`,
    confirmText: '跳过并领奖',
    onConfirm: () => game.skipGuide(),
  })
}
</script>

<template>
  <div v-if="visible" class="guide-wrap">
    <div class="guide farm-panel">
      <div class="guide-ribbon">
        <AppIcon name="star" :size="16" />
        <span>新手引导</span>
        <b>{{ index + 1 }}/{{ game.guideStepCount }}</b>
      </div>

      <div class="guide-head">
        <span class="step-title">{{ step.title }}</span>
        <div class="guide-dots" aria-hidden="true">
          <i v-for="(s, i) in game.guideStepCount" :key="i" :class="{ on: i <= index, now: i === index }"></i>
        </div>
        <button class="skip-btn" type="button" @click="askSkip">跳过引导</button>
      </div>

      <p class="guide-text">{{ step.text }}</p>

      <div class="guide-rewards">
        <span class="reward-label">完成奖励</span>
        <span v-if="step.reward.money" class="reward reward-money">
          <AppIcon name="coin" :size="15" /> +¥{{ fmtAmount(step.reward.money) }}
        </span>
        <span v-if="step.reward.starterSeeds" class="reward reward-seed">
          <AppIcon name="seed" :size="15" /> 种子袋 ×{{ step.reward.starterSeeds }}
        </span>
        <span v-if="step.reward.knowledge" class="reward reward-know">
          <AppIcon name="book" :size="15" /> 知识 +{{ fmtAmount(step.reward.knowledge) }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guide-wrap {
  position: fixed;
  top: calc(var(--safe-top) + 90px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 24;
  width: min(590px, calc(100vw - 28px));
  font-family: var(--font-game);
  pointer-events: none;
}
.guide {
  pointer-events: auto;
  padding: 21px 16px 12px;
}
.guide-ribbon {
  position: absolute;
  top: -16px;
  left: 16px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 12px 4px 8px;
  border-radius: 999px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff2a8 0%, #ffd24e 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    0 3px 0 #a96a12;
  color: var(--brown-900);
  font-size: 12px;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
}
.guide-ribbon b {
  font-weight: 900;
  color: #8a4a00;
}
.guide-head {
  display: flex;
  align-items: center;
  gap: 9px;
}
.step-title {
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
  white-space: nowrap;
}
.guide-dots {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: 2px;
}
.guide-dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ebd7b4;
  box-shadow: inset 0 1px 1px rgba(120, 80, 30, 0.25);
}
.guide-dots i.on {
  background: linear-gradient(180deg, #ffd95e, #f2a91a);
}
.guide-dots i.now {
  width: 16px;
  border-radius: 999px;
  background: linear-gradient(180deg, #8fe05a, #55b62d);
}
.skip-btn {
  margin-left: auto;
  min-height: 38px;
  padding: 0 12px;
  border-radius: 12px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf7, #ffe9bd);
  box-shadow: 0 3px 0 #bd8f58;
  color: var(--brown-700);
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 0.08s ease,
    box-shadow 0.08s ease;
}
.skip-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #bd8f58;
}
.guide-text {
  margin: 7px 0 9px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--ink);
}
.guide-rewards {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.reward-label {
  font-size: 10px;
  font-weight: 800;
  color: var(--ink-faint);
  margin-right: 2px;
}
.reward {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px 2px 5px;
  border-radius: 999px;
  border: 1.5px solid var(--gold-400);
  background: var(--gold-50);
  color: #7a4a05;
  font-size: 11px;
  font-weight: 800;
  line-height: 1.5;
}
.reward-seed {
  border-color: #a7d97c;
  background: var(--green-50);
  color: #356d1c;
}
.reward-know {
  border-color: #9acdf0;
  background: #e8f6ff;
  color: #1e5e94;
}

@media (max-width: 860px), (max-height: 500px) {
  .guide-wrap {
    top: calc(var(--safe-top) + 120px);
    left: calc(var(--safe-left) + 8px);
    right: calc(var(--safe-right) + 8px);
    width: auto;
    transform: none;
  }
  .guide {
    padding: 19px 11px 9px;
    border-radius: 18px;
  }
  .guide-ribbon {
    left: 10px;
    top: -15px;
    padding: 3px 10px 3px 6px;
    font-size: 11px;
  }
  .step-title {
    font-size: 13.5px;
  }
  .skip-btn {
    min-height: 36px;
    padding: 0 10px;
    font-size: 11px;
  }
  .guide-text {
    margin: 5px 0 7px;
    font-size: 12px;
    line-height: 1.55;
  }
  .reward-label {
    font-size: 9.5px;
  }
  .reward {
    font-size: 10px;
    padding: 1px 7px 1px 4px;
  }
}

/* 手机横屏：压缩引导条并隐藏奖励行，避免和底部对话/操作条打架 */
@media (max-height: 520px) and (min-width: 640px) {
  .guide-wrap {
    top: calc(var(--safe-top) + 64px);
    left: 50%;
    right: auto;
    width: min(640px, calc(100vw - 24px));
    transform: translateX(-50%);
  }
  .guide {
    padding: 15px 12px 7px;
    border-radius: 18px;
  }
  .guide-ribbon {
    top: -13px;
    left: 12px;
    padding: 2px 10px 2px 6px;
    font-size: 11px;
  }
  .step-title {
    font-size: 13px;
  }
  .skip-btn {
    min-height: 30px;
    padding: 0 9px;
    font-size: 11px;
  }
  .guide-text {
    margin: 1px 0 0;
    font-size: 12px;
    line-height: 1.45;
  }
  .guide-rewards {
    display: none;
  }
}

/* 矮屏竖屏（如 320×568）：收起奖励行，给浮岛多留一点视野 */
@media (max-width: 860px) and (max-height: 640px) {
  .guide {
    padding: 17px 10px 8px;
  }
  .guide-rewards {
    display: none;
  }
  .guide-text {
    margin: 4px 0 0;
  }
  .step-title {
    font-size: 13px;
  }
}
</style>
