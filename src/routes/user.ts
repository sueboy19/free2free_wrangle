import { Hono } from 'hono';
import { page } from '../lib/page';
import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';
import { Errors } from '../lib/errors';
import { creditFields, creditOf } from '../lib/confirmation';
import type { Completion } from '../../shared/hostCredit';
import { BUY_ONE_GET_ONE_SQL, MATCH_IS_FULL_SQL } from '../lib/matchCapacity';
import { getDisputePartners, getReviewPartners, reviewPartnersSql } from '../lib/matchReviews';
import { nextDay, taipeiDayStart } from '../lib/dates';
import {
  activePromotionSql,
  CURRENT_UTC,
  matchActivityField,
  PUBLIC_FEED_SQL,
} from '../lib/promotions';
import { normalizeRegionName, districtsForCity, locationRegion } from '../../shared/taiwanRegions';
import { isMeetingStoreBrand } from '../../shared/meetingStoreBrands';

const router = new Hono<{ Bindings: Env }>();

// 硬上限：防止請求過多資料
const MAX_MATCHES_PER_PAGE = 100;
const MAX_MEETING_STORES = 10;

const completionFields = `m.host_confirmed_at, m.completion_invalid, mp.confirmed_at,
  (SELECT count(*) FROM match_participants p WHERE p.match_id=m.id AND p.status='approved'
    AND p.user_id<>m.organizer_id) AS approved_count,
  (SELECT count(*) FROM match_participants p WHERE p.match_id=m.id AND p.status='approved'
    AND p.confirmed_at IS NOT NULL AND p.user_id<>m.organizer_id) AS confirmed_count`;

function completionOf(row: Record<string, unknown>, viewer?: number): Completion | undefined {
  if (!canSeeMeetingDetails(viewer, row)) return;
  return {
    host: !!row.host_confirmed_at,
    guest: !!row.confirmed_at,
    approved: Number(row.approved_count),
    confirmed: Number(row.confirmed_count),
    invalid: !!row.completion_invalid,
    legacy: row.status === 'completed' && !row.host_confirmed_at,
  };
}

function canSeeMeetingDetails(
  viewerId: number | undefined,
  match: { organizer_id?: unknown; participation_status?: unknown }
) {
  return (
    (viewerId !== undefined && viewerId === match.organizer_id) ||
    match.participation_status === 'approved'
  );
}

router.get('/meeting-store-catalog', authMiddleware, async (c) => {
  const brand = c.req.query('brand');
  const city = normalizeRegionName(c.req.query('meeting_city'));
  const district = normalizeRegionName(c.req.query('meeting_district'));
  const keyword = normalizeRegionName(c.req.query('q')?.normalize('NFKC'));
  if (
    !isMeetingStoreBrand(brand) ||
    !districtsForCity(city).includes(district) ||
    keyword.length > 120
  ) {
    throw Errors.validation('請選擇有效的品牌及見面地區，搜尋關鍵字最多 120 字');
  }

  c.header('Cache-Control', 'private, no-store');
  const { results } = await c.env.DB.prepare(
    `SELECT name, address FROM meeting_store_catalog
     WHERE brand = ? AND city = ? AND district = ?
       AND instr(replace(lower(name), '台', '臺'), lower(?)) > 0
     ORDER BY name, id
     LIMIT ?`
  )
    .bind(brand, city, district, keyword, MAX_MEETING_STORES)
    .all<{ name: string; address: string }>();
  return c.json({ data: results });
});

router.get('/user/meeting-stores', authMiddleware, async (c) => {
  const user = c.get('user' as never) as { id: number };
  const brand = c.req.query('brand')?.trim();
  const city = normalizeRegionName(c.req.query('meeting_city'));
  const district = normalizeRegionName(c.req.query('meeting_district'));
  const keyword = c.req.query('q')?.trim() ?? '';
  if (
    !brand ||
    brand.length > 100 ||
    !districtsForCity(city).includes(district) ||
    keyword.length > 120
  ) {
    throw Errors.validation('請選擇品牌與有效的見面地區，搜尋關鍵字最多 120 字');
  }

  c.header('Cache-Control', 'private, no-store');
  const { results } = await c.env.DB.prepare(
    `SELECT trim(m.meeting_name) AS name, trim(m.meeting_address) AS address
     FROM matches m
     JOIN activities a ON a.id = m.activity_id
     WHERE m.organizer_id = ? AND m.status IN ('open', 'completed')
       AND m.meeting_city = ? AND m.meeting_district = ?
       AND trim(${matchActivityField('store_brand', false)}) = ?
       AND trim(m.meeting_name) <> '' AND trim(m.meeting_address) <> ''
       AND (instr(lower(m.meeting_name), lower(?)) > 0 OR instr(lower(m.meeting_address), lower(?)) > 0)
     GROUP BY trim(m.meeting_name), trim(m.meeting_address)
     ORDER BY max(m.id) DESC
     LIMIT ?`
  )
    .bind(user.id, city, district, brand, keyword, keyword, MAX_MEETING_STORES)
    .all<{ name: string; address: string }>();

  return c.json({ data: results });
});

