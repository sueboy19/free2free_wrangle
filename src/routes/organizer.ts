import { Hono } from 'hono';
import { Errors } from '../lib/errors';
import { positiveId } from '../lib/positiveId';
import { confirmAttendance } from '../lib/confirmation';
import { readJsonBody } from '../lib/json';
import { MATCH_IS_FULL_SQL } from '../lib/matchCapacity';
import { activePromotionSql, CURRENT_UTC, PROMOTION_SNAPSHOT } from '../lib/promotions';
import { authMiddleware, organizerAuthMiddleware } from '../middleware/auth';
import { normalizeRegionName, districtsForCity } from '../../shared/taiwanRegions';

const router = new Hono<{ Bindings: Env }>();

// Helper function to verify user is not organizer
async function verifyOrganizer(db: D1Database, matchId: number, userId: number): Promise<void> {
  const match = await db.prepare('SELECT * FROM matches WHERE id = ?').bind(matchId).first();

  if (!match) {
    throw Errors.notFound('Match', '揪團不存在');
  }

  // Check if user is the organizer
  if ((match as any).organizer_id !== userId) {
    throw Errors.forbidden('只有主揪才能執行此操作');
  }
}

function getMatchAdmission(db: D1Database, id: number) {
  return db
    .prepare(
      `SELECT m.organizer_id, m.status, m.match_time, ${MATCH_IS_FULL_SQL} AS is_full
     FROM matches m JOIN activities a ON a.id = m.activity_id WHERE m.id = ?`
    )
    .bind(id)
    .first<{ organizer_id: number; status: string; match_time: string; is_full: number }>();
}

router.post('/matches', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const body = await readJsonBody(c.req);
  const { activity_id, match_time } = body ?? {};
  if (!Number.isSafeInteger(activity_id) || activity_id < 1) {
    throw Errors.validation('請選擇有效的活動');
  }

  const isoDateTime =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;
  if (typeof match_time !== 'string' || !isoDateTime.test(match_time)) {
    throw Errors.validation('揪團時間格式無效');
  }

  // Older clients sent Taipei wall time without an offset.
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/.test(match_time);
  const timestamp = Date.parse(hasOffset ? match_time : match_time + '+08:00');
  const date = new Date(match_time.slice(0, 10) + 'T00:00:00Z');
  if (
    !Number.isFinite(timestamp) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== match_time.slice(0, 10) ||
    timestamp <= Date.now()
  ) {
    throw Errors.validation('揪團時間必須是有效的未來時間');
  }

  const activity = await c.env.DB.prepare(
    'SELECT store_brand, unpublished_by_admin FROM activities WHERE id = ?'
  )
    .bind(activity_id)
    .first<{ store_brand: string | null; unpublished_by_admin: number }>();
  if (!activity) {
    throw Errors.notFound('Activity', '活動不存在');
  }
  if (activity.unpublished_by_admin) throw Errors.conflict('活動已下架，無法建立新揪團');

  const meetingName = typeof body.meeting_name === 'string' ? body.meeting_name.trim() : '';
  const meetingAddress =
    typeof body.meeting_address === 'string' ? body.meeting_address.trim() : '';
  const meetingCity = normalizeRegionName(body.meeting_city);
  const meetingDistrict = normalizeRegionName(body.meeting_district);
  if (!districtsForCity(meetingCity).includes(meetingDistrict)) {
    throw Errors.validation('請選擇有效的見面縣市與行政區');
  }
  if (
    meetingName.length > 100 ||
    meetingAddress.length > 200 ||
    ((activity.store_brand || meetingName || meetingAddress) && (!meetingName || !meetingAddress))
  ) {
    throw Errors.validation('請填寫門市名稱（最多 100 字）與地址（最多 200 字）');
  }

  const matchTime = new Date(timestamp).toISOString();
  const match = await c.env.DB.prepare(
    `INSERT INTO matches (activity_id, organizer_id, match_time, status, meeting_name, meeting_address,
                         meeting_city, meeting_district, activity_snapshot)
     SELECT a.id, ?, ?, 'open', ?, ?, ?, ?,
       CASE WHEN a.store_brand IS NOT NULL THEN ${PROMOTION_SNAPSHOT} END
     FROM activities a
     WHERE a.id = ? AND a.unpublished_by_admin = 0 AND (
       a.store_brand IS NULL OR ((${activePromotionSql()}) AND (${activePromotionSql('?2')}))
     )
     RETURNING id, activity_id, organizer_id, match_time, status, meeting_name, meeting_address,
               meeting_city, meeting_district`
  )
    .bind(
      (user as any).id,
      matchTime,
      meetingName || null,
      meetingAddress || null,
      meetingCity,
      meetingDistrict,
      activity_id
    )
    .first();

  if (!match)
    throw Errors.conflict('活動已下架、優惠已失效、尚未開始，或所選見面時間超出優惠有效期間');
  return c.json({ data: match });
});

