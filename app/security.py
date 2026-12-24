import hashlib
import hmac
import json
from urllib.parse import parse_qs


def verify_telegram_init_data(init_data: str, bot_token: str, max_age_seconds: int = 86400) -> dict:
    params = parse_qs(init_data, keep_blank_values=True)
    hash_value = params.pop("hash", [None])[0]
    if not hash_value:
        raise ValueError("Telegram imzo topilmadi")

    data_check_string = "\n".join(
        f"{key}={value[0]}" for key, value in sorted(params.items())
    )
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, hash_value):
        raise ValueError("Telegram imzo noto'g'ri")

    user_raw = params.get("user", ["{}"])[0]
    user = json.loads(user_raw)
    telegram_id = int(user["id"])
    return {"telegram_id": telegram_id, "user": user}
