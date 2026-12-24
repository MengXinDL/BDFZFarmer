<script setup lang="ts">
/**
 * 实验室室内子场景（M4）：
 * - 2.5D 俯视「组培间」：配液台 / 超净台 / 培养架 / 小田地；Lv2 加倍槽
 * - 点设备打开对应面板（LabStation）；左上「← 返回浮岛」
 * - 另有「选择接收实验室」弹窗（试验田/田里植株组培取材，多座实验室可选）
 */
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore, type LabStationKey } from '@/stores/ui'
import { cellKey } from '@/game/core/state'
import {
  KIND_SHORT,
  RECIPES,
  STAGE_LABEL,
  ensureSmallField,
  labShelfCapacity,
  labUpgradeCost,
  smallFieldCapacity,
} from '@/game/core/lab'
import { getSpecies } from '@/game/config/species'
import { fmtAmount } from '@/game/config/format'
import AppIcon from './AppIcon.vue'
import LabStation from './LabStation.vue'

const game = useGameStore()
const ui = useUiStore()

const cell = computed(() => ui.labScene)
const field = computed(() => (cell.value ? game.fields[cellKey(cell.value.x, cell.value.y)] : undefined))
const lab = computed(() => (field.value?.use === 'lab' ? field.value.lab : undefined))
const capacity = computed(() => (lab.value ? labShelfCapacity(lab.value.level) : 0))
const logs = computed(() => [...(lab.value?.log ?? [])].slice(-6).reverse())
const stats = computed(
  () => lab.value?.stats ?? { media: 0, inoculated: 0, plantlets: 0, transplanted: 0, doubled: 0, embryos: 0 },
)
const plantletCount = computed(() => lab.value?.shelves.filter((c) => c.stage === 'plantlet').length ?? 0)
const smallBedCap = computed(() => (lab.value ? smallFieldCapacity(lab.value.level) : 0))
const smallBedUsed = computed(() => {
  const l = lab.value
  if (!l) return 0
  return ensureSmallField(l).beds.filter(Boolean).length
})
const smallVariantCount = computed(() => {
  const l = lab.value
  if (!l) return 0
  const beds = ensureSmallField(l).beds
  let n = 0
  for (const id of beds) {
    const p = id ? game.plants[id] : undefined
    if (p && isVariantPlant(p)) n += 1
  }
  return n
})
function bedPlantId(i: number): string | null {
  const l = lab.value
  return l?.smallField?.beds[i - 1] ?? null
}
function bedIsVariant(i: number): boolean {
  const id = bedPlantId(i)
  const p = id ? game.plants[id] : undefined
  return p ? isVariantPlant(p) : false
}
function isVariantPlant(p: { individual?: { polygenes?: Record<string, number>; heightBias?: number; vigor?: number } }): boolean {
  const ind = p.individual
  if (!ind) return false
  const pg = ind.polygenes ?? {}
  const dev =
    Math.abs(pg.yield ?? 0) +
    Math.abs(pg.seedYield ?? 0) +
    Math.abs(pg.height ?? 0) +
    Math.abs((ind.heightBias ?? 1) - 1) +
    Math.abs((ind.vigor ?? 1) - 1)
  return dev >= 0.22
}

function openStation(key: LabStationKey) {
  ui.openLabStation(key)
}
function backIsland() {
  ui.closeLabScene()
}
function shelfDotTone(stage: string): string {
  if (stage === 'plantlet') return 'is-done'
  if (stage === 'dead' || stage === 'contaminated') return 'is-bad'
  return 'is-run'
}

// 选择接收实验室弹窗
const transferPlant = computed(() =>
  ui.labTransfer ? game.plants[ui.labTransfer.plantId] : undefined,
)
const transferPlantName = computed(() => {
  const p = transferPlant.value
  if (!p) return '单株'
  return `${getSpecies(p.speciesId).name} #${p.id}`
})
const transferIsTrial = computed(() => !!transferPlant.value?.inTrial)
</script>

