import asyncio
import os
import re
from pathlib import Path

from aiogram import Bot
from dotenv import load_dotenv


load_dotenv(Path(__file__).resolve().parent.parent / ".env")


async def main() -> None:
    token = os.getenv("BOT_TOKEN")
    webhook_url = os.getenv("WEBHOOK_URL")
    secret = os.getenv("TELEGRAM_WEBHOOK_SECRET") or os.getenv("API_SECRET")
    if not token or not webhook_url or not secret:
        raise RuntimeError(
            "BOT_TOKEN, WEBHOOK_URL va TELEGRAM_WEBHOOK_SECRET sozlang"
        )
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", secret):
        raise ValueError(
            "TELEGRAM_WEBHOOK_SECRET faqat harf, raqam, '_' va '-' dan iborat bo'lishi kerak"
        )
    async with Bot(token) as bot:
        await bot.set_webhook(
            webhook_url,
            secret_token=secret,
            allowed_updates=[
                "message",
                "callback_query",
                "pre_checkout_query",
                "chat_member",
            ],
            drop_pending_updates=False,
        )
        print(await bot.get_webhook_info())


if __name__ == "__main__":
    asyncio.run(main())
