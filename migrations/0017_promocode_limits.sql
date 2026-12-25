ALTER TABLE promo_codes
  ADD COLUMN max_uses INTEGER
    CHECK (max_uses IS NULL OR max_uses > 0);

ALTER TABLE promo_codes ADD COLUMN expires_at TEXT;

CREATE INDEX IF NOT EXISTS idx_promo_codes_expiry
  ON promo_codes(status, expires_at);
