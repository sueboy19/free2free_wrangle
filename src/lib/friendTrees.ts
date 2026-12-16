import { Errors } from './errors';
import { MATCH_IS_FULL_SQL } from './matchCapacity';
import { matchActivityField, PUBLIC_FEED_SQL } from './promotions';
import {
  greetings,
  treeRules,
  type CoffeeFriend,
  type Greeting,
  type Grove,
  type TreeMatch,
} from '../../shared/friendTrees';

interface Pair {
  id: number;
  name: string;
  meetings: number;
  since: number;
  repeats: number;
  generation: string | null;
  state: 'active' | 'pending' | 'closed' | null;
  initiator: number;
  started_at: number;
  water_points: number;
  low_water: string | null;
  high_water: string | null;
  low_paid: number;
  high_paid: number;
  low_greeting: Greeting | null;
  high_greeting: Greeting | null;
  low_greeted: string | null;
  high_greeted: string | null;
  shared_match: number | null;
  shared_by: number | null;
  shared_day: string | null;
}

// Only expose people the viewer actually partnered with, never fellow applicants.
const pairsSql = `WITH meetings AS (
  SELECT guest_id AS partner, met_at FROM valid_farm_encounters WHERE host_id = ?1 AND met_at <= ?2
  UNION ALL
  SELECT host_id, met_at FROM valid_farm_encounters WHERE guest_id = ?1 AND met_at <= ?2
)
SELECT u.id, u.name, count(*) AS meetings, min(m.met_at) AS since,
  sum(CASE WHEN m.met_at > t.started_at THEN 1 ELSE 0 END) AS repeats, t.*
FROM meetings m JOIN users u ON u.id = m.partner
LEFT JOIN friend_trees t ON t.low_id = min(?1,u.id) AND t.high_id = max(?1,u.id)
WHERE (t.state IS NOT 'closed' OR t.initiator = ?1) AND (?3 IS NULL OR u.id = ?3)
GROUP BY u.id ORDER BY max(m.met_at) DESC, u.id`;

function openMatch(time: '?2' | '?7') {
  return `m.status = 'open' AND m.completion_invalid=0 AND m.match_time > ${time} AND a.unpublished_by_admin = 0
    AND ${PUBLIC_FEED_SQL} AND NOT ${MATCH_IS_FULL_SQL}`;
}

function growth(pair: Pair) {
  return pair.water_points + pair.repeats * treeRules.meeting;
}
function earned(pair: Pair) {
  return Math.floor(growth(pair) / treeRules.cycle) * treeRules.beans;
}

export async function readGrove(
  db: D1Database,
  user: number,
  now: number,
  day: string
): Promise<Grove> {
  type HostedMatch = TreeMatch & { organizer_id: number };
  const [partners, invitations] = await db.batch<Pair | HostedMatch>([
    db.prepare(pairsSql).bind(user, now, null),
    db
      .prepare(
        `SELECT m.id, m.organizer_id, m.match_time, ${matchActivityField('title')}
      FROM matches m JOIN activities a ON a.id = m.activity_id
      WHERE (m.organizer_id = ?1 OR m.id IN (
        SELECT shared_match FROM friend_trees
        WHERE (low_id = ?1 OR high_id = ?1) AND state = 'active' AND shared_match IS NOT NULL
      )) AND ${openMatch('?2')} ORDER BY m.match_time`
      )
      .bind(user, new Date(now).toISOString()),
  ]);
  const matches = invitations.results as HostedMatch[];
  const open = new Map(matches.map((m) => [m.id, m]));
  const friends = (partners.results as Pair[]).map((p): CoffeeFriend => {
    const me = user < p.id ? 'low' : 'high';
    const them = user < p.id ? 'high' : 'low';
    const shared = p.shared_match ? (open.get(p.shared_match) ?? null) : null;
    return {
      id: p.id,
      name: p.name,
      meetings: p.meetings,
      since: p.since,
      generation: p.generation,
      status:
        p.state === 'active'
          ? 'active'
          : p.state !== 'pending'
            ? 'available'
            : p.initiator === user
              ? 'outgoing'
              : 'incoming',
      tree:
        p.state !== 'active'
          ? null
          : {
              startedAt: p.started_at,
              points: growth(p),
              repeats: p.repeats,
              beans: Math.max(0, earned(p) - p[`${me}_paid`]),
              watered: p[`${me}_water`] === day,
              partnerWatered: p[`${them}_water`] === day,
              greeted: p[`${me}_greeted`] === day,
              greeting: p[`${them}_greeting`],
              greetingDay: p[`${them}_greeted`],
              shared,
              sharedByMe: p.shared_by === user,
              canShare: !shared && p.shared_day !== day,
            },
    };
  });
  return { friends, day, serverTime: now, matches: matches.filter((m) => m.organizer_id === user) };
}

