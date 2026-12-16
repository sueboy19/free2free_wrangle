import { Hono } from 'hono';
import { authMiddleware } from '../middleware/auth';
import { Errors } from '../lib/errors';
import { readCollection, type Award } from '../lib/farmCollection';
import { page } from '../lib/page';
import { readLeaderboard } from '../lib/farmLeaderboard';
import { currentEvent, weekStart } from '../../shared/farmEvents';
import { allDecorIds, decorCatalog, hostGifts } from '../../shared/farmDecor';
import { changeTree, readGrove } from '../lib/friendTrees';
import { readJsonBody } from '../lib/json';
import {
  achievementIds,
  hasAchievement,
  rewardKinds,
  type AchievementId,
  type FarmCollection,
} from '../../shared/farmCollection';
import {
  BEAN_UNITS,
  dailyRewards,
  farmLevels,
  productionAfter,
  type FarmState,
} from '../../shared/coffeeFarm';

const router = new Hono<{ Bindings: Env; Variables: { user: { id: number } } }>();

interface FarmRow {
  debt: number;
  decor: string;
  week_start: number;
  week_crop: number;
  week_tasks: number;
  week_claims: string;
  reward_counts: string;
  title_id: AchievementId | null;
  level: number;
  beans: number;
  version: number;
  production_units: number;
  settled_at: number;
  checkin_day: string | null;
  harvest_day: string | null;
  offers_day: string | null;
}

async function loadFarm(db: D1Database, userId: number) {
  const select = db.prepare('SELECT * FROM user_farms WHERE user_id = ?').bind(userId);
  const existing = await select.first<FarmRow>();
  if (existing) return existing;

  // Concurrent first visits share one starter crop.
  await db
    .prepare(
      'INSERT INTO user_farms (user_id, production_units, settled_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING'
    )
    .bind(userId, 5 * BEAN_UNITS, Date.now())
    .run();
  const created = await select.first<FarmRow>();
  if (!created) throw Errors.internal();
  return created;
}

function taipeiDay(now: number) {
  return new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
}

function snapshot(row: FarmRow, now: number, collection: FarmCollection): FarmState {
  const day = taipeiDay(now);
  const active = row.week_start === weekStart(now);
  return {
    decor: JSON.parse(row.decor),
    event: currentEvent(
      now,
      {
        crop: active ? row.week_crop : 0,
        tasks: active ? row.week_tasks : 0,
        matches: collection.weeklyMatches,
      },
      active ? JSON.parse(row.week_claims) : []
    ),
    collection,
    level: row.level,
    beans: row.beans,
    debt: row.debt,
    version: row.version,
    productionUnits: productionAfter(
      row.production_units,
      now - row.settled_at,
      farmLevels[row.level - 1].rate
    ),
    serverTime: now,
    resetsAt: Date.parse(day + 'T00:00:00+08:00') + 86_400_000,
    completed: {
      checkin: row.checkin_day === day,
      harvest: row.harvest_day === day,
      offers: row.offers_day === day,
    },
  };
}

router.use('/farm/*', authMiddleware, async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  await next();
});

router.get('/farm', async (c) => {
  const userId = c.get('user').id;
  const row = await loadFarm(c.env.DB, userId);
  const now = Date.now();
  const collection = await readCollection(c.env.DB, userId, now, row.title_id);
  return c.json({ data: snapshot(row, now, collection) });
});

router.get('/farm/ledger', async (c) => {
  return c.json(
    await page(
      c,
      'SELECT id,reason,delta,balance,debt,match_id,created_at FROM bean_ledger WHERE user_id=?',
      [c.get('user').id]
    )
  );
});

router.get('/farm/leaderboard', async (c) => {
  const { metric = 'crop', scope = 'all' } = c.req.query();
  if ((metric !== 'crop' && metric !== 'level') || (scope !== 'all' && scope !== 'friends')) {
    throw Errors.validation('不支援的排行榜類別');
  }
  return c.json({
    data: await readLeaderboard(c.env.DB, c.get('user').id, Date.now(), metric, scope),
  });
});

router.get('/farm/trees', async (c) => {
  const now = Date.now();
  return c.json({ data: await readGrove(c.env.DB, c.get('user').id, now, taipeiDay(now)) });
});

router.post('/farm/trees/:partner/:action', async (c) => {
  const user = c.get('user').id;
  const { partner, action } = c.req.param();
  const input = await readJsonBody(c.req);
  if (action === 'harvest') await loadFarm(c.env.DB, user);
  const now = Date.now();
  const day = taipeiDay(now);
  const payout = await changeTree(c.env.DB, user, Number(partner), action, input, now, day);
  return c.json({ data: await readGrove(c.env.DB, user, now, day), ...payout });
});

