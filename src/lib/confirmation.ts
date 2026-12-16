import { Errors } from './errors';
import type { HostCredit } from '../../shared/hostCredit';

export const creditFields = `coalesce(hc.successful,0) AS successful, coalesce(hc.partners,0) AS partners,
  hc.rating AS rating, coalesce(hc.ratings,0) AS ratings`;

export function creditOf(row: HostCredit): HostCredit {
  const { successful, partners, rating, ratings } = row;
  return { successful, partners, rating, ratings };
}

// Both writes run in the same D1 transaction. A first confirmation alone never closes the match.
export async function confirmAttendance(
  db: D1Database,
  id: number,
  user: number,
  hostOnly = false
) {
  if (!Number.isSafeInteger(id) || id < 1) throw Errors.validation('無效的揪團編號');
  const now = Date.now();
  const elapsed = "julianday(m.match_time) <= julianday(?3 / 1000.0, 'unixepoch')";
  const approved = "p.match_id=m.id AND p.status='approved' AND p.user_id<>m.organizer_id";
  const [host, guest, , result] = await db.batch([
    db
      .prepare(
        `UPDATE matches AS m SET host_confirmed_at = ?3
      WHERE m.id=?1 AND m.organizer_id=?2 AND m.status='open' AND m.completion_invalid=0
        AND m.host_confirmed_at IS NULL AND ${elapsed}
        AND EXISTS (SELECT 1 FROM match_participants p WHERE ${approved})`
      )
      .bind(id, user, now),
    db
      .prepare(
        `UPDATE match_participants AS p SET confirmed_at=?3
      WHERE p.match_id=?1 AND p.user_id=?2 AND p.confirmed_at IS NULL AND ?4=0
        AND EXISTS (SELECT 1 FROM matches m WHERE m.id=?1 AND ${approved}
          AND (m.status='open' OR (m.status='completed' AND m.host_confirmed_at IS NOT NULL))
          AND m.completion_invalid=0 AND ${elapsed})`
      )
      .bind(id, user, now, Number(hostOnly)),
    db
      .prepare(
        `UPDATE matches AS m SET status='completed'
      WHERE m.id=?1 AND m.status='open' AND m.completion_invalid=0 AND m.host_confirmed_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM match_participants p WHERE ${approved} AND p.confirmed_at IS NOT NULL
          AND (m.organizer_id=?2 OR (?3=0 AND p.user_id=?2)))`
      )
      .bind(id, user, Number(hostOnly)),
    db
      .prepare(
        `SELECT m.id,m.status,m.organizer_id,m.match_time,m.host_confirmed_at,m.completion_invalid,
      p.status AS participation_status, p.confirmed_at FROM matches m
      LEFT JOIN match_participants p ON p.match_id=m.id AND p.user_id=?2 WHERE m.id=?1`
      )
      .bind(id, user),
  ]);
  const match = result.results[0] as
    | {
        id: number;
        organizer_id: number;
        status: string;
        match_time: string;
        completion_invalid: number;
        host_confirmed_at: number | null;
        participation_status: string | null;
        confirmed_at: number | null;
      }
    | undefined;
  if (!match) throw Errors.notFound('Match', '揪團不存在');
  const isHost = match.organizer_id === user;
  if (!isHost && (hostOnly || match.participation_status !== 'approved')) {
    throw Errors.forbidden('只有主揪與已核准的參加者可以確認見面');
  }
  if (match.status === 'cancelled' || match.completion_invalid)
    throw Errors.conflict('此揪團已取消或判定無效');
  if (!(Date.parse(match.match_time) <= now)) throw Errors.conflict('請在約定時間後確認見面');
  if (
    !host.meta.changes &&
    !guest.meta.changes &&
    !(isHost ? match.host_confirmed_at : match.confirmed_at)
  ) {
    throw Errors.conflict('需有核准的參加者，且為可確認的揪團');
  }
  return { id: match.id, status: match.status };
}
