import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { positiveId } from '../lib/positiveId';
import { readJsonBody } from '../lib/json';
import { matchPartnersSql, reviewPartnersSql } from '../lib/matchReviews';
import { matchActivityField } from '../lib/promotions';
import { adminAuthMiddleware, authMiddleware } from '../middleware/auth';

const router = new Hono<{ Bindings: Env }>();
const CASE_MATCH = 'JOIN matches m ON m.id = mc.match_id JOIN activities a ON a.id = m.activity_id';
const CASE_PAIR_REVIEW = `r.match_id = mc.match_id AND (
  (r.reviewer_id = mc.reporter_id AND r.reviewee_id = mc.counterpart_id) OR
  (r.reviewee_id = mc.reporter_id AND r.reviewer_id = mc.counterpart_id)
)`;

function requiredText(value: unknown, label: string) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > 1000) throw Errors.validation(`請填寫${label}，最多 1000 字`);
  return text;
}

router.post('/reviews/:id/report', authMiddleware, async (c) => {
  const { id: userId } = c.get('user' as never) as { id: number };
  const reviewId = positiveId(c.req.param('id'));
  const { reason } = await readJsonBody(c.req);
  const description = requiredText(reason, '檢舉原因');
  const db = c.env.DB;
  const entry = await db
    .prepare(
      `INSERT INTO moderation_cases (kind, match_id, review_id, reporter_id, counterpart_id, reason)
     SELECT 'review', m.id, r.id, ?1, r.reviewer_id, ?3
     FROM reviews r JOIN matches m ON m.id = r.match_id
     WHERE r.id = ?2 AND r.reviewee_id = ?1 AND r.hidden = 0 AND r.reviewer_id IN (${reviewPartnersSql('?1')})
     ON CONFLICT DO NOTHING RETURNING id`
    )
    .bind(userId, reviewId, description)
    .first<{ id: number }>();
  if (entry) return c.json({ data: entry }, 201);

  const existing = await db
    .prepare(
      "SELECT id FROM moderation_cases WHERE review_id = ? AND reporter_id = ? AND status = 'open'"
    )
    .bind(reviewId, userId)
    .first<{ id: number }>();
  if (existing) throw Errors.conflict('這筆評價已檢舉', { case_id: existing.id });
  throw Errors.notFound('Review', '找不到可檢舉的評價');
});

router.post('/matches/:id/disputes', authMiddleware, async (c) => {
  const { id: userId } = c.get('user' as never) as { id: number };
  const matchId = positiveId(c.req.param('id'));
  const { counterpart_id, reason } = await readJsonBody(c.req);
  if (!Number.isSafeInteger(counterpart_id) || counterpart_id < 1 || counterpart_id === userId) {
    throw Errors.validation('請選擇有效的回報對象');
  }
  const description = requiredText(reason, '爭議說明');
  const db = c.env.DB;
  const entry = await db
    .prepare(
      `INSERT INTO moderation_cases (kind, match_id, reporter_id, counterpart_id, reason)
     SELECT 'dispute', m.id, ?1, ?3, ?4 FROM matches m
     WHERE m.id = ?2 AND ?3 IN (${matchPartnersSql('?1')})
     ON CONFLICT DO NOTHING RETURNING id`
    )
    .bind(userId, matchId, counterpart_id, description)
    .first<{ id: number }>();
  if (entry) return c.json({ data: entry }, 201);

  const existing = await db
    .prepare(
      `SELECT id FROM moderation_cases WHERE match_id = ?1 AND kind = 'dispute' AND status = 'open'
       AND min(reporter_id, counterpart_id) = min(?2, ?3) AND max(reporter_id, counterpart_id) = max(?2, ?3)`
    )
    .bind(matchId, userId, counterpart_id)
    .first<{ id: number }>();
  if (existing) throw Errors.conflict('你與此團員已有待處理的爭議');
  throw Errors.forbidden('只有主揪與已核准的參加者可以回報雙方的爭議');
});

