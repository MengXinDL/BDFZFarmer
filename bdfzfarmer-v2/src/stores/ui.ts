import { defineStore } from 'pinia'
import { getMentorLine, type MentorChoice, type MentorLine } from '@/game/config/mentor'
import type { CellPos } from '@/game/core/state'
import { useGameStore } from './game'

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
    // 面板
    introOpen: true,
    taskOpen: false,
    settingsOpen: false,
    confirm: null as ConfirmState | null,
    // M2：单株卡（右侧/底部抽屉）与种植选种器
    plantCardId: null as string | null,
    seedPicker: null as { x: number; y: number; plotIndex?: number } | null,
    /** 单株卡关闭后要回到的上一个页面（如从试验田面板打开则关闭后回试验田） */
    plantCardReturn: null as { kind: 'trial'; x: number; y: number; pickedId?: string } | null,
    /** 试验田面板里当前选中的单株（放到 store 里，供单株卡关闭返回时恢复） */
    trialPickedId: null as string | null,
    /** 试验田近景子场景（相机平滑推进详细查看）的田块坐标 */
    trialScene: null as CellPos | null,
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
      this.trialScene = null
      useGameStore().onCellSelected(x, y)
    },
    clearSelection() {
      this.selected = null
      this.plantCardId = null
      this.plantCardReturn = null
      this.breedPlantId = null
      this.breedHub = false
      this.trialPanel = null
      this.trialPickedId = null
      this.trialScene = null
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
      const lines = ids.map(getMentorLine).filter((l): l is MentorLine => !!l)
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
      const opt = cur.choice.options.find((o) => o.label === label)
      if (!opt) return
      const game = useGameStore()
      game.recordChoice(cur.choice.id, label)
      // 把回应插到队首，紧接着显示
      this.queue.unshift({
        id: `${cur.choice.id}:reply:${label}`,
        text: opt.reply,
      })
      this.current = null
      this.nextDialogue()
    },

    closeDialogue() {
      this.queue = []
      this.current = null
    },

    replayMentorHint() {
      const game = useGameStore()
      if (game.tutorial.mode === 'guided') {
        this.playDialogue([`guide-${game.tutorial.guideStep}`], { force: true })
      } else if (game.tutorial.mode === 'task') {
        this.playDialogue([game.tutorial.tasks.T1 === 'active' ? 'free-idle' : 'free-idle'], { force: true })
      } else {
        this.playDialogue(['free-idle'], { force: true })
      }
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
    closeSeedPicker() {
      this.seedPicker = null
    },

    // ---------- M3：育种台 / 试验田面板 ----------
    openBreed(plantId: string) {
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
      this.trialScene = null
      this.trialPanel = { x, y }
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
      this.trialScene = { x, y }
    },
    closeTrialScene() {
      this.trialScene = null
    },

    // ---------- 确认弹窗 ----------
    ask(confirm: ConfirmState) {
      this.confirm = confirm
    },
    closeConfirm() {
      this.confirm = null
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
      this.confirm = null
      this.plantCardId = null
      this.plantCardReturn = null
      this.seedPicker = null
      this.breedPlantId = null
      this.breedHub = false
      this.trialPanel = null
      this.trialPickedId = null
      this.trialScene = null
      this.camX = 0
      this.camZ = 0
      this.zoom = 1
      this.introOpen = true
    },
  },
})
