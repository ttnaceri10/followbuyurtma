DROP INDEX IF EXISTS idx_users_internal_id;

WITH seed AS (
  SELECT abs(random() % 900000000) AS value
),
ranked_users AS (
  SELECT telegram_id,
         ROW_NUMBER() OVER (ORDER BY registered_at, telegram_id) AS position
  FROM users
)
UPDATE users
SET id = (
  SELECT 100000000 + ((seed.value + ranked_users.position * 7) % 900000000)
  FROM ranked_users, seed
  WHERE ranked_users.telegram_id = users.telegram_id
);

CREATE UNIQUE INDEX idx_users_internal_id ON users(id);
