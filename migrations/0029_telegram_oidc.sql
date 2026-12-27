CREATE TABLE IF NOT EXISTS telegram_oidc_states (
  state_hash TEXT PRIMARY KEY CHECK (length(state_hash) = 64),
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_telegram_oidc_states_expiry
  ON telegram_oidc_states(expires_at);

CREATE TABLE IF NOT EXISTS web_login_tickets (
  ticket_hash TEXT PRIMARY KEY CHECK (length(ticket_hash) = 64),
  init_data TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_web_login_tickets_expiry
  ON web_login_tickets(expires_at);
