import logging
import re

import httpx
from aiogram import Bot, Dispatcher, F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import (
    KeyboardButton,
    Message,
    PreCheckoutQuery,
    ReplyKeyboardMarkup,
    WebAppInfo,
)

from .config import Settings
from .repository import Repository


logger = logging.getLogger(__name__)

LANGUAGE_LABELS = {
    "🇺🇿 O'zbekcha": "uz",
    "🇷🇺 Русский": "rus",
    "🇬🇧 English": "eng",
}

TEXTS = {
    "uz": {
        "choose_language": "Assalomu alaykum! Bot tilini tanlang:",
        "language_saved": "Til saqlandi.",
        "language_changed": "Til o'zgartirildi.",
        "invalid_language": "Til kodi noto'g'ri. uz, rus yoki eng dan foydalaning.",
        "language_usage": "Tilni o'zgartirish: /lang uz, /lang rus yoki /lang eng",
        "welcome": "Follow Buyurtma xizmatiga xush kelibsiz.",
        "banned": "Hisobingiz bloklangan. Yordam uchun administratorga murojaat qiling.",
        "referral": "📨 Do‘st taklif qilish",
        "referral_unavailable": "Referral ma’lumotlarini hozir olib bo‘lmadi.",
        "referral_summary": "Taklif havolangiz:\n{link}\n\nTaklif qilinganlar: {invited}\nBirinchi buyurtma qilganlar: {rewarded}\nTakliflardan daromad: {earned} UPcoin\nO‘zingiz olgan referral bonuslari: {received} UPcoin\n\nDo‘stingiz birinchi buyurtmasini yaratganda, sizga 2 UPcoin, unga esa tasodifiy 1–5 UPcoin bonus beriladi.",
        "referral_order_bonus": "Referral bonusi: sizga {amount} UPcoin berildi.",
        "join_required": "Davom etish uchun quyidagi kanal/guruhlarga obuna bo'ling:\n{channels}\n\nObuna bo'lgach, «A'zolikni tekshirish» tugmasini bosing.",
        "not_subscribed": "Hali barcha kanal/guruhlarga obuna bo'lmagansiz.",
        "check_failed": "Obunani tekshirib bo'lmadi. Bot kanal/guruhga qo'shilganini tekshiring va qayta urinib ko'ring.",
        "optional_channels": "Ixtiyoriy obuna kanallari:\n{channels}",
        "packages": "UPcoin paketini tanlang:",
        "package_missing": "Paket topilmadi. Qaytadan tanlang.",
        "orders_empty": "Hozircha buyurtmalar yo'q.",
        "balance": "Joriy balans: {amount} UPcoin",
        "order_usage": "Format: /order 100 2",
        "order_help": "Format: /order <obunachilar soni> <har bir obunachi uchun UPcoin>",
        "positive_numbers": "Ikkala qiymat ham musbat butun son bo'lishi kerak.",
        "insufficient": "UPcoin yetarli emas.",
        "order_failed": "Buyurtmani yaratishda xatolik yuz berdi. Keyinroq qayta urinib ko'ring.",
        "order_created": "Buyurtma yaratildi: {order}\nJami: {amount} UPcoin",
        "payment_ok": "To'lov tasdiqlandi. UPcoin balansingizga qo'shildi.",
        "payment_duplicate": "To'lov qayta ishlangan yoki topilmadi.",
        "generic_error": "So'rovni bajarib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.",
    },
    "rus": {
        "choose_language": "Здравствуйте! Выберите язык бота:",
        "language_saved": "Язык сохранён.",
        "language_changed": "Язык изменён.",
        "invalid_language": "Неверный код языка. Используйте uz, rus или eng.",
        "language_usage": "Сменить язык: /lang uz, /lang rus или /lang eng",
        "welcome": "Добро пожаловать в Follow Buyurtma.",
        "banned": "Ваш аккаунт заблокирован. Обратитесь к администратору за помощью.",
        "referral": "📨 Пригласить друга",
        "referral_unavailable": "Не удалось получить данные рефералов.",
        "referral_summary": "Ваша ссылка:\n{link}\n\nПриглашено: {invited}\nСоздали первый заказ: {rewarded}\nЗаработано на приглашениях: {earned} UPcoin\nПолучено реферальных бонусов: {received} UPcoin\n\nКогда друг создаст первый заказ, вы получите 2 UPcoin, а он — случайный бонус 1–5 UPcoin.",
        "referral_order_bonus": "Реферальный бонус: вам начислено {amount} UPcoin.",
        "join_required": "Чтобы продолжить, подпишитесь на каналы/группы:\n{channels}\n\nПосле подписки нажмите «Проверить подписку».",
        "not_subscribed": "Вы ещё не подписались на все каналы/группы.",
        "check_failed": "Не удалось проверить подписку. Убедитесь, что бот добавлен в канал/группу, и повторите попытку.",
        "optional_channels": "Каналы для необязательной подписки:\n{channels}",
        "packages": "Выберите пакет UPcoin:",
        "package_missing": "Пакет не найден. Выберите ещё раз.",
        "orders_empty": "Заказов пока нет.",
        "balance": "Текущий баланс: {amount} UPcoin",
        "order_usage": "Формат: /order 100 2",
        "order_help": "Формат: /order <количество подписчиков> <UPcoin на подписчика>",
        "positive_numbers": "Оба значения должны быть положительными целыми числами.",
        "insufficient": "Недостаточно UPcoin.",
        "order_failed": "Не удалось создать заказ. Попробуйте позже.",
        "order_created": "Заказ создан: {order}\nВсего: {amount} UPcoin",
        "payment_ok": "Оплата подтверждена. UPcoin зачислены на ваш баланс.",
        "payment_duplicate": "Платёж уже обработан или не найден.",
        "generic_error": "Не удалось выполнить запрос. Попробуйте позже.",
    },
    "eng": {
        "choose_language": "Welcome! Choose the bot language:",
        "language_saved": "Language saved.",
        "language_changed": "Language changed.",
        "invalid_language": "Invalid language code. Use uz, rus, or eng.",
        "language_usage": "Change language: /lang uz, /lang rus, or /lang eng",
        "welcome": "Welcome to Follow Buyurtma.",
        "banned": "Your account is blocked. Please contact an administrator for help.",
        "referral": "📨 Invite a friend",
        "referral_unavailable": "Referral information is currently unavailable.",
        "referral_summary": "Your invite link:\n{link}\n\nInvited: {invited}\nCreated a first order: {rewarded}\nEarned from invites: {earned} UPcoin\nReferral bonuses received: {received} UPcoin\n\nWhen your friend creates their first order, you receive 2 UPcoin and they receive a random 1–5 UPcoin bonus.",
        "referral_order_bonus": "Referral bonus: {amount} UPcoin credited to you.",
        "join_required": "Subscribe to these channels/groups to continue:\n{channels}\n\nThen press “Check subscription”.",
        "not_subscribed": "You have not subscribed to all required channels/groups yet.",
        "check_failed": "Could not verify subscription. Ensure the bot is added to the channel/group and try again.",
        "optional_channels": "Optional channels to follow:\n{channels}",
        "packages": "Choose an UPcoin package:",
        "package_missing": "Package not found. Please choose again.",
        "orders_empty": "You have no orders yet.",
        "balance": "Current balance: {amount} UPcoin",
        "order_usage": "Format: /order 100 2",
        "order_help": "Format: /order <subscriber count> <UPcoin per subscriber>",
        "positive_numbers": "Both values must be positive integers.",
        "insufficient": "Not enough UPcoin.",
        "order_failed": "The order could not be created. Please try again later.",
        "order_created": "Order created: {order}\nTotal: {amount} UPcoin",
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
    "mini_app": {
        "uz": "📊 Mini App",
        "rus": "📊 Mini App",
        "eng": "📊 Mini App",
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


def build_bot(settings: Settings, repository: Repository):
    bot = Bot(settings.bot_token)
    dispatcher = Dispatcher()
    router = Router()

    def localized(lang: str, key: str, **values: object) -> str:
        return TEXTS.get(lang, TEXTS["uz"])[key].format(**values)

    async def activity_middleware(handler, event, data):
        user = getattr(event, "from_user", None)
        record_activity = getattr(repository, "record_activity", None)
        if user and callable(record_activity) and not getattr(event, "successful_payment", None):
            try:
                activity = record_activity(user.id, user.username, user.first_name)
            except (ValueError, httpx.HTTPError):
                logger.exception("Could not record activity for user %s", user.id)
                await event.answer(localized("uz", "generic_error"))
                return None
            if activity.get("active") is False:
                lang = activity.get("language", "uz")
                await event.answer(localized(lang, "banned"))
                return None
        return await handler(event, data)

    router.message.outer_middleware(activity_middleware)

    def subscription_channels() -> tuple[list[str], list[str]]:
        required = list(settings.required_channels)
        optional = []
        read_channels = getattr(repository, "list_subscription_channels", None)
        if callable(read_channels):
            for channel in read_channels():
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
        return list(dict.fromkeys(required)), list(dict.fromkeys(optional))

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
        ]
        if settings.mini_app_url:
            rows.append([
                KeyboardButton(
                    text=MENU_LABELS["mini_app"][lang],
                    web_app=WebAppInfo(url=settings.mini_app_url),
                )
            ])
        rows.append([KeyboardButton(text=MENU_LABELS["referral"][lang])])
        rows.append([KeyboardButton(text=MENU_LABELS["change_language"][lang])])
        return ReplyKeyboardMarkup(keyboard=rows, resize_keyboard=True, is_persistent=True)

    def membership_keyboard(lang: str) -> ReplyKeyboardMarkup:
        return ReplyKeyboardMarkup(
            keyboard=[
                [KeyboardButton(text=MENU_LABELS["check_membership"][lang])],
                [KeyboardButton(text=MENU_LABELS["change_language"][lang])],
            ],
            resize_keyboard=True,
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
        missing = []
        required, _ = subscription_channels() if channels is None else (channels, [])
        for channel in required:
            member = await bot.get_chat_member(chat_id=channel, user_id=user_id)
            if member.status not in {"member", "administrator", "creator"} and not (
                member.status == "restricted" and getattr(member, "is_member", False)
            ):
                missing.append(channel)
        return not missing, missing

    async def has_access(message: Message, user_id: int, lang: str) -> bool:
        try:
            required, _ = subscription_channels()
        except (ValueError, httpx.HTTPError):
            logger.exception("Could not retrieve global subscription channels")
            await message.answer(localized(lang, "check_failed"))
            return False
        if not required:
            return True
        try:
            subscribed, missing = await membership_status(user_id, required)
        except TelegramAPIError:
            logger.exception("Telegram channel membership check failed for user %s", user_id)
            await message.answer(localized(lang, "check_failed"))
            return False
        if not subscribed:
            links = "\n".join(
                f"• {channel} — https://t.me/{channel[1:]}" for channel in missing
            )
            await message.answer(
                localized(lang, "join_required", channels=links),
                reply_markup=membership_keyboard(lang),
            )
            return False
        return True

    async def send_welcome(message: Message, lang: str) -> None:
        await message.answer(localized(lang, "welcome"), reply_markup=main_menu(lang))
        try:
            _, optional = subscription_channels()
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
            stats = get_referral_stats(user.id)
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

    async def continue_start(message: Message, lang: str, notify_language: bool = False) -> None:
        if notify_language:
            await message.answer(localized(lang, "language_saved"))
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
        repository.ensure_user(user.id, user.username, user.first_name, referral_code)
        lang = repository.get_language(user.id)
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
        repository.ensure_user(user.id, user.username, user.first_name)
        requested = (command.args or "").strip().lower()
        if requested == "ru":
            requested = "rus"
        if requested:
            if requested not in TEXTS:
                await message.answer(localized(repository.get_language(user.id) or "uz", "invalid_language"))
                return
            repository.set_language(user.id, requested)
            await message.answer(localized(requested, "language_changed"))
            await continue_start(message, requested)
            return
        await message.answer(
            localized(repository.get_language(user.id) or "uz", "choose_language"),
            reply_markup=language_keyboard(),
        )

    @router.message(F.text.in_(set(LANGUAGE_LABELS)))
    async def select_language(message: Message) -> None:
        user = message.from_user
        if not user or not message.text:
            return
        repository.ensure_user(user.id, user.username, user.first_name)
        lang = LANGUAGE_LABELS[message.text]
        repository.set_language(user.id, lang)
        await continue_start(message, lang, notify_language=True)

    @router.pre_checkout_query()
    async def pre_checkout(query: PreCheckoutQuery) -> None:
        user = query.from_user
        record_activity = getattr(repository, "record_activity", None)
        if callable(record_activity):
            try:
                activity = record_activity(user.id, user.username, user.first_name)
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
        credited = repository.complete_payment(
            payment.invoice_payload,
            payment.telegram_payment_charge_id,
        )
        lang = repository.get_language(message.from_user.id) or "uz"
        key = "payment_ok" if credited else "payment_duplicate"
        await message.answer(localized(lang, key))

    @router.message(F.text.in_(set(MENU_LABELS["check_membership"].values())))
    async def check_membership(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = repository.get_language(user.id) or "uz"
        try:
            subscribed, _ = await membership_status(user.id)
        except (TelegramAPIError, ValueError, httpx.HTTPError):
            logger.exception("Telegram channel membership check failed for user %s", user.id)
            await message.answer(localized(lang, "check_failed"))
            return
        if not subscribed:
            await message.answer(
                localized(lang, "not_subscribed"),
                reply_markup=membership_keyboard(lang),
            )
            return
        await send_welcome(message, lang)

    @router.message(F.text.in_(set(MENU_LABELS["change_language"].values())))
    async def change_language_from_keyboard(message: Message) -> None:
        lang = repository.get_language(message.from_user.id) or "uz"
        await message.answer(
            localized(lang, "choose_language"),
            reply_markup=language_keyboard(),
        )

    @router.message(Command("referral"))
    async def referral_command(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        await send_referral_info(message, repository.get_language(user.id) or "uz")

    @router.message(F.text.in_(set(MENU_LABELS["referral"].values())))
    async def referral_menu(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        await send_referral_info(message, repository.get_language(user.id) or "uz")

    @router.message(F.text.in_(set(MENU_LABELS["buy_coin"].values())))
    async def buy_coin(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = repository.get_language(user.id) or "uz"
        if not await has_access(message, user.id, lang):
            return
        try:
            packages = repository.list_packages()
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
        lang = repository.get_language(user.id) or "uz"
        if not await has_access(message, user.id, lang):
            return
        match = re.match(r"^💠 ([1-9]\d*) · ", message.text)
        if not match:
            return
        try:
            payment = repository.create_payment(user.id, int(match.group(1)))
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
        lang = repository.get_language(message.from_user.id) or "uz"
        await message.answer(localized(lang, "welcome"), reply_markup=main_menu(lang))

    @router.message(F.text.in_(set(MENU_LABELS["balance"].values())))
    async def balance(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = repository.get_language(user.id) or "uz"
        if not await has_access(message, user.id, lang):
            return
        amount = repository.get_balance(user.id)
        await message.answer(localized(lang, "balance", amount=amount))

    @router.message(F.text.in_(set(MENU_LABELS["my_orders"].values())))
    async def my_orders(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        lang = repository.get_language(user.id) or "uz"
        if not await has_access(message, user.id, lang):
            return
        orders = repository.list_orders(user.id)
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
        lang = repository.get_language(message.from_user.id) or "uz"
        await message.answer(
            localized(lang, "order_help"),
            reply_markup=main_menu(lang),
        )

    @router.message(Command("order"))
    async def create_order(message: Message, command: CommandObject) -> None:
        user = message.from_user
        if not user:
            return
        lang = repository.get_language(user.id) or "uz"
        if not await has_access(message, user.id, lang):
            return
        parts = (command.args or "").split()
        if len(parts) != 2:
            await message.answer(localized(lang, "order_usage"))
            return
        try:
            subscribers, per_coin = map(int, parts)
        except ValueError:
            await message.answer(localized(lang, "positive_numbers"))
            return
        if subscribers < 1 or per_coin < 1:
            await message.answer(localized(lang, "positive_numbers"))
            return
        try:
            result = repository.create_order(user.id, subscribers, per_coin)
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

    dispatcher.include_router(router)
    return bot, dispatcher
