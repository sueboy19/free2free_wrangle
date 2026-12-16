import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import app from '../../src/index';
import { installAuth, login } from './installAuth';
import type { User } from '../../src/types';
import { BEAN_UNITS, farmLevels, type FarmState } from '../../shared/coffeeFarm';
import schema from '../../migrations/0001_initial.sql?raw';
import farms from '../../migrations/0014_coffee_farms.sql?raw';
import promotions from '../../migrations/0005_add_promotion_fields.sql?raw';
import meetings from '../../migrations/0006_match_meeting_details_and_unique_participants.sql?raw';
import lifecycle from '../../migrations/0007_promotion_lifecycle.sql?raw';
import collectionSchema from '../../migrations/0015_farm_rewards.sql?raw';
import publication from '../../migrations/0012_activity_publication.sql?raw';
import treeSchema from '../../migrations/0016_friend_trees.sql?raw';
import eventSchema from '../../migrations/0017_farm_events.sql?raw';
import decorSchema from '../../migrations/0018_farm_decor.sql?raw';
import verifiedSchema from '../../migrations/0019_verified_matches.sql?raw';
import limits from '../../migrations/0022_farm_limits.sql?raw';
import moderation from '../../migrations/0013_match_moderation.sql?raw';
import region from '../../migrations/0008_match_meeting_region.sql?raw';
import { decorCatalog, decorIds } from '../../shared/farmDecor';
import { hostRank } from '../../shared/hostCredit';
import type { Leaderboard } from '../../shared/farmEvents';
import type { Grove } from '../../shared/friendTrees';

const bindings = { ...env, JWT_SECRET: 'local-farm-integration-test-secret-32' };
let owner: string;
let other: string;
let third: string;

beforeEach(async () => {
  await reset();
  const sql = [schema, promotions, meetings, lifecycle, region, publication, moderation, farms].join('\n').replace(/^--.*$/gm, '')
    .split(';').map(s => s.trim()).filter(Boolean);
  await env.DB.batch(sql.map(s => env.DB.prepare(s)));
  await installAuth(env.DB);
  async function user(id: number) {
    const row = await env.DB.prepare(
      "INSERT INTO users (id, social_id, social_provider, name, email) VALUES (?, ?, 'mock', '測試', 'a@example.test') RETURNING *",
    ).bind(id, String(id)).first<User>();
    return login(bindings.JWT_SECRET, row!);
  }
  owner = await user(1);
  other = await user(2);
  third = await user(3);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO locations (name,address,latitude,longitude) VALUES ('門市','台灣',0,0)"),
    env.DB.prepare("INSERT INTO activities (title,target_count,location_id,created_by,store_brand) VALUES ('咖啡',4,1,1,'familymart')"),
    env.DB.prepare("INSERT INTO matches (id,activity_id,organizer_id,match_time,status) VALUES (99,1,2,'2020-01-01T02:00:00Z','completed')"),
    env.DB.prepare("INSERT INTO match_participants (match_id,user_id,status,joined_at) VALUES (99,3,'approved','2020-01-01')"),
    env.DB.prepare("INSERT INTO reviews (match_id,reviewer_id,reviewee_id,score,created_at) VALUES (99,2,3,5,'2020-01-01'), (99,3,2,4,'2020-01-01')"),
  ]);
  // Keep trigger bodies together.
  await env.DB.batch(collectionSchema.trim().split(/;\r?\n\r?\n/).map(s => env.DB.prepare(s)));
  await env.DB.batch(treeSchema.trim().split(/;\r?\n\r?\n/).map(s => env.DB.prepare(s)));
  await env.DB.batch(eventSchema.trim().split(/;\r?\n\r?\n/).map(s => env.DB.prepare(s)));
  await env.DB.prepare(decorSchema.trim()).run();
  await env.DB.batch(verifiedSchema.trim().split(/;\r?\n\r?\n/).map(s => env.DB.prepare(s)));
  await env.DB.batch(limits.trim().split(/;\r?\n\r?\n/).map(s => env.DB.prepare(s)));
});

afterEach(() => { vi.restoreAllMocks(); });

function request(action = '', version?: number, token = owner, title?: string | null) {
  return app.request(action ? '/farm/' + action : '/farm', {
    method: action ? 'POST' : 'GET',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: action ? JSON.stringify({ version, title, beans: 999999, level: 8, user_id: 2 }) : undefined,
  }, bindings);
}

async function state(action = '', version?: number, token = owner) {
  const res = await request(action, version, token);
  expect(res.status).toBe(200);
  return (await res.json<{ data: FarmState }>()).data;
}

it('requires login, isolates accounts and never trusts amounts from the client', async () => {
  expect((await request('', undefined, '')).status).toBe(401);
  expect((await request('harvest', 0, '')).status).toBe(401);
  expect((await request('checkin')).status).toBe(400);
  expect((await request('bad', 0)).status).toBe(404);
  expect(await state('checkin', 0)).toMatchObject({ beans: 10, level: 1 });
  expect(await state('', undefined, other)).toMatchObject({ beans: 0, version: 0 });
  expect((await request('upgrade', 1)).status).toBe(400);
});

it('grants one starter crop, guards concurrent changes, and pays the harvest bonus once', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-20T02:00:00Z'));
  const visits = await Promise.all([state(), state()]);
  for (const visit of visits) expect(visit.productionUnits).toBe(5 * BEAN_UNITS);
  const results = await Promise.all([request('harvest', 0), request('harvest', 0)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await state()).toMatchObject({ beans: 20, version: 1, productionUnits: 0 });
  expect((await request('harvest', 1)).status).toBe(400);
  time.mockReturnValue(Date.now() + 3_600_000);
  expect(await state('harvest', 1)).toMatchObject({ beans: 25, version: 2 });
});

