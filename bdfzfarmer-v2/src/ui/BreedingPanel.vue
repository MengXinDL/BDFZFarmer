<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { useUiStore } from '@/stores/ui'
import { getSpecies } from '@/game/config/species'
import { CROSS_KNOWLEDGE_COST, TRIAL_BUILD_COST, harvestSeedCount } from '@/game/core/breed'
import { effectiveFertility, pollenFertile } from '@/game/core/genetics'
import { fieldPlantIds } from '@/game/core/plants'
import type { PlantState } from '@/game/core/types'
import AppIcon from './AppIcon.vue'
import { fmtAmount } from '@/game/config/format'

const game = useGameStore()
const ui = useUiStore()

const mode = ref<'main' | 'father' | 'recurrent'>('main')
watch(
  () => ui.breedPlantId,
  () => {
    mode.value = 'main'
  },
)

const mother = computed<PlantState | undefined>(() =>
  ui.breedPlantId ? game.plants[ui.breedPlantId] : undefined,
)

// ---------- 总览（HUD「育种」入口）：列出可留种母本与试验田 ----------
interface HubPlantRow {
  id: string
  name: string
  sub: string
  blocked: string
}
interface HubTrialRow {
  x: number
  y: number
  level: number
  planted: number
  total: number
}
const hubPlants = computed<HubPlantRow[]>(() => {
  const rows: HubPlantRow[] = []
  const pushRow = (p: PlantState, pos: string) => {
    const sp = getSpecies(p.speciesId)
    let blocked = ''
    if (p.stage !== 'mature' || p.growth < 1) {
      blocked = `未成熟（${Math.floor(p.growth * 100)}%）`
    } else if (p.seedHarvested) {
      blocked = '已留过种（每株一次，可作父本/轮回亲本）'
    } else if (!p.phenotype || p.phenotype.fertilityProb <= 0) {
      blocked = '不育，不能作母本'
    }
    rows.push({
      id: p.id,
      name: `${sp.name} #${p.id}`,
      sub: `${pos} · 纯度 ${p.purity}% · 第 ${p.generation} 代 · ${
        p.stage === 'mature' ? '成熟' : '生长期'
      } · 株高 ${p.phenotype ? Math.round(p.phenotype.height) : '—'}cm`,
      blocked,
    })
  }
  for (const f of game.ownedFields) {
    if (f.use === 'crop') {
      for (const id of fieldPlantIds(f)) {
        const p = game.plants[id]
        if (p) pushRow(p, `(${f.x},${f.y}) 单元位${(p.slotInField ?? 0) + 1}`)
      }
    } else if (f.use === 'trial' && f.trial) {
      for (const plot of f.trial.plots) {
        for (const id of plot.plantIds) {
          const p = game.plants[id]
          if (p) pushRow(p, `试验田 (${f.x},${f.y}) 小区 ${plot.index + 1}（约 1 万株群体）`)
        }
      }
    } else if (f.use === 'lab' && f.lab) {
      const beds = f.lab.smallField?.beds ?? []
      beds.forEach((id, i) => {
        const p = id ? game.plants[id] : undefined
        if (p) pushRow(p, `实验室小田地 (${f.x},${f.y}) 床位 ${i + 1}`)
      })
    }
  }
  return rows
})
const hubTrials = computed<HubTrialRow[]>(() =>
  game.ownedFields
    .filter((f) => f.use === 'trial' && f.trial)
    .map((f) => ({
      x: f.x,
      y: f.y,
      level: f.trial!.level,
      planted: f.trial!.plots.filter((p) => p.plantIds.length > 0).length,
      total: f.trial!.plots.length,
    })),
)

function backToHub() {
  mode.value = 'main'
  ui.breedPlantId = null
  ui.breedHub = true
}
function openTrialAt(x: number, y: number) {
  ui.closeBreed()
  ui.openTrialPanel(x, y)
}
const species = computed(() => (mother.value ? getSpecies(mother.value.speciesId) : undefined))
const ph = computed(() => mother.value?.phenotype)
const motherLot = computed(() => (mother.value ? game.lots[mother.value.lotId] : undefined))

const originLabel: Record<string, string> = {
  self: '自交后代',
  cross: '杂交后代',
  backcross: '回交后代',
  dh: '单倍体加倍',
  mutagen: '诱变',
  transgenic: '转基因',
  fusion: '体细胞融合',
  clone: '组培无性系',
  import: '野生引种',
}

