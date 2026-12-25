ALTER TABLE order_subscribers ADD COLUMN leave_notice_at TEXT;
ALTER TABLE quiz_games ADD COLUMN game_type TEXT NOT NULL DEFAULT 'quiz'
  CHECK (game_type IN ('quiz', 'true_false'));

ALTER TABLE contests
  ADD COLUMN reward_mode TEXT NOT NULL DEFAULT 'same'
    CHECK (reward_mode IN ('same', 'per_place'));
ALTER TABLE contests ADD COLUMN common_reward_type TEXT NOT NULL DEFAULT 'upcoins'
  CHECK (common_reward_type IN ('upcoins', 'gift'));
ALTER TABLE contests ADD COLUMN common_reward_upcoins INTEGER NOT NULL DEFAULT 0
  CHECK (common_reward_upcoins >= 0);
ALTER TABLE contests ADD COLUMN common_reward_description TEXT;

CREATE TABLE IF NOT EXISTS contest_prizes (
  contest_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position > 0),
  reward_type TEXT NOT NULL CHECK (reward_type IN ('upcoins', 'gift')),
  reward_upcoins INTEGER NOT NULL DEFAULT 0 CHECK (reward_upcoins >= 0),
  description TEXT,
  PRIMARY KEY (contest_id, position),
  FOREIGN KEY (contest_id) REFERENCES contests(id) ON DELETE CASCADE
);

ALTER TABLE contest_winners ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'upcoins'
  CHECK (reward_type IN ('upcoins', 'gift'));
ALTER TABLE contest_winners ADD COLUMN reward_upcoins INTEGER NOT NULL DEFAULT 0
  CHECK (reward_upcoins >= 0);
ALTER TABLE contest_winners ADD COLUMN reward_description TEXT;

CREATE TABLE IF NOT EXISTS scheduled_coin_rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL,
  reward_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (telegram_id, reward_type, period_key),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS discount_campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  discount_percent INTEGER NOT NULL CHECK (discount_percent BETWEEN 1 AND 100),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped', 'ended')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);
CREATE INDEX IF NOT EXISTS idx_discount_campaigns_active
  ON discount_campaigns(status, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS premium_plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  daily_upcoins INTEGER NOT NULL DEFAULT 0 CHECK (daily_upcoins >= 0),
  referrer_upcoins INTEGER NOT NULL DEFAULT 0 CHECK (referrer_upcoins >= 0),
  invitee_upcoins INTEGER NOT NULL DEFAULT 0 CHECK (invitee_upcoins >= 0),
  stars_price INTEGER NOT NULL DEFAULT 0 CHECK (stars_price >= 0),
  uzs_price INTEGER NOT NULL DEFAULT 0 CHECK (uzs_price >= 0),
  usd_price_minor INTEGER NOT NULL DEFAULT 0 CHECK (usd_price_minor >= 0),
  first_order_discount_percent INTEGER NOT NULL DEFAULT 0
    CHECK (first_order_discount_percent BETWEEN 0 AND 100),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS premium_memberships (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  plan_id TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  first_order_discount_used INTEGER NOT NULL DEFAULT 0
    CHECK (first_order_discount_used IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (plan_id) REFERENCES premium_plans(id)
);
CREATE INDEX IF NOT EXISTS idx_premium_memberships_user_expiry
  ON premium_memberships(telegram_id, status, expires_at);

CREATE TABLE IF NOT EXISTS premium_payment_requests (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  plan_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('UZS', 'USD')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  card_last4 TEXT NOT NULL CHECK (length(card_last4) = 4),
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  decided_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (plan_id) REFERENCES premium_plans(id),
  FOREIGN KEY (decided_by) REFERENCES users(telegram_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_premium_requests_one_pending_user
  ON premium_payment_requests(telegram_id) WHERE status = 'pending';

ALTER TABLE payments ADD COLUMN payment_type TEXT NOT NULL DEFAULT 'upcoin'
  CHECK (payment_type IN ('upcoin', 'premium'));
ALTER TABLE payments ADD COLUMN premium_plan_id TEXT
  REFERENCES premium_plans(id);
ALTER TABLE stars_order_payments ADD COLUMN discount_source TEXT NOT NULL DEFAULT ''
  CHECK (discount_source IN ('', 'campaign', 'promo', 'premium'));
ALTER TABLE stars_order_payments ADD COLUMN discount_reference_id TEXT;

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('referral_invitee_min', '1'),
  ('referral_invitee_max', '5'),
  ('referral_referrer_upcoins', '2'),
  ('periodic_daily_upcoins', '0'),
  ('periodic_weekly_upcoins', '0'),
  ('periodic_monthly_upcoins', '0'),
  ('periodic_yearly_upcoins', '0');

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'rewards.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'rewards.manage'
  );
UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'premium.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'premium.manage'
  );
