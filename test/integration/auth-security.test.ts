import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import app from '../../src/index';
import schema from '../../migrations/0001_initial.sql?raw';
import { installAuth } from './installAuth';
import { digest, cleanupLogins } from '../../src/lib/authSessions';
import { JWTManager } from '../../src/lib/jwt';
import { FacebookOAuthProvider, GoogleOAuthProvider, LineOAuthProvider } from '../../src/lib/oauth';

const config = {
  ...env, JWT_SECRET: 'isolated-login-session-test-key-2026',
  ENVIRONMENT: 'development', FRONTEND_URL: 'https://app.example.test',
  BACKEND_API_BASE_URL: 'https://api.example.test', CORS_ORIGINS: 'https://app.example.test',
  FACEBOOK_KEY: 'local', FACEBOOK_SECRET: 'local', GOOGLE_KEY: 'local', GOOGLE_SECRET: 'local',
  LINE_KEY: 'local', LINE_SECRET: 'local', ENABLE_MOCK_LOGIN: 'true',
};
const proof = 'a'.repeat(64);
const profile = { id: 'oauth-fixture', name: '測試帳號', email: 'user@example.test' };
const jwt = new JWTManager(config.JWT_SECRET);

beforeEach(async () => {
  await reset();
  await env.DB.batch(schema.replace(/^--.*$/gm, '').split(';').map(s=>s.trim()).filter(Boolean).map(s=>env.DB.prepare(s)));
  await installAuth(env.DB);
});
afterEach(() => { vi.restoreAllMocks(); });

const post = (path: string, body: object, access?: string) => app.request(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(access && { Authorization: 'Bearer ' + access }) },
  body: JSON.stringify(body),
}, config);
const me = (token: string) => app.request('/auth/me', { headers: { Authorization: 'Bearer ' + token } }, config);
const renew = (token: string) => post('/auth/refresh', { refresh_token: token });
type Tokens = { access: string; refresh: string };
async function session() {
  const result = await post('/auth/mock', { id: profile.id, include_refresh: true });
  expect(result.status).toBe(200);
  return (await result.json() as {tokens: Tokens}).tokens;
}

it('revokes all sessions and unredeemed codes for one account, leaving other users signed in', async () => {
  const a = await session();
  const b = await session();
  const other = (await (await post('/auth/mock',{id:'another'})).json() as {tokens:Tokens}).tokens;
  const { user_id } = await jwt.verifyAccessToken(a.access);
  await env.DB.prepare("INSERT INTO login_codes VALUES('once',?,'test',unixepoch()+100)").bind(user_id).run();
  expect((await post('/auth/logout-all',{})).status).toBe(401);
  expect((await post('/auth/logout-all',{},a.access)).status).toBe(200);
  for (const login of [a,b]) {
    expect((await me(login.access)).status).toBe(401);
    expect((await renew(login.refresh)).status).toBe(401);
  }
  expect((await me(other.access)).status).toBe(200);
  expect(await env.DB.prepare('SELECT count(*) AS n FROM login_codes').first('n')).toBe(0);
});

it('rejects wrong token types, rotates both tokens and revokes only the affected login on reuse', async () => {
  const first = await session();
  const separate = await session();
  const a = await jwt.verifyAccessToken(first.access);
  const r = await jwt.verifyRefreshToken(first.refresh);
  expect(a.sid).toBe(r.sid);
  expect(a.exp-a.iat).toBe(900);
  expect(r.exp-r.iat).toBe(604800);
  expect((await me(first.refresh)).status).toBe(401);
  expect((await renew(first.access)).status).toBe(401);
  expect((await me(first.access)).status).toBe(200);
  const result = await renew(first.refresh);
  expect(result.status).toBe(200);
  const rotated = (await result.json() as {tokens: Tokens}).tokens;
  expect((await me(first.access)).status).toBe(401);
  expect((await me(rotated.access)).status).toBe(200);
  expect((await renew(first.refresh)).status).toBe(401);
  expect((await me(rotated.access)).status).toBe(401);
  expect((await me(separate.access)).status).toBe(200);
});

it('only stores a digest and invalidates access and refresh immediately upon logout', async () => {
  const login = await session();
  const row = await env.DB.prepare('SELECT refresh_hash FROM auth_sessions').first();
  expect(row?.refresh_hash).toBe(await digest(login.refresh));
  expect((await post('/auth/logout', {})).status).toBe(401);
  expect((await post('/auth/logout', {}, login.access)).status).toBe(200);
  expect((await me(login.access)).status).toBe(401);
  expect((await renew(login.refresh)).status).toBe(401);
});

it('checks current admin privileges and exact session expiry on the server', async () => {
  const login = await session();
  const data = async () => (await (await me(login.access)).json() as {user:{is_admin:boolean}}).user;
  await env.DB.prepare('UPDATE users SET is_admin=1').run();
  expect((await data()).is_admin).toBe(true);
  await env.DB.prepare('UPDATE users SET is_admin=0').run();
  expect((await data()).is_admin).toBe(false);
  await env.DB.prepare('UPDATE auth_sessions SET expires_at=unixepoch()').run();
  expect((await me(login.access)).status).toBe(401);
  expect((await renew(login.refresh)).status).toBe(401);
});

