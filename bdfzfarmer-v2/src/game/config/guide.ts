/** 引导模式 Ch.0（M2：平移/缩放/选中/种下第一株/看单株卡/买地） */

export type GuideStepId =
  | 'pan'
  | 'zoom'
  | 'select-origin'
  | 'plant-seed'
  | 'view-card'
  | 'buy-neighbor'

export interface Reward {
  money?: number
  knowledge?: number
  starterSeeds?: number
  fastForwardTickets?: number
}

export interface GuideStepDef {
  id: GuideStepId
  title: string
  text: string
  /** 完成任务后发的基础资源 */
  reward: Reward
}

export const GUIDE_STEPS: GuideStepDef[] = [
  {
    id: 'pan',
    title: '拖动地图',
    text: '拖动地图，看看咱们站周围有多大（电脑按住左键，手机单指滑动）。',
    reward: { money: 6000 },
  },
  {
    id: 'zoom',
    title: '缩放视野',
    text: '滚轮拉近、拉远试试（手机双指捏合），别把浮岛看丢了。',
    reward: { money: 6000 },
  },
  {
    id: 'select-origin',
    title: '选中主岛',
    text: '点一下中间那块 (0,0) 红土地，那是咱们的初始中心。',
    reward: { money: 6000 },
  },
  {
    id: 'plant-seed',
    title: '种下第一株',
    text: '主岛选中后按「种植」，选狗尾草种子种下去（引导期自动快进到成熟）。',
    reward: { money: 6000 },
  },
  {
    id: 'view-card',
    title: '看看单株',
    text: '选中岛上的作物，按「单株」打开单株卡——同一批种子，每株也长得不一样。',
    reward: { money: 6000 },
  },
  {
    id: 'buy-neighbor',
    title: '买下第一块新岛',
    text: '点主岛旁边云里的虚影，再按底部「买下这块浮岛」——看它“啪”地弹上来。',
    reward: { money: 6000, starterSeeds: 27, knowledge: 11000 },
  },
]

export const GUIDE_TOTAL_REWARD: Required<Reward> = GUIDE_STEPS.reduce(
  (acc, s) => ({
    money: acc.money + (s.reward.money ?? 0),
    knowledge: acc.knowledge + (s.reward.knowledge ?? 0),
    starterSeeds: acc.starterSeeds + (s.reward.starterSeeds ?? 0),
    fastForwardTickets: acc.fastForwardTickets + (s.reward.fastForwardTickets ?? 0),
  }),
  { money: 0, knowledge: 0, starterSeeds: 0, fastForwardTickets: 0 },
)
