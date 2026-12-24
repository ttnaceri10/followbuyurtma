CREATE TABLE IF NOT EXISTS order_drafts (
  telegram_id INTEGER PRIMARY KEY,
  step TEXT NOT NULL CHECK (step IN ('channel', 'per_coin', 'subscribers', 'payment')),
  channel_username TEXT,
  per_subscriber_upcoins INTEGER,
  subscribers INTEGER,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS stars_order_payments (
  invoice_payload TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  channel_username TEXT NOT NULL,
  subscribers INTEGER NOT NULL CHECK (subscribers >= 1),
  per_subscriber_upcoins INTEGER NOT NULL CHECK (per_subscriber_upcoins >= 1),
  total_upcoins INTEGER NOT NULL CHECK (total_upcoins >= 1),
  stars INTEGER NOT NULL CHECK (stars >= 1),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'cancelled')),
  telegram_charge_id TEXT UNIQUE,
  order_public_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  completed_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (order_public_id) REFERENCES orders(public_id)
);

CREATE INDEX IF NOT EXISTS idx_stars_order_payments_owner
  ON stars_order_payments(telegram_id, status);
