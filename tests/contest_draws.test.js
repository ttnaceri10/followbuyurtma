import assert from "node:assert/strict";
import test from "node:test";

import { parseContestInput, selectContestWinners } from "../worker/src/index.js";

test("contest configuration accepts each finish condition and a multi-winner count", () => {
  const contest = parseContestInput({
    title: "Giveaway",
    required_channels: ["@channel1"],
    optional_channels: ["@group01"],
    finish_type: "participants",
    participant_limit: 50,
    winner_count: 4,
    status: "active",
  });

  assert.equal(contest.finishType, "participants");
  assert.equal(contest.participantLimit, 50);
  assert.equal(contest.winnerCount, 4);
  assert.deepEqual(contest.requiredChannels, ["@channel1", "@group01"]);
  assert.deepEqual(contest.optionalChannels, []);
  assert.throws(() => parseContestInput({
    title: "Too many winners",
    finish_type: "participants",
    participant_limit: 2,
    winner_count: 3,
  }), /G'oliblar soni qatnashchilar limitidan ko'p/);
  assert.throws(() => parseContestInput({
    title: "Time draw",
    finish_type: "time",
    status: "active",
  }), /Tugash sanasi va vaqtini kiriting/);
});

test("contest draw selects the requested number of distinct participants", () => {
  const participants = Array.from({ length: 20 }, (_, index) => ({
    telegram_id: index + 1,
  }));

  const winners = selectContestWinners(participants, 5);

  assert.equal(winners.length, 5);
  assert.equal(new Set(winners.map(winner => winner.telegram_id)).size, 5);
  assert.ok(winners.every(winner => participants.includes(winner)));
});

test("contest draw selects only available participants and rejects an invalid winner count", () => {
  const participants = [{ telegram_id: 1 }, { telegram_id: 2 }];

  assert.equal(selectContestWinners(participants, 4).length, 2);
  assert.deepEqual(selectContestWinners([], 1), []);
  assert.throws(() => selectContestWinners(participants, 0), RangeError);
});

test("contest accepts one common prize for every winner", () => {
  const contest = parseContestInput({
    title: "Common prize",
    winner_count: 2,
    common_reward_type: "gift",
    common_reward_description: "Gift card",
  });

  assert.equal(contest.rewardMode, "same");
  assert.equal(contest.commonRewardType, "gift");
  assert.equal(contest.commonRewardDescription, "Gift card");
});

test("contest accepts distinct prizes for each winning place and rejects missing prizes", () => {
  const contest = parseContestInput({
    title: "Place prizes",
    winner_count: 2,
    reward_mode: "per_place",
    prizes: [
      { reward_type: "upcoins", reward_upcoins: 100 },
      { reward_type: "gift", description: "Special item" },
    ],
  });

  assert.deepEqual(contest.prizes, [
    { position: 1, rewardType: "upcoins", rewardUpcoins: 100, description: "" },
    { position: 2, rewardType: "gift", rewardUpcoins: 0, description: "Special item" },
  ]);
  assert.throws(() => parseContestInput({
    title: "Missing prize",
    winner_count: 2,
    reward_mode: "per_place",
    prizes: [{ reward_type: "upcoins", reward_upcoins: 100 }],
  }), /Har bir o'rin uchun alohida mukofotni kiriting/);
});
