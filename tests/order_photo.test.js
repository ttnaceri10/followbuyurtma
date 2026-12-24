import assert from "node:assert/strict";
import test from "node:test";

import { publishOrderMessage } from "../worker/src/index.js";

function jsonResponse(body) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
}

test("order announcement resolves a chat photo before sending it", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const payload = JSON.parse(options.body);
    requests.push({ url: url.toString(), payload });
    if (url.toString().endsWith("/getFile")) {
      return jsonResponse({
        ok: true,
        result: { file_path: "photos/channel photo.jpg" },
      });
    }
    return jsonResponse({ ok: true, result: { message_id: 42 } });
  };

  try {
    const messageId = await publishOrderMessage(
      new Request("https://worker.example/api/me/orders"),
      {
        BOT_TOKEN: "test-token",
        ORDER_CHANNEL_USERNAME: "@FollowBuyurtmalar",
      },
      {
        channel_photo_file_id: "chat-photo-file-id",
        channel_title: "Channel",
        channel_username: "@channel_name",
        total_subscribers: 20,
        per_subscriber_upcoins: 5,
        public_id: "#FB123",
      },
    );

    assert.equal(messageId, 42);
    assert.equal(requests[0].url.endsWith("/getFile"), true);
    assert.deepEqual(requests[0].payload, { file_id: "chat-photo-file-id" });
    assert.equal(
      requests[1].payload.photo,
      "https://api.telegram.org/file/bottest-token/photos/channel%20photo.jpg",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("order announcement keeps the placeholder when the channel has no photo", async () => {
  const originalFetch = globalThis.fetch;
  let sentPhoto;
  globalThis.fetch = async (url, options) => {
    sentPhoto = JSON.parse(options.body).photo;
    return jsonResponse({ ok: true, result: { message_id: 43 } });
  };

  try {
    await publishOrderMessage(
      new Request("https://worker.example/api/me/orders"),
      { BOT_TOKEN: "test-token" },
      {
        channel_photo_file_id: null,
        channel_title: "Channel",
        channel_username: "@channel_name",
        total_subscribers: 20,
        per_subscriber_upcoins: 5,
        public_id: "#FB124",
      },
    );

    assert.equal(
      sentPhoto,
      "https://worker.example/miniapp/order-placeholder.svg",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