<template>
  <div
    v-if="cell && field && field.use === 'lab' && lab"
    class="lab-scene"
    role="dialog"
    aria-label="实验室室内"
  >
    <header class="scene-top">
      <button class="back-btn" type="button" @click="backIsland">← 返回浮岛</button>
      <div class="scene-title">
        <b>实验室 Lv{{ lab.level }} · 组培间</b>
        <span>({{ field.x }},{{ field.y }}) · 第 {{ game.gameDay }} 日</span>
      </div>
      <div class="scene-tag" :class="{ warn: plantletCount > 0 }">
        培养架 {{ lab.shelves.length }}/{{ capacity }}
        <template v-if="plantletCount > 0"> · 成苗 {{ plantletCount }}</template>
      </div>
    </header>

    <div class="lab-body">
      <section class="room" aria-label="实验设备">
        <div class="room-head">
          <b>组培间</b>
          <span>点设备打开面板 · 当前配方 {{ RECIPES[lab.recipe].short }}型</span>
        </div>

        <div class="devices">
          <button class="device media" type="button" @click="openStation('media')">
            <span class="dev-ico"><AppIcon name="flask" :size="26" /></span>
            <span class="dev-main">
              <b>配液台</b>
              <small>培养基配方 · 当前 {{ RECIPES[lab.recipe].name }}（¥{{ RECIPES[lab.recipe].cost }}/皿）</small>
            </span>
            <span class="dev-go">›</span>
          </button>

          <button class="device bench" type="button" @click="openStation('bench')">
            <span class="dev-ico"><AppIcon name="sprout" :size="26" /></span>
            <span class="dev-main">
              <b>超净工作台</b>
              <small>取材（花药 / 茎尖）→ 消毒滑条 → 接种占皿位</small>
            </span>
            <span class="dev-go">›</span>
          </button>

          <button class="device shelf wide" type="button" @click="openStation('shelf')">
            <span class="dev-ico"><AppIcon name="seed" :size="26" /></span>
            <span class="dev-main">
              <b>培养架（{{ lab.shelves.length }}/{{ capacity }} 皿位）</b>
              <small>温光控制 · 培养推进 接种→愈伤→芽→根→成苗 · 按日污染 · 可快进 / 转接 / 移栽</small>
              <span class="mini-shelf" aria-hidden="true">
                <template v-for="i in capacity" :key="`dot-${i}`">
                  <i
                    v-if="lab.shelves[i - 1]"
                    class="shelf-dot"
                    :class="shelfDotTone(lab.shelves[i - 1]!.stage)"
                    :title="`#${lab.shelves[i - 1]!.id} ${KIND_SHORT[lab.shelves[i - 1]!.kind]} ${STAGE_LABEL[lab.shelves[i - 1]!.stage]}`"
                  ></i>
                  <i v-else class="shelf-dot empty"></i>
                </template>
              </span>
            </span>
            <span class="dev-go">›</span>
          </button>

          <button class="device fieldwide" type="button" @click="openStation('field')">
            <span class="dev-ico"><AppIcon name="sprout" :size="26" /></span>
            <span class="dev-main">
              <b>小田地（{{ smallBedUsed }}/{{ smallBedCap }} 床）</b>
              <small>单株播种 / 组培苗炼苗 · 挑选变异单株、自交或杂交扩繁</small>
              <span class="field-beds" aria-hidden="true">
                <template v-for="i in smallBedCap" :key="`bed-${i}`">
                  <i class="bed-dot" :class="{ on: !!bedPlantId(i), variant: bedIsVariant(i) }"></i>
                </template>
                <em v-if="smallVariantCount > 0" class="variant-tag">变异株 {{ smallVariantCount }}</em>
              </span>
            </span>
            <span class="dev-go">›</span>
          </button>

          <button
            class="device colch"
            :class="{ locked: lab.level < 2 }"
            type="button"
            @click="openStation('colchicine')"
          >
            <span class="dev-ico"><AppIcon :name="lab.level >= 2 ? 'flask' : 'lock'" :size="24" /></span>
            <span class="dev-main">
              <b>秋水仙素加倍槽</b>
              <small v-if="lab.level >= 2">浓度×时长 → DH（100% 纯合）/ 异源多倍体</small>
              <small v-else>需实验室 Lv2（¥{{ fmtAmount(labUpgradeCost(lab.level)) }} 升级解锁）</small>
            </span>
            <span class="dev-go">{{ lab.level >= 2 ? '›' : '🔒' }}</span>
          </button>

          <div class="device soon" aria-disabled="true">
            <span class="dev-ico"><AppIcon name="lock" :size="22" /></span>
            <span class="dev-main">
              <b>诱变台 · 通风柜</b>
              <small>尚未开放</small>
            </span>
          </div>
          <div class="device soon" aria-disabled="true">
            <span class="dev-ico"><AppIcon name="lock" :size="22" /></span>
            <span class="dev-main">
              <b>电泳检测 / 转化间 / 融合槽</b>
              <small>尚未开放</small>
            </span>
          </div>
        </div>

        <p class="room-note">
          小提示：培养物按游戏时间推进；小田地可把组培苗或种子按单株种下，挑出变异株再留种扩繁。
        </p>
      </section>

      <aside class="lab-side">
        <div class="side-card">
          <h4>实验室统计</h4>
          <div class="stat-grid">
            <div><em>配液</em><b>{{ stats.media }} 次</b></div>
            <div><em>接种</em><b>{{ stats.inoculated }} 皿</b></div>
            <div><em>幼胚拯救</em><b>{{ stats.embryos }} 份</b></div>
            <div><em>成苗</em><b>{{ stats.plantlets }} 皿</b></div>
            <div><em>移栽</em><b>{{ stats.transplanted }} 株</b></div>
            <div><em>加倍成功</em><b>{{ stats.doubled }} 次</b></div>
          </div>
        </div>

        <div class="side-card">
          <h4>最近动态</h4>
          <ul v-if="logs.length" class="log-list">
            <li v-for="(l, i) in logs" :key="i" :class="l.tone ?? 'info'">
              <span class="log-day">第{{ l.day }}日</span>
              <span class="log-text">{{ l.text }}</span>
            </li>
          </ul>
          <p v-else class="log-empty">还没有记录——先去配液台选配方，再到超净台取材接种。</p>
        </div>

        <div class="side-card tip-card">
          <h4>组培小贴士</h4>
          <p>① 花药培养 → 单倍体苗 n（不育）；加倍槽加倍后 → <b>DH 纯系（100% 纯合）</b>。</p>
          <p>② 野生一粒小麦 × 山羊草（远缘杂交）→ 幼胚拯救 → 加倍 → <b>AABB 野生二粒</b>（部分不育，自交逐代稳定）。</p>
          <p>③ 消毒太短易污染、太长外植体死；同阶段用对型配方成功率更高。</p>
        </div>
      </aside>
    </div>

    <LabStation />
  </div>

  <!-- 选择接收实验室（多座可选） -->
  <div v-if="ui.labTransfer" class="transfer-mask" @click.self="ui.cancelLabTransfer()">
    <section class="transfer-panel farm-panel" role="dialog" aria-label="选择接收实验室">
      <div class="tr-head">
        <b>把材料送到哪座实验室？</b>
        <button class="farm-close" type="button" aria-label="取消" @click="ui.cancelLabTransfer()">
          <AppIcon name="close" :size="15" />
        </button>
      </div>
      <p class="tr-desc">
        {{ transferPlantName }} 将取材送往所选实验室的超净工作台{{ transferIsTrial ? '（试验田植株：只能送往相邻实验室）' : '' }}。
      </p>
      <div class="tr-list">
        <button
          v-for="t in ui.labTransfer.targets"
          :key="`${t.x},${t.y}`"
          class="tr-btn"
          type="button"
          @click="ui.chooseLabTransfer(t.x, t.y)"
        >
          <AppIcon name="flask" :size="16" />
          <span>{{ t.label }}</span>
        </button>
      </div>
      <button class="farm-btn farm-btn--cream tr-cancel" type="button" @click="ui.cancelLabTransfer()">取消</button>
    </section>
  </div>
