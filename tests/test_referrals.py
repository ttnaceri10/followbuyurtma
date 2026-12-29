import sqlite3
from pathlib import Path

import pytest


def referral_database() -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    migrations = Path(__file__).resolve().parent.parent / "migrations"
    for migration in sorted(migrations.glob("*.sql")):
        connection.executescript(migration.read_text(encoding="utf-8"))
    connection.executemany(
        "INSERT INTO users (telegram_id, referral_code) VALUES (?, ?)",
        [(101, "A" * 32), (202, "B" * 32)],
    )
    return connection


def test_referral_is_single_use_and_prevents_self_referral() -> None:
    connection = referral_database()
    connection.execute(
        "INSERT INTO referrals (referrer_telegram_id, referred_telegram_id) VALUES (?, ?)",
        (101, 202),
    )
    connection.commit()

    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO referrals (referrer_telegram_id, referred_telegram_id) VALUES (?, ?)",
            (101, 202),
        )
    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO referrals (referrer_telegram_id, referred_telegram_id) VALUES (?, ?)",
            (101, 101),
        )


def test_referral_codes_are_unique() -> None:
    connection = referral_database()

    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO users (telegram_id, referral_code) VALUES (?, ?)",
            (303, "A" * 32),
        )


def test_internal_user_id_migration_separates_it_from_telegram_id() -> None:
    connection = sqlite3.connect(":memory:")
    migrations = Path(__file__).resolve().parent.parent / "migrations"
    for migration in sorted(migrations.glob("*.sql")):
        if migration.name == "0030_distinct_internal_user_ids.sql":
            connection.executemany(
                """
                INSERT INTO users (telegram_id, id, username, first_name)
                VALUES (?, ?, ?, ?)
                """,
                [
                    (1258012345, 1258012345, "first", "First"),
                    (9876543210, 9876543210, "second", "Second"),
                ],
            )
        connection.executescript(migration.read_text(encoding="utf-8"))

    identities = connection.execute(
        "SELECT id, telegram_id FROM users ORDER BY telegram_id"
    ).fetchall()
    assert len(identities) == 2
    assert all(user_id != telegram_id for user_id, telegram_id in identities)
    assert all(100_000_000 <= user_id <= 999_999_999 for user_id, _ in identities)
    assert len({user_id for user_id, _ in identities}) == 2


def test_first_order_credits_referral_rewards_once() -> None:
    connection = referral_database()
    connection.executemany(
        "INSERT INTO wallets (telegram_id, balance) VALUES (?, ?)",
        [(101, 0), (202, 100)],
    )
    connection.execute(
        "INSERT INTO referrals (referrer_telegram_id, referred_telegram_id) VALUES (?, ?)",
        (101, 202),
    )
    connection.commit()

    def place_order(public_id: str, invitee_reward: int) -> bool:
        connection.execute("BEGIN")
        connection.execute(
            "UPDATE wallets SET balance=balance-5 WHERE telegram_id=? AND balance>=5",
            (202,),
        )
        connection.execute(
            """
            INSERT INTO orders
              (public_id, telegram_id, total_subscribers, per_subscriber_upcoins, total_upcoins)
            SELECT ?, ?, 1, 5, 5 WHERE changes()=1
            """,
            (public_id, 202),
        )
        connection.execute(
            """
            INSERT INTO transactions (telegram_id, amount, type, reference)
            SELECT ?, -5, 'order_charge', ?
            WHERE EXISTS (SELECT 1 FROM orders WHERE public_id=? AND telegram_id=?)
            """,
            (202, public_id, public_id, 202),
        )
        now = f"2026-01-01T00:00:0{public_id[-1]}Z"
        connection.execute(
            """
            UPDATE referrals SET status='rewarded', referrer_reward=2,
              invitee_reward=?, rewarded_at=?
            WHERE referred_telegram_id=? AND status='pending'
              AND EXISTS (SELECT 1 FROM orders WHERE public_id=? AND telegram_id=?)
            """,
            (invitee_reward, now, 202, public_id, 202),
        )
        claimed = connection.execute("SELECT changes()").fetchone()[0] == 1
        connection.execute(
            """
            UPDATE wallets SET balance=balance+2
            WHERE telegram_id=(
              SELECT referrer_telegram_id FROM referrals
              WHERE referred_telegram_id=? AND rewarded_at=?
            ) AND changes()=1
            """,
            (202, now),
        )
        reference = f"referral:{public_id}:referrer"
        connection.execute(
            """
            INSERT INTO transactions (telegram_id, amount, type, reference)
            SELECT referrer_telegram_id, referrer_reward, 'referral_reward', ?
            FROM referrals WHERE referred_telegram_id=? AND rewarded_at=? AND changes()=1
            """,
            (reference, 202, now),
        )
        connection.execute(
            """
            UPDATE wallets SET balance=balance+(
              SELECT invitee_reward FROM referrals WHERE referred_telegram_id=?
            )
            WHERE telegram_id=?
              AND EXISTS (SELECT 1 FROM transactions WHERE reference=?)
            """,
            (202, 202, reference),
        )
        connection.execute(
            """
            INSERT INTO transactions (telegram_id, amount, type, reference)
            SELECT ?, invitee_reward, 'referral_reward', ?
            FROM referrals WHERE referred_telegram_id=? AND changes()=1
            """,
            (202, f"referral:{public_id}:invitee", 202),
        )
        connection.commit()
        return claimed

    assert place_order("order-1", 4) is True
    first_referrer_balance = connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id=101",
    ).fetchone()[0]
    first_invitee_balance = connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id=202",
    ).fetchone()[0]

    assert place_order("order-2", 5) is False
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id=101",
    ).fetchone()[0] == first_referrer_balance == 2
    assert connection.execute(
        "SELECT balance FROM wallets WHERE telegram_id=202",
    ).fetchone()[0] == first_invitee_balance - 5
    assert connection.execute(
        "SELECT COUNT(*) FROM transactions WHERE type='referral_reward'",
    ).fetchone()[0] == 2