const fertilityText = computed(() => {
  const m = mother.value
  if (!m || !ph.value) return ''
  const eff = effectiveFertility(m.genotype, m.fertilityProb)
  if (eff <= 0) return '倍性不育'
  return `结实率 ${Math.round(ph.value.fertilityProb * 100)}%`
})

const pollenOk = computed(() =>
  mother.value ? pollenFertile(mother.value.genotype, mother.value.cytoplasm) : false,
)

const selfBlock = computed(() => {
  const m = mother.value
  if (!m) return '找不到这株作物'
  if (m.stage !== 'mature' || m.growth < 1) return '还没成熟，成熟后才能留种'
  if (m.seedHarvested) return '这株已经留过种了（每株只能收一次）'
  if (!pollenOk.value) return '这株花粉不育（CMS/ms），不能自交，只能作母本'
  if (ph.value && ph.value.fertilityProb <= 0) return '这株不育，不能留种'
  return ''
})

const seedsText = computed(() => {
  const m = mother.value
  return m ? harvestSeedCount(m) : 0
})

interface Candidate {
  plant: PlantState
  name: string
  sub: string
  blocked: string
}

const candidates = computed<Candidate[]>(() => {
  const m = mother.value
  if (!m || mode.value === 'main') return []
  const out: Candidate[] = []
  for (const p of Object.values(game.plants)) {
    if (p.id === m.id) continue
    if (!p.inTrial && !p.inLabBed) continue
    if (p.stage !== 'mature' || p.growth < 1) continue
    const sp = getSpecies(p.speciesId)
    let blocked = ''
    if (p.speciesId !== m.speciesId) blocked = '不同物种（远缘杂交需实验室幼胚拯救）'
    else if (!pollenFertile(p.genotype, p.cytoplasm)) blocked = '花粉不育，不能提供花粉'
    else if (Math.floor(game.knowledge) < CROSS_KNOWLEDGE_COST) {
      blocked = `知识不够（需 ${CROSS_KNOWLEDGE_COST}，还差 ${CROSS_KNOWLEDGE_COST - Math.floor(game.knowledge)}）`
    }
    out.push({
      plant: p,
      name: `${sp.name} #${p.id}`,
      sub: `纯度 ${p.purity}% · 第 ${p.generation} 代 · 株高 ${p.phenotype.height.toFixed(0)}cm${
        p.inTrial ? ' · 试验田小区' : p.inLabBed ? ' · 实验室小田地' : ''
      }`,
      blocked,
    })
  }
  return out.sort((a, b) => a.plant.id.localeCompare(b.plant.id, undefined, { numeric: true }))
})

function close() {
  ui.closeBreed()
}

function doSelf() {
  const m = mother.value
  if (!m) return
  const res = game.selfHarvest(m.id)
  if (!res.ok) ui.toast(res.reason ?? '自交失败', 'warn')
  else close()
}

function pickFather(p: PlantState) {
  const m = mother.value
  if (!m) return
  const res =
    mode.value === 'recurrent'
      ? game.backcrossHarvest(m.id, p.id)
      : game.crossHarvest(m.id, p.id)
  if (!res.ok) ui.toast(res.reason ?? '杂交失败', 'warn')
  else close()
}
</script>

