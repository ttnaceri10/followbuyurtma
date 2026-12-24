import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { UserRealtimeHub } from "../worker/src/index.js";

function createHub(sockets = []) {
  const values = new Map();
  const state = {
    storage: {
      get: async key => values.get(key),
      put: async (key, value) => values.set(key, value),
      delete: async key => values.delete(key),
    },
    acceptWebSocket() {},
    getWebSockets: () => sockets,
  };
  return { hub: new UserRealtimeHub(state), values };
}

test("realtime tickets are stored with their expiry", async () => {
  const { hub, values } = createHub();
  const ticket = randomUUID();
  const expiresAt = Date.now() + 30_000;
  const response = await hub.fetch(new Request("https://realtime.internal/ticket", {
    method: "POST",
    body: JSON.stringify({ ticket, expires_at: expiresAt }),
  }));

  assert.equal(response.status, 200);
  assert.equal(values.get(`ticket:${ticket}`), expiresAt);
});

test("expired realtime tickets are rejected and removed", async () => {
  const { hub, values } = createHub();
  const ticket = randomUUID();
  await values.set(`ticket:${ticket}`, Date.now() - 1);

  const response = await hub.fetch({
    url: `https://realtime.internal/connect?ticket=${ticket}`,
    method: "GET",
    headers: new Headers({ Upgrade: "websocket" }),
  });

  assert.equal(response.status, 401);
  assert.equal(values.has(`ticket:${ticket}`), false);
});

test("order updates broadcast refresh messages to connected clients", async () => {
  const messages = [];
  const socket = { send: message => messages.push(JSON.parse(message)) };
  const { hub } = createHub([socket]);

  const response = await hub.fetch(new Request("https://realtime.internal/notify", {
    method: "POST",
  }));

  assert.deepEqual(await response.json(), { ok: true, delivered: 1 });
  assert.deepEqual(messages, [{ type: "refresh" }]);
});

test("realtime websocket answers client heartbeats", () => {
  const messages = [];
  const socket = { send: message => messages.push(message) };
  const { hub } = createHub();

  hub.webSocketMessage(socket, '{"type":"ping"}');

  assert.deepEqual(messages, ['{"type":"pong"}']);
});
