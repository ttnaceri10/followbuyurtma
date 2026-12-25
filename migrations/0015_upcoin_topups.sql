CREATE TABLE IF NOT EXISTS upcoin_prices (
  currency TEXT PRIMARY KEY CHECK (currency IN ('XTR', 'UZS', 'USD')),
  amount_per_upcoin INTEGER NOT NULL DEFAULT 0 CHECK (amount_per_upcoin >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO upcoin_prices (currency, amount_per_upcoin)
VALUES ('XTR', 0), ('UZS', 100), ('USD', 0);

CREATE TABLE IF NOT EXISTS admin_payment_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  currency TEXT NOT NULL CHECK (currency IN ('UZS', 'USD')),
  card_number TEXT NOT NULL,
  cardholder TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_payment_cards_method
  ON admin_payment_cards(currency, active);

CREATE TABLE IF NOT EXISTS upcoin_payment_requests (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('UZS', 'USD')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  upcoins INTEGER NOT NULL CHECK (upcoins > 0),
  card_last4 TEXT NOT NULL CHECK (length(card_last4) = 4),
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by INTEGER,
  decision_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  decided_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (decided_by) REFERENCES users(telegram_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_upcoin_requests_one_pending_per_user
  ON upcoin_payment_requests(telegram_id) WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_upcoin_requests_admin_list
  ON upcoin_payment_requests(status, created_at DESC);
