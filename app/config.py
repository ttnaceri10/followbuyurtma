import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


load_dotenv(Path(__file__).resolve().parent.parent / ".env")


@dataclass(frozen=True)
class Settings:
    bot_token: str
    bot_username: str
    webhook_url: str
    api_secret: str
    admin_ids: frozenset[int]
    mini_app_url: str
    database_url: str
    d1_api_url: str

    @classmethod
    def from_env(cls) -> "Settings":
        admin_ids = frozenset(
            int(value.strip())
            for value in os.getenv("ADMIN_IDS", "").split(",")
            if value.strip()
        )
        return cls(
            bot_token=os.getenv("BOT_TOKEN", ""),
            bot_username=os.getenv("BOT_USERNAME", ""),
            webhook_url=os.getenv("WEBHOOK_URL", ""),
            api_secret=os.getenv("API_SECRET", ""),
            admin_ids=admin_ids,
            mini_app_url=os.getenv("MINI_APP_URL", ""),
            database_url=os.getenv("DATABASE_URL", "sqlite:///./follow_buyurtma.db"),
            d1_api_url=os.getenv("D1_API_URL", ""),
        )
