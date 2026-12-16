const WEEK = 7 * 86_400_000;
const MONDAY = Date.parse('1970-01-05T00:00:00+08:00');

export function weekStart(now: number) {
  return MONDAY + Math.floor((now - MONDAY) / WEEK) * WEEK;
}

const festivals = [
  { name: '咖啡豐收祭', crop: 60, tasks: 3, matches: 1 },
  { name: '晨光集點週', crop: 30, tasks: 6, matches: 1 },
  { name: '好友咖啡節', crop: 45, tasks: 3, matches: 2 },
];

export const goals = ['crop', 'tasks', 'matches'] as const;
export type Goal = typeof goals[number];
export interface FarmEvent {
  startsAt: number;
  endsAt: number;
  name: string;
  next: string;
  challenges: { id: Goal; target: number; progress: number; reward: number; claimed: boolean }[];
  available: number;
}

export function currentEvent(now: number, progress: Record<Goal, number>, claimed: Goal[]): FarmEvent {
  const startsAt = weekStart(now);
  const index = ((startsAt - MONDAY) / WEEK) % festivals.length;
  const festival = festivals[index];
  const rewards = { crop: 30, tasks: 40, matches: 80 };
  const challenges = goals.map(id => ({
    id, target: festival[id], progress: progress[id], reward: rewards[id], claimed: claimed.includes(id),
  }));
  return {
    startsAt, endsAt: startsAt + WEEK, name: festival.name, next: festivals[(index + 1) % festivals.length].name,
    challenges, available: challenges.reduce((sum, c) => sum + (c.progress >= c.target && !c.claimed ? c.reward : 0), 0),
  };
}

export type BoardMetric = 'crop' | 'level';
export type BoardScope = 'all' | 'friends';
export interface RankEntry {
  rank: number;
  name: string;
  score: number;
  mine: boolean;
}
export interface Leaderboard {
  entries: RankEntry[];
  myRank: number | null;
  myScore: number;
  startsAt: number;
}
