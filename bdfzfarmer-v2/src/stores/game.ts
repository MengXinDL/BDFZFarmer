import { defineStore } from 'pinia'
import {
  cellInfo,
  cellKey,
  createInitialState,
  frontierCells,
  grantReward,
  guideStepDef,
  guideStepIndex,
  GUIDE_STEPS,
  isFrontier,
  makeField,
  nextGuideStep,
  remainingGuideReward,
  type CellInfo,
  type GameState,
  type GuideStepId,
  type TutorialState,
} from '@/game/core/state'
import { clearSave, loadGame, saveGame } from '@/game/core/save'
import {
  advanceGame,
  computePlantPhenotype,
  fastForwardPlant as fastForwardPlantCore,
  harvestField as harvestFieldCore,
  fieldPlantIds,
  knowledgePerSec as calcKnowledgePerSec,
  moneyPerSec as calcMoneyPerSec,
  plantFromLot,
  removePlantFromField,
  sellLotSeeds as sellLotSeedsCore,
  setFieldAutoSow as setFieldAutoSowCore,
  setFieldSeedRetention as setFieldSeedRetentionCore,
  totalSeeds,
  type FastForwardResult,
  type HarvestFieldResult,
  type PlantResult,
} from '@/game/core/plants'
import { getSpecies } from '@/game/config/species'
import { DEFAULT_NICKNAME } from '@/game/config/mentor'
import { introduceGermplasm as introduceGermplasmCore } from '@/game/core/germplasm'
import { SCENE_TIME_SCALE, offlineEffectiveSeconds } from '@/game/core/time'
import {
  buildLab as buildLabCore,
  upgradeLab as upgradeLabCore,
  setLabRecipe as setLabRecipeCore,
  setLabSettings as setLabSettingsCore,
  inoculateCulture,
  changeCultureMedium,
  fastForwardCulture as fastForwardCultureCore,
  discardCulture,
  colchicineCulture,
  transplantCulture as transplantCultureCore,
  STAGE_LABEL,
  RECIPES,
  type ColchicineResult,
  type FastForwardCultureResult,
  type InoculateOptions,
  type InoculateResult,
  type LabActionResult,
  type LabBuildResult,
  type TransplantResult,
  type TransplantTarget,
} from '@/game/core/lab'
import { NEXT_TASK, TASK_REWARDS, taskProgress } from '@/game/core/tasks'
import {
  backcrossPlantLots,
  buildTrial as buildTrialCore,
  crossPlantLots,
  moveTrialPlant as moveTrialPlantCore,
  plantInPlot as plantInPlotCore,
  plantInSmallField as plantInSmallFieldCore,
  promoteTrialLot as promoteTrialLotCore,
  selfPlantLot,
  upgradeTrial as upgradeTrialCore,
  type LotHarvestResult,
  type PlotResult,
  type TrialBuildResult,
  plotLabel,
} from '@/game/core/breed'
import type { TaskId } from '@/game/core/state'
import type { MediumRecipe } from '@/game/core/types'
import { useUiStore } from './ui'
import { fmtAmount } from '@/game/config/format'

