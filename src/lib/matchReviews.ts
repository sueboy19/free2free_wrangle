// The enclosing query supplies the match row as m.
export function reviewPartnersSql(viewer: string) {
  return `SELECT CASE WHEN m.organizer_id = ${viewer} THEN mp.user_id ELSE m.organizer_id END AS user_id
    FROM match_participants mp
    WHERE mp.match_id = m.id AND m.status = 'completed' AND mp.status = 'approved'
      AND mp.user_id <> m.organizer_id
      AND (${viewer} = m.organizer_id OR ${viewer} = mp.user_id)`;
}

export async function getReviewPartners(db: D1Database, matchId: string, viewerId: number) {
  const { results } = await db.prepare(
    `SELECT u.id, u.name, sent.score AS sent_score, sent.comment AS sent_comment,
            received.score AS received_score, received.comment AS received_comment
     FROM matches m JOIN users u ON u.id IN (${reviewPartnersSql('?1')})
     LEFT JOIN reviews sent ON sent.id = (
       SELECT MIN(id) FROM reviews WHERE match_id = m.id AND reviewer_id = ?1 AND reviewee_id = u.id
     )
     LEFT JOIN reviews received ON received.id = (
       SELECT MIN(id) FROM reviews WHERE match_id = m.id AND reviewer_id = u.id AND reviewee_id = ?1
     )
     WHERE m.id = ?2 ORDER BY u.name, u.id`
  ).bind(viewerId, matchId).all<{
    id: number;
    name: string;
    sent_score: number | null;
    sent_comment: string | null;
    received_score: number | null;
    received_comment: string | null;
  }>();

  return results.map((row) => ({
    id: row.id,
    name: row.name,
    sent: row.sent_score === null ? null : { score: row.sent_score, comment: row.sent_comment },
    received: row.received_score === null ? null : { score: row.received_score, comment: row.received_comment },
  }));
}
