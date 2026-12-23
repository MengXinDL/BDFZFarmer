<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import type { GameState, TaskId } from '@/game/core/state'
import { taskProgress } from '@/game/core/tasks'
import AppIcon from './AppIcon.vue'

const game = useGameStore()
const ui = useUiStore()

const tasks: { id: TaskId; name: string; desc: string; reward: string }[] = [
  { id: 'T1', name: '建站与第一株成熟', desc: '建 1 座试验站，并让 1 株作物长到成熟', reward: '知识 2.2万' },
  { id: 'T2', name: '试验田与单株选择', desc: '建试验田 → 小区播种 → 散点选株并留种', reward: '经费 5.6万' },
  { id: 'T3', name: '育种台与回交', desc: '自交 / 杂交 / 回交多代选育（待解锁）', reward: '知识 5.6万' },
  { id: 'T4', name: '组培与 DH', desc: '实验室配培养基 → 花药培养 → 加倍槽得纯系', reward: '知识 8.9万' },
  { id: 'T5', name: '远缘杂交与多倍体', desc: '山羊草 × 野生一粒 → 加倍 → 野生二粒 → 小麦', reward: '经费 22.2万' },
  { id: 'T6', name: '诱变与检测', desc: '诱变台 → 电泳检测 → 转化间 / 气候室', reward: '经费 33.3万' },
  { id: 'T7', name: '转基因与回交转育 / 三系制种', desc: 'Bt 转化 → 回交转育；不育系 / 保持系 / 恢复系 → 制种小区', reward: '成就 + 全图鉴' },
]

const progressMap = computed(() => {
  const out: Partial<Record<TaskId, ReturnType<typeof taskProgress>>> = {}
  for (const t of tasks) out[t.id] = taskProgress(game.$state as GameState, t.id)
  return out
})

function progressOf(id: TaskId) {
  return progressMap.value[id] ?? null
}

function stateText(s: 'locked' | 'active' | 'done'): string {
  return s === 'active' ? '进行中' : s === 'done' ? '已完成' : '未解锁'
}

function claim(id: TaskId) {
  const res = game.claimTask(id)
  if (!res.ok) ui.toast(res.reason ?? '还不能结算', 'warn')
}
</script>

<template>
  <div v-if="ui.taskOpen" class="task-scrim" @click="ui.taskOpen = false"></div>
  <aside v-if="ui.taskOpen" class="task farm-panel" aria-label="任务板">
    <div class="task-head">
      <div class="head-badge"><AppIcon name="task" :size="26" /></div>
      <div class="head-text">
        <b>任务板</b>
        <span>主线 T1~T7 · 逐步解锁新功能</span>
      </div>
      <button class="farm-close head-close" type="button" aria-label="关闭任务板" @click="ui.taskOpen = false">
        <AppIcon name="close" :size="15" />
      </button>
    </div>

    <div class="task-list">
      <div v-for="t in tasks" :key="t.id" class="task-item" :class="game.tutorial.tasks[t.id]">
        <div class="row">
          <span class="tid">{{ t.id }}</span>
          <b class="tname">{{ t.name }}</b>
          <span class="state-pill">
            <AppIcon
              :name="game.tutorial.tasks[t.id] === 'done' ? 'check' : game.tutorial.tasks[t.id] === 'active' ? 'star' : 'lock'"
              :size="13"
            />
            {{ stateText(game.tutorial.tasks[t.id]) }}
          </span>
        </div>
        <p>{{ t.desc }}</p>
        <div v-if="progressOf(t.id)" class="task-steps">
          <div v-for="(st, si) in progressOf(t.id)!.steps" :key="si" class="tstep" :class="{ done: st.done }">
            <span class="tstep-mark">
              <AppIcon :name="st.done ? 'check' : 'sprout'" :size="12" />
            </span>
            <span class="tstep-label">{{ st.label }}</span>
            <b class="tstep-count">{{ st.count ?? 0 }}/{{ st.target ?? 1 }}</b>
          </div>
        </div>
        <div class="task-foot-row">
          <div class="reward"><span>奖励</span>{{ t.reward }}</div>
          <button
            v-if="game.tutorial.tasks[t.id] === 'active' && progressOf(t.id)?.ready"
            class="farm-btn farm-btn--green claim-btn"
            type="button"
            @click="claim(t.id)"
          >
            领取奖励
          </button>
          <span
            v-else-if="game.tutorial.tasks[t.id] === 'active' && progressOf(t.id)"
            class="claim-hint"
          >
            完成目标后可结算
          </span>
        </div>
      </div>
    </div>

    <div class="task-foot">T1、T2 现已可完成并结算；T3~T7 随后续里程碑开放。</div>
  </aside>
</template>

