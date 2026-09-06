import type { NormalizedEvent, PaymentStatus, SupportCurrency } from "@/lib/support/types";

/**
 * Чистый разбор вебхуков lava.top: JSON внутрь, NormalizedEvent наружу.
 *
 * Вынесен из lavatop.ts отдельным модулем без единого импорта значений (только
 * типы, которые исчезают при компиляции) — чтобы его можно было прогнать
 * тестами на фикстурах, не поднимая ни сети, ни базы, ни окружения.
 *
 * Формы payload две, и это не наша выдумка — так в спеке
 * https://gate.lava.top/docs/documentation.yaml:
 *
 * 1. Покупки и подписки — camelCase, схема PurchaseWebhookLog:
 *    eventType, contractId, parentContractId, buyer.email, amount, currency,
 *    status, timestamp.
 * 2. Возвраты и чарджбеки — snake_case с конвертом:
 *    event_id, event_type, created_at, data{...}.
 *
 * Собственного идентификатора события у первой формы нет, поэтому ключ
 * идемпотентности собирается как `${eventType}:${contractId}`. Это безопасно:
 * contractId — идентификатор контракта на конкретный платёж, у продления он
 * свой (у него дополнительно есть parentContractId, указывающий на первый).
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

function num(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
}

function currency(value: unknown): SupportCurrency | null {
  const raw = str(value)?.toUpperCase();
  return raw && CURRENCIES.has(raw) ? (raw as SupportCurrency) : null;
}

/**
 * Статус контракта → статус платежа.
 * "subscription-active" — это успешный платёж по подписке, а не отдельное
 * состояние: спека показывает его в примере первого платежа подписки.
 */
function paymentStatus(raw: string | null, eventType: string): PaymentStatus {
  if (eventType.endsWith(".failed")) return "canceled";
  if (raw === "completed" || raw === "subscription-active") return "succeeded";
  if (raw === "failed" || raw === "subscription-failed") return "canceled";
  if (raw === "cancelled" || raw === "subscription-cancelled") return "canceled";
  return "pending";
}

export function normalizeLavaEvent(payload: unknown): NormalizedEvent | null {
  const body = asRecord(payload);
  if (!body) return null;

  // Возвраты и чарджбеки приходят в конверте со своим event_id.
  if (str(body.event_type)) return normalizeEnvelope(body);

  const eventType = str(body.eventType);
  if (!eventType) return null;

  const contractId = str(body.contractId);
  if (!contractId) return null;

  const parentContractId = str(body.parentContractId);
  const buyer = asRecord(body.buyer);
  const base = {
    provider: "lavatop" as const,
    eventId: `${eventType}:${contractId}`,
    providerPaymentId: contractId,
    email: str(buyer?.email),
    raw: payload,
  };

  if (eventType === "subscription.cancelled") {
    // Ни суммы, ни статуса у этого события нет — только contractId, cancelledAt
    // и willExpireAt. Платежа оно не создаёт и не меняет.
    return {
      ...base,
      status: "canceled",
      amount: null,
      currency: null,
      subscriptionRef: contractId,
      cancelsSubscription: true,
      recurring: true,
    };
  }

  if (
    eventType !== "payment.success" &&
    eventType !== "payment.failed" &&
    eventType !== "subscription.recurring.payment.success" &&
    eventType !== "subscription.recurring.payment.failed"
  ) {
    return null;
  }

  const status = str(body.status);
  const isRecurring = eventType.startsWith("subscription.recurring.");

  return {
    ...base,
    status: paymentStatus(status, eventType),
    amount: num(body.amount),
    currency: currency(body.currency),
    // Непусто только у продлений. У первого платежа подписки родителя нет:
    // им становится он сам, и обработчик берёт contractId — но только когда
    // сам знает, что счёт выставлялся под подписку.
    subscriptionRef: parentContractId,
    cancelsSubscription: false,
    // Первый платёж подписки приходит как payment.success со статусом
    // subscription-active — по нему и отличаем его от разового доната.
    recurring: isRecurring || status === "subscription-active" || status === "subscription-failed",
  };
}

/**
 * Возврат и чарджбек. Ссылки на контракт в payload нет вообще — есть только
 * почта покупателя, сумма и валюта. Поэтому providerPaymentId пустой:
 * обработчик ищет платёж по человеку и сумме, а не по идентификатору.
 */
function normalizeEnvelope(body: Record<string, unknown>): NormalizedEvent | null {
  const eventType = str(body.event_type);
  const eventId = str(body.event_id);
  if (!eventType || !eventId) return null;
  if (eventType !== "refund.success" && eventType !== "chargeback.initiated") return null;

  const data = asRecord(body.data) ?? {};

  return {
    provider: "lavatop",
    eventId: `${eventType}:${eventId}`,
    providerPaymentId: "",
    // Чарджбек — не «оспаривается», а уже списанные с баланса деньги
    // (balance_impact.debited_amount). Для нашего учёта это тот же возврат.
    status: "refunded",
    amount: num(data.amount),
    currency: currency(data.currency),
    email: str(data.customer_email),
    subscriptionRef: null,
    cancelsSubscription: data.subscription_cancelled === true,
    recurring: false,
    raw: body,
  };
}
