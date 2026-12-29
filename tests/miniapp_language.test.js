import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "123456:TEST_TOKEN";

function createInitData(userId = 42) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Test" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function createDb() {
  const updates = [];
  return {
    updates,
    prepare(query) {
      return {
        bind(...values) {
          return {
            async first() {
              if (/SELECT id, status FROM users/.test(query)) {
                return { id: 123456789, status: "active" };
              }
              assert.match(query, /SELECT status FROM users/);
              return { status: "active" };
            },
            async run() {
              updates.push({ query, values });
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

async function setLanguage(language, initData = createInitData()) {
  const DB = createDb();
  const response = await worker.fetch(
    new Request("https://worker.example/api/me/language", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": initData,
      },
      body: JSON.stringify({ language }),
    }),
    { BOT_TOKEN: botToken, DB },
  );
  return { response, DB };
}

test("Mini App can update the authenticated user's language preference", async () => {
  for (const language of ["uz", "rus", "eng"]) {
    const { response, DB } = await setLanguage(language);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, language });
    assert.equal(DB.updates.at(-1).values[0], language);
    assert.equal(DB.updates.at(-1).values[1], 42);
  }
});

test("Mini App rejects unsupported language codes and invalid Telegram init data", async () => {
  const invalidLanguage = await setLanguage("fr");
  assert.equal(invalidLanguage.response.status, 400);
  assert.equal(invalidLanguage.DB.updates.length, 0);

  const invalidAuth = await setLanguage("eng", "user=%7B%22id%22%3A42%7D");
  assert.equal(invalidAuth.response.status, 401);
  assert.equal(invalidAuth.DB.updates.length, 0);
});
