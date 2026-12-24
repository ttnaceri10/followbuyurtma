PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS wallets (
  telegram_id INTEGER PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  reference TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  UNIQUE(reference)
);

CREATE TABLE IF NOT EXISTS coin_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  upcoins INTEGER NOT NULL CHECK (upcoins > 0),
  stars INTEGER NOT NULL CHECK (stars > 0),
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL,
  package_id INTEGER,
  invoice_payload TEXT NOT NULL UNIQUE,
  telegram_charge_id TEXT UNIQUE,
  stars INTEGER NOT NULL,
  upcoins INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  refunded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  completed_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (package_id) REFERENCES coin_packages(id)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  telegram_id INTEGER NOT NULL,
  total_subscribers INTEGER NOT NULL CHECK (total_subscribers >= 1),
  per_subscriber_upcoins INTEGER NOT NULL CHECK (per_subscriber_upcoins >= 1),
  total_upcoins INTEGER NOT NULL,
  completed_subscribers INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  completed_at TEXT,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS order_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  telegram_name TEXT NOT NULL,
  telegram_id INTEGER,
  joined_at TEXT,
  verified_at TEXT,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE IF NOT EXISTS administrators (
  telegram_id INTEGER PRIMARY KEY,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_owner ON orders(telegram_id);
CREATE INDEX IF NOT EXISTS idx_subscribers_order ON order_subscribers(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_owner ON payments(telegram_id);
CREATE INDEX IF NOT EXISTS idx_transactions_owner ON transactions(telegram_id);

INSERT OR IGNORE INTO coin_packages (name, upcoins, stars, description, active)
VALUES
  ('Boshlang`ich', 100, 100, '100 UPcoin', 1),
  ('Kengaytirilgan', 500, 450, '500 UPcoin', 1),
  ('Professional', 1000, 800, '1000 UPcoin', 1);

INSERT OR IGNORE INTO administrators (telegram_id, role)
VALUES (6465879965, 'super_admin');
