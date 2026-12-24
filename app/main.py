import json
import logging
from pathlib import Path

from aiogram.types import Update
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.staticfiles import StaticFiles

from .bot import build_bot
from .config import Settings
from .database import Database
from .d1_client import D1Client
from .repository import Repository
from .security import verify_telegram_init_data


logging.basicConfig(level=logging.INFO)
settings = Settings.from_env()
if settings.d1_api_url:
    repository = D1Client(settings.d1_api_url, settings.api_secret, settings.admin_ids)
else:
    database = Database(settings.database_url)
    database.migrate()
    repository = Repository(database)

app = FastAPI(title="Follow Buyurtma")
miniapp_directory = Path(__file__).resolve().parent.parent / "miniapp"
app.mount("/miniapp", StaticFiles(directory=miniapp_directory, html=True), name="miniapp")


@app.on_event("shutdown")
async def close_repository() -> None:
    close = getattr(repository, "close", None)
    if callable(close):
        close()


bot = None
dispatcher = None
if settings.bot_token:
    bot, dispatcher = build_bot(settings, repository)


def require_api_secret(x_api_secret: str | None) -> None:
    if not settings.api_secret or not hmac_compare(x_api_secret, settings.api_secret):
        raise HTTPException(status_code=401, detail="Unauthorized")


def hmac_compare(value: str | None, expected: str) -> bool:
    if value is None:
        return False
    import hmac
    return hmac.compare_digest(value, expected)


@app.post("/webhook")
async def webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(
        default=None,
        alias="X-Telegram-Bot-Api-Secret-Token",
    ),
):
    if not bot or not dispatcher:
        raise HTTPException(status_code=503, detail="Bot sozlanmagan")
    if not hmac_compare(
        x_telegram_bot_api_secret_token,
        settings.telegram_webhook_secret,
    ):
        raise HTTPException(status_code=401, detail="Unauthorized")
    update = Update.model_validate(await request.json())
    await dispatcher.feed_update(bot, update)
    return {"ok": True}


@app.get("/api/packages")
async def packages():
    return {"packages": repository.list_packages()}


@app.get("/api/me/orders")
async def miniapp_orders(init_data: str = Header(default="", alias="X-Telegram-Init-Data")):
    try:
        identity = verify_telegram_init_data(init_data, settings.bot_token)
    except (ValueError, KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    return {"orders": repository.list_orders(identity["telegram_id"])}


@app.get("/api/me/orders/{order_id}")
async def miniapp_order(
    order_id: int,
    init_data: str = Header(default="", alias="X-Telegram-Init-Data"),
):
    try:
        identity = verify_telegram_init_data(init_data, settings.bot_token)
    except (ValueError, KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    try:
        return repository.get_order_subscribers(identity["telegram_id"], order_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/admin/orders/{order_id}/progress")
async def progress_order(
    order_id: int,
    completed: int,
    status: str,
    x_api_secret: str | None = Header(default=None),
):
    require_api_secret(x_api_secret)
    if status not in {"pending", "processing", "completed", "cancelled"}:
        raise HTTPException(status_code=400, detail="Noto'g'ri holat")
    if not repository.update_order_progress(order_id, completed, status):
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")
    return {"ok": True}


@app.post("/api/admin/payments/{charge_id}/refund")
async def refund_payment(
    charge_id: str,
    x_api_secret: str | None = Header(default=None),
):
    require_api_secret(x_api_secret)
    try:
        refunded = repository.refund_payment(charge_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not refunded:
        raise HTTPException(status_code=404, detail="To'lov topilmadi yoki qayta ishlangan")
    return {"ok": True}
