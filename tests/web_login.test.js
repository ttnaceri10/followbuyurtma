import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "web-login-test-token";

function createDatabase() {
  let challenge = null;
  return {
    prepare(query) {
      let bindings = [];
      return {
        bind(...values) {
          bindings = values;
          return this;
        },
        async first() {
          if (/FROM web_login_challenges WHERE id = \?/.test(query)) return challenge;
          if (/SELECT telegram_id AS id, first_name, username, status/.test(query)) {
            return { id: 12580, first_name: "Test", username: "test_user", status: "active" };
          }
          if (/SELECT status FROM users WHERE telegram_id = \?/.test(query)) {
            return { status: "active" };
          }
          if (/SELECT balance FROM wallets/.test(query)) return { balance: 42 };
          return null;
        },
        async run() {
          if (/INSERT INTO web_login_challenges/.test(query)) {
            challenge = {
              id: bindings[0],
              telegram_id: bindings[1],
              code_hash: bindings[2],
              expires_at: bindings[4],
              consumed_at: null,
              attempts: 0,
            };
            return { meta: { changes: 1 } };
          }
          if (/SET attempts = attempts \+ 1/.test(query) && challenge) {
            challenge.attempts += 1;
            if (challenge.attempts >= 5) challenge.consumed_at = bindings[0];
            return { meta: { changes: 1 } };
          }
          if (/SET consumed_at = \?/.test(query) && challenge) {
            challenge.consumed_at = bindings[0];
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
    async batch() {
      return [];
    },
  };
}

async function createTelegramWidgetPayload(user) {
  const payload = {
    id: user.id,
    first_name: user.first_name,
    username: user.username,
    auth_date: Math.floor(Date.now() / 1000),
  };
  const dataCheckString = Object.entries(payload)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHash("sha256").update(botToken).digest();
  payload.hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return payload;
}

test("Worker root serves the Mini App while health remains a JSON endpoint", async () => {
  const response = await worker.fetch(new Request("https://worker.example/"), {
    ASSETS: {
      async fetch(request) {
        return new Response(new URL(request.url).pathname);
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "/");

  const health = await worker.fetch(new Request("https://worker.example/health"), {});
  assert.deepEqual(await health.json(), { ok: true, backend: "cloudflare-d1" });
});

test("Telegram ID login sends a one-time code and returns an API-valid session", async () => {
  const DB = createDatabase();
  const originalFetch = globalThis.fetch;
  let sentCode = "";
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /api\.telegram\.org\/bot.*\/sendMessage$/);
    const body = JSON.parse(options.body);
    sentCode = body.text.match(/kodi: (\d{5})/)[1];
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const requestCode = await worker.fetch(
      new Request("https://worker.example/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
        body: JSON.stringify({ telegram_id: 12580 }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    const challenge = await requestCode.json();
    assert.equal(requestCode.status, 200);
    assert.equal(challenge.expires_in, 600);
    assert.equal(sentCode.length, 5);
    assert.equal(JSON.stringify(challenge).includes(sentCode), false);

    const verify = await worker.fetch(
      new Request("https://worker.example/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challenge.challenge_id, code: sentCode }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    const session = await verify.json();
    assert.equal(verify.status, 200);
    assert.ok(session.init_data);

    const balance = await worker.fetch(
      new Request("https://worker.example/api/me/balance", {
        headers: { "X-Telegram-Init-Data": session.init_data },
      }),
      { BOT_TOKEN: botToken, DB },
    );
    assert.equal(balance.status, 200);
    assert.deepEqual(await balance.json(), { balance: 42 });

    const replay = await worker.fetch(
      new Request("https://worker.example/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challenge.challenge_id, code: sentCode }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    assert.equal(replay.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram Login Widget requires a valid fresh Telegram signature", async () => {
  const DB = createDatabase();
  const user = { id: 12580, first_name: "Test", username: "test_user" };
  const payload = await createTelegramWidgetPayload(user);
  const valid = await worker.fetch(
    new Request("https://worker.example/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { BOT_TOKEN: botToken, DB },
  );
  assert.equal(valid.status, 200);
  assert.ok((await valid.json()).init_data);

  payload.hash = "0".repeat(64);
  const invalid = await worker.fetch(
    new Request("https://worker.example/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { BOT_TOKEN: botToken, DB },
  );
  assert.equal(invalid.status, 401);
});
