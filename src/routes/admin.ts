import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { readJsonBody } from '../lib/json';
import { activePromotionSql, promotionWindowSql, syncCoffeePromotions } from '../lib/promotions';
import { adminAuthMiddleware } from '../middleware/auth';
import type { Location, MeetingStoreCatalogEntry } from '../types';
import { districtsForCity, normalizeRegionName, taiwanCities, taiwanDistricts } from '../../shared/taiwanRegions';
import { isMeetingStoreBrand } from '../../shared/meetingStoreBrands';

const router = new Hono<{ Bindings: Env }>();
const ACTIVITIES_WITH_DETAILS = `SELECT a.*, l.name AS location_name, l.address AS location_address,
  l.latitude AS location_latitude, l.longitude AS location_longitude, u.name AS creator_name
  FROM activities a
  LEFT JOIN locations l ON a.location_id = l.id
  LEFT JOIN users u ON a.created_by = u.id`;

const districtNames = [...new Set(Object.values(taiwanDistricts).flat())];

function splitLocationAddress(address: string) {
  const compact = address.normalize('NFKC').replace(/\s+/gu, '');
  const postalCode = compact.match(/^\d{3}(?:\d{2,3})?/u)?.[0] ?? '';
  const localAddress = compact.slice(postalCode.length);
  const normalized = normalizeRegionName(localAddress);
  const city = taiwanCities.find((name) => normalized.startsWith(name)) ?? null;
  return { postalCode, city, remainder: localAddress.slice(city?.length ?? 0) };
}

function withLocationRegion(location: Location) {
  const { city, remainder } = splitLocationAddress(location.address);
  const normalized = normalizeRegionName(remainder);
  const district = city
    ? districtsForCity(city).find((name) => normalized.startsWith(name)) ?? null
    : null;
  return { ...location, city, district };
}

function addressWithRegion(address: string, city: string, district: string) {
  const { postalCode, city: addressCity, remainder } = splitLocationAddress(address);
  const normalized = normalizeRegionName(remainder);
  const addressDistrict = districtNames.find((name) => normalized.startsWith(name));
  if ((addressCity && addressCity !== city) || (addressDistrict && addressDistrict !== district)) {
    throw Errors.validation('地址中的縣市或行政區與選擇的地區不符');
  }
  const street = remainder.slice(addressDistrict?.length ?? 0);
  if (!street) throw Errors.validation('請填寫縣市及行政區以外的地址');
  return addressCity && addressDistrict ? address : postalCode + city + district + street;
}

