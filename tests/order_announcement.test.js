import assert from "node:assert/strict";
import test from "node:test";

import { publishOrderMessage } from "../worker/src/index.js";

function jsonResponse(body) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}

const order = {
  channel_title: "Channel",
  channel_username: "@channel_name",
  total_subscribers: 20,
  per_subscriber_upcoins: 5,
  public_id: "#FB123",
};

test("order announcement sends a chat photo by Telegram file ID", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: url.toString(), payload: JSON.parse(options.body) });
    return jsonResponse({ ok: true, result: { message_id: 42 } });
  };

  try {
    const messageId = await publishOrderMessage(
      { BOT_TOKEN: "test-token" },
      { ...order, channel_photo_file_id: "chat-photo-file-id" },
    );

    assert.equal(messageId, 42);
    assert.equal(requests.length, 1);
    assert.equal(
      requests[0].url,
      "https://api.telegram.org/bottest-token/sendPhoto",
    );
    assert.equal(requests[0].payload.photo, "chat-photo-file-id");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("order announcement sends text when the channel has no photo", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: url.toString(), payload: JSON.parse(options.body) };
    return jsonResponse({ ok: true, result: { message_id: 43 } });
  };

  try {
    const messageId = await publishOrderMessage(
      { BOT_TOKEN: "test-token" },
      { ...order, channel_photo_file_id: null },
    );

    assert.equal(messageId, 43);
    assert.equal(
      request.url,
      "https://api.telegram.org/bottest-token/sendMessage",
    );
    assert.match(request.payload.text, /@channel_name/);
    assert.equal("photo" in request.payload, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
