import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import worker, {
  ADMIN_AI_MODEL,
  ADMIN_AI_SYSTEM_PROMPT,
  normalizeAdminAiToolRequest,
  sanitizeAdminAiResult,
} from "../worker/src/index.js";

test("AI assistant uses the exact Cloudflare Gemma model ID", () => {
  assert.equal(ADMIN_AI_MODEL, "@cf/google/gemma-4-26b-a4b-it");
});

test("AI confirmation and super-admin shortcuts expose clear action labels", async () => {
  const app = await readFile(new URL("../miniapp/app.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../miniapp/styles.css", import.meta.url), "utf8");
  const bot = await readFile(new URL("../app/bot.py", import.meta.url), "utf8");
  assert.match(app, />Ruxsat</);
  assert.match(app, />Rad etish</);
  assert.match(app, /data-admin-section="ai"/);
  assert.match(app, /AI yordamchi/);
  assert.match(app, /admin-nav-group/);
  assert.match(css, /position:\s*sticky;\s*bottom:/);
  assert.match(bot, /UPcoin ishlash/);
  assert.match(app, /renderSettings/);
  assert.match(app, /renderSpinner/);
  assert.match(app, /spinner-reward-form/);
});

test("AI system prompt grants game and promocode creation instructions", () => {
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /POST \/api\/admin\/me\/games/);
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /POST \/api\/admin\/me\/promocodes/);
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /confirmation preview|tasdiqlash/i);
  assert.deepEqual(normalizeAdminAiToolRequest({
    method: "POST",
    path: "/api/admin/me/games",
    body: {
      title: "Test",
      question: "Savol",
      game_type: "true_false",
      choices: [
        { text: "To‘g‘ri", image_data: null },
        { text: "Noto‘g‘ri", image_data: null },
      ],
      correct_choice_index: 0,
      reward_upcoins: 5,
      status: "active",
    },
  }).method, "POST");
  assert.deepEqual(normalizeAdminAiToolRequest({
    method: "POST",
    path: "/api/admin/me/promocodes",
    body: {
      code: "SAVE10",
      reward_type: "discount",
      reward_value: 10,
      max_uses: 100,
      expires_at: "2027-01-01T00:00:00.000Z",
      status: "active",
    },
  }).method, "POST");
});

test("AI admin API tool accepts only relative admin routes and valid methods", () => {
  assert.deepEqual(normalizeAdminAiToolRequest({
    method: "get",
    path: "/api/admin/me/users?limit=10",
  }), {
    method: "GET",
    path: "/api/admin/me/users?limit=10",
    body: {},
  });
  assert.throws(() => normalizeAdminAiToolRequest({
    method: "POST",
    path: "https://evil.example/api/admin/me/users",
  }), /path is not allowed/);
  assert.throws(() => normalizeAdminAiToolRequest({
    method: "GET",
    path: "/api/admin/me/ai-chat",
  }), /path is not allowed/);
  assert.throws(() => normalizeAdminAiToolRequest({
    method: "GET",
    path: "/api/admin/me/users",
    body: { active: true },
  }), /cannot include a body/);
  assert.throws(() => normalizeAdminAiToolRequest({
    method: "POST",
    path: "/api/admin/me/subscriptions",
    body: { bot_token: "must-not-be-forwarded" },
  }), /Credentials cannot be sent/);
});

test("AI admin results redact credential fields and mask card numbers", () => {
  assert.deepEqual(sanitizeAdminAiResult({
    bot_token: "must-not-leak",
    card: "8600123412345678",
    nested: { api_key: "also-secret" },
  }), {
    bot_token: "[redacted]",
    card: "************5678",
    nested: { api_key: "[redacted]" },
  });
});

async function createTelegramInitData(botToken, user) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify(user),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const encoder = new TextEncoder();
  const hmac = async (keyBytes, value) => {
    const key = await crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  };
  const secret = await hmac(encoder.encode("WebAppData"), botToken);
  const hash = [...await hmac(secret, dataCheckString)]
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
  params.set("hash", hash);
  return params.toString();
}

function createAdminAiDb(role) {
  const writes = [];
  return {
    writes,
    async batch(statements) {
      writes.push(...statements.map(statement => statement.query));
      return [];
    },
    prepare(query) {
      let values = [];
      const statement = {
        query,
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          if (/SELECT role FROM administrators/.test(query)) {
            return role ? { role } : null;
          }
          return null;
        },
        async all() {
          if (/SELECT role, content FROM admin_ai_messages/.test(query)) {
            return { results: [] };
          }
          return { results: [] };
        },
        async run() {
          writes.push(query);
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
}

test("AI admin chat is denied to non-super-admins before invoking Workers AI", async () => {
  const botToken = "test-bot-token";
  const db = createAdminAiDb(null);
  let aiCalled = false;
  const initData = await createTelegramInitData(botToken, { id: 1234, first_name: "Test" });
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/ai-chat", {
      headers: { "X-Telegram-Init-Data": initData },
    }),
    { DB: db, BOT_TOKEN: botToken, AI: { run: async () => { aiCalled = true; } } },
  );

  assert.equal(response.status, 403);
  assert.equal(aiCalled, false);
});

test("AI admin writes are saved as pending previews without executing the API action", async () => {
  const botToken = "test-bot-token";
  const db = createAdminAiDb("super_admin");
  const initData = await createTelegramInitData(botToken, { id: 1234, first_name: "Test" });
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/ai-chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": initData,
      },
      body: JSON.stringify({ message: "Ushbu userga 10 UPcoin yubor" }),
    }),
    {
      DB: db,
      BOT_TOKEN: botToken,
      AI: {
        run: async () => ({
          choices: [{
            message: {
              tool_calls: [{
                id: "call-1",
                function: {
                  name: "admin_api_request",
                  arguments: JSON.stringify({
                    method: "POST",
                    path: "/api/admin/me/users/999/upcoins",
                    body: { amount: 10 },
                  }),
                },
              }],
            },
          }],
        }),
      },
    },
  );

  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.pending_action.method, "POST");
  assert.equal(result.pending_action.path, "/api/admin/me/users/999/upcoins");
  assert.ok(db.writes.some(query => /INSERT INTO admin_ai_pending_actions/.test(query)));
  assert.ok(!db.writes.some(query => /UPDATE wallets|INSERT INTO transactions/.test(query)));
});
