ALTER TABLE users ADD COLUMN sound_enabled INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS spinner_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  scheduled_at TEXT,
  send_on_new_user INTEGER NOT NULL DEFAULT 0,
  send_on_referral INTEGER NOT NULL DEFAULT 0,
  send_on_premium INTEGER NOT NULL DEFAULT 0,
  allow_repeat INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO spinner_settings
  (id, allow_repeat)
VALUES (1, 1);

CREATE TABLE IF NOT EXISTS spinner_rewards (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  reward_type TEXT NOT NULL CHECK (reward_type IN ('upcoins', 'promo', 'spin_again')),
  upcoins INTEGER NOT NULL DEFAULT 0 CHECK (upcoins >= 0),
  promo_code_id TEXT,
  weight INTEGER NOT NULL CHECK (weight >= 1),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id)
);

CREATE TABLE IF NOT EXISTS spinner_issues (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  telegram_id INTEGER NOT NULL,
  spins_remaining INTEGER NOT NULL DEFAULT 1 CHECK (spins_remaining >= 0),
  source TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS spinner_spins (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  reward_id TEXT NOT NULL,
  reward_type TEXT NOT NULL,
  reward_value TEXT,
  spun_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (issue_id) REFERENCES spinner_issues(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (reward_id) REFERENCES spinner_rewards(id)
);

CREATE INDEX IF NOT EXISTS idx_spinner_issues_user
  ON spinner_issues(telegram_id, created_at DESC);