router.post('/farm/:action', async (c) => {
  const action = c.req.param('action');
  if (
    ![
      'harvest',
      'upgrade',
      'checkin',
      'offers',
      'rewards',
      'title',
      'event',
      'buy',
      'place',
      'remove',
    ].includes(action)
  ) {
    throw Errors.notFound('Action');
  }
  const body = await c.req
    .json<{
      version?: number;
      title?: unknown;
      startsAt?: number;
      item?: unknown;
      price?: unknown;
    }>()
    .catch(() => null);
  if (!Number.isSafeInteger(body?.version)) throw Errors.validation('缺少莊園版本');

  const userId = c.get('user').id;
  const row = await loadFarm(c.env.DB, userId);
  const stale = () => Errors.conflict('莊園狀態已變更，請確認最新進度');
  if (row.version !== body?.version) throw stale();

  const now = Math.max(Date.now(), row.settled_at);
  const day = taipeiDay(now);
  const awards: Award[] = [];
  const collection = await readCollection(
    c.env.DB,
    userId,
    now,
    row.title_id,
    action === 'rewards' ? awards : undefined
  );
  const state = snapshot(row, now, collection);
  row.production_units = state.productionUnits;
  if (row.week_start !== state.event.startsAt) {
    row.week_start = state.event.startsAt;
    row.week_crop = row.week_tasks = 0;
    row.week_claims = '[]';
  }
  if (action === 'buy' || action === 'place' || action === 'remove') {
    const id = allDecorIds.find((item) => item === body.item);
    if (!id) throw Errors.validation('找不到這件莊園裝飾');
    const { slot, price } = decorCatalog[id];
    const { owned, placed } = state.decor;
    if (action === 'buy') {
      if (!price) throw Errors.validation('主揪限定裝飾需透過有效開團取得');
      if (owned.includes(id)) throw Errors.conflict('已經擁有這件裝飾');
      if (body.price !== price) throw Errors.conflict('商品價格已變更，請重新載入商店');
      if (row.beans < price) throw Errors.validation('咖啡豆不足，請先收成或完成任務');
      row.beans -= price;
      owned.push(id);
    } else if (!owned.includes(id)) {
      throw Errors.validation('尚未擁有這件裝飾');
    }
    if (action === 'remove') {
      if (placed[slot] !== id) throw stale();
      delete placed[slot];
    } else {
      if (placed[slot] === id) throw stale();
      placed[slot] = id;
    }
    row.decor = JSON.stringify(state.decor);
  } else if (action === 'event') {
    if (body.startsAt !== row.week_start) throw Errors.conflict('活動已換週，請查看本週挑戰');
    if (!state.event.available) throw Errors.conflict('目前沒有可領取的活動獎勵');
    row.beans += state.event.available;
    const milestone = state.event.challenges.find((goal) => goal.id === 'matches');
    if (milestone && !milestone.claimed && milestone.progress >= milestone.target) {
      awards.push({
        kind: 'event',
        ref: row.week_start,
        match_id: 0,
        amount: milestone.reward,
        target: milestone.target,
      });
    }
    row.week_claims = JSON.stringify(
      state.event.challenges.filter((c) => c.claimed || c.progress >= c.target).map((c) => c.id)
    );
  } else if (action === 'rewards') {
    if (!collection.available) throw Errors.conflict('目前沒有可領取的揪團獎勵');
    row.beans += collection.available;
    const claimed = JSON.parse(row.reward_counts);
    for (const kind of rewardKinds) {
      claimed[kind] = (claimed[kind] ?? 0) + collection.pending[kind];
      collection.pending[kind] = 0;
    }
    row.reward_counts = JSON.stringify(claimed);
    for (const gift of hostGifts) {
      if (collection.counts.verifiedHost >= gift.goal && !state.decor.owned.includes(gift.id)) {
        state.decor.owned.push(gift.id);
      }
    }
    row.decor = JSON.stringify(state.decor);
    collection.available = 0;
  } else if (action === 'title') {
    const title = achievementIds.find((id) => id === body?.title);
    if (body?.title !== null && (!title || !hasAchievement(collection, title))) {
      throw Errors.validation('尚未解鎖這個稱號');
    }
    collection.title = row.title_id = title ?? null;
  } else if (action === 'upgrade') {
    const { cost } = farmLevels[row.level - 1];
    if (!cost) throw Errors.validation('莊園已達最高等級');
    if (row.beans < cost) throw Errors.validation('咖啡豆不足，請先收成或完成任務');
    row.beans -= cost;
    row.level++;
  } else if (action === 'harvest') {
    const crop = Math.floor(row.production_units / BEAN_UNITS);
    if (!crop) throw Errors.validation('咖啡豆還在生長中');
    row.production_units %= BEAN_UNITS;
    row.week_crop += crop;
    if (!state.completed.harvest) row.week_tasks++;
    row.beans += crop + (state.completed.harvest ? 0 : dailyRewards.harvest);
    row.harvest_day = day;
  } else if (action === 'checkin' || action === 'offers') {
    if (state.completed[action]) throw Errors.conflict('今天已完成這項任務');
    row.beans += dailyRewards[action];
    row.week_tasks++;
    if (action === 'checkin') row.checkin_day = day;
    else row.offers_day = day;
  }

  // Balance, production and rewards change together or the entire action is rejected.
  const repay = Math.min(row.debt, Math.max(0, row.beans - state.beans));
  row.debt -= repay;
  row.beans -= repay;
  const reason = action === 'buy' ? 'buy:' + String(body.item) : action;
  const saved = await c.env.DB.prepare(
    `UPDATE user_farms SET level = ?, beans = ?, production_units = ?, settled_at = ?,
       checkin_day = ?, harvest_day = ?, offers_day = ?, reward_counts = ?, title_id = ?, version = version + 1,
       week_start = ?, week_crop = ?, week_tasks = ?, week_claims = ?, decor = ?, debt=?, operation=?, claim_batch=?
     WHERE user_id = ? AND version = ? RETURNING *`
  )
    .bind(
      row.level,
      row.beans,
      row.production_units,
      now,
      row.checkin_day,
      row.harvest_day,
      row.offers_day,
      row.reward_counts,
      row.title_id,
      row.week_start,
      row.week_crop,
      row.week_tasks,
      row.week_claims,
      row.decor,
      row.debt,
      reason,
      awards.length ? JSON.stringify(awards) : null,
      userId,
      row.version
    )
    .first<FarmRow>();
  if (!saved) throw stale();
  return c.json({ data: snapshot(saved, now, collection) });
});

export default router;
