ALTER TABLE orders ADD COLUMN penalty_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN penalty_percent INTEGER NOT NULL DEFAULT 120;
ALTER TABLE orders ADD COLUMN penalty_destination TEXT NOT NULL DEFAULT 'extend'
  CHECK (penalty_destination IN ('extend', 'owner'));

ALTER TABLE order_subscribers ADD COLUMN reward_upcoins INTEGER;
ALTER TABLE order_subscribers ADD COLUMN left_at TEXT;
ALTER TABLE order_subscribers ADD COLUMN rejoined_at TEXT;
ALTER TABLE order_subscribers ADD COLUMN penalty_due_at TEXT;
ALTER TABLE order_subscribers ADD COLUMN penalty_applied INTEGER NOT NULL DEFAULT 0;
