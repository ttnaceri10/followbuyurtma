import assert from "node:assert/strict";
import test from "node:test";

import worker, { parsePromoInput } from "../worker/src/index.js";

test("promocode configuration stores a usage cap and expiry in UTC", () => {
  const promo = parsePromoInput({
    code: "LIMITED",
    reward_type: "upcoins",
    reward_value: 10,
    max_uses: 25,
    expires_at: "2027-01-01T00:00:00.000Z",
  });

  assert.equal(promo.maxUses, 25);
  assert.equal(promo.expiresAt, "2027-01-01T00:00:00.000Z");
  assert.throws(() => parsePromoInput({
    code: "BADLIMIT",
    reward_type: "upcoins",
    reward_value: 10,
    max_uses: 0,
  }), /foydalanish limiti/);
});

function createPaymentsDb(payment) {
  return {
    prepare(query) {
      return {
        bind(payload) {
          return {
            first: async () => {
              assert.match(query, /SELECT telegram_id, stars, status\s+FROM payments/);
              assert.equal(payload, payment.invoice_payload);
              return payment;
            },
          };
        },
      };
    },
  };
}

async function validatePayment(payment, body) {
  return worker.fetch(
    new Request("https://worker.example/api/payments/validate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Secret": "test-secret",
      },
      body: JSON.stringify(body),
    }),
    { API_SECRET: "test-secret", DB: createPaymentsDb(payment) },
  );
}

test("UPcoin Stars pre-checkout accepts the matching pending invoice", async () => {
  const payment = {
    invoice_payload: "upcoin-topup:invoice-1",
    telegram_id: 123,
    stars: 30,
    status: "pending",
  };
  const response = await validatePayment(payment, {
    telegram_id: 123,
    payload: payment.invoice_payload,
    stars: 30,
    currency: "XTR",
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { valid: true });
});

test("UPcoin Stars pre-checkout rejects mismatched user, amount, currency, or completed invoices", async () => {
  const payment = {
    invoice_payload: "upcoin-topup:invoice-2",
    telegram_id: 123,
    stars: 30,
    status: "pending",
  };
  for (const values of [
    { telegram_id: 456, stars: 30, currency: "XTR" },
    { telegram_id: 123, stars: 31, currency: "XTR" },
    { telegram_id: 123, stars: 30, currency: "USD" },
  ]) {
    const response = await validatePayment(payment, {
      ...values,
      payload: payment.invoice_payload,
    });
    assert.deepEqual(await response.json(), { valid: false });
  }

  const response = await validatePayment({ ...payment, status: "completed" }, {
    telegram_id: 123,
    payload: payment.invoice_payload,
    stars: 30,
    currency: "XTR",
  });
  assert.deepEqual(await response.json(), { valid: false });
});
