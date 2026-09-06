import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeLavaEvent } from "../src/lib/support/providers/lavatop-parse.ts";
import {
  normalizeYooPayment,
  readNotification,
} from "../src/lib/support/providers/yookassa-parse.ts";
import { addMonthUTC, chargeIdempotenceKey, nextChargeAt } from "../src/lib/support/schedule.ts";

/**
 * Тесты разбора вебхуков и расписания списаний.
 *
 * Фикстуры lava.top — дословно из её спеки (gate.lava.top/docs/documentation.yaml,
 * раздел /example-of-webhook-route-contract), а не выдуманы: именно эти payload
 * провайдер и присылает.
 *
 * Ни сети, ни базы, ни окружения: разборщики специально вынесены отдельными
 * модулями без импортов значений. Запуск — npm test.
 */

// --------------------------------------------------------------- lava.top

const LAVA_ONE_TIME = {
  eventType: "payment.success",
  product: { id: "d31384b8-e412-4be5-a2ec-297ae6666c8f", title: "Тестовый продукт" },
  buyer: { email: "test@lava.top" },
  contractId: "7ea82675-4ded-4133-95a7-a6efbaf165cc",
  amount: 40254.19,
  currency: "RUB",
  timestamp: "2024-02-05T09:38:27.33277Z",
  status: "completed",
  errorMessage: "",
};

const LAVA_SUBSCRIPTION_FIRST = {
  eventType: "payment.success",
  product: { id: "72d53efb-3696-469f-b856-f0d815748dd6", title: "Тестовая подписка" },
  buyer: { email: "emwbwj@lava.top" },
  contractId: "c5a0cacc-3453-44b0-9532-aa492f1ba191",
  amount: 2049.85,
  currency: "RUB",
  timestamp: "2024-02-05T08:44:32.42176Z",
  status: "subscription-active",
  errorMessage: "",
};

const LAVA_RENEWAL = {
  eventType: "subscription.recurring.payment.success",
  product: { id: "72d53efb-3696-469f-b856-f0d815748dd6", title: "Тестовая подписка" },
  buyer: { email: "emwbwj@lava.top" },
  contractId: "d41db415-ad71-4f2a-8d8c-27eefee91e66",
  parentContractId: "c5a0cacc-3453-44b0-9532-aa492f1ba191",
  amount: 2049.85,
  currency: "RUB",
  timestamp: "2024-02-05T08:44:49.123932Z",
  status: "subscription-active",
  errorMessage: "",
};

const LAVA_RENEWAL_FAILED = {
  ...LAVA_RENEWAL,
  eventType: "subscription.recurring.payment.failed",
  contractId: "04f152b7-63ec-46ff-958e-8a6f5869acd6",
  status: "subscription-failed",
  errorMessage: "Payment window is opened but not completed",
};

const LAVA_CANCELLED = {
  eventType: "subscription.cancelled",
  contractId: "04f152b7-63ec-46ff-958e-8a6f5869acd6",
  product: { id: "72d53efb-3696-469f-b856-f0d815748dd6", title: "Тестовая подписка" },
  buyer: { email: "emwbwj@lava.top" },
  cancelledAt: "2024-02-05T08:44:49.123932Z",
  willExpireAt: "2024-03-06T08:44:49.123932Z",
};

const LAVA_REFUND = {
  event_id: "7ea82675-4ded-4133-95a7-a6efbaf165cc",
  event_type: "refund.success",
  created_at: "2024-02-05T09:38:27.33277Z",
  data: {
    refund_id: "7ea82675-4ded-4133-95a7-a6efbaf165cc",
    refund_type: "full",
    initiator: "creator",
    amount: 40254.19,
    currency: "RUB",
    customer_email: "test@lava.top",
    balance_impact: { debited_amount: 38000.0, currency: "RUB" },
    subscription_cancelled: false,
  },
};

