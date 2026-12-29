from urllib.parse import quote, urljoin

import httpx


class D1Client:
    def __init__(self, base_url: str, api_secret: str, admin_ids: frozenset[int] | None = None):
        self.base_url = base_url.rstrip("/") + "/"
        self.api_secret = api_secret
        self.headers = {"X-API-Secret": api_secret}
        if admin_ids:
            self.headers["X-Telegram-ID"] = str(next(iter(admin_ids)))
        self._client = httpx.Client(
            timeout=15,
            limits=httpx.Limits(keepalive_expiry=60),
        )

    def _url(self, path: str) -> str:
        return urljoin(self.base_url, path.lstrip("/"))

    def _request(self, method: str, path: str, **kwargs):
        response = self._client.request(
            method,
            self._url(path),
            headers=self.headers,
            timeout=15,
            **kwargs,
        )
        if response.status_code >= 400:
            try:
                detail = response.json().get("error") or response.json().get("detail")
            except ValueError:
                detail = response.text
            raise ValueError(detail or f"Backend xatosi ({response.status_code})")
        return response.json()

    def close(self) -> None:
        self._client.close()

    def ensure_user(
        self,
        telegram_id: int,
        username: str | None,
        first_name: str | None,
        referral_code: str | None = None,
    ) -> None:
        self._request(
            "POST",
            "/api/users/ensure",
            json={
                "id": telegram_id,
                "username": username,
                "first_name": first_name,
                "referral_code": referral_code,
            },
        )

    def get_referral_stats(self, telegram_id: int) -> dict:
        return self._request("GET", f"/api/users/{telegram_id}/referrals")

    def get_user_profile(self, telegram_id: int) -> dict:
        return self._request("GET", f"/api/users/{telegram_id}/profile")["profile"]

    def record_activity(
        self,
        telegram_id: int,
        username: str | None,
        first_name: str | None,
        include_subscription_channels: bool = False,
    ) -> dict:
        payload: dict[str, str | bool | None] = {
            "username": username,
            "first_name": first_name,
        }
        if include_subscription_channels:
            payload["include_subscription_channels"] = True
        return self._request(
            "POST",
            f"/api/users/{telegram_id}/activity",
            json=payload,
        )

    def get_balance(self, telegram_id: int) -> int:
        return self._request("GET", f"/api/users/{telegram_id}/balance")["balance"]

    def get_language(self, telegram_id: int) -> str | None:
        return self._request("GET", f"/api/users/{telegram_id}/language")["language"]

    def set_language(self, telegram_id: int, language: str) -> None:
        self._request(
            "POST",
            f"/api/users/{telegram_id}/language",
            json={"language": language},
        )

    def create_order(
        self,
        telegram_id: int,
        subscribers: int,
        per_coin: int,
        channel_username: str | None = None,
    ) -> dict:
        return self._request(
            "POST",
            "/api/orders",
            json={
                "telegram_id": telegram_id,
                "subscribers": subscribers,
                "per_subscriber_upcoins": per_coin,
                "channel_username": channel_username,
            },
        )

    def get_order_draft(self, telegram_id: int) -> dict | None:
        result = self._request(
            "GET",
            f"/api/users/{telegram_id}/order-draft",
        )
        return result.get("draft")

    def save_order_draft(
        self,
        telegram_id: int,
        step: str,
        channel_username: str | None = None,
        per_subscriber_upcoins: int | None = None,
        subscribers: int | None = None,
    ) -> None:
        self._request(
            "PUT",
            f"/api/users/{telegram_id}/order-draft",
            json={
                "step": step,
                "channel_username": channel_username,
                "per_subscriber_upcoins": per_subscriber_upcoins,
                "subscribers": subscribers,
            },
        )

    def clear_order_draft(self, telegram_id: int) -> None:
        self._request("DELETE", f"/api/users/{telegram_id}/order-draft")

    def create_stars_order_payment(
        self,
        telegram_id: int,
        subscribers: int,
        per_coin: int,
        channel_username: str,
    ) -> dict:
        return self._request(
            "POST",
            "/api/orders/stars",
            json={
                "telegram_id": telegram_id,
                "subscribers": subscribers,
                "per_subscriber_upcoins": per_coin,
                "channel_username": channel_username,
            },
        )

    def validate_stars_order_payment(
        self,
        telegram_id: int,
        payload: str,
        stars: int,
        currency: str,
    ) -> bool:
        try:
            result = self._request(
                "POST",
                "/api/orders/stars/validate",
                json={
                    "telegram_id": telegram_id,
                    "payload": payload,
                    "stars": stars,
                    "currency": currency,
                },
            )
            return result.get("ok") is True
        except ValueError:
            return False

    def complete_stars_order_payment(
        self,
        telegram_id: int,
        payload: str,
        charge_id: str,
        stars: int,
        currency: str,
    ) -> dict:
        return self._request(
            "POST",
            "/api/orders/stars/complete",
            json={
                "telegram_id": telegram_id,
                "payload": payload,
                "charge_id": charge_id,
                "stars": stars,
                "currency": currency,
            },
        )

    def verify_order_subscription(
        self,
        public_id: str,
        telegram_id: int,
        username: str | None,
        first_name: str | None,
        last_name: str | None,
    ) -> dict:
        order_key = public_id.removeprefix("#")
        return self._request(
            "POST",
            f"/api/orders/{quote(order_key, safe='')}/verify",
            json={
                "telegram_id": telegram_id,
                "username": username,
                "first_name": first_name,
                "last_name": last_name,
            },
        )

    def update_order_channel_membership(
        self,
        telegram_id: int,
        channel_username: str,
        membership: str,
    ) -> dict:
        return self._request(
            "POST",
            "/api/order-subscribers/membership",
            json={
                "telegram_id": telegram_id,
                "channel_username": channel_username,
                "membership": membership,
            },
        )

    def list_orders(self, telegram_id: int) -> list[dict]:
        return self._request("GET", f"/api/users/{telegram_id}/orders")["orders"]

    def list_packages(self) -> list[dict]:
        return self._request("GET", "/api/packages")["packages"]

    def list_subscription_channels(self) -> list[dict]:
        return self._request("GET", "/api/subscriptions")["channels"]

    def confirm_telegram_id_change(self, telegram_id: int, token: str) -> bool:
        result = self._request(
            "POST",
            f"/api/users/{telegram_id}/telegram-link/confirm",
            json={"token": token},
        )
        return result.get("ok") is True

    def create_payment(self, telegram_id: int, package_id: int) -> dict:
        return self._request(
            "POST",
            "/api/payments",
            json={"telegram_id": telegram_id, "package_id": package_id},
        )

    def complete_payment(self, payload: str, charge_id: str) -> bool:
        try:
            result = self._request(
                "POST",
                "/api/payments/complete",
                json={"payload": payload, "charge_id": charge_id},
            )
            return result.get("ok") is True
        except ValueError:
            return False

    def validate_upcoin_stars_payment(
        self,
        telegram_id: int,
        payload: str,
        stars: int,
        currency: str,
    ) -> bool:
        result = self._request(
            "POST",
            "/api/payments/validate",
            json={
                "telegram_id": telegram_id,
                "payload": payload,
                "stars": stars,
                "currency": currency,
            },
        )
        return result.get("valid") is True

    def decide_upcoin_request(
        self,
        request_id: str,
        telegram_id: int,
        decision: str,
    ) -> bool:
        result = self._request(
            "POST",
            f"/api/bot/upcoin-requests/{quote(request_id, safe='')}/decision",
            json={"telegram_id": telegram_id, "decision": decision},
        )
        return result.get("ok") is True

    def update_order_progress(self, order_id: int, completed: int, status: str) -> bool:
        try:
            self._request(
                "POST",
                f"/api/admin/orders/{order_id}/progress",
                json={"completed": completed, "status": status},
            )
            return True
        except ValueError:
            return False

    def refund_payment(self, charge_id: str) -> bool:
        try:
            self._request("POST", f"/api/admin/payments/{charge_id}/refund")
            return True
        except ValueError:
            return False
