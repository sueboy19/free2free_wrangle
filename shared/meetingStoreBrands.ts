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

// Brands without a store catalog can use manual addresses or previous meetings.
export const activityBrandLabels = {
  ...meetingStoreBrandLabels, hilife: '萊爾富', okmart: 'OK 超商', pxmart: '全聯', simplemart: '美廉社',
} as const;
export function isActivityBrand(brand: unknown): brand is keyof typeof activityBrandLabels {
  return typeof brand === 'string' && Object.prototype.hasOwnProperty.call(activityBrandLabels, brand);
}

export function isMeetingStoreBrand(brand: unknown): brand is MeetingStoreBrand {
  return typeof brand === 'string' && Object.prototype.hasOwnProperty.call(meetingStoreBrandLabels, brand);
}
