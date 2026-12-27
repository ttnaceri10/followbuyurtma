import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "transfer-test-bot-token";
const apiSecret = `fb_live_${"a".repeat(64)}`;

async function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Test" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}

function createTransferDb({
  senderBalance = 1000,
  recipientBalance = 25,
  recipientExists = true,
} = {}) {
  const state = {
    senderBalance,
    recipientBalance,
    transfer: null,
    transferWrites: 0,
    keyActive: true,
  };
  const db = {
    state,
    async batch() {
      return [];
    },
    prepare(query) {
      let values = [];
      const statement = {
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          if (/SELECT id, created_by[\s\S]*FROM partner_api_keys/.test(query)) {
            return state.keyActive ? { id: "personal-key", created_by: 101 } : null;
          }
          if (/SELECT id, recipient_telegram_id, upcoins/.test(query)) {
            return state.transfer;
          }
          if (/SELECT sender\.status AS sender_status/.test(query)) {
            return {
              sender_status: "active",
              sender_balance: state.senderBalance,
              recipient_status: recipientExists ? "active" : null,
              recipient_balance: recipientExists ? state.recipientBalance : null,
            };
          }
          if (/FROM wallets AS sender_wallet/.test(query)) {
            return {
              sender_balance: state.senderBalance,
              recipient_balance: state.recipientBalance,
            };
          }
          if (/SELECT 1 FROM partner_api_keys/.test(query)) {
            return state.keyActive ? { 1: 1 } : null;
          }
          return null;
        },
        async run() {
          if (/UPDATE partner_api_keys SET last_used_at/.test(query)) {
            return { meta: { changes: state.keyActive ? 1 : 0 } };
          }
          if (/INSERT INTO partner_transfers/.test(query)) {
            state.transferWrites += 1;
            if (state.transfer) return { meta: { changes: 0 } };
            const [keyId, reference, senderId, recipientId, upcoins] = values;
            assert.equal(keyId, "personal-key");
            assert.equal(senderId, 101);
            state.senderBalance -= upcoins;
            state.recipientBalance += upcoins;
            state.transfer = {
              id: 17,
              recipient_telegram_id: recipientId,
              upcoins,
              external_reference: reference,
            };
            return { meta: { changes: 1, last_row_id: 17 } };
          }
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  return db;
}

async function requestTransfer(db, body, secret = apiSecret) {
  return worker.fetch(
    new Request("https://worker.example/api/partner/upcoins/transfer", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify(body),
    }),
    {
      BOT_TOKEN: botToken,
      DB: db,
      REALTIME: {
        idFromName: value => value,
        get: () => ({ fetch: async () => new Response(null, { status: 200 }) }),
      },
    },
  );
}

test("user can create a transfer-only API key with a one-time secret", async () => {
  const writes = [];
  const DB = {
    async batch() {
      return [];
    },
    prepare(query) {
      let values = [];
      const statement = {
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          return null;
        },
        async run() {
          writes.push({ query, values });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  const response = await worker.fetch(
    new Request("https://worker.example/api/me/upcoin-api-keys", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": await createInitData(101),
      },
      body: JSON.stringify({ name: "My shop" }),
    }),
    { BOT_TOKEN: botToken, DB },
  );
  const result = await response.json();

  assert.equal(response.status, 201);
  assert.match(result.secret, /^fb_live_[a-f0-9]{64}$/);
  const insert = writes.find(write => /INSERT INTO partner_api_keys/.test(write.query));
  assert.ok(insert);
  assert.match(insert.query, /'transfer'/);
  assert.equal(insert.values[2].length, 64);
  assert.notEqual(insert.values[2], result.secret);
});

test("API transfer debits owner, credits recipient, and retry is idempotent", async () => {
  const db = createTransferDb();
  const body = { user_id: 202, upcoins: 500, reference: "order-2026-001" };

  const first = await requestTransfer(db, body);
  const firstResult = await first.json();
  assert.equal(first.status, 201);
  assert.equal(firstResult.sender_balance, 500);
  assert.equal(firstResult.recipient_balance, 525);
  assert.equal(firstResult.duplicate, false);

  const retry = await requestTransfer(db, body);
  const retryResult = await retry.json();
  assert.equal(retry.status, 200);
  assert.equal(retryResult.duplicate, true);
  assert.equal(retryResult.sender_balance, 500);
  assert.equal(retryResult.recipient_balance, 525);
  assert.equal(db.state.transferWrites, 1);
});

test("API transfer rejects an insufficient balance and a reused reference payload", async () => {
  const db = createTransferDb({ senderBalance: 10 });
  const insufficient = await requestTransfer(db, {
    user_id: 202,
    upcoins: 20,
    reference: "insufficient-order",
  });
  assert.equal(insufficient.status, 409);
  assert.equal(db.state.senderBalance, 10);
  assert.equal(db.state.recipientBalance, 25);
  assert.equal(db.state.transferWrites, 0);

  db.state.senderBalance = 1000;
  const original = { user_id: 202, upcoins: 30, reference: "same-order" };
  assert.equal((await requestTransfer(db, original)).status, 201);
  const changed = await requestTransfer(db, { ...original, upcoins: 31 });
  assert.equal(changed.status, 409);
  assert.equal(db.state.senderBalance, 970);
  assert.equal(db.state.recipientBalance, 55);
  assert.equal(db.state.transferWrites, 1);
});

test("transfer endpoint rejects wrong API key and self-transfers", async () => {
  const unauthenticated = await requestTransfer(
    createTransferDb(),
    { user_id: 202, upcoins: 5, reference: "order-1" },
    "fb_live_invalid",
  );
  assert.equal(unauthenticated.status, 401);

  const selfTransfer = await requestTransfer(
    createTransferDb(),
    { user_id: 101, upcoins: 5, reference: "order-self" },
  );
  assert.equal(selfTransfer.status, 400);
});

test("transfer endpoint rejects unknown recipients and transfer keys cannot mint UPcoin", async () => {
  const missingRecipient = await requestTransfer(
    createTransferDb({ recipientExists: false }),
    { user_id: 202, upcoins: 5, reference: "missing-user" },
  );
  assert.equal(missingRecipient.status, 404);

  const DB = {
    prepare(query) {
      return {
        bind() {
          return {
            async first() {
              if (/SELECT id FROM partner_api_keys/.test(query)) return null;
              throw new Error("Unexpected database query");
            },
          };
        },
      };
    },
  };
  const credit = await worker.fetch(
    new Request("https://worker.example/api/partner/upcoins/credit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiSecret}`,
      },
      body: JSON.stringify({ telegram_id: 202, upcoins: 5, reference: "mint-attempt" }),
    }),
    { DB },
  );
  assert.equal(credit.status, 401);
});