router.get('/admin/meeting-store-catalog', adminAuthMiddleware, async (c) => {
  const brand = c.req.query('brand')?.trim();
  const city = normalizeRegionName(c.req.query('city'));
  const district = normalizeRegionName(c.req.query('district'));
  const keyword = normalizeRegionName(c.req.query('q')?.normalize('NFKC'));
  const rawPage = c.req.query('page') ?? '1';
  const rawLimit = c.req.query('limit') ?? '25';
  const page = Number(rawPage);
  const limit = Number(rawLimit);
  const offset = (page - 1) * limit;

  if (!/^\d+$/u.test(rawPage) || !Number.isSafeInteger(page) || !Number.isSafeInteger(offset) || page < 1 ||
    !/^\d+$/u.test(rawLimit) || limit < 1 || limit > 100) {
    throw Errors.validation('頁碼須為正整數，每頁可查詢 1 到 100 筆');
  }
  if ((brand && !isMeetingStoreBrand(brand)) ||
    (city && !taiwanCities.includes(city)) || (district && !districtsForCity(city).includes(district)) ||
    keyword.length > 120) {
    throw Errors.validation('請選擇有效的品牌及地區，搜尋關鍵字最多 120 字');
  }

  const filters: string[] = [];
  const params: string[] = [];
  for (const [column, value] of [['brand', brand], ['city', city], ['district', district]] as const) {
    if (value) {
      filters.push(`${column} = ?`);
      params.push(value);
    }
  }
  if (keyword) {
    filters.push(`(instr(replace(lower(name), '台', '臺'), lower(?)) > 0
      OR instr(replace(lower(address), '台', '臺'), lower(?)) > 0)`);
    params.push(keyword, keyword);
  }
  const where = filters.length ? 'WHERE ' + filters.join(' AND ') : '';
  const [count, rows] = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM meeting_store_catalog ${where}`).bind(...params),
    c.env.DB.prepare(
      `SELECT id, brand, city, district, name, address FROM meeting_store_catalog ${where}
       ORDER BY brand, city, district, name, address, id LIMIT ? OFFSET ?`,
    ).bind(...params, limit, offset),
  ]);
  c.header('Cache-Control', 'private, no-store');
  return c.json({ data: rows.results, total: Number(count.results[0].total) });
});

router.post('/admin/meeting-store-catalog', adminAuthMiddleware, async (c) => {
  const body = await readJsonBody(c.req);
  const brand = body.brand;
  const city = normalizeRegionName(body.city);
  const district = normalizeRegionName(body.district);
  const name = typeof body.name === 'string' ? body.name.normalize('NFKC').trim() : '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (!isMeetingStoreBrand(brand) || !districtsForCity(city).includes(district)) {
    throw Errors.validation('請選擇支援的品牌及有效的縣市、行政區');
  }
  if (!name || name.length > 100 || !address || address.length > 200) {
    throw Errors.validation('請填寫門市名稱與地址，名稱最多 100 字，地址最多 200 字');
  }
  const fullAddress = addressWithRegion(address, city, district);
  if (fullAddress.length > 200) throw Errors.validation('完整門市地址最多 200 字');

  const store = await c.env.DB.prepare(
    `INSERT INTO meeting_store_catalog (brand, city, district, name, address)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (brand, city, district, name, address) DO NOTHING
     RETURNING id, brand, city, district, name, address`,
  ).bind(brand, city, district, name, fullAddress).first<MeetingStoreCatalogEntry>();
  if (!store) throw Errors.conflict('這筆門市已收錄');
  return c.json({ data: store }, 201);
});

router.get('/activities', async (c) => {
  const availableOnly = c.req.query('available') === 'true';
  c.header('Cache-Control', 'no-store');
  const result = await c.env.DB.prepare(
    `${ACTIVITIES_WITH_DETAILS}
     WHERE a.unpublished_by_admin = 0
       ${availableOnly ? `AND (a.store_brand IS NULL OR (${activePromotionSql()}))` : ''}
     ORDER BY a.id DESC`
  ).all();
  return c.json({ data: result.results || [] });
});

router.get('/activities/:id', async (c) => {
  const id = c.req.param('id');
  c.header('Cache-Control', 'no-store');
  const activity = await c.env.DB.prepare(
    `SELECT a.*, l.name as location_name, l.address as location_address, l.latitude as location_latitude, l.longitude as location_longitude
     FROM activities a
     LEFT JOIN locations l ON a.location_id = l.id
     WHERE a.id = ? AND a.unpublished_by_admin = 0`
  )
    .bind(id)
    .first();

  if (!activity) {
    throw Errors.notFound('Activity');
  }

  return c.json({ data: activity });
});

// Public endpoint to get all locations (no auth required)
router.get('/locations', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM locations ORDER BY id DESC').all();
  return c.json({ data: result.results || [] });
});

router.get('/locations/:id', async (c) => {
  const id = c.req.param('id');
  const location = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?').bind(id).first();

  if (!location) {
    throw Errors.notFound('Location');
  }

  return c.json({ data: location });
});

router.post('/admin/locations', adminAuthMiddleware, async (c) => {
  const body = await readJsonBody(c.req);
  const { name, address, latitude, longitude } = body;

  if (!name || !address || latitude === undefined || longitude === undefined) {
    throw Errors.validation('Missing required fields');
  }

  const result = await c.env.DB.prepare(
    `INSERT INTO locations (name, address, latitude, longitude) VALUES (?, ?, ?, ?)`
  )
    .bind(name, address, latitude, longitude)
    .run();

  const location = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?')
    .bind(result.meta.last_row_id)
    .first();

  return c.json({ data: location });
});

router.get('/admin/locations', adminAuthMiddleware, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM locations ORDER BY id DESC').all<Location>();
  const data = results.map(withLocationRegion);
  return c.json({ data, total: data.length });
});

router.get('/admin/locations/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const location = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?').bind(id).first();

  if (!location) {
    throw Errors.notFound('Location');
  }

  return c.json({ data: location });
});

router.put('/admin/locations/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const { city, district, ...fields } = await readJsonBody(c.req);

  for (const [key, value] of Object.entries(fields)) {
    switch (key) {
      case 'name':
      case 'address':
        if (typeof value !== 'string' || !value.trim()) throw Errors.validation('請填寫地點名稱與地址');
        fields[key] = value.trim();
        break;
      case 'latitude':
      case 'longitude':
        if (typeof value !== 'number' || !Number.isFinite(value)) throw Errors.validation('請填寫有效的座標');
        break;
      default:
        throw Errors.validation('地點欄位無法更新');
    }
  }

  if (city !== undefined || district !== undefined) {
    const selectedCity = normalizeRegionName(city);
    const selectedDistrict = normalizeRegionName(district);
    if (!districtsForCity(selectedCity).includes(selectedDistrict)) {
      throw Errors.validation('請選擇有效的縣市及行政區');
    }
    if (typeof fields.address !== 'string') throw Errors.validation('請填寫地址');
    fields.address = addressWithRegion(fields.address, selectedCity, selectedDistrict);
  }

  const updates = Object.keys(fields).map((key) => `${key} = ?`);
  const location = updates.length
    ? await c.env.DB.prepare(`UPDATE locations SET ${updates.join(', ')} WHERE id = ? RETURNING *`)
      .bind(...Object.values(fields), id).first<Location>()
    : await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?').bind(id).first<Location>();

  if (!location) throw Errors.notFound('Location');
  return c.json({ data: withLocationRegion(location) });
});

router.delete('/admin/locations/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const result = await c.env.DB.prepare('DELETE FROM locations WHERE id = ?').bind(id).run();

  return c.json({ success: (result.meta.changes || 0) > 0 });
});

router.post('/admin/activities', adminAuthMiddleware, async (c) => {
  const body = await readJsonBody(c.req);
  const { title, target_count, location_id, description, store_brand, metadata } = body;

  if (!title || !target_count || !location_id) {
    throw Errors.validation('Missing required fields');
  }

  const user = c.get('user' as never);

  const result = await c.env.DB.prepare(
    `INSERT INTO activities (title, target_count, location_id, description, created_by, store_brand, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(title, target_count, location_id, description || null, (user as any).id, store_brand || null, metadata || null)
    .run();

  const activity = await c.env.DB.prepare('SELECT * FROM activities WHERE id = ?')
    .bind(result.meta.last_row_id)
    .first();

  return c.json({ data: activity });
});

router.get('/admin/activities', adminAuthMiddleware, async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const result = await c.env.DB.prepare(`${ACTIVITIES_WITH_DETAILS} ORDER BY a.id DESC`).all();
  return c.json({ data: result.results || [], total: result.results?.length || 0 });
});

