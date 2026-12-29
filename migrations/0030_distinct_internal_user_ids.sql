DROP INDEX IF EXISTS idx_users_internal_id;

WITH ranked_users AS (
  SELECT telegram_id,
         ROW_NUMBER() OVER (ORDER BY registered_at, telegram_id) AS internal_id
  FROM users
)
UPDATE users
SET id = (
  SELECT internal_id
  FROM ranked_users
  WHERE ranked_users.telegram_id = users.telegram_id
);

CREATE UNIQUE INDEX idx_users_internal_id ON users(id);
