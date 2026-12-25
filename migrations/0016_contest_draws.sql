ALTER TABLE contests
  ADD COLUMN finish_type TEXT NOT NULL DEFAULT 'manual'
    CHECK (finish_type IN ('time', 'participants', 'manual'));

UPDATE contests SET finish_type = 'time' WHERE ends_at IS NOT NULL;

ALTER TABLE contests
  ADD COLUMN participant_limit INTEGER
    CHECK (participant_limit IS NULL OR participant_limit > 0);

ALTER TABLE contests
  ADD COLUMN winner_count INTEGER NOT NULL DEFAULT 1
    CHECK (winner_count > 0);

ALTER TABLE contests ADD COLUMN completed_at TEXT;

CREATE TABLE IF NOT EXISTS contest_winners (
  contest_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position > 0),
  telegram_id INTEGER NOT NULL,
  selected_at TEXT NOT NULL,
  PRIMARY KEY (contest_id, position),
  UNIQUE (contest_id, telegram_id),
  FOREIGN KEY (contest_id) REFERENCES contests(id) ON DELETE CASCADE,
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_contest_winners_user
  ON contest_winners(telegram_id, contest_id);
