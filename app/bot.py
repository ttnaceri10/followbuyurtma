from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    PreCheckoutQuery,
)
from aiogram.types import SuccessfulPayment

from .config import Settings
from .repository import Repository


def build_bot(settings: Settings, repository: Repository):
    bot = Bot(settings.bot_token)
    dispatcher = Dispatcher()
    router = Router()

    def main_menu() -> InlineKeyboardMarkup:
        return InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text="Yangi buyurtma", callback_data="new_order")],
            [InlineKeyboardButton(text="UPcoin olish", callback_data="buy_coin")],
            [InlineKeyboardButton(text="Buyurtmalarim", callback_data="my_orders")],
            [InlineKeyboardButton(text="Balans", callback_data="balance")],
            [InlineKeyboardButton(text="Mini App", web_app={"url": settings.mini_app_url})],
        ])

    @router.message(CommandStart())
    async def start(message: Message) -> None:
        user = message.from_user
        if not user:
            return
        repository.ensure_user(user.id, user.username, user.first_name)
        await message.answer(
            "Assalomu alaykum! Follow Buyurtma xizmatiga xush kelibsiz.",
            reply_markup=main_menu(),
        )

    @router.pre_checkout_query()
    async def pre_checkout(query: PreCheckoutQuery) -> None:
        await query.answer(ok=True)

    @router.message(F.successful_payment)
    async def successful_payment(message: Message) -> None:
        payment = message.successful_payment
        if not payment:
            return
        credited = repository.complete_payment(
            payment.invoice_payload,
            payment.telegram_payment_charge_id,
        )
        if credited:
            await message.answer("To'lov tasdiqlandi. UPcoin balansingizga qo'shildi.")
        else:
            await message.answer("Bu to'lov allaqachon qayta ishlangan yoki topilmadi.")

    @router.callback_query(F.data == "buy_coin")
    async def buy_coin(callback) -> None:
        packages = repository.list_packages()
        buttons = [
            [InlineKeyboardButton(
                text=f"{package['name']} — {package['upcoins']} UPcoin / {package['stars']} Stars",
                callback_data=f"package:{package['id']}",
            )]
            for package in packages
        ]
        await callback.message.answer("Paket tanlang:", reply_markup=InlineKeyboardMarkup(inline_keyboard=buttons))
        await callback.answer()

    @router.callback_query(F.data.startswith("package:"))
    async def package_selected(callback) -> None:
        user = callback.from_user
        package_id = int(callback.data.split(":", 1)[1])
        try:
            payment = repository.create_payment(user.id, package_id)
        except LookupError:
            await callback.answer("Paket topilmadi", show_alert=True)
            return
        await bot.send_invoice(
            chat_id=user.id,
            title=payment["title"],
            description=payment["description"],
            payload=payment["payload"],
            currency="XTR",
            prices=[{"label": "UPcoin", "amount": payment["stars"]}],
        )
        await callback.answer()

    @router.callback_query(F.data == "balance")
    async def balance(callback) -> None:
        amount = repository.get_balance(callback.from_user.id)
        await callback.message.answer(f"Joriy balans: {amount} UPcoin")
        await callback.answer()

    @router.callback_query(F.data == "my_orders")
    async def my_orders(callback) -> None:
        orders = repository.list_orders(callback.from_user.id)
        if not orders:
            await callback.message.answer("Hozircha buyurtmalar yo'q.")
        else:
            lines = [
                f"{order['public_id']} — {order['status']} — "
                f"{order['completed_subscribers']}/{order['total_subscribers']} "
                f"({order['percentage']}%)"
                for order in orders[:10]
            ]
            await callback.message.answer("\n".join(lines))
        await callback.answer()

    @router.callback_query(F.data == "new_order")
    async def new_order(callback) -> None:
        await callback.message.answer(
            "Buyurtmani /order 100 2 ko'rinishida yuboring:\n"
            "/order <obunachilar soni> <har bir obunachi uchun UPcoin>"
        )
        await callback.answer()

    @router.message(F.text.startswith("/order "))
    async def create_order(message: Message) -> None:
        parts = message.text.split()
        if len(parts) != 3:
            await message.answer("Format: /order 100 2")
            return
        try:
            subscribers = int(parts[1])
            per_coin = int(parts[2])
            if subscribers < 1 or per_coin < 1:
                raise ValueError
            result = repository.create_order(message.from_user.id, subscribers, per_coin)
        except ValueError as exc:
            await message.answer(str(exc) if str(exc) == "UPcoin yetarli emas" else "Sonlar musbat bo'lishi kerak.")
            return
        await message.answer(
            f"Buyurtma yaratildi: {result['public_id']}\n"
            f"Jami: {result['total_upcoins']} UPcoin"
        )

    dispatcher.include_router(router)
    return bot, dispatcher
