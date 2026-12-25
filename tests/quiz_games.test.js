import assert from "node:assert/strict";
import test from "node:test";

import { parseQuizInput } from "../worker/src/index.js";

test("true/false games use fixed answer choices", () => {
  const game = parseQuizInput({
    title: "True or false",
    question: "The sky is blue",
    game_type: "true_false",
    correct_choice_index: 0,
    reward_upcoins: 5,
  });

  assert.equal(game.gameType, "true_false");
  assert.deepEqual(game.choices, [
    { text: "To‘g‘ri", image_data: null },
    { text: "Noto‘g‘ri", image_data: null },
  ]);
});

test("true/false games reject a correct-answer index outside their two choices", () => {
  assert.throws(() => parseQuizInput({
    title: "Invalid true or false",
    question: "Question",
    game_type: "true_false",
    correct_choice_index: 2,
    reward_upcoins: 5,
  }), /To'g'ri javob varianti tanlanmagan/);
});
