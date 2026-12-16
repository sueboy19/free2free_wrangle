import type { Context } from 'hono';
import { Errors } from './errors';

// SQL and ordering are provided only by route code. The cursor carries the last
// sort key plus the row id to keep ties stable as newer records arrive.
export async function page<T extends object = Record<string, unknown>>(
  c: Pick<Context<{ Bindings: Env }>, 'env' | 'req'>,
  sql: string,
  params: (number | string | null)[] = [],
  order?: 'match_time' | 'created_at' | 'promotion_synced_at'
) {
  const { limit = '100', cursor } = c.req.query();
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) throw Errors.validation('每頁限 1 到 100 筆');
  const size = Number(limit);
  const column = order ? 'coalesce(' + order + ",'')" : '';
  const args = [...params];
  let where = '';
  if (cursor !== undefined) {
    const parts = cursor.split('|');
    const raw = parts.pop()!;
    if (
      !/^[1-9]\d*$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) ||
      parts.length !== Number(!!order) ||
      (order && !/^[0-9T:.Z +\-]{0,40}$/.test(parts[0]))
    ) {
      throw Errors.validation('分頁游標無效');
    }
    where = order ? 'WHERE (' + column + ',id) < (?,?)' : 'WHERE id < ?';
    args.push(...parts, Number(raw));
  }
  const sort = order ? column + ' DESC, id DESC' : 'id DESC';
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM (' + sql + ') AS items ' + where + ' ORDER BY ' + sort + ' LIMIT ?'
  )
    .bind(...args, size + 1)
    .all<T & Record<string, unknown>>();
  const last = results[size - 1];
  return {
    data: results.slice(0, size),
    ...(results.length > size && {
      next_cursor: (order ? String(last[order] ?? '') + '|' : '') + String(last.id),
    }),
  };
}
