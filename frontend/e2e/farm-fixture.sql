-- Only the disposable browser database uses this account and its completed history.
INSERT INTO users (id, social_id, social_provider, name, email)
VALUES (4, 'farm_visitor', 'facebook', '小晴', 'farm@example.test');

WITH examples(id, brand, hour) AS (
  VALUES (1,'7-11','01'),(2,'7-11','01'),(3,'7-11','06'),(4,'7-11','06'),
         (5,'7-11','06'),(6,'familymart','06'),(7,'pxmart','06')
)
INSERT INTO matches (id, activity_id, organizer_id, match_time, activity_snapshot)
SELECT id, 1, CASE WHEN id = 1 THEN 4 ELSE 3 END,
       '2025-01-0' || id || 'T' || hour || ':00:00.000Z',
       json_object('store_brand', brand, 'title', '莊園咖啡聚會')
FROM examples;

INSERT INTO match_participants (match_id, user_id, status, joined_at)
SELECT id, CASE WHEN organizer_id = 4 THEN 3 ELSE 4 END, 'approved', '2024-12-01'
FROM matches WHERE id BETWEEN 1 AND 7;

UPDATE matches SET status = 'completed' WHERE id BETWEEN 1 AND 7;
INSERT INTO farm_encounters (match_id,host_id,guest_id,met_at,brand)
SELECT match_id,host_id,guest_id,met_at,brand FROM farm_completed_pairs WHERE match_id BETWEEN 1 AND 7;

INSERT INTO reviews (match_id, reviewer_id, reviewee_id, score, created_at)
VALUES (1, 3, 4, 4, '2025-01-01'), (1, 4, 3, 5, '2025-01-01');

-- Separate accounts with a mature tree for independent harvest tests.
INSERT INTO users (id, social_id, social_provider, name, email) VALUES
  (5, 'tree_grower', 'facebook', '小雨', 'grower@example.test'),
  (6, 'tree_friend', 'facebook', '阿哲', 'friend@example.test');
INSERT INTO farm_encounters (match_id, host_id, guest_id, met_at, brand)
VALUES (81, 5, 6, 1735702800000, '7-11'),(82, 6, 5, 1736307600000, 'familymart');
INSERT INTO friend_trees (low_id, high_id, generation, state, initiator, started_at, water_points, high_greeting, high_greeted)
VALUES (5, 6, 'fixture-tree', 'active', 5, 1735702900000, 80, 'thanks', date('now', '+8 hours'));

-- Keep the leaderboard independent of the other browser accounts.
INSERT INTO users (id, social_id, social_provider, name, email) VALUES
  (7, 'festival_grower', 'facebook', '小夏', 'summer@example.test'),
  (8, 'festival_friend', 'facebook', '小秋', 'autumn@example.test'),
  (9, 'festival_neighbor', 'facebook', '小冬', 'winter@example.test'),
  (10, 'festival_host', 'facebook', '小春', 'spring@example.test');
INSERT INTO farm_encounters (match_id, host_id, guest_id, met_at, brand)
VALUES (83, 8, 7, 1735702800000, '7-11');
INSERT INTO friend_trees (low_id, high_id, generation, state, initiator, started_at)
VALUES (7, 8, 'week-tree', 'active', 7, 1735702900000);
WITH farms(id, level, crop, alias) AS (
  VALUES (7, 4, 118, 'AB581B67'),(8, 3, 92, '31FF1990'),(9, 6, 365, '2C13D804'),(10, 5, 246, 'EB9083C9')
)
INSERT INTO user_farms (user_id, level, production_units, settled_at, week_start, week_crop, week_tasks, farm_alias)
SELECT id, level, 0, unixepoch() * 1000,
  unixepoch('now', '+8 hours', 'start of day', '-6 days', 'weekday 1', '-8 hours') * 1000,
  crop, 2, alias FROM farms;

-- Dedicated shop accounts, separate from the ranking and upgrade fixtures.
INSERT INTO users (id, social_id, social_provider, name, email) VALUES
  (11, 'decor_owner', 'facebook', '小葵', 'owner@example.test'),
  (12, 'decor_new', 'facebook', '阿豆', 'starter@example.test');
INSERT INTO user_farms (user_id, level, beans, production_units, settled_at, decor)
VALUES (11, 5, 500, 64800000, unixepoch() * 1000,
  '{"owned":["mint","blossom","cart","shiba"],"placed":{"roof":"mint","garden":"blossom","fence":"cart","path":"shiba"}}');

-- Two prior verified matches, then one meeting awaiting both confirmations.
INSERT INTO users (id,social_id,social_provider,name,email,is_admin)
VALUES (15,'security_admin','facebook','資安管理員','security@example.test',1);
INSERT INTO users (id, social_id, social_provider, name, email) VALUES
  (13, 'host_hero', 'facebook', '小珈', 'hero@example.test'),
  (14, 'host_guest', 'facebook', '小葉', 'visitor@example.test');
INSERT INTO farm_encounters (match_id, host_id, guest_id, met_at, brand, verified)
VALUES (84,13,14,1735702800000,'7-11',1),(85,13,14,1736307600000,'7-11',1);
INSERT INTO matches (id, activity_id, organizer_id, match_time, activity_snapshot,meeting_city,meeting_district)
VALUES (8,1,13,'2025-02-08T02:00:00.000Z',json_object('store_brand','7-11','title','週末咖啡時光'),'臺北市','中正區');
INSERT INTO match_participants (match_id,user_id,status,joined_at)
VALUES (8,14,'approved','2025-02-01T00:00:00Z');