router.get('/admin/moderation/cases', adminAuthMiddleware, async (c) => {
  const status = c.req.query('status') ?? 'open';
  if (!['open', 'resolved'].includes(status)) throw Errors.validation('案件狀態無效');
  const cursor = c.req.query('before');
  c.header('Cache-Control', 'private, no-store');
  const { results } = await c.env.DB.prepare(
    `SELECT mc.id, mc.kind, mc.status, mc.created_at, mc.automated, ${matchActivityField('title', false)} AS match_title
     FROM moderation_cases mc ${CASE_MATCH}
     WHERE mc.status = ?1 AND (?2 IS NULL OR mc.id < ?2)
     ORDER BY mc.id DESC LIMIT 21`
  )
    .bind(status, cursor === undefined ? null : positiveId(cursor))
    .all<{ id: number }>();
  const data = results.slice(0, 20);
  return c.json({ data, next_before: results.length > 20 ? data.at(-1)?.id : null });
});

router.get('/admin/moderation/cases/:id', adminAuthMiddleware, async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const caseId = positiveId(c.req.param('id'));
  const db = c.env.DB;
  const [cases, history, reviews] = await db.batch([
    db
      .prepare(
        `SELECT mc.*, m.organizer_id, m.status AS match_status, ${matchActivityField('title', false)} AS match_title,
              reporter.name AS reporter_name, counterpart.name AS counterpart_name,
              reporter_application.status AS reporter_participation, counterpart_application.status AS counterpart_participation
       FROM moderation_cases mc ${CASE_MATCH}
       JOIN users reporter ON reporter.id = mc.reporter_id
       JOIN users counterpart ON counterpart.id = mc.counterpart_id
       LEFT JOIN match_participants reporter_application ON reporter_application.match_id = m.id
         AND reporter_application.user_id = mc.reporter_id
       LEFT JOIN match_participants counterpart_application ON counterpart_application.match_id = m.id
         AND counterpart_application.user_id = mc.counterpart_id
       WHERE mc.id = ?`
      )
      .bind(caseId),
    db
      .prepare(
        `SELECT ma.id, ma.review_id, ma.action, ma.note, ma.created_at, u.name AS admin_name
       FROM moderation_actions ma JOIN users u ON u.id = ma.admin_id
       WHERE ma.case_id = ? ORDER BY ma.case_version DESC`
      )
      .bind(caseId),
    db
      .prepare(
        `SELECT r.id, r.score, r.comment, r.hidden, author.name AS reviewer_name, recipient.name AS reviewee_name
       FROM moderation_cases mc JOIN reviews r ON ${CASE_PAIR_REVIEW}
       JOIN users author ON author.id = r.reviewer_id JOIN users recipient ON recipient.id = r.reviewee_id
       WHERE mc.id = ? AND (mc.kind = 'dispute' OR r.id = mc.review_id) ORDER BY r.id`
      )
      .bind(caseId),
  ]);
  const entry = cases.results[0];
  if (!entry) throw Errors.notFound('Case', '案件不存在');
  return c.json({ data: { ...entry, history: history.results, reviews: reviews.results } });
});