</template>

<style scoped>
.lab-scene {
  position: fixed;
  inset: 0;
  z-index: 56;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(120% 80% at 50% 0%, #d9f1ff 0%, #e9f4ff 44%, #e6f6de 100%);
  font-family: var(--font-game);
  color: var(--ink);
  overflow: hidden;
}
.scene-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(var(--safe-top) + 10px) calc(var(--safe-right) + 14px) 8px calc(var(--safe-left) + 14px);
}
.back-btn {
  min-height: 40px;
  padding: 0 12px;
  border-radius: 13px;
  border: 2.5px solid var(--brown-700);
  background: linear-gradient(180deg, #fffdf6, #ffe9bd);
  box-shadow: 0 3px 0 #a96f35;
  color: var(--brown-800);
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
  white-space: nowrap;
}
.back-btn:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 #a96f35;
}
.scene-title {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}
.scene-title b {
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.scene-title span {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.scene-tag {
  flex: none;
  padding: 6px 10px;
  border-radius: 999px;
  border: 2px solid #6aae3c;
  background: #ecf9d8;
  color: #2f6d19;
  font-size: 11px;
  font-weight: 900;
  white-space: nowrap;
}
.scene-tag.warn {
  border-color: #d9a11a;
  background: #fff3c4;
  color: #7a5200;
}
.lab-body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 12px;
  padding: 4px calc(var(--safe-right) + 14px) calc(var(--safe-bottom) + 12px) calc(var(--safe-left) + 14px);
}
.room {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 13px;
  border-radius: 24px;
  border: 4px solid #8a5326;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.5), rgba(255, 255, 255, 0.12)),
    repeating-linear-gradient(90deg, rgba(120, 160, 190, 0.1) 0 2px, transparent 2px 44px),
    repeating-linear-gradient(0deg, rgba(120, 160, 190, 0.1) 0 2px, transparent 2px 44px),
    linear-gradient(180deg, #eef9ff, #e7f6e6);
  box-shadow:
    inset 0 3px 0 rgba(255, 255, 255, 0.6),
    0 8px 0 #6e401c,
    0 18px 28px rgba(40, 30, 15, 0.22);
}
.room-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}
.room-head b {
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
}
.room-head span {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
}
.devices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.device {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 78px;
  padding: 10px 11px;
  border-radius: 16px;
  border: 2.5px solid var(--brown-700);
  background: linear-gradient(180deg, #fffdf6, #fff0cd);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.85),
    0 4px 0 #a96f35;
  color: var(--brown-800);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.08s ease, filter 0.12s ease;
}
.device:hover {
  filter: brightness(1.03);
}
.device.fieldwide {
  grid-column: 1 / -1;
}
.field-beds {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}
.bed-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid #a96f35;
  background: #fff8e8;
}
.bed-dot.on {
  background: #7bc14a;
  border-color: #3c7d1f;
}
.bed-dot.variant {
  background: #f0a020;
  border-color: #a35e00;
}
.variant-tag {
  font-style: normal;
  font-size: 9.5px;
  font-weight: 900;
  color: #8a4a00;
  background: #ffe9b8;
  border: 1px solid #d9a11a;
  border-radius: 999px;
  padding: 1px 6px;
}
.device:active {
  transform: translateY(2px);
  box-shadow: 0 2px 0 #a96f35;
}
.device.wide {
  grid-column: 1 / -1;
  align-items: flex-start;
}
.device.media {
  background: linear-gradient(180deg, #fffdf6, #e9f6ff);
  border-color: #5b8fb5;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.85),
    0 4px 0 #3f6d8c;
}
.device.bench {
  background: linear-gradient(180deg, #fffdf6, #eefbe2);
  border-color: #6a9a44;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.85),
    0 4px 0 #4e762d;
}
.device.shelf {
  background: linear-gradient(180deg, #fffdf6, #f3f0ff);
  border-color: #7b6aab;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.85),
    0 4px 0 #5b4a86;
}
.device.colch {
  grid-column: 1 / -1;
  background: linear-gradient(180deg, #fffdf6, #f6ecff);
  border-color: #8a5bb5;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.85),
    0 4px 0 #643f88;
}
.device.colch.locked {
  background: #f1ebe0;
  border-style: dashed;
  border-color: #a98f73;
  box-shadow: none;
  color: var(--ink-soft);
}
.device.soon {
  min-height: 62px;
  background: #f1ebe0;
  border: 2px dashed #b49b80;
  box-shadow: none;
  color: var(--ink-faint);
  cursor: default;
  opacity: 0.8;
}
.dev-ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.7);
  border: 1.5px solid rgba(122, 74, 34, 0.25);
}
.dev-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dev-main b {
  font-size: 13px;
  font-weight: 900;
  color: inherit;
}
.dev-main small {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.35;
}
.device.soon .dev-main small {
  color: var(--ink-faint);
}
.dev-go {
  flex: none;
  font-size: 20px;
  font-weight: 900;
  color: var(--ink-faint);
  line-height: 1;
}
.mini-shelf {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}
.shelf-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1.5px solid #8a6a9e;
  background: #bfe3ff;
}
.shelf-dot.is-done {
  background: #6fce46;
  border-color: #2f7d1c;
}
.shelf-dot.is-bad {
  background: #e8846a;
  border-color: #9b3a22;
}
.shelf-dot.empty {
  background: rgba(255, 255, 255, 0.6);
  border-style: dashed;
  border-color: rgba(122, 74, 34, 0.35);
}
.room-note {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  font-weight: 700;
  color: var(--ink-soft);
  background: rgba(255, 255, 255, 0.55);
  border-radius: 12px;
  padding: 7px 9px;
  border: 1.5px solid rgba(122, 74, 34, 0.2);
}
.lab-side {
  flex: none;
  width: 246px;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.side-card {
  border-radius: 18px;
  border: 2.5px solid var(--brown-700);
  background: rgba(255, 250, 238, 0.92);
  box-shadow: 0 4px 0 #b68a5a;
  padding: 9px 11px 10px;
}
.side-card h4 {
  margin: 0 0 6px;
  font-size: 11.5px;
  font-weight: 900;
  color: var(--brown-800);
  letter-spacing: 0.3px;
}
.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 6px;
}
.stat-grid > div {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 4px 6px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.7);
  border: 1.5px solid rgba(182, 120, 64, 0.24);
}
.stat-grid em {
  font-style: normal;
  font-size: 9px;
  font-weight: 700;
  color: var(--ink-faint);
}
.stat-grid b {
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
}
.log-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 220px;
  overflow-y: auto;
}
.log-list li {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 4px 7px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.72);
  border-left: 4px solid #9bb6c8;
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--ink-soft);
  font-weight: 700;
}
.log-list li.success {
  border-left-color: #58a532;
  background: #f1fbe4;
  color: #2f5119;
}
.log-list li.warn {
  border-left-color: #d67a4f;
  background: #fff1e6;
  color: #8c3a16;
}
.log-day {
  font-size: 9px;
  font-weight: 900;
  color: var(--ink-faint);
}
.log-text {
  overflow-wrap: anywhere;
}
.log-empty {
  margin: 0;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-faint);
  line-height: 1.45;
}
.tip-card p {
  margin: 0 0 4px;
  font-size: 10.5px;
  line-height: 1.5;
  font-weight: 700;
  color: var(--ink-soft);
}
.tip-card p:last-child {
  margin-bottom: 0;
}
.tip-card b {
  color: var(--brown-800);
}