// 取得咖啡促銷活動列表（公開）
router.get('/promotions', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json(
    await page(
      c,
      `SELECT a.*, l.name as location_name, l.address as location_address, l.latitude as location_latitude, l.longitude as location_longitude
     FROM activities a
     LEFT JOIN locations l ON a.location_id = l.id
     WHERE a.store_brand IS NOT NULL AND a.unpublished_by_admin = 0 AND ${activePromotionSql()}
    `,
      [],
      'promotion_synced_at'
    )
  );
});

router.get('/matches', optionalAuthMiddleware, async (c) => {
  const user = c.get('user' as never) as { id: number } | undefined;
  const query = c.req.query();
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_MATCHES_PER_PAGE ||
    (query.limit !== undefined && !/^\d+$/.test(query.limit))
  ) {
    throw Errors.validation('limit 必須是 1 到 100 的整數');
  }

  const filters = [
    `m.status = 'open' AND m.completion_invalid=0 AND m.match_time > ${CURRENT_UTC}`,
    PUBLIC_FEED_SQL,
  ];
  const params: (string | number | null)[] = [user?.id ?? null];

  if (query.exclude_unpublished_activity === 'true') filters.push('a.unpublished_by_admin = 0');

  const keyword = query.q?.trim();
  if (keyword) {
    if (keyword.length > 120) throw Errors.validation('搜尋關鍵字最多 120 字');
    filters.push(`(instr(lower(${matchActivityField('title', false)}), lower(?)) > 0
      OR instr(lower(coalesce(${matchActivityField('description', false)}, '')), lower(?)) > 0)`);
    params.push(keyword, keyword);
  }

  if (query.location_id !== undefined) {
    const locationId = Number(query.location_id);
    if (!/^\d+$/.test(query.location_id) || !Number.isSafeInteger(locationId) || locationId < 1) {
      throw Errors.validation('無效的地點編號');
    }
    filters.push('a.location_id = ?');
    params.push(locationId);
  }

  if (query.meeting_city !== undefined || query.meeting_district !== undefined) {
    const city = normalizeRegionName(query.meeting_city);
    const district = normalizeRegionName(query.meeting_district);
    const districts = districtsForCity(city);
    if (
      !districts.length ||
      (query.meeting_district !== undefined && !districts.includes(district))
    ) {
      throw Errors.validation('請選擇有效的見面縣市與行政區');
    }
    filters.push('m.meeting_city = ?');
    params.push(city);
    if (district) {
      filters.push('m.meeting_district = ?');
      params.push(district);
    }
  }

  if (query.date !== undefined) {
    const dayStart = taipeiDayStart(query.date);
    if (!dayStart) throw Errors.validation('日期必須是有效的 YYYY-MM-DD');
    filters.push('m.match_time >= ? AND m.match_time < ?');
    params.push(dayStart, nextDay(dayStart));
  }

  if (query.cursor !== undefined) {
    const cursor = query.cursor.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\.(\d+)$/);
    const id = Number(cursor?.[2]);
    const timestamp = cursor && new Date(cursor[1]);
    if (
      !cursor ||
      !timestamp ||
      !Number.isFinite(timestamp.getTime()) ||
      timestamp.toISOString() !== cursor[1] ||
      !Number.isSafeInteger(id) ||
      id < 1
    ) {
      throw Errors.validation('無效的分頁游標');
    }
    filters.push('(m.match_time, m.id) > (?, ?)');
    params.push(cursor[1], id);
  }

  c.header('Cache-Control', 'private, no-store');

  const result = await c.env.DB.prepare(
    `SELECT
       m.id as id,
       m.activity_id,
       m.organizer_id,
       m.match_time,
       m.status,
       ${creditFields},
       ${MATCH_IS_FULL_SQL} AS is_full,
       m.meeting_city,
       m.meeting_district,
       a.id as activity_db_id,
       ${matchActivityField('title')},
       a.target_count,
       ${matchActivityField('description')},
       a.created_by,
       a.location_id,
       ${matchActivityField('store_brand')},
       ${matchActivityField('metadata')},
       ${matchActivityField('promotion_starts_at')},
       ${matchActivityField('promotion_ends_at')},
       l.id as location_db_id,
       l.name as location_name,
       l.address as location_address,
       l.latitude as location_latitude,
       l.longitude as location_longitude,
       u.name as organizer_name,
       mp.status as participation_status
      FROM matches m
      LEFT JOIN match_participants mp ON mp.match_id = m.id AND mp.user_id = ?
      LEFT JOIN activities a ON m.activity_id = a.id
      LEFT JOIN locations l ON a.location_id = l.id
      LEFT JOIN users u ON m.organizer_id = u.id
      LEFT JOIN host_credit hc ON hc.host_id=m.organizer_id
      WHERE ${filters.join(' AND ')}
      ORDER BY m.match_time, m.id
      LIMIT ?`
  )
    .bind(...params, limit + 1)
    .all();

  const flattenedMatches = result.results.slice(0, limit).map((match: any) => ({
    host_credit: creditOf(match),
    participation_status: match.participation_status,
    id: match.id,
    activity_id: match.activity_id,
    organizer_id: match.organizer_id,
    match_time: match.match_time,
    status: match.status,
    is_full: Boolean(match.is_full),
    meeting_city: match.meeting_city,
    meeting_district: match.meeting_district,
    activity: {
      id: match.activity_db_id,
      title: match.title,
      target_count: match.target_count,
      description: match.description,
      store_brand: match.store_brand,
      metadata: match.metadata,
      promotion_starts_at: match.promotion_starts_at,
      promotion_ends_at: match.promotion_ends_at,
      location: canSeeMeetingDetails(user?.id, match)
        ? {
            id: match.location_db_id,
            name: match.location_name,
            address: match.location_address,
            latitude: match.location_latitude,
            longitude: match.location_longitude,
          }
        : undefined,
      created_by: match.created_by,
    },
    organizer: match.organizer_name
      ? {
          id: match.organizer_id,
          name: match.organizer_name,
        }
      : undefined,
  }));

  const lastMatch = flattenedMatches.at(-1);
  const next_cursor =
    result.results.length > limit && lastMatch ? `${lastMatch.match_time}.${lastMatch.id}` : null;
  return c.json({ data: flattenedMatches, next_cursor });
});

