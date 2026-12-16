import { Hono } from 'hono';
import { OAuthProviderFactory, generateCodeVerifier, type OAuthConfig } from '../lib/oauth';
import { getCookie, setCookie } from 'hono/cookie';
import { digest, issueLogin, rotateLogin } from '../lib/authSessions';
import { authMiddleware } from '../middleware/auth';
import { readJsonBody } from '../lib/json';
import { Errors } from '../lib/errors';
import type { SocialProvider, User } from '../types';

const router = new Hono<{ Bindings: Env }>();

// Supported OAuth providers (Instagram 暫時關閉)
const SUPPORTED_PROVIDERS: SocialProvider[] = ['facebook', 'google', 'line'];

// Get environment variable name for provider credentials
function getProviderEnvKey(provider: string, type: 'id' | 'secret'): string {
  const prefix = provider.toUpperCase();
  return type === 'id' ? `${prefix}_KEY` : `${prefix}_SECRET`;
}

// Create OAuth config from environment
function createOAuthConfig(provider: string, env: Env, redirectUri: string): OAuthConfig {
  const keyVar = getProviderEnvKey(provider, 'id');
  const secretVar = getProviderEnvKey(provider, 'secret');

  const envRecord = env as unknown as Record<string, string | undefined>;
  const clientId = envRecord[keyVar];
  const clientSecret = envRecord[secretVar];

  if (!clientId || !clientSecret) {
    throw new Error(`Missing OAuth credentials for ${provider}`);
  }

  return {
    clientId,
    clientSecret,
    redirectUri,
  };
}

const proofPattern = /^[0-9a-f]{64}$/;
const ttl = 300;
function cookieSettings(env: Env) {
  const secure =
    env.ENVIRONMENT === 'production' || env.BACKEND_API_BASE_URL.startsWith('https://');
  return {
    name: secure ? '__Host-f2f-login' : 'f2f-login',
    options: { httpOnly: true, sameSite: 'Lax' as const, secure, path: '/', maxAge: ttl },
  };
}

async function findOrCreate(
  db: D1Database,
  provider: SocialProvider,
  profile: {
    id: string;
    name: string;
    email: string;
    avatar_url?: string;
  }
) {
  if (
    typeof profile.id !== 'string' ||
    !profile.id ||
    typeof profile.name !== 'string' ||
    !profile.name
  ) {
    throw Errors.oauth('無法確認登入身分，請重新登入');
  }
  const [, result] = await db.batch([
    db
      .prepare(
        `INSERT INTO users (social_id, social_provider, name, email, avatar_url, is_admin)
      VALUES (?,?,?,?,?,0) ON CONFLICT(social_id,social_provider) DO NOTHING`
      )
      .bind(profile.id, provider, profile.name, profile.email || '', profile.avatar_url || null),
    db
      .prepare('SELECT * FROM users WHERE social_id=? AND social_provider=?')
      .bind(profile.id, provider),
  ]);
  const row = result.results[0] as (Omit<User, 'is_admin'> & { is_admin: number }) | undefined;
  if (!row) throw Errors.internal();
  return { ...row, is_admin: row.is_admin === 1 };
}

async function readUser(db: D1Database, id: number) {
  const row = await db.prepare('SELECT * FROM users WHERE id=?').bind(id).first<User>();
  if (!row) throw Errors.invalidToken();
  return { ...row, is_admin: !!row.is_admin };
}

router.use('/auth/*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  c.header('Referrer-Policy', 'no-referrer');
  await next();
});

router.get('/auth/me', authMiddleware, (c) => c.json({ user: c.get('user' as never) }));
router.get('/profile', authMiddleware, (c) => {
  c.header('Cache-Control', 'private, no-store');
  return c.json({ data: c.get('user' as never) });
});

router.get('/auth/:provider', async (c) => {
  const provider = c.req.param('provider') as SocialProvider;
  if (!SUPPORTED_PROVIDERS.includes(provider)) throw Errors.validation('Invalid OAuth provider');
  const challenge = c.req.query('challenge');
  if (!challenge || !proofPattern.test(challenge))
    throw Errors.validation('請從新版登入頁重新登入');
  const redirect = c.env.BACKEND_API_BASE_URL + '/auth/' + provider + '/callback';
  const oauth = OAuthProviderFactory.createProvider(
    provider,
    createOAuthConfig(provider, c.env, redirect)
  );
  const state = crypto.randomUUID();
  const browser = crypto.randomUUID();
  const verifier = OAuthProviderFactory.requiresPKCE(provider) ? generateCodeVerifier() : undefined;
  const url = oauth.getAuthUrl(state, verifier);
  // Expired rows would otherwise wait for the hourly cleanup.
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM login_states WHERE expires_at<=unixepoch()'),
    c.env.DB.prepare(
      `INSERT INTO login_states
      (state_hash, provider, browser_hash, client_challenge, provider_verifier, expires_at)
      VALUES (?,?,?,?,?,unixepoch()+?)`
    ).bind(await digest(state), provider, await digest(browser), challenge, verifier ?? null, ttl),
  ]);
  // Only the top-level API redirect needs a cookie. The SPA exchange uses a separate per-tab proof.
  const cookie = cookieSettings(c.env);
  setCookie(c, cookie.name, browser, cookie.options);
  return c.redirect(url);
});

