DROP TRIGGER IF EXISTS refund_registration_campaign_on_cancel;
DROP TRIGGER IF EXISTS validate_partner_transfer;
DROP TRIGGER IF EXISTS apply_partner_transfer;

CREATE TABLE wallets_without_balance_floor (
  telegram_id INTEGER PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
);

INSERT INTO wallets_without_balance_floor (telegram_id, balance, updated_at)
SELECT telegram_id, balance, updated_at FROM wallets;

DROP TABLE wallets;
ALTER TABLE wallets_without_balance_floor RENAME TO wallets;

CREATE TRIGGER IF NOT EXISTS refund_registration_campaign_on_cancel
AFTER UPDATE OF status ON registration_campaigns
WHEN OLD.status = 'active' AND NEW.status = 'cancelled'
BEGIN
  UPDATE wallets
  SET balance = balance + OLD.remaining_upcoins,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE telegram_id = OLD.owner_telegram_id AND OLD.remaining_upcoins > 0;

  INSERT INTO transactions (telegram_id, amount, type, reference)
  SELECT OLD.owner_telegram_id, OLD.remaining_upcoins,
         'registration_campaign_refund', 'registration_campaign_refund:' || OLD.id
  WHERE OLD.remaining_upcoins > 0;

  UPDATE registration_campaigns
  SET remaining_upcoins = 0
  WHERE id = NEW.id;
END;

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
