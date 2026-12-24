const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Init-Data, X-API-Secret",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

function hex(bytes) {
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

async function hmacSha256(keyBytes, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return new Uint8Array(signature);
}

async function verifyTelegramInitData(initData, botToken) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  params.delete("hash");
  if (!hash) throw new Error("Telegram imzo topilmadi");

  const entries = [...params.entries()].sort(([left], [right]) => left.localeCompare(right));
  const dataCheckString = entries.map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = await hmacSha256(new TextEncoder().encode("WebAppData"), botToken);
  const calculated = await hmacSha256(secret, dataCheckString);
  if (!constantTimeEqual(hex(calculated), hash.toLowerCase())) {
    throw new Error("Telegram imzo noto'g'ri");
  }

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
    throw new Error("Telegram initData muddati tugagan");
  }
  const user = JSON.parse(params.get("user") || "{}");
  if (!Number.isInteger(user.id)) throw new Error("Telegram foydalanuvchisi topilmadi");
  return user;
}

function requireApiSecret(request, env) {
  const supplied = request.headers.get("X-API-Secret");
  if (!env.API_SECRET || !supplied || !constantTimeEqual(supplied, env.API_SECRET)) {
    throw new Error("Unauthorized");
  }

  async function requireAdmin(request, env, db) {
    requireApiSecret(request, env);
    const telegramId = Number(request.headers.get("X-Telegram-ID"));
    if (!Number.isInteger(telegramId)) throw new Error("Administrator aniqlanmadi");
    const administrator = await db.prepare(
      "SELECT 1 FROM administrators WHERE telegram_id = ?",
    ).bind(telegramId).first();
    if (!administrator) throw new Error("Administrator huquqi yo'q");
  }
}

function publicOrderId() {
  const random = crypto.getRandomValues(new Uint32Array(1))[0] % 90000000;
  return `#000${String(random).padStart(8, "0")}`;
}

