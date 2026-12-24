from app.d1_client import D1Client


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
