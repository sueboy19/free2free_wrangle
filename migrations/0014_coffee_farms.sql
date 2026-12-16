CREATE TABLE IF NOT EXISTS user_farms (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  beans INTEGER NOT NULL DEFAULT 0 CHECK (beans >= 0),
  production_units INTEGER NOT NULL CHECK (production_units >= 0),
  settled_at INTEGER NOT NULL,
  checkin_day TEXT,
  offers_day TEXT,
  harvest_day TEXT,
  version INTEGER NOT NULL DEFAULT 0
);
