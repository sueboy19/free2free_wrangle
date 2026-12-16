CREATE TABLE friend_trees (
  low_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  high_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','active','closed')),
  initiator INTEGER NOT NULL,
  started_at INTEGER,
  water_points INTEGER NOT NULL DEFAULT 0,
  low_water TEXT,
  high_water TEXT,
  low_paid INTEGER NOT NULL DEFAULT 0,
  high_paid INTEGER NOT NULL DEFAULT 0,
  low_greeting TEXT,
  high_greeting TEXT,
  low_greeted TEXT,
  high_greeted TEXT,
  shared_match INTEGER REFERENCES matches(id) ON DELETE SET NULL,
  shared_by INTEGER,
  shared_day TEXT,
  CHECK (low_id < high_id AND initiator IN (low_id, high_id)),
  PRIMARY KEY (low_id, high_id)
);

CREATE INDEX idx_friend_trees_high ON friend_trees (high_id);

-- The claim marker and the individual wallet credit must succeed together.
CREATE TRIGGER credit_friend_tree AFTER UPDATE OF low_paid, high_paid ON friend_trees
WHEN NEW.low_paid > OLD.low_paid OR NEW.high_paid > OLD.high_paid
BEGIN
  UPDATE user_farms SET beans = beans + CASE WHEN user_id = NEW.low_id
    THEN NEW.low_paid - OLD.low_paid ELSE NEW.high_paid - OLD.high_paid END,
    version = version + 1
  WHERE (user_id = NEW.low_id AND NEW.low_paid > OLD.low_paid)
     OR (user_id = NEW.high_id AND NEW.high_paid > OLD.high_paid);
END;