<style scoped>
.task-scrim {
  display: none;
}
.task {
  position: fixed;
  top: calc(var(--safe-top) + 84px);
  right: calc(var(--safe-right) + 16px);
  z-index: 62;
  width: min(348px, calc(100vw - 28px));
  max-height: calc(100dvh - 104px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: var(--font-game);
}

/* 木纹标题栏 */
.task-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 11px;
  border-bottom: 3px solid var(--brown-700);
  background:
    repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.07) 0 2px, transparent 2px 24px),
    linear-gradient(180deg, #e2a35d 0%, #c88342 60%, #b97034 100%);
  color: #fffaf0;
}
.head-badge {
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
.head-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}
.head-text b {
  font-size: 16px;
  font-weight: 900;
  line-height: 1.2;
  text-shadow: 0 1px 0 rgba(80, 40, 10, 0.55);
}
.head-text span {
  font-size: 10px;
  font-weight: 600;
  opacity: 0.95;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.head-close {
  border-color: #7a4a22;
  background: linear-gradient(180deg, #fffdf7, #ffe7b4);
}

.task-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overscroll-behavior: contain;
}
.task-item {
  padding: 9px 10px;
  border-radius: 15px;
  border: 2px solid var(--brown-150);
  background: #fffdf7;
  box-shadow: 0 2px 0 rgba(182, 120, 64, 0.25);
}
.task-item.locked {
  background: #fbf5e9;
  border-color: #eadbc2;
  box-shadow: none;
}
.task-item.active {
  border-color: var(--gold-500);
  background: linear-gradient(180deg, #fffef6 0%, #fff4cf 100%);
  box-shadow:
    0 3px 0 #d99a1e,
    0 6px 10px rgba(160, 100, 10, 0.16);
}
.task-item.done {
  border-color: #9ed170;
  background: linear-gradient(180deg, #fbfff4 0%, #eefad9 100%);
}
.row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tid {
  flex: none;
  padding: 1px 7px;
  border-radius: 7px;
  background: var(--brown-700);
  color: #fff5dc;
  font-size: 10.5px;
  font-weight: 900;
  line-height: 1.5;
  letter-spacing: 0.3px;
}
.task-item.locked .tid {
  background: #b9a184;
}
.task-item.active .tid {
  background: linear-gradient(180deg, #ffb62e, #f09100);
  color: #5c3500;
}
.task-item.done .tid {
  background: var(--green-600);
}
.tname {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 900;
  color: var(--brown-800);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.task-item.locked .tname {
  color: #9a8064;
}
.state-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px 1px 4px;
  border-radius: 999px;
  background: #f1e5d1;
  color: #8c6c4b;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.5;
  white-space: nowrap;
}
.task-item.active .state-pill {
  background: var(--green-500);
  color: #ffffff;
}
.task-item.done .state-pill {
  background: #d7f0ba;
  color: #2f6c19;
}
.task-item p {
  margin: 6px 0 5px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--ink-soft);
}
.task-item.locked p {
  color: #a48d73;
}
.reward {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 800;
  color: #8a5a05;
  line-height: 1.4;
}
.reward span {
  padding: 0 6px;
  border-radius: 6px;
  background: var(--gold-200);
  color: #7a4c00;
  font-size: 10px;
}
.task-item.locked .reward {
  color: #a48d73;
}
.task-item.locked .reward span {
  background: #efe3d1;
  color: #9a8064;
}
.task-steps {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 0 7px;
  padding: 7px 8px;
  border-radius: 10px;
  background: #fff8e6;
  border: 1.5px dashed var(--brown-200, #e6d2b0);
}
.tstep {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-soft);
}
.tstep-mark {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid var(--brown-300, #cba97c);
  background: #fff;
  color: #b09a7d;
}
.tstep.done {
  color: #2f6c19;
}
.tstep.done .tstep-mark {
  border-color: #6aae3c;
  background: #d7f0ba;
  color: #2f6c19;
}
.tstep-label {
  flex: 1;
  min-width: 0;
}
.tstep-count {
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  color: var(--ink-faint, #9b8668);
}
.tstep.done .tstep-count {
  color: #2f6c19;
}
.task-foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.claim-btn {
  min-height: 30px;
  padding: 0 12px;
  font-size: 11.5px;
  border-radius: 11px;
}
.claim-hint {
  font-size: 10px;
  font-weight: 700;
  color: var(--ink-faint, #9b8668);
}
.task-foot {
  padding: 8px 12px calc(9px + var(--safe-bottom));
  border-top: 2px dashed var(--brown-300);
  background: #fff6e2;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ink-faint);
  text-align: center;
}

@media (max-width: 860px), (max-height: 500px) {
  .task-scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 61;
    background: rgba(24, 30, 42, 0.38);
  }
  .task {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    max-height: 78dvh;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    border-radius: 24px 24px 0 0;
    box-shadow: 0 -8px 26px rgba(20, 30, 50, 0.28);
  }
  .task-head {
    padding: 9px 12px;
    border-radius: 20px 20px 0 0;
  }
  .head-badge {
    width: 36px;
    height: 36px;
    border-radius: 11px;
  }
  .head-close {
    width: 38px;
    height: 38px;
  }
  .task-item p {
    font-size: 12px;
  }
  .task-foot {
    padding-bottom: calc(10px + var(--safe-bottom));
  }
}
</style>
