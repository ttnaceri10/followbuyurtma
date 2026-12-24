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