it('caps offline production, settles at the old rate and carries fractions into the next level', async () => {
  const start = Date.parse('2026-11-20T02:00:00Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(start);
  await state();
  time.mockReturnValue(start + 72 * 3_600_000);
  expect(await state('harvest', 0)).toMatchObject({ beans: 135, productionUnits: 0 });
  time.mockReturnValue(Date.now() + 1_800_000);
  expect(await state('upgrade', 1)).toMatchObject({ level: 2, beans: 105, productionUnits: 2.5 * BEAN_UNITS });
  expect((await request('upgrade', 1)).status).toBe(409);
  time.mockReturnValue(Date.now() + 3_600_000);
  expect(await state('harvest', 2)).toMatchObject({ beans: 115, productionUnits: BEAN_UNITS / 2 });
  await env.DB.prepare('UPDATE user_farms SET level = ? WHERE user_id = 1').bind(farmLevels.length).run();
  expect((await request('upgrade', 3)).status).toBe(400);
});

it('resets daily tasks at Taiwan midnight without resetting the balance or growing crop', async () => {
  const midnight = Date.parse('2026-11-20T16:00:00Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(midnight - 1000);
  await state('checkin', 0);
  expect((await request('checkin', 1)).status).toBe(409);
  await state('offers', 1);
  expect((await request('offers', 2)).status).toBe(409);
  expect(await state('harvest', 2)).toMatchObject({
    beans: 40, completed: { checkin: true, offers: true, harvest: true }, resetsAt: midnight,
  });
  time.mockReturnValue(midnight);
  expect(await state()).toMatchObject({
    beans: 40, productionUnits: 5000, completed: { checkin: false, offers: false, harvest: false },
  });
  expect((await state('checkin', 3)).beans).toBe(50);
});

async function complete(id: number, host = 2, guest = 1, brand: string | null = '7-11',
  time = '2024-01-01T22:00:00Z', status = 'approved', extraGuest = false) {
  const participant = (user: number) => env.DB.prepare(
    "INSERT INTO match_participants (match_id,user_id,status,joined_at) VALUES (?,?,?,'2024-01-01')",
  ).bind(id, user, status);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO matches (id,activity_id,organizer_id,match_time,activity_snapshot) VALUES (?,1,?,?,?)')
      .bind(id, host, time, JSON.stringify({ store_brand: brand })),
    participant(guest),
    ...(extraGuest ? [participant(3)] : []),
    env.DB.prepare("UPDATE matches SET status = 'completed' WHERE id = ?").bind(id),
    // Historical fixture, equivalent to 0015's backfill. It has no verified host credit.
    env.DB.prepare(`INSERT INTO farm_encounters (match_id,host_id,guest_id,met_at,brand)
      SELECT match_id,host_id,guest_id,met_at,brand FROM farm_completed_pairs WHERE match_id=?`).bind(id),
  ]);
}

it('backfills pre-migration history and mutual reviews, keeping the awards private', async () => {
  const history = (await state('', undefined, other)).collection;
  expect(history).toMatchObject({ available: 250, stamps: { familymart: 1 }, counts: { mutual: 1, host: 1 } });
  expect((await state()).collection.available).toBe(0);
  expect((await request('rewards', 0)).status).toBe(409);
  expect((await request('title', 0, owner, 'host')).status).toBe(400);
});

it('counts the host once per group, only approved partners, and never pays twice across tabs', async () => {
  await complete(1, 1, 2, '7-11', undefined, 'approved', true);
  await complete(2, 2, 1, 'pxmart');
  await complete(3, 1, 2, null, undefined, 'withdrawn');
  await complete(4, 2, 1, 'pxmart', undefined, 'pending');
  await complete(5, 2, 1, 'pxmart', undefined, 'rejected');
  await complete(6, 2, 1, 'pxmart', '2099-01-01T00:00:00Z');
  await complete(7, 1, 1);
  expect((await state()).collection).toMatchObject({
    counts: { host: 1, guest: 1, friend: 2, firstHost: 1, mutual: 0 },
    available: 380, progress: { regular: 2, first: 2 }, stamps: { '7-11': 1, pxmart: 1, familymart: 0 },
  });
  const responses = await Promise.all([request('rewards', 0), request('rewards', 0)]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await state()).toMatchObject({ beans: 380, version: 1, collection: { available: 0 } });
  expect((await request('rewards', 1)).status).toBe(409);
  await complete(8, 1, 2, null);
  expect(await state('rewards', 1)).toMatchObject({ beans: 530, collection: { progress: { first: 2 } } });
});

it('only pays for a reciprocal review with the same guest and remembers it across deletions', async () => {
  await complete(8, 1, 2, 'okmart', undefined, 'approved', true);
  const review = (from: number, to: number) => env.DB.prepare(
    "INSERT INTO reviews (match_id,reviewer_id,reviewee_id,score,created_at) VALUES (8,?,?,1,datetime('now'))",
  ).bind(from, to).run();
  await state('rewards', 0);
  await review(1, 2);
  await review(3, 1);
  expect((await state()).collection.available).toBe(0);
  await review(2, 1);
  expect((await state()).collection.available).toBe(20);
  await state('rewards', 1);
  await env.DB.prepare('DELETE FROM reviews WHERE match_id = 8').run();
  await review(1, 3);
  await review(3, 1);
  expect((await state()).collection).toMatchObject({ available: 0, counts: { mutual: 1 } });
});