router.put('/admin/activities/:id/publication', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const { published } = await readJsonBody(c.req);
  if (typeof published !== 'boolean') throw Errors.validation('請指定活動是否上架');

  const updated = await c.env.DB.prepare(
    `UPDATE activities AS a
     SET unpublished_by_admin = ?1,
         promotion_enabled = CASE WHEN ?1 = 0 AND promotion_source IS NULL THEN 1 ELSE promotion_enabled END
     WHERE a.id = ?2 AND (?1 = 1 OR a.store_brand IS NULL OR (
       (a.promotion_source IS NULL OR a.promotion_enabled = 1) AND ${promotionWindowSql()}
     ))
     RETURNING id, unpublished_by_admin`,
  ).bind(Number(!published), id).first<{ id: number; unpublished_by_admin: 0 | 1 }>();
  if (!updated) {
    const activity = await c.env.DB.prepare('SELECT id FROM activities WHERE id = ?').bind(id).first();
    if (!activity) throw Errors.notFound('Activity', '活動不存在');
    throw Errors.conflict('優惠尚未開始、已到期或來源已下架，無法重新上架');
  }

  return c.json({ data: { id: updated.id, published: updated.unpublished_by_admin === 0 } });
});

router.get('/admin/activities/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const activity = await c.env.DB.prepare('SELECT * FROM activities WHERE id = ?').bind(id).first();

  if (!activity) {
    throw Errors.notFound('Activity');
  }

  return c.json({ data: activity });
});

