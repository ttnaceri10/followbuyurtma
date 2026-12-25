# Follow Buyurtma

O'zbekcha Telegram bot va Mini App. Python backend: FastAPI + aiogram; bazani SQLite boshlang'ich migratsiya bilan boshqaradi.

## Cloudflare D1 backend

Production backend Cloudflare Workers va D1'dan foydalanadi:

- Worker: `https://follow-buyurtma.updbackend.workers.dev`
- D1: `follow-buyurtma-db`
- Migratsiya: `npx wrangler d1 migrations apply follow-buyurtma-db --remote`
- Deploy: `npm run deploy`

Lokal Worker sinovidan oldin lokal D1'ga migratsiyalarni qo'llang, aks holda jadvallar mavjud bo'lmagani uchun API va WebSocket ticket so'rovlari xato beradi:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --local
npm run dev
```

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

Mahalliy ishlab chiqishda botni polling rejimida ishga tushirish:

```powershell
python -m app.run_bot
```

Production webhook rejimida `app.run_bot` ni ishga tushirmang: u Telegram webhookini o'chirib, pollingni boshlaydi.

## Production: Cloudflare Worker + Vercel Python webhook

Telegram update'lari Cloudflare Worker'dagi `/webhook` manziliga keladi. Worker `TELEGRAM_WEBHOOK_SECRET`ni tekshiradi va so'rovni Vercel'dagi FastAPI ilovasiga uzatadi; bot handlerlari Python/aiogram'da qoladi. Bu doimiy polling jarayoni emas: Vercel Python Function har bir webhook update'ini qayta ishlaydi.

1. Repository'ni Vercel'ga import qiling va root directory sifatida loyiha ildizini tanlang. `requirements.txt` va `app/main.py` FastAPI ilovasini aniqlash uchun yetarli.
2. Vercel Environment Variables'ga `BOT_TOKEN`, `BOT_USERNAME`, `ADMIN_IDS`, `API_SECRET`, `D1_API_URL`, `MINI_APP_URL` va `TELEGRAM_WEBHOOK_SECRET`ni kiriting. `API_SECRET` D1 Worker API siri bilan bir xil bo'lsin. `TELEGRAM_WEBHOOK_SECRET` esa faqat harf, raqam, `_` va `-` belgilaridan iborat bo'lib, Cloudflare'dagi qiymat bilan bir xil bo'lishi kerak. `REQUIRED_CHANNELS` ixtiyoriy.
3. Python deployment URL'i tayyor bo'lgach, Cloudflare Worker secretlarini sozlang:

   ```powershell
   npx wrangler secret put PYTHON_WEBHOOK_URL
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   npx wrangler deploy
   ```

   `PYTHON_WEBHOOK_URL` so'ralganda `https://<vercel-domain>/webhook`ni, Telegram sirida esa Vercel'da sozlangan ayni qiymatni kiriting.
4. `.env`da `WEBHOOK_URL`ni `https://<worker-domain>/webhook` qilib, `BOT_TOKEN` va `TELEGRAM_WEBHOOK_SECRET`ni belgilang; Telegram webhookini bir marta sozlang:

   ```powershell
   python app/setup_webhook.py
   ```

Vercel va Cloudflare'ga bir xil `TELEGRAM_WEBHOOK_SECRET` berilishi shart. Python deployment ishlamasa Worker 5xx qaytaradi va Telegram update'ni qayta yuboradi. Polling va webhookni bir vaqtda ishlatmang.

Oddiy FastAPI serverini lokal sinash:

```powershell
$env:BOT_TOKEN="..."
$env:API_SECRET="..."
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Mini App: `https://domain/miniapp/`

## API himoyasi

Admin API `X-API-Secret` headerini `API_SECRET` bilan tekshiradi. Mini App faqat Telegram `X-Telegram-Init-Data` imzosini tekshiradi.

