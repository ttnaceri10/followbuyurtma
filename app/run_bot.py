import asyncio
import logging

from .bot import build_bot
from .config import Settings
from .d1_client import D1Client


async def main() -> None:
    settings = Settings.from_env()
    missing = [
        name for name, value in (
            ("BOT_TOKEN", settings.bot_token),
            ("API_SECRET", settings.api_secret),
            ("D1_API_URL", settings.d1_api_url),
            ("MINI_APP_URL", settings.mini_app_url),
        )
        if not value
    ]
    if missing:
        raise RuntimeError(f".env sozlamalari yetishmaydi: {', '.join(missing)}")

    repository = D1Client(
        settings.d1_api_url,
        settings.api_secret,
        settings.admin_ids,
    )
    bot, dispatcher = build_bot(settings, repository)
    try:
        await bot.delete_webhook(drop_pending_updates=False)
        await dispatcher.start_polling(bot)
    finally:
        await bot.session.close()
        repository.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
