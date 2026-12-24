# Follow Buyurtma

O'zbekcha Telegram bot va Mini App. Python backend: FastAPI + aiogram; bazani SQLite boshlang'ich migratsiya bilan boshqaradi.

## Tez ishga tushirish

```powershell
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

`.env` ichiga `BOT_TOKEN`, `BOT_USERNAME`, `WEBHOOK_URL`, `API_SECRET` va `ADMIN_IDS` qiymatlarini yozing.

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

## Testlar

```powershell
python -m pytest -q
```
