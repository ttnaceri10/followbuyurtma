CREATE TABLE IF NOT EXISTS subscription_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_username TEXT NOT NULL UNIQUE,
  subscription_type TEXT NOT NULL
    CHECK (subscription_type IN ('required', 'optional')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

ALTER TABLE contest_channels
  ADD COLUMN subscription_type TEXT NOT NULL DEFAULT 'required'
    CHECK (subscription_type IN ('required', 'optional'));

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'subscriptions.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json)
    WHERE value = 'subscriptions.manage'
  );

CREATE INDEX IF NOT EXISTS idx_subscription_channels_type
  ON subscription_channels(subscription_type);
