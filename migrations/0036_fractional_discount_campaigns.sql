DROP INDEX IF EXISTS idx_discount_campaigns_active;
ALTER TABLE discount_campaigns RENAME TO discount_campaigns_legacy;

CREATE TABLE discount_campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  discount_percent REAL NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped', 'ended')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

INSERT INTO discount_campaigns
  (id, title, discount_percent, starts_at, ends_at, status, created_by, created_at)
SELECT id, title, discount_percent, starts_at, ends_at, status, created_by, created_at
FROM discount_campaigns_legacy;

DROP TABLE discount_campaigns_legacy;
CREATE INDEX idx_discount_campaigns_active
  ON discount_campaigns(status, starts_at, ends_at);
