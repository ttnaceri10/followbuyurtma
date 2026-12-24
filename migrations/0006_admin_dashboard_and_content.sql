ALTER TABLE users ADD COLUMN id INTEGER;
UPDATE users SET id = rowid WHERE id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_internal_id ON users(id);

ALTER TABLE users ADD COLUMN last_seen_at TEXT;
CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at);

ALTER TABLE users ADD COLUMN nickname TEXT;
UPDATE users SET nickname = first_name WHERE nickname IS NULL;

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at TEXT,
  ends_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_events_status ON events(status, ends_at);

CREATE TABLE IF NOT EXISTS promo_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  reward_type TEXT NOT NULL
    CHECK (reward_type IN ('upcoins', 'discount_percent', 'gift')),
  reward_value INTEGER,
  gift_description TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled')),
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CHECK (
    (reward_type = 'gift' AND gift_description IS NOT NULL AND length(trim(gift_description)) > 0)
    OR
    (reward_type = 'upcoins' AND reward_value > 0)
    OR
    (reward_type = 'discount_percent' AND reward_value BETWEEN 1 AND 100)
  ),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_status ON promo_codes(status, created_at);

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'dashboard.view')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'dashboard.view'
  );

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'users.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'users.manage'
  );

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'coins.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'coins.manage'
  );

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'events.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'events.manage'
  );

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'promocodes.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'promocodes.manage'
  );
