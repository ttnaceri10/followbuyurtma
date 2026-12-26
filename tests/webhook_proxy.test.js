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

test("Telegram /start fallback answers directly from the Worker", async () => {
  const originalFetch = globalThis.fetch;
  let sentMessage = null;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("api.telegram.org")) {
      sentMessage = JSON.parse(options.body);
      return new Response('{"ok":true,"result":{}}', {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Vercel Python fallback must not receive /start");
  };
  const db = {
    async batch() { return []; },
    prepare(query) {
      const statement = {
        bind() { return statement; },
        async first() {
          if (/SELECT language FROM users/.test(query)) return { language: null };
          return null;
        },
        async all() { return { results: [] }; },
        async run() { return { meta: { changes: 1 } }; },
      };
      return statement;
    },
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.example/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "expected",
        },
        body: JSON.stringify({
          update_id: 1,
          message: {
            chat: { id: 1234 },
            text: "/start",
            from: { id: 1234, first_name: "Test", username: "test" },
          },
        }),
      }),
      {
        DB: db,
        BOT_TOKEN: "test-token",
        TELEGRAM_WEBHOOK_SECRET: "expected",
        PYTHON_WEBHOOK_URL: "https://python.example/webhook",
      },
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, fallback: "language" });
    assert.equal(sentMessage.chat_id, 1234);
    assert.match(sentMessage.text, /tilini tanlang/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram language selection replaces the language keyboard in the Worker fallback", async () => {
  const originalFetch = globalThis.fetch;
  let sentMessage = null;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("api.telegram.org")) {
      sentMessage = JSON.parse(options.body);
      return new Response('{"ok":true,"result":{}}', {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Vercel Python fallback must not receive language updates");
  };
  const db = {
    async batch() { return []; },
    prepare(query) {
      const statement = {
        bind() { return statement; },
        async first() { return null; },
        async all() { return { results: [] }; },
        async run() { return { meta: { changes: 1 } }; },
      };
      return statement;
    },
  };

  try {
    const response = await worker.fetch(
      new Request("https://worker.example/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": "expected",
        },
        body: JSON.stringify({
          update_id: 2,
          message: {
            chat: { id: 1234 },
            text: "🇷🇺 Русский",
            from: { id: 1234, first_name: "Test" },
          },
        }),
      }),
      {
        DB: db,
        BOT_TOKEN: "test-token",
        TELEGRAM_WEBHOOK_SECRET: "expected",
        PYTHON_WEBHOOK_URL: "https://python.example/webhook",
      },
    );

    assert.equal(response.status, 200);
    assert.equal(sentMessage.chat_id, 1234);
    assert.equal(sentMessage.reply_markup.resize_keyboard, true);
    assert.match(sentMessage.reply_markup.keyboard.flat().map(item => item.text).join("|"),
      /Купить UPcoin|Мои заказы|Сменить язык/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
