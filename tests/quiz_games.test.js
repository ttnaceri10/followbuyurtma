import assert from "node:assert/strict";
import test from "node:test";

import worker, { parseQuizInput } from "../worker/src/index.js";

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

test("completed quiz tests are excluded from the active Mini App game list", async () => {
  const botToken = "test-bot-token";
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: 1234, first_name: "Test" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const encoder = new TextEncoder();
  const hmac = async (keyBytes, value) => {
    const key = await crypto.subtle.importKey(
      "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
  };
  const secret = await hmac(encoder.encode("WebAppData"), botToken);
  const hash = [...await hmac(secret, dataCheckString)]
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
  params.set("hash", hash);

  let quizQuery = "";
  const db = {
    async batch() { return []; },
    prepare(query) {
      let values = [];
      const statement = {
        bind(...args) { values = args; return statement; },
        async first() {
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          return null;
        },
        async all() {
          if (/FROM quiz_games/.test(query)) {
            quizQuery = query;
            assert.deepEqual(values, [1234, 1234]);
            return { results: [] };
          }
          return { results: [] };
        },
        async run() { return { meta: { changes: 1 } }; },
      };
      return statement;
    },
  };

  const response = await worker.fetch(
    new Request("https://worker.example/api/me/games", {
      headers: { "X-Telegram-Init-Data": params.toString() },
    }),
    { DB: db, BOT_TOKEN: botToken },
  );

  assert.equal(response.status, 200);
  assert.match(quizQuery, /NOT EXISTS[\s\S]*quiz_winners/);
  assert.deepEqual(await response.json(), { games: [] });
});