const LAVA_CHARGEBACK = {
  event_id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  event_type: "chargeback.initiated",
  created_at: "2024-02-05T09:38:27.33277Z",
  data: {
    chargeback_id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    amount: 40254.19,
    currency: "RUB",
    customer_email: "test@lava.top",
    subscription_cancelled: true,
  },
};

test("lava: разовый донат — успешный платёж без признаков подписки", () => {
  const event = normalizeLavaEvent(LAVA_ONE_TIME);
  assert.equal(event.provider, "lavatop");
  assert.equal(event.status, "succeeded");
  assert.equal(event.providerPaymentId, LAVA_ONE_TIME.contractId);
  assert.equal(event.amount, 40254.19);
  assert.equal(event.currency, "RUB");
  assert.equal(event.email, "test@lava.top");
  assert.equal(event.recurring, false);
  assert.equal(event.subscriptionRef, null);
  assert.equal(event.cancelsSubscription, false);
});

test("lava: первый платёж подписки узнаётся по статусу subscription-active", () => {
  const event = normalizeLavaEvent(LAVA_SUBSCRIPTION_FIRST);
  assert.equal(event.status, "succeeded");
  assert.equal(event.recurring, true);
  // Родителя у первого платежа нет: им становится он сам.
  assert.equal(event.subscriptionRef, null);
  assert.equal(event.providerPaymentId, LAVA_SUBSCRIPTION_FIRST.contractId);
});

test("lava: продление ссылается на родительский контракт", () => {
  const event = normalizeLavaEvent(LAVA_RENEWAL);
  assert.equal(event.status, "succeeded");
  assert.equal(event.recurring, true);
  assert.equal(event.subscriptionRef, LAVA_SUBSCRIPTION_FIRST.contractId);
  assert.equal(event.providerPaymentId, LAVA_RENEWAL.contractId);
});

test("lava: у продления и первого платежа разные ключи идемпотентности", () => {
  // Это и есть причина, по которой ключ строится на contractId, а не на
  // parentContractId: иначе каждое продление отбрасывалось бы как дубль.
  const first = normalizeLavaEvent(LAVA_SUBSCRIPTION_FIRST);
  const renewal = normalizeLavaEvent(LAVA_RENEWAL);
  assert.notEqual(first.eventId, renewal.eventId);
});

test("lava: повтор одного и того же события даёт тот же ключ", () => {
  const a = normalizeLavaEvent(LAVA_RENEWAL);
  const b = normalizeLavaEvent({ ...LAVA_RENEWAL });
  assert.equal(a.eventId, b.eventId);
});

test("lava: неудачное продление — платёж не прошёл, подписка не закрывается", () => {
  const event = normalizeLavaEvent(LAVA_RENEWAL_FAILED);
  assert.equal(event.status, "canceled");
  assert.equal(event.recurring, true);
  assert.equal(event.cancelsSubscription, false);
  assert.equal(event.subscriptionRef, LAVA_SUBSCRIPTION_FIRST.contractId);
});

test("lava: отмена подписки приходит без суммы и закрывает подписку", () => {
  const event = normalizeLavaEvent(LAVA_CANCELLED);
  assert.equal(event.cancelsSubscription, true);
  assert.equal(event.amount, null);
  assert.equal(event.currency, null);
  assert.equal(event.subscriptionRef, LAVA_CANCELLED.contractId);
});

test("lava: возврат разбирается из второй формы payload", () => {
  const event = normalizeLavaEvent(LAVA_REFUND);
  assert.equal(event.status, "refunded");
  assert.equal(event.eventId, `refund.success:${LAVA_REFUND.event_id}`);
  // Ссылки на контракт в этом payload нет вообще — только почта и сумма.
  assert.equal(event.providerPaymentId, "");
  assert.equal(event.email, "test@lava.top");
  assert.equal(event.amount, 40254.19);
  assert.equal(event.cancelsSubscription, false);
});

