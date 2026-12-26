CREATE TABLE IF NOT EXISTS integration_reward_claims (
  integration TEXT NOT NULL CHECK (integration IN ('partner_bot', 'website')),
  telegram_id INTEGER NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (integration, telegram_id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('partner_bot_registration_upcoins', '0'),
  ('website_registration_upcoins', '0'),
  ('website_registration_api_url', '');
