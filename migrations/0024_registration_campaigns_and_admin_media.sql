ALTER TABLE announcements ADD COLUMN image_data TEXT;
ALTER TABLE spinner_rewards ADD COLUMN promo_mode TEXT NOT NULL DEFAULT 'multi'
  CHECK (promo_mode IN ('multi', 'single'));

CREATE TABLE IF NOT EXISTS spinner_promo_claims (
  promo_code_id TEXT PRIMARY KEY,
  reward_id TEXT NOT NULL UNIQUE,
  telegram_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id),
  FOREIGN KEY (reward_id) REFERENCES spinner_rewards(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS registration_campaigns (
  id TEXT PRIMARY KEY,
  owner_telegram_id INTEGER NOT NULL,
  integration TEXT NOT NULL CHECK (integration IN ('partner_bot', 'website')),
  title TEXT NOT NULL,
  target_url TEXT NOT NULL,
  reward_upcoins INTEGER NOT NULL CHECK (reward_upcoins > 0),
  target_registrations INTEGER NOT NULL CHECK (target_registrations > 0),
  completed_registrations INTEGER NOT NULL DEFAULT 0
    CHECK (completed_registrations >= 0),
  remaining_upcoins INTEGER NOT NULL CHECK (remaining_upcoins >= 0),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (owner_telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_registration_campaigns_status
  ON registration_campaigns(status, integration, created_at DESC);

CREATE TABLE IF NOT EXISTS registration_campaign_claims (
  campaign_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  integration TEXT NOT NULL CHECK (integration IN ('partner_bot', 'website')),
  reward_upcoins INTEGER NOT NULL CHECK (reward_upcoins > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (campaign_id, telegram_id),
  UNIQUE (integration, telegram_id),
  FOREIGN KEY (campaign_id) REFERENCES registration_campaigns(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TRIGGER IF NOT EXISTS refund_registration_campaign_on_cancel
AFTER UPDATE OF status ON registration_campaigns
WHEN OLD.status = 'active' AND NEW.status = 'cancelled'
BEGIN
  UPDATE wallets
  SET balance = balance + OLD.remaining_upcoins,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE telegram_id = OLD.owner_telegram_id AND OLD.remaining_upcoins > 0;

  INSERT INTO transactions (telegram_id, amount, type, reference)
  SELECT OLD.owner_telegram_id, OLD.remaining_upcoins,
         'registration_campaign_refund', 'registration_campaign_refund:' || OLD.id
  WHERE OLD.remaining_upcoins > 0;

  UPDATE registration_campaigns
  SET remaining_upcoins = 0
  WHERE id = NEW.id;
END;

INSERT OR IGNORE INTO settings (key, value)
SELECT 'periodic_' || period || '_upcoins_min', value
FROM settings
CROSS JOIN (
  SELECT 'daily' AS period, 'periodic_daily_upcoins' AS legacy_key
  UNION ALL SELECT 'weekly', 'periodic_weekly_upcoins'
  UNION ALL SELECT 'monthly', 'periodic_monthly_upcoins'
  UNION ALL SELECT 'yearly', 'periodic_yearly_upcoins'
) AS legacy
WHERE settings.key = legacy.legacy_key;

INSERT OR IGNORE INTO settings (key, value)
SELECT 'periodic_' || period || '_upcoins_max', value
FROM settings
CROSS JOIN (
  SELECT 'daily' AS period, 'periodic_daily_upcoins' AS legacy_key
  UNION ALL SELECT 'weekly', 'periodic_weekly_upcoins'
  UNION ALL SELECT 'monthly', 'periodic_monthly_upcoins'
  UNION ALL SELECT 'yearly', 'periodic_yearly_upcoins'
) AS legacy
WHERE settings.key = legacy.legacy_key;
