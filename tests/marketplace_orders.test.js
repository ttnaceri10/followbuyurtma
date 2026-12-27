import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import { permissionForRequest, default as worker } from "../worker/src/index.js";

const botToken = "123456:TEST_TOKEN";
const telegramId = 42;

function createInitData() {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: telegramId, first_name: "Test" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}

test("marketplace separates verified subscriptions from available orders", async () => {
  const queries = [];
  const DB = {
    prepare(query) {
      return {
        bind(...values) {
          return {
            async first() {
              return { status: "active" };
            },
            async all() {
              queries.push({ query, values });
              if (query.includes("FROM orders")) {
                return {
                  results: [{
                    id: 8,
                    public_id: "#available",
                    total_subscribers: 10,
                    completed_subscribers: 2,
                    per_subscriber_upcoins: 3,
                    channel_username: "@available",
                    channel_title: "Available",
                  }],
                };
              }
              return {
                results: [{
                  id: 9,
                  public_id: "#verified",
                  channel_username: "@verified",
                  channel_title: "Verified",
                  reward_upcoins: 3,
                  verified_at: "2026-01-01T00:00:00Z",
                  currently_subscribed: 1,
                }],
              };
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
    new Request("https://worker.example/api/me/marketplace", {
      headers: { "X-Telegram-Init-Data": createInitData() },
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.orders.map(order => order.public_id), ["#available"]);
  assert.deepEqual(payload.subscribed_orders.map(order => order.public_id), ["#verified"]);
  assert.equal(payload.subscribed_orders[0].currently_subscribed, true);

  const availableQuery = queries.find(({ query }) => query.includes("FROM orders"));
  assert.match(availableQuery.query, /NOT EXISTS/);
  assert.match(availableQuery.query, /verified_at IS NOT NULL/);
  assert.deepEqual(availableQuery.values, [telegramId, telegramId]);
});

test("admin route methods map to granular resource permissions", () => {
  assert.equal(
    permissionForRequest("orders.manage", "/api/admin/me/orders/4", "GET"),
    "orders.view",
  );
  assert.equal(
    permissionForRequest("orders.manage", "/api/admin/me/orders", "POST"),
    "orders.create",
  );
  assert.equal(
    permissionForRequest("orders.manage", "/api/admin/me/orders/4", "DELETE"),
    "orders.delete",
  );
  assert.equal(
    permissionForRequest("payments.refund", "/api/admin/me/upcoin-requests/4/decision", "POST"),
    "payments.approve",
  );
});