router.get('/user/matches', authMiddleware, async (c) => {
  const user = c.get('user' as never) as any;
  if (!user?.id) {
    throw Errors.notFound('User');
  }
  const status = c.req.query('status') || 'completed';
  const includeHosted = status === 'all';
  const view = c.req.query('view');
  if (view !== undefined && (!includeHosted || !['active', 'history', 'profile'].includes(view))) {
    throw Errors.validation('無效的揪團分類');
  }
  // A late guest confirmation is still actionable after the first pair completes.
  const active = `(m.status='open' OR (m.status='completed' AND m.completion_invalid=0
    AND m.host_confirmed_at IS NOT NULL AND mp.status IS 'approved' AND mp.confirmed_at IS NULL))`;
  const scope =
    view === 'active' ? ' AND ' + active : view === 'history' ? ' AND NOT ' + active : '';
  c.header('Cache-Control', 'private, no-store');

  const result = await page(
    c,
    `SELECT
       m.id as id,
       m.activity_id,
       m.organizer_id,
       m.match_time,
       m.status,
       ${completionFields},
       ${creditFields},
       m.meeting_city,
       m.meeting_district,
       a.id as activity_db_id,
       ${matchActivityField('title')},
       a.target_count,
       ${matchActivityField('description')},
       a.created_by,
       a.location_id,
       ${matchActivityField('store_brand')},
       ${matchActivityField('metadata')},
       ${matchActivityField('promotion_starts_at')},
       ${matchActivityField('promotion_ends_at')},
       l.id as location_db_id,
       l.name as location_name,
       l.address as location_address,
       l.latitude as location_latitude,
       l.longitude as location_longitude,
       u.name as organizer_name,
       mp.status as participation_status,
       (
         SELECT COUNT(*) FROM (${reviewPartnersSql('?1')}) AS partners
         WHERE NOT EXISTS (
           SELECT 1 FROM reviews r
           WHERE r.match_id = m.id AND r.reviewer_id = ?1 AND r.reviewee_id = partners.user_id
         )
       ) AS pending_review_count
      FROM matches m
      LEFT JOIN match_participants mp ON m.id = mp.match_id AND mp.user_id = ?1
      LEFT JOIN activities a ON m.activity_id = a.id
      LEFT JOIN locations l ON a.location_id = l.id
      LEFT JOIN users u ON m.organizer_id = u.id
      LEFT JOIN host_credit hc ON hc.host_id=m.organizer_id
      WHERE (mp.user_id IS NOT NULL OR (?2 = 1 AND m.organizer_id = ?1))
        AND (?2 = 1 OR m.status = ?3) ${scope}
      `,
    [user.id, Number(includeHosted), status],
    'match_time'
  );

  // Flatten result to include nested activity object
  const flattenedMatches = result.data.map((match: any) => ({
    host_credit: creditOf(match),
    completion: completionOf(match, user.id),
    participation_status: match.participation_status,
    pending_review_count: match.pending_review_count,
    id: match.id,
    activity_id: match.activity_id,
    organizer_id: match.organizer_id,
    match_time: match.match_time,
    status: match.status,
    meeting_city: match.meeting_city,
    meeting_district: match.meeting_district,
    activity: {
      id: match.activity_db_id,
      title: match.title,
      target_count: match.target_count,
      description: match.description,
      store_brand: match.store_brand,
      metadata: match.metadata,
      promotion_starts_at: match.promotion_starts_at,
      promotion_ends_at: match.promotion_ends_at,
      location: canSeeMeetingDetails(user.id, match)
        ? {
            id: match.location_db_id,
            name: match.location_name,
            address: match.location_address,
            latitude: match.location_latitude,
            longitude: match.location_longitude,
          }
        : undefined,
      created_by: match.created_by,
    },
    organizer: match.organizer_name
      ? {
          id: match.organizer_id,
          name: match.organizer_name,
        }
      : undefined,
  }));

  const summary =
    (view === 'profile' || view === 'active') && !c.req.query('cursor')
      ? await c.env.DB.prepare(
          `SELECT
        count(*) FILTER (WHERE m.organizer_id=?1) AS hosted,
        count(*) FILTER (WHERE m.organizer_id<>?1 AND mp.status='approved') AS joined,
        count(*) FILTER (WHERE m.status='completed' AND (m.organizer_id=?1 OR mp.status='approved')) AS completed,
        count(*) FILTER (WHERE NOT ${active}) AS history
      FROM matches m LEFT JOIN match_participants mp ON mp.match_id=m.id AND mp.user_id=?1
      WHERE m.organizer_id=?1 OR mp.user_id IS NOT NULL`
        )
          .bind(user.id)
          .first()
      : undefined;
  return c.json({ ...result, data: flattenedMatches, summary });
});

