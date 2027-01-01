import asyncio
import logging
import re
import time
from collections.abc import Callable
from typing import Any, TypeVar
from urllib.parse import quote

import httpx
from aiogram import Bot, Dispatcher, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    CallbackQuery,
    ChatMemberUpdated,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    PreCheckoutQuery,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

from .config import Settings
from .repository import Repository


logger = logging.getLogger(__name__)
T = TypeVar("T")
MAX_SAFE_INTEGER = 9_007_199_254_740_991
BOT_STATUS_CACHE_SECONDS = 10
BOT_STATUS_CACHE_LIMIT = 2048


def _normalize_order_channel(value: str) -> str | None:
    match = re.fullmatch(
        r"(?:(?:https?://)?(?:www\.)?t\.me/)?@?([A-Za-z0-9_]{5,32})/?",
        value.strip(),
        re.IGNORECASE,
    )
    return f"@{match.group(1)}" if match else None


def _positive_integer(value: str) -> int | None:
    if not re.fullmatch(r"[1-9]\d*", value.strip()):
        return None
    number = int(value)
    return number if number <= MAX_SAFE_INTEGER else None


async def _repository_call(
    method: Callable[..., T],
    *args: Any,
    **kwargs: Any,
) -> T:
    return await asyncio.to_thread(method, *args, **kwargs)


LANGUAGE_LABELS = {
    "🇺🇿 O'zbekcha": "uz",
    "🇷🇺 Русский": "rus",
    "🇬🇧 English": "eng",
}

