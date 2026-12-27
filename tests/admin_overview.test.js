import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "admin-overview-test-token";

async function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Admin" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}

test("admin overview returns dashboard data from two indexed queries", async () => {
  const queries = [];
  const DB = {
    async batch() {
      return [];
    },
    prepare(query) {
      const statement = {
        bind() {
          return statement;
        },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          if (/SELECT role FROM administrators/.test(query)) {
            return { role: "super_admin" };
          }
          if (/SELECT\s+\(SELECT COUNT\(\*\) FROM users\)/s.test(query)) {
            queries.push(query);
            return {
              users: 10,
              online_users: 2,
              orders: 3,
              events: 4,
              contests: 5,
              stars: 6,
            };
          }
          return null;
        },
        async all() {
              queries.push(query);
              return { results: [{ day: "2026-12-27", total: 1 }] };
        },
        async run() {
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/overview", {
      headers: { "X-Telegram-Init-Data": await createInitData(101) },
    }),
    { BOT_TOKEN: botToken, DB },
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result.totals, {
    users: 10,
    online_users: 2,
    orders: 3,
    events: 4,
    contests: 5,
    stars: 6,
  });
  assert.equal(result.user_chart.length, 1);
  assert.equal(queries.length, 2);
  assert.match(queries[1], /registered_at >= strftime/);
});
