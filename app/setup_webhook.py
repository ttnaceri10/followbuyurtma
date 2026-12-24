import asyncio
import os

from aiogram import Bot


async def main() -> None:
    token = os.getenv("BOT_TOKEN")
    webhook_url = os.getenv("WEBHOOK_URL")
    secret = os.getenv("API_SECRET")
    if not token or not webhook_url or not secret:
        raise RuntimeError("BOT_TOKEN, WEBHOOK_URL va API_SECRET sozlang")
    async with Bot(token) as bot:
        await bot.set_webhook(
            webhook_url,
            secret_token=secret,
            allowed_updates=["message", "callback_query", "pre_checkout_query"],
            drop_pending_updates=False,
        )
        print(await bot.get_webhook_info())


if __name__ == "__main__":
    asyncio.run(main())
