import { parseEventImageData } from "./event_images.js";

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

export class UserRealtimeHub {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ticket" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Realtime ticket noto'g'ri" }, 400);
      }
      if (
        typeof body.ticket !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(body.ticket) ||
        !Number.isSafeInteger(body.expires_at) ||
        body.expires_at <= Date.now() ||
        body.expires_at > Date.now() + 60_000
      ) {
        return json({ error: "Realtime ticket noto'g'ri" }, 400);
      }
      await this.state.storage.put(`ticket:${body.ticket}`, body.expires_at);
      return json({ ok: true });
    }

    if (url.pathname === "/notify" && request.method === "POST") {
      let delivered = 0;
      for (const socket of this.state.getWebSockets()) {
        try {
          socket.send(JSON.stringify({ type: "refresh" }));
          delivered += 1;
        } catch (error) {
          console.error("Could not send realtime update to a socket", error);
        }
      }
      return json({ ok: true, delivered });
    }

    if (
      (url.pathname === "/connect" || url.pathname === "/api/me/realtime") &&
      request.method === "GET"
    ) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("WebSocket upgrade required", { status: 426 });
      }
      const ticket = url.searchParams.get("ticket") || "";
      const key = `ticket:${ticket}`;
      const expiresAt = await this.state.storage.get(key);
      if (typeof expiresAt !== "number" || expiresAt < Date.now()) {
        await this.state.storage.delete(key);
        return json({ error: "Realtime ticket eskirgan yoki noto'g'ri" }, 401);
      }
      await this.state.storage.delete(key);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.state.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    return json({ error: "Realtime endpoint topilmadi" }, 404);
  }

  webSocketMessage(socket, message) {
    if (message === '{"type":"ping"}') {
      socket.send('{"type":"pong"}');
    }
  }
}

async function notifyRealtimeUser(env, telegramId) {
  try {
    if (!env.REALTIME) throw new Error("Realtime Durable Object binding sozlanmagan");
    const id = env.REALTIME.idFromName(String(telegramId));
    const response = await env.REALTIME.get(id).fetch(
      "https://realtime.internal/notify",
      { method: "POST" },
    );
    if (!response.ok) {
      throw new Error(`Realtime notification failed (${response.status})`);
    }
  } catch (error) {
    console.error("Realtime notification failed", error);
  }
}

async function notifyRealtimeUsers(env, telegramIds) {
  await Promise.all([...new Set(telegramIds)].map(id => notifyRealtimeUser(env, id)));
}

