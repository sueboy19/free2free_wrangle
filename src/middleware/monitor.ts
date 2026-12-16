import type { MiddlewareHandler } from 'hono';
import { routePath } from 'hono/route';

// Never store request bodies, provider responses, IDs from an untrusted URL or raw IPs.
// Bound noise before D1 (including requests that the edge limiter already rejected).
const last = new Map<string, number>();
export const monitor: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  await next();
  const { method, path } = c.req;
  if (method === 'OPTIONS') return;
  const status = c.res.status;
  const user = c.get('user' as never) as { id: number; is_admin: boolean } | undefined;
  const admin = path.startsWith('/admin/');
  const login = path.startsWith('/auth/');
  const failed = status >= 400;
  const sensitive =
    admin &&
    user?.is_admin &&
    method !== 'GET' &&
    method !== 'HEAD' &&
    path !== '/admin/security/read';
  let kind: string;
  if (status === 429) kind = 'rate';
  else if (status === 503) kind = 'unavailable';
  else if (sensitive) kind = failed ? 'admin_error' : 'admin_action';
  else if (status === 403 || (admin && status === 401)) kind = 'denied';
  else if (
    (login && (failed || c.res.headers.get('Location')?.includes('#error='))) ||
    (status === 401 && c.req.header('Authorization'))
  )
    kind = 'auth_error';
  else if (status === 401) kind = 'denied';
  else return;

  const section = admin ? 'admin' : login ? 'auth' : path.startsWith('/farm') ? 'farm' : 'api';
  const route = routePath(c, -1);
  const limit = (c.error as { limit?: string } | undefined)?.limit;
  const action =
    method +
    ' ' +
    (route && route !== '/*' && route !== '*' ? route : section) +
    (limit ? ' ' + limit : '');
  const grouped =
    kind === 'rate' || kind === 'unavailable' || kind === 'auth_error' || kind === 'denied';
  const now = Date.now();
  const key = kind + ':' + section + (limit ? ':' + limit : '');
  if (grouped && (last.get(key) ?? 0) > now) return;
  if (grouped) last.set(key, now + 10000);
  try {
    const record = c.env.DB.prepare(
      `INSERT INTO security_events(kind,action,actor,status,bucket) VALUES(?,?,?,?,?)
      ON CONFLICT(bucket) DO UPDATE SET hits=hits+1`
    ).bind(
      kind,
      action.slice(0, 120),
      user?.id ?? null,
      status,
      grouped ? key + ':' + Math.floor(now / 60000) : null
    );
    if (sensitive && user) {
      await c.env.DB.batch([
        record,
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO security_events(kind,action,actor,status,bucket)
        SELECT 'admin_burst','一分鐘內至少 10 次管理操作，請核對本人操作',?1,?2,?3
        WHERE (SELECT count(*) FROM security_events WHERE actor=?1 AND created_at>unixepoch()-60
          AND kind IN ('admin_action','admin_error'))>=10`
        ).bind(user.id, status, 'burst:' + user.id + ':' + Math.floor(now / 60000)),
      ]);
    } else await record.run();
  } catch {
    if (grouped) last.delete(key);
    console.error('Security notification storage unavailable', kind);
  }
};
