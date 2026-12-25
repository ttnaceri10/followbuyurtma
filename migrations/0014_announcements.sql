CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  created_by INTEGER NOT NULL,
  body TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('all', 'telegram_id', 'role')),
  target_value TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'completed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (created_by) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS announcement_recipients (
  announcement_id TEXT NOT NULL,
  telegram_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_attempt_at TEXT,
  sent_at TEXT,
  PRIMARY KEY (announcement_id, telegram_id),
  FOREIGN KEY (announcement_id) REFERENCES announcements(id),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_announcement_recipients_queue
  ON announcement_recipients(status, announcement_id);

UPDATE roles
SET permissions_json = json_insert(permissions_json, '$[#]', 'announcements.manage')
WHERE name = 'admin'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(roles.permissions_json) WHERE value = 'announcements.manage'
  );
