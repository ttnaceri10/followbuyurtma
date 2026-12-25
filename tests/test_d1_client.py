import pytest

from app import d1_client
from app.d1_client import D1Client


@pytest.fixture(autouse=True)
def shared_http_client_uses_mocked_requests(monkeypatch):
    class Client:
        def __init__(self, timeout, limits):
            self.timeout = timeout
            self.limits = limits

        def request(self, method, url, **kwargs):
            return d1_client.httpx.request(method, url, **kwargs)

        def close(self):
            pass

    monkeypatch.setattr(d1_client.httpx, "Client", Client)


def test_record_activity_uses_authenticated_user_endpoint(monkeypatch) -> None:
    request_data = {}

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"active": False, "language": "rus"}

    def fake_request(method, url, headers, timeout, **kwargs):
        request_data.update(
            method=method,
            url=url,
            headers=headers,
            timeout=timeout,
            **kwargs,
        )
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    result = client.record_activity(42, "ali", "Ali")

    assert result == {"active": False, "language": "rus"}
    assert request_data["method"] == "POST"
    assert request_data["url"] == "https://example.workers.dev/api/users/42/activity"
    assert request_data["headers"]["X-API-Secret"] == "test-secret"
    assert request_data["json"] == {"username": "ali", "first_name": "Ali"}


def test_record_activity_can_include_subscription_channels(monkeypatch) -> None:
    request_data = {}

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"active": True, "language": "uz"}

    def fake_request(method, url, **kwargs):
        request_data.update(method=method, url=url, **kwargs)
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    client.record_activity(42, "ali", "Ali", include_subscription_channels=True)

    assert request_data["json"] == {
        "username": "ali",
        "first_name": "Ali",
        "include_subscription_channels": True,
    }

def test_telegram_id_change_confirmation_uses_the_bot_authenticated_route(monkeypatch) -> None:
    request_data = {}

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"ok": True, "telegram_id": 43}

    def fake_request(method, url, **kwargs):
        request_data.update(method=method, url=url, **kwargs)
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    assert client.confirm_telegram_id_change(43, "a" * 32) is True
    assert request_data["method"] == "POST"
    assert request_data["url"] == (
        "https://example.workers.dev/api/users/43/telegram-link/confirm"
    )
    assert request_data["headers"]["X-API-Secret"] == "test-secret"
    assert request_data["json"] == {"token": "a" * 32}


def test_referral_code_is_sent_when_ensuring_user(monkeypatch) -> None:
    requests = []

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"ok": True}

    def fake_request(method, url, **kwargs):
        requests.append((method, url, kwargs))
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    client.ensure_user(42, "ali", "Ali", "A" * 32)
    stats = client.get_referral_stats(42)

    assert requests[0][0:2] == ("POST", "https://example.workers.dev/api/users/ensure")
    assert requests[0][2]["json"]["referral_code"] == "A" * 32
    assert requests[1][0:2] == ("GET", "https://example.workers.dev/api/users/42/referrals")
    assert stats == {"ok": True}


def test_order_creation_forwards_the_target_channel(monkeypatch) -> None:
    requests = []

    class Response:
        status_code = 201

        @staticmethod
        def json() -> dict:
            return {"public_id": "#00000000001"}

    def fake_request(method, url, **kwargs):
        requests.append((method, url, kwargs))
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    result = client.create_order(42, 10, 3, "@example_channel")

    assert result == {"public_id": "#00000000001"}
    assert requests[0][0:2] == ("POST", "https://example.workers.dev/api/orders")
    assert requests[0][2]["json"] == {
        "telegram_id": 42,
        "subscribers": 10,
        "per_subscriber_upcoins": 3,
        "channel_username": "@example_channel",
    }


def test_order_membership_updates_use_the_api_secret_authenticated_route(monkeypatch) -> None:
    request_data = {}

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"notified": True, "order_count": 1}

    def fake_request(method, url, **kwargs):
        request_data.update(method=method, url=url, **kwargs)
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    result = client.update_order_channel_membership(42, "@example_channel", "left")

    assert result == {"notified": True, "order_count": 1}
    assert request_data["method"] == "POST"
    assert request_data["url"] == (
        "https://example.workers.dev/api/order-subscribers/membership"
    )
    assert request_data["headers"]["X-API-Secret"] == "test-secret"
    assert request_data["json"] == {
        "telegram_id": 42,
        "channel_username": "@example_channel",
        "membership": "left",
    }


def test_stars_order_payment_uses_dedicated_create_validate_and_complete_routes(monkeypatch) -> None:
    requests = []

    class Response:
        status_code = 200

        def __init__(self, body):
            self.body = body

        def json(self) -> dict:
            return self.body

    def fake_request(method, url, **kwargs):
        requests.append((method, url, kwargs))
        if url.endswith("/api/orders/stars"):
            return Response({"payload": "stars-order:token", "stars": 20, "upcoins": 20})
        if url.endswith("/validate"):
            return Response({"ok": True})
        return Response({"ok": True, "public_id": "#00000000001"})

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    payment = client.create_stars_order_payment(42, 10, 2, "@example_channel")
    valid = client.validate_stars_order_payment(
        42,
        payment["payload"],
        payment["stars"],
        "XTR",
    )
    completed = client.complete_stars_order_payment(
        42,
        payment["payload"],
        "charge-1",
        payment["stars"],
        "XTR",
    )

    assert payment["stars"] == payment["upcoins"] == 20
    assert valid is True
    assert completed["public_id"] == "#00000000001"
    assert [request[0:2] for request in requests] == [
        ("POST", "https://example.workers.dev/api/orders/stars"),
        ("POST", "https://example.workers.dev/api/orders/stars/validate"),
        ("POST", "https://example.workers.dev/api/orders/stars/complete"),
    ]
    assert requests[1][2]["json"]["currency"] == "XTR"
    assert requests[2][2]["json"]["charge_id"] == "charge-1"


def test_channel_order_verification_uses_encoded_public_id(monkeypatch) -> None:
    requests = []

    class Response:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {"reward_upcoins": 3}

    def fake_request(method, url, **kwargs):
        requests.append((method, url, kwargs))
        return Response()

    monkeypatch.setattr("app.d1_client.httpx.request", fake_request)
    client = D1Client("https://example.workers.dev", "test-secret")

    result = client.verify_order_subscription("#00000000001", 42, "ali", "Ali", None)

    assert result == {"reward_upcoins": 3}
    assert requests[0][0:2] == ("POST", "https://example.workers.dev/api/orders/00000000001/verify")
    assert requests[0][2]["json"] == {
        "telegram_id": 42,
        "username": "ali",
        "first_name": "Ali",
        "last_name": None,
    }
