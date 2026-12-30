import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import worker, {
  ADMIN_AI_SYSTEM_PROMPT,
  parseMissionInput,
} from "../worker/src/index.js";

const botToken = "123456:MISSION_TEST_TOKEN";
const missionId = "9a7e4f2c-1b3d-4c5e-8f60-123456789abc";
const promoId = "8b6d3e1f-0a2c-4b5d-9e70-abcdef012345";

function createInitData(userId) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: userId, first_name: "Mission test" }),
  });
  const checkString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(checkString).digest("hex"));
  return params.toString();
}

function createDb(mission = null) {
  const writes = [];
  return {
    writes,
    prepare(query) {
      const statement = values => ({
        query,
        values,
        bind(...boundValues) { return statement(boundValues); },
        async first() {
          if (/SELECT id, status FROM users/.test(query)) {
            return { id: 123456789, status: "active" };
          }
          if (/SELECT status FROM users/.test(query)) return { status: "active" };
          if (/SELECT role FROM administrators/.test(query)) {
            return { role: "super_admin" };
          }
          if (/SELECT 1 FROM promo_codes/.test(query)) return { id: promoId };
          if (/FROM missions\s+JOIN mission_progress/.test(query)) return mission;
          if (/SELECT 1 FROM spinner_rewards/.test(query)) return { exists: 1 };
          return null;
        },
        async all() {
          if (/FROM missions\s+LEFT JOIN mission_progress/.test(query)) {
            return { results: mission ? [mission] : [] };
          }
          if (/FROM missions\s+LEFT JOIN promo_codes/.test(query)) {
            return { results: mission ? [mission] : [] };
          }
          if (/FROM promo_codes/.test(query)) {
            return { results: [{ id: promoId, code: "MISSION-PROMO" }] };
          }
          if (/FROM missions/.test(query)) return { results: [] };
          return { results: [] };
        },
        async run() {
          writes.push({ query, values });
          return { meta: { changes: 1 } };
        },
      });
      return statement([]);
    },
    async batch(statements) {
      writes.push(...statements.map(statement => ({ query: statement.query, values: statement.values })));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
}

const validMission = {
  title: "Obunachi yig‘ing",
  description: "Buyurtmada yangi obunachilar to‘plang",
  event_type: "order_subscribers",
  target_count: 10,
  reward_type: "upcoins",
  reward_upcoins: 50,
  status: "active",
};

test("mission input validates event counts and all three reward kinds", () => {
  assert.equal(parseMissionInput(validMission).targetCount, 10);
  assert.equal(parseMissionInput({
    ...validMission,
    reward_type: "spinner",
    reward_upcoins: 0,
  }).rewardType, "spinner");
  assert.equal(parseMissionInput({
    ...validMission,
    reward_type: "promo",
    reward_promo_code_id: promoId,
    reward_upcoins: 0,
  }).rewardPromoCodeId, promoId);
  assert.throws(() => parseMissionInput({ ...validMission, target_count: 0 }), /hodisasi/i);
  assert.throws(() => parseMissionInput({
    ...validMission,
    reward_type: "promo",
    reward_upcoins: 0,
    reward_promo_code_id: "not-an-id",
  }), /mukofoti/i);
});

test("admin AI prompt supports mission creation through the protected preview flow", () => {
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /POST \/api\/admin\/me\/missions/);
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /order_subscribers.*verified_subscriptions.*upcoin_purchases/);
  assert.match(ADMIN_AI_SYSTEM_PROMPT, /confirmation preview|tasdiqlash/i);
});

test("admin can create a mission with a bounded event target and UPcoin reward", async () => {
  const DB = createDb();
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/missions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": createInitData(42),
      },
      body: JSON.stringify(validMission),
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 201);
  assert.match((await response.json()).id, /^[0-9a-f-]{36}$/i);
  const insert = DB.writes.find(write => /INSERT INTO missions/.test(write.query));
  assert.ok(insert);
  assert.equal(insert.values[5], "upcoins");
  assert.equal(insert.values[6], 50);
});

test("admin can create a mission that awards an active promocode", async () => {
  const DB = createDb();
  const response = await worker.fetch(
    new Request("https://worker.example/api/admin/me/missions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": createInitData(42),
      },
      body: JSON.stringify({
        ...validMission,
        event_type: "upcoin_purchases",
        reward_type: "promo",
        reward_upcoins: 0,
        reward_promo_code_id: promoId,
      }),
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 201);
  const insert = DB.writes.find(write => /INSERT INTO missions/.test(write.query));
  assert.equal(insert.values[7], promoId);
});

test("user can claim a completed mission and receives an individual spinner ticket", async () => {
  const DB = createDb({
    reward_type: "spinner",
    reward_upcoins: 0,
    reward_promo_code: null,
    progress_count: 1,
    completed_at: "2026-12-30T00:00:00.000Z",
    claimed_at: null,
  });
  const response = await worker.fetch(
    new Request(`https://worker.example/api/me/missions/${missionId}/claim`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": createInitData(42),
      },
      body: "{}",
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.reward_type, "spinner");
  assert.match(result.spinner_ticket, /^[0-9a-f-]{36}$/i);
  assert.ok(DB.writes.some(write => /INSERT INTO spinner_issues/.test(write.query)));
});

test("user receives the mission promocode after claiming a completed mission", async () => {
  const DB = createDb({
    reward_type: "promo",
    reward_upcoins: 0,
    reward_promo_code: "MISSION-PROMO",
    progress_count: 1,
    completed_at: "2026-12-30T00:00:00.000Z",
    claimed_at: null,
  });
  const response = await worker.fetch(
    new Request(`https://worker.example/api/me/missions/${missionId}/claim`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Init-Data": createInitData(42),
      },
      body: "{}",
    }),
    { BOT_TOKEN: botToken, DB },
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).reward_promo_code, "MISSION-PROMO");
});
