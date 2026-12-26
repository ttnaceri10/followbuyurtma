import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_PREMIUM_PLANS,
  ensureDefaultPremiumPlans,
  randomPremiumDailyReward,
} from "../worker/src/index.js";

test("default Premium plans match their monthly prices, daily rewards, and discounts", () => {
  assert.deepEqual(DEFAULT_PREMIUM_PLANS.map(plan => [
    plan.name,
    plan.duration_days,
    plan.stars_price,
    plan.uzs_price,
    plan.usd_price_minor,
    plan.daily_upcoins_min,
    plan.daily_upcoins_max,
    plan.first_order_discount_percent,
  ]), [
    ["Standart", 30, 50, 13_000, 100, 1, 5, 30],
    ["Pro", 30, 100, 25_000, 200, 6, 10, 50],
    ["Prime", 30, 200, 45_000, 400, 20, 24, 60],
    ["Prime Plus", 30, 500, 85_000, 700, 45, 50, 80],
  ]);
});

test("default Premium plan seeding uses stable IDs and leaves existing plans intact", async () => {
  const batches = [];
  const ids = DEFAULT_PREMIUM_PLANS.map(plan => plan.id);
  const db = {
    prepare(query) {
      return {
        bind(...values) {
          return {
            query,
            values,
            all: async () => ({ results: query.includes("SELECT id") ? [] : undefined }),
          };
        },
      };
    },
    async batch(statements) {
      batches.push(statements);
    },
  };

  await ensureDefaultPremiumPlans(db, 12345);

  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 4);
  assert.ok(batches[0].every(statement => statement.query.includes("INSERT OR IGNORE")));
  assert.deepEqual(batches[0].map(statement => statement.values[0]), [
    ...ids,
  ]);
  assert.ok(batches[0].every(statement => statement.values.at(-1) === 12345));
});

test("default Premium plans are not rewritten after seeding", async () => {
  let batchCalled = false;
  const ids = DEFAULT_PREMIUM_PLANS.map(plan => plan.id);
  const db = {
    prepare() {
      return {
        bind() {
          return { all: async () => ({ results: ids.map(id => ({ id })) }) };
        },
      };
    },
    async batch() {
      batchCalled = true;
    },
  };

  await ensureDefaultPremiumPlans(db, 12345);
  assert.equal(batchCalled, false);
});

test("daily Premium bonus selection includes both ends of the configured range", () => {
  assert.equal(randomPremiumDailyReward(1, 5, () => 0), 1);
  assert.equal(randomPremiumDailyReward(1, 5, () => 0.999999), 5);
  assert.throws(() => randomPremiumDailyReward(6, 5), RangeError);
  assert.throws(() => randomPremiumDailyReward(0, 5, () => 1), RangeError);
});
