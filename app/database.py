import sqlite3
from pathlib import Path


class Database:
    def __init__(self, url: str):
        if not url.startswith("sqlite:///"):
            raise ValueError("Only SQLite is supported in this distribution")
        path = url.removeprefix("sqlite:///")
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 5000")
        return connection

    def migrate(self) -> None:
        migration = Path(__file__).resolve().parent.parent / "migrations" / "0001_init.sql"
        with self.connect() as connection:
            connection.executescript(migration.read_text(encoding="utf-8"))
            wallet_schema = connection.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='wallets'"
            ).fetchone()
            if wallet_schema and "CHECK (balance >= 0)" in wallet_schema["sql"]:
                connection.executescript("""
                    CREATE TABLE wallets_without_balance_floor (
                      telegram_id INTEGER PRIMARY KEY,
                      balance INTEGER NOT NULL DEFAULT 0,
                      updated_at TEXT NOT NULL DEFAULT
                        (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
                      FOREIGN KEY (telegram_id) REFERENCES users(telegram_id)
                    );
                    INSERT INTO wallets_without_balance_floor
                      (telegram_id, balance, updated_at)
                    SELECT telegram_id, balance, updated_at FROM wallets;
                    DROP TABLE wallets;
                    ALTER TABLE wallets_without_balance_floor RENAME TO wallets;
                """)
            columns = {
                row["name"] for row in connection.execute("PRAGMA table_info(users)")
            }
            if "language" not in columns:
                connection.execute("ALTER TABLE users ADD COLUMN language TEXT")
            for name, column_type in (("id", "INTEGER"), ("nickname", "TEXT")):
                if name not in columns:
                    connection.execute(
                        f"ALTER TABLE users ADD COLUMN {name} {column_type}"
                    )
            has_legacy_ids = connection.execute("""
                SELECT 1 FROM users
                WHERE id IS NOT NULL AND (id < 100000000 OR id > 999999999)
                LIMIT 1
            """).fetchone()
            if has_legacy_ids:
                connection.execute("DROP INDEX IF EXISTS idx_users_internal_id")
                connection.execute("""
                    WITH ranked_users AS (
                      SELECT telegram_id,
                             100000000 + ROW_NUMBER() OVER (
                               ORDER BY registered_at, telegram_id
                             ) - 1 AS internal_id
                      FROM users
                    )
                    UPDATE users SET id = (
                      SELECT internal_id FROM ranked_users
                      WHERE ranked_users.telegram_id = users.telegram_id
                    )
                """)
            connection.execute("""
                WITH id_base AS (
                  SELECT COALESCE(MAX(id), 99999999) AS max_id FROM users
                ),
                unassigned_users AS (
                  SELECT telegram_id,
                         ROW_NUMBER() OVER (
                           ORDER BY registered_at, telegram_id
                         ) AS row_number
                  FROM users WHERE id IS NULL
                )
                UPDATE users SET id = (
                  SELECT id_base.max_id + unassigned_users.row_number
                  FROM id_base, unassigned_users
                  WHERE unassigned_users.telegram_id = users.telegram_id
                )
                WHERE id IS NULL
            """)
            connection.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_internal_id ON users(id)"
            )
            connection.executescript("""
                CREATE TRIGGER IF NOT EXISTS users_internal_id_range_insert
                BEFORE INSERT ON users
                WHEN NEW.id IS NOT NULL
                  AND (NEW.id < 100000000 OR NEW.id > 999999999)
                BEGIN
                  SELECT RAISE(ABORT, 'Internal user ID must be nine digits');
                END;
                CREATE TRIGGER IF NOT EXISTS users_internal_id_range_update
                BEFORE UPDATE OF id ON users
                WHEN NEW.id IS NOT NULL
                  AND (NEW.id < 100000000 OR NEW.id > 999999999)
                BEGIN
                  SELECT RAISE(ABORT, 'Internal user ID must be nine digits');
                END;
            """)
            randomized_ids = connection.execute(
                "SELECT value FROM settings WHERE key='internal_user_ids_randomized_v1'"
            ).fetchone()
            if randomized_ids is None:
                randomized_ids_migration = (
                    Path(__file__).resolve().parent.parent
                    / "migrations"
                    / "0034_random_internal_user_ids.sql"
                )
                connection.executescript(
                    randomized_ids_migration.read_text(encoding="utf-8")
                )
                connection.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?)",
                    ("internal_user_ids_randomized_v1", "1"),
                )
            referral_migration = (
                Path(__file__).resolve().parent.parent
                / "migrations"
                / "0007_referrals.sql"
            )
            user_columns = {
                row["name"] for row in connection.execute("PRAGMA table_info(users)")
            }
            if "referral_code" not in user_columns:
                connection.executescript(
                    referral_migration.read_text(encoding="utf-8")
                )
            order_columns = {
                row["name"] for row in connection.execute("PRAGMA table_info(orders)")
            }
            for name, column_type in (
                ("channel_username", "TEXT"),
                ("channel_title", "TEXT"),
                ("channel_photo_file_id", "TEXT"),
                ("channel_message_id", "INTEGER"),
            ):
                if name not in order_columns:
                    connection.execute(
                        f"ALTER TABLE orders ADD COLUMN {name} {column_type}"
                    )
            connection.execute("""
                CREATE UNIQUE INDEX IF NOT EXISTS idx_order_subscribers_unique_user
                ON order_subscribers(order_id, telegram_id)
                WHERE telegram_id IS NOT NULL
            """)
            order_flow_migration = (
                Path(__file__).resolve().parent.parent
                / "migrations"
                / "0010_order_flow_and_stars.sql"
            )
            connection.executescript(
                order_flow_migration.read_text(encoding="utf-8")
            )
            for table, columns_to_add in (
                ("orders", (
                    ("target_type", "TEXT NOT NULL DEFAULT 'telegram_channel'"),
                    ("target_url", "TEXT"),
                    ("verification_api_url", "TEXT"),
                )),
                ("stars_order_payments", (
                    ("target_type", "TEXT NOT NULL DEFAULT 'telegram_channel'"),
                    ("target_url", "TEXT"),
                    ("verification_api_url", "TEXT"),
                )),
            ):
                existing_columns = {
                    row["name"] for row in connection.execute(
                        f"PRAGMA table_info({table})"
                    )
                }
                for name, column_type in columns_to_add:
                    if name not in existing_columns:
                        connection.execute(
                            f"ALTER TABLE {table} ADD COLUMN {name} {column_type}"
                        )
