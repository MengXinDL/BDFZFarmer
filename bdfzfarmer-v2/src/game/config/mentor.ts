/** 博导台词表：纯表现层，不参与任何数值结算（§6.13） */

export interface MentorChoiceOption {
  label: string
  reply: string
  /** 选了这一项后是否提供「跳过新手教程」确认 */
  skipGuide?: boolean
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
export const MENTOR_ROLE = '返聘博导 · 课题组长'
export const DEFAULT_NICKNAME = '研究员'

export const MENTOR_LINES: Record<string, MentorLine> = {
  'intro-1': {
    id: 'intro-1',
    text: '你就是{{name}}？行。听说就是你做实验把全世界的田都炸了？呵，害得我也被发配到这个鬼地方种地。',
  },
  'intro-2': {
    id: 'intro-2',
    text: '脚下这块岛是我拿你家木家具磨碎了做的……别担心，你家早被封了，你一回去就会被逮捕。',
  },
  'intro-3': {
    id: 'intro-3',
    text: '搬上来时就带了一点点野草的种子，庄稼啥的你自己研究怎么造吧……这袋大米？哦不不这是我的……',
  },
  'intro-choice': {
    id: 'intro-choice',
    choice: {
      id: 'intro-origin',
      prompt: '行吧，你可以去自生自灭了……',
      options: [
        {
          label: '“我不会造庄稼啊！”',
          reply: '……这么简单的事都不会……我是没教过，那你也得……行吧，我简单教你两手。',
        },
        {
          label: '“拜拜了您呐！”',
          reply: '……这么没礼貌……别后悔，拿好你的东西，我不会再帮你了！',
          skipGuide: true,
        },
      ],
    },
  },
  'intro-4': { id: 'intro-4', text: '……别这么急功近利，东西待会再给你，先了解一下这块地。' },
  'guide-pan': { id: 'guide-pan', text: '你可以先四处走走【按住拖动】' },
  'guide-zoom': { id: 'guide-zoom', text: '岛上有什么东西也给我看仔细了【双指或滚轮缩放】' },
  'guide-select-origin': {
    id: 'guide-select-origin',
    text: '点中间那块红土地，这就是你家家具的残骸，我管它叫 (0,0)。',
  },
  'guide-plant-seed': { id: 'guide-plant-seed', text: '把这袋狗尾草种下去【按「种植」】' },
  'guide-view-card': {
    id: 'guide-view-card',
    text: '选中岛上的作物，打开「详情」看看长势和性状。',
  },
  'guide-harvest-crop': {
    id: 'guide-harvest-crop',
    text: '熟了别光杵着看。选中田，按「收割」把钱收进来。嫌一茬一茬点着烦，就去右上角「设置」打开「成熟自动收割」，开了以后熟一株收一株——不过这一茬，你自己动手。',
  },
  'guide-buy-neighbor': {
    id: 'guide-buy-neighbor',
    text: '我没精力造更多的岛了，你要想要，自己去买一个。',
  },
  'guide-done': { id: 'guide-done', text: '行，手挺快。经费和种子拿好，接下来自己整吧，别烦我了。' },
  'guide-skip-follow': {
    id: 'guide-skip-follow',
    text: '地图自己摸熟，任务板里给你留了活儿，自己看着办。',
  },

  // ---- 规则提示（v0.22：指导玩法，不背数值/公式） ----
  'tip-lab-first': {
    id: 'tip-lab-first',
    text: '别急着撒种子。先攒钱把实验室盖起来——知识从那儿来，组培、加倍也都得在里面弄。',
  },
  'tip-trial-lab': {
    id: 'tip-trial-lab',
    text: '试验田得贴着实验室建，上下左右都行，隔一格都不认。手续、取材、幼胚拯救全指着隔壁。',
  },
  'tip-trial-purpose': {
    id: 'tip-trial-purpose',
    text: '试验田不挣钱，是给你比品系、跨品系杂交用的；想挑变异株、扩繁留种，去实验室的小田地。普通农田是种来卖粮的，别打它主意。',
  },
  'tip-germplasm': {
    id: 'tip-germplasm',
    text: '种子库里还有个冷藏柜，地表没了的野种都在里头——山羊草、野生一粒、节节麦、野生稻。带着知识和经费去把它们领出来。',
  },
  'tip-breed-once': {
    id: 'tip-breed-once',
    text: '看中哪个品系，等它熟了再自交、杂交、回交。一株就给一次机会，动手前想清楚。',
  },
  'tip-cross-embryo': {
    id: 'tip-cross-embryo',
    text: '不同物种杂交不结籽，得把幼胚送进实验室救；救出来先别急着回交，加倍了再说。',
  },
  'tip-diversity': {
    id: 'tip-diversity',
    text: '一格塞太满容易倒伏，还招虫看病。种稀点，或者两三样间行混种，省心。',
  },
  'tip-fast-forward': {
    id: 'tip-fast-forward',
    text: '等不及就快进，花经费或者快进券；地不合适的，快进也救不回来。',
  },
  'tip-lab-built': {
    id: 'tip-lab-built',
    text: '实验室盖好了。进去先在配液台挑配方，再到超净台取材接种；架上的东西到点自己长。',
  },
  'tip-lab-enter': {
    id: 'tip-lab-enter',
    text: '进了实验室，外头的钟就慢下来了，慢慢调你的参数；架上的培养物不会停，慌什么。',
  },
  'tip-media': {
    id: 'tip-media',
    text: '配液台按阶段换配方：催愈伤、出芽、生根，各吃各的，别一罐糊到底。',
  },
  'tip-bench': {
    id: 'tip-bench',
    text: '取材前先想好要花药还是茎尖。消毒时间短了污染，泡久了外植体没命，滑条自己看着办。',
  },
  'tip-shelf': {
    id: 'tip-shelf',
    text: '架上的皿子都能点开：转接培养、快进、成苗移栽，全在里头办。',
  },
  'tip-anther': {
    id: 'tip-anther',
    text: '花药培养出来的是单倍体苗，不育；送加倍槽翻个倍，就是纯合的 DH 系。',
  },
  'tip-shoottip': {
    id: 'tip-shoottip',
    text: '茎尖快繁出的是无性系，和原株一个模子；好株想扩繁就找它。',
  },
  'tip-colchicine': {
    id: 'tip-colchicine',
    text: '秋水仙素少贪点：浓度越高、泡得越久，加倍的机会越大，死苗也越多。',
  },
  'tip-transplant': {
    id: 'tip-transplant',
    text: '成苗了就能移栽：普通农田扩繁、试验田小区做比较，点开皿子自己挑。',
  },
  'tip-tasks': {
    id: 'tip-tasks',
    text: '不知道下一步干嘛就点右上角任务板；还拿不准就来问我，反正我也闲着。',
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

/** 把台词里的 {{name}} 换成玩家称呼（纯表现，不改存档） */
export function fillMentorLine(line: MentorLine, name: string): MentorLine {
  if (!line.text || !line.text.includes('{{name}}')) return line
  return { ...line, text: line.text.replace(/\{\{name\}\}/g, name || DEFAULT_NICKNAME) }
}
