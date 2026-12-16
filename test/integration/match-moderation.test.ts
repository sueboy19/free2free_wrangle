import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/index';
import { installAuth, login } from './installAuth';
import type { User } from '../../src/types';
import baseSchema from '../../migrations/0001_initial.sql?raw';
import promotionSchema from '../../migrations/0005_add_promotion_fields.sql?raw';
import meetingSchema from '../../migrations/0006_match_meeting_details_and_unique_participants.sql?raw';
import lifecycleSchema from '../../migrations/0007_promotion_lifecycle.sql?raw';
import regionSchema from '../../migrations/0008_match_meeting_region.sql?raw';
import publicationSchema from '../../migrations/0012_activity_publication.sql?raw';
import moderationSchema from '../../migrations/0013_match_moderation.sql?raw';
import { installFarm } from './installFarm';

const secret = 'isolated-moderation-test-jwt-secret';
const bindings = { ...env, JWT_SECRET: secret };
const tokens: Record<number, string> = {};

function request(path: string, viewer?: number, method = 'GET', body?: object) {
  const headers = new Headers();
  if (viewer) headers.set('Authorization', 'Bearer ' + tokens[viewer]);
  if (body) headers.set('Content-Type', 'application/json');
  return app.request(path, { method, headers, body: body && JSON.stringify(body) }, bindings);
}

async function applySql(sql: string) {
  await env.DB.batch(sql.replace(/^--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean)
    .map((statement) => env.DB.prepare(statement)));
}

