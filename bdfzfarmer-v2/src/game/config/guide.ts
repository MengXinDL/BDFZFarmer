/** 引导模式 Ch.0（M2：平移/缩放/选中/种下第一株/看单株卡/买地） */

export type GuideStepId =
  | 'pan'
  | 'zoom'
  | 'select-origin'
  | 'plant-seed'
  | 'view-card'
  | 'harvest-crop'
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
  /** 完成任务后发的基础资源 */
  reward: Reward
}

export const GUIDE_STEPS: GuideStepDef[] = [
  {
    id: 'pan',
    title: '四处走走',
    reward: { money: 6000 },
  },
  {
    id: 'zoom',
    title: '看仔细点',
    reward: { money: 6000 },
  },
  {
    id: 'select-origin',
    title: '认下这块地',
    reward: { money: 6000 },
  },
  {
    id: 'plant-seed',
    title: '种下狗尾草',
    reward: { money: 6000 },
  },
  {
    id: 'view-card',
    title: '翻翻底细',
    reward: { money: 6000 },
  },
  {
    id: 'harvest-crop',
    title: '收第一茬',
    reward: { money: 6000 },
  },
  {
    id: 'buy-neighbor',
    title: '再买一块岛',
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