function formatSpan(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} 秒`
  if (seconds < 3600) return `${Math.round(seconds / 60)} 分钟`
  return `${(seconds / 3600).toFixed(1)} 小时`
}

function recipeName(recipe: keyof typeof RECIPES): string {
  return RECIPES[recipe]?.name ?? recipe
}

export const useGameStore = defineStore('game', {
  state: (): GameState => loadGame() ?? createInitialState(),

  getters: {
    ownedFields(state) {
      return Object.values(state.fields)
        .filter((f) => f.unlocked)
        .sort((a, b) => a.y - b.y || a.x - b.x)
    },
    frontierInfos(state): CellInfo[] {
      return frontierCells(state).map((c) => cellInfo(state, c.x, c.y))
    },
    frontierSet(state): Set<string> {
      return new Set(frontierCells(state).map((c) => cellKey(c.x, c.y)))
    },
    currentCenter(state) {
      return state.centers.find((c) => c.id === state.currentCenterId) ?? state.centers[0]!
    },
    guideDef(state) {
      return guideStepDef(state.tutorial.guideStep)
    },
    guideIndex(state) {
      return guideStepIndex(state.tutorial.guideStep)
    },
    guideStepCount() {
      return GUIDE_STEPS.length
    },
    // ---------- M2 派生数据 ----------
    totalSeeds(state): number {
      return totalSeeds(state)
    },
    knowledgePerSec(state): number {
      return calcKnowledgePerSec(state)
    },
    moneyPerSec(state): number {
      return calcMoneyPerSec(state)
    },
    gameDay(state): number {
      return Math.floor(state.gameTimeDays) + 1
    },
  },

  actions: {
    persist() {
      // 存盘时记下当前时刻，避免下次进入把在线时间又算成离线
      this.lastTickAt = Date.now()
      saveGame(this.$state as GameState)
    },

    setNickname(name: string) {
      const n = name.trim().slice(0, 12)
      this.dialogue.nickname = n || DEFAULT_NICKNAME
      this.persist()
    },

    markIntroDone() {
      this.tutorial.introDone = true
      this.persist()
    },

    markSeen(lineId: string) {
      if (!this.dialogue.seen.includes(lineId)) this.dialogue.seen.push(lineId)
      this.persist()
    },

    recordChoice(choiceId: string, label: string) {
      this.dialogue.choices[choiceId] = label
      this.persist()
    },

    setDialogueFrequency(freq: GameState['settings']['dialogueFrequency']) {
      this.settings.dialogueFrequency = freq
      this.persist()
    },

    /** 设置里的「成熟自动收割」开关：关（默认）熟了留田里等玩家点「收割」；开则熟一株收一株 */
    setAutoHarvest(on: boolean) {
      if (this.settings.autoHarvest === on) return
      this.settings.autoHarvest = on
      const ui = useUiStore()
      ui.toast(
        on ? '自动收割已打开 · 熟了自动收' : '自动收割已关 · 熟了选中田地按「收割」',
        'info',
      )
      this.persist()
    },

    cycleSpeed() {
      this.userSpeed = this.userSpeed === 1 ? 2 : this.userSpeed === 2 ? 4 : 1
      this.persist()
    },

    // ---------- 引导模式 ----------
    completeGuideStep(id: GuideStepId): boolean {
      if (this.tutorial.mode !== 'guided' || this.tutorial.guideStep !== id) return false
      if (!this.tutorial.guideRewarded.includes(id)) {
        grantReward(this, guideStepDef(id).reward)
        this.tutorial.guideRewarded.push(id)
      }
      const next = nextGuideStep(id)
      const ui = useUiStore()
      if (next) {
        this.tutorial.guideStep = next
        ui.playDialogue([`guide-${next}`], { liteSkip: true, replaceGuide: true })
      } else {
        // 引导完成 → 任务模式
        this.tutorial.mode = 'task'
        this.tutorial.tasks.T1 = 'active'
        ui.playDialogue(['guide-done'], { liteSkip: true, replaceGuide: true })
        ui.toast('引导完成 · 已解锁任务 T1', 'success')
      }
      this.persist()
      return true
    },

    skipGuide(opts: { silent?: boolean } = {}): void {
      if (this.tutorial.mode !== 'guided') return
      const rest = remainingGuideReward(this.tutorial)
      grantReward(this, rest)
      const all = GUIDE_STEPS.map((s) => s.id)
      for (const id of all) if (!this.tutorial.guideRewarded.includes(id)) this.tutorial.guideRewarded.push(id)
      this.tutorial.mode = 'task'
      this.tutorial.guideSkipped = true
      this.tutorial.tasks.T1 = 'active'
      const ui = useUiStore()
      if (!opts.silent) {
        ui.playDialogue(['guide-skip-follow'], { liteSkip: false, replaceGuide: true, replaceAll: true })
      }
      ui.toast('已跳过引导 · 奖励已全部照发', 'info')
      this.persist()
    },

    notifyPan(): void {
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'pan') this.completeGuideStep('pan')
    },

    notifyZoom(): void {
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'zoom') this.completeGuideStep('zoom')
    },

    onCellSelected(x: number, y: number): void {
      if (
        this.tutorial.mode === 'guided' &&
        this.tutorial.guideStep === 'select-origin' &&
        x === 0 &&
        y === 0
      ) {
        this.completeGuideStep('select-origin')
      }
    },

    onPlantCardOpened(_plantId: string): void {
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'view-card') {
        this.completeGuideStep('view-card')
      }
    },

    // ---------- 买地 ----------
    buyCell(x: number, y: number): { ok: boolean; reason?: string; price?: number } {
      const key = cellKey(x, y)
      if (this.fields[key]) return { ok: false, reason: '这块浮岛已经属于你了' }
      if (!isFrontier(this.fields, x, y)) {
        return { ok: false, reason: '只能买下与已解锁浮岛相邻的地块' }
      }
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep !== 'buy-neighbor') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const info = cellInfo(this, x, y)
      if (Math.floor(this.money) < info.price) {
        return { ok: false, reason: `经费不够，还差 ¥${fmtAmount(info.price - Math.floor(this.money))}` }
      }
      this.money -= info.price
      this.fields[key] = makeField(this.worldSeed, x, y, Date.now())
      this.seq.field += 1
      this.persist()
      const ui = useUiStore()
      ui.toast(`已买下浮岛 (${x}, ${y}) · ${info.info.name}`, 'success')
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'buy-neighbor') {
        this.completeGuideStep('buy-neighbor')
      }
      return { ok: true, price: info.price }
    },

    // ---------- M2：种植 / 试验站 / 快进 ----------
    plantSeed(x: number, y: number, lotId: string): PlantResult {
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep !== 'plant-seed') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = plantFromLot(this.$state as GameState, x, y, lotId)
      if (!res.ok) return res
      const ui = useUiStore()
      const plant = res.plantId ? this.plants[res.plantId] : undefined
      const species = plant ? getSpecies(plant.speciesId) : undefined
      ui.toast(`种下 1 单元${species ? `（${species.name}，约 ${species.plantsPerUnit ?? 1000} 株）` : ''}`, 'success')
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'plant-seed' && plant) {
        // 引导期福利：自动快进到成熟，方便下一步看单株卡
        plant.growth = 1
        plant.stage = 'mature'
        plant.phenotype = computePlantPhenotype(this.$state as GameState, plant)
        ui.toast('引导期自动快进 · 已成熟', 'info')
        this.completeGuideStep('plant-seed')
      }
      this.persist()
      return res
    },

    /** 一次播多单元（按每亩播种量方案快捷播；逐粒扣种，每粒长成独立一单元，填本格空单元位） */
    sowMany(x: number, y: number, lotId: string, n: number): PlantResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导期先亲手种 1 株（按引导走）' }
      }
      let planted = 0
      for (let i = 0; i < n; i++) {
        const res = plantFromLot(this.$state as GameState, x, y, lotId)
        if (!res.ok) {
          if (planted === 0) return res
          break
        }
        planted += 1
      }
      if (planted > 0) {
        const ui = useUiStore()
        ui.toast(`种下 ${planted} 粒 · 占 ${planted} 个单元（本格 ${fieldPlantIds(this.fields[cellKey(x, y)]).length}/16 单元）`, 'success')
        this.persist()
      }
      return { ok: planted > 0, reason: planted > 0 ? undefined : '没有可播的种子或空位' }
    },

    removePlant(x: number, y: number): boolean {
      if (this.tutorial.mode === 'guided') {
        useUiStore().toast(`先完成当前引导步骤：${this.guideDef.title}`, 'warn')
        return false
      }
      const field = this.fields[cellKey(x, y)]
      const ids = fieldPlantIds(field)
      const ok = removePlantFromField(this.$state as GameState, x, y)
      if (ok) {
        const ui = useUiStore()
        if (ui.plantCardId && ids.includes(ui.plantCardId)) ui.closePlantCard()
        ui.toast(`已铲除本格 ${ids.length} 个作物单元`, 'info')
        this.persist()
      }
      return ok
    },

    /** 间苗：移除本格最后播下的 1 个单元（降密度，降低病虫害与倒伏风险） */
    thinField(x: number, y: number): { ok: boolean; reason?: string; removedId?: string; left?: number } {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const field = this.fields[cellKey(x, y)]
      const ids = fieldPlantIds(field)
      if (!ids.length) return { ok: false, reason: '本格没有可间苗的作物' }
      const seqOf = (id: string) => Number.parseInt(id.replace(/^p/, ''), 10) || 0
      const removedId = ids.reduce((a, b) => (seqOf(b) > seqOf(a) ? b : a))
      const ok = removePlantFromField(this.$state as GameState, x, y, removedId)
      if (ok) {
        const ui = useUiStore()
        if (ui.plantCardId === removedId) ui.closePlantCard()
        const left = fieldPlantIds(this.fields[cellKey(x, y)]).length
        ui.toast(`间苗：移除 #${removedId}，本格剩 ${left}/16 单元/亩`, 'info')
        this.persist()
      }
      return { ok, removedId, left: fieldPlantIds(this.fields[cellKey(x, y)]).length }
    },

    /** 手动收割：把本格成熟株一次收掉（卖粮 + 留种）；引导「收第一茬」步骤靠它完成 */
    harvestField(x: number, y: number): HarvestFieldResult {
      if (this.tutorial.mode === 'guided' && this.tutorial.guideStep !== 'harvest-crop') {
        return {
          ok: false,
          reason: `先完成当前引导步骤：${this.guideDef.title}`,
          harvested: 0,
          soldMoney: 0,
          seedsRetained: 0,
          autoSown: 0,
          plantIds: [],
        }
      }
      const res = harvestFieldCore(this.$state as GameState, x, y)
      if (res.ok) {
        const ui = useUiStore()
        const seedPart = res.seedsRetained > 0 ? ` · 留种 ${res.seedsRetained} 粒${res.autoSown ? '（已回播）' : ''}` : ''
        ui.toast(`收割 ${res.harvested} 株 · 售粮 +¥${fmtAmount(res.soldMoney)}${seedPart}`, 'success')
        if (this.tutorial.mode === 'guided' && this.tutorial.guideStep === 'harvest-crop') {
          this.completeGuideStep('harvest-crop')
        }
        this.persist()
      } else if (res.reason) {
        useUiStore().toast(res.reason, 'warn')
      }
      return res
    },

    /** 快进本格全部未成熟植株（逐株收费/用券；环境不适的跳过） */
    fastForwardField(x: number, y: number): { ok: boolean; reason?: string; matured?: number; paid?: number; tickets?: number } {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导期会免费自动快进，先按引导走' }
      }
      const field = this.fields[cellKey(x, y)]
      const ids = fieldPlantIds(field)
      if (!ids.length) return { ok: false, reason: '本格没有作物' }
      let matured = 0
      let paid = 0
      let tickets = 0
      let failReason = ''
      for (const id of ids) {
        const p = this.plants[id]
        if (!p || p.stage === 'mature' || p.stage === 'dead') continue
        const res = fastForwardPlantCore(this.$state as GameState, id)
        if (res.ok) {
          matured += 1
          if (res.usedTicket) tickets += 1
          else paid += res.cost ?? 0
        } else if (!failReason) {
          failReason = res.reason ?? '快进失败'
        }
      }
      if (matured === 0) return { ok: false, reason: failReason || '没有可快进的植株' }
      const parts: string[] = []
      if (tickets > 0) parts.push(`用券 ${tickets} 张`)
      if (paid > 0) parts.push(`花 ¥${fmtAmount(paid)}`)
      useUiStore().toast(`快进 ${matured} 株成熟${parts.length ? `（${parts.join(' · ')}）` : ''}`, 'success')
      this.persist()
      return { ok: true, matured, paid, tickets }
    },

    fastForwardPlant(plantId: string): FastForwardResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导期会免费自动快进，先按引导走' }
      }
      const res = fastForwardPlantCore(this.$state as GameState, plantId)
      if (res.ok) {
        useUiStore().toast(
          res.usedTicket ? '用掉 1 张快进券，作物成熟了' : `花 ¥${fmtAmount(res.cost ?? 0)} 快进，作物成熟了`,
          'success',
        )
        this.persist()
      }
      return res
    },

    // ---------- 任务结算（M2：T1 可结算） ----------
    claimTask(id: TaskId): { ok: boolean; reason?: string } {
      if (this.tutorial.tasks[id] !== 'active') {
        return { ok: false, reason: id === 'T1' ? '任务尚未激活' : '该任务尚未开放' }
      }
      const progress = taskProgress(this.$state as GameState, id)
      if (!progress) return { ok: false, reason: '该任务尚未实现' }
      if (!progress.ready) return { ok: false, reason: '任务目标还没全部完成' }
      const reward = TASK_REWARDS[id]
      if (reward) grantReward(this, reward)
      this.tutorial.tasks[id] = 'done'
      const next = NEXT_TASK[id]
      if (next && this.tutorial.tasks[next] === 'locked') this.tutorial.tasks[next] = 'active'
      const ui = useUiStore()
      ui.toast(`任务 ${id} 已完成 · 奖励已结算${next ? ` · 已解锁 ${next}` : ''}`, 'success')
      this.persist()
      return { ok: true }
    },

    // ---------- M3：育种与试验田 ----------
    selfHarvest(plantId: string): LotHarvestResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导完成后才能留种' }
      }
      const inBed = !!this.plants[plantId]?.inLabBed
      const res = selfPlantLot(this.$state as GameState, plantId)
      if (res.ok) {
        const ui = useUiStore()
        const variants = res.lotIds?.length ?? 0
        ui.toast(
          `自交留种：收 ${res.seeds} 粒${variants > 1 ? ` · 分离出 ${variants} 种基因型批次` : ''}，${inBed ? '已入主种子库' : '已入本试验田种子池（可投产后进主库）'}`,
          'success',
        )
        this.persist()
      }
      return res
    },

    crossHarvest(motherId: string, fatherId: string): LotHarvestResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导完成后才能杂交' }
      }
      const res = crossPlantLots(this.$state as GameState, motherId, fatherId)
      if (res.ok) {
        const ui = useUiStore()
        if (res.embryo) {
          ui.toast(
            `远缘杂交：幼胚已送入 (${res.labX},${res.labY}) 实验室培养架（幼胚拯救 #${res.cultureId}）· 进实验室继续`,
            'success',
          )
          this.persist()
          return res
        }
        const variants = res.lotIds?.length ?? 0
        const inBed = !!this.plants[motherId]?.inLabBed
        ui.toast(
          `杂交成功：收 ${res.seeds} 粒 F1${variants > 1 ? ` · ${variants} 个基因型批次` : ''}，${inBed ? '已入主种子库' : '已入本试验田种子池（可投产后进主库）'}`,
          'success',
        )
        this.persist()
      }
      return res
    },

    backcrossHarvest(motherId: string, recurrentId: string): LotHarvestResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导完成后才能回交' }
      }
      const res = backcrossPlantLots(this.$state as GameState, motherId, recurrentId)
      if (res.ok) {
        const ui = useUiStore()
        const bg = res.lotIds?.length
          ? this.lots[res.lotIds[0]!]?.backgroundRecovery
          : undefined
        const inBed = !!this.plants[motherId]?.inLabBed
        ui.toast(
          `回交成功：收 ${res.seeds} 粒${bg ? ` · 轮回亲本背景约 ${Math.round(bg * 100)}%` : ''}，${inBed ? '已入主种子库' : '已入本试验田种子池（可投产后进主库）'}`,
          'success',
        )
        this.persist()
      }
      return res
    },

    buildTrial(x: number, y: number): TrialBuildResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = buildTrialCore(this.$state as GameState, x, y)
      if (res.ok) {
        const ui = useUiStore()
        ui.toast('试验田建好了 · 可在小区里播种做品比/单株选择', 'success')
        ui.mentorTip('tip-trial-purpose')
        this.persist()
      } else if (res.reason?.includes('实验室')) {
        useUiStore().mentorTip('tip-trial-lab')
      }
      return res
    },

    upgradeTrial(x: number, y: number): TrialBuildResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = upgradeTrialCore(this.$state as GameState, x, y)
      if (res.ok) {
        const level = this.fields[cellKey(x, y)]?.trial?.level ?? 2
        useUiStore().toast(`试验田升到 Lv${level} · 小区数翻倍`, 'success')
        this.persist()
      }
      return res
    },

    plantInPlot(x: number, y: number, plotIndex: number, lotId: string): PlotResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = plantInPlotCore(this.$state as GameState, x, y, plotIndex, lotId)
      if (res.ok) {
        const plot = this.fields[cellKey(x, y)]?.trial?.plots.find((p) => p.index === plotIndex)
        const lot = this.lots[lotId]
        const sp = lot ? getSpecies(lot.speciesId) : undefined
        useUiStore().toast(
          `${plot ? plotLabel(plotIndex) : ''} 小区播下 1 粒${sp?.name ?? ''} → 品系群体（约 1 万株）`,
          'success',
        )
        this.persist()
      }
      return res
    },

    /** 实验室小田地单株床位播种：1 粒种子 → 1 株（保留个体差异，可选变异单株扩繁） */
    setFieldRetention(x: number, y: number, rate: number): { ok: boolean; reason?: string; retention?: number } {
      const res = setFieldSeedRetentionCore(this.$state as GameState, x, y, rate)
      if (res.ok) this.persist()
      return res
    },

    setFieldAutoSow(x: number, y: number, on: boolean): { ok: boolean; reason?: string; autoSow?: boolean } {
      const res = setFieldAutoSowCore(this.$state as GameState, x, y, on)
      if (res.ok) this.persist()
      return res
    },

    sellSeeds(lotId: string, count?: number): { ok: boolean; reason?: string; seeds?: number; money?: number; price?: number } {
      const res = sellLotSeedsCore(this.$state as GameState, lotId, count)
      if (res.ok) {
        const lot = this.lots[lotId]
        const sp = lot ? getSpecies(lot.speciesId) : undefined
        useUiStore().toast(`卖出 ${res.seeds} 粒${sp?.name ?? ''}种子，+¥${fmtAmount(res.money ?? 0)}`, 'success')
        this.persist()
      }
      return res
    },

    introduceSpecies(speciesId: string): { ok: boolean; reason?: string; lotId?: string; seeds?: number } {
      const res = introduceGermplasmCore(this.$state as GameState, speciesId)
      if (res.ok) {
        const sp = getSpecies(speciesId)
        useUiStore().toast(`已引进${sp.name}野生种质：${res.seeds} 粒种子入主种子库`, 'success')
        this.persist()
      }
      return res
    },

    plantInBed(x: number, y: number, bedIndex: number, lotId: string): { ok: boolean; reason?: string; plantId?: string } {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = plantInSmallFieldCore(this.$state as GameState, x, y, bedIndex, lotId)
      if (res.ok) {
        const lot = this.lots[lotId]
        const sp = lot ? getSpecies(lot.speciesId) : undefined
        useUiStore().toast(`小田地床位 ${bedIndex + 1} 种下 1 粒${sp?.name ?? ''} → 1 株`, 'success')
        this.persist()
      }
      return res
    },

    /** 试验田种子池批次「投入生产」：可选改名，进主种子库并从池中移除 */
    promoteTrialLot(x: number, y: number, poolId: string, name?: string): { ok: boolean; reason?: string; lotId?: string; name?: string } {
      const res = promoteTrialLotCore(this.$state as GameState, x, y, poolId, name)
      if (res.ok) {
        useUiStore().toast(`已投产：${res.name} · 进入主种子库`, 'success')
        this.persist()
      }
      return res
    },

    /** 拖动调整试验田植株位置（同小区重排 / 跨小区移位或交换） */
    moveTrialPlant(x: number, y: number, plantId: string, toPlot: number, toSlot: number): { ok: boolean; reason?: string } {
      const res = moveTrialPlantCore(this.$state as GameState, x, y, plantId, toPlot, toSlot)
      if (res.ok) this.persist()
      return res
    },

    // ---------- M4：实验室 I（Lv1 组培 / Lv2 加倍槽） ----------
    buildLab(x: number, y: number): LabBuildResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = buildLabCore(this.$state as GameState, x, y)
      if (res.ok) {
        const ui = useUiStore()
        ui.toast('实验室 Lv1 建好了 · 点击「进入实验室」开始组培', 'success')
        ui.mentorTip('tip-lab-built')
        this.persist()
      }
      return res
    },

    upgradeLab(x: number, y: number): LabBuildResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: `先完成当前引导步骤：${this.guideDef.title}` }
      }
      const res = upgradeLabCore(this.$state as GameState, x, y)
      if (res.ok) {
        const level = this.fields[cellKey(x, y)]?.lab?.level ?? 2
        useUiStore().toast(
          level >= 2 ? `实验室升到 Lv${level} · 秋水仙素加倍槽启用、皿位扩到 12` : `实验室升到 Lv${level}`,
          'success',
        )
        this.persist()
      }
      return res
    },

    setLabRecipe(x: number, y: number, recipe: MediumRecipe): LabActionResult {
      const res = setLabRecipeCore(this.$state as GameState, x, y, recipe)
      if (res.ok) {
        useUiStore().toast(`配液台：已选用 ${recipeName(recipe)} 培养基（接种时按配方扣耗材）`, 'info')
        this.persist()
      }
      return res
    },

    setLabSettings(x: number, y: number, patch: { temp?: number; photoperiod?: number }): LabActionResult {
      const res = setLabSettingsCore(this.$state as GameState, x, y, patch)
      if (res.ok) this.persist()
      return res
    },

    inoculate(x: number, y: number, sourcePlantId: string, kind: 'anther' | 'shootTip', opts: InoculateOptions): InoculateResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导完成后才能在实验室做组培' }
      }
      const res = inoculateCulture(this.$state as GameState, x, y, sourcePlantId, kind, opts)
      if (res.ok) {
        const ui = useUiStore()
        if (res.dead) {
          ui.toast(`接种 #${res.cultureId}：消毒过度，外植体死亡（可清理皿位重来）`, 'warn')
        } else {
          ui.toast(
            `接种成功 #${res.cultureId} · 占 1 个皿位（初始污染风险 ${Math.round((res.contamination ?? 0) * 100)}%）`,
            'success',
          )
        }
        ui.mentorTip('tip-shelf')
        this.persist()
      }
      return res
    },

    changeCultureMedium(x: number, y: number, cid: string, recipe: MediumRecipe): LabActionResult {
      const res = changeCultureMedium(this.$state as GameState, x, y, cid, recipe)
      if (res.ok) {
        useUiStore().toast(`#${cid} 已转接 ${recipeName(recipe)} 培养基${res.cost ? `（-¥${res.cost}）` : ''}`, 'info')
        this.persist()
      }
      return res
    },

    fastForwardCulture(x: number, y: number, cid: string): FastForwardCultureResult {
      const res = fastForwardCultureCore(this.$state as GameState, x, y, cid)
      if (res.ok) {
        const ui = useUiStore()
        const how = res.usedTicket ? '用券' : `-¥${fmtAmount(res.cost ?? 0)}`
        if (res.plantlet) ui.toast(`#${cid} 成苗了（${how}）· 可移栽`, 'success')
        else if (res.dead) ui.toast(`#${cid} 快进到${STAGE_LABEL[res.stage ?? 'dead']}：褐化死亡（${how}）`, 'warn')
        else if (res.contaminated) ui.toast(`#${cid} 快进到${STAGE_LABEL[res.stage ?? 'contaminated']}：污染了（${how}）`, 'warn')
        else ui.toast(`#${cid} 快进到「${STAGE_LABEL[res.stage ?? 'inoculated']}」（${how}）`, 'info')
        this.persist()
      }
      return res
    },

    discardCulture(x: number, y: number, cid: string): LabActionResult {
      const res = discardCulture(this.$state as GameState, x, y, cid)
      if (res.ok) {
        useUiStore().toast(`已清理培养皿 #${cid}`, 'info')
        this.persist()
      }
      return res
    },

    colchicine(x: number, y: number, cid: string, conc: number, hours: number): ColchicineResult {
      if (this.tutorial.mode === 'guided') {
        return { ok: false, reason: '引导完成后才能在实验室做加倍' }
      }
      const res = colchicineCulture(this.$state as GameState, x, y, cid, conc, hours)
      if (res.ok) {
        const ui = useUiStore()
        if (res.status === 'doubled') {
          if (res.dh) ui.toast(`#${cid} 加倍成功 · DH 苗（100% 纯合）· 成苗后可移栽`, 'success')
          else ui.toast(`#${cid} 加倍成功 · 异源多倍体（部分不育 35%，自交逐代稳定）`, 'success')
        } else if (res.status === 'dead') {
          ui.toast(`#${cid} 秋水仙素处理：苗死亡`, 'warn')
        } else {
          ui.toast(`#${cid} 未加倍（存活，可再试）；试剂已消耗`, 'info')
        }
        this.persist()
      }
      return res
    },

    transplantCulture(x: number, y: number, cid: string, target: TransplantTarget): TransplantResult {
      const res = transplantCultureCore(this.$state as GameState, x, y, cid, target)
      if (res.ok) {
        useUiStore().toast(`移栽成功：${res.name} → (${target.x},${target.y})`, 'success')
        this.persist()
      }
      return res
    },

    // ---------- M2：时间推进 ----------
    tick(now = Date.now()): void {
      const last = this.lastTickAt || now
      this.lastTickAt = now
      if (!this.tutorial.introDone) return
      const dtReal = Math.min(5, Math.max(0, (now - last) / 1000))
      if (dtReal <= 0) return
      const ui = useUiStore()
      // M4：进入实验室室内场景自动 0.2× 慢放（不暂停；返回浮岛恢复 ×1）
      const sceneScale = ui.labScene ? SCENE_TIME_SCALE.lab : 1
      const summary = advanceGame(this.$state as GameState, dtReal * this.userSpeed * sceneScale)
      if (summary.cultures?.length) {
        for (const ev of summary.cultures.slice(0, 3)) {
          ui.toast(ev.label, ev.kind === 'plantlet' ? 'success' : 'warn')
        }
      }
      if (summary.events.length) {
        for (const ev of summary.events) {
          ui.toast(
            ev.kind === 'pest'
              ? `虫害爆发（压力 ${Math.round(ev.pressure * 100)}%）— 抗虫株损失更小`
              : `病害爆发（压力 ${Math.round(ev.pressure * 100)}%）— 抗病株损失更小`,
            'warn',
          )
        }
      }
      if (summary.harvested > 0) {
        const seedPart = summary.seedsRetained > 0 ? ` · 留种 ${summary.seedsRetained} 粒` : ''
        ui.toast(`成熟收割 ${summary.harvested} 株 · 售粮 +¥${fmtAmount(summary.moneyGained)}${seedPart}`, 'success')
      }
      if (summary.matured.length) {
        const first = this.plants[summary.matured[0]!]
        if (first) {
          const sp = getSpecies(first.speciesId)
          const ordinary = !first.inTrial && !first.inLabBed
          ui.toast(
            ordinary
              ? this.settings.autoHarvest
                ? `${sp.name}熟了 · 自动收割中`
                : `${sp.name}熟了 · 选中田地按「收割」`
              : `${sp.name}成熟了`,
            'success',
          )
        }
      }
    },

    /**
     * 进入页面时结算离线时段（v0.16）：前 4 小时全速；之后收益速率指数减慢，
     * 可长时间挂机（等效结算时长渐近约 12 小时，不乘倍速、不产知识）。
     * 离线照常推进作物生长/成熟与经费产出。
     */
    settleOffline(): void {
      const now = Date.now()
      const last = this.lastTickAt || now
      this.lastTickAt = now
      if (!this.tutorial.introDone) return
      const dtReal = Math.max(0, (now - last) / 1000)
      if (dtReal < 30) return
      const effective = offlineEffectiveSeconds(dtReal)
      const summary = advanceGame(this.$state as GameState, effective, { offline: true })
      const ui = useUiStore()
      if (summary.moneyGained >= 1 || summary.harvested > 0 || summary.matured.length) {
        const parts: string[] = []
        if (summary.moneyGained >= 1) parts.push(`+¥${fmtAmount(summary.moneyGained)}`)
        if (summary.harvested > 0) parts.push(`收割 ${summary.harvested} 株`)
        else if (summary.matured.length) parts.push(`${summary.matured.length} 株成熟`)
        if (summary.seedsRetained > 0) parts.push(`留种 ${summary.seedsRetained} 粒`)
        ui.toast(`离线 ${formatSpan(dtReal)}：${parts.join(' · ')}`, 'info')
      }
      this.persist()
    },

    resetAll(): void {
      clearSave()
      const fresh = createInitialState()
      Object.assign(this, fresh)
      // 清掉旧字段（若未来新增）
      for (const k of Object.keys(this.$state)) {
        if (!(k in fresh)) delete (this.$state as unknown as Record<string, unknown>)[k]
      }
      this.persist()
    },
  },
})

export type { TutorialState }
