ALTER TABLE orders ADD COLUMN channel_username TEXT;
ALTER TABLE orders ADD COLUMN channel_title TEXT;
ALTER TABLE orders ADD COLUMN channel_photo_file_id TEXT;
ALTER TABLE orders ADD COLUMN channel_message_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_orders_marketplace
  ON orders(status, channel_username, completed_subscribers, total_subscribers);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_subscribers_unique_user
  ON order_subscribers(order_id, telegram_id)
  WHERE telegram_id IS NOT NULL;
