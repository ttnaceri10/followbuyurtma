import sqlite3
from pathlib import Path

from app.database import Database
from app.repository import Repository


def test_order_migration_tracks_channel_and_unique_verified_users() -> None:
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    migrations = Path(__file__).resolve().parent.parent / "migrations"
    for migration in sorted(migrations.glob("*.sql")):
        connection.executescript(migration.read_text(encoding="utf-8"))

    columns = {
        row[1] for row in connection.execute("PRAGMA table_info(orders)")
    }
    assert {
        "channel_username",
        "channel_title",
        "channel_photo_file_id",
        "channel_message_id",
    } <= columns

    connection.executemany(
        "INSERT INTO users (telegram_id) VALUES (?)",
        [(101,), (202,), (303,)],
    )
    order = connection.execute("""
        INSERT INTO orders
          (public_id, telegram_id, total_subscribers, per_subscriber_upcoins,
           total_upcoins, channel_username)
        VALUES ('#market-1', 101, 2, 3, 6, '@channel')
    """)
    order_id = order.lastrowid
    connection.execute("""
        INSERT INTO order_subscribers
          (order_id, telegram_name, telegram_id)
        VALUES (?, 'User 202', 202)
    """, (order_id,))
    duplicate = connection.execute("""
        INSERT OR IGNORE INTO order_subscribers
          (order_id, telegram_name, telegram_id)
        VALUES (?, 'User 202', 202)
    """, (order_id,))
    another_user = connection.execute("""
        INSERT OR IGNORE INTO order_subscribers
          (order_id, telegram_name, telegram_id)
        VALUES (?, 'User 303', 303)
    """, (order_id,))

    assert duplicate.rowcount == 0
    assert another_user.rowcount == 1


def test_local_database_migration_accepts_channel_order(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'orders.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")
    with database.connect() as connection:
        connection.execute(
            "UPDATE wallets SET balance = 100 WHERE telegram_id = 42",
        )

    result = repository.create_order(42, 10, 2, "@example_channel")
    order = repository.list_orders(42)[0]

    assert result["total_upcoins"] == 20
    assert order["channel_username"] == "@example_channel"
