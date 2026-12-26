ALTER TABLE premium_plans
  ADD COLUMN daily_upcoins_min INTEGER NOT NULL DEFAULT 0
    CHECK (daily_upcoins_min >= 0);
ALTER TABLE premium_plans
  ADD COLUMN daily_upcoins_max INTEGER NOT NULL DEFAULT 0
    CHECK (daily_upcoins_max >= 0);

UPDATE premium_plans
SET daily_upcoins_min = daily_upcoins,
    daily_upcoins_max = daily_upcoins;
