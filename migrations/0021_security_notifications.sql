CREATE TABLE security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  action TEXT NOT NULL,
  actor INTEGER,
  status INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  bucket TEXT UNIQUE
);
CREATE INDEX security_expiry ON security_events(created_at);
CREATE TABLE security_reads (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_id INTEGER NOT NULL
);
CREATE INDEX login_codes_user ON login_codes(user_id);
CREATE INDEX security_actor_time ON security_events(actor,created_at);
