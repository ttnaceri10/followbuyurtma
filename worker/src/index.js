const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Init-Data, X-API-Secret",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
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
}

const ROLE_PERMISSIONS = [
  "orders.manage",
  "payments.refund",
  "contests.manage",
  "roles.manage",
  "subscriptions.manage",
];
const CONTEST_STATUSES = ["draft", "active", "completed", "cancelled"];

function authError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function getRolePermissions(db, roleName) {
  if (roleName === "super_admin") return ROLE_PERMISSIONS;
  const role = await db.prepare(
    "SELECT permissions_json FROM roles WHERE name = ?",
  ).bind(roleName).first();
  if (!role) return [];
  const permissions = JSON.parse(role.permissions_json);
  if (!Array.isArray(permissions)) throw new Error(`Invalid permissions for role ${roleName}`);
  return permissions.filter(permission => ROLE_PERMISSIONS.includes(permission));
}

async function getMiniAppAdmin(request, env, db) {
  let user;
  try {
    user = await verifyTelegramInitData(
      request.headers.get("X-Telegram-Init-Data") || "",
      env.BOT_TOKEN,
    );
  } catch (error) {
    throw authError(error.message, 401);
  }
  const administrator = await db.prepare(
    "SELECT role FROM administrators WHERE telegram_id = ?",
  ).bind(user.id).first();
  if (!administrator) return { user, administrator: null, permissions: [] };
  const permissions = await getRolePermissions(db, administrator.role);
  return { user, administrator, permissions };
}

async function requireMiniAppPermission(request, env, db, permission) {
  let access;
  try {
    access = await getMiniAppAdmin(request, env, db);
  } catch (error) {
    if (error.status === 401) return { response: json({ error: error.message }, 401) };
    console.error("Mini App admin authorization failed", error);
    return { response: json({ error: "Admin vakolatini aniqlab bo'lmadi" }, 500) };
  }
  if (!access.administrator) {
    return { response: json({ error: "Administrator huquqi yo'q" }, 403) };
  }
  if (permission && !requirePermission(access, permission)) {
    return { response: json({ error: "Bu amal uchun ruxsat yo'q" }, 403) };
  }
  return { access };
}

function requirePermission(access, permission) {
  return Boolean(
    access.administrator &&
    (access.administrator.role === "super_admin" || access.permissions.includes(permission))
  );
}

function parseContestInput(body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const status = body.status || "draft";
  const requiredChannels = body.required_channels || body.channels || [];
  const optionalChannels = body.optional_channels || [];
  if (!title || title.length > 120 || description.length > 4000) {
    throw authError("Konkurs nomi yoki tavsifi noto'g'ri", 400);
  }
  if (!CONTEST_STATUSES.includes(status)) {
    throw authError("Konkurs holati noto'g'ri", 400);
  }
  if (!Array.isArray(requiredChannels) || !Array.isArray(optionalChannels) ||
      requiredChannels.length + optionalChannels.length > 20) {
    throw authError("Kanallar ro'yxati noto'g'ri", 400);
  }
  const normalizeChannels = channels => channels.map(channel =>
    typeof channel === "string" ? channel.trim() : ""
  );
  const normalizedRequiredChannels = normalizeChannels(requiredChannels);
  const normalizedOptionalChannels = normalizeChannels(optionalChannels);
  const allChannels = [...normalizedRequiredChannels, ...normalizedOptionalChannels];
  if (allChannels.some(channel => !/^@[A-Za-z0-9_]{5,32}$/.test(channel)) ||
      new Set(allChannels).size !== allChannels.length) {
    throw authError("Faqat takrorlanmagan public @username kanallarni kiriting", 400);
  }

  const parseDate = value => {
    if (!value) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw authError("Sana formati noto'g'ri", 400);
    return date.toISOString();
  };
  const startsAt = parseDate(body.starts_at);
  const endsAt = parseDate(body.ends_at);
  if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) {
    throw authError("Tugash sanasi boshlanish sanasidan oldin bo'lmasligi kerak", 400);
  }
  return {
    title,
    description,
    status,
    requiredChannels: normalizedRequiredChannels,
    optionalChannels: normalizedOptionalChannels,
    startsAt,
    endsAt,
  };
}

