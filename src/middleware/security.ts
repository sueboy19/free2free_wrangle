import type { Context, MiddlewareHandler } from 'hono';
import { digest } from '../lib/authSessions';
import { AppError } from '../lib/errors';

type App = { Bindings: Env };

export const securityHeaders: MiddlewareHandler<App> = async (c, next) => {
  await next();
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  );
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (c.env.ENVIRONMENT === 'production') c.header('Strict-Transport-Security', 'max-age=31536000');
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
};

type Binding =
  'EDGE_LIMIT' | 'LOGIN_LIMIT' | 'WRITE_LIMIT' | 'ACCOUNT_LIMIT' | 'CREATE_LIMIT' | 'READ_LIMIT';

// `limit` names the binding for security notifications and is kept out of the response.
async function check(env: Env, name: Binding, key: string) {
  const limiter = env[name];
  if (!limiter && env.ENVIRONMENT !== 'production') return;
  let allowed;
  try {
    allowed = (await limiter?.limit({ key: 'free2free:' + key }))?.success;
  } catch {
    // Treat an unavailable binding separately from a caller exceeding quota.
  }
  if (allowed === undefined) {
    console.error('Rate limiter unavailable', name);
    throw Object.assign(new AppError(503, 'LIMIT_UNAVAILABLE', '服務暫時無法使用，請稍後再試'), {
      limit: name,
    });
  }
  if (!allowed)
    throw Object.assign(new AppError(429, 'RATE_LIMITED', '操作太頻繁，請在 60 秒後再試'), {
      limit: name,
    });
}

function isWrite(method: string) {
  return method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
}

// Run after CORS preflight but before parsing bodies, checking sessions or using D1.
export const limitRequests: MiddlewareHandler<App> = async (c, next) => {
  const { path, method } = c.req;
  const ip = await digest(c.req.header('CF-Connecting-IP') || 'unknown');
  if (method === 'POST' && (path === '/auth/logout' || path === '/auth/logout-all')) {
    // Keep revocation available even after the regular IP or account quota is used up.
    await check(c.env, 'LOGIN_LIMIT', 'logout:' + ip);
  } else {
    await check(c.env, 'EDGE_LIMIT', ip);
    if (path.startsWith('/auth/') && path !== '/auth/me') {
      const step = path.endsWith('/callback')
        ? 'callback'
        : path === '/auth/exchange-code'
          ? 'exchange'
          : path === '/auth/refresh'
            ? 'refresh'
            : 'start';
      await check(c.env, 'LOGIN_LIMIT', step + ':' + ip);
    }
    if (isWrite(method)) await check(c.env, 'WRITE_LIMIT', ip);
    else await check(c.env, 'READ_LIMIT', 'read:' + ip);
  }
  await next();
};

export async function limitAccount(c: Context<App>, id: number) {
  const { method, path } = c.req;
  if (path === '/auth/logout' || path === '/auth/logout-all') return;
  if (!isWrite(method)) return check(c.env, 'READ_LIMIT', 'read:' + id);
  await check(c.env, 'ACCOUNT_LIMIT', String(id));
  if (method === 'POST' && (path === '/matches' || path === '/admin/import-coffee-promotions')) {
    await check(c.env, 'CREATE_LIMIT', path + ':' + id);
  }
}
