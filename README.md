# Follow Buyurtma

O'zbekcha Telegram bot va Mini App. Python backend: FastAPI + aiogram; bazani SQLite boshlang'ich migratsiya bilan boshqaradi.

## Cloudflare D1 backend

Production backend Cloudflare Workers va D1'dan foydalanadi:

- Worker va sayt: `https://follow-buyurtma.updateinc.workers.dev`
- D1: `follow-buyurtma-db`
- Migratsiya: `npx wrangler d1 migrations apply follow-buyurtma-db --remote`
- Deploy: `npm run deploy`

## Super-admin AI yordamchisi

Mini App admin panelidagi AI chat faqat `super_admin` uchun ochiq. U Cloudflare Workers AI (`AI` binding) orqali ishlaydi; Cloudflare kvotasi token emas, kuniga 10 000 Neurons. O‘qish so‘rovlari mavjud admin API'laridan foydalanadi, barcha o‘zgartirishlar esa 5 daqiqalik ko‘rib chiqish kartasida ko‘rsatiladi va super-admin tasdiqlamaguncha bajarilmaydi. Tasdiqlangan amallar audit jadvaliga yoziladi.

Deploydan oldin AI binding sozlanganini tekshiring, so‘ng D1 migratsiyasini va Worker deployini bajaring:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --remote
npm run deploy
```

Lokal Worker sinovidan oldin lokal D1'ga migratsiyalarni qo'llang, aks holda jadvallar mavjud bo'lmagani uchun API va WebSocket ticket so'rovlari xato beradi:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --local
npm run dev
```

Python botni D1 bilan boglash uchun `.env`ga quyidagini qo'shing:

```env
D1_API_URL=https://follow-buyurtma.updateinc.workers.dev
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

Sayt: `https://follow-buyurtma.updateinc.workers.dev/`
Telegram Mini App: `https://follow-buyurtma.updateinc.workers.dev/miniapp/`

## Saytga Telegram orqali kirish

Worker domenining asosiy sahifasi Mini App'ni oddiy brauzerda ham ochadi. Foydalanuvchi Telegram Login tugmasidan yoki Telegram ID'siga yuborilgan 5 xonali bir martalik koddan foydalanishi mumkin. Kod olish uchun foydalanuvchi avval botga `/start` yuborgan bo‘lishi kerak.

Telegram OAuth ishlashi uchun BotFather'dagi **Login Widget → Allowed URLs** bo‘limiga sayt manzilini (`https://follow-buyurtma.updateinc.workers.dev`) va qaytish manzilini (`https://follow-buyurtma.updateinc.workers.dev/auth/telegram/callback`) qo‘shing. Client ID maxfiy emas; uni Cloudflare Worker’da `TELEGRAM_CLIENT_ID` nomi bilan **Variable** sifatida saqlang. Client Secret’ni **Workers & Pages → follow-buyurtma → Settings → Variables and Secrets** bo‘limida `TELEGRAM_CLIENT_SECRET` nomi bilan **Secret** sifatida saqlang; uni repozitoriyga yoki `.env` fayliga yozmang. Chatga oldin yuborilgan qiymatni bekor qilib, yangisini yarating.

OAuth orqali kirishda `state`, `nonce` va PKCE ishlatiladi; ID token imzosi, manbasi, qabul qiluvchisi va amal qilish muddati serverda tekshiriladi. Muvaffaqiyatli kirgach, bir martalik tasdiqnoma orqali Mini App uchun server imzolagan sessiya beriladi. Telegram ID’ni yolg‘iz yuborish tasdiqlash hisoblanmaydi.

5 xonali kod 10 daqiqa amal qiladi, 5 marta xato urinishdan keyin bekor bo‘ladi. Bir Telegram ID uchun kodni 60 soniyada bir marta va soatiga 3 martagacha, bitta IP manzildan esa soatiga 10 martagacha so‘rash mumkin. Kod yuborilganda bot Follow Buyurtma ID, Telegram ID va tasdiqlash kodini uchta alohida xabarda yuboradi. Web sessiya 24 soat amal qiladi.

Follow Buyurtma ichki ID raqami Telegram ID’dan alohida va doim 9 xonali bo‘ladi: mavjud userlar migratsiyada qayta raqamlanadi, yangi userlar esa 100000000 dan boshlab ketma-ket ID oladi. `migrations/0032_nine_digit_internal_user_ids.sql` D1’dagi mavjud ID’larni yangilaydi va 9 xonali diapazonni himoyalaydi; Worker’ni deploy qilishdan oldin D1 migratsiyasini qo‘llang.

