import { nextDay, taipeiDayStart } from './dates';
import { Errors } from './errors';
import type { CoffeePromoItem, CoffeePromoResponse } from '../types';

const SOURCE = 'coffee-promo-api';
const FEED_URL = 'https://coffee-promo-api-prod.ffbizs.com/promotions';
const STORE = { name: '便利商店門市', address: '各門市', latitude: 0, longitude: 0 };

export const CURRENT_UTC = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export function promotionWindowSql(at = CURRENT_UTC): string {
  return `(a.promotion_starts_at IS NULL OR a.promotion_starts_at <= ${at})
    AND (a.promotion_ends_at IS NULL OR a.promotion_ends_at > ${at})`;
}

export function activePromotionSql(at = CURRENT_UTC): string {
  return `a.promotion_enabled = 1 AND ${promotionWindowSql(at)}`;
}

export const PROMOTION_SNAPSHOT = `json_object('title', a.title, 'description', a.description,
  'store_brand', a.store_brand, 'metadata', a.metadata,
  'promotion_starts_at', a.promotion_starts_at, 'promotion_ends_at', a.promotion_ends_at)`;

export function matchActivityField(
  field: 'title' | 'description' | 'store_brand' | 'metadata' | 'promotion_starts_at' | 'promotion_ends_at',
  alias = true,
): string {
  return `CASE WHEN m.activity_snapshot IS NULL THEN a.${field}
    ELSE json_extract(m.activity_snapshot, '$.${field}') END${alias ? ' AS ' + field : ''}`;
}

function promotionDate(value: string | null | undefined, isEnd = false): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw Errors.upstream('優惠來源回傳無效日期');
  const calendarDay = taipeiDayStart(value);
  if (calendarDay) return isEnd ? nextDay(calendarDay) : calendarDay;

  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
      || !taipeiDayStart(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) {
    throw Errors.upstream('優惠來源回傳無效日期');
  }

  return new Date(value).toISOString();
}

interface ImportedPromotion {
  id: string;
  brand: string;
  title: string;
  name: string;
  metadata: string;
  startsAt: string | null;
  endsAt: string | null;
  enabled: number;
}

async function fetchPromotions(): Promise<ImportedPromotion[]> {
  const offers: ImportedPromotion[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let total: number | undefined;

  do {
    const url = new URL(FEED_URL);
    url.searchParams.set('limit', '100');
    url.searchParams.set('offset', String(offset));
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) }).catch(() => {
      throw Errors.upstream('無法取得咖啡促銷資料');
    });
    if (!response.ok) throw Errors.upstream('無法取得咖啡促銷資料');
    const page = await response.json<CoffeePromoResponse>().catch(() => {
      throw Errors.upstream('優惠來源回傳無效資料');
    });
    if (!page || !Number.isSafeInteger(page.total) || page.total < 0 || page.offset !== offset ||
        (total !== undefined && total !== page.total) || !page.data ||
        typeof page.data !== 'object' || Array.isArray(page.data)) {
      throw Errors.upstream('優惠來源的分頁資料已變更，請重新同步');
    }

    total = page.total;
    let pageCount = 0;
    for (const [brand, categories] of Object.entries(page.data)) {
      if (!categories || typeof categories !== 'object' || Array.isArray(categories)) {
        throw Errors.upstream('優惠來源回傳無效資料');
      }
      for (const [category, group] of Object.entries(categories)) {
        if (!Array.isArray(group?.items)) throw Errors.upstream('優惠來源回傳無效資料');
        for (const item of group.items as CoffeePromoItem[]) {
          const id = item?.id;
          const key = JSON.stringify([brand, id]);
          if (!Number.isSafeInteger(id) || id < 1 || seen.has(key)) {
            throw Errors.upstream('優惠來源回傳重複或無效的優惠編號，請重新同步');
          }
          seen.add(key);
          pageCount++;

          if (category !== 'coffee') continue;
          const name = item.product_name;
          if (typeof name !== 'string' || !name.trim()) throw Errors.upstream('優惠來源缺少咖啡品名');
          const dealType = typeof item.deal_type === 'string' ? item.deal_type : '';
          if (!name.includes('送') && !dealType.includes('送')) continue;

          const startsAt = promotionDate(item.start_date);
          const endsAt = promotionDate(item.end_date, true);
          if (startsAt && endsAt && startsAt >= endsAt) throw Errors.upstream('優惠來源回傳無效的有效期間');

          offers.push({
            id: String(id),
            brand,
            title: `[${brand}] ${name}`,
            name,
            startsAt,
            endsAt,
            enabled: Number(item.status === 'active'),
            metadata: JSON.stringify({
              product_name: name,
              deal_type: dealType,
              deal_category: item.deal_category,
              source_url: item.source_url,
              product_category: item.product_category,
              external_id: id,
              source: item.source,
            }),
          });
        }
      }
    }
    if (offset + pageCount > total || (offset < total && pageCount === 0)) {
      throw Errors.upstream('優惠來源回傳不完整，請重新同步');
    }
    offset += pageCount;
  } while (offset < total);

  return offers;
}

