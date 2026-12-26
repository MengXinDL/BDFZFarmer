/** 缩略聚合图标用的作物短名与主题色（按物种 id） */
export const CROP_ICONS: Record<string, { label: string; color: string }> = {
  foxtail: { label: '狗尾', color: '#7fae4a' },
  giantFoxtail: { label: '大狗', color: '#5c9a3c' },
  goatgrass: { label: '山羊', color: '#c39a4e' },
  aegilopsTauschii: { label: '节节', color: '#a98552' },
  wildEinkorn: { label: '野一', color: '#d4904f' },
  einkorn: { label: '一粒', color: '#d2a23f' },
  wildEmmer: { label: '野二', color: '#bf7b4d' },
  emmer: { label: '二粒', color: '#b56a3f' },
  breadWheat: { label: '小麦', color: '#dc9f34' },
  wildRice: { label: '野稻', color: '#5aa66c' },
  weedyRice: { label: '杂草', color: '#7a9c50' },
  indica: { label: '籼稻', color: '#6bb272' },
  japonica: { label: '粳稻', color: '#8bb85e' },
  hybridRice: { label: '杂交', color: '#4f9d8e' },
}

export function cropIconOf(speciesId: string): { label: string; color: string } {
  return CROP_ICONS[speciesId] ?? { label: speciesId.slice(0, 2), color: '#7fae4a' }
}