router.post('/matches/:id/confirm', authMiddleware, async (c) => {
  const user = c.get('user' as never) as { id: number };
  return c.json({ data: await confirmAttendance(c.env.DB, Number(c.req.param('id')), user.id) });
});

router.put('/matches/:id/status', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const id = Number(c.req.param('id'));
  const body = await readJsonBody(c.req);
  const { status } = body;

  if (!['open', 'completed', 'cancelled'].includes(status)) {
    throw Errors.validation('Invalid status');
  }
  if (status === 'completed') {
    return c.json({ data: await confirmAttendance(c.env.DB, id, (user as any).id, true) });
  }

  // Verify user is the organizer
  await verifyOrganizer(c.env.DB, id, (user as any).id);

  const match = await c.env.DB.prepare(
    `UPDATE matches SET status = ?
     WHERE id = ? AND (status = 'open' OR status = ?) AND (host_confirmed_at IS NULL OR ?='cancelled')
     RETURNING *`
  )
    .bind(status, id, status, status)
    .first();
  if (!match) throw Errors.conflict('揪團已完成或已取消，請重新整理');

  return c.json({ data: match });
});

router.post('/matches/:id/join', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const matchId = positiveId(c.req.param('id'));

  const userId = (user as any).id;

  const participant = await c.env.DB.prepare(
    `INSERT INTO match_participants (match_id, user_id, status, joined_at)
     SELECT m.id, ?, 'pending', datetime('now')
     FROM matches m JOIN activities a ON a.id = m.activity_id
     WHERE m.id = ? AND m.status = 'open' AND m.completion_invalid=0 AND m.organizer_id <> ?
       AND m.match_time > ${CURRENT_UTC} AND NOT ${MATCH_IS_FULL_SQL}
     ON CONFLICT (match_id, user_id) DO NOTHING
     RETURNING *`
  )
    .bind(userId, matchId, userId)
    .first();

  if (participant) {
    return c.json({ data: participant });
  }

  const match = await getMatchAdmission(c.env.DB, matchId);
  if (!match) {
    throw Errors.notFound('Match', '揪團不存在');
  }
  if (match.status !== 'open' || Date.parse(match.match_time) <= Date.now()) {
    throw Errors.conflict('揪團未開放，無法參與');
  }
  if (match.organizer_id === userId) {
    throw Errors.forbidden('主揪不能參與自己的揪團');
  }

  const existing = await c.env.DB.prepare(
    'SELECT status FROM match_participants WHERE match_id = ? AND user_id = ?'
  )
    .bind(matchId, userId)
    .first<{ status: string }>();
  if (existing)
    throw Errors.conflict('您已經參與過此揪團', { participation_status: existing.status });
  if (match.is_full) throw Errors.conflict('揪團已額滿');
  throw Errors.conflict('申請狀態已變更，請重新整理再試');
});

