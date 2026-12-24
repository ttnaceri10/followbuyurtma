# Follow Buyurtma

O'zbekcha Telegram bot va Mini App. Python backend: FastAPI + aiogram; bazani SQLite boshlang'ich migratsiya bilan boshqaradi.

## Cloudflare D1 backend

Production backend Cloudflare Workers va D1'dan foydalanadi:

- Worker: `https://follow-buyurtma.updbackend.workers.dev`
- D1: `follow-buyurtma-db`
- Migratsiya: `npx wrangler d1 migrations apply follow-buyurtma-db --remote`
- Deploy: `npm run deploy`

Python botni D1 bilan boglash uchun `.env`ga quyidagini qo'shing:

```env
D1_API_URL=https://follow-buyurtma.updbackend.workers.dev
API_SECRET=<Worker API_SECRET qiymati>
```

## Tez ishga tushirish

```powershell
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

`.env` ichiga `BOT_TOKEN`, `BOT_USERNAME`, `WEBHOOK_URL`, `API_SECRET` va `ADMIN_IDS` qiymatlarini yozing.

Cloudflare konfiguratsiyasi mavjud bo'lsa botni polling rejimida ishga tushirish:

```powershell
python -m app.run_bot
```

Polling jarayoni uzluksiz ishlashi uchun server/VPS jarayon menejeri (masalan, systemd yoki Docker restart policy) ostida saqlang.

Ishga tushirish:

```powershell
$env:BOT_TOKEN="..."
$env:API_SECRET="..."
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
python app/setup_webhook.py
```

Mini App: `https://domain/miniapp/`

## API himoyasi

Admin API `X-API-Secret` headerini `API_SECRET` bilan tekshiradi. Mini App faqat Telegram `X-Telegram-Init-Data` imzosini tekshiradi.

Bot `/start` dan keyin tilni bir marta so'raydi va tanlovni D1'da saqlaydi; foydalanuvchi `/lang uz`, `/lang rus` yoki `/lang eng` bilan almashtirishi mumkin. Ixtiyoriy obuna tekshiruvi uchun `.env`dagi `REQUIRED_CHANNELS`ga public username'larni vergul bilan kiriting (masalan `@kanal1,@kanal2`). Bot tegishli kanallarga qo'shilgan bo'lishi kerak.

## Referral tizimi

Foydalanuvchi botdagi **Do‘st taklif qilish** tugmasi yoki `/referral` orqali shaxsiy havolasini oladi. Taklif qilingan user havola orqali botni boshlasa, uning birinchi buyurtmasi muvaffaqiyatli yaratilganda taklif qiluvchiga 2 UPcoin, yangi userga esa tasodifiy 1–5 UPcoin beriladi. Mukofot va tranzaksiyalar buyurtma bilan bir D1 batch ichida yoziladi; referral har bir user uchun faqat bir marta hisoblanadi, o‘zini taklif qilish mumkin emas. Mini App profilida referral kodi, takliflar soni va bonuslar ko‘rsatiladi.

## Tadbirlar, konkurslar va admin rollari

Mini App bosh sahifasida faol tadbir va konkurslar ko'rinadi. Admin Paneldagi **Tadbirlar** va **Konkurslar** bo'limlari alohida boshqariladi. **Obunalar** bo'limida global majburiy yoki ixtiyoriy public `@username` kanal/guruhlar boshqariladi. Majburiy obuna bot amallarini hamda Mini App'da buyurtma yaratish va konkursga qatnashishni cheklaydi; ixtiyoriy obuna faqat tavsiya qilinadi. Botdagi `.env` `REQUIRED_CHANNELS` eski sozlamasi ham qo'llab-quvvatlanadi.

Admin Panelda `dashboard.view` dashboard metrikalari va 30 kunlik user diagrammasini, `users.manage` userlar ro'yxati/qidiruvi, qo'shish, tahrirlash va ban holatini, `coins.manage` UPcoin yuborishni boshqaradi. Dashboard online userlarni so'nggi 5 daqiqadagi faollik bo'yicha hisoblaydi; bot xabarlar faoliyatni D1'ga yozadi. `events.manage`, `contests.manage` va `promocodes.manage` alohida tadbir, konkurs va promokodlarni boshqaradi. Promokod mukofotlari UPcoin, 1-100% chegirma yoki maxsus sovg'a bo'lishi mumkin; hozircha user redeem jarayoni yo'q.

**Rollar** bo'limida ruxsati bor adminlar role yaratishi mumkin; `roles.manage` ruxsatini berish hamda foydalanuvchiga admin rolini biriktirish yoki olib tashlash faqat `super_admin` uchun. `super_admin` barcha ruxsatlarga ega. Qo'llab-quvvatlanadigan ruxsatlar: `dashboard.view`, `users.manage`, `coins.manage`, `orders.manage`, `payments.refund`, `events.manage`, `contests.manage`, `promocodes.manage`, `subscriptions.manage`, `roles.manage`.

D1 sxemasini yangilash migratsiyalar orqali bajariladi:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --remote
```

## Testlar

```powershell
python -m pytest -q
```