function parseSubscriptionInput(body) {
  const chatUsername = typeof body.chat_username === "string"
    ? body.chat_username.trim()
    : "";
  const subscriptionType = body.subscription_type;
  if (!/^@[A-Za-z0-9_]{5,32}$/.test(chatUsername)) {
    throw authError("Public @username formatidagi kanal yoki guruh kiriting", 400);
  }
  if (!["required", "optional"].includes(subscriptionType)) {
    throw authError("Obuna turi majburiy yoki ixtiyoriy bo'lishi kerak", 400);
  }
  return { chatUsername, subscriptionType };
}

async function isTelegramMember(chatUsername, telegramId, botToken) {
  const endpoint = new URL(`https://api.telegram.org/bot${botToken}/getChatMember`);
  endpoint.searchParams.set("chat_id", chatUsername);
  endpoint.searchParams.set("user_id", String(telegramId));
  const response = await fetch(endpoint);
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.description || "Telegram obunani tekshira olmadi");
  }
  const member = result.result;
  return ["member", "administrator", "creator"].includes(member.status) ||
    (member.status === "restricted" && member.is_member === true);
}

async function checkRequiredSubscriptions(db, telegramId, botToken) {
  const channels = await db.prepare(`
    SELECT chat_username FROM subscription_channels
    WHERE subscription_type = 'required' ORDER BY id
  `).all();
  const missing = [];
  for (const channel of channels.results) {
    if (!await isTelegramMember(channel.chat_username, telegramId, botToken)) {
      missing.push(channel.chat_username);
    }
  }
  return missing;
}

async function readContestChannels(db, contestId) {
  const result = await db.prepare(`
    SELECT chat_username, subscription_type
    FROM contest_channels WHERE contest_id = ? ORDER BY id
  `).bind(contestId).all();
  return {
    requiredChannels: result.results
      .filter(channel => channel.subscription_type === "required")
      .map(channel => channel.chat_username),
    optionalChannels: result.results
      .filter(channel => channel.subscription_type === "optional")
      .map(channel => channel.chat_username),
  };
}

