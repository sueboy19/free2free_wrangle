-- Quotas are fixed at the later confirmation, not at claim time. Existing
-- encounters have no slot rows and keep the previous earning rules.
ALTER TABLE moderation_cases ADD COLUMN automated INTEGER NOT NULL DEFAULT 0;

CREATE TABLE farm_slots (
  user_id INTEGER NOT NULL, match_id INTEGER NOT NULL, partner INTEGER NOT NULL,
  confirmed INTEGER NOT NULL, day TEXT NOT NULL, eligible INTEGER NOT NULL,
  PRIMARY KEY(user_id,match_id,partner)
);

CREATE INDEX slot_days ON farm_slots(user_id,day,partner,eligible);

CREATE INDEX slot_frequency ON farm_slots(user_id,confirmed);

CREATE TRIGGER allocate_slots AFTER INSERT ON farm_encounters
WHEN NEW.verified=1 AND EXISTS(SELECT 1 FROM matches WHERE id=NEW.match_id AND host_confirmed_at IS NOT NULL)
BEGIN
  INSERT INTO farm_slots(user_id,match_id,partner,confirmed,day,eligible)
  SELECT who, NEW.match_id, other, ts, local_day,
    NOT EXISTS(SELECT 1 FROM farm_slots WHERE user_id=who AND day=local_day AND partner=other)
    AND (EXISTS(SELECT 1 FROM farm_slots WHERE user_id=who AND match_id=NEW.match_id AND eligible=1)
      OR (SELECT count(DISTINCT match_id) FROM farm_slots WHERE user_id=who AND day=local_day AND eligible=1)<3)
  FROM (SELECT NEW.host_id AS who, NEW.guest_id AS other UNION ALL SELECT NEW.guest_id,NEW.host_id)
  CROSS JOIN (SELECT ts,date(ts/1000,'unixepoch','+8 hours') AS local_day FROM
    (SELECT max(m.host_confirmed_at,p.confirmed_at) AS ts FROM matches m JOIN match_participants p ON p.match_id=m.id
      WHERE m.id=NEW.match_id AND p.user_id=NEW.guest_id));
  INSERT INTO moderation_cases(kind,match_id,reporter_id,counterpart_id,automated,reason)
    SELECT 'dispute',NEW.match_id,NEW.host_id,NEW.guest_id,1,'系統偵測到同一帳號於 10 分鐘內完成至少 3 團，請核對出席情形。'
    WHERE NOT EXISTS (SELECT 1 FROM moderation_cases WHERE match_id=NEW.match_id AND kind='dispute' AND status='open')
      AND EXISTS (SELECT 1 FROM farm_slots s WHERE s.match_id=NEW.match_id AND s.user_id IN (NEW.host_id,NEW.guest_id)
        AND (SELECT count(DISTINCT x.match_id) FROM farm_slots x
          WHERE x.user_id=s.user_id AND x.confirmed BETWEEN s.confirmed-600000 AND s.confirmed)>=3);
  INSERT INTO security_events(kind,action,status)
    SELECT 'rapid','揪團 #' || NEW.match_id,200 WHERE changes()=1;
END;

-- A case opened after the farm snapshot must invalidate an in-flight claim.
CREATE TRIGGER freeze_disputed_rewards AFTER INSERT ON moderation_cases
WHEN NEW.kind='dispute'
BEGIN
  UPDATE user_farms SET version=version+1 WHERE user_id IN (
    SELECT host_id FROM farm_encounters WHERE match_id=NEW.match_id
    UNION SELECT guest_id FROM farm_encounters WHERE match_id=NEW.match_id);
END;

CREATE VIEW farm_candidates AS
SELECT e.host_id AS user_id, e.guest_id AS partner,1 AS host,e.match_id,e.met_at,e.brand,e.mutual,e.verified,
  coalesce(s.eligible,1) AS eligible
FROM valid_farm_encounters e LEFT JOIN farm_slots s ON s.user_id=e.host_id AND s.match_id=e.match_id AND s.partner=e.guest_id
UNION ALL
SELECT e.guest_id,e.host_id,0,e.match_id,e.met_at,e.brand,e.mutual,e.verified,coalesce(s.eligible,1)
FROM valid_farm_encounters e LEFT JOIN farm_slots s ON s.user_id=e.guest_id AND s.match_id=e.match_id AND s.partner=e.host_id;

