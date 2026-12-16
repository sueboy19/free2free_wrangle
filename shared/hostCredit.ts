export interface HostCredit {
  successful: number;
  partners: number;
  rating: number | null;
  ratings: number;
}

export const hostRanks = [
  { goal: 1, title: '新手主揪' },
  { goal: 5, title: '銅牌主揪' },
  { goal: 10, title: '銀牌主揪' },
  { goal: 20, title: '金牌主揪' },
  { goal: 50, title: '咖啡達人' },
  { goal: 100, title: '傳奇主揪' },
];

export function hostRank(count: number) {
  return [...hostRanks].reverse().find(rank => count >= rank.goal)?.title ?? '尚無有效開團';
}

export interface Completion {
  host: boolean;
  guest: boolean;
  approved: number;
  confirmed: number;
  invalid: boolean;
  legacy: boolean;
}
