import assert from "node:assert/strict";
import test from "node:test";

import { translateText } from "../miniapp/i18n.js";

test("Mini App translations follow the shared Uzbek, Russian, and English preference", () => {
  assert.equal(translateText("Buyurtmalar", "uz"), "Buyurtmalar");
  assert.equal(translateText("Buyurtmalar", "rus"), "Заказы");
  assert.equal(translateText("Buyurtmalar", "eng"), "Orders");
});

test("Mini App can switch directly between translated languages", () => {
  assert.equal(translateText("Заказы", "eng"), "Orders");
  assert.equal(translateText("Orders", "uz"), "Buyurtmalar");
});

test("Mini App translates known phrases inside dynamic messages without altering usernames", () => {
  assert.equal(
    translateText(
      "Sizda UZS bo‘yicha to‘lov so‘rovi kutilyapti. Admin tasdiqlashi yoki rad etishigacha yangisini yubora olmaysiz.",
      "eng",
    ),
    "You have UZS payment request is pending. You cannot submit another request until an admin approves or rejects it.",
  );
  assert.equal(translateText("kunduz", "eng"), "kunduz");
});

test("Premium daily reward range labels are localized", () => {
  assert.equal(translateText("Kunlik UPcoin bonusi — eng kami", "rus"), "Минимальный ежедневный бонус UPcoin");
  assert.equal(translateText("Kunlik UPcoin bonusi — eng ko‘pi", "eng"), "Maximum daily UPcoin bonus");
});

test("order bot-admin confirmation is localized in all supported languages", () => {
  assert.equal(translateText("Menga qayta ko‘rsatilmasin", "rus"), "Больше не показывать");
  assert.equal(translateText("Menga qayta ko‘rsatilmasin", "eng"), "Don't show this again");
  assert.equal(
    translateText("Bot administrator huquqini tekshiring", "eng"),
    "Check the bot's administrator permissions",
  );
});
