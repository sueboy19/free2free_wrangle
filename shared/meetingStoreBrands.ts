export const meetingStoreBrandLabels = {
  '7-11': '7-ELEVEN',
  familymart: '全家',
  chingshin: '清心福全',
  kebuke: '可不可熟成茶行',
  macu: '麻古茶坊',
  milksha: '迷客夏',
  guiji: '龜記茗品',
  teamagic: '茶之魔手',
  '50lan': '50 嵐',
  coco: 'CoCo 都可',
} as const;

export type MeetingStoreBrand = keyof typeof meetingStoreBrandLabels;

export function isMeetingStoreBrand(brand: unknown): brand is MeetingStoreBrand {
  return typeof brand === 'string' && Object.prototype.hasOwnProperty.call(meetingStoreBrandLabels, brand);
}
