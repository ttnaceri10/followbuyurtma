import assert from "node:assert/strict";
import test from "node:test";

import { formatCardNumber } from "../miniapp/card_number.js";

test("card numbers are grouped in fours and capped at 19 digits", () => {
  assert.equal(formatCardNumber("8600 1234 5678 9012 345"), "8600 1234 5678 9012 345");
  assert.equal(formatCardNumber("860012345678901234567890"), "8600 1234 5678 9012 345");
  assert.equal(formatCardNumber("8600-abcd-1234"), "8600 1234");
});
