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
  'intro-1': { id: 'intro-1', text: '你就是新来的小研究员？行。地表生态早毁了，咱们全站搬到天上，条件一般，先凑合。' },
  'intro-2': { id: 'intro-2', text: '脚下这块浮岛是咱们全部家当，云海下面全是没开垦的地。' },
  'intro-3': {
    id: 'intro-3',
    text: '搬上来时就带了一点点野生种子——往后把庄稼杂交选育出来的大任务，就交给你了。',
  },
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
    text: '按底下的「种植」，把这袋狗尾草种下去。',
  },
  'guide-view-card': {
    id: 'guide-view-card',
    text: '选中岛上的作物，打开「详情」看看长势和性状。普通农田按群体平均算，整片只体现这个品系的特点。',
  },
  'guide-buy-neighbor': {
    id: 'guide-buy-neighbor',
    text: '点云里那块虚影，再按底下的购买按钮——看它“啪”地弹上来。',
  },
  'guide-done': { id: 'guide-done', text: '行，手挺快。经费和种子拿好，接下来自己看着办。' },
  'guide-skip': { id: 'guide-skip', text: '行，你看着办，经费照发。' },
  'guide-skip-follow': { id: 'guide-skip-follow', text: '地图先自己摸熟，任务板里给你留了第一项。' },
  'free-idle': { id: 'free-idle', text: '地就在那儿，钱也在账上，不知道干嘛就看任务板。' },

  // ---- 规则提示（v0.22：指导玩法，不背数值/公式） ----
  'tip-lab-first': {
    id: 'tip-lab-first',
    text: '一块地只能派一样用场。先凑钱建实验室——知识靠它出，组培、加倍也都在里头。',
  },
  'tip-trial-lab': {
    id: 'tip-trial-lab',
    text: '试验田必须紧挨着实验室（上下左右都行，隔一格都不算）。手续、取材、幼胚拯救都得靠隔壁。',
  },
  'tip-trial-purpose': {
    id: 'tip-trial-purpose',
    text: '试验田不产经费，是拿来比品系、做品系间杂交的；想挑变异单株、扩繁留种，就去实验室的「小田地」。普通农田是生产用的，成片算，不能拿来育种。',
  },
  'tip-germplasm': {
    id: 'tip-germplasm',
    text: '种子库里有间种质资源库——地表没了的山羊草、野生一粒、节节麦、野生稻，冷藏柜里还留着几份。攒够知识和经费就把它们请出来。',
  },
  'tip-breed-once': {
    id: 'tip-breed-once',
    text: '看中哪个品系，等它熟了再自交、杂交或回交。每个材料只能留一次种，选之前想清楚。',
  },
  'tip-cross-embryo': {
    id: 'tip-cross-embryo',
    text: '不同物种杂交不结籽，得把幼胚送进实验室救；救出来也别急着回交，先加倍再说。',
  },
  'tip-diversity': {
    id: 'tip-diversity',
    text: '一格种太满容易倒伏、招病虫。稀一点，或者两三个品系间行混种，稳妥得多。',
  },
  'tip-fast-forward': {
    id: 'tip-fast-forward',
    text: '等不及就点快进，要花经费或快进券；环境不合适的时候，快进也救不回来。',
  },
  'tip-lab-built': {
    id: 'tip-lab-built',
    text: '实验室建起来了。进去后先到配液台选配方，再到超净台取材接种，培养架上的东西按时长自己长。',
  },
  'tip-lab-enter': {
    id: 'tip-lab-enter',
    text: '进了实验室，岛上时辰会慢下来，正好从容调参数；培养架的事不会停，别慌。',
  },
  'tip-media': {
    id: 'tip-media',
    text: '配液台按阶段换配方：长愈伤、出芽、生根各有所好，别一罐用到底。',
  },
  'tip-bench': {
    id: 'tip-bench',
    text: '取材前先想好要花药还是茎尖。消毒太短容易污染，泡过头外植体会死，滑条自己拿捏。',
  },
  'tip-shelf': {
    id: 'tip-shelf',
    text: '培养架上的皿子都能点开：转接培养基、快进、成苗后移栽，都在这儿办。',
  },
  'tip-anther': {
    id: 'tip-anther',
    text: '花药培养出的是单倍体苗，不育；送加倍槽加个倍，就是 100% 纯合的 DH 系。',
  },
  'tip-shoottip': {
    id: 'tip-shoottip',
    text: '茎尖快繁得的是无性系，底子和原株一样；好株想扩繁就找它。',
  },
  'tip-colchicine': {
    id: 'tip-colchicine',
    text: '秋水仙素别贪多：浓度越高、泡得越久，加倍机会大了，死苗也跟着多。',
  },
  'tip-transplant': {
    id: 'tip-transplant',
    text: '成苗了就能移栽：普通农田扩繁、试验田小区做比较，点开皿子自己选。',
  },
  'tip-tasks': {
    id: 'tip-tasks',
    text: '不知道下一步干啥，就点右上角任务板；拿不准也可以点我问问。',
  },
}

/** 博导轮播提示顺序（点博导/重听提示时依次给出） */
export const MENTOR_TIP_IDS: string[] = [
  'tip-lab-first',
  'tip-trial-lab',
  'tip-lab-built',
  'tip-bench',
  'tip-shelf',
  'tip-anther',
  'tip-colchicine',
  'tip-trial-purpose',
  'tip-germplasm',
  'tip-breed-once',
  'tip-diversity',
  'tip-cross-embryo',
  'tip-shoottip',
  'tip-media',
  'tip-transplant',
  'tip-lab-enter',
  'tip-fast-forward',
  'tip-tasks',
]

export function getMentorLine(id: string): MentorLine | undefined {
  return MENTOR_LINES[id]
}
