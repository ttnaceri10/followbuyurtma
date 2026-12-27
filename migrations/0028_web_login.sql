CREATE TABLE IF NOT EXISTS web_login_challenges (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  code_hash TEXT NOT NULL CHECK (length(code_hash) = 64),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  consumed_at TEXT,
  request_ip_hash TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_web_login_challenges_user_created
  ON web_login_challenges(telegram_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_web_login_challenges_ip_created
  ON web_login_challenges(request_ip_hash, created_at DESC);