async function requireAdmin(request, env, db, permission) {
  requireApiSecret(request, env);
  const telegramId = Number(request.headers.get("X-Telegram-ID"));
  if (!Number.isSafeInteger(telegramId)) throw authError("Administrator aniqlanmadi", 401);
  const administrator = await db.prepare(
    "SELECT role FROM administrators WHERE telegram_id = ?",
  ).bind(telegramId).first();
  if (!administrator) throw authError("Administrator huquqi yo'q", 403);
  const permissions = await getRolePermissions(db, administrator.role);
  if (permission && !permissions.includes(permission) && administrator.role !== "super_admin") {
    throw authError("Bu amal uchun ruxsat yo'q", 403);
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

  if (path === "/api/subscriptions" && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const result = await db.prepare(`
        SELECT chat_username, subscription_type
        FROM subscription_channels ORDER BY id
      `).all();
      return json({ channels: result.results });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 500);
    }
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
      const permissions = administrator
        ? await getRolePermissions(db, administrator.role)
        : [];
      return json({
        profile: {
          ...profile,
          is_admin: Boolean(administrator),
          admin_role: administrator?.role || null,
          admin_permissions: permissions,
        },
      });
    } catch (error) {
      console.error("Mini App profile query failed", error);
      return json({ error: "Profil ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/me/subscriptions" && request.method === "GET") {
    try {
      await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    try {
      const result = await db.prepare(`
        SELECT chat_username, subscription_type
        FROM subscription_channels ORDER BY id
      `).all();
      return json({ channels: result.results });
    } catch (error) {
      console.error("Subscription list query failed", error);
      return json({ error: "Obuna kanallarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/me/subscriptions/check" && request.method === "POST") {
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
      const missingChannels = await checkRequiredSubscriptions(db, user.id, env.BOT_TOKEN);
      return json({ subscribed: missingChannels.length === 0, missing_channels: missingChannels });
    } catch (error) {
      console.error("Global subscription membership check failed", error);
      return json({
        error: "Obunani tekshirib bo'lmadi. Bot kanal/guruhlarga qo'shilganini tekshiring.",
      }, 502);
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
    try {
      const missingChannels = await checkRequiredSubscriptions(db, user.id, env.BOT_TOKEN);
      if (missingChannels.length) {
        return json({
          error: "Davom etish uchun majburiy kanallarga obuna bo'ling",
          missing_channels: missingChannels,
        }, 403);
      }
    } catch (error) {
      console.error("Order subscription check failed", error);
      return json({ error: "Majburiy obunani tekshirib bo'lmadi" }, 502);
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

  if (path === "/api/me/contests" && request.method === "GET") {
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
      const now = new Date().toISOString();
      const result = await db.prepare(`
        SELECT contests.*,
               EXISTS (
                 SELECT 1 FROM contest_participants
                 WHERE contest_id = contests.id AND telegram_id = ?
               ) AS joined,
               (SELECT COUNT(*) FROM contest_participants
                WHERE contest_id = contests.id) AS participant_count
        FROM contests
        WHERE status = 'active' AND (ends_at IS NULL OR ends_at >= ?)
        ORDER BY CASE WHEN starts_at IS NULL THEN 0 ELSE 1 END, starts_at, id DESC
      `).bind(user.id, now).all();
      const contests = await Promise.all(result.results.map(async contest => {
        const channels = await readContestChannels(db, contest.id);
        return {
          ...contest,
          joined: Boolean(contest.joined),
          can_join: !contest.starts_at || contest.starts_at <= now,
          required_channels: channels.requiredChannels,
          optional_channels: channels.optionalChannels,
        };
      }));
      return json({ contests });
    } catch (error) {
      console.error("Contest list query failed", error);
      return json({ error: "Tadbirlarni olib bo'lmadi" }, 500);
    }
  }

  const joinContestMatch = path.match(/^\/api\/me\/contests\/([0-9a-f-]{36})\/join$/i);
  if (joinContestMatch && request.method === "POST") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    const contest = await db.prepare(`
      SELECT id, starts_at, ends_at
      FROM contests
      WHERE id = ? AND status = 'active'
        AND (ends_at IS NULL OR ends_at >= ?)
    `).bind(joinContestMatch[1], new Date().toISOString()).first();
    if (!contest) return json({ error: "Konkurs topilmadi yoki yakunlangan" }, 404);
    if (contest.starts_at && contest.starts_at > new Date().toISOString()) {
      return json({ error: "Konkurs hali boshlanmagan" }, 409);
    }

    try {
      const globalMissing = await checkRequiredSubscriptions(db, user.id, env.BOT_TOKEN);
      if (globalMissing.length) {
        return json({
          error: "Davom etish uchun majburiy kanallarga obuna bo'ling",
          missing_channels: globalMissing,
        }, 403);
      }
      const contestChannels = await readContestChannels(db, contest.id);
      const missingChannels = [];
      for (const channel of contestChannels.requiredChannels) {
        if (!await isTelegramMember(channel, user.id, env.BOT_TOKEN)) {
          missingChannels.push(channel);
        }
      }
      if (missingChannels.length) {
        return json({
          error: "Qatnashish uchun barcha talab qilingan kanallarga obuna bo'ling.",
          missing_channels: missingChannels,
        }, 409);
      }
    } catch (error) {
      console.error("Contest channel membership check failed", error);
      return json({ error: "Kanal obunasini tekshirib bo'lmadi. Bot kanalga qo'shilganini tekshiring." }, 502);
    }

    try {
      await ensureUser(db, user);
      const result = await db.prepare(`
        INSERT OR IGNORE INTO contest_participants (contest_id, telegram_id)
        VALUES (?, ?)
      `).bind(contest.id, user.id).run();
      return json({ joined: true, already_joined: result.meta.changes === 0 });
    } catch (error) {
      console.error("Contest participation write failed", error);
      return json({ error: "Konkursda qatnashishni saqlab bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/overview" && request.method === "GET") {
    let access;
    try {
      access = await getMiniAppAdmin(request, env, db);
    } catch (error) {
      if (error.status === 401) return json({ error: error.message }, 401);
      console.error("Admin authorization failed", error);
      return json({ error: "Admin vakolatini aniqlab bo'lmadi" }, 500);
    }
    if (!access.administrator) return json({ error: "Administrator huquqi yo'q" }, 403);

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
        role: access.administrator.role,
        permissions: access.permissions,
        totals: {
          users: users.total,
          orders: orders.total,
          payments: payments.total,
        },
        orders: requirePermission(access, "orders.manage") ? recentOrders.results : [],
      });
    } catch (error) {
      console.error("Admin overview query failed", error);
      return json({ error: "Admin ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  const miniAppProgressMatch = path.match(/^\/api\/admin\/me\/orders\/(\d+)\/progress$/);
  if (miniAppProgressMatch && request.method === "POST") {
    let access;
    try {
      access = await getMiniAppAdmin(request, env, db);
    } catch (error) {
      if (error.status === 401) return json({ error: error.message }, 401);
      console.error("Admin order authorization failed", error);
      return json({ error: "Admin vakolatini aniqlab bo'lmadi" }, 500);
    }
    if (!access.administrator) return json({ error: "Administrator huquqi yo'q" }, 403);
    if (!requirePermission(access, "orders.manage")) {
      return json({ error: "Buyurtmalarni boshqarish ruxsati yo'q" }, 403);
    }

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

  if (path === "/api/admin/me/contests" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "contests.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare(`
        SELECT id, title, description, starts_at, ends_at, status, created_at, updated_at
        FROM contests ORDER BY created_at DESC
      `).all();
      const contests = await Promise.all(result.results.map(async contest => {
        const channels = await readContestChannels(db, contest.id);
        return {
          ...contest,
          required_channels: channels.requiredChannels,
          optional_channels: channels.optionalChannels,
        };
      }));
      return json({ contests });
    } catch (error) {
      console.error("Admin contest list failed", error);
      return json({ error: "Konkurslarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/contests" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "contests.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseContestInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    const id = crypto.randomUUID();
    try {
      const statements = [
        db.prepare(`
          INSERT INTO contests
            (id, title, description, starts_at, ends_at, status, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          id,
          input.title,
          input.description,
          input.startsAt,
          input.endsAt,
          input.status,
          authorization.access.user.id,
        ),
        ...input.requiredChannels.map(channel => db.prepare(`
          INSERT INTO contest_channels (contest_id, chat_username, subscription_type)
          VALUES (?, ?, 'required')
        `).bind(id, channel)),
        ...input.optionalChannels.map(channel => db.prepare(`
          INSERT INTO contest_channels (contest_id, chat_username, subscription_type)
          VALUES (?, ?, 'optional')
        `).bind(id, channel)),
      ];
      await db.batch(statements);
      return json({ id }, 201);
    } catch (error) {
      console.error("Admin contest creation failed", error);
      return json({ error: "Konkursni yaratib bo'lmadi" }, 500);
    }
  }

  const adminContestMatch = path.match(/^\/api\/admin\/me\/contests\/([0-9a-f-]{36})$/i);
  if (adminContestMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(request, env, db, "contests.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseContestInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    try {
      const statements = [
        db.prepare(`
          UPDATE contests
          SET title=?, description=?, starts_at=?, ends_at=?, status=?, updated_at=?
          WHERE id=?
        `).bind(
          input.title,
          input.description,
          input.startsAt,
          input.endsAt,
          input.status,
          new Date().toISOString(),
          adminContestMatch[1],
        ),
        db.prepare("DELETE FROM contest_channels WHERE contest_id = ?")
          .bind(adminContestMatch[1]),
        ...input.requiredChannels.map(channel => db.prepare(`
          INSERT INTO contest_channels (contest_id, chat_username, subscription_type)
          VALUES (?, ?, 'required')
        `).bind(adminContestMatch[1], channel)),
        ...input.optionalChannels.map(channel => db.prepare(`
          INSERT INTO contest_channels (contest_id, chat_username, subscription_type)
          VALUES (?, ?, 'optional')
        `).bind(adminContestMatch[1], channel)),
      ];
      const result = await db.batch(statements);
      if (result[0].meta.changes !== 1) return json({ error: "Konkurs topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin contest update failed", error);
      return json({ error: "Konkursni yangilab bo'lmadi" }, 500);
    }
  }

  if (adminContestMatch && request.method === "DELETE") {
    const authorization = await requireMiniAppPermission(request, env, db, "contests.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.batch([
        db.prepare("DELETE FROM contest_participants WHERE contest_id = ?")
          .bind(adminContestMatch[1]),
        db.prepare("DELETE FROM contest_channels WHERE contest_id = ?")
          .bind(adminContestMatch[1]),
        db.prepare("DELETE FROM contests WHERE id = ?")
          .bind(adminContestMatch[1]),
      ]);
      if (result[2].meta.changes !== 1) return json({ error: "Konkurs topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin contest deletion failed", error);
      return json({ error: "Konkursni o'chirib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/subscriptions" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(
      request, env, db, "subscriptions.manage",
    );
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare(`
        SELECT id, chat_username, subscription_type
        FROM subscription_channels ORDER BY id
      `).all();
      return json({ channels: result.results });
    } catch (error) {
      console.error("Admin subscription list failed", error);
      return json({ error: "Obuna kanallarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/subscriptions" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(
      request, env, db, "subscriptions.manage",
    );
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseSubscriptionInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    try {
      const result = await db.prepare(`
        INSERT INTO subscription_channels (chat_username, subscription_type)
        VALUES (?, ?)
      `).bind(input.chatUsername, input.subscriptionType).run();
      return json({ id: result.meta.last_row_id }, 201);
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu kanal yoki guruh allaqachon qo'shilgan" }, 409);
      }
      console.error("Admin subscription creation failed", error);
      return json({ error: "Obuna kanalini qo'shib bo'lmadi" }, 500);
    }
  }

  const adminSubscriptionMatch = path.match(/^\/api\/admin\/me\/subscriptions\/(\d+)$/);
  if (adminSubscriptionMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(
      request, env, db, "subscriptions.manage",
    );
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseSubscriptionInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    try {
      const result = await db.prepare(`
        UPDATE subscription_channels
        SET chat_username = ?, subscription_type = ?
        WHERE id = ?
      `).bind(input.chatUsername, input.subscriptionType, Number(adminSubscriptionMatch[1])).run();
      if (result.meta.changes !== 1) return json({ error: "Obuna kanali topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu kanal yoki guruh allaqachon qo'shilgan" }, 409);
      }
      console.error("Admin subscription update failed", error);
      return json({ error: "Obuna kanalini yangilab bo'lmadi" }, 500);
    }
  }

  if (adminSubscriptionMatch && request.method === "DELETE") {
    const authorization = await requireMiniAppPermission(
      request, env, db, "subscriptions.manage",
    );
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare(
        "DELETE FROM subscription_channels WHERE id = ?",
      ).bind(Number(adminSubscriptionMatch[1])).run();
      if (result.meta.changes !== 1) return json({ error: "Obuna kanali topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin subscription deletion failed", error);
      return json({ error: "Obuna kanalini o'chirib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/roles" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "roles.manage");
    if (authorization.response) return authorization.response;
    try {
      const [roles, administrators] = await Promise.all([
        db.prepare("SELECT name, permissions_json FROM roles ORDER BY name").all(),
        db.prepare(`
          SELECT administrators.telegram_id, administrators.role,
                 users.username, users.first_name
          FROM administrators
          LEFT JOIN users ON users.telegram_id = administrators.telegram_id
          ORDER BY administrators.telegram_id
        `).all(),
      ]);
      return json({
        roles: roles.results.map(role => ({
          name: role.name,
          permissions: JSON.parse(role.permissions_json),
        })),
        administrators: administrators.results,
      });
    } catch (error) {
      console.error("Admin role list failed", error);
      return json({ error: "Role ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/roles" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "roles.manage");
    if (authorization.response) return authorization.response;
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    const name = typeof body.name === "string" ? body.name.trim().toLowerCase() : "";
    const permissions = body.permissions;
    if (!/^[a-z][a-z0-9_]{2,31}$/.test(name) || ["admin", "super_admin"].includes(name)) {
      return json({ error: "Role nomi noto'g'ri yoki band" }, 400);
    }
    if (!Array.isArray(permissions) ||
        permissions.some(permission => !ROLE_PERMISSIONS.includes(permission)) ||
        new Set(permissions).size !== permissions.length) {
      return json({ error: "Role ruxsatlari noto'g'ri" }, 400);
    }
    if (authorization.access.administrator.role !== "super_admin" &&
        permissions.includes("roles.manage")) {
      return json({ error: "roles.manage ruxsatini faqat super_admin bera oladi" }, 403);
    }
    try {
      await db.prepare(
        "INSERT INTO roles (name, permissions_json) VALUES (?, ?)",
      ).bind(name, JSON.stringify(permissions)).run();
      return json({ ok: true }, 201);
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu role nomi mavjud" }, 409);
      }
      console.error("Role creation failed", error);
      return json({ error: "Role yaratib bo'lmadi" }, 500);
    }
  }

  const adminRoleMatch = path.match(/^\/api\/admin\/me\/admins\/(\d+)\/role$/);
  if (adminRoleMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(request, env, db, "roles.manage");
    if (authorization.response) return authorization.response;
    if (authorization.access.administrator.role !== "super_admin") {
      return json({ error: "Role biriktirish faqat super_admin uchun" }, 403);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    const targetId = Number(adminRoleMatch[1]);
    const user = await db.prepare(
      "SELECT 1 FROM users WHERE telegram_id = ?",
    ).bind(targetId).first();
    if (!user) return json({ error: "Foydalanuvchi topilmadi" }, 404);
    const current = await db.prepare(
      "SELECT role FROM administrators WHERE telegram_id = ?",
    ).bind(targetId).first();
    if (current?.role === "super_admin") {
      return json({ error: "Super admin roli bu endpoint orqali o'zgartirilmaydi" }, 409);
    }
    if (body.role === null || body.role === "") {
      await db.prepare("DELETE FROM administrators WHERE telegram_id = ?")
        .bind(targetId).run();
      return json({ ok: true, revoked: true });
    }
    if (typeof body.role !== "string") return json({ error: "Role noto'g'ri" }, 400);
    const role = await db.prepare(
      "SELECT name FROM roles WHERE name = ?",
    ).bind(body.role).first();
    if (!role) return json({ error: "Role topilmadi" }, 404);
    await db.prepare(`
      INSERT INTO administrators (telegram_id, role) VALUES (?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET role=excluded.role
    `).bind(targetId, role.name).run();
    return json({ ok: true });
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
      await requireAdmin(request, env, db, "orders.manage");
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
      return json({ error: error.message }, error.status || (error.message === "Unauthorized" ? 401 : 400));
    }
  }

  const refundMatch = path.match(/^\/api\/admin\/payments\/(.+)\/refund$/);
  if (refundMatch && request.method === "POST") {
    try {
      await requireAdmin(request, env, db, "payments.refund");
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
      return json({ error: error.message }, error.status || (error.message === "Unauthorized" ? 401 : 400));
    }
  }

  if (path.startsWith("/miniapp/") || path === "/miniapp") {
    const assetUrl = new URL(request.url);
    assetUrl.pathname = path === "/miniapp" || path === "/miniapp/"
      ? "/"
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
