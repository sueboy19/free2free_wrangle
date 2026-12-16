-- Separate tables let the previous release continue running until the new Worker takes over.
-- All expiration values are Unix seconds. No raw JWTs or profile data are retained here.
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_jti TEXT NOT NULL,
  refresh_hash TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_sessions_expiry ON auth_sessions(expires_at);
CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);
CREATE TABLE login_states (
  state_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  browser_hash TEXT NOT NULL,
  client_challenge TEXT NOT NULL,
  provider_verifier TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_login_states_expiry ON login_states(expires_at);
CREATE TABLE login_codes (
  code_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_login_codes_expiry ON login_codes(expires_at);