router.get('/matches/:id', optionalAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user' as never) as { id: number } | undefined;
  if (!id) throw Errors.validation('無效的揪團 ID');
  c.header('Cache-Control', 'private, no-store');
  const result = await c.env.DB.prepare(
    `SELECT
       m.id as id,
       m.activity_id,
       m.organizer_id,
       m.match_time,
       m.status,
       ${completionFields},
       ${creditFields},
       ${BUY_ONE_GET_ONE_SQL} AS is_buy_one_get_one,
       ${MATCH_IS_FULL_SQL} AS is_full,
       a.id as activity_db_id,
       ${matchActivityField('title')},
       a.target_count,
       ${matchActivityField('description')},
       a.created_by,
       a.location_id,
       ${matchActivityField('store_brand')},
       ${matchActivityField('metadata')},
       ${matchActivityField('promotion_starts_at')},
       ${matchActivityField('promotion_ends_at')},
       l.id as location_db_id,
       l.name as location_name,
       l.address as location_address,
       l.latitude as location_latitude,
       l.longitude as location_longitude,
       u.name as organizer_name,
       m.meeting_name,
       m.meeting_address,
       m.meeting_city,
       m.meeting_district,
       mp.status as participation_status
     FROM matches m
     LEFT JOIN match_participants mp ON mp.match_id = m.id AND mp.user_id = ?
     LEFT JOIN activities a ON m.activity_id = a.id
     LEFT JOIN locations l ON a.location_id = l.id
     LEFT JOIN users u ON m.organizer_id = u.id
     LEFT JOIN host_credit hc ON hc.host_id=m.organizer_id
     WHERE m.id = ?`
  )
    .bind(user?.id ?? null, id)
    .first();

  if (!result) {
    throw Errors.notFound('Match', '揪團不存在');
  }

  // Flatten result to include nested activity object
  const canSeeMeeting = canSeeMeetingDetails(user?.id, result);
  const reviewPartners =
    user && canSeeMeeting && result.status === 'completed'
      ? await getReviewPartners(c.env.DB, id, user.id)
      : [];
  const disputePartners =
    user && canSeeMeeting ? await getDisputePartners(c.env.DB, id, user.id) : [];
  const legacyAddress = result.meeting_address ?? result.location_address;
  const fallbackRegion =
    !result.meeting_city && typeof legacyAddress === 'string'
      ? locationRegion(legacyAddress)
      : null;
  const flattenedMatch = {
    host_credit: creditOf(result as any),
    completion: completionOf(result, user?.id),
    participation_status: result.participation_status,
    review_partners: reviewPartners,
    dispute_partners: disputePartners,
    meeting_name: canSeeMeeting ? result.meeting_name : null,
    meeting_address: canSeeMeeting ? result.meeting_address : null,
    meeting_city: result.meeting_city ?? fallbackRegion?.city ?? null,
    meeting_district: result.meeting_district ?? fallbackRegion?.district ?? null,
    id: result.id,
    activity_id: result.activity_id,
    organizer_id: result.organizer_id,
    match_time: result.match_time,
    status: result.status,
    is_buy_one_get_one: Boolean(result.is_buy_one_get_one),
    is_full: Boolean(result.is_full),
    target_count: result.target_count,
    location_id: canSeeMeeting ? result.location_db_id : null,
    location_name: canSeeMeeting ? result.location_name : null,
    location_address: canSeeMeeting ? result.location_address : null,
    location_latitude: canSeeMeeting ? result.location_latitude : null,
    location_longitude: canSeeMeeting ? result.location_longitude : null,
    created_by: result.created_by,
    organizer_name: result.organizer_name,
    activity: {
      id: result.activity_db_id,
      title: result.title,
      description: result.description,
      store_brand: result.store_brand,
      metadata: result.metadata,
      promotion_starts_at: result.promotion_starts_at,
      promotion_ends_at: result.promotion_ends_at,
      target_count: result.target_count,
      location: canSeeMeeting
        ? {
            id: result.location_db_id,
            name: result.location_name,
            address: result.location_address,
          }
        : undefined,
    },
  };

  return c.json({ data: flattenedMatch });
});

