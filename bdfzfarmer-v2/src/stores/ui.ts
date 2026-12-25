import { defineStore } from 'pinia'
import { fillMentorLine, getMentorLine, MENTOR_TIP_IDS, type MentorChoice, type MentorLine } from '@/game/config/mentor'
import { cellKey, neighbors4, type CellPos } from '@/game/core/state'
import type { GameState } from '@/game/core/state'
import type { PlantState } from '@/game/core/types'
import { findSamplingLabs, LAB_BUILD_COST, type SamplingLabChoice } from '@/game/core/lab'
import { TRIAL_BUILD_COST } from '@/game/core/breed'
import { useGameStore } from './game'

export type LabStationKey = 'media' | 'bench' | 'shelf' | 'field' | 'colchicine'

export interface ToastItem {
  id: number
  text: string
  tone: 'info' | 'success' | 'warn'
}

export interface CurrentDialogue {
  lineId: string
  text: string
  choice?: MentorChoice
  /** 每换一条 +1，用于组件重置逐字动画 */
  serial: number
}

export interface ConfirmState {
  title: string
  text: string
  confirmText: string
  danger?: boolean
  onConfirm: () => void
  onCancel?: () => void
}

let toastSeq = 0

export const useUiStore = defineStore('ui', {
  state: () => ({
    selected: null as CellPos | null,
    hovered: null as CellPos | null,
    toasts: [] as ToastItem[],
    // 对话
    queue: [] as MentorLine[],
    current: null as CurrentDialogue | null,
    dialogueSerial: 0,
    mentorTipIndex: 0,
    // 面板
    introOpen: true,
    taskOpen: false,
    settingsOpen: false,
    /** 种子库（查看批次 / 售卖种子） */
    seedLibraryOpen: false,
    confirm: null as ConfirmState | null,
    // M2：单株卡（右侧/底部抽屉）与种植选种器
    plantCardId: null as string | null,
    seedPicker: null as { x: number; y: number; plotIndex?: number; bedIndex?: number } | null,
    /** 单株卡关闭后要回到的上一个页面（如从试验田面板打开则关闭后回试验田） */
    plantCardReturn: null as { kind: 'trial'; x: number; y: number; pickedId?: string } | null,
    /** 试验田面板里当前选中的单株（放到 store 里，供单株卡关闭返回时恢复） */
    trialPickedId: null as string | null,
    /** 试验田近景子场景（相机平滑推进详细查看）的田块坐标 */
    trialScene: null as CellPos | null,
    /** 相机平滑推进目标（由 CameraRig 每帧 lerp；null 表示无目标） */
    camTarget: null as { x: number; z: number; zoom: number } | null,
    /** 进入试验田近景前的相机位置，退出时恢复 */
    trialScenePrevCam: null as { x: number; z: number; zoom: number } | null,
    /** 试验田近景：直接在 3D 小区上点选的母本 / 父本小区序号与悬停小区 */
    trialMotherPlot: null as number | null,
    trialFatherPlot: null as number | null,
    trialHoverPlot: null as number | null,
    // M4：实验室室内子场景 / 设备面板 / 培养物详情 / 取材预选株 / 选择接收实验室弹窗
    labScene: null as CellPos | null,
    labStation: null as LabStationKey | null,
    labCultureId: null as string | null,
    labSourcePlantId: null as string | null,
    labTransfer: null as { plantId: string; targets: SamplingLabChoice[] } | null,
    // M3：育种台（选中单株）/ 试验田面板；breedHub = 从 HUD 打开的育种总览
    breedPlantId: null as string | null,
    breedHub: false,
    trialPanel: null as CellPos | null,
    // 相机（非持久化视图状态）
    camX: 0,
    camZ: 0,
    zoom: 1,
    aspect: 1.5,
    // 首次动画标记：进入页面后给主岛也放一次轻微弹起？
    ready: false,
  }),

  actions: {
    initPanels() {
      const game = useGameStore()
      this.introOpen = !game.tutorial.introDone
      this.ready = true
    },

    // ---------- 选择/悬停 ----------
    selectCell(x: number, y: number) {
      this.selected = { x, y }
      this.plantCardId = null
      this.plantCardReturn = null
      this.seedPicker = null
      this.breedPlantId = null
      this.breedHub = false
      this.trialPanel = null
      this.trialPickedId = null
      this.closeTrialScene()
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
      const game = useGameStore()
      game.onCellSelected(x, y)
      if (game.tutorial.mode !== 'guided') {
        const f = game.fields[cellKey(x, y)]
        if (f) {
          if (f.use === 'empty') {
            const hasLab = neighbors4(x, y).some((n) => game.fields[cellKey(n.x, n.y)]?.use === 'lab')
            const anyLab = Object.values(game.fields).some((g) => g.use === 'lab')
            if (!anyLab && Math.floor(game.money) >= LAB_BUILD_COST) this.mentorTip('tip-lab-first')
            else if (!hasLab && Math.floor(game.money) >= TRIAL_BUILD_COST) this.mentorTip('tip-trial-lab')
          } else if (f.use === 'lab') {
            this.mentorTip('tip-lab-enter')
          } else if (f.use === 'trial') {
            this.mentorTip('tip-trial-purpose')
          }
        }
      }
    },
    clearSelection() {
      this.selected = null
      this.plantCardId = null
      this.plantCardReturn = null
      this.breedPlantId = null
      this.breedHub = false
      this.trialPanel = null
      this.trialPickedId = null
      this.closeTrialScene()
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
    },
    setHover(cell: CellPos | null) {
      if (cell === null && this.hovered === null) return
      if (cell && this.hovered && cell.x === this.hovered.x && cell.y === this.hovered.y) return
      this.hovered = cell
    },

    // ---------- 提示 ----------
    toast(text: string, tone: ToastItem['tone'] = 'info') {
      const item: ToastItem = { id: ++toastSeq, text, tone }
      this.toasts.push(item)
      if (this.toasts.length > 4) this.toasts.shift()
      setTimeout(() => {
        const i = this.toasts.findIndex((t) => t.id === item.id)
        if (i >= 0) this.toasts.splice(i, 1)
      }, 2800)
    },

    // ---------- 对话 ----------
    playDialogue(
      ids: string[],
      opts: { liteSkip?: boolean; force?: boolean; replaceGuide?: boolean; replaceAll?: boolean } = {},
    ) {
      const game = useGameStore()
      const freq = game.settings.dialogueFrequency
      const nickname = game.dialogue.nickname || '研究员'
      const lines = ids
        .map(getMentorLine)
        .filter((l): l is MentorLine => !!l)
        .map((l) => fillMentorLine(l, nickname))
      if (lines.length === 0) return
      if (!opts.force) {
        if (freq === 'off') {
          for (const l of lines) game.markSeen(l.id)
          return
        }
        if (freq === 'lite' && opts.liteSkip) {
          for (const l of lines) game.markSeen(l.id)
          return
        }
      }
      if (opts.replaceAll) {
        this.queue = []
        this.current = null
      }
      if (opts.replaceGuide) {
        // 新的引导步骤覆盖掉还没读完的旧引导提示，避免读到过时台词
        this.queue = this.queue.filter((l) => !l.id.startsWith('guide-'))
        if (this.current && this.current.lineId.startsWith('guide-') && !this.current.choice) {
          this.current = null
        }
      }
      this.queue.push(...lines)
      if (!this.current) this.nextDialogue()
    },

    nextDialogue() {
      const line = this.queue.shift()
      if (!line) {
        this.current = null
        return
      }
      const game = useGameStore()
      game.markSeen(line.id)
      this.dialogueSerial += 1
      if (line.choice) {
        this.current = {
          lineId: line.id,
          text: line.choice.prompt,
          choice: line.choice,
          serial: this.dialogueSerial,
        }
      } else {
        this.current = {
          lineId: line.id,
          text: line.text ?? '',
          serial: this.dialogueSerial,
        }
      }
    },

    advanceDialogue() {
      if (!this.current) return
      if (this.current.choice) return // 必须选一个选项
      this.nextDialogue()
    },

    chooseDialogueOption(label: string) {
      const cur = this.current
      if (!cur?.choice) return
      const choice = cur.choice
      const opt = choice.options.find((o) => o.label === label)
      if (!opt) return
      const game = useGameStore()
      const replyId = `${choice.id}:reply:${label}`
      const continueGuide = () => {
        game.recordChoice(choice.id, label)
        // 把回应插到队首，紧接着显示
        this.queue.unshift({
          id: replyId,
          text: opt.reply,
        })
        this.current = null
        this.nextDialogue()
      }
      if (!opt.skipGuide) {
        continueGuide()
        return
      }
      this.ask({
        title: '真不用我教了？',
        text: '跳过新手教程，剩下的奖励一次给你，往后的路自己摸。',
        confirmText: '跳了',
        onConfirm: () => {
          game.recordChoice(choice.id, label)
          game.skipGuide({ silent: true })
          // 先接住选择对应的回复，再补一句跳过后的去处
          this.current = null
          this.queue = [
            { id: replyId, text: opt.reply },
            {
              id: 'guide-skip-follow',
              text: fillMentorLine(getMentorLine('guide-skip-follow')!, game.dialogue.nickname || '研究员').text ?? '',
            },
          ]
          this.nextDialogue()
        },
        onCancel: continueGuide,
      })
    },

    closeDialogue() {
      this.queue = []
      this.current = null
    },

    /** 一次性规则提示：只在非引导阶段、且没看过时播放（lite 模式自动跳过） */
    mentorTip(id: string, opts: { liteSkip?: boolean } = {}) {
      const game = useGameStore()
      if (game.tutorial.mode === 'guided') return
      if (!getMentorLine(id)) return
      if (game.dialogue.seen.includes(id)) return
      if (this.current?.lineId === id || this.queue.some((l) => l.id === id)) return
      this.playDialogue([id], { liteSkip: opts.liteSkip ?? true })
    },

    replayMentorHint() {
      const game = useGameStore()
      if (game.tutorial.mode === 'guided') {
        this.playDialogue([`guide-${game.tutorial.guideStep}`], { force: true })
        return
      }
      const idx = this.mentorTipIndex % MENTOR_TIP_IDS.length
      this.mentorTipIndex = idx + 1
      this.playDialogue([MENTOR_TIP_IDS[idx]!], { force: true, replaceAll: true })
    },

    // ---------- 开场 ----------
    finishIntro(nickname: string) {
      const game = useGameStore()
      game.setNickname(nickname)
      game.markIntroDone()
      this.introOpen = false
      this.playDialogue(
        ['intro-1', 'intro-2', 'intro-3', 'intro-choice', 'intro-4', 'guide-pan'],
        { liteSkip: false },
      )
    },

    // ---------- M2：单株卡 / 选种器 ----------
    /**
     * 打开单株卡。from 记录来源页面，关闭时自动回到该页面（返回上一级交互）。
     * 不传时关闭回当前选中地块的操作条 / 地图。
     */
    openPlantCard(
      plantId: string,
      from?: { kind: 'trial'; x: number; y: number; pickedId?: string },
    ) {
      this.plantCardId = plantId
      this.plantCardReturn = from ?? null
      const game = useGameStore()
      game.onPlantCardOpened(plantId)
    },
    closePlantCard() {
      const ret = this.plantCardReturn
      this.plantCardId = null
      this.plantCardReturn = null
      if (ret?.kind === 'trial') {
        this.trialPanel = { x: ret.x, y: ret.y }
        this.trialPickedId = ret.pickedId ?? null
      }
    },
    openSeedPicker(x: number, y: number) {
      this.seedPicker = { x, y }
    },
    openPlotPicker(x: number, y: number, plotIndex: number) {
      this.seedPicker = { x, y, plotIndex }
    },
    openBedPicker(x: number, y: number, bedIndex: number) {
      this.seedPicker = { x, y, bedIndex }
    },
    closeSeedPicker() {
      this.seedPicker = null
    },

    openSeedLibrary() {
      this.seedLibraryOpen = true
      this.taskOpen = false
      this.settingsOpen = false
      this.seedPicker = null
    },
    closeSeedLibrary() {
      this.seedLibraryOpen = false
    },

    // ---------- M3：育种台 / 试验田面板 ----------
    openBreed(plantId: string) {
      const game = useGameStore()
      const p = game.plants[plantId]
      if (p && !p.inTrial && !p.inLabBed) {
        this.toast('普通农田是生产群体，不能用来育种——到实验室小田地或试验田选品系', 'warn')
        return
      }
      this.breedPlantId = plantId
      this.seedPicker = null
    },
    /** HUD「育种」入口：总览（可留种母本列表 + 试验田列表），未选母本 */
    openBreedHub() {
      this.breedHub = true
      this.breedPlantId = null
      this.seedPicker = null
      this.trialPanel = null
      this.plantCardId = null
      this.taskOpen = false
      this.settingsOpen = false
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
    },
    closeBreed() {
      this.breedPlantId = null
      this.breedHub = false
    },
    openTrialPanel(x: number, y: number) {
      this.breedPlantId = null
      this.breedHub = false
      this.plantCardId = null
      this.plantCardReturn = null
      this.trialPickedId = null
      this.closeTrialScene()
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
      this.trialPanel = { x, y }
      this.mentorTip('tip-breed-once')
    },
    closeTrialPanel() {
      this.trialPanel = null
      this.trialPickedId = null
    },
    /** 进入试验田近景详细查看（相机推进子场景） */
    openTrialScene(x: number, y: number) {
      this.breedPlantId = null
      this.breedHub = false
      this.plantCardId = null
      this.plantCardReturn = null
      this.trialPanel = null
      this.trialPickedId = null
      this.seedPicker = null
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
      this.trialScene = { x, y }
      this.trialMotherPlot = null
      this.trialFatherPlot = null
      this.trialHoverPlot = null
      // 相机推进到试验田近景：按当前屏宽算一个刚好把整块田框住的倍率（窄屏也能点准小区）
      if (!this.trialScenePrevCam) {
        this.trialScenePrevCam = { x: this.camX, z: this.camZ, zoom: this.zoom }
      }
      const halfH = Math.max(7.2, 4.2 / Math.max(0.3, this.aspect))
      const targetW = this.aspect < 0.8 ? 2.8 : 4.3
      const zoom = Math.min(8.5, Math.max(1.8, (2 * halfH * this.aspect) / targetW))
      this.camTarget = { x: x * 2, z: y * 2, zoom }
    },
    closeTrialScene() {
      if (this.trialScene && this.trialScenePrevCam) {
        this.camTarget = { ...this.trialScenePrevCam }
        this.trialScenePrevCam = null
      }
      this.trialScene = null
      this.trialMotherPlot = null
      this.trialFatherPlot = null
      this.trialHoverPlot = null
    },
    /** 试验田近景：点 3D 小区。空格开播种面板；已播小区轮流设为母本、父本，再点一次取消 */
    trialPickPlot(x: number, y: number, plotIndex: number) {
      const game = useGameStore()
      const f = game.fields[cellKey(x, y)]
      const plot = f?.trial?.plots.find((p) => p.index === plotIndex)
      if (!plot) return
      if (!plot.plantIds.length) {
        this.openPlotPicker(x, y, plotIndex)
        return
      }
      if (this.trialMotherPlot === plotIndex) {
        this.trialMotherPlot = null
        return
      }
      if (this.trialFatherPlot === plotIndex) {
        this.trialFatherPlot = null
        return
      }
      if (this.trialMotherPlot == null) this.trialMotherPlot = plotIndex
      else this.trialFatherPlot = plotIndex
    },
    clearTrialBreed() {
      this.trialMotherPlot = null
      this.trialFatherPlot = null
    },
    /** 试验田近景：按当前母本 / 父本小区留种（只选了母本 = 自交） */
    executeTrialBreed(x: number, y: number): { ok: boolean; reason?: string } {
      const game = useGameStore()
      const plots = game.fields[cellKey(x, y)]?.trial?.plots
      if (!plots) return { ok: false, reason: '这块田还没弄好' }
      const rep = (idx: number | null): PlantState | undefined => {
        if (idx == null) return undefined
        const plot = plots.find((p) => p.index === idx)
        if (!plot) return undefined
        const list = plot.plantIds
          .map((id) => game.plants[id])
          .filter((p): p is PlantState => !!p)
        return (
          list.find((p) => p.stage === 'mature' && !p.seedHarvested) ??
          list.find((p) => p.stage === 'mature') ??
          list[0]
        )
      }
      const m = rep(this.trialMotherPlot)
      if (!m) return { ok: false, reason: '先点一个小区当母本' }
      let res: { ok: boolean; reason?: string }
      if (this.trialFatherPlot != null && this.trialFatherPlot !== this.trialMotherPlot) {
        const fa = rep(this.trialFatherPlot)
        if (!fa) return { ok: false, reason: '父本小区里没有可用的株' }
        res = game.crossHarvest(m.id, fa.id)
      } else {
        res = game.selfHarvest(m.id)
      }
      if (res.ok) this.clearTrialBreed()
      return res
    },

    // ---------- M4：实验室室内场景 / 设备面板 ----------
    /** 进入实验室室内场景（慢放 0.2×）；可预开某个设备面板与取材株 */
    openLabScene(x: number, y: number, opts: { station?: LabStationKey; sourcePlantId?: string } = {}) {
      this.breedPlantId = null
      this.breedHub = false
      this.plantCardId = null
      this.plantCardReturn = null
      this.trialPanel = null
      this.trialPickedId = null
      this.closeTrialScene()
      this.seedPicker = null
      this.taskOpen = false
      this.settingsOpen = false
      this.labTransfer = null
      this.labScene = { x, y }
      this.labStation = opts.station ?? null
      this.labCultureId = null
      this.labSourcePlantId = opts.sourcePlantId ?? null
      if (!opts.station) this.mentorTip('tip-lab-enter')
    },
    closeLabScene() {
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
    },
    openLabStation(key: LabStationKey) {
      this.labStation = key
      this.labCultureId = null
      if (key !== 'bench') this.labSourcePlantId = null
    },
    closeLabStation() {
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
    },
    openLabCulture(cid: string) {
      this.labCultureId = cid
      this.labStation = 'shelf'
    },
    closeLabCulture() {
      this.labCultureId = null
    },
    clearLabSource() {
      this.labSourcePlantId = null
    },

    /**
     * 单株卡「组培取材」：把植株材料送到相邻/可用实验室。
     * - 试验田里的植株：只能送往该田四邻的实验室；
     * - 普通农田植株：可送往任意一座实验室；
     * - 只有 1 座候选 → 直接进入该实验室超净台并预选此株；多座 → 弹窗让玩家挑。
     */
    openLabSampling(plantId: string) {
      const game = useGameStore()
      if (!game.plants[plantId]) return
      const targets = findSamplingLabs(game.$state as GameState, plantId)
      if (!targets.length) {
        this.toast('还没有实验室——先在空地建一座实验室 Lv1（¥3.0万）', 'warn')
        return
      }
      if (targets.length === 1) {
        const t = targets[0]!
        this.openLabScene(t.x, t.y, { station: 'bench', sourcePlantId: plantId })
        return
      }
      this.labTransfer = { plantId, targets }
    },
    chooseLabTransfer(x: number, y: number) {
      const tr = this.labTransfer
      if (!tr) return
      this.labTransfer = null
      this.openLabScene(x, y, { station: 'bench', sourcePlantId: tr.plantId })
    },
    cancelLabTransfer() {
      this.labTransfer = null
    },

    // ---------- 确认弹窗 ----------
    ask(confirm: ConfirmState) {
      this.confirm = confirm
    },
    closeConfirm() {
      const c = this.confirm
      this.confirm = null
      c?.onCancel?.()
    },
    confirmOk() {
      const c = this.confirm
      this.confirm = null
      c?.onConfirm()
    },

    resetUi() {
      this.selected = null
      this.hovered = null
      this.toasts = []
      this.queue = []
      this.current = null
      this.taskOpen = false
      this.settingsOpen = false
      this.seedLibraryOpen = false
      this.confirm = null
      this.plantCardId = null
      this.plantCardReturn = null
      this.seedPicker = null
      this.breedPlantId = null
      this.breedHub = false
      this.trialPanel = null
      this.trialPickedId = null
      this.closeTrialScene()
      this.labScene = null
      this.labStation = null
      this.labCultureId = null
      this.labSourcePlantId = null
      this.labTransfer = null
      this.mentorTipIndex = 0
      this.camX = 0
      this.camZ = 0
      this.zoom = 1
      this.introOpen = true
    },
  },
})