CREATE VIEW farm_payable AS
SELECT f.* FROM farm_candidates f WHERE eligible=1 AND NOT EXISTS (
  SELECT 1 FROM moderation_cases mc WHERE mc.match_id=f.match_id AND mc.kind='dispute' AND mc.status='open'
);

-- Award keys are unique per match, lifetime partner or first host. The source
-- match is retained so a dispute cannot consume another match's entitlement.
CREATE VIEW farm_award_sources AS
SELECT user_id,match_id,met_at,CASE WHEN host THEN 'host' ELSE 'guest' END AS kind,match_id AS ref FROM farm_payable
UNION ALL SELECT user_id,match_id,met_at,CASE WHEN host THEN 'verifiedHost' ELSE 'verifiedGuest' END,match_id FROM farm_payable WHERE verified=1
UNION ALL SELECT user_id,match_id,met_at,'mutual',match_id FROM farm_payable WHERE mutual=1
UNION ALL SELECT user_id,match_id,met_at,'firstHost',0 FROM farm_payable WHERE host=1
UNION ALL SELECT user_id,match_id,met_at,'friend',partner FROM farm_payable;

CREATE TABLE farm_paid (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, ref INTEGER NOT NULL,
  match_id INTEGER NOT NULL, amount INTEGER NOT NULL, target INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id,kind,ref)
);

CREATE INDEX paid_source ON farm_paid(match_id,user_id);

-- Previously only counters existed. Map them to the oldest eligible awards,
-- including disputed history, without issuing another credit.
INSERT INTO farm_paid(user_id,kind,ref,match_id,amount)
WITH historical AS (
  SELECT user_id,match_id,CASE WHEN host THEN 'host' ELSE 'guest' END AS kind,match_id AS ref FROM farm_candidates
  UNION ALL SELECT user_id,match_id,CASE WHEN host THEN 'verifiedHost' ELSE 'verifiedGuest' END,match_id FROM farm_candidates WHERE verified=1
  UNION ALL SELECT user_id,match_id,'mutual',match_id FROM farm_candidates WHERE mutual=1
  UNION ALL SELECT user_id,match_id,'firstHost',0 FROM farm_candidates WHERE host=1
  UNION ALL SELECT user_id,match_id,'friend',partner FROM farm_candidates
), ranked AS (
  SELECT user_id,kind,ref,min(match_id) AS source,
    row_number() OVER (PARTITION BY user_id,kind ORDER BY min(match_id),ref) AS n
  FROM historical GROUP BY user_id,kind,ref
)
SELECT r.user_id,r.kind,r.ref,r.source,
  CASE r.kind WHEN 'host' THEN 150 WHEN 'guest' THEN 100 WHEN 'verifiedHost' THEN 350
    WHEN 'verifiedGuest' THEN 50 WHEN 'mutual' THEN 20 WHEN 'firstHost' THEN 30 ELSE 50 END
FROM ranked r JOIN user_farms f ON f.user_id=r.user_id
WHERE r.n<=coalesce(json_extract(f.reward_counts,'$.'||r.kind),0);

-- week_start is Monday at midnight in Taiwan. The third festival needs two visits.
INSERT INTO farm_paid(user_id,kind,ref,match_id,amount,target)
  SELECT user_id,'event',week_start,0,80,
    CASE WHEN ((week_start-316800000)/604800000)%3=2 THEN 2 ELSE 1 END
  FROM user_farms WHERE EXISTS(SELECT 1 FROM json_each(week_claims) WHERE value='matches');

ALTER TABLE user_farms ADD COLUMN debt INTEGER NOT NULL DEFAULT 0 CHECK(debt>=0);

ALTER TABLE user_farms ADD COLUMN operation TEXT NOT NULL DEFAULT 'opening';

ALTER TABLE user_farms ADD COLUMN claim_batch TEXT;

CREATE TABLE bean_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL, delta INTEGER NOT NULL, balance INTEGER NOT NULL, debt INTEGER NOT NULL,
  match_id INTEGER, created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX bean_history ON bean_ledger(user_id,id DESC);

INSERT INTO bean_ledger(user_id,reason,delta,balance,debt)
  SELECT user_id,'opening',beans,beans,0 FROM user_farms;

