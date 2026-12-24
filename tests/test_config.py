from app.config import Settings


def test_telegram_webhook_secret_is_separate_from_api_secret(monkeypatch) -> None:
    monkeypatch.setenv("API_SECRET", "worker-api-secret")
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", "telegram-webhook-secret")

    settings = Settings.from_env()

    assert settings.api_secret == "worker-api-secret"
    assert settings.telegram_webhook_secret == "telegram-webhook-secret"


def test_telegram_webhook_secret_falls_back_to_api_secret(monkeypatch) -> None:
    monkeypatch.setenv("API_SECRET", "legacy-secret")
    monkeypatch.delenv("TELEGRAM_WEBHOOK_SECRET", raising=False)

    settings = Settings.from_env()

    assert settings.telegram_webhook_secret == "legacy-secret"
