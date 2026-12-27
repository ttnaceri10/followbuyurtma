ALTER TABLE partner_api_keys
ADD COLUMN key_type TEXT NOT NULL DEFAULT 'topup'
CHECK (key_type IN ('topup', 'transfer'));

CREATE TABLE IF NOT EXISTS partner_transfers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id TEXT NOT NULL,
  external_reference TEXT NOT NULL,
  sender_telegram_id INTEGER NOT NULL,
  recipient_telegram_id INTEGER NOT NULL,
  upcoins INTEGER NOT NULL CHECK (upcoins > 0 AND upcoins <= 1000000000),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (api_key_id, external_reference),
  CHECK (sender_telegram_id != recipient_telegram_id),
  FOREIGN KEY (api_key_id) REFERENCES partner_api_keys(id),
  FOREIGN KEY (sender_telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY (recipient_telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_partner_transfers_sender
  ON partner_transfers(sender_telegram_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS validate_partner_transfer
BEFORE INSERT ON partner_transfers
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM partner_api_keys
      WHERE id = NEW.api_key_id
        AND created_by = NEW.sender_telegram_id
        AND key_type = 'transfer'
        AND active = 1
    )
    THEN RAISE(ABORT, 'partner_transfer_key_inactive')
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM users
      JOIN wallets ON wallets.telegram_id = users.telegram_id
      WHERE users.telegram_id = NEW.sender_telegram_id
        AND users.status = 'active'
        AND wallets.balance >= NEW.upcoins
    )
    THEN RAISE(ABORT, 'partner_transfer_insufficient_balance')
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM users
      JOIN wallets ON wallets.telegram_id = users.telegram_id
      WHERE users.telegram_id = NEW.recipient_telegram_id
        AND users.status = 'active'
        AND wallets.balance <= 9007199254740991 - NEW.upcoins
    )
    THEN RAISE(ABORT, 'partner_transfer_recipient_unavailable')
  END;
END;

CREATE TRIGGER IF NOT EXISTS apply_partner_transfer
AFTER INSERT ON partner_transfers
BEGIN
  UPDATE wallets
  SET balance = balance - NEW.upcoins,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE telegram_id = NEW.sender_telegram_id;

  UPDATE wallets
  SET balance = balance + NEW.upcoins,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE telegram_id = NEW.recipient_telegram_id;

  INSERT INTO transactions (telegram_id, amount, type, reference)
  VALUES (
    NEW.sender_telegram_id,
    -NEW.upcoins,
    'partner_api_transfer_out',
    'partner_transfer:' || NEW.api_key_id || ':' || NEW.external_reference || ':out'
  );

  INSERT INTO transactions (telegram_id, amount, type, reference)
  VALUES (
    NEW.recipient_telegram_id,
    NEW.upcoins,
    'partner_api_transfer_in',
    'partner_transfer:' || NEW.api_key_id || ':' || NEW.external_reference || ':in'
  );
END;
