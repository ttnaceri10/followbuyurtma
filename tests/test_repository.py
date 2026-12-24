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


def test_user_language_is_persisted(tmp_path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'language.db'}")
    database.migrate()
    repository = Repository(database)
    repository.ensure_user(42, "ali", "Ali")

    assert repository.get_language(42) is None
    repository.set_language(42, "rus")
    assert repository.get_language(42) == "rus"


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
