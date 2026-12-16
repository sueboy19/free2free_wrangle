export const treeRules = { water: 10, together: 10, meeting: 50, cycle: 100, beans: 50 };
export const greetings = {
  cheers: '乾杯！今天也一起加油',
  thanks: '謝謝你照顧我們的咖啡樹',
  hello: '喝杯咖啡，休息一下吧',
};
export type Greeting = keyof typeof greetings;
export type TreeAction = 'invite' | 'accept' | 'decline' | 'cancel' | 'remove'
  | 'water' | 'harvest' | 'greet' | 'share' | 'dismiss';

export interface TreeMatch {
  id: number;
  title: string;
  match_time: string;
}

export interface CoffeeFriend {
  id: number;
  name: string;
  meetings: number;
  since: number;
  generation: string | null;
  status: 'available' | 'incoming' | 'outgoing' | 'active';
  tree: {
    startedAt: number;
    points: number;
    repeats: number;
    beans: number;
    watered: boolean;
    partnerWatered: boolean;
    greeted: boolean;
    greeting: Greeting | null;
    greetingDay: string | null;
    shared: TreeMatch | null;
    sharedByMe: boolean;
    canShare: boolean;
  } | null;
}

export interface Grove {
  friends: CoffeeFriend[];
  matches: TreeMatch[];
  day: string;
  serverTime: number;
}

export interface TreeInput {
  generation: string | null;
  greeting?: Greeting;
  matchId?: number;
}