CREATE TRIGGER opening_beans AFTER INSERT ON user_farms WHEN NEW.beans>0
BEGIN
  INSERT INTO bean_ledger(user_id,reason,delta,balance,debt)
    VALUES(NEW.user_id,'opening',NEW.beans,NEW.beans,0);
END;

CREATE TRIGGER register_awards AFTER UPDATE OF claim_batch ON user_farms
WHEN NEW.claim_batch IS NOT NULL
BEGIN
  INSERT INTO farm_paid(user_id,kind,ref,match_id,amount,target)
  SELECT NEW.user_id,json_extract(value,'$.kind'),json_extract(value,'$.ref'),json_extract(value,'$.match_id'),
    json_extract(value,'$.amount'),coalesce(json_extract(value,'$.target'),0) FROM json_each(NEW.claim_batch);
  UPDATE user_farms SET claim_batch=NULL WHERE user_id=NEW.user_id;
END;

CREATE TRIGGER record_beans AFTER UPDATE OF beans,debt ON user_farms
WHEN NEW.beans<>OLD.beans OR NEW.debt<>OLD.debt
BEGIN
  INSERT INTO bean_ledger(user_id,reason,delta,balance,debt,match_id)
    VALUES(NEW.user_id,NEW.operation,NEW.beans-OLD.beans+OLD.debt-NEW.debt,NEW.beans,NEW.debt,
      CASE WHEN NEW.operation LIKE 'reversal:%' THEN CAST(substr(NEW.operation,10) AS INTEGER) END);
END;

DROP TRIGGER credit_friend_tree;

CREATE TRIGGER credit_friend_tree AFTER UPDATE OF low_paid,high_paid ON friend_trees
WHEN NEW.low_paid>OLD.low_paid OR NEW.high_paid>OLD.high_paid
BEGIN
  UPDATE user_farms SET
    beans=beans+max(0,(NEW.low_paid-OLD.low_paid+NEW.high_paid-OLD.high_paid)-debt),
    debt=max(0,debt-(NEW.low_paid-OLD.low_paid+NEW.high_paid-OLD.high_paid)),
    version=version+1,operation='tree'
  WHERE (user_id=NEW.low_id AND NEW.low_paid>OLD.low_paid)
    OR (user_id=NEW.high_id AND NEW.high_paid>OLD.high_paid);
END;

-- A single invalidation may reverse several rewards and a weekly milestone.
-- Apply the full amount even if some of the beans have already been spent.
CREATE TABLE farm_reversals (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id INTEGER NOT NULL, amount INTEGER NOT NULL, week INTEGER,
  PRIMARY KEY(user_id,match_id)
);

CREATE TRIGGER settle_reversal AFTER INSERT ON farm_reversals
BEGIN
  UPDATE user_farms SET beans=max(0,beans-NEW.amount),debt=debt+max(0,NEW.amount-beans),
    operation='reversal:'||NEW.match_id,
    week_claims=CASE WHEN week_start=NEW.week THEN
      (SELECT json_group_array(value) FROM json_each(week_claims) WHERE value<>'matches') ELSE week_claims END
    WHERE user_id=NEW.user_id;
  DELETE FROM farm_paid WHERE user_id=NEW.user_id AND
    (match_id=NEW.match_id OR (kind='event' AND ref=NEW.week));
END;

CREATE TRIGGER reverse_invalid_awards AFTER UPDATE OF completion_invalid ON matches
WHEN NEW.completion_invalid=1 AND OLD.completion_invalid=0
BEGIN
  INSERT INTO farm_reversals(user_id,match_id,amount,week)
    SELECT p.user_id,NEW.id,sum(p.amount),max(CASE WHEN p.kind='event' THEN p.ref END)
    FROM farm_paid p
    WHERE p.match_id=NEW.id OR (p.kind='event' AND EXISTS (
      SELECT 1 FROM farm_encounters f WHERE f.match_id=NEW.id AND p.user_id IN (f.host_id,f.guest_id)
        AND f.met_at>=p.ref AND f.met_at<p.ref+604800000)
      AND (SELECT count(DISTINCT f.match_id) FROM farm_candidates f WHERE f.user_id=p.user_id
        AND f.eligible=1 AND f.met_at>=p.ref AND f.met_at<p.ref+604800000)<p.target)
    GROUP BY p.user_id;
END;
