ALTER TABLE reviews ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1));

CREATE TABLE moderation_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('review', 'dispute')),
  match_id INTEGER NOT NULL REFERENCES matches(id),
  review_id INTEGER REFERENCES reviews(id),
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  counterpart_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (reporter_id <> counterpart_id),
  CHECK ((kind = 'review' AND review_id IS NOT NULL) OR (kind = 'dispute' AND review_id IS NULL))
);

CREATE INDEX idx_moderation_cases_match ON moderation_cases (match_id);
CREATE INDEX idx_moderation_cases_review ON moderation_cases (review_id);
CREATE INDEX idx_moderation_cases_status ON moderation_cases (status, id);
CREATE INDEX idx_moderation_cases_reporter ON moderation_cases (reporter_id);
CREATE INDEX idx_moderation_cases_counterpart ON moderation_cases (counterpart_id);
CREATE UNIQUE INDEX idx_moderation_cases_open_review ON moderation_cases (review_id)
  WHERE kind = 'review' AND status = 'open';
CREATE UNIQUE INDEX idx_moderation_cases_open_dispute
  ON moderation_cases (match_id, min(reporter_id, counterpart_id), max(reporter_id, counterpart_id))
  WHERE kind = 'dispute' AND status = 'open';

CREATE TABLE moderation_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES moderation_cases(id),
  admin_id INTEGER NOT NULL REFERENCES users(id),
  review_id INTEGER REFERENCES reviews(id),
  case_version INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('keep', 'hide', 'restore', 'resolve')),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (case_id, case_version)
);

CREATE INDEX idx_moderation_actions_review ON moderation_actions (review_id);

CREATE TABLE moderation_notice_reads (
  action_id INTEGER NOT NULL REFERENCES moderation_actions(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (action_id, user_id)
);