router.put('/matches/:matchId/participants/:participantId', organizerAuthMiddleware, async (c) => {
  const user = c.get('user' as never);
  const participantId = positiveId(c.req.param('participantId'));
  const matchId = positiveId(c.req.param('matchId'));
  const body = await readJsonBody(c.req);
  const { status } = body;

  if (!['approved', 'rejected', 'withdrawn'].includes(status)) {
    throw Errors.validation('Invalid status');
  }

  // Verify user is the organizer
  await verifyOrganizer(c.env.DB, matchId, (user as any).id);

  const updatedParticipant = await c.env.DB.prepare(
    `UPDATE match_participants SET status = ?1
     WHERE id = ?2 AND match_id = ?3
       AND confirmed_at IS NULL AND (status = 'pending' OR (?1 = 'withdrawn' AND status = 'approved'))
       AND EXISTS (
         SELECT 1 FROM matches m JOIN activities a ON a.id = m.activity_id
         WHERE m.id = ?3 AND m.organizer_id = ?4 AND m.status = 'open'
           AND m.host_confirmed_at IS NULL AND m.completion_invalid=0
           AND (?1 <> 'approved' OR NOT ${MATCH_IS_FULL_SQL})
       )
     RETURNING *`
  )
    .bind(status, participantId, matchId, (user as any).id)
    .first();

  if (!updatedParticipant) {
    const match = await getMatchAdmission(c.env.DB, matchId);
    if (match?.status !== 'open') {
      throw Errors.conflict('揪團已關閉或已完成，無法變更報名狀態');
    }

    const application = await c.env.DB.prepare(
      'SELECT status FROM match_participants WHERE id = ? AND match_id = ?'
    )
      .bind(participantId, matchId)
      .first<{ status: string }>();
    if (!application) {
      throw Errors.notFound('Participant', '參與者不存在');
    }
    if (application.status === 'pending' && status === 'approved' && match.is_full) {
      throw Errors.conflict('揪團已額滿，只能核准一位參加者');
    }

    throw Errors.conflict('申請狀態已變更，請重新整理');
  }

  return c.json({ data: updatedParticipant });
});

router.delete('/matches/:id', authMiddleware, async (c) => {
  const user = c.get('user' as never);
  const id = positiveId(c.req.param('id'));

  // Verify user is the organizer
  await verifyOrganizer(c.env.DB, id, (user as any).id);

  const noCases = `NOT EXISTS (SELECT 1 FROM moderation_cases WHERE match_id = ?1)
    AND NOT EXISTS (SELECT 1 FROM matches WHERE id=?1 AND host_confirmed_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM match_participants WHERE match_id=?1 AND confirmed_at IS NOT NULL)`;
  const [, , , result] = await c.env.DB.batch([
    c.env.DB.prepare(
      `DELETE FROM review_likes WHERE ${noCases} AND review_id IN (SELECT id FROM reviews WHERE match_id = ?1)`
    ).bind(id),
    c.env.DB.prepare(`DELETE FROM reviews WHERE match_id = ?1 AND ${noCases}`).bind(id),
    c.env.DB.prepare(`DELETE FROM match_participants WHERE match_id = ?1 AND ${noCases}`).bind(id),
    c.env.DB.prepare(`DELETE FROM matches WHERE id = ?1 AND ${noCases}`).bind(id),
  ]);
  if (
    !result.meta.changes &&
    (await c.env.DB.prepare('SELECT id FROM moderation_cases WHERE match_id = ? LIMIT 1')
      .bind(id)
      .first())
  ) {
    throw Errors.conflict('此揪團涉及回報案件，須保留供審查');
  }
  if (!result.meta.changes) throw Errors.conflict('已有見面確認紀錄，無法刪除揪團');

  return c.json({ success: (result.meta.changes || 0) > 0 });
});

router.delete('/matches/:id/join', authMiddleware, () => {
  throw Errors.forbidden('只有主揪可以撤回報名');
});

export default router;