## API himoyasi

Admin API `X-API-Secret` headerini `API_SECRET` bilan tekshiradi. Mini App `X-Telegram-Init-Data` headeridagi Telegram imzosini tekshiradi; web kirishda esa server imzolagan, shu formatdagi sessiya ishlatiladi.

## UPcoin API: avtomatik o'tkazma

Foydalanuvchi Mini App'dagi **Profil → UPcoin API kalitlari** sahifasidan `transfer` turidagi kalit yaratadi. Kalit sirini faqat yaratilganda yoki almashtirilganda ko'rish mumkin; uni faqat integratsiya serverining maxfiy sozlamasida saqlang, browser/client kodiga qo'ymang. Bu kalit eski `topup` API kalitlaridan alohida vakolatga ega: u yangi UPcoin yarata olmaydi, faqat kalit egasining hamyonidan o'tkazadi.

```http
POST https://follow-buyurtma.updateinc.workers.dev/api/partner/upcoins/transfer
Authorization: Bearer <API kaliti>
Content-Type: application/json
```

```json
{
  "user_id": 12580,
  "upcoins": 500,
  "reference": "purchase-2026-001"
}
```

`user_id` — Follow Buyurtma'da ro'yxatdan o'tgan foydalanuvchining Telegram ID'si. Har bir xarid uchun `reference` (1–128 ta harf/raqam/`.`, `_`, `:` yoki `-`) noyob va qayta urinishlarda o'zgarmas bo'lishi shart. Bir xil API kaliti va reference bilan takrorlangan ayni so'rov qayta yechim qilmaydi; shu reference boshqa user yoki miqdor bilan ishlatilsa `409` qaytadi. O'tkazma bitta D1 trigger tranzaksiyasida bajariladi: sender hamyoni kamayadi, recipient hamyoni ortadi va ikkala ledger yozuvi saqlanadi; xatolikda qisman o'tkazma qolmaydi.

