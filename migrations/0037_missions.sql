CREATE TABLE missions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 100),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  event_type TEXT NOT NULL
    CHECK (event_type IN ('order_subscribers', 'verified_subscriptions', 'upcoin_purchases')),
  target_count INTEGER NOT NULL CHECK (target_count BETWEEN 1 AND 1000000),
  reward_type TEXT NOT NULL CHECK (reward_type IN ('spinner', 'upcoins', 'promo')),
  reward_upcoins INTEGER NOT NULL DEFAULT 0 CHECK (reward_upcoins >= 0),
  reward_promo_code_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  starts_at TEXT,
  ends_at TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CHECK (
    (reward_type = 'upcoins' AND reward_upcoins > 0 AND reward_promo_code_id IS NULL)
    OR (reward_type = 'promo' AND reward_upcoins = 0 AND reward_promo_code_id IS NOT NULL)
    OR (reward_type = 'spinner' AND reward_upcoins = 0 AND reward_promo_code_id IS NULL)
  ),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id),
  FOREIGN KEY (reward_promo_code_id) REFERENCES promo_codes(id)
);

CREATE TABLE mission_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mission_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  event_reference TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (mission_id, telegram_id, event_reference),
  FOREIGN KEY (mission_id) REFERENCES missions(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE mission_progress (
  mission_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  progress_count INTEGER NOT NULL DEFAULT 0 CHECK (progress_count >= 0),
  completed_at TEXT,
  claimed_at TEXT,
  reward_code TEXT,
  PRIMARY KEY (mission_id, telegram_id),
  FOREIGN KEY (mission_id) REFERENCES missions(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX idx_missions_active
  ON missions(status, event_type, starts_at, ends_at);
CREATE INDEX idx_mission_events_user
  ON mission_events(telegram_id, created_at DESC);
CREATE INDEX idx_mission_progress_user
  ON mission_progress(telegram_id, completed_at, claimed_at);

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'missions.view')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json)
    WHERE value = 'missions.view'
  );
UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'missions.create')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json)
    WHERE value = 'missions.create'
  );
UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'missions.update')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json)
    WHERE value = 'missions.update'
  );
UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'missions.delete')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json)
    WHERE value = 'missions.delete'
  );
