import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  discountAmount,
  isValidPercentage,
  normalizeSpinnerWeight,
  default as worker,
} from "../worker/src/index.js";

const botToken = "123456:TEST_TOKEN";
const promoCodeId = "9a7e4f2c-1b3d-4c5e-8f60-123456789abc";

function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Admin" }),
  });
  const checkString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(checkString).digest("hex"));
  return params.toString();
}

function createSpinnerDb(promoExists = true) {
  const inserts = [];
  return {
    inserts,
    prepare(query) {
      return {
        bind(...values) {
          return {
            async first() {
              if (/SELECT id, status FROM users/.test(query)) {
                return { id: 123456789, status: "active" };
              }
              if (/SELECT role FROM administrators/.test(query)) {
                return { role: "super_admin" };
              }
              if (/SELECT id FROM promo_codes/.test(query)) {
                return promoExists ? { id: promoCodeId } : null;
              }
              return null;
            },
            async run() {
              inserts.push({ query, values });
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
}

async function createPromoReward(promoCodeReference, promoExists = true) {
  const DB = createSpinnerDb(promoExists);
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/spinners/rewards", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": createInitData(42),
      },
      body: JSON.stringify({
        label: "Promo mukofot",
        reward_type: "promo",
        promo_code_id: promoCodeReference,
        promo_mode: "multi",
        weight: 10,
      }),
    }),
    { BOT_TOKEN: botToken, DB },
  );
  return { response, DB };
}

test("spinner weights accept fractional values and store hundredth units", () => {
  assert.equal(normalizeSpinnerWeight(0.5), 50);
  assert.equal(normalizeSpinnerWeight(1.25), 125);
  assert.equal(normalizeSpinnerWeight(10), 1000);
});

test("spinner weights reject values outside the supported range or precision", () => {
  for (const weight of [0, -0.5, 100000.01, 0.001, Number.NaN]) {
    assert.throws(() => normalizeSpinnerWeight(weight), /Spinner og'irligi/);
  }
});

test("percentage validation and discounts accept hundredth-percent precision", () => {
  assert.equal(isValidPercentage(0.5, 0.01, 100), true);
  assert.equal(isValidPercentage(0.005, 0.01, 100), false);
  assert.equal(discountAmount(1000, 0.5), 5);
  assert.equal(discountAmount(1000, 12.5), 125);
});

test("spinner promo rewards accept a promo code and store its internal ID", async () => {
  const { response, DB } = await createPromoReward("yougot300upcoinpack");

  assert.equal(response.status, 201);
  assert.equal(DB.inserts.length, 1);
  assert.equal(DB.inserts[0].values[4], promoCodeId);
});

test("spinner promo rewards report when the supplied code is unavailable", async () => {
  const { response, DB } = await createPromoReward("YOU-GOT-300", false);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Faol promokod topilmadi" });
  assert.equal(DB.inserts.length, 0);
});
