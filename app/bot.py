import asyncio
import logging
import re
import time
from collections.abc import Callable
from typing import Any, TypeVar

import httpx
from aiogram import Bot, Dispatcher, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    PreCheckoutQuery,
    ReplyKeyboardMarkup,
)

from .config import Settings
from .repository import Repository


logger = logging.getLogger(__name__)
T = TypeVar("T")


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
        "banned": "Hisobingiz bloklangan. Yordam uchun administratorga murojaat qiling.",
        "referral": "📨 Do‘st taklif qilish",
        "referral_unavailable": "Referral ma’lumotlarini hozir olib bo‘lmadi.",
        "referral_summary": "Taklif havolangiz:\n{link}\n\nTaklif qilinganlar: {invited}\nBirinchi buyurtma qilganlar: {rewarded}\nTakliflardan daromad: {earned} UPcoin\nO‘zingiz olgan referral bonuslari: {received} UPcoin\n\nDo‘stingiz birinchi buyurtmasini yaratganda, sizga 2 UPcoin, unga esa tasodifiy 1–5 UPcoin bonus beriladi.",
        "referral_order_bonus": "Referral bonusi: sizga {amount} UPcoin berildi.",
        "join_required": "Davom etish uchun quyidagi kanal/guruhlarga obuna bo'ling va pastdagi tekshirish tugmasini bosing:\n{channels}",
        "not_subscribed": "Hali barcha kanal/guruhlarga obuna bo'lmagansiz.",
        "check_failed": "Obunani tekshirib bo'lmadi. Bot kanal/guruhga qo'shilganini tekshiring va qayta urinib ko'ring.",
        "optional_channels": "Ixtiyoriy obuna kanallari:\n{channels}",
        "packages": "UPcoin paketini tanlang:",
        "package_missing": "Paket topilmadi. Qaytadan tanlang.",
        "orders_empty": "Hozircha buyurtmalar yo'q.",
        "balance": "Joriy balans: {amount} UPcoin",
        "order_usage": "Format: /order @kanal 100 2",
        "order_help": "Buyurtma: /order @kanal <obunachilar soni> <har bir obunachi uchun UPcoin>",
        "positive_numbers": "Ikkala qiymat ham musbat butun son bo'lishi kerak.",
        "insufficient": "UPcoin yetarli emas.",
        "order_failed": "Buyurtmani yaratishda xatolik yuz berdi. Keyinroq qayta urinib ko'ring.",
        "order_created": "Buyurtma yaratildi: {order}\nJami: {amount} UPcoin",
        "order_verify_success": "Obuna tasdiqlandi. Sizga {amount} UPcoin berildi.",
        "order_verify_join_first": "Avval ko‘rsatilgan kanalga obuna bo‘ling.",
        "order_verify_failed": "Obunani tekshirib bo‘lmadi. Keyinroq qayta urinib ko‘ring.",
        "order_verify_invalid": "Buyurtma raqami noto‘g‘ri.",
        "payment_ok": "To'lov tasdiqlandi. UPcoin balansingizga qo'shildi.",
        "payment_duplicate": "To'lov qayta ishlangan yoki topilmadi.",
        "generic_error": "So'rovni bajarib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.",
    },
    "rus": {
        "choose_language": "Здравствуйте! Выберите язык бота:",
        "language_changed": "Язык изменён.",
        "invalid_language": "Неверный код языка. Используйте uz, rus или eng.",
        "language_usage": "Сменить язык: /lang uz, /lang rus или /lang eng",
        "welcome": "Добро пожаловать в Follow Buyurtma.",
        "banned": "Ваш аккаунт заблокирован. Обратитесь к администратору за помощью.",
        "referral": "📨 Пригласить друга",
        "referral_unavailable": "Не удалось получить данные рефералов.",
        "referral_summary": "Ваша ссылка:\n{link}\n\nПриглашено: {invited}\nСоздали первый заказ: {rewarded}\nЗаработано на приглашениях: {earned} UPcoin\nПолучено реферальных бонусов: {received} UPcoin\n\nКогда друг создаст первый заказ, вы получите 2 UPcoin, а он — случайный бонус 1–5 UPcoin.",
        "referral_order_bonus": "Реферальный бонус: вам начислено {amount} UPcoin.",
        "join_required": "Чтобы продолжить, подпишитесь на каналы/группы и нажмите кнопку проверки ниже:\n{channels}",
        "not_subscribed": "Вы ещё не подписались на все каналы/группы.",
        "check_failed": "Не удалось проверить подписку. Убедитесь, что бот добавлен в канал/группу, и повторите попытку.",
        "optional_channels": "Каналы для необязательной подписки:\n{channels}",
        "packages": "Выберите пакет UPcoin:",
        "package_missing": "Пакет не найден. Выберите ещё раз.",
        "orders_empty": "Заказов пока нет.",
        "balance": "Текущий баланс: {amount} UPcoin",
        "order_usage": "Формат: /order @канал 100 2",
        "order_help": "Заказ: /order @канал <количество подписчиков> <UPcoin на подписчика>",
        "positive_numbers": "Оба значения должны быть положительными целыми числами.",
        "insufficient": "Недостаточно UPcoin.",
        "order_failed": "Не удалось создать заказ. Попробуйте позже.",
        "order_created": "Заказ создан: {order}\nВсего: {amount} UPcoin",
        "order_verify_success": "Подписка подтверждена. Вам начислено {amount} UPcoin.",
        "order_verify_join_first": "Сначала подпишитесь на указанный канал.",
        "order_verify_failed": "Не удалось проверить подписку. Попробуйте позже.",
        "order_verify_invalid": "Номер заказа указан неверно.",
        "payment_ok": "Оплата подтверждена. UPcoin зачислены на ваш баланс.",
        "payment_duplicate": "Платёж уже обработан или не найден.",
        "generic_error": "Не удалось выполнить запрос. Попробуйте позже.",
    },
    "eng": {
        "choose_language": "Welcome! Choose the bot language:",
        "language_changed": "Language changed.",
        "invalid_language": "Invalid language code. Use uz, rus, or eng.",
        "language_usage": "Change language: /lang uz, /lang rus, or /lang eng",
        "welcome": "Welcome to Follow Buyurtma.",
        "banned": "Your account is blocked. Please contact an administrator for help.",
        "referral": "📨 Invite a friend",
        "referral_unavailable": "Referral information is currently unavailable.",
        "referral_summary": "Your invite link:\n{link}\n\nInvited: {invited}\nCreated a first order: {rewarded}\nEarned from invites: {earned} UPcoin\nReferral bonuses received: {received} UPcoin\n\nWhen your friend creates their first order, you receive 2 UPcoin and they receive a random 1–5 UPcoin bonus.",
        "referral_order_bonus": "Referral bonus: {amount} UPcoin credited to you.",
        "join_required": "Subscribe to these channels/groups and press the check button below:\n{channels}",
        "not_subscribed": "You have not subscribed to all required channels/groups yet.",
        "check_failed": "Could not verify subscription. Ensure the bot is added to the channel/group and try again.",
        "optional_channels": "Optional channels to follow:\n{channels}",
        "packages": "Choose an UPcoin package:",
        "package_missing": "Package not found. Please choose again.",
        "orders_empty": "You have no orders yet.",
        "balance": "Current balance: {amount} UPcoin",
        "order_usage": "Format: /order @channel 100 2",
        "order_help": "Order: /order @channel <subscriber count> <UPcoin per subscriber>",
        "positive_numbers": "Both values must be positive integers.",
        "insufficient": "Not enough UPcoin.",
        "order_failed": "The order could not be created. Please try again later.",
        "order_created": "Order created: {order}\nTotal: {amount} UPcoin",
        "order_verify_success": "Subscription verified. You received {amount} UPcoin.",
        "order_verify_join_first": "Subscribe to the channel first.",
        "order_verify_failed": "The subscription could not be verified. Please try again later.",
        "order_verify_invalid": "The order number is invalid.",
        "payment_ok": "Payment confirmed. UPcoin have been added to your balance.",
        "payment_duplicate": "This payment was already processed or was not found.",
        "generic_error": "The request could not be completed. Please try again later.",
    },
}

