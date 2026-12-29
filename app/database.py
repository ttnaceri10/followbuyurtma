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
            connection.execute("""
                WITH ranked_users AS (
                  SELECT telegram_id,
                         ROW_NUMBER() OVER (ORDER BY registered_at, telegram_id) AS internal_id
                  FROM users
                )
                UPDATE users SET id = (
                  SELECT internal_id FROM ranked_users
                  WHERE ranked_users.telegram_id = users.telegram_id
                )
                WHERE id IS NULL
            """)
            connection.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_internal_id ON users(id)"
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
