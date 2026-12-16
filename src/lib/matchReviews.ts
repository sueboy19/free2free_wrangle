// The enclosing query supplies the match row as m.
export function reviewPartnersSql(viewer: string) {
  return matchPartnersSql(
    viewer,
    `AND m.status = 'completed' AND m.completion_invalid = 0
    AND (m.host_confirmed_at IS NULL OR mp.confirmed_at IS NOT NULL)`
  );
}

export function matchPartnersSql(viewer: string, statusFilter = '') {
  return `SELECT CASE WHEN m.organizer_id = ${viewer} THEN mp.user_id ELSE m.organizer_id END AS user_id
    FROM match_participants mp
    WHERE mp.match_id = m.id AND mp.status = 'approved' ${statusFilter}
      AND mp.user_id <> m.organizer_id
      AND (${viewer} = m.organizer_id OR ${viewer} = mp.user_id)`;
}

export async function getDisputePartners(db: D1Database, matchId: string, viewerId: number) {
  const { results } = await db
    .prepare(
      `SELECT u.id, u.name FROM matches m JOIN users u ON u.id IN (${matchPartnersSql('?1')})
     WHERE m.id = ?2 ORDER BY u.name, u.id`
    )
    .bind(viewerId, matchId)
    .all<{ id: number; name: string }>();
  return results;
}

interface ReviewSummaryRow {
  id: number | null;
  hidden: number | null;
  score: number | null;
  comment: string | null;
}

function reviewSummary({ id, hidden, score, comment }: ReviewSummaryRow) {
  if (id === null) return null;
  if (hidden) return { id, hidden: true as const };
  return { id, hidden: false as const, score, comment };
}

export async function getReviewPartners(db: D1Database, matchId: string, viewerId: number) {
  const { results } = await db
    .prepare(
      `SELECT u.id, u.name, sent.id AS sent_id, sent.hidden AS sent_hidden,
            sent.score AS sent_score, sent.comment AS sent_comment,
            received.id AS received_id, received.hidden AS received_hidden,
            received.score AS received_score, received.comment AS received_comment
     FROM matches m JOIN users u ON u.id IN (${reviewPartnersSql('?1')})
     LEFT JOIN reviews sent ON sent.id = (
       SELECT MIN(id) FROM reviews WHERE match_id = m.id AND reviewer_id = ?1 AND reviewee_id = u.id
     )
     LEFT JOIN reviews received ON received.id = (
       SELECT MIN(id) FROM reviews WHERE match_id = m.id AND reviewer_id = u.id AND reviewee_id = ?1
     )
     WHERE m.id = ?2 ORDER BY u.name, u.id`
    )
    .bind(viewerId, matchId)
    .all<{
      id: number;
      name: string;
      sent_id: number | null;
      sent_hidden: number | null;
      sent_score: number | null;
      sent_comment: string | null;
      received_id: number | null;
      received_hidden: number | null;
      received_score: number | null;
      received_comment: string | null;
    }>();

  return results.map((row) => ({
    id: row.id,
    name: row.name,
    sent: reviewSummary({
      id: row.sent_id,
      hidden: row.sent_hidden,
      score: row.sent_score,
      comment: row.sent_comment,
    }),
    received: reviewSummary({
      id: row.received_id,
      hidden: row.received_hidden,
      score: row.received_score,
      comment: row.received_comment,
    }),
  }));
}
