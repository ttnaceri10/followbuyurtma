import assert from "node:assert/strict";
import test from "node:test";

import worker from "../worker/src/index.js";

test("Telegram webhook rejects requests with an invalid secret", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Upstream must not be called");
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.example/webhook", {
        method: "POST",
        headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" },
        body: "{}",
      }),
      { TELEGRAM_WEBHOOK_SECRET: "expected" },
    );

    assert.equal(response.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram webhook forwards updates to the configured Python endpoint", async () => {
  const originalFetch = globalThis.fetch;
  let forwarded;
  globalThis.fetch = async (url, options) => {
    forwarded = {
      url: url.toString(),
      options,
      body: new TextDecoder().decode(options.body),
    };
    return new Response('{"ok":true}', {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.example/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "expected",
        },
        body: '{"update_id":1}',
      }),
      {
        TELEGRAM_WEBHOOK_SECRET: "expected",
        PYTHON_WEBHOOK_URL: "https://python.example/webhook",
      },
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(forwarded.url, "https://python.example/webhook");
    assert.equal(forwarded.options.method, "POST");
    assert.equal(
      forwarded.options.headers["X-Telegram-Bot-Api-Secret-Token"],
      "expected",
    );
    assert.equal(forwarded.body, '{"update_id":1}');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram webhook reports a missing Python endpoint", async () => {
  const response = await worker.fetch(
    new Request("https://worker.example/webhook", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": "expected" },
      body: "{}",
    }),
    { TELEGRAM_WEBHOOK_SECRET: "expected" },
  );

  assert.equal(response.status, 503);
});
