import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { expect, it, vi } from 'vitest';
import app from '../../src/index';
import schema from '../../migrations/0001_initial.sql?raw';
import { installAuth } from './installAuth';

const origin = 'https://app.example.test';
const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.1' };
const allow = { limit: async () => ({ success: true }) };
const deny = { limit: async () => ({ success: false }) };
const config = {
  ...env, ENVIRONMENT: 'production', CORS_ORIGINS: origin, JWT_SECRET: 'isolated-tests-only-signing-key-2026',
  EDGE_LIMIT: allow, LOGIN_LIMIT: allow, WRITE_LIMIT: allow, ACCOUNT_LIMIT: allow, CREATE_LIMIT: allow,
  READ_LIMIT: allow,
};

function quota(max: number) {
  const counts = new Map<string, number>();
  return { limit: vi.fn(async ({ key }: { key: string }) => {
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    return { success: count <= max };
  }) };
}

it('applies API response policy on success, authorization errors, unknown routes and CORS preflights', async () => {
  for (const [path, method, status] of [
    ['/', 'GET', 200], ['/auth/me', 'GET', 401], ['/missing', 'GET', 404], ['/matches', 'OPTIONS', 204],
  ] as const) {
    const r = await app.request(path, { headers, method }, config);
    expect(r.status).toBe(status);
    expect(r.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('X-Frame-Options')).toBe('DENY');
    expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(r.headers.get('Permissions-Policy')).toContain('camera=()');
    expect(r.headers.get('Strict-Transport-Security')).toBe('max-age=31536000');
    expect(r.headers.get('Cache-Control')).toContain('no-store');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  }
});