it('tracks Taiwan morning hours and brand stamps, and validates the active title', async () => {
  const brands = ['7-11', 'starbucks', 'simplemart', 'familymart', 'okmart'];
  for (let i = 0; i < 5; i++) await complete(i + 1, 2, 1, brands[i], '2024-02-01T21:00:00Z');
  for (let i = 6; i <= 10; i++) await complete(i, 2, 1, '7-11', '2024-02-01T04:00:00Z');
  expect((await state()).collection).toMatchObject({
    progress: { morning: 5, explorer: 5, collector: 6, regular: 10, social: 1 },
    stamps: { '7-11': 6, starbucks: 1 },
  });
  expect((await request('title', 0, owner, 'invalid')).status).toBe(400);
  expect((await request('title', 0, owner, 'explorer')).status).toBe(200);
  expect((await state()).collection.title).toBe('explorer');
  expect((await request('title', 1, owner, null)).status).toBe(200);
  expect((await state()).collection.title).toBeNull();
});

it('uses the actual organizer and review routes and waits until the scheduled time', async () => {
  const meeting = Date.parse('2026-12-15T01:00:00.000Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(meeting - 1);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO matches (id, activity_id, organizer_id, match_time)
      VALUES (1,1,1,?1), (2,1,1,?1), (3,1,1,?1)`).bind(new Date(meeting).toISOString()),
    env.DB.prepare(`INSERT INTO match_participants (match_id, user_id, status, joined_at)
      VALUES (1,2,'approved','2026-12-01'), (2,2,'approved','2026-12-01')`),
  ]);
  async function send(path: string, token: string, body: object) {
    const response = await app.request(path, {
      method: path.endsWith('/status') ? 'PUT' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, bindings);
    expect(response.status).toBe(200);
  }
  expect((await confirm(1, owner)).status).toBe(409);
  expect((await confirm(1, other)).status).toBe(409);
  await send('/matches/2/status', owner, { status: 'cancelled' });
  expect((await state()).collection.available).toBe(0);
  time.mockReturnValue(meeting);
  expect((await confirm(2, other)).status).toBe(409);
  expect((await confirm(3, owner)).status).toBe(409);
  await send('/matches/1/status', owner, { status: 'completed' });
  expect((await state()).collection.available).toBe(0);
  await send('/matches/1/confirm', other, {});
  expect((await state('rewards', 0)).beans).toBe(580);
  await send('/reviews', owner, { match_id: 1, reviewee_id: 2, score: 2 });
  expect((await state()).collection.available).toBe(0);
  await send('/reviews', other, { match_id: 1, reviewee_id: 1, score: 5 });
  expect((await state('rewards', 1)).beans).toBe(600);
  expect((await state()).collection.counts.host).toBe(1);
});

function treeRequest(token: string, partner?: number, action?: string, generation: string | null = null,
  extra: Record<string, unknown> = {}) {
  return app.request('/farm/trees' + (action ? '/' + partner + '/' + action : ''), {
    method: action ? 'POST' : 'GET',
    headers: token ? { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } : {},
    body: action ? JSON.stringify({ generation, ...extra }) : undefined,
  }, bindings);
}

async function grove(...args: Parameters<typeof treeRequest>) {
  const result = await treeRequest(...args);
  expect(result.status).toBe(200);
  return (await result.json<{ data: Grove }>()).data;
}

async function plant() {
  const invited = await grove(other, 3, 'invite');
  const generation = invited.friends[0].generation!;
  const accepted = await grove(third, 2, 'accept', generation);
  expect(accepted.friends[0]).toMatchObject({ status: 'active', tree: { points: 0, beans: 0 } });
  return generation;
}

it('only permits actual partners to invite, requires consent and protects the person who opted out', async () => {
  expect((await treeRequest('')).status).toBe(401);
  expect((await grove(owner)).friends).toEqual([]);
  expect((await treeRequest(owner, 2, 'invite')).status).toBe(403);
  expect((await treeRequest(owner, 1, 'invite')).status).toBe(400);
  const results = await Promise.all([treeRequest(other, 3, 'invite'), treeRequest(other, 3, 'invite')]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const received = (await grove(third)).friends[0];
  expect(received).toMatchObject({ status: 'incoming', tree: null });
  const gen = received.generation!;
  expect((await treeRequest(other, 3, 'accept', gen)).status).toBe(409);
  expect((await treeRequest(other, 3, 'water', gen)).status).toBe(409);
  expect((await treeRequest(owner, 3, 'water', gen)).status).toBe(403);
  await grove(third, 2, 'decline', gen);
  expect((await grove(other)).friends).toEqual([]);
  expect((await treeRequest(other, 3, 'invite', gen)).status).toBe(403);
  const next = (await grove(third, 2, 'invite', gen)).friends[0].generation!;
  expect(next).not.toBe(gen);
  expect((await treeRequest(other, 3, 'accept', gen)).status).toBe(409);
  await grove(other, 3, 'accept', next);
  await grove(other, 3, 'remove', next);
  expect((await grove(third)).friends).toEqual([]);
  const again = (await grove(other, 3, 'invite', next)).friends[0];
  expect((await grove(other, 3, 'cancel', again.generation)).friends[0].status).toBe('available');
});

it('adds the shared bonus once, resets each Taiwan day and only delivers preset greetings', async () => {
  const midnight = Date.parse('2026-12-15T16:00:00Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(midnight - 1);
  const gen = await plant();
  const attempts = await Promise.all([treeRequest(other, 3, 'water', gen),
    treeRequest(third, 2, 'water', gen), treeRequest(other, 3, 'water', gen)]);
  expect(attempts.map(r => r.status).sort()).toEqual([200, 200, 409]);
  expect((await grove(other)).friends[0].tree).toMatchObject({ points: 30, watered: true, partnerWatered: true });
  expect((await treeRequest(other, 3, 'greet', gen, { greeting: 'arbitrary' })).status).toBe(400);
  await grove(other, 3, 'greet', gen, { greeting: 'hello' });
  expect((await grove(third)).friends[0].tree?.greeting).toBe('hello');
  expect((await treeRequest(other, 3, 'greet', gen, { greeting: 'thanks' })).status).toBe(409);
  time.mockReturnValue(midnight);
  expect((await grove(other)).friends[0].tree).toMatchObject({ points: 30, watered: false, greeted: false });
  expect((await grove(third, 2, 'water', gen)).friends[0].tree?.points).toBe(40);
  time.mockReturnValue(midnight + 100 * 86_400_000);
  expect((await grove(other)).friends[0].tree?.points).toBe(40);
});

it('credits both wallets independently once and only counts later meetings after the start time', async () => {
  const now = Date.parse('2026-12-15T01:00:00Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(now);
  const gen = await plant();
  await complete(11, 2, 3, '7-11', new Date(now + 60_000).toISOString());
  await complete(12, 3, 2, '7-11', new Date(now + 120_000).toISOString());
  expect((await treeRequest(third, 2, 'harvest', gen, { beans: 9999 })).status).toBe(409);
  time.mockReturnValue(now + 120_000);
  expect((await grove(other)).friends[0].tree).toMatchObject({ points: 100, beans: 50, repeats: 2 });
  const results = await Promise.all([treeRequest(other, 3, 'harvest', gen), treeRequest(other, 3, 'harvest', gen)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await state('', undefined, other)).toMatchObject({ beans: 50, version: 1 });
  expect((await state('', undefined, third)).beans).toBe(0);
  expect((await grove(third, 2, 'harvest', gen)).friends[0].tree?.beans).toBe(0);
  expect((await state('', undefined, third)).beans).toBe(50);
  expect((await treeRequest(other, 3, 'harvest', gen)).status).toBe(409);
});

it('only shares an open match owned by the sender and never signs up the recipient', async () => {
  const gen = await plant();
  await env.DB.prepare(`INSERT INTO matches (id,activity_id,organizer_id,match_time)
    VALUES (1,1,2,'2099-01-01T01:00:00Z'),(2,1,1,'2099-01-01T01:00:00Z')`).run();
  expect((await grove(other)).matches.map(m => m.id)).toEqual([1]);
  expect((await treeRequest(other, 3, 'share', gen, { matchId: 2 })).status).toBe(409);
  await grove(other, 3, 'share', gen, { matchId: 1 });
  expect((await grove(third)).friends[0].tree).toMatchObject({ shared: { id: 1 }, sharedByMe: false });
  expect(await env.DB.prepare('SELECT id FROM match_participants WHERE match_id = 1').first()).toBeNull();
  await grove(third, 2, 'dismiss', gen, { matchId: 1 });
  expect((await grove(other)).friends[0].tree?.shared).toBeNull();
  expect((await treeRequest(other, 3, 'share', gen, { matchId: 1 })).status).toBe(409);
});

it('separates multiple trees, excludes fellow guests and rejects stale and cancelled invitations', async () => {
  const gen = await plant();
  await complete(61, 2, 1, 'familymart', undefined, 'approved', true);
  expect((await grove(owner)).friends.map(p => p.id)).toEqual([2]);
  expect((await treeRequest(owner, 3, 'invite')).status).toBe(403);
  const invite = await grove(owner, 2, 'invite');
  const newGen = invite.friends[0].generation;
  const accepted = await grove(other, 1, 'accept', newGen);
  expect(accepted.friends.filter(p => p.status === 'active')).toHaveLength(2);
  expect((await treeRequest(other, 1, 'water', gen)).status).toBe(409);
  await grove(other, 1, 'water', newGen);
  expect((await grove(third)).friends[0].tree?.points).toBe(0);
  await env.DB.prepare("INSERT INTO matches (id,activity_id,organizer_id,match_time) VALUES (62,1,2,'2099-08-08T00:00:00Z')").run();
  await grove(other, 1, 'share', newGen, { matchId: 62 });
  expect((await grove(third)).friends[0].tree?.shared).toBeNull();
  await env.DB.prepare("UPDATE matches SET status = 'cancelled' WHERE id = 62").run();
  expect((await grove(owner)).friends[0].tree?.shared).toBeNull();
});

function boardRequest(params = '', token = owner) {
  return app.request('/farm/leaderboard?' + params, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  }, bindings);
}

async function board(params = '', token = owner) {
  const res = await boardRequest(params, token);
  expect(res.status).toBe(200);
  return (await res.json<{ data: Leaderboard }>()).data;
}

function claimEvent(version: number, startsAt: number) {
  return app.request('/farm/event', {
    method: 'POST', headers: { Authorization: 'Bearer ' + owner },
    body: JSON.stringify({ version, startsAt, beans: 99999, progress: 9999, user_id: 2 }),
  }, bindings);
}

it('ranks actual crops with ties, keeps aliases and restricts friend scores to active trees', async () => {
  const time = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-15T00:00:00Z'));
  expect((await boardRequest('', '')).status).toBe(401);
  expect((await boardRequest('metric=beans')).status).toBe(400);
  expect((await boardRequest('scope=bad')).status).toBe(400);
  await state('checkin', 0);
  expect(await board()).toMatchObject({ myRank: null, entries: [] });
  await state('harvest', 1);
  await state('harvest', 0, other);
  await state('rewards', 0, third);
  time.mockReturnValue(Date.now() + 3_600_000);
  await state('harvest', 1, third);
  await state('upgrade', 2);
  const all = await board();
  expect(all.entries.map(r => [r.rank, r.score, r.mine])).toEqual([[1, 10, false], [2, 5, true], [2, 5, false]]);
  expect(all.myRank).toBe(2);
  expect(JSON.stringify(all)).not.toMatch(/測試|example.test|user_id/);
  expect((await board()).entries).toEqual(all.entries);
  expect(await board('metric=level')).toMatchObject({ myRank: 1, myScore: 2 });
  const gen = (await grove(other, 3, 'invite')).friends[0].generation;
  expect((await board('scope=friends', other)).entries).toHaveLength(1);
  await grove(third, 2, 'accept', gen);
  expect((await board('scope=friends', other)).entries.map(e => e.name)).toEqual(['測試', '測試']);
  expect((await board('scope=friends', third)).entries).toHaveLength(2);
  await grove(third, 2, 'remove', gen);
  expect((await board('scope=friends', other)).entries).toHaveLength(1);
});

it('shows my rank below the first 20', async () => {
  await state();
  await env.DB.prepare(`WITH RECURSIVE n(x) AS (VALUES (4) UNION ALL SELECT x+1 FROM n WHERE x < 25)
    INSERT INTO users (id, social_id, social_provider, name, email) SELECT x, x, 'mock', '其他', '' FROM n`).run();
  await env.DB.prepare(`INSERT INTO user_farms (user_id, production_units, settled_at, level, farm_alias)
    SELECT id, 0, 0, 3, hex(randomblob(4)) FROM users WHERE id >= 4`).run();
  const ranks = await board('metric=level');
  expect(ranks.myRank).toBe(23);
  expect(ranks.entries).toHaveLength(20);
  expect(ranks.entries.every(e => e.rank === 1 && !e.mine)).toBe(true);
});

it('awards weekly milestones once, ignoring forged progress, repeat harvest bonuses and group size', async () => {
  const monday = Date.parse('2026-12-14T00:00:00+08:00');
  const time = vi.spyOn(Date, 'now').mockReturnValue(monday);
  expect((await state()).event.startsAt).toBe(monday);
  expect((await claimEvent(0, monday)).status).toBe(409);
  await state('harvest', 0);
  time.mockReturnValue(monday + 12 * 3_600_000);
  const crop = await state('harvest', 1);
  expect(crop.event.challenges.map(c => c.progress)).toEqual([65, 1, 0]);
  expect(crop.event.available).toBe(30);
  const attempts = await Promise.all([claimEvent(2, monday), claimEvent(2, monday)]);
  expect(attempts.map(r => r.status).sort()).toEqual([200, 409]);
  expect((await state()).beans).toBe(110);
  expect((await claimEvent(3, monday)).status).toBe(409);
  await complete(1, 1, 2, null, new Date(monday).toISOString(), 'approved', true);
  await complete(2, 1, 2, null, new Date(monday - 1).toISOString());
  await complete(3, 1, 2, null, new Date(Date.now() + 1).toISOString());
  await complete(4, 1, 2, null, new Date(monday).toISOString(), 'pending');
  expect((await state()).event.challenges[2].progress).toBe(1);
  await state('checkin', 3);
  await state('offers', 4);
  time.mockReturnValue(monday + 86_400_000);
  await state('checkin', 5);
  await state('offers', 6);
  const ready = await state('harvest', 7);
  expect(ready.event.available).toBe(120);
  expect((await claimEvent(8, monday)).status).toBe(200);
  expect((await state()).beans).toBe(ready.beans + 120);
  expect((await state()).event.challenges.every(c => c.claimed)).toBe(true);
  expect((await board()).myScore).toBe(125);
  expect((await state('', undefined, other)).beans).toBe(0);
});

it('changes events and scores at Taiwan Monday midnight and rejects expired claims', async () => {
  const monday = Date.parse('2027-01-04T00:00:00+08:00');
  const time = vi.spyOn(Date, 'now').mockReturnValue(monday - 86_400_000);
  await state();
  time.mockReturnValue(monday - 1);
  const previous = await state('harvest', 0);
  expect(previous.event.endsAt).toBe(monday);
  expect(previous.event.available).toBe(30);
  expect((await board()).myRank).toBe(1);
  time.mockReturnValue(monday);
  expect((await claimEvent(1, previous.event.startsAt)).status).toBe(409);
  const next = await state();
  expect(next.event).toMatchObject({ name: previous.event.next, startsAt: monday, available: 0 });
  expect(next.event.challenges.every(c => !c.progress && !c.claimed)).toBe(true);
  expect(next.beans).toBe(previous.beans);
  expect(await board()).toMatchObject({ entries: [], myRank: null });
  expect((await board('metric=level')).myRank).toBe(1);
  expect((await state('checkin', 1)).event.challenges.map(c => c.progress)).toEqual([0, 1, 0]);
});

function decorate(action: string, version: number, item: string, price?: number, token = owner) {
  return app.request('/farm/' + action, {
    method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify({ version, item, price, user_id: 2, beans: 99999, slot: 'garden', owned: [item] }),
  }, bindings);
}

it('rejects forged prices, missing ownership, unknown items and insufficient funds without changing the farm', async () => {
  expect((await decorate('buy', 0, 'tabby', 20, '')).status).toBe(401);
  expect((await decorate('buy', 0, '__proto__', 0)).status).toBe(400);
  expect((await decorate('buy', 0, 'tabby', -10)).status).toBe(409);
  expect((await decorate('buy', 0, 'tabby')).status).toBe(409);
  expect((await decorate('buy', 0, 'tabby', 20)).status).toBe(400);
  expect((await decorate('place', 0, 'mint')).status).toBe(400);
  expect((await decorate('remove', 0, 'tabby')).status).toBe(400);
  expect(await state()).toMatchObject({ version: 0, beans: 0, decor: { owned: [], placed: {} } });
});

it('charges once and preserves production, weekly scores and ownership across other actions', async () => {
  const now = Date.parse('2026-12-15T00:00:00Z');
  const time = vi.spyOn(Date, 'now').mockReturnValue(now);
  const first = await state('harvest', 0);
  time.mockReturnValue(now + 1_800_000);
  const purchase = () => decorate('buy', 1, 'tabby', 20);
  const results = await Promise.all([purchase(), purchase()]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect((await decorate('buy', 2, 'tabby', 20)).status).toBe(409);
  const current = await state();
  expect(current).toMatchObject({
    version: 2, level: 1, beans: 0, productionUnits: 2.5 * BEAN_UNITS, event: first.event,
    decor: { owned: ['tabby'], placed: { path: 'tabby' } },
  });
  expect((await board()).myScore).toBe(5);
  expect((await state('checkin', 2)).decor).toEqual(current.decor);
  expect((await state('', undefined, other)).decor).toEqual({ owned: [], placed: {} });
  expect((await decorate('place', 0, 'tabby', 0, other)).status).toBe(400);
});

it('supports the entire catalogue, replacing only the matching slot and reusing owned items for free', async () => {
  await state();
  await env.DB.prepare('UPDATE user_farms SET beans = 1000 WHERE user_id = 1').run();
  let version = 0;
  for (const id of decorIds) {
    expect((await decorate('buy', version++, id, decorCatalog[id].price)).status).toBe(200);
  }
  const balance = 1000 - decorIds.reduce((sum, id) => sum + decorCatalog[id].price, 0);
  const placed = { path: 'shiba', garden: 'mill', fence: 'cart', roof: 'blue' };
  expect((await state()).decor).toEqual({ owned: decorIds, placed });
  expect((await decorate('remove', version, 'tabby')).status).toBe(409);
  expect((await decorate('place', version++, 'tabby')).status).toBe(200);
  expect((await state()).decor.placed).toEqual({ ...placed, path: 'tabby' });
  expect((await decorate('remove', version++, 'tabby')).status).toBe(200);
  expect((await state()).decor.placed.path).toBeUndefined();
  expect((await decorate('place', version++, 'shiba')).status).toBe(200);
  expect(await state()).toMatchObject({ version, beans: balance, decor: { owned: decorIds, placed } });
});

function confirm(id: number, token: string) {
  return app.request('/matches/' + id + '/confirm', {
    method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify({ guest_id: 2, organizer_id: 1, confirmed_at: Date.now() }),
  }, bindings);
}

async function scheduled(id: number, status = 'approved') {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO matches(id,activity_id,organizer_id,match_time) VALUES(?,1,1,'2024-01-01T12:00:00Z')").bind(id),
    env.DB.prepare("INSERT INTO match_participants(match_id,user_id,status,joined_at) VALUES(?,2,?,'2023-12-31')").bind(id, status),
  ]);
}

it('requires actual approved participants, handles simultaneous confirmations and pays a multi-guest host once', async () => {
  await scheduled(31);
  expect((await confirm(31, '')).status).toBe(401);
  expect((await confirm(31, third)).status).toBe(403);
  for (const [i, status] of ['pending','rejected','withdrawn'].entries()) {
    await scheduled(32+i, status);
    expect((await confirm(32+i, other)).status).toBe(403);
    expect((await confirm(32+i, owner)).status).toBe(409);
  }
  await env.DB.prepare("INSERT INTO match_participants(match_id,user_id,status,joined_at) VALUES(31,3,'approved','2023-12-31')").run();
  expect((await state()).collection.confirmMatchId).toBe(31);
  const responses = await Promise.all([confirm(31, owner), confirm(31, other), confirm(31, owner), confirm(31, other)]);
  expect(responses.map(r => r.status)).toEqual([200,200,200,200]);
  expect((await state()).collection).toMatchObject({ available: 580, credit: { successful: 1, partners: 1 }, confirmMatchId: null });
  expect((await state('', undefined, other)).collection.counts.verifiedGuest).toBe(1);
  expect((await state('', undefined, third)).collection).toMatchObject({ confirmMatchId: 31, counts: { verifiedGuest: 0 } });
  const detail = async (user?: string) => (await (await app.request('/matches/31', {
    headers: user ? { Authorization: 'Bearer ' + user } : {},
  }, bindings)).json() as { data: { completion?: unknown; review_partners: unknown[] } }).data;
  expect((await detail()).completion).toBeUndefined();
  expect((await detail(third)).review_partners).toHaveLength(0);
  expect((await detail(owner)).review_partners).toHaveLength(1);
  await state('rewards', 0);
  expect((await confirm(31, third)).status).toBe(200);
  expect((await detail(third)).review_partners).toHaveLength(1);
  expect((await detail(owner)).review_partners).toHaveLength(2);
  expect((await state()).collection).toMatchObject({ available: 50, credit: { successful: 1, partners: 2 } });
  expect((await app.request('/matches/31', { method: 'DELETE', headers: { Authorization: 'Bearer ' + owner } }, bindings)).status).toBe(409);
});

it('only counts verified hosts, awards exclusive decor at three, and exposes visible guest reviews', async () => {
  await complete(40,1,2);
  expect((await state()).collection.credit.successful).toBe(0);
  expect((await decorate('buy', 0, 'crownCat', 0)).status).toBe(400);
  expect((await decorate('place', 0, 'crownCat')).status).toBe(400);
  const startTime = Date.now();
  const clock = vi.spyOn(Date,'now');
  for (let id=41; id<=43; id++) {
    clock.mockReturnValue(startTime + (id-41)*86400000);
    await scheduled(id);
    expect((await confirm(id, other)).status).toBe(200);
    expect((await confirm(id, owner)).status).toBe(200);
  }
  await env.DB.prepare(`INSERT INTO reviews(match_id,reviewer_id,reviewee_id,score,hidden,created_at)
    VALUES(41,2,1,5,0,'2024-01-01'),(42,2,1,1,1,'2024-01-01'),(40,2,1,2,0,'2024-01-01')`).run();
  const farm = await state('rewards',0);
  expect(farm.collection.credit).toEqual({ successful: 3, partners: 1, rating: 5, ratings: 1 });
  expect(farm.decor.owned).toEqual(['crownCat']);
  expect((await decorate('place',1,'crownCat')).status).toBe(200);
  expect((await state()).decor.placed.path).toBe('crownCat');
  expect((await request('rewards',2)).status).toBe(409);
  await env.DB.prepare("INSERT INTO matches(id,activity_id,organizer_id,match_time) VALUES(44,1,1,'2099-01-01T12:00:00Z')").run();
  const list = await app.request('/matches', {}, bindings);
  expect(await list.json()).toMatchObject({ data: [expect.objectContaining({ host_credit: farm.collection.credit })] });
});

it('freezes unclaimed beans while a dispute is open and removes credit only on invalidation', async () => {
  await scheduled(51);
  await confirm(51,owner);
  await confirm(51,other);
  await env.DB.prepare('UPDATE users SET is_admin=1 WHERE id=3').run();
  const post = (url: string, token: string, body: object) => app.request(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  },bindings);
  const dispute = await post('/matches/51/disputes', other, { counterpart_id: 1, reason: '本團其實沒有見面，請協助查證' });
  expect(dispute.status).toBe(201);
  const { data } = await dispute.json() as { data: { id: number } };
  const before = await state();
  expect(before.collection).toMatchObject({ available: 0, held: 1, credit: { successful: 1 } });
  expect((await request('rewards',before.version)).status).toBe(409);
  const decision = await post('/admin/moderation/cases/' + data.id + '/actions', third, {
    action: 'resolve', version: 0, note: '確認整團無效，未實際見面', invalidate_match: true,
  });
  expect(decision.status).toBe(201);
  const after = await state();
  expect(after.version).toBe(before.version + 1);
  expect(after.collection).toMatchObject({ available: 0, credit: { successful: 0 } });
  expect((await request('rewards',after.version)).status).toBe(409);
  expect((await confirm(51,owner)).status).toBe(409);
});

async function financePost(path: string, token: string, data: object) {
  return app.request(path, { method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(data) },bindings);
}

async function disputeAndResolve(match: number, invalid: boolean) {
  await env.DB.prepare('UPDATE users SET is_admin=1 WHERE id=3').run();
  const opened = await financePost('/matches/'+match+'/disputes', other, {counterpart_id:1,reason:'請核對當日現場的出席紀錄'});
  expect(opened.status).toBe(201);
  const {data} = await opened.json<{data:{id:number}}>();
  const path='/admin/moderation/cases/'+data.id+'/actions';
  const decision={action:'resolve',version:0,note:'已核對當日出席情況',invalidate_match:invalid};
  expect((await financePost(path,third,decision)).status).toBe(201);
  expect((await financePost(path,third,decision)).status).toBe(409);
}

it('pays the same pair once across roles per Taipei day and unfreezes a dismissed dispute',async()=>{
  const now = Date.parse('2026-12-01T15:40:00Z');
  const clock = vi.spyOn(Date,'now').mockReturnValue(now);
  await scheduled(61);
  await confirm(61,owner); await confirm(61,other);
  await disputeAndResolve(61,false);
  expect((await state()).collection.available).toBe(580);
  await scheduled(62);
  await env.DB.batch([
    env.DB.prepare('UPDATE matches SET organizer_id=2 WHERE id=62'),
    env.DB.prepare('UPDATE match_participants SET user_id=1 WHERE match_id=62'),
  ]);
  await confirm(62,other); await confirm(62,owner);
  expect((await state()).collection).toMatchObject({available:580,today:1});
  clock.mockReturnValue(now+21*60000);
  await scheduled(63);
  await confirm(63,other); await confirm(63,owner);
  expect((await state()).collection).toMatchObject({available:1080,today:1});
});

it('holds rapid completions for an independent review, caps three rewards and still completes the fourth match',async()=>{
  const real = Date.now();
  const clock = vi.spyOn(Date,'now');
  for (let i=0;i<4;i++) {
    const id=70+i, uid=i+4;
    const user = await env.DB.prepare("INSERT INTO users(id,social_id,social_provider,name,email) VALUES(?,?,'mock','會員','guest@example.test') RETURNING *")
      .bind(uid,String(uid)).first<User>();
    clock.mockReturnValue(real);
    const guest=await login(bindings.JWT_SECRET,user!);
    clock.mockReturnValue(Date.parse(i===3?'2026-12-01T02:20:00Z':'2026-12-01T02:00:00Z'));
    await scheduled(id);
    await env.DB.prepare('UPDATE match_participants SET user_id=? WHERE match_id=?').bind(uid,id).run();
    await confirm(id,owner);
    expect((await confirm(id,guest)).status).toBe(200);
  }
  const before=await state();
  expect(before.collection).toMatchObject({today:3,held:1,available:1130});
  expect(await env.DB.prepare("SELECT count(*) AS n FROM security_events WHERE kind='rapid'").first('n')).toBe(1);
  const id=await env.DB.prepare('SELECT id FROM moderation_cases WHERE automated=1').first('id');
  const path='/admin/moderation/cases/'+id+'/actions';
  await env.DB.prepare('UPDATE users SET is_admin=1 WHERE id IN (1,3)').run();
  const decision={action:'resolve',version:0,note:'當事人已證實出席'};
  expect((await financePost(path,owner,decision)).status).not.toBe(201);
  expect((await financePost(path,third,decision)).status).toBe(201);
  expect((await state()).collection).toMatchObject({held:0,available:1680,credit:{successful:4}});
});

it('reverses paid beans exactly once, carries spent beans forward and protects the personal ledger',async()=>{
  await scheduled(81);
  await confirm(81,owner); await confirm(81,other);
  expect((await state('rewards',0)).beans).toBe(580);
  expect((await state('upgrade',1)).beans).toBe(550);
  await disputeAndResolve(81,true);
  const after=await state();
  expect(after).toMatchObject({beans:0,debt:30,collection:{available:0}});
  const daily=await state('checkin',after.version);
  expect(daily).toMatchObject({beans:0,debt:20});
  const history=async (token:string) => (await app.request('/farm/ledger?limit=10',{
    headers:{Authorization:'Bearer '+token}},bindings)).json<{data:{delta:number;reason:string}[]}>();
  expect((await history(owner)).data.map(x=>x.delta)).toEqual([10,-580,-30,580]);
  expect((await history(other)).data).toEqual([]);
  expect((await app.request('/farm/ledger',{},bindings)).status).toBe(401);
});

it('does not claw back unrelated paid rewards when the invalidated match was never claimed',async()=>{
  await complete(89,1,3);
  expect((await state('rewards',0)).beans).toBe(230);
  await scheduled(82);
  await confirm(82,owner); await confirm(82,other);
  await disputeAndResolve(82,true);
  expect(await state()).toMatchObject({beans:230,debt:0,collection:{available:0}});
});

it('reverses a weekly match bonus when its qualifying match is invalidated and permits a replacement',async()=>{
  const monday = Date.parse('2026-12-14T00:00:00+08:00');
  vi.spyOn(Date,'now').mockReturnValue(monday + 1000);
  await complete(87,1,2,null,new Date(monday).toISOString());
  expect((await claimEvent(0,monday)).status).toBe(200);
  expect((await state()).beans).toBe(80);
  await disputeAndResolve(87,true);
  const after=await state();
  expect(after.beans).toBe(0);
  expect(after.event.challenges[2].claimed).toBe(false);
  await complete(88,1,2,null,new Date(monday).toISOString());
  expect((await claimEvent(after.version,monday)).status).toBe(200);
  expect((await state()).beans).toBe(80);
});

it('migrates existing paid counters with an opening balance without paying the same match twice',async()=>{
  await reset();
  const sql=[schema,promotions,meetings,lifecycle,region,publication,moderation,farms].join('\n').replace(/^--.*$/gm,'')
    .split(';').map(s=>s.trim()).filter(Boolean);
  await env.DB.batch(sql.map(s=>env.DB.prepare(s)));
  await installAuth(env.DB);
  for(const script of [collectionSchema,treeSchema,eventSchema,decorSchema,verifiedSchema]) {
    await env.DB.batch(script.trim().split(/;\r?\n\r?\n/).map(s=>env.DB.prepare(s)));
  }
  const first=await env.DB.prepare("INSERT INTO users(id,social_id,social_provider,name,email) VALUES(1,'123','mock','農場','old@example.test') RETURNING *").first<User>();
  owner=await login(bindings.JWT_SECRET,first!);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO farm_encounters(match_id,host_id,guest_id,met_at,verified) VALUES(11,1,2,1234,1),(12,1,2,1235,1)"),
    env.DB.prepare(`INSERT INTO user_farms(user_id,beans,production_units,settled_at,reward_counts)
      VALUES(1,580,0,1,'{"host":1,"firstHost":1,"friend":1,"verifiedHost":1}')`),
  ]);
  await env.DB.batch(limits.trim().split(/;\r?\n\r?\n/).map(s=>env.DB.prepare(s)));
  expect((await state()).collection.available).toBe(500);
  expect((await state('rewards',0)).beans).toBe(1080);
  expect((await state()).collection.available).toBe(0);
  expect((await env.DB.prepare('SELECT reason,delta FROM bean_ledger ORDER BY id').all()).results).toEqual([
    {reason:'opening',delta:580},{reason:'rewards',delta:500}]);
});

it('unlocks each exclusive gift once, including when claiming several milestones together', async () => {
  expect([0,1,4,5,10,20,50,100].map(hostRank)).toEqual([
    '尚無有效開團','新手主揪','新手主揪','銅牌主揪','銀牌主揪','金牌主揪','咖啡達人','傳奇主揪',
  ]);
  await env.DB.prepare(`WITH RECURSIVE ids(id) AS (SELECT 101 UNION ALL SELECT id+1 FROM ids WHERE id<150)
    INSERT INTO farm_encounters(match_id,host_id,guest_id,met_at,brand,verified)
    SELECT id,1,2,1704103200000,'7-11',1 FROM ids`).run();
  const farm = await state('rewards',0);
  expect(farm.beans).toBe(50*500 + 30 + 50);
  expect(farm.decor.owned).toEqual(['crownCat','chalet','royalMill','royalCart']);
  await scheduled(151);
  await confirm(151,other);
  await confirm(151,owner);
  const next = await state('rewards',1);
  expect(next.decor.owned).toEqual(farm.decor.owned);
  expect(next.beans).toBe(farm.beans + 500);
});