Bot `/start` dan keyin tilni bir marta so'raydi va tanlovni D1'da saqlaydi; foydalanuvchi `/lang uz`, `/lang rus` yoki `/lang eng` bilan almashtirishi mumkin. Ixtiyoriy obuna tekshiruvi uchun `.env`dagi `REQUIRED_CHANNELS`ga public username'larni vergul bilan kiriting (masalan `@kanal1,@kanal2`). Bot tegishli kanallarga qo'shilgan bo'lishi kerak.

## Referral tizimi

Foydalanuvchi botdagi **Do‘st taklif qilish** tugmasi yoki `/referral` orqali shaxsiy havolasini oladi. Taklif qilingan user havola orqali botni boshlasa, uning birinchi buyurtmasi muvaffaqiyatli yaratilganda taklif qiluvchiga 2 UPcoin, yangi userga esa tasodifiy 1–5 UPcoin beriladi. Mukofot va tranzaksiyalar buyurtma bilan bir D1 batch ichida yoziladi; referral har bir user uchun faqat bir marta hisoblanadi, o‘zini taklif qilish mumkin emas. Mini App profilida referral kodi, takliflar soni va bonuslar ko‘rsatiladi.

## Buyurtmalar marketplace'i

Mini App'dagi **Buyurtmalar** sahifasi boshqa foydalanuvchilarning faol kanal buyurtmalarini, rasm va havola bilan ko‘rsatadi. Buyurtma berishda ochiq `@username` yoki `https://t.me/username` manzili, obunachilar soni va har bir obunaga beriladigan UPcoin belgilanadi. Buyurtma @FollowBuyurtmalar kanaliga rasm va **Obuna bo‘lish / Tekshirish** tugmalari bilan chiqariladi. Obunani Worker Telegram orqali tekshiradi; bir foydalanuvchi bitta buyurtmani faqat bir marta bajara oladi va mukofot tasdiqdan keyin beriladi. Buyurtma soni to‘lgach, e’lon o‘chiriladi va buyurtma marketplace’dan yo‘qoladi; egasi tarixda, adminlar esa admin panelida ko‘ra oladi.

Obunani tekshirish uchun bot har bir reklama qilinadigan kanalda administrator bo'lishi, @FollowBuyurtmalar kanalida esa post o'chirish huquqiga ega admin bo'lishi kerak. Buyurtma botdagi **Yangi Buyurtma** tugmasi yoki Mini App orqali yaratiladi.

## Tadbirlar, konkurslar va admin rollari

Mini App bosh sahifasida faol tadbir va konkurslar ko'rinadi. Admin Paneldagi **Tadbirlar** va **Konkurslar** bo'limlari alohida boshqariladi. **Obunalar** bo'limida global majburiy yoki ixtiyoriy public `@username` kanal/guruhlar boshqariladi. Majburiy obuna bot amallarini hamda Mini App'da buyurtma yaratish va konkursga qatnashishni cheklaydi; ixtiyoriy obuna faqat tavsiya qilinadi. Botdagi `.env` `REQUIRED_CHANNELS` eski sozlamasi ham qo'llab-quvvatlanadi.

Admin Panelda `dashboard.view` dashboard metrikalari va 30 kunlik user diagrammasini, `orders.manage` barcha buyurtmalarni, `users.manage` userlar ro'yxati/qidiruvi, qo'shish, tahrirlash va ban holatini, `coins.manage` UPcoin yuborish/ayirishni, `announcements.manage` barcha faol userlarga, bitta Telegram ID'ga yoki tanlangan role'ga e'lon yuborishni, `payments.refund` to'lovlar va UPcoin refundlarni boshqaradi. E'lonlar navbatga yoziladi va Worker cron orqali yuboradi; vaqtinchalik Telegram xatolari qayta uriniladi. Dashboard online userlarni so'nggi 5 daqiqadagi faollik bo'yicha hisoblaydi; bot xabarlar faoliyatni D1'ga yozadi. `events.manage`, `contests.manage`, `promocodes.manage` va `games.manage` tegishli tadbirlar, konkurslar, promokodlar va UPcoin mukofotli testlarni boshqaradi. Test savoli va javob variantlariga rasm biriktirish mumkin. Promokod foydalanuvchi profilida ishlatiladi; UPcoin mukofoti darhol, chegirma keyingi bitta buyurtmada qo'llanadi, sovg'alar profil tarixida saqlanadi.

