import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { readJsonBody } from '../lib/json';
import { reviewPartnersSql } from '../lib/matchReviews';
import { authMiddleware } from '../middleware/auth';

const router = new Hono<{ Bindings: Env }>();

router.post('/reviews', authMiddleware, async (c) => {
  const { id: reviewerId } = c.get('user' as never) as { id: number };
  const body = await readJsonBody(c.req);
  const { match_id, reviewee_id, score, comment } = body;

  if (!match_id || !reviewee_id || score === undefined) {
    throw Errors.validation('Missing required fields');
  }

  if (!Number.isSafeInteger(match_id) || match_id < 1 ||
      !Number.isSafeInteger(reviewee_id) || reviewee_id < 1) {
    throw Errors.validation('揪團或評價對象無效');
  }
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw Errors.validation('Score must be between 1 and 5');
  }
  if (reviewee_id === reviewerId) {
    throw Errors.validation('不能評分自己');
  }
  if (comment != null && (typeof comment !== 'string' || comment.trim().length > 500)) {
    throw Errors.validation('留言最多 500 字');
  }

  // Keep eligibility and the duplicate check in the same D1 write.
  const review = await c.env.DB.prepare(
    `INSERT INTO reviews (match_id, reviewer_id, reviewee_id, score, comment, created_at)
     SELECT m.id, ?1, ?2, ?3, ?4, datetime('now') FROM matches m
     WHERE m.id = ?5 AND ?2 IN (${reviewPartnersSql('?1')})
       AND NOT EXISTS (
         SELECT 1 FROM reviews WHERE match_id = m.id AND reviewer_id = ?1 AND reviewee_id = ?2
       )
     RETURNING *`
  ).bind(reviewerId, reviewee_id, score, comment?.trim() || null, match_id).first();
  if (review) return c.json({ data: review });

  const state = await c.env.DB.prepare(
    `SELECT m.status, ?2 IN (${reviewPartnersSql('?1')}) AS can_review,
       m.organizer_id = ?1 OR EXISTS (
         SELECT 1 FROM match_participants WHERE match_id = m.id AND user_id = ?1 AND status = 'approved'
       ) AS eligible_viewer
     FROM matches m WHERE m.id = ?3`
  ).bind(reviewerId, reviewee_id, match_id).first<{ status: string; can_review: number; eligible_viewer: number }>();

  if (!state) throw Errors.notFound('Match', '配對不存在');
  if (state.status !== 'completed') throw Errors.conflict('只能評分已完成的配對');
  if (!state.eligible_viewer) throw Errors.forbidden('您未參與此配對，無法評分');
  if (!state.can_review) throw Errors.validation('只能在主揪與已核准的參加者之間互評');
  throw Errors.conflict('您已經評分過此用戶');
});

router.get('/reviews', async (c) => {
  c.header('Cache-Control', 'no-store');
  const matchId = c.req.query('match_id');
  const reviewerId = c.req.query('reviewer_id');

  // Build query with proper parameter binding to prevent SQL injection
  let query = 'SELECT * FROM reviews WHERE hidden = 0';
  const params: string[] = [];

  if (matchId) {
    query += ' AND match_id = ?';
    params.push(matchId);
  }

  if (reviewerId) {
    query += ' AND reviewer_id = ?';
    params.push(reviewerId);
  }

  query += ' ORDER BY created_at DESC';

  // Use parameterized query instead of direct binding iteration
  const stmt = c.env.DB.prepare(query);
  const result = await stmt.bind(...params).all();

  return c.json({ data: result.results || [] });
});

router.post('/reviews/:id/like', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const reviewId = c.req.param('id');
  const body = await readJsonBody(c.req);
  const { is_like } = body;

  if (typeof is_like !== 'boolean') {
    throw Errors.validation('is_like must be a boolean');
  }

  const visible = await c.env.DB.prepare('SELECT id FROM reviews WHERE id = ? AND hidden = 0').bind(reviewId).first();
  if (!visible) throw Errors.notFound('Review', '評價不存在');

  const existing = await c.env.DB.prepare(
    'SELECT * FROM review_likes WHERE review_id = ? AND user_id = ?'
  )
    .bind(reviewId, (user as any).id)
    .first();

  if (existing) {
    await c.env.DB.prepare(
      'UPDATE review_likes SET is_like = ? WHERE review_id = ? AND user_id = ?'
    )
      .bind(is_like ? 1 : 0, reviewId, (user as any).id)
      .run();
  } else {
    await c.env.DB.prepare(
      'INSERT INTO review_likes (review_id, user_id, is_like) VALUES (?, ?, ?)'
    )
      .bind(reviewId, (user as any).id, is_like ? 1 : 0)
      .run();
  }

  return c.json({ success: true });
});

router.delete('/reviews/:id', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const reviewId = c.req.param('id');

  const removable = `id = ?1 AND reviewer_id = ?2 AND NOT EXISTS (
    SELECT 1 FROM moderation_cases mc WHERE mc.match_id = reviews.match_id AND (
      mc.review_id = reviews.id OR (mc.kind = 'dispute' AND
        min(mc.reporter_id, mc.counterpart_id) = min(reviews.reviewer_id, reviews.reviewee_id) AND
        max(mc.reporter_id, mc.counterpart_id) = max(reviews.reviewer_id, reviews.reviewee_id))
    )
  )`;
  const [, result] = await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM review_likes WHERE review_id IN (SELECT id FROM reviews WHERE ${removable})`)
      .bind(reviewId, (user as any).id),
    c.env.DB.prepare(`DELETE FROM reviews WHERE ${removable}`).bind(reviewId, (user as any).id),
  ]);
  if (!result.meta.changes && await c.env.DB.prepare('SELECT id FROM reviews WHERE id = ? AND reviewer_id = ?')
    .bind(reviewId, (user as any).id).first()) {
    throw Errors.conflict('此評價涉及回報案件，須保留供審查');
  }

  return c.json({ success: (result.meta.changes || 0) > 0 });
});

export default router;
