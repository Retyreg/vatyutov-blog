import { PAYMENT_DESCRIPTION } from "@/lib/support/config";
import { secretMatches } from "@/lib/support/crypto";
import {
  attachProviderPayment,
  createPendingPayment,
  findRenewalSince,
  listDueSubscriptions,
} from "@/lib/support/db";
import { noteFailedCharge } from "@/lib/support/events";
import { chargeSaved } from "@/lib/support/providers/yookassa";
import { chargeIdempotenceKey } from "@/lib/support/schedule";

/**
 * Ежедневное автосписание по подпискам ЮKassa.
 *
 * Только ЮKassa: у lava.top рекуррент на её стороне, и лезть туда нам нечем и
 * незачем.
 *
 * Запускается Vercel Cron раз в сутки (vercel.json, 06:00 UTC). Hobby-план
 * больше одного запуска в сутки не даёт, и этого достаточно: списание нужно
 * раз в месяц, а суточная сетка — просто зернистость.
 *
 * Итог списания сюда не приходит: платёж создаётся в статусе pending, а
 * доводит его до succeeded или canceled вебхук. Так у обоих контуров ровно
 * один путь изменения состояния — событие провайдера.
 */

/** Пропускаем подписку, если попытка в этом месяце уже была. */
function startOfMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    // Без секрета эндпоинт, снимающий деньги, открыт всему интернету.
    return Response.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  }
  if (!secretMatches(request.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = new Date();
  const since = startOfMonth(now);
  const due = await listDueSubscriptions(now);

  let charged = 0;
  let skipped = 0;
  let failed = 0;

  for (const subscription of due) {
    try {
      if (await findRenewalSince(subscription.id, since)) {
        skipped += 1;
        continue;
      }

      const paymentId = await createPendingPayment({
        provider: "yookassa",
        supporterId: subscription.supporter_id,
        subscriptionId: subscription.id,
        kind: "subscription_renewal",
        amount: Number(subscription.amount),
        currency: subscription.currency,
        // Подписки ЮKassa оформляются с русской страницы; локаль здесь нужна
        // только для отчётов в админке.
        locale: "ru",
      });

      const result = await chargeSaved({
        paymentMethodId: subscription.provider_ref,
        amount: Number(subscription.amount),
        currency: subscription.currency,
        description: PAYMENT_DESCRIPTION,
        idempotenceKey: chargeIdempotenceKey(subscription.id, now),
        metadata: { payment_id: paymentId, subscription_id: subscription.id },
      });

      await attachProviderPayment(paymentId, result.providerPaymentId);
      charged += 1;
    } catch (error) {
      // Сюда попадает отказ самого запроса: сеть, невалидный способ оплаты,
      // отозванная карта. Это такое же неудачное списание, как и отказ,
      // пришедший вебхуком, — и считается в тот же счётчик.
      console.error(`[cron/charge] подписка ${subscription.id}`, error);
      await noteFailedCharge(subscription.id).catch(() => {});
      failed += 1;
    }
  }

  return Response.json({ ok: true, due: due.length, charged, skipped, failed });
}

/** Явно, чтобы никакой слой кэша не подменил результат списания. */
export const dynamic = "force-dynamic";
