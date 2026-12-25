<script setup lang="ts">
import { ref } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { MENTOR_ROLE } from '@/game/config/mentor'
import mentorAvatar from '@/assets/mentor-avatar.svg'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()
const name = ref(game.dialogue.nickname || '小研究员')

function submit() {
  ui.finishIntro(name.value)
}
</script>

<template>
  <div class="intro-mask">
    <div class="intro-card farm-panel">
      <div class="badge"><AppIcon name="star" :size="15" /> 浮空育种站 · 新人报到</div>

      <div class="mentor-row">
        <div class="avatar-ring">
          <img :src="mentorAvatar" alt="博导" class="avatar-img" draggable="false" />
        </div>
        <div class="mentor-text">
          <b>博导</b>
          <span>{{ MENTOR_ROLE }}</span>
        </div>
      </div>

      <p class="lead">
        “来了？坐稳。地表生态早毁了，咱们全站搬到了天上——脚下这块浮岛就是全部家当。
        逃上来时就带了一点点野生种子，往后杂交选育的大任务，就交给你了。”
      </p>

      <label class="name-row">
        <span class="name-label">怎么称呼你</span>
        <input v-model="name" maxlength="12" placeholder="小研究员" @keyup.enter="submit" />
      </label>

      <button type="button" class="farm-btn enter-btn" @click="submit">
        入站报到
        <AppIcon name="arrow" :size="19" />
      </button>

      <div class="foot">接下来由博导带你熟悉操作 · 引导可随时跳过并照发奖励</div>
    </div>
  </div>
</template>

<style scoped>
.intro-mask {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(var(--safe-top) + 14px) calc(var(--safe-right) + 12px) calc(var(--safe-bottom) + 14px)
    calc(var(--safe-left) + 12px);
  overflow-y: auto;
  background:
    radial-gradient(circle at 50% 16%, rgba(255, 240, 170, 0.32), transparent 52%),
    linear-gradient(180deg, rgba(30, 106, 164, 0.62) 0%, rgba(18, 64, 108, 0.8) 100%);
  font-family: var(--font-game);
}
.intro-card {
  width: min(468px, 100%);
  margin: auto;
  padding: 22px 22px 16px;
  border-radius: 26px;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 12px 4px 8px;
  border-radius: 999px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff3a8 0%, #ffd04c 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    0 2px 0 #a96a12;
  color: var(--brown-900);
  font-size: 11.5px;
  font-weight: 900;
  line-height: 1.4;
  margin-bottom: 14px;
}
.mentor-row {
  display: flex;
  align-items: center;
  gap: 13px;
  margin-bottom: 12px;
}
.avatar-ring {
  width: 86px;
  height: 86px;
  flex: none;
  border-radius: 50%;
  overflow: hidden;
  border: 3.5px solid var(--brown-700);
  background: linear-gradient(180deg, #d8f4ff, #9edfff);
  box-shadow:
    inset 0 0 0 4px #ffe071,
    0 4px 0 rgba(91, 53, 24, 0.55),
    0 8px 14px rgba(40, 30, 10, 0.2);
}
.avatar-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mentor-text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.mentor-text b {
  font-size: 22px;
  font-weight: 900;
  line-height: 1.2;
  color: var(--brown-800);
}
.mentor-text span {
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-soft);
}
.lead {
  position: relative;
  margin: 0 0 14px;
  padding: 12px 14px;
  border-radius: 16px;
  border: 2px solid var(--gold-200);
  background: linear-gradient(180deg, #fffdf4, #fff6dc);
  box-shadow: inset 0 2px 4px rgba(150, 110, 60, 0.08);
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.72;
}
.name-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.name-label {
  flex: none;
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
  white-space: nowrap;
}
.name-row input {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 13px;
  border: 2.5px solid var(--brown-500);
  background: #fffdf7;
  box-shadow: inset 0 2px 4px rgba(120, 80, 30, 0.12);
  color: var(--ink);
  font-size: 14px;
  font-weight: 700;
  outline: none;
}
.name-row input::placeholder {
  color: var(--ink-faint);
  font-weight: 600;
}
.name-row input:focus {
  border-color: var(--green-500);
  box-shadow:
    0 0 0 3px rgba(89, 182, 47, 0.22),
    inset 0 2px 4px rgba(120, 80, 30, 0.1);
}
.enter-btn {
  width: 100%;
  min-height: 50px;
  border-radius: 17px;
  font-size: 16px;
  letter-spacing: 1px;
}
.foot {
  margin-top: 10px;
  text-align: center;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink-faint);
}

@media (max-width: 860px), (max-height: 500px) {
  .intro-card {
    padding: 16px 14px 12px;
    border-radius: 22px;
  }
  .badge {
    margin-bottom: 10px;
    font-size: 11px;
  }
  .mentor-row {
    gap: 11px;
    margin-bottom: 10px;
  }
  .avatar-ring {
    width: 70px;
    height: 70px;
  }
  .mentor-text b {
    font-size: 19px;
  }
  .mentor-text span {
    font-size: 11px;
  }
  .lead {
    margin-bottom: 11px;
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.65;
  }
  .name-row {
    margin-bottom: 11px;
    gap: 8px;
  }
  .name-label {
    font-size: 12.5px;
  }
  .name-row input {
    min-height: 44px;
    font-size: 14px;
  }
  .enter-btn {
    min-height: 48px;
  }
  .foot {
    margin-top: 8px;
    font-size: 10px;
  }
}
</style>
