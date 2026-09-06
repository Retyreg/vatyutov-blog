import "server-only";

import { supportEnv } from "@/lib/support/env";
import { normalizeYooPayment, readNotification } from "@/lib/support/providers/yookassa-parse";
import type {
  CheckoutInput,
  CheckoutResult,
  NormalizedEvent,
  SupportProvider,
} from "@/lib/support/types";

/**
 * Контур для российских карт, СБП, SberPay и T-Pay.
 *
 * Получатель — самозанятый: чеки ЮKassa формирует и передаёт в «Мой налог»
 * сама, объект receipt в запросе мы не отправляем. Если бординг потребует
 * обратного, это одно дополнительное поле в createPayment, а не переделка.
 *
 * Рекуррент по схеме «сохранённый способ оплаты»: первый платёж с
 * save_payment_method, дальнейшие списания инициируем мы (см. chargeSaved и
 * маршрут /api/cron/charge-subscriptions).
 */

const API = "https://api.yookassa.ru/v3";

function authorization(): string {
  const shopId = supportEnv("YOOKASSA_SHOP_ID");
  const secret = supportEnv("YOOKASSA_SECRET_KEY");
  return `Basic ${Buffer.from(`${shopId}:${secret}`).toString("base64")}`;
}

/**
 * Идемпотентность у ЮKassa на уровне запроса: повтор с тем же ключом
 * возвращает тот же платёж вместо создания второго. Ключ обязателен для всех
 * POST — без него ретрай при сетевой ошибке списал бы деньги дважды.
 */
async function call(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown; idempotenceKey?: string },
): Promise<Record<string, unknown>> {
  const response = await fetch(`${API}${path}`, {
    method: init.method,
    headers: {
      Authorization: authorization(),
      "Content-Type": "application/json",
      ...(init.idempotenceKey ? { "Idempotence-Key": init.idempotenceKey } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Ниже станет понятной ошибкой с телом ответа — HTML страницы ошибки
    // прокси разбирать как JSON бессмысленно.
  }

  if (!response.ok) {
    const description =
      (parsed as { description?: string } | null)?.description ?? text.slice(0, 300);
    throw new Error(`ЮKassa ${response.status}: ${description}`);
  }
  return (parsed ?? {}) as Record<string, unknown>;
}

/** Суммы уходят строкой с двумя знаками: "500.00", а не 500. */
function money(amount: number, currency: string) {
  return { value: amount.toFixed(2), currency };
}

async function createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const payment = await call("/payments", {
    method: "POST",
    // Ключ идемпотентности — id нашей строки платежа: он уникален и уже
    // существует к этому моменту.
    idempotenceKey: input.paymentId,
    body: {
      amount: money(input.amount, input.currency),
      capture: true,
      confirmation: {
        type: "redirect",
        // ЮKassa знает только один адрес возврата и приводит на него и после
        // успеха, и после отказа. Разбирается в том, что случилось, уже
        // страница /support/thanks — по статусу нашей же строки платежа.
        return_url: input.returnUrl,
      },
      description: input.description,
      save_payment_method: input.recurring,
      metadata: { payment_id: input.paymentId, locale: input.locale },
    },
  });

  const confirmation = payment.confirmation as { confirmation_url?: string } | undefined;
  const redirectUrl = confirmation?.confirmation_url;
  const providerPaymentId = payment.id;

  if (typeof redirectUrl !== "string" || typeof providerPaymentId !== "string") {
    throw new Error("ЮKassa не вернула ссылку на оплату.");
  }
  return { redirectUrl, providerPaymentId };
}

/**
 * Автосписание по сохранённому способу оплаты. Подтверждения от человека не
 * требует — оно и было получено при первом платеже.
 *
 * idempotenceKey приходит снаружи (sub:{id}:{yyyy-mm}): это гарантия, что два
 * запуска крона в один месяц не спишут дважды.
 */
export async function chargeSaved(input: {
  paymentMethodId: string;
  amount: number;
  currency: string;
  description: string;
  idempotenceKey: string;
  metadata: Record<string, string>;
}): Promise<{ providerPaymentId: string; status: string }> {
  const payment = await call("/payments", {
    method: "POST",
    idempotenceKey: input.idempotenceKey,
    body: {
      amount: money(input.amount, input.currency),
      capture: true,
      payment_method_id: input.paymentMethodId,
      description: input.description,
      metadata: input.metadata,
    },
  });

  const id = payment.id;
  if (typeof id !== "string") throw new Error("ЮKassa не вернула идентификатор платежа.");
  return { providerPaymentId: id, status: String(payment.status ?? "") };
}

/** Состояние платежа из первых рук. */
export async function lookupPayment(paymentId: string): Promise<Record<string, unknown>> {
  return call(`/payments/${encodeURIComponent(paymentId)}`, { method: "GET" });
}

/**
 * Уведомления ЮKassa не подписаны — ни HMAC, ни секрета в заголовке. Значит,
 * телу запроса верить нельзя вообще: кто угодно может прислать нам
 * «payment.succeeded» на чужой идентификатор.
 *
 * Поэтому из тела берётся только id, а состояние платежа запрашивается у API
 * по Basic-авторизации. Доверяем ответу API, а не тому, что нам принесли.
 */
async function parseWebhook(request: Request): Promise<NormalizedEvent | null> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }

  const notification = readNotification(body);
  if (!notification) return null;

  const payment = await lookupPayment(notification.paymentId);
  return normalizeYooPayment(payment, {
    eventId: notification.eventId,
    refund: notification.refund,
  });
}

export const yookassa: SupportProvider = {
  id: "yookassa",
  createCheckout,
  parseWebhook,
};