TEXTS = {
    "uz": {
        "choose_language": "Assalomu alaykum! Bot tilini tanlang:",
        "language_changed": "Til o'zgartirildi.",
        "invalid_language": "Til kodi noto'g'ri. uz, rus yoki eng dan foydalaning.",
        "language_usage": "Tilni o'zgartirish: /lang uz, /lang rus yoki /lang eng",
        "welcome": "Follow Buyurtma xizmatiga xush kelibsiz.",
        "welcome_new_user": "Yangi akkauntingiz tayyor. Buyurtma berish, UPcoin ishlash va do‘stlarni taklif qilish imkoniyatlaridan foydalaning.",
        "required_list": "Majburiy kanal va guruhlar:",
        "welcome_referral": "Siz do‘stingiz taklif havolasi orqali ro‘yxatdan o‘tdingiz. Birinchi buyurtmangizni yaratganingizda referral bonusi hisobingizga qo‘shiladi.",
        "account_info": "Akkaunt ma’lumotlari:\nNickname: {nickname}\nID: {user_id}\nTelegram ID: {telegram_id}\nBalans: {balance} UPcoin",
        "banned": "Hisobingiz bloklangan. Yordam uchun administratorga murojaat qiling.",
        "telegram_id_link_invalid": "Telegram ID tasdiqlash kodi noto'g'ri yoki eskirgan. Mini App profilidan yangi kod oling.",
        "telegram_id_link_failed": "Telegram ID o'zgartirilmadi. Mini App profilidan yangi kod olib qayta urinib ko'ring.",
        "telegram_id_link_success": "Telegram ID muvaffaqiyatli o'zgartirildi. Endi Mini App'ni yangi akkauntingizdan oching.",
        "referral": "📨 Do‘st taklif qilish",
        "referral_unavailable": "Referral ma’lumotlarini hozir olib bo‘lmadi.",
        "referral_summary": "Taklif havolangiz:\n{link}\n\nTaklif qilinganlar: {invited}\nBirinchi buyurtma qilganlar: {rewarded}\nTakliflardan daromad: {earned} UPcoin\nO‘zingiz olgan referral bonuslari: {received} UPcoin\n\nDo‘stingiz birinchi buyurtmasini yaratganda, sizga 2 UPcoin, unga esa tasodifiy 1–5 UPcoin bonus beriladi.",
        "referral_public": "Follow Buyurtma’ga qo‘shiling va UPcoin ishlang!\n\nMening taklif havolam:\n{link}",
        "referral_share": "Ulashish",
        "referral_private": "Shaxsiy taklif statistikangiz:\nTaklif qilgan do‘stlaringiz: {invited}\nTakliflardan jami ishlaganingiz: {earned} UPcoin",
        "referral_order_bonus": "Referral bonusi: sizga {amount} UPcoin berildi.",
        "join_required": "Davom etish uchun quyidagi kanal/guruhlarga obuna bo'ling va pastdagi tekshirish tugmasini bosing:\n{channels}",
        "not_subscribed": "Hali barcha kanal/guruhlarga obuna bo'lmagansiz.",
        "check_failed": "Obunani tekshirib bo'lmadi. Bot kanal/guruhga qo'shilganini tekshiring va qayta urinib ko'ring.",
        "optional_channels": "Ixtiyoriy obuna kanallari:\n{channels}",
        "packages": "UPcoin paketini tanlang:",
        "package_missing": "Paket topilmadi. Qaytadan tanlang.",
        "orders_empty": "Hozircha buyurtmalar yo'q.",
        "balance": "Joriy balans: {amount} UPcoin",
        "order_channel_prompt": "Kanal havolasini yoki @username yuboring:",
        "order_per_coin_prompt": "Har bir obunachi uchun beriladigan UPcoin miqdorini yuboring:",
        "order_subscribers_prompt": "Nechta obunachi buyurtma qilmoqchisiz?",
        "order_payment_prompt": "Buyurtma jami: {total} UPcoin.\nTo'lov usulini tanlang:\n1 — UPcoin\n2 — Telegram Stars (1 UPcoin = 1 Star)",
        "order_summary": "Kanal: {channel}\nHar bir obunachi: {per_coin} UPcoin\nObunachilar: {subscribers}\nJami: {total} UPcoin",
        "order_payment_upcoin": "1️⃣ UPcoin",
        "order_payment_stars": "2️⃣ ⭐ Telegram Stars",
        "order_channel_invalid": "Ochiq Telegram kanal havolasi yoki @username kiriting.",
        "order_number_invalid": "Musbat butun son kiriting.",
        "order_total_invalid": "Umumiy hisob juda katta. Kichikroq son kiriting.",
        "order_payment_invalid": "1 (UPcoin) yoki 2 (Telegram Stars) ni tanlang.",
        "order_cancelled": "Buyurtma yaratish bekor qilindi.",
        "order_invoice_title": "Buyurtma uchun to'lov",
        "order_invoice_description": "{total} UPcoin buyurtma to'lovi (Telegram Stars)",
        "order_invoice_sent": "To'lov invoice'i yuborildi: {stars} Stars.",
        "stars_order_created": "Stars to'lovi tasdiqlandi.\nBuyurtma: {order}\nJami: {amount} UPcoin ({stars} Stars)",
        "insufficient": "UPcoin yetarli emas.",
        "order_failed": "Buyurtma yaratilmadi. Balansni va kanal ochiqligini tekshiring; bot kanalda admin bo‘lsin.",
        "order_created": "Buyurtma yaratildi: {order}\nJami: {amount} UPcoin\nTo'lov: {method}",
        "order_verify_success": "Obuna tasdiqlandi. Sizga {amount} UPcoin berildi.",
        "order_verify_join_first": "Avval ko‘rsatilgan kanalga obuna bo‘ling.",
        "order_verify_failed": "Tekshirilmadi. Buyurtma kanalida bot adminligini va kanal username’ini tekshiring.",
        "order_verify_invalid": "Buyurtma raqami noto‘g‘ri.",
        "payment_ok": "To'lov tasdiqlandi. UPcoin balansingizga qo'shildi.",
        "payment_duplicate": "To'lov qayta ishlangan yoki topilmadi.",
        "generic_error": "Serverga ulanib bo‘lmadi. Internetni tekshirib, birozdan keyin qayta urinib ko‘ring.",
    },
    "rus": {
        "choose_language": "Здравствуйте! Выберите язык бота:",
        "language_changed": "Язык изменён.",
        "invalid_language": "Неверный код языка. Используйте uz, rus или eng.",
        "language_usage": "Сменить язык: /lang uz, /lang rus или /lang eng",
        "welcome": "Добро пожаловать в Follow Buyurtma.",
        "welcome_new_user": "Ваш аккаунт готов. Создавайте заказы, зарабатывайте UPcoin и приглашайте друзей.",
        "required_list": "Обязательные каналы и группы:",
        "welcome_referral": "Вы зарегистрировались по приглашению друга. Реферальный бонус будет начислен после создания вашего первого заказа.",
        "account_info": "Данные аккаунта:\nНикнейм: {nickname}\nID: {user_id}\nTelegram ID: {telegram_id}\nБаланс: {balance} UPcoin",
        "banned": "Ваш аккаунт заблокирован. Обратитесь к администратору за помощью.",
        "telegram_id_link_invalid": "Код подтверждения Telegram ID неверен или устарел. Получите новый код в профиле Mini App.",
        "telegram_id_link_failed": "Telegram ID не изменён. Получите новый код в профиле Mini App и попробуйте ещё раз.",
        "telegram_id_link_success": "Telegram ID успешно изменён. Откройте Mini App в новом аккаунте.",
        "referral": "📨 Пригласить друга",
        "referral_unavailable": "Не удалось получить данные рефералов.",
        "referral_summary": "Ваша ссылка:\n{link}\n\nПриглашено: {invited}\nСоздали первый заказ: {rewarded}\nЗаработано на приглашениях: {earned} UPcoin\nПолучено реферальных бонусов: {received} UPcoin\n\nКогда друг создаст первый заказ, вы получите 2 UPcoin, а он — случайный бонус 1–5 UPcoin.",
        "referral_public": "Присоединяйтесь к Follow Buyurtma и зарабатывайте UPcoin!\n\nМоя ссылка-приглашение:\n{link}",
        "referral_share": "Поделиться",
        "referral_private": "Ваша личная статистика приглашений:\nПриглашено друзей: {invited}\nВсего заработано с приглашений: {earned} UPcoin",
        "referral_order_bonus": "Реферальный бонус: вам начислено {amount} UPcoin.",
        "join_required": "Чтобы продолжить, подпишитесь на каналы/группы и нажмите кнопку проверки ниже:\n{channels}",
        "not_subscribed": "Вы ещё не подписались на все каналы/группы.",
        "check_failed": "Не удалось проверить подписку. Убедитесь, что бот добавлен в канал/группу, и повторите попытку.",
        "optional_channels": "Каналы для необязательной подписки:\n{channels}",
        "packages": "Выберите пакет UPcoin:",
        "package_missing": "Пакет не найден. Выберите ещё раз.",
        "orders_empty": "Заказов пока нет.",
        "balance": "Текущий баланс: {amount} UPcoin",
        "order_channel_prompt": "Отправьте ссылку на канал или @username:",
        "order_per_coin_prompt": "Сколько UPcoin начислять за каждого подписчика?",
        "order_subscribers_prompt": "Сколько подписчиков заказать?",
        "order_payment_prompt": "Итого: {total} UPcoin.\nВыберите способ оплаты:\n1 — UPcoin\n2 — Telegram Stars (1 UPcoin = 1 Star)",
        "order_summary": "Канал: {channel}\nЗа подписчика: {per_coin} UPcoin\nПодписчиков: {subscribers}\nИтого: {total} UPcoin",
        "order_payment_upcoin": "1️⃣ UPcoin",
        "order_payment_stars": "2️⃣ ⭐ Telegram Stars",
        "order_channel_invalid": "Отправьте ссылку на открытый Telegram-канал или @username.",
        "order_number_invalid": "Введите положительное целое число.",
        "order_total_invalid": "Общая сумма слишком большая. Введите меньшее число.",
        "order_payment_invalid": "Выберите 1 (UPcoin) или 2 (Telegram Stars).",
        "order_cancelled": "Создание заказа отменено.",
        "order_invoice_title": "Оплата заказа",
        "order_invoice_description": "Оплата заказа на {total} UPcoin (Telegram Stars)",
        "order_invoice_sent": "Счёт отправлен: {stars} Stars.",
        "stars_order_created": "Оплата Stars подтверждена.\nЗаказ: {order}\nИтого: {amount} UPcoin ({stars} Stars)",
        "insufficient": "Недостаточно UPcoin.",
        "order_failed": "Заказ не создан. Проверьте баланс и доступность канала; бот должен быть администратором.",
        "order_created": "Заказ создан: {order}\nВсего: {amount} UPcoin\nОплата: {method}",
        "order_verify_success": "Подписка подтверждена. Вам начислено {amount} UPcoin.",
        "order_verify_join_first": "Сначала подпишитесь на указанный канал.",
        "order_verify_failed": "Проверка не выполнена. Проверьте, что бот — администратор канала и username указан верно.",
        "order_verify_invalid": "Номер заказа указан неверно.",
        "payment_ok": "Оплата подтверждена. UPcoin зачислены на ваш баланс.",
        "payment_duplicate": "Платёж уже обработан или не найден.",
        "generic_error": "Нет связи с сервером. Проверьте интернет и повторите позже.",
    },
    "eng": {
        "choose_language": "Welcome! Choose the bot language:",
        "language_changed": "Language changed.",
        "invalid_language": "Invalid language code. Use uz, rus, or eng.",
        "language_usage": "Change language: /lang uz, /lang rus, or /lang eng",
        "welcome": "Welcome to Follow Buyurtma.",
        "welcome_new_user": "Your account is ready. Place orders, earn UPcoin, and invite your friends.",
        "required_list": "Required channels and groups:",
        "welcome_referral": "You joined through a friend's invite link. Your referral bonus will be credited after you create your first order.",
        "account_info": "Account information:\nNickname: {nickname}\nID: {user_id}\nTelegram ID: {telegram_id}\nBalance: {balance} UPcoin",
        "banned": "Your account is blocked. Please contact an administrator for help.",
        "telegram_id_link_invalid": "The Telegram ID confirmation code is invalid or expired. Get a new code in the Mini App profile.",
        "telegram_id_link_failed": "Telegram ID was not changed. Get a new code in the Mini App profile and try again.",
        "telegram_id_link_success": "Telegram ID changed successfully. Open the Mini App from your new account.",
        "referral": "📨 Invite a friend",
        "referral_unavailable": "Referral information is currently unavailable.",
        "referral_summary": "Your invite link:\n{link}\n\nInvited: {invited}\nCreated a first order: {rewarded}\nEarned from invites: {earned} UPcoin\nReferral bonuses received: {received} UPcoin\n\nWhen your friend creates their first order, you receive 2 UPcoin and they receive a random 1–5 UPcoin bonus.",
        "referral_public": "Join Follow Buyurtma and earn UPcoin!\n\nMy invite link:\n{link}",
        "referral_share": "Share",
        "referral_private": "Your private invite statistics:\nFriends invited: {invited}\nTotal earned from invites: {earned} UPcoin",
        "referral_order_bonus": "Referral bonus: {amount} UPcoin credited to you.",
        "join_required": "Subscribe to these channels/groups and press the check button below:\n{channels}",
        "not_subscribed": "You have not subscribed to all required channels/groups yet.",
        "check_failed": "Could not verify subscription. Ensure the bot is added to the channel/group and try again.",
        "optional_channels": "Optional channels to follow:\n{channels}",
        "packages": "Choose an UPcoin package:",
        "package_missing": "Package not found. Please choose again.",
        "orders_empty": "You have no orders yet.",
        "balance": "Current balance: {amount} UPcoin",
        "order_channel_prompt": "Send the channel link or @username:",
        "order_per_coin_prompt": "How many UPcoin should each subscriber receive?",
        "order_subscribers_prompt": "How many subscribers do you want to order?",
        "order_payment_prompt": "Order total: {total} UPcoin.\nChoose a payment method:\n1 — UPcoin\n2 — Telegram Stars (1 UPcoin = 1 Star)",
        "order_summary": "Channel: {channel}\nPer subscriber: {per_coin} UPcoin\nSubscribers: {subscribers}\nTotal: {total} UPcoin",
        "order_payment_upcoin": "1️⃣ UPcoin",
        "order_payment_stars": "2️⃣ ⭐ Telegram Stars",
        "order_channel_invalid": "Send a public Telegram channel link or @username.",
        "order_number_invalid": "Enter a positive integer.",
        "order_total_invalid": "The total is too large. Enter a smaller number.",
        "order_payment_invalid": "Choose 1 (UPcoin) or 2 (Telegram Stars).",
        "order_cancelled": "Order creation cancelled.",
        "order_invoice_title": "Order payment",
        "order_invoice_description": "Payment for an order of {total} UPcoin (Telegram Stars)",
        "order_invoice_sent": "Payment invoice sent: {stars} Stars.",
        "stars_order_created": "Stars payment confirmed.\nOrder: {order}\nTotal: {amount} UPcoin ({stars} Stars)",
        "insufficient": "Not enough UPcoin.",
        "order_failed": "Order not created. Check your balance and channel access; the bot must be an admin.",
        "order_created": "Order created: {order}\nTotal: {amount} UPcoin\nPayment: {method}",
        "order_verify_success": "Subscription verified. You received {amount} UPcoin.",
        "order_verify_join_first": "Subscribe to the channel first.",
        "order_verify_failed": "Could not verify. Check that the bot is a channel admin and the username is correct.",
        "order_verify_invalid": "The order number is invalid.",
        "payment_ok": "Payment confirmed. UPcoin have been added to your balance.",
        "payment_duplicate": "This payment was already processed or was not found.",
        "generic_error": "Could not reach the server. Check your connection and try again shortly.",
    },
}

