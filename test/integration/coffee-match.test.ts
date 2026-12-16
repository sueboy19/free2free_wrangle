import { env } from 'cloudflare:workers';
import { reset } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/index';
import { installAuth, login } from './installAuth';
import type { User } from '../../src/types';
import baseSchema from '../../migrations/0001_initial.sql?raw';
import promotionSchema from '../../migrations/0005_add_promotion_fields.sql?raw';
import meetingSchema from '../../migrations/0006_match_meeting_details_and_unique_participants.sql?raw';
import lifecycleSchema from '../../migrations/0007_promotion_lifecycle.sql?raw';
import regionSchema from '../../migrations/0008_match_meeting_region.sql?raw';
import catalogSchema from '../../migrations/0009_meeting_store_catalog.sql?raw';
import beverageCatalogSchema from '../../migrations/0010_beverage_store_catalog.sql?raw';
import teaChainCatalogSchema from '../../migrations/0011_50lan_coco_store_catalog.sql?raw';
import publicationSchema from '../../migrations/0012_activity_publication.sql?raw';
import moderationSchema from '../../migrations/0013_match_moderation.sql?raw';
import { installFarm } from './installFarm';

const secret = 'local-integration-test-secret-32-characters';
const bindings = { ...env, JWT_SECRET: secret };
const matchTime = '2099-05-08T20:30:00+08:00';
const taipeiRegion = { meeting_city: '臺北市', meeting_district: '中正區' };
let organizer: string;
let applicant: string;

async function applySql(sql: string) {
  const statements = sql.replace(/^--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean);
  await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
}

async function addApplicant(id: number) {
  const user = await env.DB.prepare(
    "INSERT INTO users (id, social_id, social_provider, name, email) VALUES (?, ?, 'facebook', ?, ?) RETURNING *",
  ).bind(id, 'applicant-' + id, '測試參加者 ' + id, `test-${id}@example.test`).first<User>();
  return login(secret, user!);
}

function request(path: string, token?: string, method = 'GET', body?: object) {
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  return app.request(path, { method, headers, body: body && JSON.stringify(body) }, bindings);
}

function catalogUrl(query: Record<string, string> = {}) {
  return '/meeting-store-catalog?' + new URLSearchParams({
    brand: '7-11', ...taipeiRegion, ...query,
  });
}

