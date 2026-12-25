ALTER TABLE users ADD COLUMN deleted_at TEXT;
ALTER TABLE users ADD COLUMN bot_started_at TEXT;

CREATE TABLE IF NOT EXISTS promo_redemptions (
  id TEXT PRIMARY KEY,
  promo_code_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  reward_type TEXT NOT NULL
    CHECK (reward_type IN ('upcoins', 'discount_percent', 'gift')),
  reward_value INTEGER,
  gift_description TEXT,
  status TEXT NOT NULL
    CHECK (status IN ('pending', 'consumed', 'applied')),
  redeemed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  consumed_at TEXT,
  UNIQUE (promo_code_id, telegram_id),
  FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user_status
  ON promo_redemptions(telegram_id, status);

CREATE TABLE IF NOT EXISTS quiz_games (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  question_image_data TEXT,
  choices_json TEXT NOT NULL,
  correct_choice_index INTEGER NOT NULL CHECK (correct_choice_index >= 0),
  reward_upcoins INTEGER NOT NULL CHECK (reward_upcoins > 0),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'draft')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_games_status_created
  ON quiz_games(status, created_at DESC);

CREATE TABLE IF NOT EXISTS quiz_winners (
  game_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  reward_upcoins INTEGER NOT NULL CHECK (reward_upcoins > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (game_id, telegram_id),
  FOREIGN KEY (game_id) REFERENCES quiz_games(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS telegram_id_changes (
  owner_telegram_id INTEGER PRIMARY KEY,
  new_telegram_id INTEGER NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

ALTER TABLE orders ADD COLUMN discount_upcoins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN charged_upcoins INTEGER NOT NULL DEFAULT 0;
UPDATE orders SET charged_upcoins = total_upcoins WHERE charged_upcoins = 0;

ALTER TABLE stars_order_payments ADD COLUMN discount_upcoins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stars_order_payments ADD COLUMN discount_percent INTEGER NOT NULL DEFAULT 0;

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'games.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'games.manage'
  );
