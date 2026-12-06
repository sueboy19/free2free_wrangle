import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { readJsonBody } from '../lib/json';
import { authMiddleware } from '../middleware/auth';

const router = new Hono<{ Bindings: Env }>();

router.post('/reviews', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const body = await readJsonBody(c.req);
  const { match_id, reviewee_id, score, comment } = body;

  if (!match_id || !reviewee_id || score === undefined) {
    throw Errors.validation('Missing required fields');
  }

  if (score < 1 || score > 5) {
    throw Errors.validation('Score must be between 1 and 5');
  }

  // Verify match exists
  const match = await c.env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(match_id).first();

  if (!match) {
    throw Errors.notFound('Match', '配對不存在');
  }

  // Verify match is completed (can only review completed matches)
  if ((match as any).status !== 'completed') {
    throw Errors.conflict('只能評分已完成的配對');
  }

  // Verify reviewer participated in the match
  const reviewerParticipation = await c.env.DB.prepare(
    'SELECT * FROM match_participants WHERE match_id = ? AND user_id = ?'
  )
    .bind(match_id, (user as any).id)
    .first();

  if (!reviewerParticipation) {
    throw Errors.forbidden('您未參與此配對，無法評分');
  }

  // Verify reviewee is also a participant (can only review someone you participated with)
  const revieweeParticipation = await c.env.DB.prepare(
    'SELECT * FROM match_participants WHERE match_id = ? AND user_id = ?'
  )
    .bind(match_id, reviewee_id)
    .first();

  if (!revieweeParticipation) {
    throw Errors.validation('被評分者未參與此配對');
  }

  // Cannot review yourself
  if (reviewee_id === (user as any).id) {
    throw Errors.validation('不能評分自己');
  }

  // Check if already reviewed this user for this match
  const existingReview = await c.env.DB.prepare(
    'SELECT * FROM reviews WHERE match_id = ? AND reviewer_id = ? AND reviewee_id = ?'
  )
    .bind(match_id, (user as any).id, reviewee_id)
    .first();

  if (existingReview) {
    throw Errors.conflict('您已經評分過此用戶');
  }

  const result = await c.env.DB.prepare(
    `INSERT INTO reviews (match_id, reviewer_id, reviewee_id, score, comment, created_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`
  )
    .bind(match_id, (user as any).id, reviewee_id, score, comment || null)
    .run();

  const review = await c.env.DB.prepare('SELECT * FROM reviews WHERE id = ?')
    .bind(result.meta.last_row_id)
    .first();

  return c.json({ data: review });
});

router.get('/reviews', async (c) => {
  const matchId = c.req.query('match_id');
  const reviewerId = c.req.query('reviewer_id');

  // Build query with proper parameter binding to prevent SQL injection
  let query = 'SELECT * FROM reviews WHERE 1=1';
  const params: any[] = [];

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

  const result = await c.env.DB.prepare('DELETE FROM reviews WHERE id = ? AND reviewer_id = ?')
    .bind(reviewId, (user as any).id)
    .run();

  return c.json({ success: (result.meta.changes || 0) > 0 });
});

export default router;