Muvaffaqiyat javobi `201` (takroriy ayni so'rovga `200`) bilan keladi:

```json
{
  "ok": true,
  "duplicate": false,
  "transfer_id": 42,
  "user_id": 12580,
  "upcoins": 500,
  "sender_balance": 9500,
  "recipient_balance": 500,
  "reference": "purchase-2026-001"
}
```

Noto'g'ri/bekor qilingan kalit uchun `401`, yaroqsiz ma'lumot yoki o'ziga o'tkazish uchun `400`, mavjud bo'lmagan yoki faol bo'lmagan qabul qiluvchi uchun `404`, balans yetishmasligi yoki reference to'qnashuvi uchun `409` qaytariladi. API server-to-server ishlatish uchun mo'ljallangan; kalitni mijoz brauzeridan yubormang.

Admin paneldagi **Developer** sahifasiga standart **Developer** roli orqali kiriladi. Bu rol faqat texnik qo'llanmani ko'radi; dashboard, foydalanuvchi yoki moliyaviy ma'lumotlarni o'qish/tahrirlash vakolati berilmaydi.

Bot `/start` dan keyin tilni bir marta so'raydi va tanlovni D1'da saqlaydi; foydalanuvchi `/lang uz`, `/lang rus` yoki `/lang eng` bilan almashtirishi mumkin. Ixtiyoriy obuna tekshiruvi uchun `.env`dagi `REQUIRED_CHANNELS`ga public username'larni vergul bilan kiriting (masalan `@kanal1,@kanal2`). Bot tegishli kanallarga qo'shilgan bo'lishi kerak.

## Referral tizimi

Foydalanuvchi botdagi **Do‘st taklif qilish** tugmasi yoki `/referral` orqali ulashish tugmasi bor ommaviy xabar hamda alohida shaxsiy statistika oladi. Taklif qilingan user havola orqali botni boshlasa, uning birinchi buyurtmasi muvaffaqiyatli yaratilganda taklif qiluvchiga 2 UPcoin, yangi userga esa tasodifiy 1–5 UPcoin beriladi. Mukofot va tranzaksiyalar buyurtma bilan bir D1 batch ichida yoziladi; referral har bir user uchun faqat bir marta hisoblanadi, o‘zini taklif qilish mumkin emas. Mini App profilida referral kodi, takliflar soni va bonuslar ko‘rsatiladi.

## Buyurtmalar marketplace'i

Mini App bosh sahifasida eng ko‘p buyurtma berganlar va eng ko‘p do‘st taklif qilganlar uchun alohida leaderboard ko‘rsatiladi.

Mini App'dagi **Buyurtmalar** sahifasi faol buyurtmalarni maqsad turiga mos havola bilan ko‘rsatadi. Buyurtma Telegram kanal/guruh, bot yoki sayt uchun yaratiladi; kanal va guruhda ochiq `@username` yoki `https://t.me/username` manzili, auditoriya soni va har bir bajarishga beriladigan UPcoin belgilanadi. Kanal/guruh a’zoligini Worker Telegram orqali tekshirishi uchun FollowBuyurtma bot tegishli kanal/guruhda administrator bo‘lishi kerak.

Bot yoki sayt buyurtmasida egasining ommaviy HTTPS tekshiruv backend’i ko‘rsatiladi. Bot backend’i `GET ?telegram_id=<id>` so‘roviga `{"started":true}`, sayt backend’i esa `{"registered":true}` qaytarishi kerak. Tekshiruv URL’ida query string yoki maxfiy kalit bo‘lmasin; bot tokeni FollowBuyurtma’da so‘ralmaydi va saqlanmaydi. Tekshiruvda faqat GET ishlatiladi, redirect kuzatilmaydi va javob 5 soniyada kelishi kerak.

Buyurtma @FollowBuyurtmalar kanaliga rasm va **Ochish / Tekshirish** tugmalari bilan chiqariladi. Bir foydalanuvchi bitta buyurtmani faqat bir marta bajaradi va mukofot tekshiruvdan keyin beriladi. Buyurtma soni to‘lgach, e’lon o‘chiriladi va buyurtma marketplace’dan yo‘qoladi; egasi tarixda, adminlar esa admin panelida ko‘ra oladi.

Obunani tekshirish uchun bot har bir reklama qilinadigan kanalda administrator bo'lishi, @FollowBuyurtmalar kanalida esa post o'chirish huquqiga ega admin bo'lishi kerak. Buyurtma botdagi **Yangi Buyurtma** tugmasi yoki Mini App orqali yaratiladi.

## Tadbirlar, konkurslar va admin rollari

Mini App bosh sahifasida faol tadbir va konkurslar ko'rinadi. Admin Paneldagi **Tadbirlar** va **Konkurslar** bo'limlari alohida boshqariladi. **Obunalar** bo'limida global majburiy yoki ixtiyoriy public `@username` kanal/guruhlar boshqariladi. Majburiy obuna bot amallarini hamda Mini App'da buyurtma yaratish va konkursga qatnashishni cheklaydi; ixtiyoriy obuna faqat tavsiya qilinadi. Botdagi `.env` `REQUIRED_CHANNELS` eski sozlamasi ham qo'llab-quvvatlanadi.

Admin Panelda `dashboard.view` dashboard metrikalari va 30 kunlik user diagrammasini, `orders.manage` barcha buyurtmalarni, `users.manage` userlar ro'yxati/qidiruvi, qo'shish, tahrirlash va ban holatini, `coins.manage` UPcoin yuborish/ayirishni, `announcements.manage` barcha faol userlarga, bitta Telegram ID'ga yoki tanlangan role'ga e'lon yuborishni, `payments.refund` to'lovlar va UPcoin refundlarni boshqaradi. E'lonlar navbatga yoziladi va Worker cron orqali yuboradi; vaqtinchalik Telegram xatolari qayta uriniladi. Dashboard online userlarni so'nggi 5 daqiqadagi faollik bo'yicha hisoblaydi; bot xabarlar faoliyatni D1'ga yozadi. `events.manage`, `contests.manage`, `promocodes.manage` va `games.manage` tegishli tadbirlar, konkurslar, promokodlar va UPcoin mukofotli testlarni boshqaradi. Test savoli va javob variantlariga rasm biriktirish mumkin. Promokod foydalanuvchi profilida ishlatiladi; UPcoin mukofoti darhol, chegirma keyingi bitta buyurtmada qo'llanadi, sovg'alar profil tarixida saqlanadi.

Profil sahifasida promokod ishlatish, boshqa faol foydalanuvchiga UPcoin yuborish va Xavfli Zona amallari mavjud. Telegram ID almashtirish yangi akkaunt botda `/start` bosib, profil yaratganidan keyin bir martalik tasdiqlash kodi bilan bajariladi. Akkaunt o'chirilganda shaxsiy profil ma'lumotlari tozalanadi, moliyaviy va buyurtma tarixi saqlanadi.

Mini App headeridagi username va balans/`+` tugmasi UPcoin xarid sahifasini ochadi. Stars orqali to'lov Telegram invoice bilan ishlaydi; UZS va USD so'rovlari admin tasdig'idan keyin balansga yoziladi. Bir foydalanuvchida bir vaqtda faqat bitta kutilayotgan karta-to'lov so'rovi bo'lishi mumkin. UZS boshlang'ich tarifi 1 UPcoin uchun 100 UZS; Stars va USD xaridi admin tegishli tarifni noldan yuqori qiymatga o'rnatmaguncha o'chirilgan. USD tariflari sentda kiritiladi. Admin panelidagi **Admin kartalari**, **UPcoin narxi** va **To'lovlar** bo'limlari kartalar, tariflar va karta so'rovlarini boshqaradi; admin botiga ham tasdiqlash/rad etish tugmalari yuboriladi. Bosh sahifa va Profil sahifasining pastida `© 2026 FollowBuyurtma. UPDATE Inc.` footer'i ko'rsatiladi. Buyurtmalar sahifasida o'z faol buyurtmalari va obuna bo'lish mumkin bo'lgan buyurtmalar alohida ko'rinishlarda beriladi.

`0019_premium_daily_ranges.sql` migratsiyasidan so'ng ilk Premium sahifa ochilganda standart tariflar idempotent qo'shiladi. Har bir tarif 30 kun amal qiladi; kunlik bonus ko'rsatilgan oraliqdan tasodifiy belgilanadi va chegirma tarif davridagi birinchi buyurtmada qo'llanadi:

| Tarif | Stars | UZS | USD | Kunlik UPcoin | Chegirma |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standart | 50 | 13 000 | $1 | 1–5 | 30% |
| Pro | 100 | 25 000 | $2 | 6–10 | 50% |
| Prime | 200 | 45 000 | $4 | 20–24 | 60% |
| Prime Plus | 500 | 85 000 | $7 | 45–50 | 80% |

Standart Premium referral mukofotlari 0 UPcoin; admin ularni Premium sozlamalarida belgilashi mumkin.

Prime yoki Prime Plus faol a'zosi o'z buyurtmasidagi chiqib ketish jarimasini yoqishi mumkin va 100–120% oralig'ida belgilaydi. Bu foiz obuna uchun olingan UPcoin'dan hisoblanadi; 30 daqiqalik qayta obuna kutishi va qaytarilgan mablag' yo'nalishini buyurtma egasi tanlashi o'zgarishsiz qoladi. API Premium darajasini har sozlashda tekshiradi.

## Tashqi ro'yxatdan o'tish bonuslari

Admin **Bonus va chegirmalar** bo'limida boshqa bot va sayt uchun UPcoin miqdorini alohida belgilaydi. Har bir integratsiya bo'yicha bitta Telegram ID'ga bonus faqat bir marta beriladi. Sayt bonusi Profil'dagi tekshiruv tugmasi orqali olinadi; sozlangan sayt API'iga `GET ?telegram_id=<id>` yuboriladi va javob `{ "registered": true }` bo'lsa bonus yoziladi. API HTTPS ommaviy domenida bo'lishi shart; kerakli bearer token `WEBSITE_REGISTRATION_API_TOKEN` Worker secret'ida saqlanadi, ma'lumotlar bazasi yoki UI'da emas.

Telegram Bot API boshqa botga `/start` bosgan foydalanuvchilar ro'yxatini bot tokeni orqali ko'rsatmaydi. Shuning uchun boshqa bot o'zining `/start` handler'ida FollowBuyurtma'ga imzolangan callback yuborishi kerak. Hech qachon bot tokenini FollowBuyurtma'ga yubormang yoki D1'ga saqlamang. Har ikkala backend uchun tasodifiy, faqat shu integratsiyaga tegishli HMAC sirini yarating va Cloudflare Worker'ga maxfiy qiymat sifatida kiriting:

```powershell
npx wrangler secret put PARTNER_BOT_WEBHOOK_SECRET
npx wrangler secret put WEBSITE_REGISTRATION_API_TOKEN
```

`WEBSITE_REGISTRATION_API_TOKEN` faqat sayt API bearer token talab qilsa kerak. Partner bot ro'yxatdan o'tish hodisasida quyidagi so'rovni yuboradi:

```text
POST https://follow-buyurtma.updateinc.workers.dev/api/integrations/partner-bot/registered
X-Partner-Timestamp: <Unix timestamp in seconds>
X-Partner-Signature: <hex HMAC-SHA256(secret, timestamp + "." + exact_raw_JSON_body)>
Content-Type: application/json

{"event":"registered","telegram_id":123456789,"username":"example","first_name":"Example"}
```

Imzo 5 daqiqa ichida bo'lishi kerak. Worker imzoni constant-time taqqoslaydi, callbackni D1'da idempotent qayd etadi va sozlangan bonusni bir marta beradi. Tashqi bot backend'ida shu sirni environment secret sifatida saqlang; frontend, Telegram chat yoki loglarga chiqarmang.

Partner bot Python backend'i uchun so'rovni shu tarzda imzolash mumkin:

```python
import hashlib
import hmac
import json
import os
import time

body = json.dumps({
    "event": "registered",
    "telegram_id": user.id,
    "username": user.username,
    "first_name": user.first_name,
}, separators=(",", ":"), ensure_ascii=False)
timestamp = str(int(time.time()))
signature = hmac.new(
    os.environ["PARTNER_BOT_WEBHOOK_SECRET"].encode(),
    f"{timestamp}.{body}".encode(),
    hashlib.sha256,
).hexdigest()
await http_client.post(
    "https://follow-buyurtma.updateinc.workers.dev/api/integrations/partner-bot/registered",
    content=body,
    headers={
        "Content-Type": "application/json",
        "X-Partner-Timestamp": timestamp,
        "X-Partner-Signature": signature,
    },
)
```

Foydalanuvchilar bo'limi nickname, username, ichki ID, Telegram ID, role, status va balansni jadvalda ko'rsatadi. Tadbirga JPG/PNG/WebP rasmni qurilmadan tanlash, sudrab tashlash yoki fokuslangan uploaderga Ctrl+V bilan joylash mumkin; rasm 256 KB gacha siqiladi. Yangi user til tanlagach, bot majburiy kanallarni va obunani tekshiruvchi inline tugmani ko'rsatadi.

Konkursda belgilangan barcha kanal va guruhlarga obuna bo'lish shart; Worker Telegram orqali a'zolikni tekshiradi. Admin g'oliblar sonini tanlaydi, g'oliblar qatnashchilar orasidan tasodifiy aniqlanadi. Konkurs belgilangan sana-vaqtda (daqiqalik cron tekshiradi), qatnashchilar soni limitga yetganda yoki admin qo'lda tugatganda yakunlanadi; g'oliblar Mini App'da ko'rsatiladi. Promokod uchun jami foydalanish limiti (bo'sh qoldirilsa cheksiz) va amal qilish muddati belgilanadi; muddati o'tgan yoki limiti tugagan kodni ishlatib bo'lmaydi.

**Rollar** bo'limida ruxsati bor adminlar role yaratishi mumkin; `roles.manage` ruxsatini berish hamda foydalanuvchiga admin rolini biriktirish yoki olib tashlash faqat `super_admin` uchun. `super_admin` barcha ruxsatlarga ega. Standart **Developer** roli faqat `developer.view` ruxsati bilan Developer sahifasiga kiradi. Qo'llab-quvvatlanadigan ruxsatlar: `dashboard.view`, `developer.view`, `users.manage`, `coins.manage`, `announcements.manage`, `orders.manage`, `payments.refund`, `events.manage`, `contests.manage`, `promocodes.manage`, `games.manage`, `subscriptions.manage`, `roles.manage`.

D1 sxemasini yangilash migratsiyalar orqali bajariladi:

```powershell
npx wrangler d1 migrations apply follow-buyurtma-db --remote
```

Buyurtmani kengaytirish, chiqib ketish jarimasi, Telegram username ro'yxati, e'lonlar navbati, UPcoin top-up, konkurs sovrinlari, promokod limit/muddati, Premium kunlik bonus oralig'i hamda tashqi ro'yxatdan o'tish bonuslarini yoqish uchun `0012`–`0020` migratsiyalari remote D1'ga qo'llanadi. Partner transfer kalitlari, Developer roli va dashboard indekslari uchun `0025`–`0027` migratsiyalari ham qo'llanadi.

## Testlar

```powershell
python -m pytest -q
```