const ROLE_PERMISSIONS = [
  "dashboard.view",
  "orders.manage",
  "payments.refund",
  "contests.manage",
  "roles.manage",
  "subscriptions.manage",
  "users.manage",
  "coins.manage",
  "events.manage",
  "promocodes.manage",
];
const CONTEST_STATUSES = ["draft", "active", "completed", "cancelled"];
const PROMO_REWARD_TYPES = ["upcoins", "discount_percent", "gift"];
const REFERRER_REWARD_UPCOINS = 2;
const INVITEE_REWARD_MIN_UPCOINS = 1;
const INVITEE_REWARD_MAX_UPCOINS = 5;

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
  await ensureUser(db, user);
  if (await isUserBanned(db, user.id)) {
    throw authError("Foydalanuvchi bloklangan", 403);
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
    if (error.status === 401 || error.status === 403) {
      return { response: json({ error: error.message }, error.status) };
    }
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

function parseEventInput(body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const status = body.status || "draft";
  if (!title || title.length > 120 || description.length > 4000) {
    throw authError("Tadbir nomi yoki tavsifi noto'g'ri", 400);
  }
  if (!CONTEST_STATUSES.includes(status)) {
    throw authError("Tadbir holati noto'g'ri", 400);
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
  const imageData = Object.prototype.hasOwnProperty.call(body, "image_data")
    ? parseEventImageData(body.image_data)
    : undefined;
  return { title, description, status, startsAt, endsAt, imageData };
}

function parsePromoInput(body) {
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const rewardType = body.reward_type;
  const status = body.status || "active";
  const rewardValue = Number(body.reward_value);
  const giftDescription = typeof body.gift_description === "string"
    ? body.gift_description.trim()
    : "";
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    throw authError("Promokod 3-32 ta harf, raqam, _ yoki - dan iborat bo'lishi kerak", 400);
  }
  if (!PROMO_REWARD_TYPES.includes(rewardType) || !["active", "disabled"].includes(status)) {
    throw authError("Promokod turi yoki holati noto'g'ri", 400);
  }
  if (rewardType === "upcoins" &&
      (!Number.isSafeInteger(rewardValue) || rewardValue < 1 || rewardValue > 1_000_000_000)) {
    throw authError("UPcoin miqdori musbat butun son bo'lishi kerak", 400);
  }
  if (rewardType === "discount_percent" &&
      (!Number.isInteger(rewardValue) || rewardValue < 1 || rewardValue > 100)) {
    throw authError("Chegirma 1-100 foiz oralig'ida bo'lishi kerak", 400);
  }
  if (rewardType === "gift" && (!giftDescription || giftDescription.length > 200)) {
    throw authError("Sovg'a tavsifini 1-200 belgi oralig'ida kiriting", 400);
  }
  return {
    code,
    rewardType,
    rewardValue: rewardType === "gift" ? null : rewardValue,
    giftDescription: rewardType === "gift" ? giftDescription : null,
    status,
  };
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

async function telegramApi(env, method, payload) {
  const multipart = payload instanceof FormData;
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    ...(multipart
      ? { body: payload }
      : {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.description || `Telegram ${method} so'rovi bajarilmadi`);
  }
  return result.result;
}

function normalizeChannelUsername(value) {
  const candidate = typeof value === "string" ? value.trim() : "";
  const match = candidate.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([A-Za-z0-9_]{5,32})\/?$/i) ||
    candidate.match(/^@?([A-Za-z0-9_]{5,32})$/);
  if (!match) {
    throw authError("Ochiq Telegram kanal havolasini yoki @username kiriting", 400);
  }
  return `@${match[1]}`;
}

async function inspectAdvertiserChannel(env, channelUsername) {
  try {
    const [chat, bot] = await Promise.all([
      telegramApi(env, "getChat", { chat_id: channelUsername }),
      telegramApi(env, "getMe", {}),
    ]);
    const membership = await telegramApi(env, "getChatMember", {
      chat_id: channelUsername,
      user_id: bot.id,
    });
    if (!["administrator", "creator"].includes(membership.status)) {
      throw authError(
        "Obunani tekshirish uchun botni reklama qilinadigan kanalga administrator qiling",
        400,
      );
    }
    return {
      title: chat.title || channelUsername,
      photoFileId: chat.photo?.big_file_id || null,
    };
  } catch (error) {
    if (error.status) throw error;
    console.error("Advertiser channel validation failed", error);
    throw authError(
      "Kanalni tekshirib bo'lmadi. Kanal ochiq ekanini va bot adminligini tekshiring",
      502,
    );
  }
}

export async function publishOrderMessage(env, order) {
  const channel = env.ORDER_CHANNEL_USERNAME || "@FollowBuyurtmalar";
  const text = [
    `📣 ${order.channel_title}`,
    order.channel_username,
    "",
    `👥 Jami buyurtma: ${order.total_subscribers} ta obuna`,
    `💰 Har bir obuna uchun: ${order.per_subscriber_upcoins} UPcoin`,
    "",
    "Kanalga obuna bo'ling, so'ng tekshirish tugmasini bosing.",
  ].join("\n");
  const replyMarkup = {
    inline_keyboard: [[
      {
        text: "🔔 Obuna bo'lish",
        url: `https://t.me/${order.channel_username.slice(1)}`,
      },
      {
        text: "✅ Tekshirish",
        callback_data: `verify_order:${order.public_id.slice(1)}`,
      },
    ]],
  };
  let method = "sendMessage";
  let payload = { chat_id: channel, text, reply_markup: replyMarkup };
  if (order.channel_photo_file_id) {
    const file = await telegramApi(env, "getFile", {
      file_id: order.channel_photo_file_id,
    });
    const image = await fetch(
      `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.file_path}`,
    );
    if (!image.ok) throw new Error(`Telegram file fetch failed (${image.status})`);
    const form = new FormData();
    form.set("chat_id", channel);
    form.set(
      "photo",
      await image.blob(),
      file.file_path.split("/").pop() || "channel-photo.jpg",
    );
    form.set("caption", text);
    form.set("reply_markup", JSON.stringify(replyMarkup));
    method = "sendPhoto";
    payload = form;
  }
  const message = await telegramApi(env, method, payload);
  return message.message_id;
}

async function removeOrderMessage(env, messageId) {
  if (!messageId) return;
  await telegramApi(env, "deleteMessage", {
    chat_id: env.ORDER_CHANNEL_USERNAME || "@FollowBuyurtmalar",
    message_id: messageId,
  });
}

async function verifyOrderSubscription(db, env, orderId, user) {
  if (await isUserBanned(db, user.id)) {
    throw authError("Foydalanuvchi bloklangan", 403);
  }
  const order = await db.prepare(`
    SELECT id, public_id, telegram_id, total_subscribers, completed_subscribers,
           per_subscriber_upcoins, status, channel_username, channel_message_id
    FROM orders WHERE id = ?
  `).bind(orderId).first();
  if (!order || !order.channel_username) throw authError("Buyurtma topilmadi", 404);
  if (!["pending", "processing"].includes(order.status) ||
      order.completed_subscribers >= order.total_subscribers) {
    throw authError("Bu buyurtma yakunlangan yoki bekor qilingan", 409);
  }
  if (order.telegram_id === user.id) {
    throw authError("O'z kanalingizdagi buyurtmani bajara olmaysiz", 403);
  }

  try {
    const missingChannels = await checkRequiredSubscriptions(db, user.id, env.BOT_TOKEN);
    if (missingChannels.length) {
      throw authError(
        `Avval majburiy kanallarga obuna bo'ling: ${missingChannels.join(", ")}`,
        403,
      );
    }
    if (!await isTelegramMember(order.channel_username, user.id, env.BOT_TOKEN)) {
      throw authError("Avval kanalga obuna bo'ling, keyin tekshiring", 409);
    }
  } catch (error) {
    if (error.status) throw error;
    console.error("Order channel membership check failed", error);
    throw authError(
      "Kanal obunasini tekshirib bo'lmadi. Botning kanal adminligini tekshiring",
      502,
    );
  }

  const now = new Date().toISOString();
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") ||
    user.username || String(user.id);
  const results = await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO order_subscribers
        (order_id, telegram_name, telegram_id, joined_at, verified_at)
      SELECT ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM orders
        WHERE id = ? AND status IN ('pending', 'processing')
          AND completed_subscribers < total_subscribers
      )
    `).bind(order.id, name, user.id, now, now, order.id),
    db.prepare(`
      UPDATE orders
      SET completed_subscribers = completed_subscribers + 1,
          status = CASE
            WHEN completed_subscribers + 1 >= total_subscribers THEN 'completed'
            ELSE 'processing'
          END,
          completed_at = CASE
            WHEN completed_subscribers + 1 >= total_subscribers THEN ?
            ELSE NULL
          END
      WHERE id = ? AND changes() = 1
        AND status IN ('pending', 'processing')
        AND completed_subscribers < total_subscribers
    `).bind(now, order.id),
    db.prepare(`
      UPDATE wallets SET balance = balance + ?, updated_at = ?
      WHERE telegram_id = ? AND changes() = 1
    `).bind(order.per_subscriber_upcoins, now, user.id),
    db.prepare(`
      INSERT INTO transactions (telegram_id, amount, type, reference)
      SELECT ?, ?, 'order_reward', ?
      WHERE changes() = 1
    `).bind(
      user.id,
      order.per_subscriber_upcoins,
      `order_reward:${order.id}:${user.id}`,
    ),
  ]);
  if (
    results[0].meta.changes !== 1 ||
    results[1].meta.changes !== 1 ||
    results[2].meta.changes !== 1 ||
    results[3].meta.changes !== 1
  ) {
    throw authError("Bu buyurtmada obunani avval tekshirgansiz yoki joy qolmagan", 409);
  }

  const updatedOrder = await db.prepare(`
    SELECT completed_subscribers, status
    FROM orders WHERE id = ?
  `).bind(order.id).first();
  const completed = updatedOrder.completed_subscribers;
  const isComplete = updatedOrder.status === "completed";
  if (isComplete && order.channel_message_id) {
    try {
      await removeOrderMessage(env, order.channel_message_id);
    } catch (error) {
      console.error("Completed order announcement could not be removed", error);
    }
  }
  await notifyRealtimeUsers(env, [order.telegram_id, user.id]);
  return {
    order_id: order.id,
    reward_upcoins: order.per_subscriber_upcoins,
    completed_subscribers: completed,
    total_subscribers: order.total_subscribers,
    completed: isComplete,
  };
}

async function checkRequiredSubscriptions(db, telegramId, botToken) {
  const channels = await db.prepare(`
    SELECT chat_username FROM subscription_channels
    WHERE subscription_type = 'required' ORDER BY id
  `).all();
  const memberships = await Promise.all(channels.results.map(async channel => ({
    channel: channel.chat_username,
    subscribed: await isTelegramMember(channel.chat_username, telegramId, botToken),
  })));
  const missing = memberships
    .filter(membership => !membership.subscribed)
    .map(membership => membership.channel);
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
  const referralCode = crypto.randomUUID().replace(/-/g, "").toUpperCase();
  const statements = [
    db.prepare(`
      INSERT INTO users (telegram_id, username, first_name, nickname, referral_code)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET
        username=COALESCE(excluded.username, users.username),
        first_name=COALESCE(excluded.first_name, users.first_name),
        nickname=COALESCE(users.nickname, excluded.nickname),
        referral_code=COALESCE(users.referral_code, excluded.referral_code)
    `).bind(
      user.id,
      user.username || null,
      user.first_name || null,
      user.first_name || null,
      referralCode,
    ),
    db.prepare(
      "INSERT OR IGNORE INTO wallets (telegram_id, balance) VALUES (?, 0)",
    ).bind(user.id),
    db.prepare(`
      UPDATE users SET id = COALESCE(id, rowid),
        last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE telegram_id = ?
    `).bind(user.id),
  ];
  const requestedCode = typeof user.referral_code === "string"
    ? user.referral_code.trim().toUpperCase()
    : "";
  if (/^[A-F0-9]{32}$/.test(requestedCode)) {
    statements.push(
      db.prepare(`
        INSERT OR IGNORE INTO wallets (telegram_id, balance)
        SELECT telegram_id, 0 FROM users
        WHERE referral_code = ? AND telegram_id != ? AND status = 'active'
      `).bind(requestedCode, user.id),
      db.prepare(`
        INSERT OR IGNORE INTO referrals (referrer_telegram_id, referred_telegram_id)
        SELECT referrer.telegram_id, ?
        FROM users AS referrer
        WHERE referrer.referral_code = ?
          AND referrer.telegram_id != ?
          AND referrer.status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM referrals
            WHERE referred_telegram_id = ?
          )
          AND NOT EXISTS (
            SELECT 1 FROM orders WHERE telegram_id = ?
          )
      `).bind(user.id, requestedCode, user.id, user.id, user.id),
    );
  }
  await db.batch(statements);
}

function randomReferralBonus() {
  const range = INVITEE_REWARD_MAX_UPCOINS - INVITEE_REWARD_MIN_UPCOINS + 1;
  const limit = Math.floor(0x100000000 / range) * range;
  let value;
  do {
    value = crypto.getRandomValues(new Uint32Array(1))[0];
  } while (value >= limit);
  return INVITEE_REWARD_MIN_UPCOINS + (value % range);
}

function referralRewardStatements(db, referredId, orderPublicId, inviteeReward, now) {
  const referrerReference = `referral:${orderPublicId}:referrer`;
  const inviteeReference = `referral:${orderPublicId}:invitee`;
  return [
    db.prepare(`
      UPDATE referrals
      SET status='rewarded', referrer_reward=?, invitee_reward=?, rewarded_at=?
      WHERE referred_telegram_id=? AND status='pending'
        AND EXISTS (
          SELECT 1 FROM orders WHERE public_id=? AND telegram_id=?
        )
    `).bind(
      REFERRER_REWARD_UPCOINS,
      inviteeReward,
      now,
      referredId,
      orderPublicId,
      referredId,
    ),
    db.prepare(`
      UPDATE wallets
      SET balance=balance+?, updated_at=?
      WHERE telegram_id=(
        SELECT referrer_telegram_id FROM referrals
        WHERE referred_telegram_id=? AND rewarded_at=?
      ) AND changes()=1
    `).bind(REFERRER_REWARD_UPCOINS, now, referredId, now),
    db.prepare(`
      INSERT INTO transactions (telegram_id, amount, type, reference)
      SELECT referrer_telegram_id, referrer_reward, 'referral_reward', ?
      FROM referrals
      WHERE referred_telegram_id=? AND rewarded_at=? AND changes()=1
    `).bind(referrerReference, referredId, now),
    db.prepare(`
      UPDATE wallets
      SET balance=balance+(
        SELECT invitee_reward FROM referrals WHERE referred_telegram_id=?
      ), updated_at=?
      WHERE telegram_id=?
        AND EXISTS (SELECT 1 FROM transactions WHERE reference=?)
    `).bind(referredId, now, referredId, referrerReference),
    db.prepare(`
      INSERT INTO transactions (telegram_id, amount, type, reference)
      SELECT ?, invitee_reward, 'referral_reward', ?
      FROM referrals
      WHERE referred_telegram_id=? AND changes()=1
    `).bind(referredId, inviteeReference, referredId),
  ];
}

async function createMarketplaceOrder(db, env, request, user, body, starsPayment = null) {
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
    throw authError("Obunachilar soni va UPcoin musbat butun son bo'lishi kerak", 400);
  }
  const channelUsername = normalizeChannelUsername(body.channel_username);
  if (starsPayment) {
    if (starsPayment.stars !== total) {
      throw authError("Stars to'lov summasi mos kelmadi", 409);
    }
  } else {
    const wallet = await db.prepare(
      "SELECT balance FROM wallets WHERE telegram_id = ?",
    ).bind(user.id).first();
    if (!wallet || wallet.balance < total) throw authError("UPcoin yetarli emas", 409);
  }

  const channel = await inspectAdvertiserChannel(env, channelUsername);
  const publicId = publicOrderId();
  const now = new Date().toISOString();
  const inviteeReward = randomReferralBonus();
  const order = {
    public_id: publicId,
    channel_username: channelUsername,
    channel_title: channel.title,
    total_subscribers: subscribers,
    per_subscriber_upcoins: perCoin,
    channel_photo_file_id: channel.photoFileId,
  };
  const messageId = await publishOrderMessage(env, order);
  try {
    const statements = [];
    if (!starsPayment) {
      statements.push(db.prepare(`
        UPDATE wallets SET balance = balance - ?, updated_at = ?
        WHERE telegram_id = ? AND balance >= ?
      `).bind(total, now, user.id, total));
    }
    const orderStatementIndex = statements.length;
    statements.push(db.prepare(`
        INSERT INTO orders
          (public_id, telegram_id, total_subscribers, per_subscriber_upcoins,
           total_upcoins, status, channel_username, channel_title,
           channel_photo_file_id, channel_message_id)
        SELECT ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?
        WHERE ${starsPayment
          ? `EXISTS (
              SELECT 1 FROM stars_order_payments
              WHERE invoice_payload = ? AND telegram_id = ?
                AND status = 'processing' AND telegram_charge_id = ? AND stars = ?
            )`
          : "changes() = 1"}
      `).bind(
      ...[
        publicId,
        user.id,
        subscribers,
        perCoin,
        total,
        channelUsername,
        channel.title,
        channel.photoFileId,
        messageId,
      ],
      ...(starsPayment
        ? [starsPayment.payload, user.id, starsPayment.charge_id, starsPayment.stars]
        : []),
    ));
    let paymentCompletionIndex = null;
    if (starsPayment) {
      paymentCompletionIndex = statements.length;
      statements.push(db.prepare(`
        UPDATE stars_order_payments
        SET status='completed', order_public_id=?, completed_at=?
        WHERE invoice_payload=? AND telegram_id=? AND status='processing'
          AND telegram_charge_id=?
          AND EXISTS (
            SELECT 1 FROM orders WHERE public_id=? AND telegram_id=?
          )
      `).bind(
        publicId,
        now,
        starsPayment.payload,
        user.id,
        starsPayment.charge_id,
        publicId,
        user.id,
      ));
    } else {
      statements.push(db.prepare(`
        INSERT INTO transactions (telegram_id, amount, type, reference)
        SELECT ?, ?, 'order_charge', ?
        WHERE EXISTS (
          SELECT 1 FROM orders WHERE public_id = ? AND telegram_id = ?
        )
      `).bind(user.id, -total, publicId, publicId, user.id));
    }
    const referralStartIndex = statements.length;
    statements.push(...referralRewardStatements(db, user.id, publicId, inviteeReward, now));
    statements.push(
      db.prepare("DELETE FROM order_drafts WHERE telegram_id = ?").bind(user.id),
    );

    const results = await db.batch(statements);
    if (
      (!starsPayment && results[0].meta.changes !== 1) ||
      results[orderStatementIndex].meta.changes !== 1 ||
      (starsPayment && results[paymentCompletionIndex].meta.changes !== 1)
    ) {
      throw authError("UPcoin yetarli emas", 409);
    }
    await notifyRealtimeUser(env, user.id);
    return {
      order_id: results[orderStatementIndex].meta.last_row_id,
      public_id: publicId,
      total_upcoins: total,
      stars: starsPayment?.stars,
      referral_rewards: results[referralStartIndex].meta.changes === 1
        ? {
          referrer_upcoins: REFERRER_REWARD_UPCOINS,
          invitee_upcoins: inviteeReward,
        }
        : null,
    };
  } catch (error) {
    try {
      await removeOrderMessage(env, messageId);
    } catch (cleanupError) {
      console.error("Unpublished order announcement could not be removed", cleanupError);
    }
    throw error;
  }
}

async function cancelMarketplaceOrder(db, env, orderId) {
  const order = await db.prepare(`
    SELECT telegram_id, status, channel_message_id
    FROM orders WHERE id = ?
  `).bind(orderId).first();
  if (!order) throw authError("Buyurtma topilmadi", 404);
  if (!["pending", "processing"].includes(order.status)) {
    throw authError("Yakunlangan yoki bekor qilingan buyurtmani o'zgartirib bo'lmaydi", 409);
  }

  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`
      UPDATE orders SET status = 'cancelled', completed_at = ?
      WHERE id = ? AND status IN ('pending', 'processing')
        AND EXISTS (
          SELECT 1 FROM wallets WHERE telegram_id = orders.telegram_id
        )
    `).bind(now, orderId),
    db.prepare(`
      UPDATE wallets
      SET balance = balance + (
        SELECT MAX(total_subscribers - completed_subscribers, 0) *
               per_subscriber_upcoins
        FROM orders WHERE id = ?
      ), updated_at = ?
      WHERE telegram_id = ? AND changes() = 1
        AND EXISTS (
          SELECT 1 FROM orders
          WHERE id = ? AND completed_subscribers < total_subscribers
        )
    `).bind(orderId, now, order.telegram_id, orderId),
    db.prepare(`
      INSERT INTO transactions (telegram_id, amount, type, reference)
      SELECT ?, (total_subscribers - completed_subscribers) *
                per_subscriber_upcoins, 'order_refund', ?
      FROM orders WHERE id = ? AND changes() = 1
    `).bind(order.telegram_id, `order_refund:${orderId}`, orderId),
  ]);
  if (results[0].meta.changes !== 1) {
    throw authError("Buyurtma allaqachon o'zgartirilgan", 409);
  }
  const refund = await db.prepare(`
    SELECT MAX(total_subscribers - completed_subscribers, 0) *
           per_subscriber_upcoins AS amount
    FROM orders WHERE id = ?
  `).bind(orderId).first();
  if (order.channel_message_id) {
    try {
      await removeOrderMessage(env, order.channel_message_id);
    } catch (error) {
      console.error("Cancelled order announcement could not be removed", error);
    }
  }
  await notifyRealtimeUser(env, order.telegram_id);
  return { refunded_upcoins: refund.amount || 0 };
}

async function updateMarketplaceOrderStatus(db, env, orderId, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw authError("Buyurtma ma'lumotlari noto'g'ri", 400);
  }
  if (!["pending", "processing", "completed", "cancelled"].includes(body.status)) {
    throw authError("Noto'g'ri buyurtma holati", 400);
  }
  const order = await db.prepare(`
    SELECT status, total_subscribers, completed_subscribers
    FROM orders WHERE id = ?
  `).bind(orderId).first();
  if (!order) throw authError("Buyurtma topilmadi", 404);
  if (body.completed !== undefined &&
      Number(body.completed) !== order.completed_subscribers) {
    throw authError("Tasdiqlangan obunachilar soni avtomatik hisoblanadi", 409);
  }
  if (body.status === "cancelled") {
    return { ok: true, ...(await cancelMarketplaceOrder(db, env, orderId)) };
  }
  if (body.status === "completed") {
    if (order.status === "completed") return { ok: true };
    throw authError("Buyurtma faqat barcha obunalar tasdiqlanganda yakunlanadi", 409);
  }
  if (!["pending", "processing"].includes(order.status)) {
    throw authError("Yakunlangan buyurtmani qayta ochib bo'lmaydi", 409);
  }
  const result = await db.prepare(`
    UPDATE orders SET status = ?, completed_at = NULL
    WHERE id = ? AND status IN ('pending', 'processing')
      AND completed_subscribers = ?
  `).bind(body.status, orderId, order.completed_subscribers).run();
  if (result.meta.changes !== 1) {
    throw authError("Buyurtma yangilandi, sahifani yangilang", 409);
  }
  await notifyRealtimeUser(env, order.telegram_id);
  return { ok: true };
}

async function isUserBanned(db, telegramId) {
  const user = await db.prepare(
    "SELECT status FROM users WHERE telegram_id = ?",
  ).bind(telegramId).first();
  return user?.status === "banned";
}

async function touchUser(db, telegramId) {
  await db.prepare(`
    UPDATE users SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE telegram_id = ? AND status = 'active'
  `).bind(telegramId).run();
}

async function readReferralStats(db, telegramId) {
  const [user, referrals, rewardsReceived] = await Promise.all([
    db.prepare(
      "SELECT referral_code FROM users WHERE telegram_id = ?",
    ).bind(telegramId).first(),
    db.prepare(`
      SELECT COUNT(*) AS invited_count,
             SUM(CASE WHEN status='rewarded' THEN 1 ELSE 0 END) AS rewarded_count,
             COALESCE(SUM(referrer_reward), 0) AS earned_upcoins
      FROM referrals WHERE referrer_telegram_id = ?
    `).bind(telegramId).first(),
    db.prepare(`
      SELECT COALESCE(SUM(invitee_reward), 0) AS received_upcoins
      FROM referrals WHERE referred_telegram_id = ? AND status='rewarded'
    `).bind(telegramId).first(),
  ]);
  return {
    referral_code: user?.referral_code || null,
    invited_count: referrals?.invited_count || 0,
    rewarded_count: referrals?.rewarded_count || 0,
    earned_upcoins: referrals?.earned_upcoins || 0,
    received_upcoins: rewardsReceived?.received_upcoins || 0,
  };
}

async function forwardTelegramWebhook(request, env) {
  const expectedSecret = env.TELEGRAM_WEBHOOK_SECRET || "";
  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!expectedSecret || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: "Unauthorized" }, 401);
  }
  if (!env.PYTHON_WEBHOOK_URL) {
    return json({ error: "Python webhook URL sozlanmagan" }, 503);
  }

  let target;
  try {
    target = new URL(env.PYTHON_WEBHOOK_URL);
  } catch {
    return json({ error: "Python webhook URL noto'g'ri" }, 503);
  }
  if (target.protocol !== "https:") {
    return json({ error: "Python webhook URL HTTPS bo'lishi kerak" }, 503);
  }

  const upstream = await fetch(target, {
    method: "POST",
    headers: {
      "Content-Type": request.headers.get("Content-Type") || "application/json",
      "X-Telegram-Bot-Api-Secret-Token": suppliedSecret,
    },
    body: await request.arrayBuffer(),
    redirect: "manual",
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const db = env.DB;

  if (path === "/webhook") {
    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }
    return forwardTelegramWebhook(request, env);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!db) return json({ error: "D1 database sozlanmagan" }, 503);

  if (path === "/" || path === "/health") {
    return json({ ok: true, backend: "cloudflare-d1" });
  }

  if (path === "/api/me/realtime-ticket" && request.method === "POST") {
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      if (!env.REALTIME) {
        return json({ error: "Realtime xizmati sozlanmagan" }, 503);
      }
      const ticket = crypto.randomUUID();
      const response = await env.REALTIME.get(
        env.REALTIME.idFromName(String(user.id)),
      ).fetch("https://realtime.internal/ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket, expires_at: Date.now() + 30_000 }),
      });
      if (!response.ok) {
        console.error("Could not issue Mini App realtime ticket", response.status);
        return json({ error: "Realtime ulanishga ruxsat berilmadi" }, 503);
      }
      return json({ ticket, telegram_id: user.id });
    } catch (error) {
      console.error("Mini App realtime ticket creation failed", error);
      return json({ error: "Realtime ulanishni yaratib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/me/realtime" && request.method === "GET") {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }
    const telegramId = Number(url.searchParams.get("telegram_id"));
    const ticket = url.searchParams.get("ticket") || "";
    if (!Number.isSafeInteger(telegramId) || telegramId < 1 || !ticket) {
      return json({ error: "Realtime ticket noto'g'ri" }, 401);
    }
    if (!env.REALTIME) {
      return json({ error: "Realtime xizmati sozlanmagan" }, 503);
    }
    return env.REALTIME.get(
      env.REALTIME.idFromName(String(telegramId)),
    ).fetch(request);
  }

  if (path === "/api/packages" && request.method === "GET") {
    const result = await db.prepare(
      "SELECT id, name, upcoins, stars, description FROM coin_packages WHERE active = 1",
    ).all();
    return json({ packages: result.results });
  }

  const orderPhotoMatch = path.match(/^\/api\/orders\/(\d+)\/photo$/);
  if (orderPhotoMatch && request.method === "GET") {
    const order = await db.prepare(`
      SELECT channel_photo_file_id FROM orders
      WHERE id = ? AND status IN ('pending', 'processing')
        AND completed_subscribers < total_subscribers
    `).bind(Number(orderPhotoMatch[1])).first();
    if (!order?.channel_photo_file_id) {
      return env.ASSETS.fetch(new Request(new URL("/order-placeholder.svg", request.url)));
    }
    try {
      const file = await telegramApi(env, "getFile", {
        file_id: order.channel_photo_file_id,
      });
      const image = await fetch(
        `https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.file_path}`,
      );
      if (!image.ok) throw new Error(`Telegram file fetch failed (${image.status})`);
      return new Response(image.body, {
        headers: {
          ...corsHeaders,
          "Content-Type": image.headers.get("Content-Type") || "image/jpeg",
          "Cache-Control": "public, max-age=3600",
        },
      });
    } catch (error) {
      console.error("Order channel photo could not be loaded", error);
      return env.ASSETS.fetch(new Request(new URL("/order-placeholder.svg", request.url)));
    }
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
      if (await isUserBanned(db, body.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      return json({ ok: true });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  const botActivityMatch = path.match(/^\/api\/users\/(\d+)\/activity$/);
  if (botActivityMatch && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(botActivityMatch[1]);
      if (!Number.isSafeInteger(telegramId) || telegramId < 1) {
        return json({ error: "Telegram ID noto'g'ri" }, 400);
      }
      const body = await request.json();
      await ensureUser(db, {
        id: telegramId,
        username: typeof body.username === "string" ? body.username : null,
        first_name: typeof body.first_name === "string" ? body.first_name : null,
      });
      const [user, channels] = await Promise.all([
        db.prepare(
          "SELECT status, language FROM users WHERE telegram_id = ?",
        ).bind(telegramId).first(),
        body.include_subscription_channels
          ? db.prepare(`
              SELECT chat_username, subscription_type
              FROM subscription_channels ORDER BY id
            `).all()
          : null,
      ]);
      return json({
        active: user?.status === "active",
        language: user?.language || null,
        ...(channels ? { subscription_channels: channels.results } : {}),
      });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 500);
    }
  }

  const botReferralsMatch = path.match(/^\/api\/users\/(\d+)\/referrals$/);
  if (botReferralsMatch && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(botReferralsMatch[1]);
      if (await isUserBanned(db, telegramId)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      await touchUser(db, telegramId);
      return json(await readReferralStats(db, telegramId));
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 500);
    }
  }

  const languageMatch = path.match(/^\/api\/users\/(\d+)\/language$/);
  if (languageMatch && request.method === "GET") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(languageMatch[1]);
      if (await isUserBanned(db, telegramId)) return json({ error: "Foydalanuvchi bloklangan" }, 403);
      await touchUser(db, telegramId);
      const row = await db.prepare(
        "SELECT language FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      return json({ language: row?.language || null });
    } catch (error) {
      return json({ error: error.message }, error.message === "Unauthorized" ? 401 : 400);
    }
  }

  if (languageMatch && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(languageMatch[1]);
      if (await isUserBanned(db, telegramId)) return json({ error: "Foydalanuvchi bloklangan" }, 403);
      const body = await request.json();
      if (!["uz", "rus", "eng"].includes(body.language)) {
        return json({ error: "Noto'g'ri til kodi" }, 400);
      }
      const result = await db.prepare(
        "UPDATE users SET language = ? WHERE telegram_id = ?",
      ).bind(body.language, telegramId).run();
      if (result.meta.changes !== 1) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      await touchUser(db, telegramId);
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
      if (await isUserBanned(db, telegramId)) return json({ error: "Foydalanuvchi bloklangan" }, 403);
      await touchUser(db, telegramId);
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
      if (await isUserBanned(db, telegramId)) return json({ error: "Foydalanuvchi bloklangan" }, 403);
      await touchUser(db, telegramId);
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

  const botOrderDraftMatch = path.match(/^\/api\/users\/(\d+)\/order-draft$/);
  if (botOrderDraftMatch) {
    try {
      requireApiSecret(request, env);
      const telegramId = Number(botOrderDraftMatch[1]);
      if (!Number.isSafeInteger(telegramId) || telegramId < 1) {
        return json({ error: "Telegram ID noto'g'ri" }, 400);
      }
      if (await isUserBanned(db, telegramId)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      if (request.method === "GET") {
        const draft = await db.prepare(
          "SELECT * FROM order_drafts WHERE telegram_id = ?",
        ).bind(telegramId).first();
        return json({ draft: draft || null });
      }
      if (request.method === "DELETE") {
        await db.prepare(
          "DELETE FROM order_drafts WHERE telegram_id = ?",
        ).bind(telegramId).run();
        return json({ ok: true });
      }
      if (request.method !== "PUT") {
        return json({ error: "Method not allowed" }, 405);
      }
      const body = await request.json();
      const steps = ["channel", "per_coin", "subscribers", "payment"];
      if (!body || !steps.includes(body.step)) {
        return json({ error: "Buyurtma bosqichi noto'g'ri" }, 400);
      }
      const channel = body.channel_username == null
        ? null
        : normalizeChannelUsername(body.channel_username);
      const perCoin = body.per_subscriber_upcoins == null
        ? null
        : Number(body.per_subscriber_upcoins);
      const subscribers = body.subscribers == null ? null : Number(body.subscribers);
      if (
        (perCoin !== null && (!Number.isSafeInteger(perCoin) || perCoin < 1)) ||
        (subscribers !== null &&
          (!Number.isSafeInteger(subscribers) || subscribers < 1)) ||
        (perCoin !== null && subscribers !== null &&
          !Number.isSafeInteger(perCoin * subscribers))
      ) {
        return json({ error: "Buyurtma sonlari noto'g'ri" }, 400);
      }
      await db.prepare(`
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
      `).bind(
        telegramId,
        body.step,
        channel,
        perCoin,
        subscribers,
        new Date().toISOString(),
      ).run();
      return json({ ok: true });
    } catch (error) {
      return json({
        error: error.message,
      }, error.status || (error.message === "Unauthorized" ? 401 : 400));
    }
  }

  if (path === "/api/me/balance" && request.method === "GET") {
    try {
      const user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      await ensureUser(db, user);
      if (await isUserBanned(db, user.id)) return json({ error: "Foydalanuvchi bloklangan" }, 403);
      const row = await db.prepare(
        "SELECT balance FROM wallets WHERE telegram_id = ?",
      ).bind(user.id).first();
      return json({ balance: row?.balance || 0 });
    } catch (error) {
      return json({ error: error.message }, error.status || 401);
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      const profile = await db.prepare(`
        SELECT users.id, users.telegram_id, users.username, users.first_name, users.language,
               users.status, users.registered_at, users.last_seen_at,
               COALESCE(wallets.balance, 0) AS balance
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

  if (path === "/api/me/referrals" && request.method === "GET") {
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      return json(await readReferralStats(db, user.id));
    } catch (error) {
      console.error("Referral stats query failed", error);
      return json({ error: "Referral ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/me/subscriptions" && request.method === "GET") {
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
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
      await ensureUser(db, user);
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      const result = await db.prepare(`
        SELECT id, public_id, total_subscribers, completed_subscribers,
               per_subscriber_upcoins, total_upcoins, status, channel_username,
               channel_title, created_at, completed_at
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

  if (path === "/api/me/marketplace" && request.method === "GET") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      await ensureUser(db, user);
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
    } catch (error) {
      return json({ error: error.message }, error.status || 401);
    }
    try {
      const result = await db.prepare(`
        SELECT id, public_id, total_subscribers, completed_subscribers,
               per_subscriber_upcoins, status, channel_username, channel_title,
               channel_photo_file_id,
               created_at
        FROM orders
        WHERE telegram_id != ?
          AND status IN ('pending', 'processing')
          AND channel_username IS NOT NULL
          AND channel_message_id IS NOT NULL
          AND completed_subscribers < total_subscribers
        ORDER BY created_at DESC
        LIMIT 100
      `).bind(user.id).all();
      return json({
        orders: result.results.map(order => ({
          ...order,
          remaining_subscribers: order.total_subscribers - order.completed_subscribers,
          percentage: Math.round(
            order.completed_subscribers * 100 / order.total_subscribers * 100,
          ) / 100,
          channel_photo_url: order.channel_photo_file_id
            ? `/api/orders/${order.id}/photo`
            : "/order-placeholder.svg",
          channel_url: `https://t.me/${order.channel_username.slice(1)}`,
        })),
      });
    } catch (error) {
      console.error("Marketplace order query failed", error);
      return json({ error: "Faol buyurtmalarni olib bo'lmadi" }, 500);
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
    await ensureUser(db, user);
    if (await isUserBanned(db, user.id)) {
      return json({ error: "Foydalanuvchi bloklangan" }, 403);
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
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "So'rov ma'lumotlari noto'g'ri" }, 400);
    }
    try {
      return json(await createMarketplaceOrder(db, env, request, user, body), 201);
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Mini App order creation failed", error);
      return json({ error: "Buyurtma yaratilmadi. Qayta urinib ko'ring." }, 500);
    }
  }

  const miniAppVerifyOrderMatch = path.match(/^\/api\/me\/orders\/(\d+)\/verify$/);
  if (miniAppVerifyOrderMatch && request.method === "POST") {
    let user;
    try {
      user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      await ensureUser(db, user);
    } catch (error) {
      return json({ error: error.message }, error.status || 401);
    }
    try {
      const result = await verifyOrderSubscription(
        db,
        env,
        Number(miniAppVerifyOrderMatch[1]),
        user,
      );
      return json(result);
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Mini App order verification failed", error);
      return json({ error: "Obunani tekshirib bo'lmadi" }, 500);
    }
  }

  const orderMatch = path.match(/^\/api\/me\/orders\/(\d+)$/);
  if (orderMatch && request.method === "GET") {
    try {
      const user = await verifyTelegramInitData(
        request.headers.get("X-Telegram-Init-Data") || "",
        env.BOT_TOKEN,
      );
      await ensureUser(db, user);
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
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
          per_subscriber_upcoins: order.per_subscriber_upcoins,
          channel_username: order.channel_username,
          channel_title: order.channel_title,
        },
        subscribers: subscribers.results,
      });
    } catch (error) {
      return json({ error: error.message }, error.status || 401);
    }
  }

  if (path === "/api/me/events" && request.method === "GET") {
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
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      const now = new Date().toISOString();
      const result = await db.prepare(`
        SELECT id, title, description, image_data, starts_at, ends_at, created_at
        FROM events
        WHERE status = 'active' AND (ends_at IS NULL OR ends_at >= ?)
        ORDER BY CASE WHEN starts_at IS NULL THEN 0 ELSE 1 END, starts_at, id DESC
      `).bind(now).all();
      return json({ events: result.results });
    } catch (error) {
      console.error("Event list query failed", error);
      return json({ error: "Tadbirlarni olib bo'lmadi" }, 500);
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
      await ensureUser(db, user);
      if (await isUserBanned(db, user.id)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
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
    await ensureUser(db, user);
    if (await isUserBanned(db, user.id)) {
      return json({ error: "Foydalanuvchi bloklangan" }, 403);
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
      const contestMemberships = await Promise.all(
        contestChannels.requiredChannels.map(async channel => ({
          channel,
          subscribed: await isTelegramMember(channel, user.id, env.BOT_TOKEN),
        })),
      );
      const missingChannels = contestMemberships
        .filter(membership => !membership.subscribed)
        .map(membership => membership.channel);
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
      if (error.status === 401 || error.status === 403) {
        return json({ error: error.message }, error.status);
      }
      console.error("Admin authorization failed", error);
      return json({ error: "Admin vakolatini aniqlab bo'lmadi" }, 500);
    }
    if (!access.administrator) return json({ error: "Administrator huquqi yo'q" }, 403);
    if (!requirePermission(access, "dashboard.view")) {
      return json({ error: "Dashboard ko'rish ruxsati yo'q" }, 403);
    }

    try {
      const [users, onlineUsers, orders, events, contests, stars, userChart, recentOrders] = await Promise.all([
        db.prepare("SELECT COUNT(*) AS total FROM users").first(),
        db.prepare(`
          SELECT COUNT(*) AS total FROM users
          WHERE status = 'active'
            AND last_seen_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes')
        `).first(),
        db.prepare("SELECT COUNT(*) AS total FROM orders").first(),
        db.prepare("SELECT COUNT(*) AS total FROM events").first(),
        db.prepare("SELECT COUNT(*) AS total FROM contests").first(),
        db.prepare(`
          SELECT COALESCE(SUM(stars), 0) AS total
          FROM payments WHERE status = 'completed' AND refunded = 0
        `).first(),
        db.prepare(`
          SELECT date(registered_at) AS day, COUNT(*) AS total
          FROM users
          WHERE registered_at >= date('now', '-29 days')
          GROUP BY date(registered_at)
          ORDER BY day
        `).all(),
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
          online_users: onlineUsers.total,
          orders: orders.total,
          events: events.total,
          contests: contests.total,
          stars: stars.total,
        },
        user_chart: userChart.results,
        orders: requirePermission(access, "orders.manage") ? recentOrders.results : [],
      });
    } catch (error) {
      console.error("Admin overview query failed", error);
      return json({ error: "Admin ma'lumotlarini olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/orders" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "orders.manage");
    if (authorization.response) return authorization.response;
    const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const status = url.searchParams.get("status") || "";
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    const like = `%${query}%`;
    try {
      const [total, result] = await Promise.all([
        db.prepare(`
          SELECT COUNT(*) AS total
          FROM orders
          JOIN users ON users.telegram_id = orders.telegram_id
          WHERE (? = '' OR orders.status = ?)
            AND (? = '' OR orders.public_id LIKE ? OR orders.channel_username LIKE ?
                 OR users.username LIKE ? OR users.first_name LIKE ?
                 OR CAST(orders.telegram_id AS TEXT) LIKE ?)
        `).bind(status, status, query, like, like, like, like, like).first(),
        db.prepare(`
          SELECT orders.id, orders.public_id, orders.telegram_id,
                 orders.total_subscribers, orders.completed_subscribers,
                 orders.per_subscriber_upcoins, orders.total_upcoins,
                 orders.status, orders.channel_username, orders.channel_title,
                 orders.created_at, orders.completed_at,
                 users.username, users.first_name
          FROM orders
          JOIN users ON users.telegram_id = orders.telegram_id
          WHERE (? = '' OR orders.status = ?)
            AND (? = '' OR orders.public_id LIKE ? OR orders.channel_username LIKE ?
                 OR users.username LIKE ? OR users.first_name LIKE ?
                 OR CAST(orders.telegram_id AS TEXT) LIKE ?)
          ORDER BY orders.id DESC
          LIMIT ? OFFSET ?
        `).bind(status, status, query, like, like, like, like, like, limit, offset).all(),
      ]);
      return json({ orders: result.results, total: total.total, limit, offset });
    } catch (error) {
      console.error("Admin order list failed", error);
      return json({ error: "Buyurtmalarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/payments" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "payments.refund");
    if (authorization.response) return authorization.response;
    const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    const like = `%${query}%`;
    try {
      const [total, result] = await Promise.all([
        db.prepare(`
          SELECT COUNT(*) AS total
          FROM payments
          JOIN users ON users.telegram_id = payments.telegram_id
          WHERE ? = '' OR payments.invoice_payload LIKE ?
             OR payments.telegram_charge_id LIKE ? OR users.username LIKE ?
             OR CAST(payments.telegram_id AS TEXT) LIKE ?
        `).bind(query, like, like, like, like).first(),
        db.prepare(`
          SELECT payments.id, payments.telegram_id, payments.invoice_payload,
                 payments.telegram_charge_id, payments.stars, payments.upcoins,
                 payments.status, payments.refunded, payments.created_at,
                 payments.completed_at, users.username, users.first_name
          FROM payments
          JOIN users ON users.telegram_id = payments.telegram_id
          WHERE ? = '' OR payments.invoice_payload LIKE ?
             OR payments.telegram_charge_id LIKE ? OR users.username LIKE ?
             OR CAST(payments.telegram_id AS TEXT) LIKE ?
          ORDER BY payments.id DESC
          LIMIT ? OFFSET ?
        `).bind(query, like, like, like, like, limit, offset).all(),
      ]);
      return json({ payments: result.results, total: total.total, limit, offset });
    } catch (error) {
      console.error("Admin payment list failed", error);
      return json({ error: "To'lovlarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/users" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "users.manage");
    if (authorization.response) return authorization.response;
    const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    const like = `%${query}%`;
    try {
      const [total, result] = await Promise.all([
        db.prepare(`
          SELECT COUNT(*) AS total FROM users
          WHERE ? = '' OR nickname LIKE ? OR first_name LIKE ? OR username LIKE ?
             OR CAST(telegram_id AS TEXT) LIKE ? OR CAST(id AS TEXT) LIKE ?
        `).bind(query, like, like, like, like, like).first(),
        db.prepare(`
          SELECT users.id, COALESCE(users.nickname, users.first_name) AS nickname, users.username,
                 users.telegram_id, COALESCE(administrators.role, 'user') AS role,
                 users.status, COALESCE(wallets.balance, 0) AS balance,
                 users.registered_at, users.last_seen_at
          FROM users
          LEFT JOIN administrators ON administrators.telegram_id = users.telegram_id
          LEFT JOIN wallets ON wallets.telegram_id = users.telegram_id
          WHERE ? = '' OR users.nickname LIKE ? OR users.first_name LIKE ? OR users.username LIKE ?
             OR CAST(users.telegram_id AS TEXT) LIKE ? OR CAST(users.id AS TEXT) LIKE ?
          ORDER BY users.id DESC
          LIMIT ? OFFSET ?
        `).bind(query, like, like, like, like, like, limit, offset).all(),
      ]);
      return json({ users: result.results, total: total.total, limit, offset });
    } catch (error) {
      console.error("Admin user list failed", error);
      return json({ error: "Foydalanuvchilarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/users" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "users.manage");
    if (authorization.response) return authorization.response;
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    const telegramId = Number(body.telegram_id);
    const nickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
    const rawUsername = typeof body.username === "string" ? body.username.trim() : "";
    const username = rawUsername.startsWith("@") ? rawUsername.slice(1) : rawUsername;
    if (!Number.isSafeInteger(telegramId) || telegramId < 1 ||
        !nickname || nickname.length > 64 ||
        (username && !/^[A-Za-z0-9_]{5,32}$/.test(username))) {
      return json({ error: "Telegram ID, nickname yoki username noto'g'ri" }, 400);
    }
    try {
      const existing = await db.prepare(
        "SELECT 1 FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (existing) return json({ error: "Bu Telegram ID allaqachon mavjud" }, 409);
      await db.batch([
        db.prepare(`
          INSERT INTO users (telegram_id, username, first_name, nickname)
          VALUES (?, ?, ?, ?)
        `).bind(telegramId, username || null, nickname, nickname),
        db.prepare(
          "INSERT INTO wallets (telegram_id, balance) VALUES (?, 0)",
        ).bind(telegramId),
        db.prepare(
          "UPDATE users SET id = rowid WHERE telegram_id = ?",
        ).bind(telegramId),
      ]);
      return json({ ok: true }, 201);
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu Telegram ID allaqachon mavjud" }, 409);
      }
      console.error("Admin user creation failed", error);
      return json({ error: "Foydalanuvchini qo'shib bo'lmadi" }, 500);
    }
  }

  const adminUserMatch = path.match(/^\/api\/admin\/me\/users\/(\d+)$/);
  if (adminUserMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(request, env, db, "users.manage");
    if (authorization.response) return authorization.response;
    const telegramId = Number(adminUserMatch[1]);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    const nickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
    const rawUsername = typeof body.username === "string" ? body.username.trim() : "";
    const username = rawUsername.startsWith("@") ? rawUsername.slice(1) : rawUsername;
    if (!nickname || nickname.length > 64 ||
        (username && !/^[A-Za-z0-9_]{5,32}$/.test(username)) ||
        !["active", "banned"].includes(body.status)) {
      return json({ error: "Nickname, username yoki user holati noto'g'ri" }, 400);
    }
    try {
      const administrator = await db.prepare(
        "SELECT role FROM administrators WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (administrator?.role === "super_admin" && body.status !== "active") {
        return json({ error: "Super adminni bloklash mumkin emas" }, 409);
      }
      const result = await db.prepare(`
        UPDATE users SET nickname = ?, username = ?, status = ?
        WHERE telegram_id = ?
      `).bind(nickname, username || null, body.status, telegramId).run();
      if (result.meta.changes !== 1) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin user update failed", error);
      return json({ error: "Foydalanuvchini yangilab bo'lmadi" }, 500);
    }
  }

  const adminCoinsMatch = path.match(/^\/api\/admin\/me\/users\/(\d+)\/upcoins$/);
  if (adminCoinsMatch && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "coins.manage");
    if (authorization.response) return authorization.response;
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov JSON formatida bo'lishi kerak" }, 400);
    }
    const amount = Number(body.amount);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000) {
      return json({ error: "UPcoin miqdori 1 va 1 milliard oralig'idagi butun son bo'lishi kerak" }, 400);
    }
    const telegramId = Number(adminCoinsMatch[1]);
    const reference = `admin_grant:${crypto.randomUUID()}`;
    try {
      const user = await db.prepare(
        "SELECT 1 FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (!user) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      const result = await db.batch([
        db.prepare(`
          UPDATE wallets SET balance = balance + ?, updated_at = ?
          WHERE telegram_id = ?
        `).bind(amount, new Date().toISOString(), telegramId),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          SELECT ?, ?, 'admin_grant', ?
          WHERE EXISTS (SELECT 1 FROM wallets WHERE telegram_id = ?)
        `).bind(telegramId, amount, reference, telegramId),
      ]);
      if (result[0].meta.changes !== 1) {
        return json({ error: "Foydalanuvchi balansi topilmadi" }, 404);
      }
      return json({ ok: true, amount });
    } catch (error) {
      console.error("Admin UPcoin transfer failed", error);
      return json({ error: "UPcoin yuborilmadi" }, 500);
    }
  }

  const miniAppCancelOrderMatch = path.match(/^\/api\/admin\/me\/orders\/(\d+)\/cancel$/);
  if (miniAppCancelOrderMatch && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "orders.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await cancelMarketplaceOrder(
        db,
        env,
        Number(miniAppCancelOrderMatch[1]),
      );
      return json({ ok: true, ...result });
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Admin order cancellation failed", error);
      return json({ error: "Buyurtmani bekor qilib bo'lmadi" }, 500);
    }
  }

  const miniAppRefundMatch = path.match(/^\/api\/admin\/me\/payments\/(.+)\/refund$/);
  if (miniAppRefundMatch && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "payments.refund");
    if (authorization.response) return authorization.response;
    try {
      const chargeId = decodeURIComponent(miniAppRefundMatch[1]);
      const payment = await db.prepare(`
        SELECT * FROM payments
        WHERE telegram_charge_id=? AND status='completed' AND refunded=0
      `).bind(chargeId).first();
      if (!payment) return json({ error: "To'lov topilmadi yoki qayta ishlangan" }, 404);
      const results = await db.batch([
        db.prepare(`
          UPDATE payments SET refunded=1, status='refunded'
          WHERE telegram_charge_id=? AND status='completed' AND refunded=0
            AND EXISTS (
              SELECT 1 FROM wallets
              WHERE telegram_id=payments.telegram_id AND balance>=?
            )
        `).bind(
          chargeId,
          payment.upcoins,
        ),
        db.prepare(`
          UPDATE wallets SET balance=balance-?, updated_at=?
          WHERE telegram_id=? AND balance>=? AND changes()=1
        `).bind(payment.upcoins, new Date().toISOString(), payment.telegram_id, payment.upcoins),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          SELECT ?, ?, 'refund', ? WHERE changes()=1
        `).bind(payment.telegram_id, -payment.upcoins, `refund:${chargeId}`),
      ]);
      if (
        results[0].meta.changes !== 1 ||
        results[1].meta.changes !== 1 ||
        results[2].meta.changes !== 1
      ) {
        return json({ error: "To'lov qaytarilmadi yoki oldin qaytarilgan" }, 409);
      }
      return json({ ok: true });
    } catch (error) {
      console.error("Admin payment refund failed", error);
      return json({ error: "To'lovni qaytarib bo'lmadi" }, 500);
    }
  }

  const miniAppProgressMatch = path.match(/^\/api\/admin\/me\/orders\/(\d+)\/progress$/);
  if (miniAppProgressMatch && request.method === "POST") {
    let access;
    try {
      access = await getMiniAppAdmin(request, env, db);
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        return json({ error: error.message }, error.status);
      }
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
    const orderId = Number(miniAppProgressMatch[1]);
    try {
      return json(await updateMarketplaceOrderStatus(db, env, orderId, body));
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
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

  if (path === "/api/admin/me/events" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "events.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare(`
        SELECT id, title, description, image_data, starts_at, ends_at, status, created_at, updated_at
        FROM events ORDER BY created_at DESC
      `).all();
      return json({ events: result.results });
    } catch (error) {
      console.error("Admin event list failed", error);
      return json({ error: "Tadbirlarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/events" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "events.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseEventInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    const id = crypto.randomUUID();
    try {
      await db.prepare(`
        INSERT INTO events (
          id, title, description, image_data, starts_at, ends_at, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        id,
        input.title,
        input.description,
        input.imageData ?? null,
        input.startsAt,
        input.endsAt,
        input.status,
        authorization.access.user.id,
      ).run();
      return json({ id }, 201);
    } catch (error) {
      console.error("Admin event creation failed", error);
      return json({ error: "Tadbirni yaratib bo'lmadi" }, 500);
    }
  }

  const adminEventMatch = path.match(/^\/api\/admin\/me\/events\/([0-9a-f-]{36})$/i);
  if (adminEventMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(request, env, db, "events.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parseEventInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    try {
      const imageUpdate = input.imageData === undefined ? "" : "image_data=?,";
      const updateValues = [
        input.title,
        input.description,
        input.startsAt,
        input.endsAt,
        input.status,
        ...(input.imageData === undefined ? [] : [input.imageData]),
        new Date().toISOString(),
        adminEventMatch[1],
      ];
      const result = await db.prepare(`
        UPDATE events
        SET title=?, description=?, starts_at=?, ends_at=?, status=?, ${imageUpdate} updated_at=?
        WHERE id=?
      `).bind(...updateValues).run();
      if (result.meta.changes !== 1) return json({ error: "Tadbir topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin event update failed", error);
      return json({ error: "Tadbirni yangilab bo'lmadi" }, 500);
    }
  }

  if (adminEventMatch && request.method === "DELETE") {
    const authorization = await requireMiniAppPermission(request, env, db, "events.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare("DELETE FROM events WHERE id = ?")
        .bind(adminEventMatch[1]).run();
      if (result.meta.changes !== 1) return json({ error: "Tadbir topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin event deletion failed", error);
      return json({ error: "Tadbirni o'chirib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/promocodes" && request.method === "GET") {
    const authorization = await requireMiniAppPermission(request, env, db, "promocodes.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare(`
        SELECT id, code, reward_type, reward_value, gift_description,
               status, created_at, updated_at
        FROM promo_codes ORDER BY created_at DESC
      `).all();
      return json({ promocodes: result.results });
    } catch (error) {
      console.error("Admin promocode list failed", error);
      return json({ error: "Promokodlarni olib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/admin/me/promocodes" && request.method === "POST") {
    const authorization = await requireMiniAppPermission(request, env, db, "promocodes.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parsePromoInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    const id = crypto.randomUUID();
    try {
      await db.prepare(`
        INSERT INTO promo_codes
          (id, code, reward_type, reward_value, gift_description, status, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        id,
        input.code,
        input.rewardType,
        input.rewardValue,
        input.giftDescription,
        input.status,
        authorization.access.user.id,
      ).run();
      return json({ id }, 201);
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu promokod allaqachon mavjud" }, 409);
      }
      console.error("Admin promocode creation failed", error);
      return json({ error: "Promokodni yaratib bo'lmadi" }, 500);
    }
  }

  const adminPromoMatch = path.match(/^\/api\/admin\/me\/promocodes\/([0-9a-f-]{36})$/i);
  if (adminPromoMatch && request.method === "PUT") {
    const authorization = await requireMiniAppPermission(request, env, db, "promocodes.manage");
    if (authorization.response) return authorization.response;
    let input;
    try {
      input = parsePromoInput(await request.json());
    } catch (error) {
      return json({ error: error.message }, error.status || 400);
    }
    try {
      const result = await db.prepare(`
        UPDATE promo_codes SET code=?, reward_type=?, reward_value=?,
          gift_description=?, status=?, updated_at=?
        WHERE id=?
      `).bind(
        input.code,
        input.rewardType,
        input.rewardValue,
        input.giftDescription,
        input.status,
        new Date().toISOString(),
        adminPromoMatch[1],
      ).run();
      if (result.meta.changes !== 1) return json({ error: "Promokod topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) {
        return json({ error: "Bu promokod allaqachon mavjud" }, 409);
      }
      console.error("Admin promocode update failed", error);
      return json({ error: "Promokodni yangilab bo'lmadi" }, 500);
    }
  }

  if (adminPromoMatch && request.method === "DELETE") {
    const authorization = await requireMiniAppPermission(request, env, db, "promocodes.manage");
    if (authorization.response) return authorization.response;
    try {
      const result = await db.prepare("DELETE FROM promo_codes WHERE id = ?")
        .bind(adminPromoMatch[1]).run();
      if (result.meta.changes !== 1) return json({ error: "Promokod topilmadi" }, 404);
      return json({ ok: true });
    } catch (error) {
      console.error("Admin promocode deletion failed", error);
      return json({ error: "Promokodni o'chirib bo'lmadi" }, 500);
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
                 users.username, COALESCE(users.nickname, users.first_name) AS first_name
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

  const botVerifyOrderMatch = path.match(/^\/api\/orders\/(\d+)\/verify$/);
  if (botVerifyOrderMatch && request.method === "POST") {
    try {
      requireApiSecret(request, env);
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov ma'lumotlari noto'g'ri" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "So'rov ma'lumotlari noto'g'ri" }, 400);
    }
    const telegramId = Number(body.telegram_id);
    if (!Number.isSafeInteger(telegramId) || telegramId < 1) {
      return json({ error: "Telegram ID noto'g'ri" }, 400);
    }
    try {
      const user = {
        id: telegramId,
        username: typeof body.username === "string" ? body.username : null,
        first_name: typeof body.first_name === "string" ? body.first_name : null,
        last_name: typeof body.last_name === "string" ? body.last_name : null,
      };
      await ensureUser(db, user);
      const order = await db.prepare(
        "SELECT id FROM orders WHERE public_id = ?",
      ).bind(`#${botVerifyOrderMatch[1]}`).first();
      if (!order) return json({ error: "Buyurtma topilmadi" }, 404);
      return json(await verifyOrderSubscription(db, env, order.id, user));
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Bot order creation failed", error);
      return json({ error: "Obunani tekshirib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/orders" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
    } catch (error) {
      return json({ error: error.message }, 401);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "So'rov ma'lumotlari noto'g'ri" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "So'rov ma'lumotlari noto'g'ri" }, 400);
    }
    const telegramId = Number(body.telegram_id);
    if (!Number.isSafeInteger(telegramId) || telegramId < 1) {
      return json({ error: "Telegram ID noto'g'ri" }, 400);
    }
    if (await isUserBanned(db, telegramId)) {
      return json({ error: "Foydalanuvchi bloklangan" }, 403);
    }
    try {
      const missingChannels = await checkRequiredSubscriptions(db, telegramId, env.BOT_TOKEN);
      if (missingChannels.length) {
        return json({
          error: `Davom etish uchun majburiy kanallarga obuna bo'ling: ${missingChannels.join(", ")}`,
        }, 403);
      }
    } catch (error) {
      console.error("Bot order subscription check failed", error);
      return json({ error: "Majburiy obunani tekshirib bo'lmadi" }, 502);
    }
    try {
      const user = await db.prepare(
        "SELECT telegram_id AS id, username, first_name FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (!user) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      return json(await createMarketplaceOrder(db, env, request, user, body), 201);
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Bot order creation failed", error);
      return json({ error: "Buyurtmani yaratib bo'lmadi" }, 500);
    }
  }

  if (path === "/api/orders/stars" && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      const telegramId = Number(body?.telegram_id);
      const subscribers = Number(body?.subscribers);
      const perCoin = Number(body?.per_subscriber_upcoins);
      const total = subscribers * perCoin;
      if (
        !Number.isSafeInteger(telegramId) || telegramId < 1 ||
        !Number.isSafeInteger(subscribers) || subscribers < 1 ||
        !Number.isSafeInteger(perCoin) || perCoin < 1 ||
        !Number.isSafeInteger(total)
      ) {
        return json({ error: "Buyurtma ma'lumotlari noto'g'ri" }, 400);
      }
      if (await isUserBanned(db, telegramId)) {
        return json({ error: "Foydalanuvchi bloklangan" }, 403);
      }
      const user = await db.prepare(
        "SELECT telegram_id AS id, username, first_name FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      if (!user) return json({ error: "Foydalanuvchi topilmadi" }, 404);
      const missingChannels = await checkRequiredSubscriptions(db, telegramId, env.BOT_TOKEN);
      if (missingChannels.length) {
        return json({
          error: `Davom etish uchun majburiy kanallarga obuna bo'ling: ${missingChannels.join(", ")}`,
        }, 403);
      }
      const channelUsername = normalizeChannelUsername(body.channel_username);
      await inspectAdvertiserChannel(env, channelUsername);
      const payload = `stars-order:${crypto.randomUUID()}`;
      await db.batch([
        db.prepare(`
          INSERT INTO stars_order_payments
            (invoice_payload, telegram_id, channel_username, subscribers,
             per_subscriber_upcoins, total_upcoins, stars)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(
          payload,
          telegramId,
          channelUsername,
          subscribers,
          perCoin,
          total,
          total,
        ),
      ]);
      return json({
        payload,
        title: "Buyurtma uchun to'lov",
        description: `${total} UPcoin buyurtma to'lovi`,
        stars: total,
        upcoins: total,
      }, 201);
    } catch (error) {
      if (error.status) return json({ error: error.message }, error.status);
      console.error("Stars order invoice creation failed", error);
      return json({ error: "Stars invoice'ini tayyorlab bo'lmadi" }, 500);
    }
  }

  const starsOrderPaymentMatch = path.match(/^\/api\/orders\/stars\/(validate|complete)$/);
  if (starsOrderPaymentMatch && request.method === "POST") {
    try {
      requireApiSecret(request, env);
      const body = await request.json();
      const telegramId = Number(body?.telegram_id);
      const stars = Number(body?.stars);
      if (
        !Number.isSafeInteger(telegramId) || telegramId < 1 ||
        !Number.isSafeInteger(stars) || stars < 1 ||
        body?.currency !== "XTR" ||
        typeof body.payload !== "string"
      ) {
        return json({ error: "Stars to'lov ma'lumotlari noto'g'ri" }, 400);
      }
      const payment = await db.prepare(
        "SELECT * FROM stars_order_payments WHERE invoice_payload = ?",
      ).bind(body.payload).first();
      if (
        !payment || payment.telegram_id !== telegramId ||
        payment.stars !== stars
      ) {
        return json({ error: "Stars buyurtma to'lovi topilmadi" }, 404);
      }

      if (starsOrderPaymentMatch[1] === "validate") {
        if (payment.status !== "pending") {
          return json({ error: "Stars invoice faol emas" }, 409);
        }
        if (await isUserBanned(db, telegramId)) {
          return json({ error: "Foydalanuvchi bloklangan" }, 403);
        }
        return json({ ok: true });
      }

      if (typeof body.charge_id !== "string" || !body.charge_id) {
        return json({ error: "Telegram charge ID noto'g'ri" }, 400);
      }
      if (payment.status === "completed") {
        if (payment.telegram_charge_id !== body.charge_id) {
          return json({ error: "Stars to'lovi qayta ishlangan" }, 409);
        }
        return json({
          ok: true,
          public_id: payment.order_public_id,
          total_upcoins: payment.total_upcoins,
          stars: payment.stars,
        });
      }
      if (payment.status !== "pending") {
        return json({ error: "Stars invoice faol emas" }, 409);
      }
      const existingCharge = await db.prepare(`
        SELECT 1 FROM payments WHERE telegram_charge_id = ?
        UNION
        SELECT 1 FROM stars_order_payments
        WHERE telegram_charge_id = ? AND invoice_payload != ?
        LIMIT 1
      `).bind(body.charge_id, body.charge_id, body.payload).first();
      if (existingCharge) {
        return json({ error: "Telegram to'lovi takrorlandi" }, 409);
      }
      const claim = await db.prepare(`
        UPDATE stars_order_payments
        SET status='processing', telegram_charge_id=?
        WHERE invoice_payload=? AND telegram_id=? AND stars=?
          AND status='pending' AND telegram_charge_id IS NULL
      `).bind(body.charge_id, body.payload, telegramId, stars).run();
      if (claim.meta.changes !== 1) {
        return json({ error: "Stars to'lovi allaqachon ishlanmoqda" }, 409);
      }

      const user = await db.prepare(
        "SELECT telegram_id AS id, username, first_name FROM users WHERE telegram_id = ?",
      ).bind(telegramId).first();
      try {
        const result = await createMarketplaceOrder(
          db,
          env,
          request,
          user,
          {
            subscribers: payment.subscribers,
            per_subscriber_upcoins: payment.per_subscriber_upcoins,
            channel_username: payment.channel_username,
          },
          {
            payload: payment.invoice_payload,
            charge_id: body.charge_id,
            stars: payment.stars,
          },
        );
        return json({ ok: true, ...result, stars: payment.stars }, 201);
      } catch (error) {
        const reset = await db.prepare(`
          UPDATE stars_order_payments
          SET status='pending', telegram_charge_id=NULL
          WHERE invoice_payload=? AND status='processing' AND telegram_charge_id=?
        `).bind(body.payload, body.charge_id).run();
        if (reset.meta.changes !== 1) {
          console.error("Paid Stars order could not be returned to pending state");
        }
        if (error.status) return json({ error: error.message }, error.status);
        console.error("Stars order could not be created after payment", error);
        return json({ error: "To'lov tasdiqlandi, lekin buyurtmani yaratib bo'lmadi" }, 500);
      }
    } catch (error) {
      return json({
        error: error.message,
      }, error.message === "Unauthorized" ? 401 : 400);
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
      await notifyRealtimeUser(env, payment.telegram_id);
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
      const orderId = Number(progressMatch[1]);
      return json(await updateMarketplaceOrderStatus(db, env, orderId, body));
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
      const results = await db.batch([
        db.prepare(`
          UPDATE payments SET refunded=1, status='refunded'
          WHERE telegram_charge_id=? AND status='completed' AND refunded=0
            AND EXISTS (
              SELECT 1 FROM wallets
              WHERE telegram_id=payments.telegram_id AND balance>=?
            )
        `).bind(chargeId, payment.upcoins),
        db.prepare(`
          UPDATE wallets SET balance=balance-?, updated_at=?
          WHERE telegram_id=? AND balance>=? AND changes()=1
        `).bind(payment.upcoins, new Date().toISOString(), payment.telegram_id, payment.upcoins),
        db.prepare(`
          INSERT INTO transactions (telegram_id, amount, type, reference)
          SELECT ?, ?, 'refund', ? WHERE changes()=1
        `).bind(payment.telegram_id, -payment.upcoins, `refund:${chargeId}`),
      ]);
      if (results.some(result => result.meta.changes !== 1)) {
        return json({ error: "To'lov qaytarilmadi yoki oldin qaytarilgan" }, 409);
      }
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
