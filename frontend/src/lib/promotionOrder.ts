import type { ActivityIdentity } from '@/services/api';
import { readPromotionMetadata } from './recurringActivities';
import { promotionEnd } from './promotionDeadline';

import { coffeeValue } from '../../../shared/coffeeValue';

function promotionRank(activity: ActivityIdentity, value: unknown) {
  const rank = activity.store_brand && coffeeValue(activity.title, value);
  if (rank) return rank;
  const deal = typeof value === 'string' ? value.normalize('NFKC').trim() : '';
  const percentOff = deal.match(/^(?:現折|折扣|省)\s*(\d+(?:\.\d+)?)\s*%$/u)?.[1];
  const priceFraction = deal.match(/^([一二三四五六七八九]|[1-9](?:\.\d+)?|[1-9][0-9])\s*折$/u)?.[1];
  const fraction = priceFraction ? Number(priceFraction) || '零一二三四五六七八九'.indexOf(priceFraction) : NaN;
  const savings = percentOff ? Number(percentOff) / 100 : 1 - fraction / (fraction >= 10 ? 100 : 10);
  return { savings: savings > 0 && savings <= 1 ? savings : 0, paid: Infinity, price: Infinity };
}

export function sortByPromotionValue<T>(items: readonly T[], activityOf: (item: T) => ActivityIdentity): T[] {
  return items.map((item) => {
    const activity = activityOf(item);
    const metadata = readPromotionMetadata(activity.metadata);
    return { item, ...promotionRank(activity, metadata?.deal_type),
      end: promotionEnd(activity.promotion_ends_at) ?? Infinity };
  })
    .sort((a, b) => b.savings - a.savings ||
      a.paid - b.paid || a.price - b.price || a.end - b.end)
    .map(({ item }) => item);
}
