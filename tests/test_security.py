import hashlib
import hmac
import json
from urllib.parse import urlencode

from app.security import verify_telegram_init_data


def test_verify_telegram_init_data() -> None:
    token = "123456:test-token"
    user = json.dumps({"id": 42, "first_name": "Ali"}, separators=(",", ":"))
    params = {"auth_date": "1700000000", "query_id": "AA", "user": user}
    data_check = "\n".join(f"{key}={value}" for key, value in sorted(params.items()))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    params["hash"] = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()

    identity = verify_telegram_init_data(urlencode(params), token)
    assert identity["telegram_id"] == 42
