<script setup lang="ts">
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()
</script>

<template>
  <div v-if="ui.confirm" class="mask" @click.self="ui.closeConfirm()">
    <div class="card farm-panel" role="dialog" aria-modal="true">
      <div class="card-ribbon">
        <AppIcon :name="ui.confirm.danger ? 'help' : 'star'" :size="16" />
        请确认
      </div>
      <h3>{{ ui.confirm.title }}</h3>
      <p>{{ ui.confirm.text }}</p>
      <div class="btns">
        <button class="farm-btn farm-btn--cream" type="button" @click="ui.closeConfirm()">取消</button>
        <button
          class="farm-btn"
          :class="ui.confirm.danger ? 'farm-btn--danger' : 'farm-btn--green'"
          type="button"
          @click="ui.confirmOk()"
        >
          {{ ui.confirm.confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(var(--safe-top) + 16px) calc(var(--safe-right) + 14px) calc(var(--safe-bottom) + 16px)
    calc(var(--safe-left) + 14px);
  background: rgba(27, 24, 20, 0.5);
  font-family: var(--font-game);
  overflow-y: auto;
}
.card {
  width: min(384px, 100%);
  margin: auto;
  padding: 25px 20px 18px;
  border-radius: 24px;
}
.card-ribbon {
  position: absolute;
  top: -16px;
  left: 50%;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 13px 3px 8px;
  border-radius: 999px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff2a8, #ffd04c);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    0 3px 0 #a96a12;
  color: var(--brown-900);
  font-size: 12px;
  font-weight: 900;
  line-height: 1.4;
  white-space: nowrap;
}
.card h3 {
  margin: 0 0 8px;
  text-align: center;
  font-size: 18px;
  font-weight: 900;
  color: var(--brown-800);
}
.card p {
  margin: 0 0 16px;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.65;
  color: var(--ink-soft);
  text-align: center;
}
.btns {
  display: flex;
  gap: 9px;
}
.btns .farm-btn {
  flex: 1;
  min-height: 46px;
  padding: 0 10px;
}
</style>
