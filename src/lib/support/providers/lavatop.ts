import "server-only";

import { secretMatches } from "@/lib/support/crypto";
import { supportEnv } from "@/lib/support/env";
import { normalizeLavaEvent } from "@/lib/support/providers/lavatop-parse";
import {
  WebhookAuthError,
  type CheckoutInput,
  type CheckoutResult,
  type NormalizedEvent,
  type SupportProvider,
} from "@/lib/support/types";

/**
 * Контур для иностранных карт: под капотом Stripe и PayPal, валюты USD и EUR.
 *
 * Подписки lava.top ведёт сама — списания на её стороне, наш крон их не
 * трогает. Мы только принимаем вебхуки и умеем отменить подписку по API.
 *
 * Продукты («офферы») создаются руками в кабинете lava.top, их идентификаторы
 * приходят из окружения. Обрати внимание: offerId в API — это идентификатор
 * ЦЕНЫ оффера, а не продукта (так в спеке gate.lava.top/docs).
 */

const API = "https://gate.lava.top";

async function call(
  path: string,
  init: { method: "POST" | "DELETE"; body?: unknown },
): Promise<Record<string, unknown> | null> {
  const response = await fetch(`${API}${path}`, {
    method: init.method,
    headers: {
      "X-Api-Key": supportEnv("LAVATOP_API_KEY"),
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Оставляем parsed = null: ниже в ошибку уйдёт сырой текст ответа.
  }

  if (!response.ok) {
    const description = (parsed as { error?: string } | null)?.error ?? text.slice(0, 300);
    throw new Error(`lava.top ${response.status}: ${description}`);
  }
  return (parsed ?? null) as Record<string, unknown> | null;
}

async function createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const invoice = await call("/api/v3/invoice", {
    method: "POST",
    body: {
      email: input.email,
      offerId: supportEnv(
        input.recurring ? "LAVATOP_OFFER_MONTHLY_ID" : "LAVATOP_OFFER_ONE_TIME_ID",
      ),
      currency: input.currency,
      // amount разрешён только для офферов с динамической ценой — это разовый
      // донат. У месячной подписки цена задана в кабинете, и присланная сумма
      // либо будет проигнорирована, либо приведёт к ошибке.
      ...(input.recurring ? {} : { amount: input.amount }),
      // periodicity намеренно не шлём: она уже задана ценой оффера, а второе
      // мнение здесь может с ней разойтись.
      successful_return_url: input.returnUrl,
      failure_return_url: input.cancelUrl,
      cancel_return_url: input.cancelUrl,
    },
  });

  const redirectUrl = invoice?.paymentUrl;
  const providerPaymentId = invoice?.id;

  if (typeof redirectUrl !== "string" || typeof providerPaymentId !== "string") {
    throw new Error("lava.top не вернула ссылку на оплату.");
  }
  return { redirectUrl, providerPaymentId };
}

/**
 * Отмена подписки на стороне lava.top.
 *
 * contractId здесь — родительский контракт (у нас это subscriptions.provider_ref),
 * и почта обязательна: API сверяет, что подписка принадлежит именно ей.
 */
export async function cancelSubscription(
  parentContractId: string,
  email: string,
): Promise<void> {
  const query = new URLSearchParams({ contractId: parentContractId, email });
  await call(`/api/v1/subscriptions?${query.toString()}`, { method: "DELETE" });
}

/**
 * Проверка подлинности вебхука: lava.top присылает X-Api-Key, который мы
 * задали в кабинете. Сравнение постоянного времени — обычное === утекает
 * позицию первого несовпавшего байта через тайминг ответа.
 *
 * Ключ вебхука отдельный от LAVATOP_API_KEY намеренно: тот ходит наружу в
 * наших запросах, этот — только внутрь.
 */
async function parseWebhook(request: Request): Promise<NormalizedEvent | null> {
  const provided = request.headers.get("x-api-key") ?? "";
  if (!secretMatches(provided, supportEnv("LAVATOP_WEBHOOK_KEY"))) {
    throw new WebhookAuthError();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  return normalizeLavaEvent(body);
}

export const lavatop: SupportProvider = {
  id: "lavatop",
  createCheckout,
  parseWebhook,
};
