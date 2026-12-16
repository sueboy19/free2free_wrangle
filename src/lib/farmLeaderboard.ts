import {
  weekStart,
  type BoardMetric,
  type BoardScope,
  type Leaderboard,
} from '../../shared/farmEvents';

const names = ['山嵐', '晨光', '暖陽', '月影', '木棉', '松林', '晴空', '星野'];
function alias(code: string) {
  return names[parseInt(code[0], 16) % names.length] + '莊園 · ' + code.slice(1, 6);
}

export async function readLeaderboard(
  db: D1Database,
  user: number,
  now: number,
  metric: BoardMetric,
  scope: BoardScope
): Promise<Leaderboard> {
  const startsAt = weekStart(now);
  const friends = scope === 'friends';
  const weekly = metric === 'crop';
  const score = weekly ? 'week_crop' : 'level';
  const filters = [
    weekly ? 'week_start = ?2 AND week_crop > 0' : 'level > 0',
    friends
      ? `user_id IN (
      SELECT ?1 UNION ALL
      SELECT high_id FROM friend_trees WHERE low_id = ?1 AND state = 'active' UNION ALL
      SELECT low_id FROM friend_trees WHERE high_id = ?1 AND state = 'active'
    )`
      : '1',
  ].join(' AND ');
  const bindings = weekly ? [user, startsAt] : [user];
  // Bound the rows returned and count strictly higher scores, even outside the top 20.
  const [leaders, personal] = await db.batch<Record<string, number | string>>([
    db
      .prepare(
        `SELECT user_id = ?1 AS mine, ${score} AS score,
      ${friends ? '(SELECT name FROM users WHERE id = user_id)' : 'farm_alias'} AS label
      FROM user_farms WHERE ${filters} ORDER BY ${score} DESC, user_id LIMIT 20`
      )
      .bind(...bindings),
    db
      .prepare(
        `WITH me AS (SELECT ${score} AS points FROM user_farms WHERE user_id = ?1 AND ${filters})
      SELECT points, 1 + (SELECT count(*) FROM user_farms WHERE ${filters} AND ${score} > me.points) AS rank
      FROM me`
      )
      .bind(...bindings),
  ]);
  let rank = 0;
  const entries = leaders.results.map((row, i, rows) => {
    if (!i || row.score !== rows[i - 1].score) rank = i + 1;
    return {
      rank,
      score: Number(row.score),
      mine: !!row.mine,
      name: friends ? String(row.label) : alias(String(row.label)),
    };
  });
  const me = personal.results[0];
  return {
    entries,
    startsAt,
    myScore: me ? Number(me.points) : 0,
    myRank: me ? Number(me.rank) : null,
  };
}
