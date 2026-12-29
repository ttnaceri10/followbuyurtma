import sqlite3
from pathlib import Path

import pytest

from app.database import Database
from app.repository import Repository


def test_order_charge_is_atomic(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'test.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    try:
        repository.create_order(42, 10, 2)
    except ValueError as exc:
        assert "UPcoin yetarli emas" in str(exc)
    assert repository.get_balance(42) == 0


def test_order_draft_is_persisted_and_cleared_after_a_paid_order(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'order-draft.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")
    repository.save_order_draft(
        42,
        "payment",
        "@example_channel",
        per_subscriber_upcoins=2,
        subscribers=10,
    )

    draft = repository.get_order_draft(42)
    assert draft is not None
    assert (draft["step"], draft["channel_username"]) == (
        "payment",
        "@example_channel",
    )
    assert (draft["per_subscriber_upcoins"], draft["subscribers"]) == (2, 10)

    with database.connect() as connection:
        connection.execute("UPDATE wallets SET balance = 20 WHERE telegram_id = 42")
    repository.create_order(42, 10, 2, "@example_channel")
    assert repository.get_order_draft(42) is None


def test_stars_order_payment_creates_order_once_at_one_to_one_rate(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'stars-order.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")
    repository.save_order_draft(42, "payment", "@example_channel", 2, 10)

    payment = repository.create_stars_order_payment(
        42,
        10,
        2,
        "@example_channel",
    )

    assert payment["stars"] == payment["upcoins"] == 20
    assert repository.get_order_draft(42)["step"] == "payment"
    repository.clear_order_draft(42)
    assert repository.validate_stars_order_payment(
        42,
        payment["payload"],
        20,
        "XTR",
    )
    assert not repository.validate_stars_order_payment(
        42,
        payment["payload"],
        21,
        "XTR",
    )
    assert not repository.validate_stars_order_payment(
        42,
        payment["payload"],
        20,
        "USD",
    )

    result = repository.complete_stars_order_payment(
        42,
        payment["payload"],
        "stars-charge-1",
        20,
        "XTR",
    )
    duplicate = repository.complete_stars_order_payment(
        42,
        payment["payload"],
        "stars-charge-1",
        20,
        "XTR",
    )

    assert result["public_id"] == duplicate["public_id"]
    assert repository.get_balance(42) == 0
    order = repository.list_orders(42)[0]
    assert order["channel_username"] == "@example_channel"
    assert order["total_upcoins"] == 20


def test_user_language_is_persisted(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'language.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    assert repository.get_language(42) is None
    repository.set_language(42, "rus")
    assert repository.get_language(42) == "rus"


def test_bot_profile_keeps_internal_id_separate_from_telegram_id(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'user-profile.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    profile = repository.get_user_profile(42)

    assert profile["id"] != profile["telegram_id"]
    assert 100_000_000 <= profile["id"] <= 999_999_999
    assert profile["telegram_id"] == 42
    assert profile["nickname"] == "Ali"


def test_new_users_receive_unique_random_nine_digit_internal_ids(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'nine-digit-ids.db'}")
    database.migrate()
    repository = Repository(database)

    repository.ensure_user(42, "ali", "Ali")
    repository.ensure_user(84, "vali", "Vali")

    first_id = repository.get_user_profile(42)["id"]
    second_id = repository.get_user_profile(84)["id"]
    assert 100_000_000 <= first_id <= 999_999_999
    assert 100_000_000 <= second_id <= 999_999_999
    assert first_id != second_id


def test_internal_user_id_rejects_values_outside_nine_digits(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'id-range.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    with database.connect() as connection, pytest.raises(sqlite3.IntegrityError):
        connection.execute("UPDATE users SET id = 42 WHERE telegram_id = 42")


def test_database_migration_reassigns_legacy_internal_ids(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'legacy-ids.db'}")
    with database.connect() as connection:
        migration = (
            Path(__file__).resolve().parent.parent
            / "migrations"
            / "0001_init.sql"
        )
        connection.executescript(migration.read_text(encoding="utf-8"))
        connection.execute("ALTER TABLE users ADD COLUMN id INTEGER")
        connection.executemany(
            "INSERT INTO users (telegram_id, id) VALUES (?, ?)",
            [(42, 1), (84, 2)],
        )

    database.migrate()
    repository = Repository(database)

    ids = {
        repository.get_user_profile(42)["id"],
        repository.get_user_profile(84)["id"],
    }
    assert len(ids) == 2
    assert all(100_000_000 <= user_id <= 999_999_999 for user_id in ids)


def test_wallet_balance_can_become_negative_after_membership_penalty(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'negative-balance.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    with database.connect() as connection:
        connection.execute(
            "UPDATE wallets SET balance = -3 WHERE telegram_id = 42"
        )

    assert repository.get_user_profile(42)["balance"] == -3


def test_payment_duplicate_is_credited_once(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'payments.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    payment = repository.create_payment(42, 1)
    assert repository.complete_payment(payment["payload"], "charge-1") is True
    assert repository.complete_payment(payment["payload"], "charge-1") is False
    assert repository.get_balance(42) == 100


def test_refund_reverses_balance_once(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'refund.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    payment = repository.create_payment(42, 1)
    repository.complete_payment(payment["payload"], "charge-2")
    assert repository.refund_payment("charge-2") is True
    assert repository.refund_payment("charge-2") is False
    assert repository.get_balance(42) == 0
