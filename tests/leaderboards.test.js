import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "123456:TEST_TOKEN";

function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Test" }),
  });
  const checkString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(checkString).digest("hex"));
  return params.toString();
}

test("Mini App leaderboards return order and referral rankings", async () => {
  const DB = {
    prepare(query) {
      const all = async () => {
        if (/JOIN orders/.test(query)) {
          return { results: [{ nickname: "Buyurtmachi", score: 9 }] };
        }
        assert.match(query, /JOIN referrals/);
        return { results: [{ nickname: "Taklifchi", score: 4 }] };
      };
      return {
        all,
        bind() {
          return {
            async first() {
              return { status: "active" };
            },
            all,
            async run() {
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
    async batch() {
      return [];
    },
  };
  const response = await worker.fetch(
    new Request("https://worker.example/api/me/leaderboards", {
      headers: { "X-Telegram-Init-Data": createInitData(42) },
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    order_users: [{ nickname: "Buyurtmachi", score: 9 }],
    invited_users: [{ nickname: "Taklifchi", score: 4 }],
  });
});
