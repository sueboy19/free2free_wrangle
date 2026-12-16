-- Only the current week's counters are needed. A mismatching week means zero.
ALTER TABLE user_farms ADD COLUMN week_start INTEGER NOT NULL DEFAULT 0;

ALTER TABLE user_farms ADD COLUMN week_crop INTEGER NOT NULL DEFAULT 0;

ALTER TABLE user_farms ADD COLUMN week_tasks INTEGER NOT NULL DEFAULT 0;

ALTER TABLE user_farms ADD COLUMN week_claims TEXT NOT NULL DEFAULT '[]';

ALTER TABLE user_farms ADD COLUMN farm_alias TEXT;

UPDATE user_farms SET farm_alias = hex(randomblob(4));

-- Also cover farms opened while the previous Worker version is still serving requests.
CREATE TRIGGER assign_farm_alias AFTER INSERT ON user_farms
WHEN NEW.farm_alias IS NULL
BEGIN
  UPDATE user_farms SET farm_alias = hex(randomblob(4)) WHERE user_id = NEW.user_id;
END;

CREATE INDEX idx_farm_week_crop ON user_farms (week_start, week_crop DESC, user_id);

CREATE INDEX idx_farm_level ON user_farms (level DESC, user_id);