router.put('/admin/activities/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const body = await readJsonBody(c.req);

  const updates: string[] = [];
  const values: any[] = [];

  for (const [key, value] of Object.entries(body)) {
    updates.push(`${key} = ?`);
    values.push(value);
  }

  if (updates.length > 0) {
    await c.env.DB.prepare(`UPDATE activities SET ${updates.join(', ')} WHERE id = ?`)
      .bind(...values, id)
      .run();
  }

  const activity = await c.env.DB.prepare('SELECT * FROM activities WHERE id = ?').bind(id).first();

  return c.json({ data: activity });
});

async function deleteActivitiesWithoutMatches(db: D1Database, ids: number[]) {
  const requestedIds = JSON.stringify(ids);
  // The guard covers the entire selection in the same write, including concurrent match creation.
  const [deletion, blocked] = await db.batch<{ activity_id: number }>([
    db.prepare(`DELETE FROM activities
      WHERE id IN (SELECT value FROM json_each(?1))
        AND NOT EXISTS (
          SELECT 1 FROM matches WHERE activity_id IN (SELECT value FROM json_each(?1))
        )`).bind(requestedIds),
    db.prepare(`SELECT DISTINCT activity_id FROM matches
      WHERE activity_id IN (SELECT value FROM json_each(?)) ORDER BY activity_id`).bind(requestedIds),
  ]);

  if (blocked.results.length > 0) {
    throw Errors.conflict('選取的活動已有揪團紀錄，請改用「下架」以保留原連結與報名紀錄。', {
      blocked_activity_ids: blocked.results.map(({ activity_id }) => activity_id),
    });
  }
  return deletion.meta.changes || 0;
}

router.delete('/admin/activities/:id', adminAuthMiddleware, async (c) => {
  const rawId = c.req.param('id');
  const id = Number(rawId);
  if (!/^\d+$/u.test(rawId) || !Number.isSafeInteger(id) || id < 1) {
    throw Errors.validation('請提供有效的活動 ID');
  }
  const deleted = await deleteActivitiesWithoutMatches(c.env.DB, [id]);
  return c.json({ success: deleted > 0 });
});

// 批次刪除活動
router.post('/admin/activities/batch-delete', adminAuthMiddleware, async (c) => {
  const { ids } = await readJsonBody(c.req);
  if (!Array.isArray(ids) || ids.length === 0 ||
      ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    throw Errors.validation('請提供有效的活動 ID 列表');
  }

  const deleted = await deleteActivitiesWithoutMatches(c.env.DB, ids);
  return c.json({ success: true, deleted });
});

router.post('/admin/import-coffee-promotions', adminAuthMiddleware, async (c) => {
  const user = c.get('user' as never) as { id: number };
  const summary = await syncCoffeePromotions(c.env.DB, user.id);
  return c.json({ data: summary });
});

export default router;