router.get('/matches/:id/participants', optionalAuthMiddleware, async (c) => {
  const matchId = Number(c.req.param('id'));
  const user = c.get('user' as never) as { id: number } | undefined;
  c.header('Cache-Control', 'private, no-store');

  if (!user) {
    throw Errors.unauthorized('請先登入');
  }
  if (!Number.isSafeInteger(matchId) || matchId < 1) {
    throw Errors.notFound('Match', '揪團不存在');
  }

  const match = await c.env.DB.prepare('SELECT organizer_id FROM matches WHERE id = ?')
    .bind(matchId)
    .first<{ organizer_id: number }>();
  if (!match) {
    throw Errors.notFound('Match', '揪團不存在');
  }
  if (match.organizer_id !== user.id) {
    throw Errors.forbidden('只有主揪可以查看申請名單');
  }

  const result = await c.env.DB.prepare(
    `SELECT mp.id, mp.user_id, mp.status, mp.joined_at, mp.confirmed_at, u.name, u.avatar_url
     FROM match_participants mp JOIN users u ON mp.user_id = u.id
     WHERE mp.match_id = ? ORDER BY mp.id DESC`
  )
    .bind(matchId)
    .all<{
      id: number;
      user_id: number;
      status: string;
      joined_at: string;
      confirmed_at: number | null;
      name: string;
      avatar_url: string | null;
    }>();

  const participants = result.results.map(
    ({ id, user_id, status, joined_at, name, avatar_url, confirmed_at }) => ({
      id,
      match_id: matchId,
      user_id,
      status,
      joined_at,
      confirmed: !!confirmed_at,
      user: { id: user_id, name, avatar_url },
    })
  );
  return c.json({ data: participants, is_organizer: true });
});

router.get('/matches/:id/reviews', async (c) => {
  c.header('Cache-Control', 'no-store');
  const id = c.req.param('id');
  return c.json(
    await page(
      c,
      'SELECT * FROM reviews WHERE match_id = ? AND hidden = 0',
      [id ?? null],
      'created_at'
    )
  );
});

router.get('/matches/:id/participation-status', optionalAuthMiddleware, async (c) => {
  const id = c.req.param('id');
  const currentUser = (c as any).get('user');
  c.header('Cache-Control', 'private, no-store');

  if (!currentUser) {
    return c.json({ has_participated: false, participation_status: null });
  }

  const participation = await c.env.DB.prepare(
    'SELECT * FROM match_participants WHERE match_id = ? AND user_id = ?'
  )
    .bind(id, currentUser.id)
    .first();

  return c.json({
    has_participated: !!participation,
    participation_status: participation?.status || null,
  });
});

export default router;