test("lava: чарджбек учитывается как возврат и может закрыть подписку", () => {
  const event = normalizeLavaEvent(LAVA_CHARGEBACK);
  assert.equal(event.status, "refunded");
  assert.equal(event.cancelsSubscription, true);
});

test("lava: чужие и битые события отбрасываются", () => {
  assert.equal(normalizeLavaEvent({ eventType: "product.created", contractId: "x" }), null);
  assert.equal(normalizeLavaEvent({ eventType: "payment.success" }), null, "нет contractId");
  assert.equal(normalizeLavaEvent({ event_type: "unknown.thing", event_id: "1" }), null);
  assert.equal(normalizeLavaEvent(null), null);
  assert.equal(normalizeLavaEvent("payment.success"), null);
  assert.equal(normalizeLavaEvent([LAVA_ONE_TIME]), null);
});

// --------------------------------------------------------------- ЮKassa

const YOO_SUCCEEDED_NOTIFICATION = {
  type: "notification",
  event: "payment.succeeded",
  object: { id: "22d6d597-000f-5000-9000-145f6df21d6f", status: "succeeded" },
};

const YOO_REFUND_NOTIFICATION = {
  type: "notification",
  event: "refund.succeeded",
  object: {
    id: "216749f7-0016-50be-b000-078d43a63ae4",
    payment_id: "22d6d597-000f-5000-9000-145f6df21d6f",
    status: "succeeded",
  },
};

const YOO_PAYMENT = {
  id: "22d6d597-000f-5000-9000-145f6df21d6f",
  status: "succeeded",
  paid: true,
  amount: { value: "500.00", currency: "RUB" },
  payment_method: { type: "bank_card", id: "22d6d597-000f-5000-a000-1f4b1a5b1c1c", saved: true },
  metadata: { payment_id: "0f3e4a5b-1111-2222-3333-444455556666", locale: "ru" },
};

test("ЮKassa: из уведомления берётся только идентификатор платежа", () => {
  const notification = readNotification(YOO_SUCCEEDED_NOTIFICATION);
  assert.equal(notification.paymentId, YOO_SUCCEEDED_NOTIFICATION.object.id);
  assert.equal(notification.refund, false);
  assert.equal(notification.eventId, `payment.succeeded:${YOO_SUCCEEDED_NOTIFICATION.object.id}`);
});

test("ЮKassa: у возврата свой id, а перепроверять надо платёж", () => {
  const notification = readNotification(YOO_REFUND_NOTIFICATION);
  assert.equal(notification.paymentId, YOO_REFUND_NOTIFICATION.object.payment_id);
  assert.equal(notification.refund, true);
  // Ключ строится на id возврата: успех и возврат одного платежа — разные события.
  assert.equal(notification.eventId, `refund.succeeded:${YOO_REFUND_NOTIFICATION.object.id}`);
  assert.notEqual(notification.eventId, readNotification(YOO_SUCCEEDED_NOTIFICATION).eventId);
});

test("ЮKassa: промежуточные и неизвестные события игнорируются", () => {
  assert.equal(
    readNotification({ event: "payment.waiting_for_capture", object: { id: "x" } }),
    null,
  );
  assert.equal(readNotification({ event: "payment.succeeded" }), null, "нет object");
  assert.equal(readNotification({ object: { id: "x" } }), null, "нет event");
  assert.equal(readNotification(null), null);
});

test("ЮKassa: сохранённый способ оплаты становится ссылкой на подписку", () => {
  const event = normalizeYooPayment(YOO_PAYMENT, { eventId: "e1", refund: false });
  assert.equal(event.status, "succeeded");
  assert.equal(event.amount, 500);
  assert.equal(event.currency, "RUB");
  assert.equal(event.subscriptionRef, YOO_PAYMENT.payment_method.id);
  assert.equal(event.recurring, true);
  // Почту ЮKassa не возвращает — связь с человеком идёт через нашу строку платежа.
  assert.equal(event.email, null);
});

