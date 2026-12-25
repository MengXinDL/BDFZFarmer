import { LandTypes } from '@/game/core/landTypes'
import type { ILandInfo } from '@/game/core/landTypes'

/** 25 种地形（5 温带 × 5 湿带）的名称、描述与颜色（沿用 react 分支数据） */
export const LAND_INFOS: Record<LandTypes, ILandInfo> = {
  [LandTypes.NONE]: { color: 0xffffff, name: '无', description: '未知或错误的土地类型' },

  [LandTypes.FROZEN_ARID]: { color: 0xf5ffde, name: '永久冻土', description: '一直冻着，别指望解冻。什么都种不活。' },
  [LandTypes.FROZEN_DRY]: { color: 0x56ffe5, name: '冰丘地', description: '冰块垒的丘，化不了。耐寒的野草还能扎下根。' },
  [LandTypes.FROZEN_NORMAL]: { color: 0x7affd0, name: '碎冰原', description: '碎冰碴子地，永远不化。只配长点耐寒野草。' },
  [LandTypes.FROZEN_WET]: { color: 0x80eaff, name: '冰川', description: '全是冰，万年不化。耐寒的草勉强能活。' },
  [LandTypes.FROZEN_FLOODED]: { color: 0xd2f7ff, name: '冰盖', description: '一层厚冰盖着，别想它化。种点耐寒野草凑合。' },

  [LandTypes.COLD_ARID]: { color: 0x6d6d6d, name: '岩石荒地', description: '冷、干、硬得硌手。也就耐寒野草肯长。' },
  [LandTypes.COLD_DRY]: { color: 0x80715d, name: '碎石地', description: '满地碎石，又冷又干，土硬。耐寒野草能凑合。' },
  [LandTypes.COLD_NORMAL]: { color: 0x9d794a, name: '冷土地', description: '天冷，土倒还像样。耐寒的庄稼能种。' },
  [LandTypes.COLD_WET]: { color: 0x654a10, name: '泥泞地', description: '又冷又湿，一脚泥。喜水又耐寒的作物正合适。' },
  [LandTypes.COLD_FLOODED]: { color: 0x3c3f07, name: '寒带沼泽', description: '天冷，到处是泥和水。耐寒的喜水作物能活。' },

  [LandTypes.WARM_ARID]: { color: 0xc4b570, name: '砂砾地', description: '暖是暖，土又干又碎又硬。种耐旱的。' },
  [LandTypes.WARM_DRY]: { color: 0xad9500, name: '黄土高地', description: '天气温暖，土偏干。耐旱作物正合适。' },
  [LandTypes.WARM_NORMAL]: { color: 0xad3900, name: '红土地', description: '暖和，土肥。温带作物大多能在这儿落脚。' },
  [LandTypes.WARM_WET]: { color: 0x484f00, name: '沼泽地', description: '温暖，泥多水多。喜温喜水的作物长得欢。' },
  [LandTypes.WARM_FLOODED]: { color: 0x421600, name: '泥滩', description: '温暖，土上常年覆着水。耐涝的半水生作物合适。' },

  [LandTypes.HOT_ARID]: { color: 0xc7a304, name: '沙漠', description: '又热又干，全是沙。耐旱耐干的作物上。' },
  [LandTypes.HOT_DRY]: { color: 0xfffcde, name: '盐碱地', description: '又热又干，遍地盐碱。专挑耐盐的种。' },
  [LandTypes.HOT_NORMAL]: { color: 0xfff36e, name: '热带平原', description: '热，土肥。热带作物尽管种。' },
  [LandTypes.HOT_WET]: { color: 0x595000, name: '泥沼', description: '炎热，泥泞多水。喜温喜水的作物合适。' },
  [LandTypes.HOT_FLOODED]: { color: 0x2a4209, name: '沼泽', description: '炎热，几乎泡在水里。喜温的水生作物能长。' },

  [LandTypes.BURNING_ARID]: { color: 0xc45108, name: '熔岩地', description: '滚烫的岩浆地。种什么都白搭。' },
  [LandTypes.BURNING_DRY]: { color: 0x909197, name: '火山灰地', description: '灼热干燥，全是火山灰。种不了。' },
  [LandTypes.BURNING_NORMAL]: { color: 0xeaea50, name: '硫磺地', description: '天气灼热，土倒肥，可惜硫磺熏着，种不活。' },
  [LandTypes.BURNING_WET]: { color: 0x6897ba, name: '热泉地', description: '灼热，泥泞多水，还冒着热气。种不了。' },
  [LandTypes.BURNING_FLOODED]: { color: 0x0046ba, name: '地热泉', description: '灼热，常年积水。种不了。' },
}