it('rejects excess requests before storage, ignores forwarded identities and exposes a retry time', async () => {
  await reset();
  await env.DB.batch(schema.replace(/^--.*$/gm, '').split(';').map(s=>s.trim()).filter(Boolean).map(s=>env.DB.prepare(s)));
  await installAuth(env.DB);
  const edge = quota(1);
  const cfg = { ...config, EDGE_LIMIT: edge };
  expect((await app.request('/', { headers }, cfg)).status).toBe(200);
  const r = await app.request('/matches?limit=1', { headers: { ...headers, 'X-Forwarded-For': '192.0.2.8' } }, cfg);
  expect(r.status).toBe(429);
  const body = await r.json();
  expect(body).toMatchObject({ code: 'RATE_LIMITED' });
  expect(body).not.toHaveProperty('limit');
  expect(r.headers.get('Retry-After')).toBe('60');
  expect(r.headers.get('Access-Control-Expose-Headers')).toContain('Retry-After');
  expect(r.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(r.headers.get('X-Frame-Options')).toBe('DENY');
  expect(edge.limit.mock.calls[0][0].key).not.toContain('192.0.2.1');
  expect(await env.DB.prepare(`SELECT action FROM security_events WHERE kind='rate' ORDER BY id DESC LIMIT 1`)
    .first('action')).toContain('EDGE_LIMIT');
  expect((await app.request('/', { headers: { 'CF-Connecting-IP': '192.0.2.2' } }, cfg)).status).toBe(200);
});

it('caps reads by network and by verified account', async () => {
  await reset();
  await env.DB.batch(schema.replace(/^--.*$/gm, '').split(';').map(s=>s.trim()).filter(Boolean).map(s=>env.DB.prepare(s)));
  await installAuth(env.DB);
  const read = quota(1);
  const cfg = { ...config, READ_LIMIT: read };
  expect((await app.request('/', { headers }, cfg)).status).toBe(200);
  const r = await app.request('/', { headers }, cfg);
  expect(r.status).toBe(429);
  expect(await r.json()).toMatchObject({ code: 'RATE_LIMITED' });
  expect(read.limit.mock.calls[0][0].key).toMatch(/^free2free:read:[0-9a-f]{64}$/);
  expect(await env.DB.prepare(`SELECT action FROM security_events WHERE kind='rate' ORDER BY id DESC LIMIT 1`)
    .first('action')).toContain('READ_LIMIT');
  expect((await app.request('/', { method: 'POST', headers }, cfg)).status).not.toBe(429);
  expect(read.limit).toHaveBeenCalledTimes(2);
});

it('keeps preflight and login stages independent and caps writes before authentication', async () => {
  const login = quota(1);
  const cfg = { ...config, LOGIN_LIMIT: login, WRITE_LIMIT: deny };
  expect((await app.request('/auth/google', { method: 'OPTIONS', headers }, cfg)).status).toBe(204);
  expect(login.limit).not.toHaveBeenCalled();
  await app.request('/auth/google', { headers }, cfg);
  expect((await app.request('/auth/line', { headers }, cfg)).status).toBe(429);
  expect((await app.request('/auth/google/callback', { headers }, cfg)).status).not.toBe(429);
  expect((await app.request('/matches', { method: 'POST', headers }, cfg)).status).toBe(429);
  expect((await app.request('/auth/me', { headers }, cfg)).status).toBe(401);
});

it('limits writes by verified account and allows revocation with exhausted general quotas', async () => {
  await reset();
  await env.DB.batch(schema.replace(/^--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean).map(s => env.DB.prepare(s)));
  await installAuth(env.DB);
  const res = await app.request('/auth/mock', { method: 'POST', body: '{}' }, {
    ...config, ENVIRONMENT: 'development', ENABLE_MOCK_LOGIN: 'true',
  });
  const { tokens, user } = await res.json() as { tokens: { access: string }, user: { id: number } };
  const init = { method: 'POST', headers: { ...headers, Authorization: 'Bearer ' + tokens.access }, body: '{}' };
  let accountCalls = 0;
  const read = { limit: vi.fn(async ({ key }: { key: string }) => ({
    success: !key.endsWith(':' + user.id) || ++accountCalls === 1,
  })) };
  const reads = { ...config, READ_LIMIT: read };
  expect((await app.request('/auth/me', { headers: init.headers }, reads)).status).toBe(200);
  expect((await app.request('/auth/me', { headers: init.headers }, reads)).status).toBe(429);
  const keys = read.limit.mock.calls.map(call => call[0].key);
  expect(keys[0]).toMatch(/^free2free:read:[0-9a-f]{64}$/);
  expect(keys[1]).toBe('free2free:read:' + user.id);
  const create = quota(0);
  expect((await app.request('/matches', init, { ...config, CREATE_LIMIT: create })).status).toBe(429);
  expect(create.limit.mock.calls[0][0].key).toBe('free2free:/matches:' + user.id);
  expect((await app.request('/matches/1/join', init, { ...config, ACCOUNT_LIMIT: deny })).status).toBe(429);
  const cfg = { ...config, EDGE_LIMIT: deny, WRITE_LIMIT: deny, ACCOUNT_LIMIT: deny };
  expect((await app.request('/auth/logout', init, { ...cfg, LOGIN_LIMIT: deny })).status).toBe(429);
  expect((await app.request('/auth/logout', init, cfg)).status).toBe(200);
  expect((await app.request('/auth/me', { headers: init.headers }, config)).status).toBe(401);
});

it('caps both streamed and declared payloads before JSON parsing', async () => {
  const body = 'x'.repeat(65537);
  for (const h of [headers, { ...headers, 'Content-Length': String(body.length) }]) {
    const r = await app.request('/auth/exchange-code', { method: 'POST', body, headers: h }, config);
    expect(r.status).toBe(413);
    expect(await r.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  }
});

it('returns a temporary failure when production rate limiting is unavailable', async () => {
  for (const limit of [undefined, { limit: async () => { throw new Error('offline'); } }]) {
    const r = await app.request('/', { headers }, { ...config, EDGE_LIMIT: limit });
    expect(r.status).toBe(503);
    expect(r.headers.get('Retry-After')).toBe('60');
    expect(await r.json()).toMatchObject({ code: 'LIMIT_UNAVAILABLE' });
  }
});