async function ensureUser(db, user) {
  await db.batch([
    db.prepare(`
      INSERT INTO users (telegram_id, username, first_name)
      VALUES (?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET
        username=COALESCE(excluded.username, users.username),
        first_name=COALESCE(excluded.first_name, users.first_name)
    `).bind(user.id, user.username || null, user.first_name || null),
    db.prepare(
      "INSERT OR IGNORE INTO wallets (telegram_id, balance) VALUES (?, 0)",
    ).bind(user.id),
  ]);
}

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const db = env.DB;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!db) return json({ error: "D1 database sozlanmagan" }, 503);

  if (path === "/" || path === "/health") {
    return json({ ok: true, backend: "cloudflare-d1" });
  }

  if (path === "/api/packages" && request.method === "GET") {
    const result = await db.prepare(
      "SELECT id, name, upcoins, stars, description FROM coin_packages WHERE active = 1",
    ).all();
    return json({ packages: result.results });
  }

  if (path === "/api/users/ensure" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      await ensureUser(db, body);
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const languageMatch = path.match(/^\/api\/users\/(\d+)\/language$/);
  if (languageMatch && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const row = await db.prepare(
        "SELECT language FROM users WHERE telegram_id = ?",
      ).bind(Number(languageMatch[1])).first();
      return json({ language: row?.language || null });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (languageMatch && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      if (!["uz", "rus", "eng"].includes(body.language)) {
        return json({ error: "Noto'g'ri til kodi" }, 400);
      }
      const result = await db.prepare(
        "UPDATE users SET language = ? WHERE telegram_id = ?",
      ).bind(body.language, Number(languageMatch[1])).run();
      if (result.meta.changes !== 1) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const botBalanceMatch = path.match(/^\/api\/users\/(\d+)\/balance$/);
  if (botBalanceMatch && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(botBalanceMatch[1]);
      const row = await db.prepare(
        "SELECT balance FROM wallets WHERE telegram_id = ?",
      ).bind(telegramId).first();
      return json({ balance: row?.balance || 0 });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const botOrdersMatch = path.match(/^\/api\/users\/(\d+)\/orders$/);
  if (botOrdersMatch && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(botOrdersMatch[1]);
      const result = await db.prepare(`
        SELECT id, public_id, total_subscribers, completed_subscribers,
               total_upcoins, status, created_at, completed_at
        FROM orders WHERE telegram_id=? ORDER BY id DESC
      `).bind(telegramId).all();
      const orders = result.results.map(order => {
        const total = order.total_subscribers;
        const completed = order.completed_subscribers;
        return {
          ...order,
          percentage: total ? Math.round(completed * 100 / total * 100) / 100 : 0,
          remaining_subscribers: Math.max(total - completed, 0),
        };
      });
      return json({ orders });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (path === "/api/me/balance" && request.method === "GET") {
    try {
      const user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      const row = await db.prepare(
        "SELECT balance FROM wallets WHERE telegram_id = ?",
      ).bind(user.id).first();
      return json({ balance: row?.balance || 0 });
    } catch (error) {
      return json({ error: error.message }, 401);
    }
  }

  if (path === "/api/me/profile" && request.method === "GET") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    try {
      await ensureUser(db, user);
      const profile = await db.prepare(`
        SELECT users.telegram_id, users.username, users.first_name, users.language,
               users.registered_at, COALESCE(wallets.balance, 0) AS balance
        FROM users
        LEFT JOIN wallets ON wallets.telegram_id = users.telegram_id
        WHERE users.telegram_id = ?
      `).bind(user.id).first();
      const administrator = await db.prepare(
        "SELECT role FROM administrators WHERE telegram_id = ?",
      ).bind(user.id).first();
      return json({
        profile: {
          ...profile,
          is_admin: Boolean(administrator),
          admin_role: administrator?.role || null,
        },
      });
    } catch (error) {
      console.error("Mini App profile query failed", error);
      return json({ error: "Profil ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/me/orders" && request.method === "GET") {
    try {
      const user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      await ensureUser(db, user);
      const result = await db.prepare(`
        SELECT id, public_id, total_subscribers, completed_subscribers,
               total_upcoins, status, created_at, completed_at
        FROM orders WHERE telegram_id = ? ORDER BY id DESC
      `).bind(user.id).all();
      const orders = result.results.map(order => {
        const total = order.total_subscribers;
        const completed = order.completed_subscribers;
        return {
          ...order,
          percentage: total ? Math.round(completed * 100 / total * 100) / 100 : 0,
          remaining_subscribers: Math.max(total - completed, 0),
        };
      });
      return json({ orders });
    } catch (error) {
      return json({ error: error.message }, 401);
    }
  }

  if (path === "/api/me/orders" && request.method === "POST") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    try {
      const subscribers = Number(body.subscribers);
      const perCoin = Number(body.per_subscriber_upcoins);
      const total = subscribers * perCoin;
      if (
        !Number.isSafeInteger(subscribers) ||
        !Number.isSafeInteger(perCoin) ||
        subscribers < 1 ||
        perCoin < 1 ||
        !Number.isSafeInteger(total)
      ) {
        return json({ error: "Obunachilar soni va UPcoin musbat butun son bo'lishi kerak" }, 400);
      }

      await ensureUser(db, user);
      const publicId = publicOrderId();
      const now = new Date().toISOString();
      const results = await db.batch([
        db.prepare(`
          UPDATE wallets
          SET balance = balance - ?, updated_at = ?
          WHERE telegram_id = ? AND balance >= ?
        `).bind(total, now, user.id, total),
        db.prepare(`
          INSERT INTO orders
            (public_id, telegram_id, total_subscribers, per_subscriber_upcoins, total_upcoins, status)
          SELECT ?, ?, ?, ?, ?, 'pending'
          WHERE changes() = 1
        `).bind(publicId, user.id, subscribers, perCoin, total),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          SELECT ?, ?, 'order_charge', ?
          WHERE EXISTS (
            SELECT 1 FROM orders WHERE public_id = ? AND telegram_id = ?
          )
        `).bind(user.id, -total, publicId, publicId, user.id),
      ]);
      if (results[0].meta.changes !== 1 || results[1].meta.changes !== 1) {
        return json({ error: "UPcoin yetarli emas" }, 409);
      }
      return json({
        order_id: results[1].meta.last_row_id,
        public_id: publicId,
        total_upcoins: total,
      }, 201);
    } catch (error) {
      console.error("Mini App order creation failed", error);
      return json({ error: "Buyurtma yaratilmadi. Qayta urinib ko'ring." }, 500);
    }
  }

  const orderMatch = path.match(/^\/api\/me\/orders\/(\d+)$/);
  if (orderMatch && request.method === "GET") {
    try {
      const user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      const orderId = Number(orderMatch[1]);
      const order = await db.prepare(
        "SELECT * FROM orders WHERE id = ? AND telegram_id = ?",
      ).bind(orderId, user.id).first();
      if (!order) return json({ error: "Buyurtma topilmadi" }, 404);
      const subscribers = await db.prepare(`
        SELECT id, telegram_name, telegram_id, joined_at, verified_at
        FROM order_subscribers WHERE order_id = ? ORDER BY id
      `).bind(orderId).all();
      const total = order.total_subscribers;
      const completed = order.completed_subscribers;
      return json({
        order: {
          id: order.id,
          public_id: order.public_id,
          total_subscribers: total,
          completed_subscribers: completed,
          remaining_subscribers: Math.max(total - completed, 0),
          percentage: total ? Math.round(completed * 100 / total * 100) / 100 : 0,
          status: order.status,
        },
        subscribers: subscribers.results,
      });
    } catch (error) {
      return json({ error: error.message }, 401);
    }
  }

  if (path === "/api/admin/me/overview" && request.method === "GET") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    const administrator = await db.prepare(
      "SELECT role FROM administrators WHERE telegram_id = ?",
    ).bind(user.id).first();
    if (!administrator) return json({ error: "Administrator huquqi yo'q" }, 403);

    try {
      const [users, orders, payments, recentOrders] = await Promise.all([
        db.prepare("SELECT COUNT(*) AS total FROM users").first(),
        db.prepare("SELECT COUNT(*) AS total FROM orders").first(),
        db.prepare("SELECT COUNT(*) AS total FROM payments").first(),
        db.prepare(`
          SELECT orders.id, orders.public_id, orders.telegram_id, orders.total_subscribers,
                 orders.completed_subscribers, orders.total_upcoins, orders.status,
                 orders.created_at, users.username, users.first_name
          FROM orders
          JOIN users ON users.telegram_id = orders.telegram_id
          ORDER BY orders.id DESC
          LIMIT 30
        `).all(),
      ]);
      return json({
        role: administrator.role,
        totals: {
          users: users.total,
          orders: orders.total,
          payments: payments.total,
        },
        orders: recentOrders.results,
      });
    } catch (error) {
      console.error("Admin overview query failed", error);
      return json({ error: "Admin ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  const miniAppProgressMatch = path.match(/^\/api\/admin\/me\/orders\/(\d+)\/progress$/);
  if (miniAppProgressMatch && request.method === "POST") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    const administrator = await db.prepare(
      "SELECT 1 FROM administrators WHERE telegram_id = ?",
    ).bind(user.id).first();
    if (!administrator) return json({ error: "Administrator huquqi yo'q" }, 403);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    if (!["pending", "processing", "completed", "cancelled"].includes(body.status)) {
      return json({ error: "Noto'g'ri buyurtma holati" }, 400);
    }
    const orderId = Number(miniAppProgressMatch[1]);
    const completed = Number(body.completed);
    if (!Number.isSafeInteger(completed) || completed < 0) {
      return json({ error: "Bajarilganlar soni noto'g'ri" }, 400);
    }
    try {
      const order = await db.prepare(
        "SELECT total_subscribers FROM orders WHERE id = ?",
      ).bind(orderId).first();
      if (!order) return json({ error: "Buyurtma topilmadi" }, 404);
      if (completed > order.total_subscribers) {
        return json({ error: "Bajarilganlar soni jami obunachilardan ko'p" }, 400);
      }
      await db.prepare(`
        UPDATE orders SET completed_subscribers=?, status=?, completed_at=?
        WHERE id=?
      `).bind(
        completed,
        body.status,
        body.status === "completed" ? new Date().toISOString() : null,
        orderId,
      ).run();
      return json({ ok: true });
    } catch (error) {
      console.error("Admin order update failed", error);
      return json({ error: "Buyurtmani yangilab bo'lmadi" }, 500);
    }
  }

  if (path === "/api/orders" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      const telegramId = Number(body.telegram_id);
      const subscribers = Number(body.subscribers);
      const perCoin = Number(body.per_subscriber_upcoins);
      if (!Number.isInteger(telegramId) || !Number.isInteger(subscribers) || subscribers < 1 ||
          !Number.isInteger(perCoin) || perCoin < 1) {
        return json({ error: "Parametrlar noto'g'ri" }, 400);
      }
      const total = subscribers * perCoin;
      const publicId = publicOrderId();
      const wallet = await db.prepare(
        "SELECT balance FROM wallets WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (!wallet || wallet.balance < total) {
        return json({ error: "UPcoin yetarli emas" }, 409);
      }
      const now = new Date().toISOString();
      const debit = await db.prepare(
        "UPDATE wallets SET balance = balance - ?, updated_at = ? WHERE telegram_id = ? AND balance >= ?",
      ).bind(total, now, telegramId, total).run();
      if (debit.meta.changes !== 1) {
        return json({ error: "UPcoin yetarli emas" }, 409);
      }
      const statements = await db.batch([
        db.prepare(`
          INSERT INTO orders
            (public_id, telegram_id, total_subscribers, per_subscriber_upcoins, total_upcoins, status)
          VALUES (?, ?, ?, ?, ?, 'pending')
        `).bind(publicId, telegramId, subscribers, perCoin, total),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          VALUES (?, ?, 'order_charge', ?)
        `).bind(telegramId, -total, publicId),
      ]);
      return json({
        order_id: statements[0].meta.last_row_id,
        public_id: publicId,
        total_upcoins: total,
      }, 201);
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (path === "/api/payments" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      const packageRow = await db.prepare(
        "SELECT * FROM coin_packages WHERE id = ? AND active = 1",
      ).bind(Number(body.package_id)).first();
      if (!packageRow) return json({ error: "Paket topilmadi" }, 404);
      const payload = `upcoin:${crypto.randomUUID()}`;
      await db.prepare(`
        INSERT INTO payments
          (telegram_id, package_id, invoice_payload, stars, upcoins, status)
        VALUES (?, ?, ?, ?, ?, 'pending')
      `).bind(
        Number(body.telegram_id),
        packageRow.id,
        payload,
        packageRow.stars,
        packageRow.upcoins,
      ).run();
      return json({
        payload,
        title: packageRow.name,
        description: packageRow.description || "UPcoin paketi",
        stars: packageRow.stars,
        upcoins: packageRow.upcoins,
      }, 201);
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (path === "/api/payments/complete" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      const payment = await db.prepare(
        "SELECT * FROM payments WHERE invoice_payload = ?",
      ).bind(body.payload).first();
      if (!payment || payment.status === "completed") {
        return json({ ok: false, reason: "To'lov topilmadi yoki qayta ishlangan" }, 409);
      }
      const existing = await db.prepare(
        "SELECT 1 FROM payments WHERE telegram_charge_id = ?",
      ).bind(body.charge_id).first();
      if (existing) return json({ ok: false, reason: "Zaryad takrorlandi" }, 409);
      const claim = await db.prepare(`
        UPDATE payments SET status='completed', telegram_charge_id=?, completed_at=?
        WHERE invoice_payload=? AND status='pending' AND telegram_charge_id IS NULL
      `).bind(body.charge_id, new Date().toISOString(), body.payload).run();
      if (claim.meta.changes !== 1) {
        return json({ ok: false, reason: "To'lov qayta ishlangan" }, 409);
      }
      await db.batch([
        db.prepare(
          "UPDATE wallets SET balance=balance+?, updated_at=? WHERE telegram_id=?",
        ).bind(payment.upcoins, new Date().toISOString(), payment.telegram_id),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          VALUES (?, ?, 'stars_purchase', ?)
        `).bind(payment.telegram_id, payment.upcoins, body.charge_id),
      ]);
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const progressMatch = path.match(/^\/api\/admin\/orders\/(\d+)\/progress$/);
  if (progressMatch && request.method === "POST") {
    try {
      await requireAdmin(request, env, db);
      const body = await request.json();
      if (!["pending", "processing", "completed", "cancelled"].includes(body.status)) {
        return json({ error: "Noto'g'ri holat" }, 400);
      }
      const orderId = Number(progressMatch[1]);
      const order = await db.prepare(
        "SELECT total_subscribers FROM orders WHERE id = ?",
      ).bind(orderId).first();
      if (!order) return json({ error: "Buyurtma topilmadi" }, 404);
      const completed = Math.min(Math.max(Number(body.completed) || 0, 0), order.total_subscribers);
      await db.prepare(`
        UPDATE orders SET completed_subscribers=?, status=?, completed_at=?
        WHERE id=?
      `).bind(
        completed,
        body.status,
        body.status === "completed" ? new Date().toISOString() : null,
        orderId,
      ).run();
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const refundMatch = path.match(/^\/api\/admin\/payments\/(.+)\/refund$/);
  if (refundMatch && request.method === "POST") {
    try {
      await requireAdmin(request, env, db);
      const chargeId = decodeURIComponent(refundMatch[1]);
      const payment = await db.prepare(`
        SELECT * FROM payments
        WHERE telegram_charge_id=? AND status='completed' AND refunded=0
      `).bind(chargeId).first();
      if (!payment) return json({ error: "To'lov topilmadi yoki qayta ishlangan" }, 404);
      const wallet = await db.prepare(
        "SELECT balance FROM wallets WHERE telegram_id=?",
      ).bind(payment.telegram_id).first();
      if (!wallet || wallet.balance < payment.upcoins) {
        return json({ error: "Refund uchun yetarli balans mavjud emas" }, 409);
      }
      await db.batch([
        db.prepare(
          "UPDATE wallets SET balance=balance-?, updated_at=? WHERE telegram_id=?",
        ).bind(payment.upcoins, new Date().toISOString(), payment.telegram_id),
        db.prepare(
          "UPDATE payments SET refunded=1, status='refunded' WHERE telegram_charge_id=?",
        ).bind(chargeId),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          VALUES (?, ?, 'refund', ?)
        `).bind(payment.telegram_id, -payment.upcoins, `refund:${chargeId}`),
      ]);
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (path.startsWith("/miniapp/") || path === "/miniapp") {
    const assetUrl = new URL(request.url);
    assetUrl.pathname = path === "/miniapp" || path === "/miniapp/"
      ? "/index.html"
      : path.replace(/^\/miniapp/, "");
    return env.ASSETS.fetch(new Request(assetUrl, request));
  }
  return json({ error: "Endpoint topilmadi" }, 404);
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
