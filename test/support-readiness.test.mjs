import assert from "node:assert/strict";
import { test } from "node:test";

import { readinessFrom } from "../src/lib/support/readiness-rules.ts";

/**
 * Готовность контуров во всех состояниях, включая те, в которые сборка сама
 * никогда не попадёт — а прод попадёт: бординг ЮKassa и офферы lava.top
 * появляются в разное время.
 */

const SECRETS = {
  SUPPORT_TOKEN_SECRET: "s".repeat(64),
  PII_ENCRYPTION_KEY: "p".repeat(64),
};
const YOOKASSA = { YOOKASSA_SHOP_ID: "123456", YOOKASSA_SECRET_KEY: "live_key" };
const LAVATOP = {
  LAVATOP_API_KEY: "api",
  LAVATOP_OFFER_ONE_TIME_ID: "offer-1",
  LAVATOP_OFFER_MONTHLY_ID: "offer-2",
};

test("пустое окружение: формы нет", () => {
  assert.deepEqual(readinessFrom({}), []);
});

test("ключи провайдеров есть, а общих секретов нет — формы всё равно нет", () => {
  // Без них платёж оставил бы нерасшифровываемую почту и подписку, которую
  // человек не может отменить. Это хуже, чем отсутствие формы.
  assert.deepEqual(readinessFrom({ ...YOOKASSA, ...LAVATOP }), []);
});

test("готова только ЮKassa — переключать не на что", () => {
  assert.deepEqual(readinessFrom({ ...SECRETS, ...YOOKASSA }), ["yookassa"]);
});

test("готова только lava.top", () => {
  assert.deepEqual(readinessFrom({ ...SECRETS, ...LAVATOP }), ["lavatop"]);
});

test("готовы оба контура", () => {
  assert.deepEqual(readinessFrom({ ...SECRETS, ...YOOKASSA, ...LAVATOP }), [
    "yookassa",
    "lavatop",
  ]);
});

test("lava.top без идентификаторов офферов не готова", () => {
  // Ключ есть, а выставить счёт не из чего: offerId обязателен в /api/v3/invoice.
  assert.deepEqual(readinessFrom({ ...SECRETS, ...LAVATOP, LAVATOP_OFFER_MONTHLY_ID: "" }), []);
});

test("пробелы вместо значения не считаются заполненными", () => {
  assert.deepEqual(readinessFrom({ ...SECRETS, ...YOOKASSA, YOOKASSA_SECRET_KEY: "   " }), []);
});

test("рубильник прячет форму при полностью залитых ключах", () => {
  const full = { ...SECRETS, ...YOOKASSA, ...LAVATOP };
  assert.deepEqual(readinessFrom({ ...full, SUPPORT_ENABLED: "0" }), []);
  assert.deepEqual(readinessFrom({ ...full, SUPPORT_ENABLED: "false" }), []);
  assert.deepEqual(readinessFrom({ ...full, SUPPORT_ENABLED: "off" }), []);
  // Незаданный и любой другой значащий текст рубильником не считаются.
  assert.equal(readinessFrom({ ...full, SUPPORT_ENABLED: "1" }).length, 2);
  assert.equal(readinessFrom(full).length, 2);
});
