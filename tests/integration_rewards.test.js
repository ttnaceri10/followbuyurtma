import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeWebsiteRegistrationApiUrl,
  verifyPartnerBotSignature,
  default as worker,
} from "../worker/src/index.js";

test("website registration API URLs must use public HTTPS domains", () => {
  assert.equal(
    normalizeWebsiteRegistrationApiUrl("https://example.com/api/registered"),
    "https://example.com/api/registered",
  );
  for (const url of [
    "http://example.com/api/registered",
    "https://localhost/api/registered",
    "https://service.internal/api/registered",
    "https://127.0.0.1/api/registered",
    "https://user:pass@example.com/api/registered",
    "https://example.com:8443/api/registered",
  ]) {
    assert.throws(() => normalizeWebsiteRegistrationApiUrl(url), TypeError);
  }
});

test("partner bot callbacks require a fresh HMAC signature over the exact request body", async () => {
  const secret = "test-only-shared-secret";
  const timestamp = "1798300800";
  const nowMs = Number(timestamp) * 1000;
  const body = JSON.stringify({ event: "registered", telegram_id: 12345 });
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  ));
  const signature = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");

  assert.equal(await verifyPartnerBotSignature(body, timestamp, signature, secret, nowMs), true);
  assert.equal(await verifyPartnerBotSignature(`${body} `, timestamp, signature, secret, nowMs), false);
  assert.equal(await verifyPartnerBotSignature(body, timestamp, signature, secret, nowMs + 301_000), false);
  assert.equal(await verifyPartnerBotSignature(body, timestamp, signature, "", nowMs), false);
});

test("partner bot callbacks credit the campaign-funded reward only once per user", async () => {
  const secret = "callback-test-secret";
  const telegramId = 987654321;
  const campaignId = "6a2af5f3-c74c-4c64-98a8-88e461e50411";
  let claimed = false;
  const db = {
    prepare(query) {
      return {
        bind(...values) {
          return {
            query,
            values,
            all: async () => ({ results: [] }),
            first: async () => {
              if (query.includes("FROM registration_campaigns")) {
                return {
                  id: campaignId,
                  owner_telegram_id: 1,
                  integration: "partner_bot",
                  reward_upcoins: 7,
                  target_registrations: 5,
                  completed_registrations: Number(claimed),
                  remaining_upcoins: claimed ? 28 : 35,
                  status: "active",
                };
              }
              if (query.includes("FROM registration_campaign_claims")) {
                return claimed ? { telegram_id: telegramId } : null;
              }
              return null;
            },
          };
        },
      };
    },
    async batch(statements) {
      if (statements.some(statement => statement.query.includes("INSERT INTO users"))) {
        return statements.map(() => ({ meta: { changes: 1 } }));
      }
      if (claimed) {
        return statements.map(() => ({ meta: { changes: 0 } }));
      }
      claimed = true;
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const env = {
    DB: db,
    PARTNER_BOT_WEBHOOK_SECRET: secret,
    REALTIME: {
      idFromName: value => value,
      get: () => ({ fetch: async () => new Response(null, { status: 200 }) }),
    },
  };

  async function sendCallback() {
    const body = JSON.stringify({
      event: "registered",
      telegram_id: telegramId,
      campaign_id: campaignId,
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = new Uint8Array(await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${timestamp}.${body}`),
    ));
    const signature = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
    return worker.fetch(new Request(
      "https://worker.example/api/integrations/partner-bot/registered",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Partner-Timestamp": timestamp,
          "X-Partner-Signature": signature,
        },
        body,
      },
    ), env);
  }

  const first = await sendCallback();
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), {
    ok: true,
    credited: true,
    already_claimed: false,
    amount: 7,
  });

  const repeated = await sendCallback();
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), {
    ok: true,
    credited: false,
    already_claimed: true,
    amount: 0,
  });
});
