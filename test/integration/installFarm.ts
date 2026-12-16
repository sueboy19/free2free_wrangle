import farms from '../../migrations/0014_coffee_farms.sql?raw';
import collection from '../../migrations/0015_farm_rewards.sql?raw';
import trees from '../../migrations/0016_friend_trees.sql?raw';
import events from '../../migrations/0017_farm_events.sql?raw';
import decor from '../../migrations/0018_farm_decor.sql?raw';
import confirmations from '../../migrations/0019_verified_matches.sql?raw';
import limits from '../../migrations/0022_farm_limits.sql?raw';

export async function installFarm(db: D1Database) {
  for (const sql of [farms, collection, trees, events, decor, confirmations, limits]) {
    await db.batch(sql.trim().split(/;\r?\n\r?\n/).map(s => db.prepare(s)));
  }
}
