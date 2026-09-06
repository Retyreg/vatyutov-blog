import type { NormalizedEvent, PaymentStatus, SupportCurrency } from "@/lib/support/types";

/**
 * Чистый разбор уведомлений ЮKassa. Ни сети, ни окружения — только данные,
 * чтобы всё это можно было прогнать тестами на фикстурах.
 *
 * Главное про этот провайдер: уведомления НЕ подписаны. Поэтому из тела
 * запроса берётся ровно одна вещь — идентификатор платежа, — а состояние
 * запрашивается у API отдельно (см. lookupPayment в yookassa.ts). Всё, что
 * ниже разбирает тело, разбирает недоверенные данные и относится к ним
 * соответственно.
 */

const CURRENCIES = new Set(["RUB", "USD", "EUR"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** Суммы ЮKassa присылает строками вида "500.00" — не числами. */
function amountValue(value: unknown): number | null {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
}

function currency(value: unknown): SupportCurrency | null {
  const raw = str(value)?.toUpperCase();
  return raw && CURRENCIES.has(raw) ? (raw as SupportCurrency) : null;
}

export type YooNotification = {
  /** payment.succeeded | payment.canceled | refund.succeeded */
  event: string;
  /** Идентификатор платежа, который надо перепроверить у API. */
  paymentId: string;
  /** Ключ идемпотентности события. */
  eventId: string;
  /** Событие о возврате: платёж у ЮKassa останется succeeded, у нас — refunded. */
  refund: boolean;
};

/**
 * Что нам прислали и что с этим делать. Возвращает null для событий, которые
 * нас не касаются (payment.waiting_for_capture и всё, чего мы не знаем).
 *
 * Ключ идемпотентности собирается из типа события и идентификатора объекта:
 * один и тот же платёж проходит succeeded, а потом может прийти refund, и
 * это два разных события, а не повтор одного.
 */
export function readNotification(body: unknown): YooNotification | null {
  const record = asRecord(body);
  if (!record) return null;

  const event = str(record.event);
  const object = asRecord(record.object);
  if (!event || !object) return null;

  const objectId = str(object.id);
  if (!objectId) return null;

  if (event === "refund.succeeded") {
    // У объекта возврата собственный id, а платёж — в payment_id.
    const paymentId = str(object.payment_id);
    if (!paymentId) return null;
    return { event, paymentId, eventId: `${event}:${objectId}`, refund: true };
  }

  if (event === "payment.succeeded" || event === "payment.canceled") {
    return { event, paymentId: objectId, eventId: `${event}:${objectId}`, refund: false };
  }

  return null;
}

/**
 * Статус платежа ЮKassa → наш. Неизвестное значение считаем pending: лучше
 * оставить платёж незавершённым и разобрать руками, чем принять чужое слово
 * за «оплачено».
 */
function paymentStatus(raw: string | null): PaymentStatus {
  if (raw === "succeeded") return "succeeded";
  if (raw === "canceled") return "canceled";
  return "pending";
}

/**
 * Ответ GET /v3/payments/{id} → NormalizedEvent.
 *
 * payment_method.saved — это и есть «способ оплаты сохранён и по нему можно
 * списывать дальше»; его id уходит в subscriptionRef и становится
 * provider_ref подписки.
 */
export function normalizeYooPayment(
  payment: unknown,
  options: { eventId: string; refund: boolean },
): NormalizedEvent | null {
  const record = asRecord(payment);
  const id = str(record?.id);
  if (!record || !id) return null;

  const amount = asRecord(record.amount);
  const method = asRecord(record.payment_method);
  const saved = method?.saved === true ? str(method.id) : null;

  return {
    provider: "yookassa",
    eventId: options.eventId,
    providerPaymentId: id,
    // Возврат не меняет статус платежа на стороне ЮKassa — он остаётся
    // succeeded, меняется только refunded_amount. Наш статус ставим по событию.
    status: options.refund ? "refunded" : paymentStatus(str(record.status)),
    amount: amountValue(amount?.value),
    currency: currency(amount?.currency),
    // Почту ЮKassa нам не возвращает: она есть только в чеке, который мы же и
    // отправили. Связь с человеком идёт через нашу строку платежа.
    email: null,
    subscriptionRef: saved,
    cancelsSubscription: false,
    recurring: saved !== null,
    raw: record,
  };
}
