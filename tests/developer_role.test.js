import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker from "../worker/src/index.js";

const botToken = "developer-test-bot-token";

async function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Developer" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString).digest("hex"));
  return params.toString();
}

function createDb(rolePermissions) {
  return {
    async batch() {
      return [];
    },
    prepare(query) {
      return {
        bind() {
          return {
            async first() {
              if (/SELECT status FROM users/.test(query)) return { status: "active" };
              if (/SELECT role FROM administrators/.test(query)) return { role: "Developer" };
              if (/SELECT permissions_json FROM roles/.test(query)) {
                return { permissions_json: JSON.stringify(rolePermissions) };
              }
              return null;
            },
          };
        },
      };
    },
  };
}

async function request(path, rolePermissions) {
  return worker.fetch(
    new Request(`https://worker.example${path}`, {
      headers: { "X-Telegram-Init-Data": await createInitData(101) },
    }),
    { BOT_TOKEN: botToken, DB: createDb(rolePermissions) },
  );
}

test("Developer role can open its page but cannot open the admin dashboard", async () => {
  const permissions = ["developer.view"];
  const developerPage = await request("/api/admin/me/developer", permissions);
  assert.equal(developerPage.status, 200);
  assert.deepEqual(await developerPage.json(), {
    page: "developer",
    api_endpoint: "/api/partner/upcoins/transfer",
    api_method: "POST",
  });

  const dashboard = await request("/api/admin/me/overview", permissions);
  assert.equal(dashboard.status, 403);
});
