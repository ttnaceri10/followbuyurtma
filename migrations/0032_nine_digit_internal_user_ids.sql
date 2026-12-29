DROP INDEX IF EXISTS idx_users_internal_id;

WITH ranked_users AS (
  SELECT telegram_id,
         100000000 + ROW_NUMBER() OVER (ORDER BY registered_at, telegram_id) - 1
           AS internal_id
  FROM users
)
UPDATE users
SET id = (
  SELECT internal_id
  FROM ranked_users
  WHERE ranked_users.telegram_id = users.telegram_id
);

CREATE UNIQUE INDEX idx_users_internal_id ON users(id);

CREATE TRIGGER users_internal_id_range_insert
BEFORE INSERT ON users
WHEN NEW.id IS NOT NULL AND (NEW.id < 100000000 OR NEW.id > 999999999)
BEGIN
  SELECT RAISE(ABORT, 'Internal user ID must be nine digits');
END;

CREATE TRIGGER users_internal_id_range_update
BEFORE UPDATE OF id ON users
WHEN NEW.id IS NOT NULL AND (NEW.id < 100000000 OR NEW.id > 999999999)
BEGIN
  SELECT RAISE(ABORT, 'Internal user ID must be nine digits');
END;
