import type { ActivityIdentity } from '@/services/api';
import { isHealthGoOffer, isPurchasable } from '../../../shared/promotionAvailability';

interface PromotionMetadata {
  purchase_channel?: string | null;
  eligibility?: string | null;
  source_url?: string | null;
  purchase_condition?: string | null;
  purchase_url?: string | null;
  redemption_end_date?: string | null;
  redemption_days?: number | null;
  availability?: string | null;
  product_name?: unknown;
  source?: unknown;
  deal_type?: unknown;
}

export function readPromotionMetadata(metadata?: string | null): PromotionMetadata | null {
  try {
    return metadata ? JSON.parse(metadata) : null;
  } catch {
    return null;
  }
}

const monthlyPattern = /每月\s*([1-9]|[12]\d|3[01])\s*[號号日]/u;

function normalizedText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

function promotionStart(activity: ActivityIdentity): number {
  const start = Date.parse(activity.promotion_starts_at ?? '');
  return Number.isFinite(start) ? start : Number.NEGATIVE_INFINITY;
}

interface DisplayedActivity<T extends ActivityIdentity> {
  activity: T;
  name: string;
  monthlyDay?: string;
}

export function groupRecurringActivities<T extends ActivityIdentity>(activities: readonly T[]) {
  const groups = new Map<string, DisplayedActivity<T>>();
  const keysById = new Map<string, string>();

  for (const activity of activities) {
    const metadata = readPromotionMetadata(activity.metadata);
    if (isHealthGoOffer(metadata) || !isPurchasable(metadata)) continue;
    const name = typeof metadata?.product_name === 'string' && metadata.product_name
      ? metadata.product_name
      : activity.title;
    const recurring = metadata?.source === 'recurring';
    const normalizedName = normalizedText(name);
    const monthlyDay = recurring ? normalizedName.match(monthlyPattern)?.[1] : undefined;
    const dealType = typeof metadata?.deal_type === 'string' ? normalizedText(metadata.deal_type) : '';
    const key = recurring
      ? JSON.stringify([activity.store_brand, normalizedName.replace(monthlyPattern, '每月$1號'), dealType])
      : String(activity.id);

    keysById.set(String(activity.id), key);
    const existing = groups.get(key);
    if (existing) {
      const start = promotionStart(activity);
      const existingStart = promotionStart(existing.activity);
      if (start < existingStart || (start === existingStart && activity.id <= existing.activity.id)) continue;
    }
    groups.set(key, { activity, name, monthlyDay });
  }

  return {
    items: Array.from(groups.values()),
    findById(id: string) {
      const key = keysById.get(id);
      return key === undefined ? undefined : groups.get(key)?.activity;
    },
  };
}