describe('Match moderation', () => {
  beforeEach(async () => {
    await reset();
    for (const schema of [baseSchema, promotionSchema, meetingSchema, lifecycleSchema, regionSchema, publicationSchema]) {
      await applySql(schema);
    }
    await applySql(`
      INSERT INTO users (id, name, social_id, social_provider, email, is_admin) VALUES
        (1, '主揪', 'host', 'google', 'host@example.test', 0),
        (2, '團員', 'guest', 'google', 'guest@example.test', 0),
        (3, '管理員', 'admin', 'google', 'admin@example.test', 1),
        (4, '其他人', 'other', 'google', 'other@example.test', 0),
        (5, '待審核', 'pending', 'google', 'pending@example.test', 0),
        (6, '第二位團員', 'guest2', 'google', 'guest2@example.test', 0);
      INSERT INTO locations (id, name, address, latitude, longitude) VALUES (1, '測試', '測試', 0, 0);
      INSERT INTO activities (id, title, target_count, location_id, created_by) VALUES (1, '測試揪團', 3, 1, 1);
      INSERT INTO matches (id, activity_id, organizer_id, match_time, status) VALUES
        (1, 1, 1, '2020-01-01T12:00:00.000Z', 'completed'),
        (2, 1, 1, '2020-01-01T12:00:00.000Z', 'cancelled');
      INSERT INTO match_participants (match_id, user_id, status, joined_at) VALUES
        (1, 2, 'approved', datetime('now')), (1, 6, 'approved', datetime('now')),
        (2, 2, 'approved', datetime('now')), (2, 5, 'pending', datetime('now'));
      INSERT INTO reviews (id, match_id, reviewer_id, reviewee_id, score, comment, created_at) VALUES
        (1, 1, 1, 2, 2, '需要審查的原始評價', datetime('now')),
        (2, 1, 2, 1, 5, '反向評價仍公開', datetime('now')),
        (3, 1, 1, 6, 4, '其他團員評價', datetime('now'));
    `);
    // Existing reviews remain visible after migration.
    await applySql(moderationSchema);
    await installFarm(env.DB);
    await installAuth(env.DB);
    for (const user of (await env.DB.prepare('SELECT * FROM users').all<User>()).results) {
      tokens[user.id] = await login(secret, user);
    }
  });

  it('keeps a report private and applies one concurrent decision with history and separate notices for both parties', async () => {
    const reason = '只有管理員可見的具體說明';
    const report = (viewer?: number) => request('/reviews/1/report', viewer, 'POST', { reason });
    const publicReviews = ['/reviews', '/reviews?reviewer_id=1', '/matches/1/reviews'];
    const caseList = '/admin/moderation/cases';
    expect((await report()).status).toBe(401);
    expect((await report(1)).status).toBe(404);
    expect((await report(4)).status).toBe(404);
    expect((await request('/reviews/1/report', 2, 'POST', { reason: ' ' })).status).toBe(400);
    const submitted = await Promise.all([report(2), report(2)]);
    expect(submitted.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { data: { id } } = await submitted.find((response) => response.ok)!.json<{ data: { id: number } }>();
    const casePath = `${caseList}/${id}`;
    expect((await request(caseList)).status).toBe(401);
    expect((await request(caseList, 2)).status).toBe(403);
    expect((await request(casePath, 1)).status).toBe(403);
    expect(await (await request(caseList, 3)).json()).toMatchObject({ data: [{ id, kind: 'review', status: 'open' }] });
    for (const path of publicReviews) expect(await (await request(path)).text()).toContain('需要審查的原始評價');
    expect(await (await request('/notifications', 1)).json()).toMatchObject({ data: [] });
    expect(await (await request(casePath, 3)).json()).toMatchObject({ data: {
      reason, match_id: 1, reporter_name: '團員', counterpart_name: '主揪', reporter_participation: 'approved',
      version: 0, reviews: [{ id: 1, hidden: 0, score: 2, comment: '需要審查的原始評價' }], history: [],
    } });

    const decision = (viewer: number, action: string, version: number, note: string) =>
      request(casePath + '/actions', viewer, 'POST', { action, version, note });
    const hiddenNote = '已隱藏該筆評價';
    expect((await decision(2, 'hide', 0, hiddenNote)).status).toBe(403);
    expect((await decision(3, 'hide', 0, ' ')).status).toBe(400);
    expect((await request('/matches/1', 1, 'DELETE')).status).toBe(409);
    expect((await request('/reviews/1', 1, 'DELETE')).status).toBe(409);
    const actions = await Promise.all([decision(3, 'hide', 0, hiddenNote), decision(3, 'hide', 0, hiddenNote)]);
    expect(actions.map(({ status }) => status).sort()).toEqual([201, 409]);
    for (const path of publicReviews) expect(await (await request(path)).text()).not.toContain('需要審查的原始評價');
    expect(await (await request('/matches/1/reviews')).text()).toContain('反向評價仍公開');
    for (const [viewer, direction] of [[1, 'sent'], [2, 'received']] as const) {
      const { data } = await (await request('/matches/1', viewer)).json<{ data: { review_partners: Record<string, unknown>[] } }>();
      expect(data.review_partners).toEqual(expect.arrayContaining([expect.objectContaining({ [direction]: { id: 1, hidden: true } })]));
    }
    expect((await request('/reviews/1/like', 2, 'POST', { is_like: true })).status).toBe(404);
    expect((await request('/reviews', 1, 'POST', { match_id: 1, reviewee_id: 2, score: 5 })).status).toBe(409);
    expect(await (await request(casePath, 3)).json()).toMatchObject({ data: {
      version: 1, status: 'resolved', reviews: [{ id: 1, hidden: 1, comment: '需要審查的原始評價' }],
      history: [{ action: 'hide', note: hiddenNote, admin_name: '管理員', created_at: expect.any(String) }],
    } });

    const getInbox = async (viewer: number) => (await request('/notifications', viewer)).json<{ data: { id: number; is_read: number }[] }>();
    expect((await request('/notifications')).status).toBe(401);
    const hostInbox = await getInbox(1);
    expect(hostInbox).toMatchObject({ data: [{ action: 'hide', note: hiddenNote, is_read: 0 }] });
    expect(await getInbox(2)).toEqual(hostInbox);
    expect(JSON.stringify(hostInbox)).not.toContain(reason);
    expect(await getInbox(4)).toMatchObject({ data: [] });
    const readPath = `/notifications/${hostInbox.data[0].id}/read`;
    expect((await request(readPath, 4, 'PUT')).status).toBe(404);
    expect((await request(readPath, 1, 'PUT')).status).toBe(200);
    expect((await request(readPath, 1, 'PUT')).status).toBe(200);
    expect((await getInbox(1)).data[0].is_read).toBe(1);
    expect((await getInbox(2)).data[0].is_read).toBe(0);

    expect((await decision(3, 'restore', 0, '過時操作')).status).toBe(409);
    expect((await decision(3, 'restore', 1, '重新審查後恢復')).status).toBe(201);
    for (const path of publicReviews) expect(await (await request(path)).text()).toContain('需要審查的原始評價');
    expect(await (await request(casePath, 3)).json()).toMatchObject({ data: { version: 2,
      history: [{ action: 'restore', admin_name: '管理員' }, { action: 'hide', admin_name: '管理員' }],
    } });
    expect(await getInbox(1)).toMatchObject({ data: [{ action: 'restore', is_read: 0 }, { action: 'hide', is_read: 1 }] });
    expect(await getInbox(2)).toMatchObject({ data: [{ action: 'restore', is_read: 0 }, { action: 'hide', is_read: 0 }] });
    const followUp = await request('/reviews/1/report', 2, 'POST', { reason: '補充新事證' });
    expect(followUp.status).toBe(201);
    const { data: { id: followUpId } } = await followUp.json<{ data: { id: number } }>();
    expect((await request(`${caseList}/${followUpId}/actions`, 3, 'POST', {
      action: 'keep', version: 0, note: '已查閱新事證，保留評價',
    })).status).toBe(201);
    expect(await (await request('/matches/1/reviews')).text()).toContain('需要審查的原始評價');
  });

  it('restricts disputes to the host and approved guests and lets the admin resolve a case without a review', async () => {
    const path = '/matches/2/disputes';
    const reason = '揪團取消的爭議';
    const submit = (viewer: number, counterpart_id: number, input = reason) => request(path, viewer, 'POST', { counterpart_id, reason: input });
    expect((await submit(5, 1)).status).toBe(403);
    expect((await submit(1, 5)).status).toBe(403);
    expect((await submit(1, 1)).status).toBe(400);
    expect((await submit(2, 1, '字'.repeat(1001))).status).toBe(400);
    expect(await (await request('/matches/2', 1)).json()).toMatchObject({ data: { dispute_partners: [{ id: 2, name: '團員' }] } });
    expect(await (await request('/matches/2', 5)).json()).toMatchObject({ data: { dispute_partners: [] } });
    const response = await submit(2, 1);
    expect(response.status).toBe(201);
    const { data: { id } } = await response.json<{ data: { id: number } }>();
    expect((await submit(1, 2)).status).toBe(409);
    const actionPath = `/admin/moderation/cases/${id}/actions`;
    expect((await request(actionPath, 3, 'POST', { action: 'hide', version: 0, note: '無關的評價', review_id: 1 })).status).toBe(409);
    expect((await request(actionPath, 3, 'POST', { action: 'resolve', version: 0, note: '已核對取消紀錄' })).status).toBe(201);
    expect(await (await request(`/admin/moderation/cases/${id}`, 3)).json()).toMatchObject({ data: {
      status: 'resolved', reason, reviews: [], history: [{ action: 'resolve', note: '已核對取消紀錄' }],
    } });
    for (const viewer of [1, 2]) expect(await (await request('/notifications', viewer)).json()).toMatchObject({
      data: [{ action: 'resolve', kind: 'dispute', note: '已核對取消紀錄', match_id: 2 }],
    });
    expect((await submit(1, 2, '有新事證')).status).toBe(201);
  });

  it('can moderate only reviews between the parties to a dispute without closing that dispute', async () => {
    const report = await request('/reviews/2/report', 1, 'POST', { reason: '同一筆評價的檢舉' });
    expect(report.status).toBe(201);
    const { data: reviewCase } = await report.json<{ data: { id: number } }>();
    const submitted = await request('/matches/1/disputes', 1, 'POST', { counterpart_id: 2, reason: '請查核雙方的評價' });
    expect(submitted.status).toBe(201);
    const { data: { id } } = await submitted.json<{ data: { id: number } }>();
    const base = `/admin/moderation/cases/${id}`;
    const change = (action: 'hide' | 'restore', version: number, review_id: number) =>
      request(base + '/actions', 3, 'POST', { action, version, review_id, note: '評價內容審查' });
    expect((await change('hide', 0, 3)).status).toBe(409);
    expect((await change('hide', 0, 2)).status).toBe(201);
    expect(await (await request(base, 3)).json()).toMatchObject({ data: { status: 'open', version: 1,
      reviews: [{ id: 1, hidden: 0 }, { id: 2, hidden: 1 }], history: [{ action: 'hide', review_id: 2 }],
    } });
    expect((await request(`/admin/moderation/cases/${reviewCase.id}/actions`, 3, 'POST', {
      action: 'resolve', version: 0, note: '維持同一筆評價的隱藏狀態',
    })).status).toBe(201);
    expect(await (await request('/matches/1/reviews')).text()).not.toContain('反向評價仍公開');
    expect((await change('restore', 1, 2)).status).toBe(201);
  });
});