describe('Coffee match workflow', () => {
  beforeEach(async () => {
    await reset();
    await applySql(baseSchema);
    await applySql(promotionSchema);
    await applySql(`
      INSERT INTO users (id, social_id, social_provider, name, email, is_admin)
      VALUES (1, 'a', 'facebook', '主辦人', 'a@example.test', 1),
             (2, 'b', 'facebook', '申請者', 'b@example.test', 0);
      INSERT INTO locations (id, name, address, latitude, longitude)
      VALUES (1, '通用門市', '全台門市', 0, 0);
      INSERT INTO activities (id, title, target_count, location_id, created_by, store_brand, metadata)
      VALUES (1, '咖啡買一送一', 2, 1, 1, '7-11', '{"external_id":501}'),
             (9, '重複的舊優惠', 2, 1, 1, '7-11', '{"external_id":501}');
      INSERT INTO matches (id, activity_id, organizer_id, match_time)
      VALUES (1, 1, 1, '2099-05-08T20:30'), (2, 1, 1, '2099-05-08T12:30:00Z');
      INSERT INTO match_participants (match_id, user_id, status, joined_at)
      VALUES (1, 2, 'approved', '2026-01-01'), (1, 2, 'pending', '2026-01-02');
    `);
    await applySql(meetingSchema);
    await applySql(lifecycleSchema);
    await applySql(regionSchema);
    await applySql(catalogSchema);
    await applySql(beverageCatalogSchema);
    await applySql(teaChainCatalogSchema);
    await applySql(publicationSchema);
    await applySql(moderationSchema);
    await installFarm(env.DB);

    await installAuth(env.DB);
    const [host, guest] = (await env.DB.prepare('SELECT * FROM users ORDER BY id').all<User>()).results;
    organizer = await login(secret, host);
    applicant = await login(secret, guest);
  });

  it('protects admin alerts, records actions without request bodies and tracks read state', async () => {
    expect((await request('/admin/security',applicant)).status).toBe(403);
    await request('/admin/activities/1/publication',organizer,'PUT',{published:false,note:'never-log-this'});
    await request('/auth/exchange-code',undefined,'POST',{code:'never-log-this'});
    const restricted = { ...bindings, EDGE_LIMIT: {limit:async()=>({success:false})} };
    expect((await app.request('/',{},restricted)).status).toBe(429);
    const list = async () => (await request('/admin/security',organizer)).json<{data:{id:number;unread:number;kind:string}[]}>();
    const first = await list();
    expect(first.data.map(e=>e.kind)).toEqual(expect.arrayContaining(['admin_login','denied','admin_action','auth_error','rate']));
    expect(JSON.stringify(first)).not.toContain('never-log-this');
    expect(first.data[0].unread).toBe(1);
    await request('/admin/security/read',organizer,'POST',{id:first.data[0].id});
    expect((await list()).data[0].unread).toBe(0);
    await env.DB.prepare('UPDATE users SET is_admin=1 WHERE id=2').run();
    const other = await (await request('/admin/security',applicant)).json<{data:{unread:number}[]}>();
    expect(other.data[0].unread).toBe(1);
  });

  it('bounds activities, reviews and account history and paginates stable timestamps', async () => {
    await applySql(`INSERT INTO activities(title,target_count,location_id,created_by) VALUES('追加活動',2,1,1);
      INSERT INTO reviews(match_id,reviewer_id,reviewee_id,score,created_at)
      VALUES(1,1,2,4,'2024-01-01'),(1,2,1,5,'2024-01-01')`);
    for (const url of ['/reviews','/matches/1/reviews','/activities','/admin/activities','/user/matches?status=all']) {
      const base = url+(url.includes('?')?'&':'?');
      for (const limit of ['0','101','-2','1.5']) expect((await request(base+'limit='+limit,organizer)).status).toBe(400);
      expect((await request(base+'cursor=bad',organizer)).status).toBe(400);
      type Result = {data:{id:number}[]; next_cursor?:string};
      const a = await (await request(base+'limit=1',organizer)).json<Result>();
      expect(a.data, url).toHaveLength(1);
      expect(a.next_cursor,url).toBeTruthy();
      const b = await (await request(base+'limit=1&cursor='+encodeURIComponent(a.next_cursor!),organizer)).json<Result>();
      expect(b.data, url).toHaveLength(1);
      expect(b.data[0].id).not.toBe(a.data[0].id);
    }
    expect((await request('/user/matches?status=all&limit=1',applicant)).status).toBe(200);
    expect((await request('/promotions?limit=200')).status).toBe(400);
  });

  it('summarizes every match while returning only one page and keeps pending confirmations active',async()=>{
    await applySql(`UPDATE matches SET status='cancelled' WHERE id=2;
      UPDATE matches SET host_confirmed_at=1234,status='completed' WHERE id=1;
      WITH RECURSIVE ids(n) AS (SELECT 10 UNION ALL SELECT n+1 FROM ids WHERE n<120)
      INSERT INTO matches(id,activity_id,organizer_id,match_time,status)
      SELECT n,1,1,'2026-01-01T00:00:00Z','completed' FROM ids`);
    const url='/user/matches?status=all&view=';
    const profile=await (await request(url+'profile&limit=5',organizer)).json<{data:unknown[];summary:unknown}>();
    expect(profile.data).toHaveLength(5);
    expect(profile.summary).toMatchObject({hosted:113,completed:112,history:113});
    const history=await (await request(url+'history',organizer)).json<{data:unknown[];next_cursor:string}>();
    expect(history.data).toHaveLength(100);
    const next=await (await request(url+'history&cursor='+encodeURIComponent(history.next_cursor),organizer)).json<{data:unknown[]}>();
    expect(next.data).toHaveLength(13);
    expect(await (await request(url+'active',applicant)).json()).toMatchObject({data:[{id:1}],summary:{history:0}});
    expect(await (await request(url+'history',applicant)).json()).toMatchObject({data:[]});
  });

  it('alerts administrators when ten admin writes happen within one minute',async()=>{
    for(let i=0;i<10;i++) await request('/admin/activities/1/publication',organizer,'PUT',{published:i%2===1});
    const report=await (await request('/admin/security',organizer)).json<{data:{kind:string}[]}>();
    expect(report.data.filter(r=>r.kind==='admin_burst')).toHaveLength(1);
  });

  it('lets the host and each approved guest review each other once after completion', async () => {
    const otherGuest = await addApplicant(61);
    const pending = await addApplicant(62);
    const rejected = await addApplicant(63);
    const withdrawn = await addApplicant(64);
    const outsider = await addApplicant(65);
    const match = await env.DB.prepare(
      "INSERT INTO matches (activity_id, organizer_id, match_time) VALUES (1, 1, '2020-01-01T12:00:00.000Z') RETURNING id",
    ).first<{ id: number }>();
    const id = match!.id;
    await env.DB.prepare(
      `INSERT INTO match_participants (match_id, user_id, status, joined_at)
       VALUES (?1, 2, 'approved', datetime('now')), (?1, 61, 'approved', datetime('now')),
              (?1, 62, 'pending', datetime('now')), (?1, 63, 'rejected', datetime('now')),
              (?1, 64, 'withdrawn', datetime('now'))`,
    ).bind(id).run();
    const detail = async (token?: string) => (await request(`/matches/${id}`, token)).json();
    const changeStatus = (token: string, status: string) => request(`/matches/${id}/status`, token, 'PUT', { status });
    const submit = (token: string | undefined, target: number, score: number | string = 5, comment?: unknown) =>
      request('/reviews', token, 'POST', { match_id: id, reviewee_id: target, score, comment });
    const history = async (token: string, count: number) => {
      expect(await (await request('/user/matches?status=all', token)).json()).toMatchObject({ data: expect.arrayContaining([
        expect.objectContaining({ id, pending_review_count: count }),
      ]) });
    };

    expect(await detail(organizer)).toMatchObject({ data: { review_partners: [] } });
    expect((await submit(applicant, 1)).status).toBe(409);
    expect((await changeStatus(applicant, 'completed')).status).toBe(403);
    expect((await changeStatus(organizer, 'completed')).status).toBe(200);
    expect(await detail(organizer)).toMatchObject({ data: { status: 'open', review_partners: [] } });
    expect((await request(`/matches/${id}/confirm`, applicant, 'POST')).status).toBe(200);
    await history(organizer, 1);
    expect((await submit(otherGuest, 1)).status).toBe(400);
    expect((await request(`/matches/${id}/confirm`, otherGuest, 'POST')).status).toBe(200);
    expect((await changeStatus(organizer, 'open')).status).toBe(409);
    expect((await changeStatus(organizer, 'completed')).status).toBe(200);
    await history(organizer, 2);
    await history(applicant, 1);
    await history(pending, 0);

    for (const token of [pending, rejected, withdrawn, outsider]) {
      expect(await detail(token)).toMatchObject({ data: { review_partners: [] } });
      expect((await submit(token, 1)).status).toBe(403);
    }
    for (const target of [1, 62, 63, 64, 65]) expect((await submit(organizer, target)).status).toBe(400);
    expect((await submit(undefined, 1)).status).toBe(401);
    expect((await submit(applicant, 61)).status).toBe(400);
    expect((await submit(applicant, 1, 3.5)).status).toBe(400);
    expect((await submit(applicant, 1, '5')).status).toBe(400);
    expect((await submit(applicant, 1, 5, '字'.repeat(501))).status).toBe(400);
    expect((await submit(applicant, 1, 5, { text: '留言' })).status).toBe(400);

    const hostReviews = await Promise.all([submit(organizer, 2), submit(organizer, 2)]);
    expect(hostReviews.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await detail(applicant)).toMatchObject({ data: { review_partners: [
      { id: 1, sent: null, received: { id: expect.any(Number), hidden: false, score: 5, comment: null } },
    ] } });
    expect((await submit(applicant, 1, 4, '  很準時  ')).status).toBe(200);
    expect((await submit(otherGuest, 1, 3)).status).toBe(200);
    expect(await detail(organizer)).toMatchObject({ data: { review_partners: expect.arrayContaining([
      { id: 2, name: '申請者', sent: { id: expect.any(Number), hidden: false, score: 5, comment: null }, received: { id: expect.any(Number), hidden: false, score: 4, comment: '很準時' } },
      { id: 61, name: '測試參加者 61', sent: null, received: { id: expect.any(Number), hidden: false, score: 3, comment: null } },
    ]) } });
    expect(await detail()).toMatchObject({ data: { review_partners: [] } });
    await history(applicant, 0);
    await history(organizer, 1);
    expect((await submit(organizer, 61, 4)).status).toBe(200);
    await history(organizer, 0);
  });

  it('normalizes legacy Taipei and UTC timestamps and preserves approved duplicate applications', async () => {
    const matches = await env.DB.prepare('SELECT match_time FROM matches WHERE id IN (1, 2) ORDER BY id').all();
    expect(matches.results.map((row) => row.match_time)).toEqual([
      '2099-05-08T12:30:00.000Z', '2099-05-08T12:30:00.000Z',
    ]);
    const applications = await env.DB.prepare('SELECT status FROM match_participants WHERE match_id = 1').all();
    expect(applications.results).toEqual([{ status: 'approved' }]);
  });

  it('identifies fixed meeting regions from existing addresses for admins only', async () => {
    await applySql(`
      INSERT INTO locations (id, name, address, latitude, longitude)
      VALUES (2, '臺北車站', '１０００４１ 台北市 中正區北平西路3號', 25.04, 121.51),
             (3, '基隆海洋廣場', '200基隆市中正區忠一路', 25.13, 121.74),
             (4, '市區集合點', '新北市民生路1號', 25.02, 121.46),
             (5, '舊集合點', '中正區北平西路3號', 25.04, 121.51);
    `);
    expect((await request('/admin/locations')).status).toBe(401);
    expect((await request('/admin/locations', applicant)).status).toBe(403);
    const response = await request('/admin/locations', organizer);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      total: 5,
      data: [
        { id: 5, city: null, district: null },
        { id: 4, city: '新北市', district: null },
        { id: 3, city: '基隆市', district: '中正區' },
        { id: 2, city: '臺北市', district: '中正區', name: '臺北車站', address: '１０００４１ 台北市 中正區北平西路3號' },
        { id: 1, city: null, district: null },
      ],
    });
    expect(await (await request('/locations/2')).json()).toEqual({
      data: { id: 2, name: '臺北車站', address: '１０００４１ 台北市 中正區北平西路3號', latitude: 25.04, longitude: 121.51 },
    });
  });

  it('updates an unmarked location in place and preserves its linked activities', async () => {
    const path = '/admin/locations/1';
    const changes = { address: '北平西路3號', city: '台北市', district: '中正區' };
    expect((await request(path, undefined, 'PUT', changes)).status).toBe(401);
    expect((await request(path, applicant, 'PUT', changes)).status).toBe(403);
    expect((await request('/admin/locations/99', organizer, 'PUT', changes)).status).toBe(404);

    for (const invalid of [
      { ...changes, district: '板橋區' },
      { ...changes, district: undefined },
      { ...changes, address: '  ' },
      { ...changes, address: '臺北市中正區' },
      { ...changes, address: '臺中市東區台灣大道1號' },
      { ...changes, address: '大安區信義路1號' },
      { ...changes, id: 99 },
    ]) {
      expect((await request(path, organizer, 'PUT', invalid)).status).toBe(400);
    }
    expect(await (await request('/locations/1')).json()).toMatchObject({ data: { address: '全台門市' } });

    const taggedLocation = {
      id: 1, name: '通用門市', address: '臺北市中正區北平西路3號', latitude: 0, longitude: 0,
      city: '臺北市', district: '中正區',
    };
    const updated = await request(path, organizer, 'PUT', changes);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ data: taggedLocation });
    expect(await (await request(path, organizer, 'PUT', changes)).json()).toEqual({ data: taggedLocation });
    expect(await (await request('/admin/locations', organizer)).json()).toEqual({ total: 1, data: [taggedLocation] });
    expect(await (await request('/activities/1')).json()).toMatchObject({
      data: { location_id: 1, location_address: taggedLocation.address },
    });

    const fullAddress = '１０００４１ 台北市 中正區北平西路4號';
    expect(await (await request(path, organizer, 'PUT', { ...changes, address: fullAddress })).json()).toMatchObject({
      data: { id: 1, address: fullAddress, city: '臺北市', district: '中正區' },
    });
    expect(await (await request(path, organizer, 'PUT', { name: '車站集合點' })).json()).toMatchObject({
      data: { id: 1, name: '車站集合點', address: fullAddress },
    });
  });

  it('rejects nonexistent activities, invalid calendar dates, past times and missing coffee meeting details', async () => {
    for (const [body, status] of [
      [{ activity_id: 99, match_time: matchTime }, 404],
      [{ activity_id: 1, match_time: '2099-02-30T20:30:00+08:00' }, 400],
      [{ activity_id: 1, match_time: '2020-01-01T00:00:00Z' }, 400],
      [{ activity_id: 1, match_time: matchTime, ...taipeiRegion }, 400],
      [{ activity_id: 1, match_time: matchTime, meeting_name: '門市', meeting_address: '地址' }, 400],
      [{ activity_id: 1, match_time: matchTime, meeting_city: '臺北市', meeting_district: '板橋區', meeting_name: '門市', meeting_address: '地址' }, 400],
    ] as const) {
      expect((await request('/matches', organizer, 'POST', body)).status).toBe(status);
    }
  });

  it('keeps one application, protects participant data and shows the meeting to approved applicants', async () => {
    const created = await request('/matches', organizer, 'POST', {
      activity_id: 1, match_time: matchTime, ...taipeiRegion, meeting_city: ' 台北市 ',
      meeting_name: '台北測試門市', meeting_address: '台北市測試路 1 號',
    });
    expect(created.status).toBe(200);
    const { data: match } = await created.json<{ data: { id: number; match_time: string } }>();
    expect(match.match_time).toBe('2099-05-08T12:30:00.000Z');
    expect(match).toMatchObject(taipeiRegion);
    const path = '/matches/' + match.id;

    const preview = await request(path);
    expect(preview.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await preview.json()).toMatchObject({ data: {
      ...taipeiRegion, match_time: match.match_time,
      activity: { title: '咖啡買一送一' }, meeting_name: null, meeting_address: null,
    } });
    expect((await request(path + '/join', undefined, 'POST')).status).toBe(401);

    const joins = await Promise.all([
      request(path + '/join', applicant, 'POST'), request(path + '/join', applicant, 'POST'),
    ]);
    expect(joins.map((response) => response.status).sort()).toEqual([200, 409]);
    const { data: application } = await joins.find((response) => response.ok)!.json<{ data: { id: number } }>();

    expect((await request(path + '/participants')).status).toBe(401);
    expect((await request(path + '/participants', applicant)).status).toBe(403);
    const roster = await (await request(path + '/participants', organizer)).json();
    expect(roster).toMatchObject({ data: [{ id: application.id, status: 'pending', user: { name: '申請者' } }] });
    expect(JSON.stringify(roster)).not.toContain('b@example.test');

    const queued = await request(path, applicant);
    expect(await queued.json()).toMatchObject({ data: {
      ...taipeiRegion, participation_status: 'pending', meeting_name: null, meeting_address: null,
    } });

    const reviewPath = path + '/participants/' + application.id;
    expect((await request(reviewPath, organizer, 'PUT', { status: 'approved' })).status).toBe(200);
    expect((await request(reviewPath, organizer, 'PUT', { status: 'rejected' })).status).toBe(409);
    const approved = await request(path, applicant);
    expect(await approved.json()).toMatchObject({ data: {
      ...taipeiRegion, participation_status: 'approved', meeting_name: '台北測試門市', meeting_address: '台北市測試路 1 號',
    } });
    expect(await (await request(path)).json()).toMatchObject({ data: { ...taipeiRegion, meeting_name: null, meeting_address: null } });
    expect(await (await request(path, organizer)).json()).toMatchObject({ data: { meeting_name: '台北測試門市', meeting_address: '台北市測試路 1 號' } });

    const available = () => request('/matches').then((response) => response.json<{ data: { id: number }[] }>());
    expect((await available()).data.some(({ id }) => id === match.id)).toBe(true);
    const cancel = (token?: string) => request(path + '/status', token, 'PUT', { status: 'cancelled' });
    expect((await cancel()).status).toBe(401);
    expect((await cancel(applicant)).status).toBe(403);
    expect(await (await cancel(organizer)).json()).toMatchObject({ data: { id: match.id, status: 'cancelled' } });
    expect((await cancel(organizer)).status).toBe(200);
    expect(await (await request(path)).json()).toMatchObject({ data: { id: match.id, status: 'cancelled' } });
    expect((await available()).data.some(({ id }) => id === match.id)).toBe(false);
    expect((await request(path + '/join', applicant, 'POST')).status).toBe(409);
    expect(await (await request(path + '/participants', organizer)).json()).toMatchObject({
      data: [{ id: application.id, status: 'approved' }],
    });
    const history = await request('/user/matches?status=all', applicant);
    expect(await history.json()).toMatchObject({ data: expect.arrayContaining([
      expect.objectContaining({ id: match.id, status: 'cancelled', participation_status: 'approved' }),
    ]) });
  });
  it('does not let a stale cancellation override a completed match', async () => {
    const path = '/matches/2/status';
    await env.DB.prepare("UPDATE matches SET match_time='2020-01-01T01:00:00Z' WHERE id=2").run();
    await env.DB.prepare("INSERT INTO match_participants(match_id,user_id,status,joined_at) VALUES(2,2,'approved',datetime('now'))").run();
    expect((await request('/matches/2/confirm', applicant, 'POST')).status).toBe(200);
    expect((await request(path, organizer, 'PUT', { status: 'completed' })).status).toBe(200);
    expect((await request(path, organizer, 'PUT', { status: 'cancelled' })).status).toBe(409);
    expect(await (await request('/matches/2')).json()).toMatchObject({ data: { status: 'completed' } });
  });

  it('atomically limits a buy-one-get-one match to one approved guest and rejects new applications while full', async () => {
    const other = await addApplicant(3);
    const late = await addApplicant(4);
    await env.DB.prepare("UPDATE activities SET title = '咖啡買一送一 12/15' WHERE id = 1").run();
    const response = await request('/matches', organizer, 'POST', {
      activity_id: 1, match_time: matchTime, ...taipeiRegion,
      meeting_name: '測試門市', meeting_address: '測試路 1 號',
    });
    expect(response.status).toBe(200);
    const { data: match } = await response.json<{ data: { id: number } }>();
    const path = '/matches/' + match.id;
    await env.DB.prepare("UPDATE activities SET title = '咖啡買10送10' WHERE id = 1").run();

    const applications = await Promise.all([applicant, other].map(async (token) => {
      const joined = await request(path + '/join', token, 'POST');
      expect(joined.status).toBe(200);
      return (await joined.json<{ data: { id: number } }>()).data;
    }));
    const approvals = await Promise.all(applications.map(({ id }) =>
      request(path + '/participants/' + id, organizer, 'PUT', { status: 'approved' }),
    ));
    expect(approvals.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await approvals.find(({ status }) => status === 409)!.json()).toMatchObject({ error: expect.stringContaining('已額滿') });
    expect(await (await request(path)).json()).toMatchObject({ data: {
      is_buy_one_get_one: true, is_full: true,
    } });
    expect(await (await request('/matches')).json()).toMatchObject({ data: expect.arrayContaining([
      expect.objectContaining({ id: match.id, is_full: true }),
    ]) });
    const fullJoin = await request(path + '/join', late, 'POST');
    expect(fullJoin.status).toBe(409);
    expect(await fullJoin.json()).toMatchObject({ error: '揪團已額滿' });
    const winner = approvals.findIndex(({ ok }) => ok);
    const roster = await (await request(path + '/participants', organizer)).json<{ data: { status: string }[] }>();
    expect(roster.data.map(({ status }) => status).sort()).toEqual(['approved', 'pending']);
    expect((await request(path + '/participants/' + applications[1 - winner].id, organizer, 'PUT', { status: 'rejected' })).status).toBe(200);
    const approvedApplicant = [applicant, other][winner];
    const applicationPath = path + '/participants/' + applications[winner].id;
    const selfDelete = await request(path + '/join', approvedApplicant, 'DELETE');
    expect(selfDelete.status).toBe(403);
    expect(await selfDelete.json()).toMatchObject({ error: '只有主揪可以撤回報名' });
    expect((await request(applicationPath, approvedApplicant, 'PUT', { status: 'withdrawn' })).status).toBe(403);
    expect(await (await request(path, approvedApplicant)).json()).toMatchObject({
      data: { is_full: true, participation_status: 'approved', meeting_address: '測試路 1 號' },
    });

    const withdrawn = await request(applicationPath, organizer, 'PUT', { status: 'withdrawn' });
    expect(withdrawn.status).toBe(200);
    expect(await (await request(path, approvedApplicant)).json()).toMatchObject({
      data: { is_full: false, participation_status: 'withdrawn', meeting_name: null, meeting_address: null },
    });
    const retry = await request(path + '/join', approvedApplicant, 'POST');
    expect(retry.status).toBe(409);
    expect(await retry.json()).toMatchObject({ participation_status: 'withdrawn' });

    const lateJoin = await request(path + '/join', late, 'POST');
    expect(lateJoin.status).toBe(200);
    const { data: lateApplication } = await lateJoin.json<{ data: { id: number } }>();
    expect((await request(path + '/participants/' + lateApplication.id, organizer, 'PUT', { status: 'withdrawn' })).status).toBe(200);
    const finalRoster = await (await request(path + '/participants', organizer)).json<{ data: { id: number; status: string }[] }>();
    expect(finalRoster.data).toHaveLength(3);
    expect(finalRoster.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: lateApplication.id, status: 'withdrawn' }),
      expect.objectContaining({ id: applications[winner].id, status: 'withdrawn' }),
      expect.objectContaining({ id: applications[1 - winner].id, status: 'rejected' }),
    ]));
  });

  it('recognizes buy-one-get-one metadata without applying the limit to bulk offers', async () => {
    const other = await addApplicant(3);
    await applySql(`
      INSERT INTO activities (id, title, target_count, location_id, created_by, store_brand, metadata)
      VALUES (20, '大杯拿鐵', 4, 1, 1, '7-11', '{"deal_type":"買１杯，送１杯"}'),
             (21, '拿鐵買1送10', 4, 1, 1, '7-11', '{"deal_type":"買10送10"}')
    `);
    for (const [activityId, limited] of [[20, true], [21, false]] as const) {
      const created = await request('/matches', organizer, 'POST', {
        activity_id: activityId, match_time: matchTime, ...taipeiRegion,
        meeting_name: '測試門市', meeting_address: '測試路 1 號',
      });
      expect(created.status).toBe(200);
      const { data: { id } } = await created.json<{ data: { id: number } }>();
      const path = '/matches/' + id;
      expect(await (await request(path)).json()).toMatchObject({ data: { is_buy_one_get_one: limited, is_full: false } });
      const statuses = [];
      for (const token of [applicant, other]) {
        const joined = await request(path + '/join', token, 'POST');
        if (!joined.ok) {
          statuses.push(joined.status);
          continue;
        }
        const { data } = await joined.json<{ data: { id: number } }>();
        statuses.push((await request(path + '/participants/' + data.id, organizer, 'PUT', { status: 'approved' })).status);
      }
      expect(statuses).toEqual(limited ? [200, 409] : [200, 200]);
    }
  });

  it('lets only admins hide and republish an activity without changing its existing matches or registrations', async () => {
    const path = '/admin/activities/1/publication';
    const setPublished = (published: boolean, token?: string) => request(path, token, 'PUT', { published });
    const hasItem = async (url: string, id: number) => {
      const { data } = await (await request(url)).json<{ data: { id: number }[] }>();
      return data.some((item) => item.id === id);
    };
    expect((await setPublished(false)).status).toBe(401);
    expect((await setPublished(false, applicant)).status).toBe(403);
    expect((await request(path, organizer, 'PUT', { published: 'false' })).status).toBe(400);
    expect((await request('/admin/activities/999/publication', organizer, 'PUT', { published: false })).status).toBe(404);

    expect(await hasItem('/promotions', 1)).toBe(true);
    expect(await hasItem('/activities?available=true', 1)).toBe(true);
    expect(await hasItem('/matches?exclude_unpublished_activity=true', 1)).toBe(true);
    const before = await (await request('/matches/1', applicant)).json();
    const rosterBefore = await (await request('/matches/1/participants', organizer)).json();
    const hidden = await setPublished(false, organizer);
    expect(await hidden.json()).toEqual({ data: { id: 1, published: false } });
    for (const url of ['/promotions', '/activities', '/activities?available=true', '/matches?exclude_unpublished_activity=true']) {
      expect(await hasItem(url, 1)).toBe(false);
    }
    expect((await request('/activities/1')).status).toBe(404);
    expect(await (await request('/admin/activities', organizer)).json()).toMatchObject({ data: expect.arrayContaining([
      expect.objectContaining({ id: 1, unpublished_by_admin: 1, location_name: '通用門市', creator_name: '主辦人' }),
    ]) });
    expect((await request('/matches', organizer, 'POST', { activity_id: 1, match_time: matchTime })).status).toBe(409);
    expect(await (await request('/matches/1', applicant)).json()).toEqual(before);
    expect(await (await request('/matches/1/participants', organizer)).json()).toEqual(rosterBefore);

    expect(await (await setPublished(true, organizer)).json()).toEqual({ data: { id: 1, published: true } });
    expect(await hasItem('/promotions', 1)).toBe(true);
    expect(await hasItem('/activities?available=true', 1)).toBe(true);
    expect(await hasItem('/matches?exclude_unpublished_activity=true', 1)).toBe(true);
  });

  it('supports unbranded activities and restores previously disabled local promotions through the new controls', async () => {
    const created = await request('/admin/activities', organizer, 'POST', {
      title: '本機活動', target_count: 2, location_id: 1,
    });
    const { data: { id } } = await created.json<{ data: { id: number } }>();
    const path = `/admin/activities/${id}/publication`;
    expect((await request(path, organizer, 'PUT', { published: false })).status).toBe(200);
    const hidden = await (await request('/activities?available=true')).json<{ data: { id: number }[] }>();
    expect(hidden.data.some((item) => item.id === id)).toBe(false);
    expect((await request('/matches', organizer, 'POST', { activity_id: id, match_time: matchTime, ...taipeiRegion })).status).toBe(409);
    expect((await request(path, organizer, 'PUT', { published: true })).status).toBe(200);
    expect((await request('/matches', organizer, 'POST', { activity_id: id, match_time: matchTime, ...taipeiRegion })).status).toBe(200);

    // The lifecycle migration had already disabled duplicate local row 9 before publication controls existed.
    expect(await (await request('/admin/activities/9', organizer)).json()).toMatchObject({
      data: { promotion_enabled: 0, unpublished_by_admin: 1 },
    });
    expect((await request('/admin/activities/9/publication', organizer, 'PUT', { published: true })).status).toBe(200);
    expect(await (await request('/admin/activities/9', organizer)).json()).toMatchObject({
      data: { promotion_enabled: 1, unpublished_by_admin: 0 },
    });
  });

  it('blocks single and mixed batch deletion when any selected activity has a match, including cancelled matches', async () => {
    await addApplicant(3);
    await applySql(`
      INSERT INTO activities (id, title, target_count, location_id, created_by)
      VALUES (30, '可批次刪除的活動', 2, 1, 1), (31, '可單筆刪除的活動', 2, 1, 1), (32, '另一個未開團活動', 2, 1, 1);
      INSERT INTO match_participants (match_id, user_id, status, joined_at)
      VALUES (1, 3, 'pending', '2026-01-03');
    `);
    const single = '/admin/activities/1';
    const batch = '/admin/activities/batch-delete';
    expect((await request(single, applicant, 'DELETE')).status).toBe(403);
    expect((await request(batch, applicant, 'POST', { ids: [1, 30] })).status).toBe(403);
    expect((await request(single, organizer, 'DELETE')).status).toBe(409);

    await env.DB.prepare("UPDATE matches SET status = 'cancelled' WHERE activity_id = 1").run();
    const matchBefore = await (await request('/matches/1')).json();
    const rosterBefore = await (await request('/matches/1/participants', organizer)).json();
    expect(rosterBefore).toMatchObject({ data: [
      { user_id: 3, status: 'pending' }, { user_id: 2, status: 'approved' },
    ] });
    const blocked = await request(single, organizer, 'DELETE');
    const mixed = await request(batch, organizer, 'POST', { ids: [30, 1] });
    for (const response of [blocked, mixed]) {
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        code: 'CONFLICT', blocked_activity_ids: [1], error: expect.stringContaining('請改用「下架」'),
      });
    }

    expect((await request(single, organizer)).status).toBe(200);
    expect((await request('/admin/activities/30', organizer)).status).toBe(200);
    const matchAfter = await request('/matches/1');
    expect(matchAfter.status).toBe(200);
    expect(await matchAfter.json()).toEqual(matchBefore);
    expect(await (await request('/matches/1/participants', organizer)).json()).toEqual(rosterBefore);

    expect((await request(batch, organizer, 'POST', { ids: [0, 30] })).status).toBe(400);
    expect(await (await request('/admin/activities/31', organizer, 'DELETE')).json()).toEqual({ success: true });
    expect(await (await request(batch, organizer, 'POST', { ids: [30, 32, 32] })).json()).toEqual({ success: true, deleted: 2 });
    for (const id of [30, 31, 32]) {
      expect((await request('/admin/activities/' + id, organizer)).status).toBe(404);
    }
  });

  it('keeps the activity if match creation wins a race with bulk deletion', async () => {
    await applySql(`
      INSERT INTO activities (id, title, target_count, location_id, created_by)
      VALUES (30, '同時開團的活動', 2, 1, 1), (31, '一併選取的活動', 2, 1, 1);
    `);
    const [created, removed] = await Promise.all([
      request('/matches', organizer, 'POST', { activity_id: 30, match_time: matchTime, ...taipeiRegion }),
      request('/admin/activities/batch-delete', organizer, 'POST', { ids: [30, 31] }),
    ]);
    if (created.ok) {
      expect(removed.status).toBe(409);
      const { data: { id } } = await created.json<{ data: { id: number } }>();
      expect((await request('/matches/' + id)).status).toBe(200);
      for (const activityId of [30, 31]) {
        expect((await request('/admin/activities/' + activityId, organizer)).status).toBe(200);
      }
    } else {
      expect([404, 409]).toContain(created.status);
      expect(await removed.json()).toEqual({ success: true, deleted: 2 });
      expect((await request('/admin/activities/30', organizer)).status).toBe(404);
    }
    expect(await env.DB.prepare(`SELECT count(*) AS total FROM matches m
      LEFT JOIN activities a ON a.id = m.activity_id WHERE a.id IS NULL`).first('total')).toBe(0);
  });

  it('only exposes the region for a legacy match before approval, including on match lists', async () => {
    const venue = { name: '舊配對測試集合點', address: '１０００４１ 台北市 中正區北平西路3號' };
    await env.DB.prepare('UPDATE locations SET name = ?, address = ? WHERE id = 1')
      .bind(venue.name, venue.address).run();
    await env.DB.prepare(`INSERT INTO match_participants (match_id, user_id, status, joined_at)
      VALUES (2, 2, 'pending', '2026-01-01')`).run();

    const preview = await (await request('/matches/2')).json();
    expect(preview).toMatchObject({ data: {
      ...taipeiRegion, location_name: null, location_address: null,
      location_id: null, location_latitude: null, location_longitude: null,
    } });
    for (const response of [
      preview,
      await (await request('/matches/2', applicant)).json(),
      await (await request('/matches')).json(),
      await (await request('/user/matches?status=all', applicant)).json<{ data: { id: number }[] }>()
        .then(({ data }) => data.find((item) => item.id === 2)),
    ]) {
      expect(response).toBeDefined();
      expect(JSON.stringify(response)).not.toContain(venue.name);
      expect(JSON.stringify(response)).not.toContain(venue.address);
    }
    for (const [id, token] of [[1, applicant], [2, organizer]] as const) {
      expect(await (await request('/matches/' + id, token)).json()).toMatchObject({
        data: { ...taipeiRegion, activity: { location: venue } },
      });
    }
  });

  it('filters and paginates by Taipei day and stable time/id, including only the current viewer’s status', async () => {
    await applySql(`
      INSERT INTO locations (id, name, address, latitude, longitude)
        VALUES (2, '另一地點', '測試地址', 0, 0);
      INSERT INTO activities (id, title, target_count, location_id, created_by, description)
        VALUES (2, '其他活動', 4, 2, 1, '咖啡買一送一');
      INSERT INTO matches (id, activity_id, organizer_id, match_time) VALUES
        (3, 1, 1, '2099-05-07T15:59:00.000Z'),
        (4, 1, 1, '2099-05-08T16:00:00.000Z'),
        (5, 2, 1, '2099-05-08T12:30:00.000Z');
    `);

    const filters = new URLSearchParams({ q: '咖啡', location_id: '1', date: '2099-05-08', limit: '1' });
    const path = '/matches?' + filters;
    const response = await request(path, applicant);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    const first = await response.json<{ data: { id: number; participation_status: string | null }[]; next_cursor: string }>();
    expect(first.data).toMatchObject([{ id: 1, participation_status: 'approved' }]);
    expect(first.next_cursor).toBeTruthy();

    const next = await request(path + '&cursor=' + encodeURIComponent(first.next_cursor), applicant);
    expect(await next.json()).toMatchObject({ data: [{ id: 2, participation_status: null }], next_cursor: null });
    expect(await (await request(path)).json()).toMatchObject({ data: [{ id: 1, participation_status: null }] });
    expect(await (await request('/matches?q=%25')).json()).toMatchObject({ data: [] });
  });

  it('filters actual meeting regions even for the same activity and keeps legacy regions unset', async () => {
    const fields = { activity_id: 1, match_time: matchTime, meeting_name: '私人門市名稱', meeting_address: '私人門市地址' };
    const venues = [taipeiRegion, { meeting_city: '臺北市', meeting_district: '大安區' }, { meeting_city: '新北市', meeting_district: '板橋區' }];
    const ids: number[] = [];
    for (const region of venues) {
      const response = await request('/matches', organizer, 'POST', { ...fields, ...region });
      expect(response.status).toBe(200);
      const { data } = await response.json<{ data: { id: number } }>();
      ids.push(data.id);
    }

    const city = '/matches?' + new URLSearchParams({ meeting_city: '台北市', limit: '1' });
    const first = await (await request(city)).json<{ data: { id: number }[]; next_cursor: string }>();
    expect(first.data).toMatchObject([{ id: ids[0], ...venues[0] }]);
    expect(first.next_cursor).toBeTruthy();
    const second = await (await request(city + '&cursor=' + encodeURIComponent(first.next_cursor))).json();
    expect(second).toMatchObject({ data: [{ id: ids[1], ...venues[1] }], next_cursor: null });
    const district = '/matches?' + new URLSearchParams({ ...venues[2], q: '咖啡', date: '2099-05-08' });
    const result = await (await request(district)).json<{ data: Record<string, unknown>[] }>();
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: ids[2], ...venues[2] });
    expect(result.data[0]).not.toHaveProperty('meeting_name');
    expect(result.data[0]).not.toHaveProperty('meeting_address');
    expect(await (await request('/matches/1')).json()).toMatchObject({ data: { meeting_city: null, meeting_district: null } });
    const unfiltered = await (await request('/matches')).json<{ data: Record<string, unknown>[] }>();
    expect(unfiltered.data).toContainEqual(expect.objectContaining({ id: 1, meeting_city: null, meeting_district: null }));
  });

  it('lets admins record verified stores and offers the same filtered catalog to both accounts', async () => {
    const adminPath = '/admin/meeting-store-catalog';
    const station = { brand: '7-11', city: '台北市', district: '中正區', name: '台北站前門市', address: '館前路1號' };
    expect((await request(adminPath)).status).toBe(401);
    expect((await request(adminPath, applicant)).status).toBe(403);
    expect((await request(adminPath, applicant, 'POST', station)).status).toBe(403);
    expect((await request(catalogUrl())).status).toBe(401);
    expect(await (await request(catalogUrl(), organizer)).json()).toEqual({ data: [] });

    for (const invalid of [
      { brand: 'unknown' }, { district: '板橋區' }, { name: '  ' }, { name: '店'.repeat(101) },
      { address: '新北市板橋區文化路1號' }, { address: '路'.repeat(199) },
    ]) {
      expect((await request(adminPath, organizer, 'POST', { ...station, ...invalid })).status).toBe(400);
    }
    for (const store of [
      station,
      { ...station, brand: 'familymart', name: '站前店', address: '忠孝西路2號' },
      { ...station, district: '大安區', name: '大安門市', address: '復興南路3號' },
      { ...station, city: '基隆市', name: '港邊門市', address: '忠一路4號' },
      { ...station, name: '公園門市', address: '公園路5號' },
    ]) {
      expect((await request(adminPath, organizer, 'POST', store)).status).toBe(201);
    }
    expect((await request(adminPath, organizer, 'POST', station)).status).toBe(409);
    const admin = await (await request(adminPath, organizer)).json<{ data: Array<{ city: string }>; total: number }>();
    expect(admin.total).toBe(5);
    expect(admin.data).toHaveLength(5);
    expect(admin.data.every(({ city }) => city !== '台北市')).toBe(true);

    const expected = { data: [{ name: station.name, address: '臺北市中正區館前路1號' }] };
    for (const token of [organizer, applicant]) {
      expect(await (await request(catalogUrl({ q: '臺北站' }), token)).json()).toEqual(expected);
    }
    expect(await (await request(catalogUrl({ brand: 'familymart' }), applicant)).json())
      .toEqual({ data: [{ name: '站前店', address: '臺北市中正區忠孝西路2號' }] });
    expect(await (await request(catalogUrl({ meeting_district: '大安區' }), applicant)).json())
      .toEqual({ data: [{ name: '大安門市', address: '臺北市大安區復興南路3號' }] });
    expect(await (await request(catalogUrl({ meeting_city: '基隆市' }), applicant)).json())
      .toEqual({ data: [{ name: '港邊門市', address: '基隆市中正區忠一路4號' }] });
    expect(await (await request(catalogUrl({ q: '館前路' }), applicant)).json()).toEqual({ data: [] });
    expect((await request(catalogUrl({ brand: 'unknown' }), applicant)).status).toBe(400);
  });

  it('lets admins add a beverage store and finds it by brand and district', async () => {
    const path = '/admin/meeting-store-catalog';
    const store = { brand: 'kebuke', city: '臺北市', district: '中正區', name: '開封店', address: '開封街一段11號' };
    expect((await request(path, organizer, 'POST', store)).status).toBe(201);
    expect(await (await request(path + '?brand=kebuke&q=開封街', organizer)).json())
      .toMatchObject({ data: [{ name: store.name, brand: store.brand }], total: 1 });
    expect(await (await request(catalogUrl({ brand: 'kebuke', q: '開封' }), applicant)).json())
      .toEqual({ data: [{ name: store.name, address: '臺北市中正區開封街一段11號' }] });
    expect(await (await request(catalogUrl({ brand: '7-11', q: '開封' }), applicant)).json())
      .toEqual({ data: [] });
  });

  it.each(['50lan', 'coco'])('registers and searches %s stores with existing brand isolation', async (brand) => {
    const path = '/admin/meeting-store-catalog';
    const store = { brand, city: '臺北市', district: '中正區', name: '測試站前店', address: '開封街一段11號' };
    expect((await request(path, organizer, 'POST', store)).status).toBe(201);
    expect((await request(path, organizer, 'POST', store)).status).toBe(409);
    expect(await (await request(path + '?brand=' + brand + '&district=中正區&city=臺北市&q=開封街', organizer)).json())
      .toMatchObject({ data: [{ brand, name: store.name }], total: 1 });
    expect(await (await request(catalogUrl({ brand, q: '站前' }), applicant)).json())
      .toEqual({ data: [{ name: store.name, address: '臺北市中正區開封街一段11號' }] });
    expect(await (await request(catalogUrl({ brand, q: '站前', meeting_district: '大安區' }), applicant)).json())
      .toEqual({ data: [] });
    expect(await (await request(catalogUrl({ brand: '7-11', q: store.name }), applicant)).json())
      .toEqual({ data: [] });
  });

  it('paginates the admin catalog and combines brand, region and keyword on the server', async () => {
    await applySql(`
      WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < 51)
      INSERT INTO meeting_store_catalog (brand, city, district, name, address)
      SELECT '7-11', '臺北市', '中正區', printf('臺北測試%02d門市', n), '台北市中正區北平西路' || n || '號'
      FROM numbers;
      INSERT INTO meeting_store_catalog (brand, city, district, name, address)
      VALUES ('7-11', '臺北市', '大安區', '大安門市', '臺北市大安區北平西路1號'),
             ('7-11', '基隆市', '中正區', '港邊門市', '基隆市中正區北平西路1號'),
             ('familymart', '臺北市', '中正區', '站前店', '臺北市中正區北平西路1號');
    `);
    const path = '/admin/meeting-store-catalog';
    type CatalogPage = { data: Array<{ id: number; brand: string; city: string; district: string; name: string }>; total: number };
    const first = await (await request(path, organizer)).json<CatalogPage>();
    expect(first.total).toBe(54);
    expect(first.data).toHaveLength(25);
    const filters = 'brand=7-11&city=台北市&district=中正區&q=北平西路';
    const pages = await Promise.all([1, 2, 3, 4].map(async page =>
      (await request(`${path}?${filters}&page=${page}`, organizer)).json<CatalogPage>(),
    ));
    expect(pages.map(result => result.total)).toEqual([51, 51, 51, 51]);
    expect(pages.map(result => result.data.length)).toEqual([25, 25, 1, 0]);
    const records = pages.flatMap(result => result.data);
    expect(new Set(records.map(store => store.id)).size).toBe(51);
    expect(records.every(store => store.brand === '7-11' && store.city === '臺北市' && store.district === '中正區')).toBe(true);
    expect(records.at(-1)?.name).toBe('臺北測試51門市');
    expect(await (await request(path + '?q=台北測試３２', organizer)).json()).toMatchObject({
      data: [{ name: '臺北測試32門市' }], total: 1,
    });
    expect(await (await request(path + '?city=臺北市&limit=1', organizer)).json()).toMatchObject({
      data: [expect.any(Object)], total: 53,
    });
    expect(await (await request(path + '?q=%25', organizer)).json()).toEqual({ data: [], total: 0 });
    for (const query of [
      'limit=101', 'limit=0', 'page=0', 'page=1.5', 'page=9007199254740993',
      'brand=other', 'city=未知市', 'district=中正區', 'city=臺北市&district=板橋區', 'q=' + '店'.repeat(121),
    ]) {
      expect((await request(path + '?' + query, organizer)).status).toBe(400);
    }
  });

  it('suggests only the organizer’s own previously used stores for the selected brand and region', async () => {
    await applySql(`
      UPDATE matches SET meeting_name='舊門市', meeting_address='無地區的地址' WHERE id=1;
      INSERT INTO activities (id, title, target_count, location_id, created_by, store_brand)
        VALUES (10, '全家優惠', 2, 1, 1, 'familymart');
    `);
    const storesUrl = (query: Record<string, string> = {}) => '/user/meeting-stores?' + new URLSearchParams({
      brand: '7-11', ...taipeiRegion, ...query,
    });
    expect((await request(storesUrl())).status).toBe(401);
    expect(await (await request(storesUrl(), organizer)).json()).toEqual({ data: [] });

    const create = async (token: string, name: string, address: string, extras: Record<string, string | number> = {}) => {
      const response = await request('/matches', token, 'POST', {
        activity_id: 1, match_time: matchTime, ...taipeiRegion, meeting_name: name, meeting_address: address, ...extras,
      });
      expect(response.status).toBe(200);
      return (await response.json<{ data: { id: number } }>()).data.id;
    };
    await create(organizer, '車站店', '北平西路3號');
    await create(organizer, '公館店', '羅斯福路1號');
    await create(organizer, '車站店', '北平西路3號');
    await create(organizer, '大安店', '復興南路2號', { meeting_district: '大安區' });
    await create(organizer, '全家站前店', '忠孝西路1號', { activity_id: 10 });
    const cancelled = await create(organizer, '取消門市', '取消地址');
    expect((await request(`/matches/${cancelled}/status`, organizer, 'PUT', { status: 'cancelled' })).status).toBe(200);
    const otherOwner = await create(applicant, '其他人開團門市', '其他人的地址');
    await env.DB.prepare(`INSERT INTO match_participants (match_id, user_id, status, joined_at)
      VALUES (?, 1, 'approved', datetime('now'))`).bind(otherOwner).run();
    expect(await (await request(`/matches/${otherOwner}`, organizer)).json()).toMatchObject({ data: { meeting_name: '其他人開團門市' } });
    await env.DB.prepare("UPDATE activities SET store_brand = 'familymart' WHERE id = 1").run();

    const stationStore = { name: '車站店', address: '北平西路3號' };
    const stationStores = await request(storesUrl({ meeting_city: '台北市' }), organizer);
    expect(stationStores.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await stationStores.json()).toEqual({ data: [stationStore, { name: '公館店', address: '羅斯福路1號' }] });
    for (const q of ['車站', '北平西路']) {
      expect(await (await request(storesUrl({ q }), organizer)).json()).toEqual({ data: [stationStore] });
    }
    expect(await (await request(storesUrl({ q: '%' }), organizer)).json()).toEqual({ data: [] });
    expect(await (await request(storesUrl({ meeting_district: '大安區' }), organizer)).json())
      .toEqual({ data: [{ name: '大安店', address: '復興南路2號' }] });
    expect(await (await request(storesUrl({ brand: 'familymart' }), organizer)).json())
      .toEqual({ data: [{ name: '全家站前店', address: '忠孝西路1號' }] });
    expect(await (await request(storesUrl(), applicant)).json())
      .toEqual({ data: [{ name: '其他人開團門市', address: '其他人的地址' }] });
    for (const token of [organizer, applicant]) {
      expect(await (await request(catalogUrl(), token)).json()).toEqual({ data: [] });
    }
    expect(await (await request('/admin/locations', organizer)).json()).toMatchObject({
      data: [{ id: 1, name: '通用門市' }],
      total: 1,
    });
    expect((await request(storesUrl({ meeting_district: '板橋區' }), organizer)).status).toBe(400);
  });

  it('returns HTTP errors with a stable code and a readable message', async () => {
    for (const query of ['limit=-1', 'limit=101', 'date=2099-02-30', 'cursor=invalid', 'location_id=1.5']) {
      const response = await request('/matches?' + query);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR', error: expect.any(String) });
    }
    for (const region of [
      new URLSearchParams({ meeting_district: '板橋區' }),
      new URLSearchParams({ meeting_city: '不存在' }),
      new URLSearchParams({ meeting_city: '臺北市', meeting_district: '板橋區' }),
    ]) {
      const response = await request('/matches?' + region);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
    }

    const malformed = await app.request('/matches', {
      method: 'POST', body: '{', headers: { Authorization: 'Bearer ' + organizer, 'Content-Type': 'application/json' },
    }, bindings);
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ code: 'VALIDATION_ERROR' });

    const missing = await request('/not-a-route');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('runs the scheduled coffee import idempotently and keeps the catalog on empty feeds', async () => {
    const feed = vi.spyOn(globalThis, 'fetch');
    const trigger = { cron: '10 * * * *' } as ScheduledController;
    const page = () => Response.json({
      offset: 0, total: 1, data: { '7-11': { coffee: { items: [{
        id: 501, product_name: '咖啡買一送一', deal_type: '買一送一', status: 'active',
        purchase_condition: 'announcement', redemption_end_date: '2026-12-31', availability: 'available',
        start_date: '2026-07-06', end_date: '2026-07-06',
      }] } } },
    });
    try {
      feed.mockResolvedValueOnce(page()).mockResolvedValueOnce(page())
        .mockResolvedValueOnce(Response.json({ offset: 0, total: 0, data: {} }));
      await app.scheduled(trigger, bindings);
      await app.scheduled(trigger, bindings);
      await expect(app.scheduled(trigger, bindings)).rejects.toThrow('保留上次同步結果');
      const terms = await env.DB.prepare('SELECT metadata FROM activities WHERE id=1').first<string>('metadata');
      expect(JSON.parse(terms!)).toMatchObject({
        purchase_condition: 'announcement', redemption_end_date: '2026-12-31', availability: 'available',
      });
      const rows = await env.DB.prepare(
        "SELECT promotion_enabled, promotion_starts_at, promotion_ends_at FROM activities WHERE promotion_external_id='501' AND promotion_source='coffee-promo-api'",
      ).all();
      expect(rows.results).toEqual([{
        promotion_enabled: 1, promotion_starts_at: '2026-07-05T16:00:00.000Z', promotion_ends_at: '2026-07-06T16:00:00.000Z',
      }]);
    } finally {
      feed.mockRestore();
    }
  });

  it('hides unavailable stock and restores only confirmed purchases under the same ID', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const trigger = { cron: '10 * * * *' } as ScheduledController;
    const sync = async (availability?: string | null) => {
      const item = { id: 501, product_name: '咖啡買一送一', deal_type: '買一送一', status: 'active',
        availability, purchase_url: availability === undefined ? undefined : 'https://giftshop-tw.line.me/products/1' };
      fetch.mockResolvedValueOnce(Response.json({ offset: 0, total: 1,
        data: { '7-11': { coffee: { items: [item] } } } }));
      await app.scheduled(trigger, bindings);
    };
    const visible = async (path: string) => {
      const { data } = await (await request(path)).json<{ data: { id: number }[] }>();
      return data.some(row => row.id === 1);
    };
    const before = await (await request('/matches/1', applicant)).json();
    try {
      await sync('available');
      expect(await visible('/promotions')).toBe(true);
      for (const availability of ['sold_out', null, undefined, 'unavailable', 'unknown']) {
        await sync(availability);
        for (const path of ['/promotions', '/activities', '/activities?available=true', '/matches?exclude_unpublished_activity=true']) {
          expect(await visible(path)).toBe(false);
        }
        expect((await request('/activities/1')).status).toBe(404);
        expect((await request('/matches', organizer, 'POST', { activity_id: 1, ...taipeiRegion,
          meeting_name: '測試門市', meeting_address: '測試地址', match_time: matchTime })).status).toBe(409);
      }
      expect(await (await request('/matches/1', applicant)).json()).toEqual(before);
      await sync('available');
      expect(await visible('/promotions')).toBe(true);
      expect(await visible('/activities?available=true')).toBe(true);
      expect(await visible('/matches?exclude_unpublished_activity=true')).toBe(true);
      await request('/admin/activities/1/publication', organizer, 'PUT', { published: false });
      await sync('sold_out');
      await sync('available');
      expect(await visible('/promotions')).toBe(false);
    } finally {
      fetch.mockRestore();
    }
  });

  it('uses official coffee terms, retains separate channels and filters non-shareable promotions', async () => {
    const feed = vi.spyOn(globalThis, 'fetch');
    const offer = (id: number, deal_type: string, purchase_channel = '門市直購', source = 'cpok') => ({
      id, product_name: '單品美式', status: 'active', purchase_channel, source, deal_type,
      eligibility: source === 'official' ? '限同品項' : null,
    });
    const items = [
      offer(721,'第二杯半價'), offer(722,'第2杯半價','門市直購','official'),
      offer(723,'第2杯半價','全家 APP'), offer(724,'62元2杯'),
      offer(725,'滿250元送濾掛咖啡'), offer(726,'單杯5折'), offer(727,'任兩杯加59元送積木'),
      offer(728,'買10杯送2杯'), offer(729,'第2杯10元'), offer(730,'2杯88折'),
      offer(731,'買一送一','Health GO','official'),
      { ...offer(732,'買一送一'), eligibility: '需 10 健康幣＋65 元' },
      { ...offer(733,'買二送二'), source_url: 'https://healthtoken.hpa.gov.tw/promo/partner-materials' },
    ];
    try {
      feed.mockResolvedValueOnce(Response.json({ offset: 0, total: items.length, data: { familymart: { coffee: { items } } } }));
      await app.scheduled({cron:'10 * * * *'} as ScheduledController,bindings);
      const response = await (await request('/promotions')).json<{ data: { metadata: string }[] }>();
      const terms = response.data.map(row=>JSON.parse(row.metadata));
      expect(terms.map(row=>row.external_id).sort()).toEqual([722,723,724,728,729,730]);
      expect(terms.find(row=>row.external_id===722)).toMatchObject({purchase_channel:'門市直購',eligibility:'限同品項'});
    } finally {
      feed.mockRestore();
    }
  });

  it('syncs every feed page, updates by ID, protects history, and unpublishes expired or removed offers', async () => {
    const offer = (id: number, product_name: string, dateFields = {}) => ({
      id, product_name, deal_type: '買一送一', start_date: '2020-01-01',
      end_date: '2099-05-08', status: 'active', source: 'cpok', ...dateFields,
    });
    const page = (offset: number, total: number, ...items: ReturnType<typeof offer>[]) => Response.json({
      offset, limit: items.length, total, data: { '7-11': { coffee: { label: '咖啡', items } } },
    });
    const feed = vi.spyOn(globalThis, 'fetch');
    try {
      feed.mockResolvedValueOnce(page(0, 4, offer(501, '拿鐵買一送一')))
        .mockResolvedValueOnce(page(1, 4, offer(502, '拿鐵買一送一'),
          offer(503, '過期優惠', { end_date: '2020-01-02' }),
          offer(504, '尚未開始', { start_date: '2099-05-08' })));

      const sync = await request('/admin/import-coffee-promotions', organizer, 'POST');
      expect(sync.status).toBe(200);
      expect(await sync.json()).toEqual({ data: { total: 4, created: 3, updated: 1, skipped: 0 } });
      expect(new URL(String(feed.mock.calls[1][0])).searchParams.get('offset')).toBe('1');

      const publicOffers = await request('/promotions');
      const catalog = await publicOffers.json<{ data: { id: number; title: string; promotion_ends_at: string }[] }>();
      expect(catalog.data).toHaveLength(2);
      expect(catalog.data).toContainEqual(expect.objectContaining({
        id: 1, title: '[7-11] 拿鐵買一送一', promotion_ends_at: '2099-05-08T16:00:00.000Z',
      }));
      expect(await (await request('/matches/1')).json()).toMatchObject({
        data: { activity: { title: '咖啡買一送一' } },
      });

      const venue = { activity_id: 1, ...taipeiRegion, meeting_name: '測試門市', meeting_address: '測試路 1 號' };
      const created = await request('/matches', organizer, 'POST', { ...venue, match_time: matchTime });
      expect(created.status).toBe(200);
      const { data: match } = await created.json<{ data: { id: number } }>();
      const outOfWindow = await request('/matches', organizer, 'POST', { ...venue, match_time: '2099-05-09T00:00:00+08:00' });
      expect(outOfWindow.status).toBe(409);

      feed.mockResolvedValueOnce(page(0, 2, offer(501, '新版拿鐵買一送一')))
        .mockResolvedValueOnce(new Response(null, { status: 503 }));
      const partial = await request('/admin/import-coffee-promotions', organizer, 'POST');
      expect(partial.status).toBe(502);
      expect(await partial.json()).toMatchObject({ code: 'UPSTREAM_ERROR' });
      expect(await (await request('/promotions')).json()).toEqual(catalog);

      feed.mockResolvedValueOnce(page(0, 1, offer(501, '新版拿鐵買一送一')));
      expect((await request('/admin/import-coffee-promotions', organizer, 'POST')).status).toBe(200);

      const available = await (await request('/activities?available=true')).json<{ data: { id: number; title: string }[] }>();
      expect(available.data).toMatchObject([{ id: 1, title: '[7-11] 新版拿鐵買一送一' }]);
      expect(await (await request('/matches/' + match.id)).json()).toMatchObject({
        data: { activity: { title: '[7-11] 拿鐵買一送一', promotion_ends_at: '2099-05-08T16:00:00.000Z' } },
      });

      const removed = catalog.data.find((activity) => activity.id !== 1)!;
      const removedMatch = await request('/matches', organizer, 'POST', { ...venue, activity_id: removed.id, match_time: matchTime });
      expect(removedMatch.status).toBe(409);
      expect(await removedMatch.json()).toMatchObject({ code: 'CONFLICT' });

      const publication = '/admin/activities/1/publication';
      expect((await request(publication, organizer, 'PUT', { published: false })).status).toBe(200);
      feed.mockResolvedValueOnce(page(0, 1, offer(501, '同步後的拿鐵買一送一')));
      expect((await request('/admin/import-coffee-promotions', organizer, 'POST')).status).toBe(200);
      expect(await (await request('/promotions')).json()).toEqual({ data: [] });
      expect(await (await request('/admin/activities/1', organizer)).json()).toMatchObject({
        data: { promotion_enabled: 1, unpublished_by_admin: 1 },
      });

      feed.mockResolvedValueOnce(page(0, 1, offer(501, '過期的拿鐵買一送一', { end_date: '2020-01-02' })));
      expect((await request('/admin/import-coffee-promotions', organizer, 'POST')).status).toBe(200);
      expect((await request(publication, organizer, 'PUT', { published: true })).status).toBe(409);
      expect(await (await request('/promotions')).json()).toEqual({ data: [] });
    } finally {
      feed.mockRestore();
    }
  });
});
