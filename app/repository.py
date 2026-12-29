import secrets
import sqlite3
from datetime import datetime, timezone


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class Repository:
    def __init__(self, database):
        self.database = database

    def ensure_user(
        self,
        telegram_id: int,
        username: str | None,
        first_name: str | None,
        referral_code: str | None = None,
    ) -> None:
        with self.database.connect() as connection:
            connection.execute(
                """
                INSERT INTO users (telegram_id, username, first_name, nickname)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(telegram_id) DO UPDATE SET
                  username=excluded.username,
                  first_name=excluded.first_name,
                  nickname=COALESCE(users.nickname, excluded.nickname)
                """,
                (telegram_id, username, first_name, first_name),
            )
            connection.execute(
                "INSERT OR IGNORE INTO wallets (telegram_id, balance) VALUES (?, 0)",
                (telegram_id,),
            )
            for _ in range(25):
                internal_id = secrets.randbelow(900_000_000) + 100_000_000
                updated = connection.execute(
                    """
                    UPDATE users SET id = ?
                    WHERE telegram_id = ? AND status = 'active' AND id IS NULL
                      AND NOT EXISTS (SELECT 1 FROM users WHERE id = ?)
                    """,
                    (internal_id, telegram_id, internal_id),
                )
                if updated.rowcount == 1:
                    break
                existing = connection.execute(
                    "SELECT id, status FROM users WHERE telegram_id = ?",
                    (telegram_id,),
                ).fetchone()
                if not existing or existing["id"] is not None or existing["status"] != "active":
                    break
            else:
                raise RuntimeError("Could not allocate a unique nine-digit user ID")

    def get_user_profile(self, telegram_id: int) -> dict:
        with self.database.connect() as connection:
            row = connection.execute(
                """
                SELECT users.id, users.telegram_id, users.nickname,
                       users.first_name, COALESCE(wallets.balance, 0) AS balance
                FROM users
                LEFT JOIN wallets ON wallets.telegram_id = users.telegram_id
                WHERE users.telegram_id = ?
                """,
                (telegram_id,),
            ).fetchone()
        if not row:
            raise LookupError("Foydalanuvchi topilmadi")
        return dict(row)

    def get_referral_stats(self, telegram_id: int) -> dict:
        with self.database.connect() as connection:
            row = connection.execute(
                """
                SELECT users.referral_code,
                       EXISTS (
                         SELECT 1 FROM referrals
                         WHERE referred_telegram_id = users.telegram_id
                       ) AS has_referrer,
                       (SELECT COUNT(*) FROM referrals
                         WHERE referrer_telegram_id = users.telegram_id) AS invited_count,
                       (SELECT COUNT(*) FROM referrals
                         WHERE referrer_telegram_id = users.telegram_id
                           AND status = 'rewarded') AS rewarded_count,
                       (SELECT COALESCE(SUM(referrer_reward), 0) FROM referrals
                         WHERE referrer_telegram_id = users.telegram_id) AS earned_upcoins,
                       (SELECT COALESCE(SUM(invitee_reward), 0) FROM referrals
                         WHERE referred_telegram_id = users.telegram_id
                           AND status = 'rewarded') AS received_upcoins
                FROM users WHERE telegram_id = ?
                """,
                (telegram_id,),
            ).fetchone()
        if not row:
            raise LookupError("Foydalanuvchi topilmadi")
        return dict(row)

    def get_balance(self, telegram_id: int) -> int:
        with self.database.connect() as connection:
            row = connection.execute(
                "SELECT balance FROM wallets WHERE telegram_id = ?", (telegram_id,)
            ).fetchone()
        return int(row["balance"]) if row else 0

    def get_language(self, telegram_id: int) -> str | None:
        with self.database.connect() as connection:
            row = connection.execute(
                "SELECT language FROM users WHERE telegram_id = ?", (telegram_id,)
            ).fetchone()
        return row["language"] if row else None

    def set_language(self, telegram_id: int, language: str) -> None:
        with self.database.connect() as connection:
            cursor = connection.execute(
                "UPDATE users SET language = ? WHERE telegram_id = ?",
                (language, telegram_id),
            )
            if cursor.rowcount != 1:
                raise LookupError("Foydalanuvchi topilmadi")

    def create_order(
        self,
        telegram_id: int,
        subscribers: int,
        per_coin: int,
        channel_username: str | None = None,
    ) -> dict:
        total = subscribers * per_coin
        public_id = f"#000{secrets.randbelow(90_000_000):08d}"
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            wallet = connection.execute(
                "SELECT balance FROM wallets WHERE telegram_id = ?", (telegram_id,)
            ).fetchone()
            if wallet is None or wallet["balance"] < total:
                connection.rollback()
                raise ValueError("UPcoin yetarli emas")
            cursor = connection.execute(
                """
                INSERT INTO orders
                  (public_id, telegram_id, total_subscribers, per_subscriber_upcoins,
                   total_upcoins, status, channel_username)
                VALUES (?, ?, ?, ?, ?, 'pending', ?)
                """,
                (public_id, telegram_id, subscribers, per_coin, total, channel_username),
            )
            connection.execute(
                "UPDATE wallets SET balance = balance - ?, updated_at = ? WHERE telegram_id = ?",
                (total, utc_now(), telegram_id),
            )
            connection.execute(
                """
                INSERT INTO transactions
                  (telegram_id, amount, type, reference)
                VALUES (?, ?, 'order_charge', ?)
                """,
                (telegram_id, -total, public_id),
            )
            connection.execute(
                "DELETE FROM order_drafts WHERE telegram_id = ?",
                (telegram_id,),
            )
            connection.commit()
            return {"order_id": cursor.lastrowid, "public_id": public_id, "total_upcoins": total}

    def get_order_draft(self, telegram_id: int) -> dict | None:
        with self.database.connect() as connection:
            row = connection.execute(
                "SELECT * FROM order_drafts WHERE telegram_id = ?",
                (telegram_id,),
            ).fetchone()
        return dict(row) if row else None

    def save_order_draft(
        self,
        telegram_id: int,
        step: str,
        channel_username: str | None = None,
        per_subscriber_upcoins: int | None = None,
        subscribers: int | None = None,
    ) -> None:
        with self.database.connect() as connection:
            connection.execute(
                """
                INSERT INTO order_drafts
                  (telegram_id, step, channel_username, per_subscriber_upcoins,
                   subscribers, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(telegram_id) DO UPDATE SET
                  step=excluded.step,
                  channel_username=excluded.channel_username,
                  per_subscriber_upcoins=excluded.per_subscriber_upcoins,
                  subscribers=excluded.subscribers,
                  updated_at=excluded.updated_at
                """,
                (
                    telegram_id,
                    step,
                    channel_username,
                    per_subscriber_upcoins,
                    subscribers,
                    utc_now(),
                ),
            )

    def clear_order_draft(self, telegram_id: int) -> None:
        with self.database.connect() as connection:
            connection.execute(
                "DELETE FROM order_drafts WHERE telegram_id = ?",
                (telegram_id,),
            )

    def create_stars_order_payment(
        self,
        telegram_id: int,
        subscribers: int,
        per_coin: int,
        channel_username: str,
    ) -> dict:
        total = subscribers * per_coin
        payload = f"stars-order:{secrets.token_urlsafe(24)}"
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute(
                """
                INSERT INTO stars_order_payments
                  (invoice_payload, telegram_id, channel_username, subscribers,
                   per_subscriber_upcoins, total_upcoins, stars)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload,
                    telegram_id,
                    channel_username,
                    subscribers,
                    per_coin,
                    total,
                    total,
                ),
            )
            connection.commit()
        return {
            "payload": payload,
            "title": "Buyurtma uchun to'lov",
            "description": f"{total} UPcoin buyurtma to'lovi",
            "stars": total,
            "upcoins": total,
        }

    def validate_stars_order_payment(
        self,
        telegram_id: int,
        payload: str,
        stars: int,
        currency: str,
    ) -> bool:
        if currency != "XTR":
            return False
        with self.database.connect() as connection:
            row = connection.execute(
                """
                SELECT 1 FROM stars_order_payments
                WHERE invoice_payload = ? AND telegram_id = ?
                  AND stars = ? AND status = 'pending'
                """,
                (payload, telegram_id, stars),
            ).fetchone()
        return row is not None

    def complete_stars_order_payment(
        self,
        telegram_id: int,
        payload: str,
        charge_id: str,
        stars: int,
        currency: str,
    ) -> dict:
        if currency != "XTR":
            raise ValueError("Stars to'lov valyutasi noto'g'ri")
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            payment = connection.execute(
                "SELECT * FROM stars_order_payments WHERE invoice_payload = ?",
                (payload,),
            ).fetchone()
            if not payment or payment["telegram_id"] != telegram_id:
                connection.rollback()
                raise ValueError("Stars buyurtma to'lovi topilmadi")
            if payment["stars"] != stars:
                connection.rollback()
                raise ValueError("Stars to'lov summasi mos kelmadi")
            if payment["status"] == "completed":
                if payment["telegram_charge_id"] == charge_id:
                    connection.rollback()
                    return {
                        "ok": True,
                        "public_id": payment["order_public_id"],
                        "total_upcoins": payment["total_upcoins"],
                        "stars": payment["stars"],
                    }
                connection.rollback()
                raise ValueError("Stars buyurtma to'lovi qayta ishlangan")
            if payment["status"] != "pending":
                connection.rollback()
                raise ValueError("Stars buyurtma to'lovi faol emas")
            existing_charge = connection.execute(
                """
                SELECT 1 FROM payments WHERE telegram_charge_id = ?
                UNION
                SELECT 1 FROM stars_order_payments WHERE telegram_charge_id = ?
                """,
                (charge_id, charge_id),
            ).fetchone()
            if existing_charge:
                connection.rollback()
                raise ValueError("Telegram to'lovi takrorlandi")

            public_id = f"#000{secrets.randbelow(90_000_000):08d}"
            cursor = connection.execute(
                """
                INSERT INTO orders
                  (public_id, telegram_id, total_subscribers,
                   per_subscriber_upcoins, total_upcoins, status, channel_username)
                VALUES (?, ?, ?, ?, ?, 'pending', ?)
                """,
                (
                    public_id,
                    telegram_id,
                    payment["subscribers"],
                    payment["per_subscriber_upcoins"],
                    payment["total_upcoins"],
                    payment["channel_username"],
                ),
            )
            connection.execute(
                """
                UPDATE stars_order_payments
                SET status='completed', telegram_charge_id=?, order_public_id=?,
                    completed_at=?
                WHERE invoice_payload=? AND status='pending'
                """,
                (charge_id, public_id, utc_now(), payload),
            )
            connection.commit()
            return {
                "ok": True,
                "order_id": cursor.lastrowid,
                "public_id": public_id,
                "total_upcoins": payment["total_upcoins"],
                "stars": payment["stars"],
            }

    def list_orders(self, telegram_id: int) -> list[dict]:
        with self.database.connect() as connection:
            rows = connection.execute(
                """
                SELECT id, public_id, total_subscribers, completed_subscribers,
                       total_upcoins, status, channel_username, channel_title,
                       created_at, completed_at
                FROM orders WHERE telegram_id = ? ORDER BY id DESC
                """,
                (telegram_id,),
            ).fetchall()
        result = []
        for row in rows:
            total = int(row["total_subscribers"])
            completed = int(row["completed_subscribers"])
            result.append({
                **dict(row),
                "percentage": round(completed * 100 / total, 2) if total else 0,
                "remaining_subscribers": max(total - completed, 0),
            })
        return result

    def get_order_subscribers(self, telegram_id: int, order_id: int) -> dict:
        with self.database.connect() as connection:
            order = connection.execute(
                "SELECT * FROM orders WHERE id = ? AND telegram_id = ?",
                (order_id, telegram_id),
            ).fetchone()
            if not order:
                raise LookupError("Buyurtma topilmadi")
            subscribers = connection.execute(
                """
                SELECT id, telegram_name, telegram_id, joined_at, verified_at
                FROM order_subscribers WHERE order_id = ? ORDER BY id
                """,
                (order_id,),
            ).fetchall()
        total = int(order["total_subscribers"])
        completed = int(order["completed_subscribers"])
        return {
            "order": {
                "id": order["id"],
                "public_id": order["public_id"],
                "total_subscribers": total,
                "completed_subscribers": completed,
                "remaining_subscribers": max(total - completed, 0),
                "percentage": round(completed * 100 / total, 2) if total else 0,
                "status": order["status"],
                "channel_username": order["channel_username"],
                "channel_title": order["channel_title"],
            },
            "subscribers": [dict(row) for row in subscribers],
        }

    def list_packages(self) -> list[dict]:
        with self.database.connect() as connection:
            rows = connection.execute(
                "SELECT id, name, upcoins, stars, description FROM coin_packages WHERE active = 1"
            ).fetchall()
        return [dict(row) for row in rows]

    def create_payment(self, telegram_id: int, package_id: int) -> dict:
        with self.database.connect() as connection:
            package = connection.execute(
                "SELECT * FROM coin_packages WHERE id = ? AND active = 1", (package_id,)
            ).fetchone()
            if not package:
                raise LookupError("Paket topilmadi")
            payload = f"upcoin:{secrets.token_urlsafe(24)}"
            connection.execute(
                """
                INSERT INTO payments
                  (telegram_id, package_id, invoice_payload, stars, upcoins, status)
                VALUES (?, ?, ?, ?, ?, 'pending')
                """,
                (telegram_id, package_id, payload, package["stars"], package["upcoins"]),
            )
            connection.commit()
        return {
            "payload": payload,
            "title": package["name"],
            "description": package["description"] or "UPcoin paketi",
            "stars": package["stars"],
            "upcoins": package["upcoins"],
        }

    def complete_payment(self, payload: str, charge_id: str) -> bool:
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            payment = connection.execute(
                "SELECT * FROM payments WHERE invoice_payload = ?", (payload,)
            ).fetchone()
            if not payment:
                connection.rollback()
                return False
            if payment["status"] == "completed":
                connection.rollback()
                return False
            if payment["telegram_charge_id"] is not None:
                connection.rollback()
                return False
            existing_charge = connection.execute(
                "SELECT 1 FROM payments WHERE telegram_charge_id = ?", (charge_id,)
            ).fetchone()
            if existing_charge:
                connection.rollback()
                return False

            connection.execute(
                """
                UPDATE payments SET status='completed', telegram_charge_id=?, completed_at=?
                WHERE invoice_payload=?
                """,
                (charge_id, utc_now(), payload),
            )
            connection.execute(
                "UPDATE wallets SET balance=balance+?, updated_at=? WHERE telegram_id=?",
                (payment["upcoins"], utc_now(), payment["telegram_id"]),
            )
            connection.execute(
                """
                INSERT INTO transactions
                  (telegram_id, amount, type, reference)
                VALUES (?, ?, 'stars_purchase', ?)
                """,
                (payment["telegram_id"], payment["upcoins"], charge_id),
            )
            connection.commit()
            return True

    def refund_payment(self, charge_id: str) -> bool:
        with self.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            payment = connection.execute(
                """
                SELECT * FROM payments
                WHERE telegram_charge_id = ? AND status = 'completed' AND refunded = 0
                """,
                (charge_id,),
            ).fetchone()
            if not payment:
                connection.rollback()
                return False
            wallet = connection.execute(
                "SELECT balance FROM wallets WHERE telegram_id = ?", (payment["telegram_id"],)
            ).fetchone()
            if not wallet or wallet["balance"] < payment["upcoins"]:
                connection.rollback()
                raise ValueError("Refund uchun yetarli balans mavjud emas")
            connection.execute(
                "UPDATE wallets SET balance=balance-?, updated_at=? WHERE telegram_id=?",
                (payment["upcoins"], utc_now(), payment["telegram_id"]),
            )
            connection.execute(
                "UPDATE payments SET refunded=1, status='refunded' WHERE telegram_charge_id=?",
                (charge_id,),
            )
            connection.execute(
                """
                INSERT INTO transactions
                  (telegram_id, amount, type, reference)
                VALUES (?, ?, 'refund', ?)
                """,
                (payment["telegram_id"], -payment["upcoins"], f"refund:{charge_id}"),
            )
            connection.commit()
            return True

    def update_order_progress(self, order_id: int, completed: int, status: str) -> bool:
        with self.database.connect() as connection:
            order = connection.execute(
                "SELECT total_subscribers FROM orders WHERE id = ?", (order_id,)
            ).fetchone()
            if not order:
                return False
            completed = min(max(completed, 0), order["total_subscribers"])
            completed_at = utc_now() if status == "completed" else None
            connection.execute(
                """
                UPDATE orders SET completed_subscribers=?, status=?, completed_at=?
                WHERE id=?
                """,
                (completed, status, completed_at, order_id),
            )
            connection.commit()
            return True
