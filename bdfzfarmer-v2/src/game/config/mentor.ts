/** 博导台词表：纯表现层，不参与任何数值结算（§6.13） */

export interface MentorChoiceOption {
  label: string
  reply: string
}

export interface MentorChoice {
  id: string
  prompt: string
  options: MentorChoiceOption[]
}

export interface MentorLine {
  id: string
  text?: string
  choice?: MentorChoice
}

/** 角色只称「博导」，不另起姓名 */
export const MENTOR_NAME = '博导'
export const MENTOR_ROLE = '返聘博导 · 课题组长'

export const MENTOR_LINES: Record<string, MentorLine> = {
  'intro-1': { id: 'intro-1', text: '你就是新来的小研究员？行，站里条件一般，先凑合。' },
  'intro-2': { id: 'intro-2', text: '脚下这块浮岛是咱们全部家当，云海下面全是没开垦的地。' },
  'intro-3': { id: 'intro-3', text: '先说好，我这儿不管你是来做论文还是来种地，浮岛都得一块一块自己挣。' },
  'intro-choice': {
    id: 'intro-choice',
    choice: {
      id: 'intro-origin',
      prompt: '听着，想先从哪头干起？',
      options: [
        { label: '稳扎稳打，先把地种好', reply: '像是个踏实干活的。那就从脚下这块地开始。' },
        { label: '大胆设想，先把摊子铺开', reply: '心不小。也行，先把第一块新岛买下来再说。' },
      ],
    },
  },
  'intro-4': { id: 'intro-4', text: '种子和经费我待会儿发。跟着提示做几步，先把地图弄明白。' },
  'guide-pan': { id: 'guide-pan', text: '先拖动地图看看咱站周围有多大——电脑按住左键拖，手机单指划。' },
  'guide-zoom': { id: 'guide-zoom', text: '滚轮或双指缩放试试，别把浮岛看丢了。' },
  'guide-select-origin': { id: 'guide-select-origin', text: '点中间那块红土地，那是咱们的主岛 (0,0)。' },
  'guide-plant-seed': {
    id: 'guide-plant-seed',
    text: '按底下的「种植」，把这袋狗尾草种下去——引导期我帮你快进，直接看它成熟。',
  },
  'guide-view-card': {
    id: 'guide-view-card',
    text: '选中岛上的作物，按「单株」看看。同一袋种子，每一株的高矮、熟期、粒色都不太一样。',
  },
  'guide-buy-neighbor': {
    id: 'guide-buy-neighbor',
    text: '点云里那块虚影，再按底下的购买按钮——看它“啪”地弹上来。',
  },
  'guide-done': { id: 'guide-done', text: '行，手挺快。经费和种子拿好，接下来自己看着办。' },
  'guide-skip': { id: 'guide-skip', text: '行，你看着办，经费照发。' },
  'guide-skip-follow': { id: 'guide-skip-follow', text: '地图先自己摸熟，任务板里给你留了第一项。' },
  'free-idle': { id: 'free-idle', text: '地就在那儿，钱也在账上，该干嘛看任务板。' },
}

export function getMentorLine(id: string): MentorLine | undefined {
  return MENTOR_LINES[id]
}
