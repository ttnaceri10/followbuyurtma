import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import worker from "../worker/src/index.js";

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

function createAdminDb() {
  const writes = [];
  return {
    writes,
    async batch() {
      return [];
    },
    prepare(query) {
      let values = [];
      const statement = {
        get values() {
          return values;
        },
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          if (/SELECT role FROM administrators/.test(query)) return { role: "super_admin" };
          return null;
        },
        async all() {
          return { results: [] };
        },
        async run() {
          writes.push({ query, values });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
}

test("admin-created partner API keys store only a hash and reveal the secret once", async () => {
  const botToken = "test-bot-token";
  const initData = await createTelegramInitData(botToken, { id: 1234, first_name: "Admin" });
  const db = createAdminDb();
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/partner-api-keys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": initData,
      },
      body: JSON.stringify({ name: "Topit.store" }),
    }),
    { DB: db, BOT_TOKEN: botToken },
  );

  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.key.name, "Topit.store");
  assert.match(result.secret, /^fb_live_[a-f0-9]{64}$/);
  const inserted = db.writes.find(write => /INSERT INTO partner_api_keys/.test(write.query));
  assert.ok(inserted);
  assert.notEqual(inserted.values[2], result.secret);
  assert.equal(inserted.values[2].length, 64);
});

test("partner top-up is applied once for the same payment reference", async () => {
  const state = { balance: 40, topup: null, batchCalls: 0 };
  const db = {
    prepare(query) {
      let values = [];
      const statement = {
        get values() {
          return values;
        },
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          if (/SELECT id FROM partner_api_keys/.test(query)) return { id: "partner-key" };
          if (/SELECT telegram_id, upcoins FROM partner_topups/.test(query)) return state.topup;
          if (/SELECT users.status, wallets.balance/.test(query)) {
            return { status: "active", balance: state.balance };
          }
          if (/SELECT balance FROM wallets/.test(query)) return { balance: state.balance };
          return null;
        },
        async run() {
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch(statements) {
      state.batchCalls += 1;
      state.topup = {
        telegram_id: statements[0].values[2],
        upcoins: statements[0].values[3],
      };
      state.balance += statements[1].values[0];
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const request = (upcoins = 100) => worker.fetch(
    new Request("https://worker.example/api/partner/upcoins/credit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer fb_live_${"a".repeat(64)}`,
      },
      body: JSON.stringify({
        telegram_id: 456,
        upcoins,
        reference: "topit-payment-123",
      }),
    }),
    {
      DB: db,
      REALTIME: {
        idFromName: value => value,
        get: () => ({ fetch: async () => new Response(null, { status: 200 }) }),
      },
    },
  );

  const first = await request();
  const firstResult = await first.json();
  assert.equal(first.status, 201);
  assert.equal(firstResult.balance, 140);
  assert.equal(firstResult.duplicate, false);

  const repeated = await request();
  const repeatedResult = await repeated.json();
  assert.equal(repeated.status, 200);
  assert.equal(repeatedResult.balance, 140);
  assert.equal(repeatedResult.duplicate, true);
  assert.equal(state.batchCalls, 1);

  const reusedReference = await request(101);
  assert.equal(reusedReference.status, 409);
  assert.equal(state.balance, 140);
  assert.equal(state.batchCalls, 1);
});

test("UPcoin payment requests can be approved or rejected from the admin panel", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"ok":true,"result":{}}', {
    headers: { "Content-Type": "application/json" },
  });
  try {
    const botToken = "test-bot-token";
    const initData = await createTelegramInitData(botToken, { id: 1234, first_name: "Admin" });
    for (const decision of ["approve", "reject"]) {
      const db = createAdminDb();
      db.prepare = query => {
        const base = createAdminDb().prepare(query);
        const originalFirst = base.first;
        base.first = async () => {
          if (/SELECT telegram_id, currency, upcoins FROM upcoin_payment_requests/.test(query)) {
            return { telegram_id: 456, currency: "UZS", upcoins: 100 };
          }
          if (/SELECT telegram_id FROM upcoin_payment_requests/.test(query)) {
            return { telegram_id: 456 };
          }
          return originalFirst();
        };
        return base;
      };
      db.batch = async statements => statements.map(() => ({ meta: { changes: 1 } }));
      const response = await worker.fetch(
        new Request("https://worker.example/api/admin/me/upcoin-requests/00000000-0000-4000-8000-000000000001", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Telegram-Init-Data": initData,
          },
          body: JSON.stringify({ decision }),
        }),
        {
          DB: db,
          BOT_TOKEN: botToken,
          REALTIME: {
            idFromName: value => value,
            get: () => ({ fetch: async () => new Response(null, { status: 200 }) }),
          },
        },
      );
      assert.equal(response.status, 200, `${decision} should succeed`);
      assert.equal((await response.json()).ok, true);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Mini App Stars order invoices use the selected order and discount", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const method = String(url).split("/").pop();
    const body = JSON.parse(options.body);
    if (method === "getChat") {
      return new Response(JSON.stringify({
        ok: true,
        result: { title: "Channel", type: "channel" },
      }));
    }
    if (method === "getMe") {
      return new Response(JSON.stringify({ ok: true, result: { id: 999 } }));
    }
    if (method === "getChatMember") {
      assert.equal(body.user_id, 999);
      return new Response(JSON.stringify({ ok: true, result: { status: "administrator" } }));
    }
    if (method === "createInvoiceLink") {
      assert.equal(body.currency, "XTR");
      assert.equal(body.prices[0].amount, 6);
      return new Response(JSON.stringify({ ok: true, result: "https://t.me/invoice" }));
    }
    throw new Error(`Unexpected Telegram API method ${method}`);
  };
  const botToken = "test-bot-token";
  const initData = await createTelegramInitData(botToken, { id: 456, first_name: "Buyer" });
  const db = {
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
          if (/discount_campaigns|promo_redemptions|premium_memberships/.test(query)) {
            return null;
          }
          return null;
        },
        async all() {
          return { results: [] };
        },
        async run() {
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.example/api/me/orders/stars", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Init-Data": initData,
        },
        body: JSON.stringify({
          channel_username: "@example_channel",
          subscribers: 2,
          per_subscriber_upcoins: 3,
        }),
      }),
      { DB: db, BOT_TOKEN: botToken },
    );
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      invoice_url: "https://t.me/invoice",
      stars: 6,
      upcoins: 6,
      discount_upcoins: 0,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("order form offers UPcoin by default and Stars as an alternate payment method", async () => {
  const app = await readFile(new URL("../miniapp/app.js", import.meta.url), "utf8");
  assert.match(app, /<option value="upcoin" selected>UPcoin<\/option>/);
  assert.match(app, /<option value="stars">Telegram Stars<\/option>/);
  assert.match(app, /api\("\/api\/me\/orders\/stars"/);
  assert.match(app, /data-rotate-partner-key/);
  assert.match(app, /data-revoke-partner-key/);
});

test("partner top-up endpoint rejects requests without an API key", async () => {
  const response = await worker.fetch(
    new Request("https://worker.example/api/partner/upcoins/credit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ telegram_id: 456, upcoins: 100, reference: "payment-1" }),
    }),
    { DB: { prepare() { throw new Error("Database should not be queried"); } } },
  );
  assert.equal(response.status, 401);
});