Profil sahifasida promokod ishlatish, boshqa faol foydalanuvchiga UPcoin yuborish va Xavfli Zona amallari mavjud. Telegram ID almashtirish yangi akkaunt botda `/start` bosib, profil yaratganidan keyin bir martalik tasdiqlash kodi bilan bajariladi. Akkaunt o'chirilganda shaxsiy profil ma'lumotlari tozalanadi, moliyaviy va buyurtma tarixi saqlanadi.

Mini App headeridagi username va balans/`+` tugmasi UPcoin xarid sahifasini ochadi. Stars orqali to'lov Telegram invoice bilan ishlaydi; UZS va USD so'rovlari admin tasdig'idan keyin balansga yoziladi. Bir foydalanuvchida bir vaqtda faqat bitta kutilayotgan karta-to'lov so'rovi bo'lishi mumkin. UZS boshlang'ich tarifi 1 UPcoin uchun 100 UZS; Stars va USD xaridi admin tegishli tarifni noldan yuqori qiymatga o'rnatmaguncha o'chirilgan. USD tariflari sentda kiritiladi. Admin panelidagi **Admin kartalari**, **UPcoin narxi** va **To'lovlar** bo'limlari kartalar, tariflar va karta so'rovlarini boshqaradi; admin botiga ham tasdiqlash/rad etish tugmalari yuboriladi. Bosh sahifa va Profil sahifasining pastida `© 2026 FollowBuyurtma. UPDATE Inc.` footer'i ko'rsatiladi. Buyurtmalar sahifasida o'z faol buyurtmalari va obuna bo'lish mumkin bo'lgan buyurtmalar alohida ko'rinishlarda beriladi.

Foydalanuvchilar bo'limi nickname, username, ichki ID, Telegram ID, role, status va balansni jadvalda ko'rsatadi. Tadbirga JPG/PNG/WebP rasmni qurilmadan tanlash, sudrab tashlash yoki fokuslangan uploaderga Ctrl+V bilan joylash mumkin; rasm 256 KB gacha siqiladi. Yangi user til tanlagach, bot majburiy kanallarni va obunani tekshiruvchi inline tugmani ko'rsatadi.

Konkursda belgilangan barcha kanal va guruhlarga obuna bo'lish shart; Worker Telegram orqali a'zolikni tekshiradi. Admin g'oliblar sonini tanlaydi, g'oliblar qatnashchilar orasidan tasodifiy aniqlanadi. Konkurs belgilangan sana-vaqtda (daqiqalik cron tekshiradi), qatnashchilar soni limitga yetganda yoki admin qo'lda tugatganda yakunlanadi; g'oliblar Mini App'da ko'rsatiladi. Promokod uchun jami foydalanish limiti (bo'sh qoldirilsa cheksiz) va amal qilish muddati belgilanadi; muddati o'tgan yoki limiti tugagan kodni ishlatib bo'lmaydi.

**Rollar** bo'limida ruxsati bor adminlar role yaratishi mumkin; `roles.manage` ruxsatini berish hamda foydalanuvchiga admin rolini biriktirish yoki olib tashlash faqat `super_admin` uchun. `super_admin` barcha ruxsatlarga ega. Qo'llab-quvvatlanadigan ruxsatlar: `dashboard.view`, `users.manage`, `coins.manage`, `announcements.manage`, `orders.manage`, `payments.refund`, `events.manage`, `contests.manage`, `promocodes.manage`, `games.manage`, `subscriptions.manage`, `roles.manage`.

D1 sxemasini yangilash migratsiyalar orqali bajariladi:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --remote
```

Buyurtmani kengaytirish, chiqib ketish jarimasi, Telegram username ro'yxati, e'lonlar navbati, UPcoin top-up, konkurs g'oliblari va promokod limit/muddatini yoqish uchun `0012`–`0017` migratsiyalari ham remote D1'ga qo'llanadi.

## Testlar

```powershell
python -m pytest -q
```