test("ЮKassa: несохранённый способ оплаты подписки не создаёт", () => {
  const event = normalizeYooPayment(
    { ...YOO_PAYMENT, payment_method: { type: "bank_card", id: "pm", saved: false } },
    { eventId: "e1", refund: false },
  );
  assert.equal(event.subscriptionRef, null);
  assert.equal(event.recurring, false);
});

test("ЮKassa: возврат помечает платёж возвращённым, хотя сам он остаётся succeeded", () => {
  const event = normalizeYooPayment(YOO_PAYMENT, { eventId: "e2", refund: true });
  assert.equal(YOO_PAYMENT.status, "succeeded");
  assert.equal(event.status, "refunded");
});

test("ЮKassa: неизвестный статус считается незавершённым, а не оплаченным", () => {
  const event = normalizeYooPayment(
    { ...YOO_PAYMENT, status: "something_new" },
    { eventId: "e3", refund: false },
  );
  assert.equal(event.status, "pending");
});

test("ЮKassa: ответ без идентификатора платежа отбрасывается", () => {
  assert.equal(normalizeYooPayment({ status: "succeeded" }, { eventId: "e", refund: false }), null);
  assert.equal(normalizeYooPayment(null, { eventId: "e", refund: false }), null);
});

// ------------------------------------------------------------- расписание

test("расписание: 31 января + месяц = конец февраля, а не 3 марта", () => {
  assert.equal(
    addMonthUTC(new Date("2026-01-31T06:00:00Z")).toISOString(),
    "2026-02-28T06:00:00.000Z",
  );
  assert.equal(
    addMonthUTC(new Date("2024-01-31T06:00:00Z")).toISOString(),
    "2024-02-29T06:00:00.000Z",
    "високосный год",
  );
});

test("расписание: день месяца сохраняется через год списаний", () => {
  let date = new Date("2026-01-15T06:00:00Z");
  for (let i = 0; i < 12; i += 1) date = addMonthUTC(date);
  assert.equal(date.toISOString(), "2027-01-15T06:00:00.000Z");
});

test("расписание: следующая дата считается от плановой, а не от «сейчас»", () => {
  // Крон пришёл на два дня позже плановой даты — списание всё равно должно
  // встать на 10-е число следующего месяца, а не на 12-е.
  const planned = new Date("2026-03-10T06:00:00Z");
  const now = new Date("2026-03-12T06:00:00Z");
  assert.equal(nextChargeAt(planned, now).toISOString(), "2026-04-10T06:00:00.000Z");
});

test("расписание: догоняет вперёд, если списаний не было несколько месяцев", () => {
  const planned = new Date("2026-01-10T06:00:00Z");
  const now = new Date("2026-04-15T06:00:00Z");
  const next = nextChargeAt(planned, now);
  assert.ok(next.getTime() > now.getTime(), "дата обязана быть в будущем");
  assert.equal(next.toISOString(), "2026-05-10T06:00:00.000Z");
});

test("расписание: без прежней даты считаем от текущего момента", () => {
  const now = new Date("2026-03-10T06:00:00Z");
  assert.equal(nextChargeAt(null, now).toISOString(), "2026-04-10T06:00:00.000Z");
});

test("расписание: ключ идемпотентности — одна попытка в календарный месяц", () => {
  const id = "0f3e4a5b-1111-2222-3333-444455556666";
  const first = chargeIdempotenceKey(id, new Date("2026-03-01T06:00:00Z"));
  const later = chargeIdempotenceKey(id, new Date("2026-03-28T06:00:00Z"));
  const nextMonth = chargeIdempotenceKey(id, new Date("2026-04-01T06:00:00Z"));

  assert.equal(first, `sub:${id}:2026-03`);
  assert.equal(first, later, "два прогона в одном месяце — один ключ");
  assert.notEqual(first, nextMonth);
});
