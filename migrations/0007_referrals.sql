ALTER TABLE users ADD COLUMN referral_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code
  ON users(referral_code) WHERE referral_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_telegram_id INTEGER NOT NULL,
  referred_telegram_id INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'rewarded')),
  referrer_reward INTEGER NOT NULL DEFAULT 0 CHECK (referrer_reward >= 0),
  invitee_reward INTEGER NOT NULL DEFAULT 0 CHECK (invitee_reward >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  rewarded_at TEXT,
  CHECK (referrer_telegram_id != referred_telegram_id),
  FOREIGN KEY (referrer_telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (referred_telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_status
  ON referrals(referrer_telegram_id, status);
