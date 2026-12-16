import { Hono } from 'hono';
import { adminAuthMiddleware } from '../middleware/auth';
import { positiveId } from '../lib/positiveId';
import { readJsonBody } from '../lib/json';
import { Errors } from '../lib/errors';

const router = new Hono<{ Bindings: Env; Variables: { user: { id: number } } }>();
router.get('/admin/security', adminAuthMiddleware, async (c) => {
  const before = c.req.query('before');
  const id = c.get('user').id;
  const rows = await c.env.DB.prepare(
    `SELECT id,kind,action,actor,status,hits,created_at,
    id > coalesce((SELECT last_id FROM security_reads WHERE user_id=?1),0) AS unread
    FROM security_events WHERE id < ?2 ORDER BY id DESC LIMIT 21`
  )
    .bind(id, before === undefined ? Number.MAX_SAFE_INTEGER : positiveId(before))
    .all<{ id: number }>();
  return c.json({
    data: rows.results.slice(0, 20),
    next_before: rows.results.length > 20 ? rows.results[19].id : null,
  });
});
router.post('/admin/security/read', adminAuthMiddleware, async (c) => {
  const { id } = await readJsonBody(c.req);
  if (!Number.isSafeInteger(id) || id < 1) throw Errors.validation('通知編號無效');
  await c.env.DB.prepare(
    `INSERT INTO security_reads(user_id,last_id)
    SELECT ?,id FROM security_events WHERE id=?
    ON CONFLICT(user_id) DO UPDATE SET last_id=max(last_id,excluded.last_id)`
  )
    .bind(c.get('user').id, id)
    .run();
  return c.json({ success: true });
});
export default router;