MENU_LABELS = {
    "new_order": {
        "uz": "🛒 Yangi buyurtma",
        "rus": "🛒 Новый заказ",
        "eng": "🛒 New order",
    },
    "buy_coin": {
        "uz": "💎 UPcoin sotib olish",
        "rus": "💎 Купить UPcoin",
        "eng": "💎 Buy UPcoin",
    },
    "my_orders": {
        "uz": "📦 Buyurtmalarim",
        "rus": "📦 Мои заказы",
        "eng": "📦 My orders",
    },
    "balance": {
        "uz": "💰 Balans",
        "rus": "💰 Баланс",
        "eng": "💰 Balance",
    },
    "referral": {
        "uz": "📨 Do‘st taklif qilish",
        "rus": "📨 Пригласить друга",
        "eng": "📨 Invite a friend",
    },
    "earn_upcoins": {
        "uz": "💸 UPcoin ishlash",
        "rus": "💸 Заработать UPcoin",
        "eng": "💸 Earn UPcoin",
    },
    "change_language": {
        "uz": "🌐 Tilni o'zgartirish",
        "rus": "🌐 Сменить язык",
        "eng": "🌐 Change language",
    },
    "check_membership": {
        "uz": "🔄 A'zolikni tekshirish",
        "rus": "🔄 Проверить подписку",
        "eng": "🔄 Check subscription",
    },
    "cancel": {
        "uz": "⬅️ Bekor qilish",
        "rus": "⬅️ Отмена",
        "eng": "⬅️ Cancel",
    },
}
NEW_ORDER_LABELS = set(MENU_LABELS["new_order"].values()) | {
    "Buyurtma",
    "🛒 Yangi buyurtma",
    "🛒 Новый заказ",
    "🛒 New order",
}


def main_menu(lang: str) -> ReplyKeyboardMarkup:
    rows = [
        [KeyboardButton(text=MENU_LABELS["earn_upcoins"][lang])],
        [
            KeyboardButton(text=MENU_LABELS["new_order"][lang]),
            KeyboardButton(text=MENU_LABELS["buy_coin"][lang]),
        ],
        [
            KeyboardButton(text=MENU_LABELS["my_orders"][lang]),
            KeyboardButton(text=MENU_LABELS["balance"][lang]),
        ],
        [KeyboardButton(text=MENU_LABELS["referral"][lang])],
        [KeyboardButton(text=MENU_LABELS["change_language"][lang])],
    ]
    return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True, is_persistent=True)


