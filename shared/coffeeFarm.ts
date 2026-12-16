import type { FarmCollection } from './farmCollection';
import type { FarmEvent } from './farmEvents';
import type { DecorAction, FarmDecor } from './farmDecor';

// One whole bean is an hour's worth of production at 1 bean/hour.
// Keeping integer units preserves partial beans across harvests and upgrades.
export const BEAN_UNITS = 3_600_000;
export const STORAGE_HOURS = 24;
export const dailyRewards = { checkin: 10, harvest: 15, offers: 10 };
export type FarmTask = keyof typeof dailyRewards;
export type FarmAction = FarmTask | 'upgrade' | 'rewards' | 'title' | 'event' | DecorAction;

export const farmLevels = [
  { name: '咖啡幼苗', rate: 5, cost: 30 },
  { name: '雙葉小園', rate: 8, cost: 120 },
  { name: '陽光苗圃', rate: 12, cost: 300 },
  { name: '山坡果園', rate: 18, cost: 550 },
  { name: '迷你農場', rate: 25, cost: 900 },
  { name: '綠野農場', rate: 30, cost: 1400 },
  { name: '山林小屋', rate: 36, cost: 2200 },
  { name: '烘豆工坊', rate: 44, cost: 3200 },
  { name: '山丘咖啡館', rate: 52, cost: 4600 },
  { name: '雲端莊園', rate: 60, cost: 0 },
];

export interface FarmState {
  debt: number;
  decor: FarmDecor;
  event: FarmEvent;
  collection: FarmCollection;
  level: number;
  beans: number;
  version: number;
  productionUnits: number;
  serverTime: number;
  resetsAt: number;
  completed: Record<FarmTask, boolean>;
}

export function productionAfter(units: number, elapsedMs: number, rate: number) {
  return Math.min(rate * STORAGE_HOURS * BEAN_UNITS, units + Math.max(0, elapsedMs) * rate);
}