/* 选择接收实验室弹窗 */
.transfer-mask {
  position: fixed;
  inset: 0;
  z-index: 78;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(32, 24, 14, 0.42);
  font-family: var(--font-game);
}
.transfer-panel {
  width: min(360px, calc(100vw - 24px));
  max-height: calc(100dvh - 40px);
  overflow-y: auto;
  padding: 12px 13px 13px;
  border-radius: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tr-head b {
  font-size: 14px;
  font-weight: 900;
  color: var(--brown-800);
}
.tr-desc {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  font-weight: 700;
  color: var(--ink-soft);
}
.tr-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tr-btn {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  border-radius: 12px;
  border: 2px solid #6a9a44;
  background: linear-gradient(180deg, #fbfff4, #e9f9d6);
  color: #2f5119;
  font-family: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}
.tr-btn:active {
  transform: translateY(1px);
}
.tr-cancel {
  align-self: flex-end;
}

@media (max-width: 860px) {
  .lab-body {
    flex-direction: column;
    overflow-y: auto;
  }
  .room {
    flex: none;
    overflow: visible;
  }
  .lab-side {
    width: auto;
    flex: none;
    overflow: visible;
  }
  .log-list {
    max-height: 150px;
  }
}
@media (max-width: 460px) {
  .devices {
    grid-template-columns: 1fr;
  }
  .device.wide,
  .device.colch {
    grid-column: auto;
  }
  .dev-ico {
    width: 36px;
    height: 36px;
  }
}
</style>