export async function changeTree(
  db: D1Database,
  user: number,
  partner: number,
  action: string,
  input: Record<string, unknown>,
  now: number,
  day: string
) {
  if (!Number.isSafeInteger(partner) || partner < 1 || user === partner)
    throw Errors.validation('無效的夥伴');
  const pair = await db.prepare(pairsSql).bind(user, now, partner).first<Pair>();
  if (!pair) throw Errors.forbidden('目前無法與這位夥伴互動');
  const low = Math.min(user, partner);
  const high = Math.max(user, partner);
  const me = user === low ? 'low' : 'high';
  const them = user === low ? 'high' : 'low';
  const stale = () => Errors.conflict('咖啡樹狀態已變更，請確認最新進度');
  if (input.generation !== pair.generation) throw stale();

  // The generation changes on every invitation. A late click cannot mutate a replanted tree.
  const update = (set: string, condition: string, ...args: (string | number)[]) =>
    db
      .prepare(
        `UPDATE friend_trees SET ${set}
      WHERE low_id = ?1 AND high_id = ?2 AND generation = ?3 AND ${condition}`
      )
      .bind(low, high, pair.generation, ...args);
  let statement: D1PreparedStatement;
  let credited = 0;
  if (action === 'invite') {
    if (pair.state && pair.state !== 'closed') throw stale();
    statement = db
      .prepare(
        `INSERT INTO friend_trees (low_id, high_id, generation, initiator, state)
      VALUES (?1,?2,?3,?4,'pending')
      ON CONFLICT(low_id, high_id) DO UPDATE SET state = 'pending', generation = excluded.generation,
        initiator = excluded.initiator
      WHERE state = 'closed' AND initiator = ?4 AND generation = ?5`
      )
      .bind(low, high, crypto.randomUUID(), user, pair.generation);
  } else if (action === 'accept') {
    statement = update(
      "state = 'active', started_at = ?4",
      "state = 'pending' AND initiator = ?5",
      now,
      partner
    );
  } else if (action === 'cancel' || action === 'decline' || action === 'remove') {
    // After a decline or removal only the person who opted out may reopen contact.
    const active = action === 'remove';
    statement = update(
      `state = 'closed', initiator = ?4, started_at = NULL,
      water_points = 0, low_water = NULL, high_water = NULL, low_paid = 0, high_paid = 0,
      low_greeted = NULL, high_greeted = NULL, low_greeting = NULL, high_greeting = NULL,
      shared_match = NULL, shared_by = NULL, shared_day = NULL`,
      active ? "state = 'active'" : "state = 'pending' AND initiator = ?5",
      user,
      ...(active ? [] : [action === 'cancel' ? user : partner])
    );
  } else {
    if (pair.state !== 'active') throw stale();
    const active = "state = 'active'";
    switch (action) {
      case 'water':
        statement = update(
          `${me}_water = ?4, water_points = water_points + ?5
          + CASE WHEN ${them}_water = ?4 THEN ?6 ELSE 0 END`,
          `${active} AND (${me}_water IS NULL OR ${me}_water < ?4)`,
          day,
          treeRules.water,
          treeRules.together
        );
        break;
      case 'greet':
        if (typeof input.greeting !== 'string' || !Object.hasOwn(greetings, input.greeting))
          throw Errors.validation('請選擇問候語');
        statement = update(
          `${me}_greeted = ?4, ${me}_greeting = ?5`,
          `${active} AND (${me}_greeted IS NULL OR ${me}_greeted < ?4)`,
          day,
          input.greeting
        );
        break;
      case 'harvest': {
        const paid = pair[`${me}_paid`];
        credited = earned(pair) - paid;
        if (credited <= 0) throw Errors.conflict('尚無可收成的咖啡豆');
        statement = update(
          `${me}_paid = ?4`,
          `${active} AND ${me}_paid = ?5 AND EXISTS (SELECT 1 FROM user_farms WHERE user_id = ?6)`,
          paid + credited,
          paid,
          user
        );
        break;
      }
      case 'share': {
        const match = input.matchId;
        if (typeof match !== 'number' || !Number.isSafeInteger(match) || match < 1)
          throw Errors.validation('請選擇揪團');
        const available = openMatch('?7');
        statement = update(
          'shared_day = ?4, shared_by = ?5, shared_match = ?6',
          `${active} AND (shared_day IS NULL OR shared_day < ?4)
           AND NOT EXISTS (SELECT 1 FROM matches m JOIN activities a ON a.id = m.activity_id
             WHERE m.id = shared_match AND ${available})
           AND EXISTS (SELECT 1 FROM matches m JOIN activities a ON a.id = m.activity_id
             WHERE m.id = ?6 AND m.organizer_id = ?5 AND ${available})
           AND NOT EXISTS (SELECT 1 FROM match_participants WHERE match_id = ?6 AND user_id = ?8)`,
          day,
          user,
          match,
          new Date(now).toISOString(),
          partner
        );
        break;
      }
      case 'dismiss':
        if (!pair.shared_match || input.matchId !== pair.shared_match) throw stale();
        statement = update(
          'shared_match = NULL, shared_by = NULL',
          `${active} AND shared_match = ?4`,
          pair.shared_match
        );
        break;
      default:
        throw Errors.notFound('Action');
    }
  }

  const [prior, result] = credited
    ? await db.batch([
        db.prepare('SELECT debt FROM user_farms WHERE user_id=?').bind(user),
        statement,
      ])
    : [null, await statement.run()];
  if (!result.meta.changes) {
    if (action === 'share') throw Errors.conflict('揪團已無法邀請、對方已報名，或今天已送過邀約');
    throw stale();
  }
  const repaid = Math.min(credited, (prior?.results[0] as { debt: number } | undefined)?.debt ?? 0);
  return { credited: credited - repaid, repaid };
}
