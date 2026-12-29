import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "web-login-test-token";

function createDatabase() {
  let challenge = null;
  return {
    prepare(query) {
      let bindings = [];
      return {
        bind(...values) {
          bindings = values;
          return this;
        },
        async first() {
          if (/FROM web_login_challenges WHERE id = \?/.test(query)) return challenge;
          if (/SELECT id, status FROM users WHERE telegram_id = \?/.test(query)) {
            return { id: 100000000, status: "active" };
          }
          if (/SELECT telegram_id AS id, first_name, username, status/.test(query)) {
            return { id: 12580, first_name: "Test", username: "test_user", status: "active" };
          }
          if (/SELECT status FROM users WHERE telegram_id = \?/.test(query)) {
            return { status: "active" };
          }
          if (/SELECT balance FROM wallets/.test(query)) return { balance: 42 };
          return null;
        },
        async run() {
          if (/INSERT INTO web_login_challenges/.test(query)) {
            challenge = {
              id: bindings[0],
              telegram_id: bindings[1],
              code_hash: bindings[2],
              expires_at: bindings[4],
              consumed_at: null,
              attempts: 0,
            };
            return { meta: { changes: 1 } };
          }
          if (/SET attempts = attempts \+ 1/.test(query) && challenge) {
            challenge.attempts += 1;
            if (challenge.attempts >= 5) challenge.consumed_at = bindings[0];
            return { meta: { changes: 1 } };
          }
          if (/SET consumed_at = \?/.test(query) && challenge) {
            challenge.consumed_at = bindings[0];
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
    async batch() {
      return [];
    },
  };
}

test("Worker root serves the Mini App while health remains a JSON endpoint", async () => {
  const response = await worker.fetch(new Request("https://worker.example/"), {
    ASSETS: {
      async fetch(request) {
        return new Response(new URL(request.url).pathname);
      },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "/");

  const health = await worker.fetch(new Request("https://worker.example/health"), {});
  assert.deepEqual(await health.json(), { ok: true, backend: "cloudflare-d1" });
});

test("Telegram ID login sends a one-time code and returns an API-valid session", async () => {
  const DB = createDatabase();
  const originalFetch = globalThis.fetch;
  let sentCode = "";
  const sentMessages = [];
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /api\.telegram\.org\/bot.*\/sendMessage$/);
    const body = JSON.parse(options.body);
    sentMessages.push(body.text);
    const codeMatch = body.text.match(/Tasdiqlash kodi: (\d{5})/);
    if (codeMatch) sentCode = codeMatch[1];
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const requestCode = await worker.fetch(
      new Request("https://worker.example/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1" },
        body: JSON.stringify({ telegram_id: 12580 }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    const challenge = await requestCode.json();
    assert.equal(requestCode.status, 200);
    assert.equal(challenge.expires_in, 600);
    assert.equal(sentCode.length, 5);
    assert.deepEqual(sentMessages, [
      "Follow Buyurtma ID: 100000000",
      "Telegram ID: 12580",
      `Tasdiqlash kodi: ${sentCode}\nKod 10 daqiqa amal qiladi. Uni hech kimga bermang.`,
    ]);
    assert.equal(JSON.stringify(challenge).includes(sentCode), false);

    const verify = await worker.fetch(
      new Request("https://worker.example/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challenge.challenge_id, code: sentCode }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    const session = await verify.json();
    assert.equal(verify.status, 200);
    assert.ok(session.init_data);

    const balance = await worker.fetch(
      new Request("https://worker.example/api/me/balance", {
        headers: { "X-Telegram-Init-Data": session.init_data },
      }),
      { BOT_TOKEN: botToken, DB },
    );
    assert.equal(balance.status, 200);
    assert.deepEqual(await balance.json(), { balance: 42 });

    const replay = await worker.fetch(
      new Request("https://worker.example/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challenge.challenge_id, code: sentCode }),
      }),
      { BOT_TOKEN: botToken, DB },
    );
    assert.equal(replay.status, 400);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function createOAuthDatabase() {
  let state = null;
  let ticket = null;
  return {
    get state() {
      return state;
    },
    prepare(query) {
      let bindings = [];
      return {
        bind(...values) {
          bindings = values;
          return this;
        },
        async first() {
          if (/SELECT nonce, code_verifier FROM telegram_oidc_states/.test(query)) return state;
          if (/UPDATE web_login_tickets SET consumed_at/.test(query)) {
            if (!ticket || ticket.consumed_at) return null;
            ticket.consumed_at = bindings[0];
            return { init_data: ticket.init_data };
          }
          if (/SELECT status FROM users WHERE telegram_id = \?/.test(query)) {
            return { status: "active" };
          }
          if (/SELECT balance FROM wallets/.test(query)) return { balance: 42 };
          return null;
        },
        async run() {
          if (/INSERT INTO telegram_oidc_states/.test(query)) {
            state = {
              state_hash: bindings[0],
              nonce: bindings[1],
              code_verifier: bindings[2],
              expires_at: bindings[4],
              consumed_at: null,
            };
            return { meta: { changes: 1 } };
          }
          if (/UPDATE telegram_oidc_states SET consumed_at/.test(query)) {
            if (!state || state.consumed_at) return { meta: { changes: 0 } };
            state.consumed_at = bindings[0];
            return { meta: { changes: 1 } };
          }
          if (/INSERT INTO web_login_tickets/.test(query)) {
            ticket = {
              ticket_hash: bindings[0],
              init_data: bindings[1],
              expires_at: bindings[2],
              consumed_at: null,
            };
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      };
    },
    async batch() {
      return [];
    },
  };
}

function base64UrlEncode(value) {
  return Buffer.from(value).toString("base64url");
}

test("Telegram OAuth uses state and PKCE, validates ID tokens, and issues one-time login tickets", async () => {
  const DB = createOAuthDatabase();
  const botId = "8685103366";
  const clientSecret = "oauth-test-secret";
  const publicBaseUrl = "https://worker.example";
  const env = {
    BOT_TOKEN: botToken,
    TELEGRAM_CLIENT_ID: botId,
    TELEGRAM_CLIENT_SECRET: clientSecret,
    PUBLIC_BASE_URL: publicBaseUrl,
    DB,
  };
  const originalFetch = globalThis.fetch;
  const keyPair = await webcrypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);
  publicJwk.kid = "test-kid";
  publicJwk.use = "sig";
  publicJwk.alg = "RS256";

  try {
    const start = await worker.fetch(
      new Request(`${publicBaseUrl}/auth/telegram/start`),
      env,
    );
    assert.equal(start.status, 302);
    const authorization = new URL(start.headers.get("Location"));
    assert.equal(authorization.origin, "https://oauth.telegram.org");
    assert.equal(authorization.searchParams.get("client_id"), botId);
    assert.equal(authorization.searchParams.get("response_type"), "code");
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorization.searchParams.get("code_challenge"));
    assert.ok(authorization.searchParams.get("state"));
    assert.ok(authorization.searchParams.get("nonce"));
    assert.match(authorization.searchParams.get("scope"), /openid/);
    assert.match(authorization.searchParams.get("scope"), /telegram:bot_access/);

    const claims = {
      iss: "https://oauth.telegram.org",
      aud: botId,
      sub: "12580",
      id: 12580,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      nonce: authorization.searchParams.get("nonce"),
      given_name: "Test",
      preferred_username: "test_user",
    };
    const header = base64UrlEncode(JSON.stringify({ alg: "RS256", kid: "test-kid" }));
    const payload = base64UrlEncode(JSON.stringify(claims));
    const signingInput = `${header}.${payload}`;
    const signature = new Uint8Array(await webcrypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      keyPair.privateKey,
      new TextEncoder().encode(signingInput),
    ));
    const idToken = `${signingInput}.${Buffer.from(signature).toString("base64url")}`;
    globalThis.fetch = async (url, options) => {
      if (String(url) === "https://oauth.telegram.org/token") {
        assert.equal(
          options.headers.Authorization,
          `Basic ${Buffer.from(`${botId}:${clientSecret}`).toString("base64")}`,
        );
        const form = new URLSearchParams(options.body);
        assert.equal(form.get("code_verifier"), DB.state.code_verifier);
        assert.equal(form.get("redirect_uri"), `${publicBaseUrl}/auth/telegram/callback`);
        return new Response(JSON.stringify({ id_token: idToken }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      if (String(url) === "https://oauth.telegram.org/.well-known/jwks.json") {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    };

    const callback = await worker.fetch(
      new Request(
        `${publicBaseUrl}/auth/telegram/callback?code=auth-code&state=${authorization.searchParams.get("state")}`,
      ),
      env,
    );
    assert.equal(callback.status, 303);
    const returnUrl = new URL(callback.headers.get("Location"));
    const ticket = new URLSearchParams(returnUrl.hash.slice(1)).get("telegram_ticket");
    assert.ok(ticket);

    const exchange = await worker.fetch(
      new Request(`${publicBaseUrl}/api/auth/telegram/exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
      }),
      env,
    );
    const session = await exchange.json();
    assert.equal(exchange.status, 200);
    assert.ok(session.init_data);

    const balance = await worker.fetch(
      new Request(`${publicBaseUrl}/api/me/balance`, {
        headers: { "X-Telegram-Init-Data": session.init_data },
      }),
      env,
    );
    assert.equal(balance.status, 200);
    assert.deepEqual(await balance.json(), { balance: 42 });

    const replay = await worker.fetch(
      new Request(`${publicBaseUrl}/api/auth/telegram/exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
      }),
      env,
    );
    assert.equal(replay.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
