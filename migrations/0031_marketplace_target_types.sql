ALTER TABLE orders ADD COLUMN target_type TEXT NOT NULL DEFAULT 'telegram_channel'
  CHECK (target_type IN ('telegram_channel', 'telegram_group', 'telegram_bot', 'website'));
ALTER TABLE orders ADD COLUMN target_url TEXT;
ALTER TABLE orders ADD COLUMN verification_api_url TEXT;

ALTER TABLE stars_order_payments ADD COLUMN target_type TEXT NOT NULL DEFAULT 'telegram_channel'
  CHECK (target_type IN ('telegram_channel', 'telegram_group', 'telegram_bot', 'website'));
ALTER TABLE stars_order_payments ADD COLUMN target_url TEXT;
ALTER TABLE stars_order_payments ADD COLUMN verification_api_url TEXT;
