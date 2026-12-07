import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { readJsonBody } from '../lib/json';
import { activePromotionSql, syncCoffeePromotions } from '../lib/promotions';
import { adminAuthMiddleware } from '../middleware/auth';
import type { Location } from '../types';
import { districtsForCity, normalizeRegionName, taiwanCities } from '../../shared/taiwanRegions';

const router = new Hono<{ Bindings: Env }>();


// Public endpoint to get all activities (no auth required)
router.get('/activities', async (c) => {
  const availableOnly = c.req.query('available') === 'true';
  const result = await c.env.DB.prepare(
    `SELECT a.*, l.name as location_name, l.address as location_address, l.latitude as location_latitude, l.longitude as location_longitude,
            u.name as creator_name
     FROM activities a
     LEFT JOIN locations l ON a.location_id = l.id
     LEFT JOIN users u ON a.created_by = u.id
     ${availableOnly ? `WHERE a.store_brand IS NULL OR (${activePromotionSql()})` : ''}
     ORDER BY a.id DESC`
  ).all();
  return c.json({ data: result.results || [] });
});

router.get('/activities/:id', async (c) => {
  const id = c.req.param('id');
  const activity = await c.env.DB.prepare(
    `SELECT a.*, l.name as location_name, l.address as location_address, l.latitude as location_latitude, l.longitude as location_longitude
     FROM activities a
     LEFT JOIN locations l ON a.location_id = l.id
     WHERE a.id = ?`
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
  const data = results.map((location) => {
    const address = normalizeRegionName(location.address.normalize('NFKC'))
      .replace(/\s+/gu, '')
      .replace(/^\d{3}(?:\d{2,3})?/u, '');
    const city = taiwanCities.find((name) => address.startsWith(name)) ?? null;
    const district = city
      ? districtsForCity(city).find((name) => address.startsWith(city + name)) ?? null
      : null;
    return { ...location, city, district };
  });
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
  const body = await readJsonBody(c.req);

  const updates: string[] = [];
  const values: any[] = [];

  for (const [key, value] of Object.entries(body)) {
    updates.push(`${key} = ?`);
    values.push(value);
  }

  if (updates.length > 0) {
    await c.env.DB.prepare(`UPDATE locations SET ${updates.join(', ')} WHERE id = ?`)
      .bind(...values, id)
      .run();
  }

  const location = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?').bind(id).first();

  return c.json({ data: location });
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
  const result = await c.env.DB.prepare('SELECT * FROM activities ORDER BY id DESC').all();
  return c.json({ data: result.results || [], total: result.results?.length || 0 });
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

router.delete('/admin/activities/:id', adminAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const result = await c.env.DB.prepare('DELETE FROM activities WHERE id = ?').bind(id).run();

  return c.json({ success: (result.meta.changes || 0) > 0 });
});

// 批次刪除活動
router.post('/admin/activities/batch-delete', adminAuthMiddleware, async (c) => {
  const { ids } = await readJsonBody(c.req);
  if (!Array.isArray(ids) || ids.length === 0) {
    throw Errors.validation('請提供要刪除的活動 ID 列表');
  }

  const placeholders = ids.map(() => '?').join(',');
  await c.env.DB.prepare(`DELETE FROM match_participants WHERE match_id IN (SELECT id FROM matches WHERE activity_id IN (${placeholders}))`)
    .bind(...ids).run();
  await c.env.DB.prepare(`DELETE FROM matches WHERE activity_id IN (${placeholders})`)
    .bind(...ids).run();
  const result = await c.env.DB.prepare(`DELETE FROM activities WHERE id IN (${placeholders})`)
    .bind(...ids).run();

  return c.json({ success: true, deleted: result.meta.changes || 0 });
});

router.post('/admin/import-coffee-promotions', adminAuthMiddleware, async (c) => {
  const user = c.get('user' as never) as { id: number };
  const summary = await syncCoffeePromotions(c.env.DB, user.id);
  return c.json({ data: summary });
});

export default router;
