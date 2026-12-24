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

test("order announcement uploads the channel photo file to Telegram", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    const urlString = url.toString();
    requests.push({ url: urlString, options });
    if (urlString.endsWith("/getFile")) {
      return jsonResponse({
        ok: true,
        result: { file_path: "photos/channel.jpg" },
      });
    }
    if (urlString.includes("/file/bottest-token/")) {
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { "Content-Type": "image/jpeg" },
      });
    }
    return jsonResponse({ ok: true, result: { message_id: 42 } });
  };

  try {
    const messageId = await publishOrderMessage(
      { BOT_TOKEN: "test-token" },
      { ...order, channel_photo_file_id: "chat-photo-file-id" },
    );

    assert.equal(messageId, 42);
    assert.equal(requests.length, 3);
    assert.equal(
      requests[0].url,
      "https://api.telegram.org/bottest-token/getFile",
    );
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      file_id: "chat-photo-file-id",
    });
    assert.equal(
      requests[2].url,
      "https://api.telegram.org/bottest-token/sendPhoto",
    );
    const form = requests[2].options.body;
    const photo = form.get("photo");
    assert.equal(photo.name, "channel.jpg");
    assert.equal(photo.type, "image/jpeg");
    assert.deepEqual(
      [...new Uint8Array(await photo.arrayBuffer())],
      [1, 2, 3],
    );
    assert.equal(form.get("caption").includes("@channel_name"), true);
    assert.equal(
      JSON.parse(form.get("reply_markup")).inline_keyboard[0][1].callback_data,
      "verify_order:FB123",
    );
    assert.equal("headers" in requests[2].options, false);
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
