import assert from "node:assert/strict";
import test from "node:test";

import {
  discountAmount,
  isValidPercentage,
  normalizeSpinnerWeight,
} from "../worker/src/index.js";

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
