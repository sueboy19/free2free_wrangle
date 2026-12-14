import { createSharedComposable, useTimestamp } from '@vueuse/core';

// One clock for all visible cards, including pages left open across midnight.
export const usePromotionClock = createSharedComposable(() => useTimestamp({ interval: 30_000 }));

const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function promotionEnd(value?: string | null) {
  const end = Date.parse(value ?? '');
  return Number.isFinite(end) ? end : null;
}

function taipeiDay(timestamp: number) {
  return Math.floor((timestamp + 8 * 3_600_000) / 86_400_000);
}

export function promotionDeadline(end: number, now: number) {
  // The API uses an exclusive end. Midnight means the previous day is the last valid day.
  const lastValid = end - 1;
  const days = taipeiDay(lastValid) - taipeiDay(now);
  const reminder = now >= end ? '已到期' : ['今天到期', '明天到期', '後天到期'][days];
  return { text: dateFormat.format(lastValid), reminder, expired: now >= end };
}
