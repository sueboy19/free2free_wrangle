import { activityBrandLabels } from './meetingStoreBrands';
import type { HostCredit } from './hostCredit';

export const coffeeBrands = {
  '7-11': activityBrandLabels['7-11'],
  familymart: activityBrandLabels.familymart,
  hilife: activityBrandLabels.hilife,
  okmart: activityBrandLabels.okmart,
  pxmart: activityBrandLabels.pxmart,
  simplemart: activityBrandLabels.simplemart,
  starbucks: '星巴克',
};
export type CoffeeBrand = keyof typeof coffeeBrands;
export const brandIds = Object.keys(coffeeBrands) as CoffeeBrand[];
export const stampGoal = 5;

export const rewards = {
  host: { name: '主揪完成揪團', beans: 150 },
  verifiedHost: { name: '有效開團加碼', beans: 350 },
  guest: { name: '參加並完成揪團', beans: 100 },
  verifiedGuest: { name: '雙方確認參團加碼', beans: 50 },
  firstHost: { name: '首次成功主揪', beans: 30 },
  friend: { name: '首次與新夥伴見面', beans: 50 },
  mutual: { name: '雙方完成互評', beans: 20 },
};
export type RewardKind = keyof typeof rewards;
export const rewardKinds = Object.keys(rewards) as RewardKind[];
export type RewardCounts = Record<RewardKind, number>;
export const hostBeans = rewards.host.beans + rewards.verifiedHost.beans;
export const guestBeans = rewards.guest.beans + rewards.verifiedGuest.beans;

export const achievements = {
  first: { name: '第一口咖啡', description: '完成 1 次咖啡揪團', goal: 1, icon: 'coffee' },
  morning: { name: '晨間咖啡師', description: '在早上 5 點至中午前完成 5 次咖啡揪團', goal: 5, icon: 'sun' },
  explorer: { name: '咖啡探險家', description: '收集 5 個不同咖啡品牌', goal: 5, icon: 'book' },
  social: { name: '社交達人', description: '與 10 位不同夥伴完成揪團', goal: 10, icon: 'users' },
  host: { name: '揪團常勝軍', description: '成功主揪 30 次（含歷史團）', goal: 30, icon: 'trophy' },
  regular: { name: '老朋友', description: '與同一位夥伴完成 10 次揪團', goal: 10, icon: 'heart' },
  reviewer: { name: '暖心回饋', description: '完成 3 團雙向互評', goal: 3, icon: 'check' },
  collector: { name: '咖啡收藏家', description: '同一品牌集滿 5 枚印章', goal: stampGoal, icon: 'medal' },
} as const;
export type AchievementId = keyof typeof achievements;
export const achievementIds = Object.keys(achievements) as AchievementId[];

export interface FarmCollection {
  today: number;
  held: number;
  credit: HostCredit;
  confirmMatchId: number | null;
  weeklyMatches: number;
  counts: RewardCounts;
  pending: RewardCounts;
  available: number;
  title: AchievementId | null;
  progress: Record<AchievementId, number>;
  stamps: Record<CoffeeBrand, number>;
}

export function hasAchievement(collection: FarmCollection, id: AchievementId) {
  return collection.progress[id] >= achievements[id].goal;
}