<template>
  <div v-if="mother || ui.breedHub" class="mask" @click.self="close">
    <section class="breed-panel farm-panel" role="dialog" aria-label="育种台">
      <div class="head">
        <div class="title"><AppIcon name="sprout" :size="20" /> 育种台{{ mother ? '' : ' · 总览' }}</div>
        <button class="close" type="button" aria-label="关闭育种台" @click="close">
          <AppIcon name="close" :size="14" />
        </button>
      </div>

      <!-- 总览：可留种母本 + 试验田 -->
      <template v-if="!mother">
        <div class="hub-sec">
          <div class="hub-h">可留种母本</div>
          <div v-if="hubPlants.length" class="cand-list">
            <button
              v-for="r in hubPlants"
              :key="r.id"
              class="cand"
              type="button"
              :disabled="!!r.blocked"
              :title="r.blocked"
              @click="ui.openBreed(r.id)"
            >
              <span class="cand-main">
                <b>{{ r.name }}</b>
                <em>{{ r.sub }}</em>
                <i v-if="r.blocked" class="cand-block">{{ r.blocked }}</i>
              </span>
              <span class="cand-go">进入</span>
            </button>
          </div>
          <p v-else class="empty">田里还没有作物——选一块空地「种植」，成熟后可自交 / 杂交 / 回交。</p>
        </div>
        <div class="hub-sec">
          <div class="hub-h">试验田</div>
          <div v-if="hubTrials.length" class="cand-list">
            <button
              v-for="t in hubTrials"
              :key="`${t.x},${t.y}`"
              class="cand"
              type="button"
              @click="openTrialAt(t.x, t.y)"
            >
              <span class="cand-main">
                <b>试验田 Lv{{ t.level }} · ({{ t.x }}, {{ t.y }})</b>
                <em>已播小区 {{ t.planted }}/{{ t.total }} · 品比散点 / 留种</em>
              </span>
              <span class="cand-go">打开</span>
            </button>
          </div>
          <p v-else class="empty">
            还没有试验田——选一块空地建「试验田」（¥{{ fmtAmount(TRIAL_BUILD_COST) }}），在小区里做品比与品系杂交。
          </p>
        </div>
        <p class="hub-tip">也可以直接点地图上的成熟作物 →「育种」，或点试验田 →「试验田」。</p>
      </template>

      <template v-else>
        <button v-if="ui.breedHub" class="back-btn hub-back" type="button" @click="backToHub">
          ← 返回育种总览
        </button>
      <div class="mother">
        <span class="m-ico"><AppIcon name="sprout" :size="22" /></span>
        <div class="m-main">
          <div class="m-line1">
            <b>{{ species?.name }} #{{ mother.id }}</b>
            <span class="badge" :class="mother.purity >= 100 ? 'is-pure' : mother.purity >= 80 ? 'is-near' : 'is-mix'">
              纯度 {{ mother.purity }}%
            </span>
          </div>
          <div class="m-line2">
            {{ originLabel[motherLot?.origin ?? 'import'] ?? '引种' }} · 第 {{ mother.generation }} 代 ·
            {{ fertilityText }}
            <template v-if="!pollenOk"> · 花粉不育</template>
            <template v-if="mother.backgroundRecovery !== undefined">
              · 轮回背景 {{ Math.round(mother.backgroundRecovery * 100) }}%
            </template>
          </div>
          <div v-if="mother.inTrial || mother.inLabBed" class="m-line2">
            {{ mother.inTrial ? '来自试验田小区（品系群体）' : `来自实验室小田地 床位 ${(mother.labBed ?? 0) + 1}` }}
          </div>
        </div>
      </div>

      <template v-if="mode === 'main'">
        <div class="op-list">
          <button
            class="op farm-btn farm-btn--green"
            type="button"
            :disabled="!!selfBlock"
            :title="selfBlock || '同一株自己授粉留种'"
            @click="doSelf"
          >
            <span class="op-main">
              <b>自交留种</b>
              <em>{{ selfBlock || `≈ ${seedsText} 粒 · 杂合位点逐代纯合，纯度上升` }}</em>
            </span>
          </button>
          <button
            class="op farm-btn"
            type="button"
            :disabled="!!selfBlock"
            :title="selfBlock || '另选一株成熟父本授粉'"
            @click="mode = 'father'"
          >
            <span class="op-main">
              <b>杂交（选父本）</b>
              <em>母本 #{{ mother.id }} × 父本 → F1 · 消耗 {{ CROSS_KNOWLEDGE_COST }} 知识</em>
            </span>
          </button>
          <button
            class="op farm-btn farm-btn--cream"
            type="button"
            :disabled="!!selfBlock"
            :title="selfBlock || '与轮回亲本回交，背景回收率递增'"
            @click="mode = 'recurrent'"
          >
            <span class="op-main">
              <b>回交（选轮回亲本）</b>
              <em>后代轮回背景 50% → 75% → 87.5% … 逐代逼近 · 消耗 {{ CROSS_KNOWLEDGE_COST }} 知识</em>
            </span>
          </button>
        </div>
        <p v-if="selfBlock" class="blocked">{{ selfBlock }}</p>
      </template>

      <template v-else>
        <div class="pick-head">
          <button class="back-btn" type="button" @click="mode = 'main'">← 返回</button>
          <span>{{ mode === 'father' ? '选一株成熟植株作父本' : '选一株成熟植株作轮回亲本' }}</span>
        </div>
        <div v-if="candidates.length" class="cand-list">
          <button
            v-for="c in candidates"
            :key="c.plant.id"
            class="cand"
            type="button"
            :disabled="!!c.blocked"
            :title="c.blocked"
            @click="pickFather(c.plant)"
          >
            <span class="cand-main">
              <b>{{ c.name }}</b>
              <em>{{ c.sub }}</em>
              <i v-if="c.blocked" class="cand-block">{{ c.blocked }}</i>
            </span>
            <span class="cand-go">选它</span>
          </button>
        </div>
        <p v-else class="empty">田里没有其它成熟植株——先种几株、等到成熟再来。</p>
      </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 66;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(24, 30, 42, 0.42);
  font-family: var(--font-game);
}
.breed-panel {
  width: min(470px, 100%);
  max-height: 80dvh;
  overflow-y: auto;
  padding: 14px 16px 16px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 900;
  color: var(--brown-800);
}
.close {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 13px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  box-shadow: 0 3px 0 var(--brown-700);
  color: var(--brown-800);
  cursor: pointer;
}
.close:active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 var(--brown-700);
}
.mother {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 10px 0;
  padding: 8px 10px 8px 8px;
  border-radius: 16px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf5, #fff1d4);
}
.m-ico {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  border: 2px solid #6aae3c;
  background: linear-gradient(180deg, #eafbc9, #b7ea83);
}
.m-main {
  min-width: 0;
  flex: 1;
}
.m-line1 {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 14px;
  color: var(--brown-800);
}
.m-line1 b {
  font-weight: 900;
}
.m-line2 {
  margin-top: 2px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.45;
}
.badge {
  display: inline-flex;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  border: 1.5px solid;
  white-space: nowrap;
}
.badge.is-pure {
  background: #e3f9d2;
  border-color: #6aae3c;
  color: #2f6d19;
}
.badge.is-near {
  background: #fff3c4;
  border-color: #d9a11a;
  color: #7a5200;
}
.badge.is-mix {
  background: #ffe1d6;
  border-color: #e08a6c;
  color: #8c2e14;
}
.op-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.op.farm-btn {
  width: 100%;
  height: auto;
  min-height: 56px;
  padding: 8px 12px;
  text-align: left;
  justify-content: flex-start;
}
.op-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  line-height: 1.35;
  white-space: normal;
}
.op-main b {
  font-size: 14px;
  font-weight: 900;
}
.op-main em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 700;
  opacity: 0.78;
}
.blocked {
  margin: 8px 0 0;
  padding: 2px 9px;
  border-radius: 8px;
  background: var(--red-100, #ffe5dc);
  border: 1.5px solid #f0a28c;
  color: #a13320;
  font-size: 11px;
  font-weight: 800;
  line-height: 1.55;
}
.pick-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  color: var(--ink-soft);
}
.back-btn {
  min-height: 34px;
  padding: 0 10px;
  border-radius: 11px;
  border: 2px solid var(--brown-700);
  background: linear-gradient(180deg, #fff8e6, #ffe7b8);
  box-shadow: 0 2px 0 var(--brown-700);
  color: var(--brown-800);
  font-weight: 800;
  font-size: 12px;
  cursor: pointer;
}
.cand-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.cand {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 54px;
  padding: 7px 10px;
  border-radius: 15px;
  border: 2px solid var(--brown-500);
  background: linear-gradient(180deg, #fffdf5, #fff1d4);
  box-shadow: 0 3px 0 rgba(122, 74, 34, 0.55);
  text-align: left;
  cursor: pointer;
}
.cand:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.cand:not(:disabled):active {
  transform: translateY(2px);
  box-shadow: 0 1px 0 rgba(122, 74, 34, 0.55);
}
.cand-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}
.cand-main b {
  font-size: 13px;
  font-weight: 900;
  color: var(--brown-800);
}
.cand-main em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.4;
}
.cand-block {
  font-style: normal;
  font-size: 10px;
  font-weight: 800;
  color: #a13320;
}
.cand-go {
  flex: none;
  padding: 4px 10px;
  border-radius: 10px;
  background: linear-gradient(180deg, #8ed957, #59b62f);
  border: 1.5px solid #2c731b;
  color: #fff;
  font-size: 11.5px;
  font-weight: 900;
}
.empty {
  margin: 10px 0 2px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.5;
}
.hub-sec {
  margin-top: 10px;
}
.hub-h {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 900;
  color: var(--brown-800);
  letter-spacing: 0.3px;
}
.hub-tip {
  margin: 12px 0 0;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink-soft);
  line-height: 1.5;
}
.hub-back {
  margin-top: 8px;
}
@media (max-width: 860px), (max-height: 500px) {
  .mask {
    align-items: flex-end;
    padding: 0;
  }
  .breed-panel {
    width: 100%;
    max-height: 82dvh;
    border-radius: 22px 22px 0 0;
    padding: 14px calc(var(--safe-right) + 14px) calc(var(--safe-bottom) + 16px)
      calc(var(--safe-left) + 14px);
  }
}
</style>
