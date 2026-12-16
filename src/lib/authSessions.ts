import type { User } from '../types';
import { JWTManager, lifetimes } from './jwt';
import { Errors } from './errors';

type AuthEnv = { DB: D1Database; JWT_SECRET: string };

export async function digest(value: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  );
  return Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
}

export async function issueLogin(env: AuthEnv, user: User, allowRefresh = false) {
  const sid = crypto.randomUUID();
  const jti = crypto.randomUUID();
  const jwt = new JWTManager(env.JWT_SECRET);
  const access = await jwt.generateAccessToken(user, sid, jti);
  const refresh = allowRefresh ? await jwt.generateRefreshToken(user, sid) : undefined;
  const ttl = refresh ? lifetimes.refresh : lifetimes.access;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO auth_sessions (id,user_id,access_jti,refresh_hash,expires_at)
      VALUES (?,?,?,?,unixepoch()+?)`
    ).bind(sid, user.id, jti, refresh ? await digest(refresh) : null, ttl),
    env.DB.prepare(
      `INSERT INTO security_events(kind,action,actor,status)
      SELECT 'admin_login','登入',id,200 FROM users WHERE id=? AND is_admin=1`
    ).bind(user.id),
  ]);
  return { access, refresh };
}

export async function rotateLogin(env: AuthEnv, token: string) {
  const jwt = new JWTManager(env.JWT_SECRET);
  const claims = await jwt.verifyRefreshToken(token).catch(() => {
    throw Errors.invalidToken();
  });
  const user = await env.DB.prepare('SELECT * FROM users WHERE id=?')
    .bind(claims.user_id)
    .first<User>();
  if (!user) throw Errors.invalidToken();
  const jti = crypto.randomUUID();
  const tokens = await jwt.generateTokens(user, claims.sid, jti);
  // Compare-and-swap prevents concurrent refreshes from issuing two usable pairs.
  const rotated = await env.DB.prepare(
    `UPDATE auth_sessions SET access_jti=?, refresh_hash=?, expires_at=unixepoch()+?
    WHERE id=? AND user_id=? AND refresh_hash=? AND expires_at>unixepoch() RETURNING id`
  )
    .bind(
      jti,
      await digest(tokens.refresh),
      lifetimes.refresh,
      claims.sid,
      user.id,
      await digest(token)
    )
    .first();
  if (!rotated) {
    // A valid signed but superseded refresh token signals reuse. End only its own session.
    await env.DB.prepare('DELETE FROM auth_sessions WHERE id=? AND user_id=?')
      .bind(claims.sid, user.id)
      .run();
    throw Errors.invalidToken();
  }
  return tokens;
}

export async function activeLogin(env: AuthEnv, token: string) {
  const claims = await new JWTManager(env.JWT_SECRET).verifyAccessToken(token).catch(() => null);
  if (!claims) return null;
  const user = await env.DB.prepare(
    `SELECT u.id,u.name,u.social_id,u.social_provider,u.email,u.avatar_url,u.is_admin
    FROM users u JOIN auth_sessions s ON s.user_id=u.id
    WHERE u.id=? AND s.id=? AND s.access_jti=? AND s.expires_at>unixepoch()`
  )
    .bind(claims.user_id, claims.sid, claims.jti)
    .first<Omit<User, 'is_admin'> & { is_admin: number }>();
  return user && { user: { ...user, is_admin: user.is_admin === 1 }, sid: claims.sid };
}

export async function cleanupLogins(db: D1Database) {
  await db.batch(
    ['login_states', 'login_codes', 'auth_sessions'].map((table) =>
      db.prepare('DELETE FROM ' + table + ' WHERE expires_at <= unixepoch()')
    )
  );
}
