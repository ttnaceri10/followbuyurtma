import asyncio
import threading
from datetime import datetime, timezone

import pytest
from aiogram.types import Chat, Message, Update, User

from app.bot import TEXTS, _repository_call, build_bot
from app.config import Settings


@pytest.mark.asyncio
async def test_repository_call_runs_sync_io_off_event_loop() -> None:
    loop_thread = threading.get_ident()

    def blocking_call() -> int:
        assert threading.get_ident() != loop_thread
        return 42

    assert await _repository_call(blocking_call) == 42


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("button", "language"),
    [
        ("🇺🇿 O'zbekcha", "uz"),
        ("🇷🇺 Русский", "rus"),
        ("🇬🇧 English", "eng"),
    ],
)
async def test_language_selection_saves_preference_and_replies(
    monkeypatch,
    button: str,
    language: str,
) -> None:
    class RepositoryStub:
        selected_language = None

        def ensure_user(self, *_args) -> None:
            pass

        def get_language(self, _telegram_id: int) -> str | None:
            return self.selected_language

        def set_language(self, _telegram_id: int, selected: str) -> None:
            self.selected_language = selected

        def list_subscription_channels(self) -> list[dict]:
            return []

        def get_user_profile(self, _telegram_id: int) -> dict:
            return {
                "id": 100_000_000,
                "telegram_id": 42,
                "nickname": "Test",
                "first_name": "Test",
                "balance": 0,
            }

        def get_referral_stats(self, _telegram_id: int) -> dict:
            return {"has_referrer": False}

    replies = []

    async def capture_answer(_message, text: str, **_kwargs) -> None:
        replies.append(text)

    monkeypatch.setattr(Message, "answer", capture_answer)
    settings = Settings(
        bot_token="123456:TEST_TOKEN",
        bot_username="test_bot",
        webhook_url="",
        api_secret="test-secret",
        telegram_webhook_secret="test-secret",
        admin_ids=frozenset(),
        mini_app_url="",
        database_url="",
        d1_api_url="",
        required_channels=(),
    )
    repository = RepositoryStub()
    bot, dispatcher = build_bot(settings, repository)
    update = Update(
        update_id=1,
        message=Message(
            message_id=1,
            date=datetime.now(timezone.utc),
            chat=Chat(id=42, type="private"),
            from_user=User(id=42, is_bot=False, first_name="Test"),
            text=button,
        ),
    )

    try:
        await dispatcher.feed_update(bot, update)
    finally:
        await bot.session.close()

    assert repository.selected_language == language
    assert replies == [
        TEXTS[language]["language_changed"],
        TEXTS[language]["welcome"],
        TEXTS[language]["account_info"].format(
            nickname="Test",
            user_id=100_000_000,
            telegram_id=42,
            balance=0,
        ),
    ]


@pytest.mark.asyncio
async def test_referral_menu_sends_shareable_and_private_messages(
    monkeypatch,
) -> None:
    class RepositoryStub:
        def get_language(self, _telegram_id: int) -> str:
            return "uz"

        def get_referral_stats(self, _telegram_id: int) -> dict:
            return {
                "referral_code": "A" * 32,
                "invited_count": 3,
                "earned_upcoins": 6,
            }

    replies = []

    async def capture_answer(_message, text: str, **kwargs) -> None:
        replies.append((text, kwargs.get("reply_markup")))

    monkeypatch.setattr(Message, "answer", capture_answer)
    settings = Settings(
        bot_token="123456:TEST_TOKEN",
        bot_username="test_bot",
        webhook_url="",
        api_secret="test-secret",
        telegram_webhook_secret="test-secret",
        admin_ids=frozenset(),
        mini_app_url="",
        database_url="",
        d1_api_url="",
        required_channels=(),
    )
    bot, dispatcher = build_bot(settings, RepositoryStub())
    update = Update(
        update_id=2,
        message=Message(
            message_id=2,
            date=datetime.now(timezone.utc),
            chat=Chat(id=42, type="private"),
            from_user=User(id=42, is_bot=False, first_name="Test"),
            text="/referral",
        ),
    )
    try:
        await dispatcher.feed_update(bot, update)
    finally:
        await bot.session.close()

    assert len(replies) == 2
    assert "https://t.me/test_bot?start=ref_" in replies[0][0]
    assert replies[0][1].inline_keyboard[0][0].text == "Ulashish"
    assert "Taklif qilgan do‘stlaringiz: 3" in replies[1][0]
    assert "6 UPcoin" in replies[1][0]