export async function syncCoffeePromotions(db: D1Database, userId: number) {
  const startedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  const offers = await fetchPromotions();
  const permitted = 'EXISTS (SELECT 1 FROM promotion_feed_sync WHERE source = ? AND run_id = ?)';
  const guard = [SOURCE, runId] as const;
  const syncedAt = new Date().toISOString();

  const operations = [
    db.prepare(`INSERT INTO promotion_feed_sync (source, started_at, run_id) VALUES (?, ?, ?)
      ON CONFLICT (source) DO UPDATE SET started_at = excluded.started_at, run_id = excluded.run_id
      WHERE excluded.started_at >= promotion_feed_sync.started_at`).bind(SOURCE, startedAt, runId),
    db.prepare(`INSERT INTO locations (name, address, latitude, longitude)
      SELECT ?, ?, ?, ? WHERE ${permitted} AND NOT EXISTS (SELECT 1 FROM locations WHERE name = ?)`)
      .bind(STORE.name, STORE.address, STORE.latitude, STORE.longitude, ...guard, STORE.name),
    // Unpublish absent offers and restore the current feed in the same transaction.
    db.prepare(`UPDATE activities SET promotion_enabled = 0
      WHERE promotion_source = ? AND promotion_enabled = 1 AND ${permitted}`)
      .bind(SOURCE, ...guard),
  ];

  for (const offer of offers) {
    operations.push(
      db.prepare(`UPDATE activities SET title = ?, description = ?, metadata = ?, promotion_starts_at = ?,
        promotion_ends_at = ?, promotion_synced_at = ?, promotion_enabled = ?
        WHERE promotion_source = ? AND store_brand = ? AND promotion_external_id = ? AND ${permitted}`)
        .bind(offer.title, offer.name, offer.metadata, offer.startsAt, offer.endsAt, syncedAt, offer.enabled,
          SOURCE, offer.brand, offer.id, ...guard),
      db.prepare(`INSERT INTO activities (title, target_count, location_id, description, created_by, store_brand,
        metadata, promotion_source, promotion_external_id, promotion_starts_at, promotion_ends_at,
        promotion_synced_at, promotion_enabled)
        SELECT ?, 2, (SELECT id FROM locations WHERE name = ? ORDER BY id LIMIT 1), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE ${permitted}
        ON CONFLICT (promotion_source, store_brand, promotion_external_id) DO NOTHING`)
        .bind(offer.title, STORE.name, offer.name, userId, offer.brand, offer.metadata, SOURCE, offer.id,
          offer.startsAt, offer.endsAt, syncedAt, offer.enabled, ...guard),
    );
  }

  const results = await db.batch(operations);
  let created = 0;
  let updated = 0;
  for (let i = 0; i < offers.length; i++) {
    updated += results[3 + i * 2].meta.changes;
    created += results[4 + i * 2].meta.changes;
  }
  return { total: offers.length, created, updated, skipped: offers.length - created - updated };
}