def membership_keyboard(lang: str, channels: list[str]) -> InlineKeyboardMarkup:
    rows = [
        [InlineKeyboardButton(
            text=channel,
            url=f"https://t.me/{channel.removeprefix('@')}",
        )]
        for channel in channels
    ]
    rows.append([
        InlineKeyboardButton(
            text=MENU_LABELS["check_membership"][lang],
            callback_data="check_membership",
        ),
    ])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def build_bot(settings: Settings, repository: Repository):
    bot = Bot(settings.bot_token)
    dispatcher = Dispatcher()
    router = Router()
    record_activity = getattr(repository, "record_activity", None)
    user_languages: dict[int, str] = {}
    subscription_cache: tuple[float, list[str], list[str]] | None = None
    activity_cache: dict[int, tuple[float, dict]] = {}
    premium_access_cache: dict[int, tuple[float, bool]] = {}
    membership_cache: dict[str, tuple[float, list[str]]] = {}

    def remember_language(user_id: int, language: str) -> None:
        user_languages.pop(user_id, None)
        user_languages[user_id] = language
        if len(user_languages) > 2048:
            user_languages.pop(next(iter(user_languages)))

    def localized(lang: str, key: str, **values: object) -> str:
        return TEXTS.get(lang, TEXTS["uz"])[key].format(**values)

    async def user_language(user_id: int) -> str:
        cached = user_languages.get(user_id)
        if cached in TEXTS:
            return cached
        language = await _repository_call(repository.get_language, user_id)
        return language if language in TEXTS else "uz"

    def cache_subscription_channels(
        channels: list[dict],
    ) -> tuple[list[str], list[str]]:
        nonlocal subscription_cache
        required = list(settings.required_channels)
        optional = []
        for channel in channels:
            username = channel.get("chat_username")
            subscription_type = channel.get("subscription_type")
            if not isinstance(username, str) or not re.fullmatch(r"@[A-Za-z0-9_]{5,32}", username):
                raise ValueError("Backend obuna kanali noto'g'ri formatda")
            if subscription_type == "required":
                required.append(username)
            elif subscription_type == "optional":
                optional.append(username)
            else:
                raise ValueError("Backend obuna turi noto'g'ri")
        required = list(dict.fromkeys(required))
        optional = list(dict.fromkeys(optional))
        subscription_cache = (
            time.monotonic(),
            required,
            optional,
        )
        return required, optional

    async def ensure_user(
        user_id: int,
        username: str | None,
        first_name: str | None,
        referral_code: str | None = None,
    ) -> None:
        if referral_code or not callable(record_activity):
            await _repository_call(
                repository.ensure_user,
                user_id,
                username,
                first_name,
                referral_code,
            )

    async def set_user_language(user_id: int, language: str) -> None:
        await _repository_call(repository.set_language, user_id, language)
        remember_language(user_id, language)

    async def activity_middleware(handler, event, data):
        user = getattr(event, "from_user", None)
        if user and callable(record_activity) and not getattr(event, "successful_payment", None):
            now = time.monotonic()
            cached_activity = activity_cache.get(user.id)
            if (
                cached_activity
                and cached_activity[0] > now
                and cached_activity[1].get("active") is True
            ):
                activity = cached_activity[1]
            else:
                started_at = time.perf_counter()
                try:
                    activity = await _repository_call(
                        record_activity,
                        user.id,
                        user.username,
                        user.first_name,
                        not subscription_cache or time.monotonic() - subscription_cache[0] >= 10,
                    )
                except (ValueError, httpx.HTTPError):
                    logger.exception("Could not record activity for user %s", user.id)
                    await event.answer(localized("uz", "generic_error"))
                    return None
                elapsed = time.perf_counter() - started_at
                if elapsed >= 1.5:
                    logger.warning(
                        "Bot activity backend request took %.2fs for user %s",
                        elapsed,
                        user.id,
                    )
                if activity.get("active") is True:
                    activity_cache[user.id] = (
                        time.monotonic() + BOT_STATUS_CACHE_SECONDS,
                        activity,
                    )
                    if len(activity_cache) > BOT_STATUS_CACHE_LIMIT:
                        activity_cache.pop(next(iter(activity_cache)))
                else:
                    activity_cache.pop(user.id, None)
            language = activity.get("language")
            if language in TEXTS:
                remember_language(user.id, language)
            channels = activity.get("subscription_channels")
            if isinstance(channels, list):
                try:
                    cache_subscription_channels(channels)
                except ValueError:
                    logger.warning("Activity response contains invalid subscription channels")
            if activity.get("active") is False:
                lang = language if language in TEXTS else "uz"
                await event.answer(localized(lang, "banned"))
                return None
            premium_access_cache[user.id] = (
                time.monotonic() + BOT_STATUS_CACHE_SECONDS,
                activity.get("premium_active") is True,
            )
            if len(premium_access_cache) > BOT_STATUS_CACHE_LIMIT:
                premium_access_cache.pop(next(iter(premium_access_cache)))
        return await handler(event, data)

    router.message.outer_middleware(activity_middleware)

    async def subscription_channels() -> tuple[list[str], list[str]]:
        nonlocal subscription_cache
        now = time.monotonic()
        if subscription_cache and now - subscription_cache[0] < 10:
            return subscription_cache[1].copy(), subscription_cache[2].copy()
        read_channels = getattr(repository, "list_subscription_channels", None)
        channels = await _repository_call(read_channels) if callable(read_channels) else []
        required, optional = cache_subscription_channels(channels)
        return required.copy(), optional.copy()

    async def user_subscription_channels(
        user_id: int,
    ) -> tuple[list[str], list[str]]:
        required, optional = await subscription_channels()
        premium_status = premium_access_cache.get(user_id)
        if premium_status and premium_status[0] > time.monotonic() and premium_status[1]:
            return [], optional
        return required, optional

    def language_keyboard() -> ReplyKeyboardMarkup:
        return ReplyKeyboardMarkup(
            keyboard=[
                [KeyboardButton(text=label)]
                for label in LANGUAGE_LABELS
            ],
            resize_keyboard=True,
            one_time_keyboard=True,
            is_persistent=True,
        )

    def package_keyboard(packages: list[dict], lang: str) -> ReplyKeyboardMarkup:
        rows = [
            [KeyboardButton(
                text=f"💠 {package['id']} · {package['name']} — "
                     f"{package['upcoins']} UPcoin / {package['stars']} Stars"
            )]
            for package in packages
        ]
        rows.append([KeyboardButton(text=MENU_LABELS["cancel"][lang])])
        return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True, is_persistent=True)

    def order_flow_keyboard(lang: str, payment_methods: bool = False) -> ReplyKeyboardMarkup:
        rows = []
        if payment_methods:
            rows.append([
                KeyboardButton(text=TEXTS[lang]["order_payment_upcoin"]),
                KeyboardButton(text=TEXTS[lang]["order_payment_stars"]),
            ])
        rows.append([KeyboardButton(text=MENU_LABELS["cancel"][lang])])
        return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True)

    async def membership_status(
        user_id: int,
        channels: list[str] | None = None,
    ) -> tuple[bool, list[str]]:
        required, _ = await subscription_channels() if channels is None else (channels, [])
        cache_key = f"{user_id}:{','.join(required)}"
        cached = membership_cache.get(cache_key)
        if cached and cached[0] > time.monotonic():
            return True, []
        started_at = time.perf_counter()
        members = await asyncio.gather(*(
            bot.get_chat_member(chat_id=channel, user_id=user_id)
            for channel in required
        ))
        elapsed = time.perf_counter() - started_at
        if elapsed >= 1.5:
            logger.warning(
                "Telegram membership checks took %.2fs for user %s",
                elapsed,
                user_id,
            )
        missing = [
            channel
            for channel, member in zip(required, members)
            if member.status not in {"member", "administrator", "creator"} and not (
                member.status == "restricted" and getattr(member, "is_member", False)
            )
        ]
        if not missing:
            membership_cache[cache_key] = (
                time.monotonic() + BOT_STATUS_CACHE_SECONDS,
                [],
            )
            if len(membership_cache) > BOT_STATUS_CACHE_LIMIT:
                membership_cache.pop(next(iter(membership_cache)))
        return not missing, missing

    async def has_access(message: Message, user_id: int, lang: str) -> bool:
        try:
            required, _ = await user_subscription_channels(user_id)
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not retrieve global subscription channels")
            await message.answer(localized(lang, "check_failed"))
            return False
        if not required:
            return True
        try:
            subscribed, _ = await membership_status(user_id, required)
        except TelegramAPIError:
            logger.exception("Telegram channel membership check failed for user %s", user_id)
            await message.answer(localized(lang, "check_failed"))
            return False
        if not subscribed:
            links = "\n".join(
                f"• {channel}" for channel in required
            )
            await message.answer(
                localized(lang, "join_required", channels=links),
                reply_markup=membership_keyboard(lang, required),
            )
            return False
        return True

    async def send_welcome(
        message: Message,
        lang: str,
        show_optional_channels: bool = True,
        user_id: int | None = None,
    ) -> None:
        await message.answer(localized(lang, "welcome"), reply_markup=main_menu(lang))
        if show_optional_channels:
            try:
                _, optional = await subscription_channels()
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not retrieve optional subscription channels")
                await message.answer(localized(lang, "check_failed"))
                return
            if optional:
                links = "\n".join(
                    f"• {channel} — https://t.me/{channel[1:]}" for channel in optional
                )
                await message.answer(localized(lang, "optional_channels", channels=links))
        get_user_profile = getattr(repository, "get_user_profile", None)
        target_user_id = user_id or (
            message.from_user.id if message.from_user else None
        )
        if target_user_id is None or not callable(get_user_profile):
            logger.error("User profile lookup is unavailable for bot welcome message")
            await message.answer(localized(lang, "generic_error"))
            return
        try:
            profile = await _repository_call(get_user_profile, target_user_id)
        except (ValueError, LookupError, httpx.HTTPError):
            logger.exception("Could not retrieve bot profile for user %s", target_user_id)
            await message.answer(localized(lang, "generic_error"))
            return
        await message.answer(localized(
            lang,
            "account_info",
            nickname=profile.get("nickname") or profile.get("first_name") or "—",
            user_id=profile["id"],
            telegram_id=profile["telegram_id"],
            balance=profile["balance"],
        ))
        if target_user_id in new_users_pending_welcome:
            new_users_pending_welcome.discard(target_user_id)
            await message.answer(localized(lang, "welcome_new_user"))
            try:
                stats = await _repository_call(repository.get_referral_stats, target_user_id)
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not retrieve referral onboarding data for user %s", target_user_id)
                await message.answer(localized(lang, "generic_error"))
                return
            if stats.get("has_referrer"):
                await message.answer(localized(lang, "welcome_referral"))

    async def send_referral_info(message: Message, lang: str) -> None:
        user = message.from_user
        get_referral_stats = getattr(repository, "get_referral_stats", None)
        bot_username = settings.bot_username.strip().lstrip("@")
        if not user or not callable(get_referral_stats) or not re.fullmatch(
            r"[A-Za-z0-9_]{5,32}", bot_username,
        ):
            await message.answer(localized(lang, "referral_unavailable"))
            return
        try:
            stats = await _repository_call(get_referral_stats, user.id)
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not retrieve referral data for user %s", user.id)
            await message.answer(localized(lang, "referral_unavailable"))
            return
        code = stats.get("referral_code")
        if not isinstance(code, str) or not re.fullmatch(r"[A-F0-9]{32}", code):
            await message.answer(localized(lang, "referral_unavailable"))
            return
        link = f"https://t.me/{bot_username}?start=ref_{code}"
        await message.answer(
            localized(lang, "referral_public", link=link),
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(
                    text=localized(lang, "referral_share"),
                    url=(
                        "https://t.me/share/url?url="
                        f"{quote(link, safe='')}&text="
                        f"{quote(localized(lang, 'referral_public', link=''), safe='')}"
                    ),
                ),
            ]]),
        )
        await message.answer(localized(
            lang,
            "referral_private",
            invited=stats.get("invited_count", 0),
            earned=stats.get("earned_upcoins", 0),
        ))

    new_users_pending_welcome: set[int] = set()

    async def continue_start(
        message: Message,
        lang: str,
    ) -> None:
        user = message.from_user
        if not user:
            return
        try:
            required, optional = await user_subscription_channels(user.id)
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not retrieve start subscription channels")
            await message.answer(localized(lang, "check_failed"))
            return
        try:
            subscribed, _ = await membership_status(user.id, required)
        except TelegramAPIError:
            logger.exception("Telegram membership check failed during start for user %s", user.id)
            await message.answer(localized(lang, "check_failed"))
            return
        if not subscribed:
            await message.answer(
                localized(
                    lang,
                    "join_required",
                    channels="\n".join(f"• {channel}" for channel in required),
                ),
                reply_markup=membership_keyboard(lang, required),
            )
            if optional:
                optional_links = "\n".join(
                    f"• {channel} — https://t.me/{channel[1:]}" for channel in optional
                )
                await message.answer(localized(lang, "optional_channels", channels=optional_links))
            return
        if required:
            required_links = "\n".join(f"• {channel}" for channel in required)
            await message.answer(localized(lang, "required_list") + "\n" + required_links)
        if optional:
            optional_links = "\n".join(
                f"• {channel} — https://t.me/{channel[1:]}" for channel in optional
            )
            await message.answer(localized(lang, "optional_channels", channels=optional_links))
        await send_welcome(message, lang, show_optional_channels=False)

    @router.message(CommandStart())
    async def start(message: Message, command: CommandObject) -> None:
        user = message.from_user
        if not user:
            return
        referral_code = None
        start_argument = (command.args or "").strip()
        if start_argument.startswith("link_"):
            token = start_argument.removeprefix("link_")
            confirm_link = getattr(repository, "confirm_telegram_id_change", None)
            lang = user_languages.get(user.id, "uz")
            if not re.fullmatch(r"[a-f0-9]{32}", token) or not callable(confirm_link):
                await message.answer(localized(lang, "telegram_id_link_invalid"))
                return
            try:
                confirmed = await _repository_call(confirm_link, user.id, token)
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not confirm Telegram ID change for user %s", user.id)
                await message.answer(localized(lang, "telegram_id_link_failed"))
                return
            if not confirmed:
                await message.answer(localized(lang, "telegram_id_link_failed"))
                return
            await message.answer(
                localized(lang, "telegram_id_link_success"),
                reply_markup=main_menu(lang),
            )
            return
        if start_argument.startswith("ref_"):
            candidate = start_argument.removeprefix("ref_").upper()
            if re.fullmatch(r"[A-F0-9]{32}", candidate):
                referral_code = candidate
        await ensure_user(user.id, user.username, user.first_name, referral_code)
        lang = await user_language(user.id)
        if lang not in TEXTS:
            new_users_pending_welcome.add(user.id)
            await message.answer(
                localized("uz", "choose_language"),
                reply_markup=language_keyboard(),
            )
            return
        await continue_start(message, lang)

    @router.message(Command("lang"))
    async def change_language(message: Message, command: CommandObject) -> None:
        user = message.from_user
        if not user:
            return
        await ensure_user(user.id, user.username, user.first_name)
        requested = (command.args or "").strip().lower()
        if requested == "ru":
            requested = "rus"
        if requested:
            if requested not in TEXTS:
                await message.answer(localized(await user_language(user.id), "invalid_language"))
                return
            await set_user_language(user.id, requested)
            await message.answer(localized(requested, "language_changed"))
            await continue_start(message, requested)
            return
        await message.answer(
            localized(await user_language(user.id), "choose_language"),
            reply_markup=language_keyboard(),
        )

    @router.message(F.text.in_(set(LANGUAGE_LABELS)))
    async def select_language(message: Message) -> None:
        user = message.from_user
        if not user or not message.text:
            return
        await ensure_user(user.id, user.username, user.first_name)
        lang = LANGUAGE_LABELS[message.text]
        await set_user_language(user.id, lang)
        await message.answer(localized(lang, "language_changed"))
        await continue_start(message, lang)

    @router.pre_checkout_query()
    async def pre_checkout(query: PreCheckoutQuery) -> None:
        user = query.from_user
        if callable(record_activity):
            try:
                activity = await _repository_call(
                    record_activity,
                    user.id,
                    user.username,
                    user.first_name,
                )
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not check payment eligibility for user %s", user.id)
                await query.answer(
                    ok=False,
                    error_message=localized("uz", "generic_error"),
                )
                return
            if activity.get("active") is False:
                await query.answer(
                    ok=False,
                    error_message=localized(activity.get("language", "uz"), "banned"),
                )
                return
        if query.invoice_payload.startswith("stars-order:"):
            validate_payment = getattr(repository, "validate_stars_order_payment", None)
            try:
                valid = callable(validate_payment) and await _repository_call(
                    validate_payment,
                    user.id,
                    query.invoice_payload,
                    query.total_amount,
                    query.currency,
                )
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not validate Stars order payment for user %s", user.id)
                valid = False
            if not valid:
                await query.answer(
                    ok=False,
                    error_message=localized(await user_language(user.id), "order_failed"),
                )
                return
        elif query.invoice_payload.startswith(("upcoin-topup:", "premium:")):
            validate_payment = getattr(repository, "validate_upcoin_stars_payment", None)
            try:
                valid = callable(validate_payment) and await _repository_call(
                    validate_payment,
                    user.id,
                    query.invoice_payload,
                    query.total_amount,
                    query.currency,
                )
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not validate UPcoin Stars payment for user %s", user.id)
                valid = False
            if not valid:
                await query.answer(
                    ok=False,
                    error_message=localized(await user_language(user.id), "generic_error"),
                )
                return
        await query.answer(ok=True)

    @router.message(F.successful_payment)
    async def successful_payment(message: Message) -> None:
        payment = message.successful_payment
        if not payment or not message.from_user:
            return
        if payment.invoice_payload.startswith("stars-order:"):
            result = await _repository_call(
                repository.complete_stars_order_payment,
                message.from_user.id,
                payment.invoice_payload,
                payment.telegram_payment_charge_id,
                payment.total_amount,
                payment.currency,
            )
            lang = await user_language(message.from_user.id)
            await message.answer(localized(
                lang,
                "stars_order_created",
                order=result["public_id"],
                amount=result["total_upcoins"],
                stars=result["stars"],
            ))
            return
        credited = await _repository_call(
            repository.complete_payment,
            payment.invoice_payload,
            payment.telegram_payment_charge_id,
        )
        if payment.invoice_payload.startswith("premium:"):
            await message.answer(
                "Premium obunangiz faollashtirildi."
                if credited
                else "Premium to‘lovi oldin qayta ishlangan yoki faollashtirilmadi."
            )
            return
        lang = await user_language(message.from_user.id)
        key = "payment_ok" if credited else "payment_duplicate"
        await message.answer(localized(lang, key))

    @router.message(F.text.in_(set(MENU_LABELS["check_membership"].values())))
    async def check_membership(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        try:
            required, _ = await user_subscription_channels(user.id)
            subscribed, _ = await membership_status(user.id, required)
        except (TelegramAPIError, ValueError, httpx.HTTPError):
            logger.exception("Telegram channel membership check failed for user %s", user.id)
            await message.answer(localized(lang, "check_failed"))
            return
        if not subscribed:
            await message.answer(
                localized(lang, "not_subscribed"),
                reply_markup=membership_keyboard(lang, required),
            )
            return
        await send_welcome(message, lang, user_id=user.id)

    @router.callback_query(F.data == "check_membership")
    async def check_membership_callback(callback: CallbackQuery) -> None:
        user = callback.from_user
        lang = await user_language(user.id)
        try:
            required, _ = await user_subscription_channels(user.id)
            subscribed, _ = await membership_status(user.id, required)
        except (ValueError, httpx.HTTPError, TelegramAPIError):
            logger.exception("Could not verify required channel membership for user %s", user.id)
            await callback.answer(localized(lang, "check_failed"), show_alert=True)
            return
        if not subscribed:
            await callback.answer(localized(lang, "not_subscribed"), show_alert=True)
            return
        await callback.answer()
        message = callback.message
        if isinstance(message, Message):
            await message.edit_reply_markup(reply_markup=None)
            await send_welcome(message, lang, user_id=user.id)

    @router.message(F.text.in_(set(MENU_LABELS["earn_upcoins"].values())))
    async def earn_upcoins(message: Message) -> None:
        lang = await user_language(message.from_user.id)
        text = {
            "uz": "UPcoin ishlash uchun buyurtmalar kanaliga o‘ting:",
            "rus": "Для заработка UPcoin перейдите в канал заказов:",
            "eng": "For earning UPcoin, open the orders channel:",
        }[lang]
        await message.answer(
            text,
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(
                    text="https://t.me/FollowBuyurtmalar",
                    url="https://t.me/FollowBuyurtmalar",
                )
            ]]),
        )

    @router.message(F.text.in_(set(MENU_LABELS["change_language"].values())))
    async def change_language_from_keyboard(message: Message) -> None:
        lang = await user_language(message.from_user.id)
        await message.answer(
            localized(lang, "choose_language"),
            reply_markup=language_keyboard(),
        )

    @router.message(Command("referral"))
    async def referral_command(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        await send_referral_info(message, await user_language(user.id))

    @router.message(F.text.in_(set(MENU_LABELS["referral"].values())))
    async def referral_menu(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        await send_referral_info(message, await user_language(user.id))

    @router.message(F.text.in_(set(MENU_LABELS["buy_coin"].values())))
    async def buy_coin(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        try:
            packages = await _repository_call(repository.list_packages)
        except (ValueError, RuntimeError):
            logger.exception("Could not retrieve UPcoin packages")
            await message.answer(localized(lang, "generic_error"))
            return
        await message.answer(
            localized(lang, "packages"),
            reply_markup=package_keyboard(packages, lang),
        )

    @router.message(F.text.regexp(re.compile(r"^💠 [1-9]\d* · ")))
    async def select_package(message: Message) -> None:
        user = message.from_user
        if not user or not message.text:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        match = re.match(r"^💠 ([1-9]\d*) · ", message.text)
        if not match:
            return
        try:
            payment = await _repository_call(
                repository.create_payment,
                user.id,
                int(match.group(1)),
            )
        except LookupError:
            await message.answer(localized(lang, "package_missing"))
            return
        await bot.send_invoice(
            chat_id=user.id,
            title=payment["title"],
            description=payment["description"],
            payload=payment["payload"],
            currency="XTR",
            prices=[{"label": "UPcoin", "amount": payment["stars"]}],
        )

    @router.message(F.text.in_(set(MENU_LABELS["cancel"].values())))
    async def cancel_keyboard(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        try:
            await _repository_call(repository.clear_order_draft, user.id)
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not clear order draft for user %s", user.id)
            await message.answer(localized(lang, "generic_error"))
            return
        await message.answer(localized(lang, "welcome"), reply_markup=main_menu(lang))

    @router.message(F.text.in_(set(MENU_LABELS["balance"].values())))
    async def balance(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        amount = await _repository_call(repository.get_balance, user.id)
        await message.answer(localized(lang, "balance", amount=amount))

    @router.message(F.text.in_(set(MENU_LABELS["my_orders"].values())))
    async def my_orders(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        orders = await _repository_call(repository.list_orders, user.id)
        if not orders:
            await message.answer(localized(lang, "orders_empty"))
            return
        lines = [
            f"{order['public_id']} — {order['status']} — "
            f"{order['completed_subscribers']}/{order['total_subscribers']} "
            f"({order['percentage']}%)"
            for order in orders[:10]
        ]
        miniapp_url = settings.mini_app_url or ""
        markup = None
        if miniapp_url:
            markup = InlineKeyboardMarkup(inline_keyboard=[[
                InlineKeyboardButton(
                    text="Mini App: buyurtmalar va obunachilar",
                    web_app=WebAppInfo(url=miniapp_url),
                )
            ]])
        await message.answer("\n".join(lines), reply_markup=markup)

    @router.message(F.text.in_(NEW_ORDER_LABELS))
    async def new_order(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        try:
            await _repository_call(
                repository.save_order_draft,
                user.id,
                "channel",
            )
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not start order flow for user %s", user.id)
            await message.answer(localized(lang, "generic_error"))
            return
        await message.answer(
            localized(lang, "order_channel_prompt"),
            reply_markup=order_flow_keyboard(lang),
        )

    @router.message(F.text)
    async def order_flow_input(message: Message) -> None:
        user = message.from_user
        if not user or not message.text:
            return
        try:
            draft = await _repository_call(repository.get_order_draft, user.id)
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not retrieve order draft for user %s", user.id)
            await message.answer(
                localized(await user_language(user.id), "generic_error")
            )
            return
        if not draft:
            return

        lang = await user_language(user.id)
        value = message.text.strip()
        step = draft["step"]
        channel = draft.get("channel_username")
        per_coin = draft.get("per_subscriber_upcoins")
        subscribers = draft.get("subscribers")

        if step == "channel":
            channel = _normalize_order_channel(value)
            if not channel:
                await message.answer(
                    localized(lang, "order_channel_invalid"),
                    reply_markup=order_flow_keyboard(lang),
                )
                return
            next_step = "per_coin"
            prompt_key = "order_per_coin_prompt"
        elif step == "per_coin":
            per_coin = _positive_integer(value)
            if per_coin is None:
                await message.answer(
                    localized(lang, "order_number_invalid"),
                    reply_markup=order_flow_keyboard(lang),
                )
                return
            next_step = "subscribers"
            prompt_key = "order_subscribers_prompt"
        elif step == "subscribers":
            subscribers = _positive_integer(value)
            if subscribers is None:
                await message.answer(
                    localized(lang, "order_number_invalid"),
                    reply_markup=order_flow_keyboard(lang),
                )
                return
            if per_coin is None or subscribers * per_coin > MAX_SAFE_INTEGER:
                await message.answer(
                    localized(lang, "order_total_invalid"),
                    reply_markup=order_flow_keyboard(lang),
                )
                return
            total = subscribers * per_coin
            try:
                await _repository_call(
                    repository.save_order_draft,
                    user.id,
                    "payment",
                    channel,
                    per_coin,
                    subscribers,
                )
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not save order totals for user %s", user.id)
                await message.answer(localized(lang, "generic_error"))
                return
            await message.answer(
                localized(
                    lang,
                    "order_summary",
                    channel=channel,
                    per_coin=per_coin,
                    subscribers=subscribers,
                    total=total,
                )
                + "\n\n"
                + localized(lang, "order_payment_prompt", total=total),
                reply_markup=order_flow_keyboard(lang, payment_methods=True),
            )
            return

        if step != "payment":
            logger.error("Unknown order draft step %r for user %s", step, user.id)
            await _repository_call(repository.clear_order_draft, user.id)
            await message.answer(localized(lang, "order_failed"))
            return

        is_upcoin = value in {"1", TEXTS[lang]["order_payment_upcoin"]}
        is_stars = value in {"2", TEXTS[lang]["order_payment_stars"]}
        if not is_upcoin and not is_stars:
            await message.answer(
                localized(lang, "order_payment_invalid"),
                reply_markup=order_flow_keyboard(lang, payment_methods=True),
            )
            return
        if not channel or not per_coin or not subscribers:
            logger.error("Order draft for user %s is incomplete at payment step", user.id)
            await _repository_call(repository.clear_order_draft, user.id)
            await message.answer(localized(lang, "order_failed"))
            return

        try:
            if is_stars:
                payment = await _repository_call(
                    repository.create_stars_order_payment,
                    user.id,
                    subscribers,
                    per_coin,
                    channel,
                )
                await _repository_call(repository.clear_order_draft, user.id)
                try:
                    await bot.send_invoice(
                        chat_id=user.id,
                        title=localized(lang, "order_invoice_title"),
                        description=localized(
                            lang,
                            "order_invoice_description",
                            total=payment["upcoins"],
                        ),
                        payload=payment["payload"],
                        currency="XTR",
                        prices=[{
                            "label": localized(lang, "order_invoice_title"),
                            "amount": payment["stars"],
                        }],
                    )
                except TelegramAPIError:
                    try:
                        await _repository_call(
                            repository.save_order_draft,
                            user.id,
                            "payment",
                            channel,
                            per_coin,
                            subscribers,
                        )
                    except (ValueError, httpx.HTTPError):
                        logger.exception(
                            "Could not restore Stars order draft for user %s",
                            user.id,
                        )
                    raise
                await message.answer(
                    localized(lang, "order_invoice_sent", stars=payment["stars"]),
                    reply_markup=main_menu(lang),
                )
                return

            result = await _repository_call(
                repository.create_order,
                user.id,
                subscribers,
                per_coin,
                channel_username=channel,
            )
        except ValueError as exc:
            if "UPcoin yetarli emas" in str(exc):
                await message.answer(
                    localized(lang, "insufficient"),
                    reply_markup=order_flow_keyboard(lang, payment_methods=True),
                )
            else:
                logger.warning("Order payment failed for user %s: %s", user.id, exc)
                await message.answer(
                    str(exc) or localized(lang, "order_failed"),
                    reply_markup=order_flow_keyboard(lang, payment_methods=True),
                )
            return
        except (TelegramAPIError, httpx.HTTPError):
            logger.exception("Could not process order payment for user %s", user.id)
            await message.answer(
                localized(lang, "order_failed"),
                reply_markup=order_flow_keyboard(lang, payment_methods=True),
            )
            return

        response = localized(
            lang,
            "order_created",
            order=result["public_id"],
            amount=result["total_upcoins"],
            method="UPcoin",
        )
        referral_rewards = result.get("referral_rewards")
        if referral_rewards:
            response += "\n" + localized(
                lang,
                "referral_order_bonus",
                amount=referral_rewards["invitee_upcoins"],
            )
        markup = main_menu(lang)
        if settings.mini_app_url:
            markup = ReplyKeyboardMarkup(
                keyboard=[
                    [KeyboardButton(
                        text="Mini App: buyurtma va obunachilar",
                        web_app=WebAppInfo(url=settings.mini_app_url),
                    )],
                    *markup.keyboard,
                ],
                resize_keyboard=True,
            )
        await message.answer(response, reply_markup=markup)

    @router.callback_query(F.data.startswith("upcoin_request:"))
    async def decide_upcoin_payment_request(callback: CallbackQuery) -> None:
        user = callback.from_user
        parts = (callback.data or "").split(":", 2)
        if len(parts) != 3 or parts[1] not in {"approve", "reject"}:
            await callback.answer("To‘lov so‘rovi noto‘g‘ri.", show_alert=True)
            return
        decide_request = getattr(repository, "decide_upcoin_request", None)
        try:
            updated = callable(decide_request) and await _repository_call(
                decide_request,
                parts[2],
                user.id,
                parts[1],
            )
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not process UPcoin request decision by admin %s", user.id)
            await callback.answer("Qarorni saqlab bo‘lmadi. Qayta urinib ko‘ring.", show_alert=True)
            return
        if not updated:
            await callback.answer("So‘rov allaqachon ko‘rib chiqilgan.", show_alert=True)
            return
        if callback.message:
            try:
                await callback.message.edit_reply_markup(reply_markup=None)
            except TelegramAPIError:
                logger.exception("Could not remove processed UPcoin request buttons")
        await callback.answer(
            "To‘lov tasdiqlandi." if parts[1] == "approve" else "To‘lov rad etildi.",
        )

    @router.chat_member()
    async def order_channel_membership_changed(event: ChatMemberUpdated) -> None:
        member = event.new_chat_member.user
        if not event.chat.username or event.from_user.id != member.id:
            return
        old_status = event.old_chat_member.status
        new_status = event.new_chat_member.status
        old_was_member = old_status in {"member", "administrator", "creator"} or (
            old_status == "restricted" and event.old_chat_member.is_member
        )
        new_is_member = new_status in {"member", "administrator", "creator"} or (
            new_status == "restricted" and event.new_chat_member.is_member
        )
        membership = "left" if new_status in {"left", "kicked"} and old_was_member else (
            "member" if new_is_member and old_status in {"left", "kicked"} else None
        )
        if not membership:
            return
        update_membership = getattr(repository, "update_order_channel_membership", None)
        if not callable(update_membership):
            return
        try:
            result = await _repository_call(
                update_membership,
                member.id,
                f"@{event.chat.username}",
                membership,
            )
        except (ValueError, httpx.HTTPError):
            logger.exception(
                "Could not process channel leave for user %s in %s",
                member.id,
                event.chat.username,
            )
            return
        if membership != "left" or not result.get("notified"):
            return
        channel_url = f"https://t.me/{event.chat.username}"
        keyboard = InlineKeyboardMarkup(inline_keyboard=[[
            InlineKeyboardButton(text="Kanalga qayta obuna bo‘lish", url=channel_url),
        ]])
        name = member.full_name or member.username or str(member.id)
        try:
            await event.bot.send_message(
                member.id,
                (
                    f"Hurmatli {name}!\n"
                    "Siz kanalni tark etdingiz.\n"
                    "Kanalga qayta obuna bo‘lishingizni so‘raymiz.\n"
                    "Agar muammo bo‘lgan bo‘lsa /help buyrug‘i bilan adminga murojaat qilishingiz mumkin."
                ),
                reply_markup=keyboard,
            )
        except TelegramAPIError:
            logger.exception(
                "Could not send channel leave warning to user %s",
                member.id,
            )

    @router.callback_query(F.data.startswith("verify_order:"))
    async def verify_order_subscription(callback: CallbackQuery) -> None:
        user = callback.from_user
        callback_data = callback.data or ""
        public_id = callback_data.partition(":")[2]
        lang = await user_language(user.id) if user else "uz"
        if not re.fullmatch(r"\d{1,20}", public_id):
            await callback.answer(localized(lang, "order_verify_invalid"), show_alert=True)
            return
        verify_order = getattr(repository, "verify_order_subscription", None)
        if not user or not callable(verify_order):
            await callback.answer(localized(lang, "order_verify_failed"), show_alert=True)
            return
        try:
            result = await _repository_call(
                verify_order,
                f"#{public_id}",
                user.id,
                user.username,
                user.first_name,
                user.last_name,
            )
        except (ValueError, httpx.HTTPError) as exc:
            logger.warning("Order subscription verification failed for user %s: %s", user.id, exc)
            message = (
                localized(lang, "order_verify_join_first")
                if str(exc).startswith("Avval kanalga obuna") or
                "majburiy kanallarga obuna" in str(exc).casefold()
                else localized(lang, "order_verify_failed")
            )
            await callback.answer(message, show_alert=True)
            return
        if result.get("already_rewarded"):
            await callback.answer(
                "Siz bu Kanalga Allaqachon Obuna bo‘lgansiz!",
                show_alert=True,
            )
            return
        await callback.answer(
            localized(
                lang,
                "order_verify_success",
                amount=result["reward_upcoins"],
            ),
            show_alert=True,
        )

    dispatcher.include_router(router)
    return bot, dispatcher