router.get('/auth/:provider/callback', async (c) => {
  const provider = c.req.param('provider') as SocialProvider;
  if (!SUPPORTED_PROVIDERS.includes(provider)) throw Errors.validation('Invalid OAuth provider');
  const callback = c.env.FRONTEND_URL + '/auth/callback';
  const fail = (message: string) => c.redirect(callback + '#error=' + encodeURIComponent(message));
  const cookie = cookieSettings(c.env);
  const browser = getCookie(c, cookie.name);
  const state = c.req.query('state');
  if (!state || state.length !== 36 || !browser) return fail('授權已過期，請重新登入');
  const tx = await c.env.DB.prepare(
    `DELETE FROM login_states
    WHERE state_hash=? AND provider=? AND browser_hash=? AND expires_at>unixepoch()
    RETURNING client_challenge,provider_verifier`
  )
    .bind(await digest(state), provider, await digest(browser))
    .first<{ client_challenge: string; provider_verifier: string | null }>();
  if (!tx) return fail('授權已過期，請重新登入');
  setCookie(c, cookie.name, '', { ...cookie.options, maxAge: 0 });
  const code = c.req.query('code');
  if (c.req.query('error') || !code) return fail('授權取消或失敗，請重新登入');
  const redirect = c.env.BACKEND_API_BASE_URL + '/auth/' + provider + '/callback';
  const oauth = OAuthProviderFactory.createProvider(
    provider,
    createOAuthConfig(provider, c.env, redirect)
  );
  let profile;
  try {
    const token = await oauth.exchangeCodeForToken(code, tx.provider_verifier ?? undefined);
    profile = await oauth.getUserProfile(token);
  } catch {
    return fail('無法完成授權，請重新登入');
  }
  const user = await findOrCreate(c.env.DB, provider, profile);
  const ticket = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO login_codes (code_hash,user_id,client_challenge,expires_at)
    VALUES (?,?,?,unixepoch()+?)`
  )
    .bind(await digest(ticket), user.id, tx.client_challenge, ttl)
    .run();
  return c.redirect(callback + '#code=' + ticket);
});

router.post('/auth/exchange-code', async (c) => {
  const { code, verifier, include_refresh } = await readJsonBody(c.req);
  if (
    typeof code !== 'string' ||
    code.length !== 36 ||
    typeof verifier !== 'string' ||
    !proofPattern.test(verifier)
  ) {
    throw Errors.validation('登入資料無效，請重新登入');
  }
  const record = await c.env.DB.prepare(
    `DELETE FROM login_codes
    WHERE code_hash=? AND client_challenge=? AND expires_at>unixepoch() RETURNING user_id`
  )
    .bind(await digest(code), await digest(verifier))
    .first<{ user_id: number }>();
  if (!record) throw Errors.validation('授權已過期或已使用，請重新登入');
  const user = await readUser(c.env.DB, record.user_id);
  // Browsers only need a short session. API clients must explicitly request rotation.
  const tokens = await issueLogin(c.env, user, include_refresh === true);
  return c.json({ access_token: tokens.access, refresh_token: tokens.refresh, user });
});

router.post('/auth/refresh', async (c) => {
  const { refresh_token } = await readJsonBody(c.req);
  if (typeof refresh_token !== 'string' || !refresh_token) throw Errors.invalidToken();
  return c.json({ tokens: await rotateLogin(c.env, refresh_token) });
});

router.post('/auth/logout', authMiddleware, async (c) => {
  const user = c.get('user' as never) as User;
  await c.env.DB.prepare('DELETE FROM auth_sessions WHERE id=? AND user_id=?')
    .bind(c.get('sid' as never), user.id)
    .run();
  return c.json({ message: 'Logged out successfully' });
});

router.post('/auth/logout-all', authMiddleware, async (c) => {
  const { id } = c.get('user' as never) as User;
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM login_codes WHERE user_id=?').bind(id),
    c.env.DB.prepare('DELETE FROM auth_sessions WHERE user_id=?').bind(id),
    c.env.DB.prepare(
      `INSERT INTO security_events(kind,action,actor,status)
      SELECT 'admin_action','登出所有裝置',id,200 FROM users WHERE id=? AND is_admin=1`
    ).bind(id),
  ]);
  return c.json({ success: true });
});

router.post('/auth/mock', async (c) => {
  if (c.env.ENVIRONMENT !== 'development' || c.env.ENABLE_MOCK_LOGIN !== 'true') {
    throw Errors.forbidden('Mock login is not available in production');
  }
  const body = await readJsonBody(c.req);
  const user = await findOrCreate(c.env.DB, 'facebook', {
    id: body.id || 'mock_user_123',
    name: body.name || 'Mock User',
    email: body.email || 'mock@example.com',
  });
  return c.json({ user, tokens: await issueLogin(c.env, user, body.include_refresh === true) });
});

export default router;
