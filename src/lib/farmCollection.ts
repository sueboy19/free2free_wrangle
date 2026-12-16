import {
  brandIds,
  rewards,
  rewardKinds,
  type AchievementId,
  type FarmCollection,
  type RewardCounts,
  type RewardKind,
} from '../../shared/farmCollection';
import { weekStart } from '../../shared/farmEvents';
import { creditFields, creditOf } from './confirmation';
import type { HostCredit } from '../../shared/hostCredit';

interface Summary {
  verified_host: number;
  verified_guest: number;
  weekly: number;
  brand: string | null;
  hosted: number;
  joined: number;
  mornings: number;
  reviewed: number;
  friends: number;
  most_meetings: number;
}

export type Award = {
  kind: RewardKind | 'event';
  ref: number;
  match_id: number;
  amount: number;
  target?: number;
};

export async function readCollection(
  db: D1Database,
  userId: number,
  now: number,
  title: AchievementId | null,
  batch?: Award[]
): Promise<FarmCollection> {
  // A multi-person match earns one visit and at most one review bonus per user.
  // Partner totals count each host/guest pair even if they later switch roles.
  const [visits, profile, due, limits] = await db.batch([
    db
      .prepare(
        `WITH pairs AS (
       SELECT match_id,partner,host,met_at,brand,mutual,verified
       FROM farm_payable WHERE user_id=?1 AND met_at<=?2
     ), visits AS (
       SELECT match_id, brand, host, met_at, max(mutual) AS reviewed, max(verified) AS verified
       FROM pairs GROUP BY match_id, brand, host, met_at
     ), partners AS (
       SELECT partner, count(*) AS times FROM pairs GROUP BY partner
     )
     SELECT brand, sum(host) AS hosted, sum(1-host) AS joined, sum(reviewed) AS reviewed,
       sum(host*verified) AS verified_host, sum((1-host)*verified) AS verified_guest,
       sum(met_at >= ?3) AS weekly,
       sum(CAST(strftime('%H', met_at / 1000, 'unixepoch', '+8 hours') AS INTEGER) BETWEEN 5 AND 11) AS mornings,
       (SELECT count(*) FROM partners) AS friends, (SELECT max(times) FROM partners) AS most_meetings
     FROM visits GROUP BY brand`
      )
      .bind(userId, now, weekStart(now)),
    db
      .prepare(
        `SELECT ${creditFields}, (
      SELECT m.id FROM matches m JOIN match_participants p ON p.match_id=m.id
      WHERE p.status='approved' AND p.user_id<>m.organizer_id AND m.completion_invalid=0
        AND julianday(m.match_time)<=julianday(?2 / 1000.0, 'unixepoch')
        AND ((m.status='open' AND m.organizer_id=?1 AND m.host_confirmed_at IS NULL)
          OR (p.user_id=?1 AND p.confirmed_at IS NULL AND (m.status='open'
            OR (m.status='completed' AND m.host_confirmed_at IS NOT NULL))))
      ORDER BY m.match_time DESC LIMIT 1) AS next_match
      FROM users u LEFT JOIN host_credit hc ON hc.host_id=u.id WHERE u.id=?1`
      )
      .bind(userId, now),
    db
      .prepare(
        `SELECT a.kind,a.ref,min(a.match_id) AS match_id FROM farm_award_sources a
      WHERE a.user_id=?1 AND a.met_at<=?2 AND NOT EXISTS (
        SELECT 1 FROM farm_paid p WHERE p.user_id=?1 AND p.kind=a.kind AND p.ref=a.ref)
      GROUP BY a.kind,a.ref`
      )
      .bind(userId, now),
    db
      .prepare(
        `SELECT (SELECT count(DISTINCT match_id) FROM farm_slots WHERE user_id=?1
      AND eligible=1 AND day=date(?2/1000,'unixepoch','+8 hours')) AS today,
      (SELECT count(DISTINCT f.match_id) FROM farm_candidates f WHERE user_id=?1 AND EXISTS (
        SELECT 1 FROM moderation_cases mc WHERE mc.match_id=f.match_id AND mc.kind='dispute' AND mc.status='open')) AS held`
      )
      .bind(userId, now),
  ]);
  const results = visits.results as Summary[];
  const info = profile.results[0] as HostCredit & { next_match: number | null };

  const counts: RewardCounts = {
    host: 0,
    guest: 0,
    verifiedHost: 0,
    verifiedGuest: 0,
    firstHost: 0,
    friend: results[0]?.friends ?? 0,
    mutual: 0,
  };
  const stamps = Object.fromEntries(brandIds.map((id) => [id, 0])) as FarmCollection['stamps'];
  let coffee = 0;
  let morning = 0;
  let weeklyMatches = 0;
  for (const row of results) {
    weeklyMatches += row.weekly;
    counts.host += row.hosted;
    counts.guest += row.joined;
    counts.verifiedHost += row.verified_host;
    counts.verifiedGuest += row.verified_guest;
    counts.mutual += row.reviewed;
    const brand = brandIds.find((id) => id === row.brand);
    if (brand) {
      stamps[brand] = row.hosted + row.joined;
      coffee += stamps[brand];
      morning += row.mornings;
    }
  }
  counts.firstHost = Number(counts.host > 0);
  const pending = Object.fromEntries(rewardKinds.map((kind) => [kind, 0])) as RewardCounts;
  let available = 0;
  for (const source of due.results as Pick<Award, 'kind' | 'ref' | 'match_id'>[]) {
    const kind = source.kind as RewardKind;
    pending[kind]++;
    available += rewards[kind].beans;
    batch?.push({
      kind,
      ref: Number(source.ref),
      match_id: Number(source.match_id),
      amount: rewards[kind].beans,
    });
  }
  const progress = {
    first: coffee,
    morning,
    explorer: brandIds.filter((id) => stamps[id] > 0).length,
    social: counts.friend,
    host: counts.host,
    regular: results[0]?.most_meetings ?? 0,
    reviewer: counts.mutual,
    collector: Math.max(...Object.values(stamps)),
  };
  const { today, held } = limits.results[0] as { today: number; held: number };
  return {
    counts,
    pending,
    available,
    progress,
    stamps,
    title,
    weeklyMatches,
    today,
    held,
    credit: creditOf(info),
    confirmMatchId: info.next_match,
  };
}
