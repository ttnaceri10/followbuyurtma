import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "123456:TEST_TOKEN";

function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Premium" }),
  });
  const checkString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(checkString).digest("hex"));
  return params.toString();
}

test("active Premium membership bypasses required global channels", async () => {
  let subscriptionChannelQueries = 0;
  const DB = {
    prepare(query) {
      return {
        bind() {
          return {
            async first() {
              if (/SELECT status FROM users/.test(query)) return { status: "active" };
              if (/SELECT EXISTS[\s\S]*premium_memberships/.test(query)) {
                return { active: 1 };
              }
              if (/SELECT id, status FROM users/.test(query)) {
                return { id: 100000042, status: "active" };
              }
              return null;
            },
            async run() {
              return { meta: { changes: 0 } };
            },
          };
        },
        async all() {
          if (/FROM subscription_channels/.test(query)) subscriptionChannelQueries += 1;
          return { results: [] };
        },
      };
    },
    async batch() {
      return [];
    },
  };
  const response = await worker.fetch(
    new Request("https://worker.example/api/me/subscriptions/check", {
      method: "POST",
      headers: {
        "X-Telegram-Init-Data": createInitData(42),
        "Content-Type": "application/json",
      },
      body: "{}",
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    subscribed: true,
    missing_channels: [],
  });
  assert.equal(subscriptionChannelQueries, 0);
});
