import { beforeAll, describe, expect, it } from 'vitest';
import {
  BASE_URL,
  TEST_USERS,
  mockLogin,
  createMatch,
  joinMatch,
  reviewParticipant,
  completeTogether,
  createReview,
} from './helpers';

describe('主揪與參加者互評 API', () => {
  let host: Awaited<ReturnType<typeof mockLogin>>;
  let guest: Awaited<ReturnType<typeof mockLogin>>;
  let pending: Awaited<ReturnType<typeof mockLogin>>;
  let outsider: Awaited<ReturnType<typeof mockLogin>>;

  beforeAll(async () => {
    [host, guest, pending, outsider] = await Promise.all([
      mockLogin(TEST_USERS.organizer),
      mockLogin(TEST_USERS.participant1),
      mockLogin(TEST_USERS.participant2),
      mockLogin(TEST_USERS.nonParticipant),
    ]);
  });

  async function withMatch(run: (matchId: number, meeting: string) => Promise<void>) {
    const match = await createMatch(host.accessToken, {
      activity_id: 1,
      match_time: new Date(Date.now() + 2500).toISOString(),
    });
    expect(match.id).toBeGreaterThan(0);
    const application = await joinMatch(guest.accessToken, match.id);
    expect(application.ok).toBe(true);
    expect((await joinMatch(pending.accessToken, match.id)).ok).toBe(true);
    const approval = await reviewParticipant(host.accessToken, match.id, application.data.id, 'approved');
    expect(approval.ok).toBe(true);
    await run(match.id, match.match_time);
    const deletion = await fetch(`${BASE_URL}/matches/${match.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${host.accessToken}` },
    });
    expect(deletion.status).toBe(409);
  }

  const complete = async (matchId: number, meeting: string) => {
    expect((await completeTogether(host.accessToken, guest.accessToken, matchId, meeting)).status).toBe('completed');
  };

  it('雙方在完成後可以各評一次，並可省略留言', async () => {
    await withMatch(async (matchId, meeting) => {
      const review = (score: number) => createReview(guest.accessToken, {
        match_id: matchId, reviewee_id: host.user.id, score,
      });
      expect(await review(5)).toMatchObject({ ok: false, status: 409 });
      await complete(matchId, meeting);
      expect(await review(5)).toMatchObject({ ok: true, data: { score: 5, comment: null } });
      expect(await review(4)).toMatchObject({ ok: false, status: 409 });
      expect(await createReview(host.accessToken, {
        match_id: matchId, reviewee_id: guest.user.id, score: 4, comment: '很準時',
      })).toMatchObject({ ok: true, data: { score: 4, comment: '很準時' } });
    });
  });

  it('排除待審核與未報名用戶，禁止自評', async () => {
    await withMatch(async (matchId, meeting) => {
      await complete(matchId, meeting);
      for (const viewer of [pending, outsider]) {
        expect(await createReview(viewer.accessToken, {
          match_id: matchId, reviewee_id: host.user.id, score: 5,
        })).toMatchObject({ ok: false, status: 403 });
      }
      for (const target of [host, pending, outsider]) {
        expect(await createReview(host.accessToken, {
          match_id: matchId, reviewee_id: target.user.id, score: 5,
        })).toMatchObject({ ok: false, status: 400 });
      }
    });
  });

  it('檢查必要欄位與整數星等', async () => {
    await withMatch(async (matchId, meeting) => {
      await complete(matchId, meeting);
      for (const score of [0, 6, 4.5]) {
        expect(await createReview(guest.accessToken, {
          match_id: matchId, reviewee_id: host.user.id, score,
        })).toMatchObject({ ok: false, status: 400 });
      }
      for (const input of [
        { match_id: matchId, score: 5 },
        { reviewee_id: host.user.id, score: 5 },
      ]) {
        expect(await createReview(guest.accessToken, input as Parameters<typeof createReview>[1]))
          .toMatchObject({ ok: false, status: 400 });
      }
    });
  });
});
