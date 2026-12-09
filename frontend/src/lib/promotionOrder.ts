import type { ActivityIdentity } from '@/services/api';
import { readPromotionMetadata } from './recurringActivities';

const quantity = '[0-9]+|[一二兩两三四五六七八九十]';
const unit = '[杯件份瓶個个]';
const quantityChars = '0-9零〇一二兩两三四五六七八九十百千萬';
const giftPattern = new RegExp(
  `(?<![${quantityChars}])(?:買\\s*)?(?<paid>${quantity})\\s*${unit}?[\\s,、]*送\\s*(?<free>${quantity})(?![${quantityChars}折.%])`,
  'u',
);

function readQuantity(value: string): number {
  const digits = '零一二三四五六七八九十';
  if (value === '兩' || value === '两') return 2;
  return digits.includes(value) ? digits.indexOf(value) : Number(value);
}

function promotionRank(activity: ActivityIdentity) {
  if (!activity.store_brand) return { savings: 0, paid: Infinity, price: Infinity };
  const value = readPromotionMetadata(activity.metadata)?.deal_type;
  const deal = (typeof value === 'string' ? value : '').normalize('NFKC').trim();
  for (const text of [deal, activity.title.normalize('NFKC')]) {
    const gift = text.match(giftPattern)?.groups;
    if (gift) {
      const paid = readQuantity(gift.paid);
      const free = readQuantity(gift.free);
      if (paid > 0 && free > 0 && Number.isSafeInteger(paid + free)) {
        const price = Number(deal.match(/(\d+(?:\.\d+)?)\s*元\s*\/\s*杯/u)?.[1]);
        return {
          savings: free / (paid + free),
          paid,
          price: paid === 1 && free === 1 && price > 0 ? price : Infinity,
        };
      }
    }
  }

  const percentOff = deal.match(/^(?:現折|折扣|省)\s*(\d+(?:\.\d+)?)\s*%$/u)?.[1];
  const priceFraction = deal.match(/^([一二三四五六七八九]|[1-9](?:\.\d+)?|[1-9][0-9])\s*折$/u)?.[1];
  const fraction = priceFraction ? readQuantity(priceFraction) : NaN;
  const savings = percentOff ? Number(percentOff) / 100 : 1 - fraction / (fraction >= 10 ? 100 : 10);
  return { savings: savings > 0 && savings <= 1 ? savings : 0, paid: Infinity, price: Infinity };
}

export function sortByPromotionValue<T>(items: readonly T[], activityOf: (item: T) => ActivityIdentity): T[] {
  return items.map((item) => ({ item, ...promotionRank(activityOf(item)) }))
    .sort((a, b) => b.savings - a.savings || a.paid - b.paid || a.price - b.price)
    .map(({ item }) => item);
}