it('prevents two simultaneous updates and fails closed on credential reuse', async () => {
  const login = await session();
  const attempts = await Promise.all([renew(login.refresh),renew(login.refresh)]);
  expect(attempts.map(r=>r.status).sort()).toEqual([200,401]);
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_sessions').first('n')).toBe(0);
});

it('keeps mock sign-in disabled outside local development', async () => {
  const allow = { limit: async () => ({ success: true }) };
  const r = await app.request('/auth/mock', { method: 'POST', body: '{}' }, {
    ...config, ENVIRONMENT: 'production', EDGE_LIMIT: allow, LOGIN_LIMIT: allow, WRITE_LIMIT: allow,
  });
  expect(r.status).toBe(403);
  // Development alone is not enough: the switch must be on as well.
  expect((await app.request('/auth/mock', { method: 'POST', body: '{}' }, { ...config, ENABLE_MOCK_LOGIN: 'false' })).status).toBe(403);
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first('n')).toBe(0);
});

it('removes expired login transactions when a new one starts', async () => {
  await begin('google');
  await env.DB.prepare('UPDATE login_states SET expires_at=unixepoch()').run();
  await begin('google');
  const rows = await env.DB.prepare('SELECT count(*) AS n FROM login_states').first('n');
  expect(rows).toBe(1);
});

const callback = (name:string, state:string, cookie:string) =>
  app.request('/auth/' + name + '/callback?state=' + state + '&code=local-only', { headers: { Cookie: cookie } }, config);

async function begin(name: string) {
  const res = await app.request('/auth/' + name + '?challenge=' + await digest(proof), {}, config);
  expect(res.status).toBe(302);
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
  const url = new URL(res.headers.get('Location')!);
  if (name !== 'facebook') expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  const cookies = res.headers.get('Set-Cookie')!;
  for (const part of ['__Host-f2f-login=', 'HttpOnly', 'Secure', 'Path=/', 'SameSite=Lax','Max-Age=300']) {
    expect(cookies).toContain(part);
  }
  return { state: url.searchParams.get('state')!, cookie: cookies.split(';')[0] };
}
const location = (r:Response) => new URL(r.headers.get('Location')!);
const authorize = (code: string, verifier=proof) => post('/auth/exchange-code', {code,verifier});

it.each(['facebook','google','line'])('binds %s login to the browser, provider and tab, then uses the code once', async name => {
  const provider = name==='facebook' ? FacebookOAuthProvider : name==='google' ? GoogleOAuthProvider : LineOAuthProvider;
  const exchange = vi.spyOn(provider.prototype,'exchangeCodeForToken').mockResolvedValue('test-only');
  vi.spyOn(provider.prototype,'getUserProfile').mockResolvedValue(profile);
  const { state,cookie } = await begin(name);
  const other = await begin(name);
  expect(location(await callback(name,state,other.cookie)).hash).toContain('error=');
  expect(location(await callback(name==='google'?'line':'google',state,cookie)).hash).toContain('error=');
  expect(exchange).not.toHaveBeenCalled();
  const responses = await Promise.all([callback(name,state,cookie),callback(name,state,cookie)]);
  const tickets = responses.map(r=>new URLSearchParams(location(r).hash.slice(1)).get('code')).filter(Boolean);
  expect(tickets).toHaveLength(1);
  expect(exchange).toHaveBeenCalledOnce();
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_sessions').first('n')).toBe(0);
  const code = tickets[0]!;
  expect((await authorize(code,'b'.repeat(64))).status).toBe(400);
  const results = await Promise.all([authorize(code),authorize(code)]);
  expect(results.map(r=>r.status).sort()).toEqual([200,400]);
  const body = await results.find(r=>r.ok)!.json() as {access_token:string};
  expect(body).not.toHaveProperty('refresh_token');
  expect((await me(body.access_token)).status).toBe(200);
});

it('rejects expired state and code at the boundary and cleans expired rows', async () => {
  const {state,cookie} = await begin('google');
  await env.DB.prepare('UPDATE login_states SET expires_at=unixepoch()').run();
  expect(location(await callback('google',state,cookie)).hash).toContain('error=');
  await session();
  for (const age of [0,900,86400]) {
    const code = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO login_codes(code_hash,user_id,client_challenge,expires_at) VALUES(?,1,?,unixepoch()-?)')
      .bind(await digest(code),await digest(proof),age).run();
    expect((await authorize(code)).status).toBe(400);
  }
  await cleanupLogins(env.DB);
  for (const table of ['login_states','login_codes']) {
    expect(await env.DB.prepare('SELECT count(*) AS n FROM ' + table).first('n')).toBe(0);
  }
  expect(await env.DB.prepare('SELECT count(*) AS n FROM auth_sessions').first('n')).toBe(1);
});