MENU_LABELS = {
    "new_order": {
        "uz": "🛒 Yangi buyurtma",
        "rus": "🛒 Новый заказ",
        "eng": "🛒 New order",
    },
    "buy_coin": {
        "uz": "💎 UPcoin olish",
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


def main_menu(lang: str) -> ReplyKeyboardMarkup:
    rows = [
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

    async def membership_status(
        user_id: int,
        channels: list[str] | None = None,
    ) -> tuple[bool, list[str]]:
        required, _ = await subscription_channels() if channels is None else (channels, [])
        members = await asyncio.gather(*(
            bot.get_chat_member(chat_id=channel, user_id=user_id)
            for channel in required
        ))
        missing = [
            channel
            for channel, member in zip(required, members)
            if member.status not in {"member", "administrator", "creator"} and not (
                member.status == "restricted" and getattr(member, "is_member", False)
            )
        ]
        return not missing, missing

    async def has_access(message: Message, user_id: int, lang: str) -> bool:
        try:
            required, _ = await subscription_channels()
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

    async def send_welcome(message: Message, lang: str) -> None:
        await message.answer(localized(lang, "welcome"), reply_markup=main_menu(lang))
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
        await message.answer(localized(
            lang,
            "referral_summary",
            link=link,
            invited=stats.get("invited_count", 0),
            rewarded=stats.get("rewarded_count", 0),
            earned=stats.get("earned_upcoins", 0),
            received=stats.get("received_upcoins", 0),
        ))

    async def continue_start(message: Message, lang: str) -> None:
        user = message.from_user
        if user and not await has_access(message, user.id, lang):
            return
        await send_welcome(message, lang)

    @router.message(CommandStart())
    async def start(message: Message, command: CommandObject) -> None:
        user = message.from_user
        if not user:
            return
        referral_code = None
        start_argument = (command.args or "").strip()
        if start_argument.startswith("ref_"):
            candidate = start_argument.removeprefix("ref_").upper()
            if re.fullmatch(r"[A-F0-9]{32}", candidate):
                referral_code = candidate
        await ensure_user(user.id, user.username, user.first_name, referral_code)
        lang = await user_language(user.id)
        if lang not in TEXTS:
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
        await continue_start(message, lang, notify_language=True)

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
        await query.answer(ok=True)

    @router.message(F.successful_payment)
    async def successful_payment(message: Message) -> None:
        payment = message.successful_payment
        if not payment or not message.from_user:
            return
        credited = await _repository_call(
            repository.complete_payment,
            payment.invoice_payload,
            payment.telegram_payment_charge_id,
        )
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
            required, _ = await subscription_channels()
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
        await send_welcome(message, lang)

    @router.callback_query(F.data == "check_membership")
    async def check_membership_callback(callback: CallbackQuery) -> None:
        user = callback.from_user
        lang = await user_language(user.id)
        try:
            required, _ = await subscription_channels()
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
            await send_welcome(message, lang)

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
        lang = await user_language(message.from_user.id)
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
        await message.answer("\n".join(lines))

    @router.message(F.text.in_(set(MENU_LABELS["new_order"].values())))
    async def new_order(message: Message) -> None:
        lang = await user_language(message.from_user.id)
        await message.answer(
            localized(lang, "order_help"),
            reply_markup=main_menu(lang),
        )

    @router.message(Command("order"))
    async def create_order(message: Message, command: CommandObject) -> None:
        user = message.from_user
        if not user:
            return
        lang = await user_language(user.id)
        if not await has_access(message, user.id, lang):
            return
        parts = (command.args or "").split()
        if len(parts) != 3:
            await message.answer(localized(lang, "order_usage"))
            return
        try:
            channel_username = parts[0]
            subscribers, per_coin = map(int, parts[1:])
        except ValueError:
            await message.answer(localized(lang, "positive_numbers"))
            return
        if subscribers < 1 or per_coin < 1:
            await message.answer(localized(lang, "positive_numbers"))
            return
        try:
            result = await _repository_call(
                repository.create_order,
                user.id,
                subscribers,
                per_coin,
                channel_username=channel_username,
            )
        except ValueError as exc:
            if str(exc) == "UPcoin yetarli emas":
                await message.answer(localized(lang, "insufficient"))
            else:
                logger.exception("Order creation failed for Telegram user %s", user.id)
                await message.answer(localized(lang, "order_failed"))
            return
        response = localized(
            lang,
            "order_created",
            order=result["public_id"],
            amount=result["total_upcoins"],
        )
        referral_rewards = result.get("referral_rewards")
        if referral_rewards:
            response += "\n" + localized(
                lang,
                "referral_order_bonus",
                amount=referral_rewards["invitee_upcoins"],
            )
        await message.answer(response)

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