router.post('/admin/moderation/cases/:id/actions', adminAuthMiddleware, async (c) => {
  const caseId = positiveId(c.req.param('id'));
  const { id: adminId } = c.get('user' as never) as { id: number };
  const { action, version, note, review_id, invalidate_match } = await readJsonBody(c.req);
  const invalidate = invalidate_match === true;
  if (invalidate && action !== 'resolve') throw Errors.validation('只能在爭議結案時判定無效');
  if (
    !['keep', 'hide', 'restore', 'resolve'].includes(action) ||
    !Number.isSafeInteger(version) ||
    version < 0
  ) {
    throw Errors.validation('處理方式或案件版本無效');
  }
  if (
    review_id != null &&
    (!Number.isSafeInteger(review_id) || review_id < 1 || !['hide', 'restore'].includes(action))
  ) {
    throw Errors.validation('評價編號無效');
  }
  const decision =
    (invalidate ? '查證揪團無效，取消該團信用與未領獎勵，已領咖啡豆將沖銷。' : '') +
    requiredText(note, '處理說明');
  const db = c.env.DB;
  // The case version guards all three writes in the same transaction, including concurrent decisions.
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT INTO moderation_actions (case_id, admin_id, case_version, action, note, review_id, invalidate_match)
       SELECT mc.id, ?3, mc.version, ?4, ?5, r.id, ?7 FROM moderation_cases mc
       LEFT JOIN reviews r ON r.id = COALESCE(mc.review_id, ?6) AND ${CASE_PAIR_REVIEW}
       WHERE mc.id = ?1 AND mc.version = ?2 AND ((?7=0 AND mc.automated=0) OR (mc.kind='dispute'
         AND NOT EXISTS (SELECT 1 FROM matches WHERE id=mc.match_id AND organizer_id=?3)
         AND NOT EXISTS (SELECT 1 FROM match_participants WHERE match_id=mc.match_id AND user_id=?3)
         AND ?3 NOT IN (mc.reporter_id, mc.counterpart_id))) AND (
         (mc.kind = 'dispute' AND mc.status = 'open' AND ?4 = 'resolve') OR
         (mc.kind = 'review' AND mc.status = 'open' AND (
           (?4 = 'keep' AND r.hidden = 0) OR (?4 = 'resolve' AND r.hidden = 1)
         )) OR
         ((?6 IS NULL OR r.id = ?6) AND ((?4 = 'hide' AND r.hidden = 0) OR (?4 = 'restore' AND r.hidden = 1)))
       )`
      )
      .bind(caseId, version, adminId, action, decision, review_id ?? null, Number(invalidate)),
    db
      .prepare(
        `UPDATE reviews SET hidden = CASE ?3 WHEN 'hide' THEN 1 ELSE 0 END
       WHERE ?3 IN ('hide', 'restore') AND id = (
         SELECT ma.review_id FROM moderation_cases mc JOIN moderation_actions ma ON ma.case_id = mc.id
         WHERE mc.id = ?1 AND mc.version = ?2 AND ma.case_version = mc.version
       )`
      )
      .bind(caseId, version, action),
    db
      .prepare(
        `UPDATE moderation_cases SET status = CASE WHEN kind = 'review' OR ?3 = 'resolve' THEN 'resolved' ELSE status END,
         version = version + 1
       WHERE id = ?1 AND version = ?2 AND EXISTS (
         SELECT 1 FROM moderation_actions WHERE case_id = ?1 AND case_version = ?2
       )`
      )
      .bind(caseId, version, action),
  ]);
  if (!insert.meta.changes) {
    const entry = await db
      .prepare('SELECT id FROM moderation_cases WHERE id = ?')
      .bind(caseId)
      .first();
    if (!entry) throw Errors.notFound('Case', '案件不存在');
    throw Errors.conflict('案件狀態已變更或無法執行此操作，請重新確認');
  }
  return c.json({ success: true }, 201);
});

router.get('/notifications', authMiddleware, async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const { id: userId } = c.get('user' as never) as { id: number };
  const cursor = c.req.query('before');
  const { results } = await c.env.DB.prepare(
    `SELECT ma.id, mc.match_id, mc.kind, ma.action, ma.note, ma.created_at,
            ${matchActivityField('title', false)} AS match_title, nr.user_id IS NOT NULL AS is_read
     FROM moderation_actions ma JOIN moderation_cases mc ON mc.id = ma.case_id ${CASE_MATCH}
     LEFT JOIN moderation_notice_reads nr ON nr.action_id = ma.id AND nr.user_id = ?1
     WHERE ?1 IN (mc.reporter_id, mc.counterpart_id) AND (?2 IS NULL OR ma.id < ?2)
     ORDER BY ma.id DESC LIMIT 21`
  )
    .bind(userId, cursor === undefined ? null : positiveId(cursor))
    .all<{ id: number }>();
  const data = results.slice(0, 20);
  return c.json({ data, next_before: results.length > 20 ? data.at(-1)?.id : null });
});

router.put('/notifications/:id/read', authMiddleware, async (c) => {
  const { id: userId } = c.get('user' as never) as { id: number };
  const actionId = positiveId(c.req.param('id'));
  const result = await c.env.DB.prepare(
    `INSERT INTO moderation_notice_reads (action_id, user_id)
     SELECT ma.id, ?1 FROM moderation_actions ma JOIN moderation_cases mc ON mc.id = ma.case_id
     WHERE ma.id = ?2 AND ?1 IN (mc.reporter_id, mc.counterpart_id)
     ON CONFLICT(action_id, user_id) DO UPDATE SET user_id = excluded.user_id RETURNING action_id`
  )
    .bind(userId, actionId)
    .first();
  if (!result) throw Errors.notFound('Notification', '通知不存在');
  return c.json({ success: true });
});

export default router;
