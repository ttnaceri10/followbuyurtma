import sqlite3
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parent.parent


def create_database() -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    for migration in sorted((ROOT / "migrations").glob("*.sql")):
        connection.executescript(migration.read_text(encoding="utf-8"))
    return connection


def add_user(connection: sqlite3.Connection, telegram_id: int, balance: int) -> None:
    connection.execute(
        "INSERT INTO users (telegram_id, first_name) VALUES (?, ?)",
        (telegram_id, f"User {telegram_id}"),
    )
    connection.execute(
        "INSERT INTO wallets (telegram_id, balance) VALUES (?, ?)",
        (telegram_id, balance),
    )


def add_transfer_key(connection: sqlite3.Connection, owner_id: int) -> None:
    connection.execute(
        """
        INSERT INTO partner_api_keys
          (id, name, key_hash, key_prefix, created_by, key_type)
        VALUES ('test-key', 'Test', 'hashed-secret', 'fb_live_test', ?, 'transfer')
        """,
        (owner_id,),
    )


def transfer(
    connection: sqlite3.Connection,
    reference: str = "purchase-1",
    recipient_id: int = 202,
    upcoins: int = 100,
) -> sqlite3.Cursor:
    return connection.execute(
        """
        INSERT INTO partner_transfers
          (api_key_id, external_reference, sender_telegram_id,
           recipient_telegram_id, upcoins)
        VALUES ('test-key', ?, 101, ?, ?)
        ON CONFLICT(api_key_id, external_reference) DO NOTHING
        """,
        (reference, recipient_id, upcoins),
    )


def test_partner_transfer_moves_balance_and_writes_both_ledger_entries() -> None:
    connection = create_database()
    add_user(connection, 101, 1000)
    add_user(connection, 202, 50)
    add_transfer_key(connection, 101)

    result = transfer(connection)

    assert result.rowcount == 1
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 101",
    ).fetchone()[0] == 900
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 202",
    ).fetchone()[0] == 150
    assert connection.execute(
        "SELECT telegram_id, amount, type FROM transactions ORDER BY id",
    ).fetchall() == [
        (101, -100, "partner_api_transfer_out"),
        (202, 100, "partner_api_transfer_in"),
    ]


def test_partner_transfer_is_idempotent_for_the_same_reference() -> None:
    connection = create_database()
    add_user(connection, 101, 1000)
    add_user(connection, 202, 50)
    add_transfer_key(connection, 101)

    assert transfer(connection).rowcount == 1
    assert transfer(connection).rowcount == 0

    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 101",
    ).fetchone()[0] == 900
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 202",
    ).fetchone()[0] == 150
    assert connection.execute(
        "SELECT COUNT(*) FROM transactions",
    ).fetchone()[0] == 2


def test_insufficient_sender_balance_aborts_without_partial_credit() -> None:
    connection = create_database()
    add_user(connection, 101, 50)
    add_user(connection, 202, 10)
    add_transfer_key(connection, 101)

    with pytest.raises(sqlite3.IntegrityError, match="partner_transfer_insufficient_balance"):
        transfer(connection)

    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 101",
    ).fetchone()[0] == 50
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 202",
    ).fetchone()[0] == 10
    assert connection.execute("SELECT COUNT(*) FROM partner_transfers").fetchone()[0] == 0
    assert connection.execute("SELECT COUNT(*) FROM transactions").fetchone()[0] == 0


def test_transfer_key_cannot_use_topup_only_api_key() -> None:
    connection = create_database()
    add_user(connection, 101, 1000)
    add_user(connection, 202, 10)
    connection.execute(
        """
        INSERT INTO partner_api_keys
          (id, name, key_hash, key_prefix, created_by)
        VALUES ('test-key', 'Legacy top-up', 'hashed-secret', 'fb_live_test', 101)
        """,
    )

    with pytest.raises(sqlite3.IntegrityError, match="partner_transfer_key_inactive"):
        transfer(connection)

    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 101",
    ).fetchone()[0] == 1000
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id = 202",
    ).fetchone()[0] == 10


def test_developer_role_is_seeded_with_only_developer_page_access() -> None:
    connection = create_database()

    assert connection.execute(
        "SELECT permissions_json FROM roles WHERE name = 'Developer'",
    ).fetchone()[0] == '["developer.view"]'
