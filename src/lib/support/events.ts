import "server-only";

import {
  createSubscription,
  findSucceededPaymentByAmount,
  findSupporterByEmail,
  getLiveSubscriptionByRef,
  getLiveSubscriptionBySupporter,
  getPaymentByProviderId,
  getSubscriptionById,
  insertKnownPayment,
  updatePayment,
  updateSubscription,
  type PaymentRow,
} from "@/lib/support/db";
import { MAX_FAILED_CHARGES, nextChargeAt } from "@/lib/support/schedule";
import type { NormalizedEvent } from "@/lib/support/types";

/**
 * Что делать с нормализованным событием провайдера. Общая для обоих вебхуков
 * процедура: провайдеры разные, а последствия события — одни и те же.
 *
 * Ничего не бросает наружу без нужды и возвращает строку-отчёт: маршрут кладёт
 * её в webhook_events.error, если разобраться не удалось. Потерять платёж
 * молча хуже, чем сохранить след с пометкой «разобрать руками».
 */
export type ApplyResult = { ok: true; note?: string } | { ok: false; note: string };

export async function applyEvent(event: NormalizedEvent): Promise<ApplyResult> {
  // 1. Отмена подписки. Платежа за собой не тянет — только закрывает подписку.
  if (event.cancelsSubscription) {
    const closed = await closeSubscription(event);
    // Возврат может одновременно означать и отмену подписки, поэтому здесь
    // не выходим, а идём дальше разбираться с деньгами.
    if (event.status !== "refunded") {
      return closed
        ? { ok: true }
        : { ok: true, note: "Подписка уже была закрыта или не найдена." };
    }
  }

  // 2. Возврат и чарджбек.
  if (event.status === "refunded") return applyRefund(event);

  // 3. Обычный платёж: разовый, первый по подписке или продление.
  const existing = event.providerPaymentId
    ? await getPaymentByProviderId(event.provider, event.providerPaymentId)
    : null;

  const payment = existing ?? (await adoptUnknownPayment(event));
  if (!payment) {
    return {
      ok: false,
      note: "Платёж провайдера не сопоставлен: нет ни нашей строки, ни подписки, ни известной почты.",
    };
  }

  await updatePayment(payment.id, { status: event.status, raw: event.raw });

  if (event.status === "succeeded") return applySucceeded(payment, event);
  if (event.status === "canceled") return applyFailed(payment);
  return { ok: true };
}

// ------------------------------------------------------------------ отмена

/**
 * Ищем подписку двумя способами, и это не перестраховка.
 *
 * У нас provider_ref подписки lava.top — идентификатор ПЕРВОГО контракта. А в
 * примере события subscription.cancelled из её спеки contractId совпадает с
 * контрактом последнего платежа, а не с первым. То есть поиск по ссылке может
 * законно ничего не найти — и тогда единственная ниточка к подписке — почта
 * покупателя, которая в этом событии есть.
 *
 * Ошибиться здесь дорого: не закрытая у нас подписка ЮKassa продолжит
 * списывать деньги по расписанию.
 */
async function closeSubscription(event: NormalizedEvent): Promise<boolean> {
  const ref = event.subscriptionRef ?? event.providerPaymentId;

  const byRef = ref ? await getLiveSubscriptionByRef(event.provider, ref) : null;
  const supporter = !byRef && event.email ? await findSupporterByEmail(event.email) : null;
  const subscription =
    byRef ??
    (supporter ? await getLiveSubscriptionBySupporter(event.provider, supporter.id) : null);

  if (!subscription) return false;

  await updateSubscription(subscription.id, {
    status: "canceled",
    canceled_at: new Date().toISOString(),
    next_charge_at: null,
  });
  return true;
}

// ----------------------------------------------------------------- возврат

/**
 * У ЮKassa возврат приходит с идентификатором платежа, у lava.top — только с
 * почтой и суммой. Отсюда две ветки поиска.
 */
async function applyRefund(event: NormalizedEvent): Promise<ApplyResult> {
  if (event.providerPaymentId) {
    const payment = await getPaymentByProviderId(event.provider, event.providerPaymentId);
    if (!payment) return { ok: false, note: "Возврат по неизвестному платежу." };
    await updatePayment(payment.id, { status: "refunded", raw: event.raw });
    return { ok: true };
  }

  if (!event.email || event.amount === null || event.currency === null) {
    return { ok: false, note: "Возврат без ссылки на платёж: нет почты или суммы." };
  }

  const supporter = await findSupporterByEmail(event.email);
  if (!supporter) return { ok: false, note: "Возврат по неизвестному адресу почты." };

  // Возврат может нести флаг «подписка тоже отменена», и это единственная
  // ниточка к ней: ссылки на контракт в таком payload нет вовсе.
  if (event.cancelsSubscription) {
    const subscription = await getLiveSubscriptionBySupporter(event.provider, supporter.id);
    if (subscription) {
      await updateSubscription(subscription.id, {
        status: "canceled",
        canceled_at: new Date().toISOString(),
        next_charge_at: null,
      });
    }
  }

  const payment = await findSucceededPaymentByAmount({
    provider: event.provider,
    supporterId: supporter.id,
    amount: event.amount,
    currency: event.currency,
  });
  if (!payment) {
    return {
      ok: false,
      note: "Возврат принят, но подходящий успешный платёж не найден — нужно отметить руками.",
    };
  }

  await updatePayment(payment.id, { status: "refunded", raw: event.raw });
  return { ok: true };
}

// ---------------------------------------------------------------- платежи

/**
 * Платёж, счёт по которому мы не выставляли: продление подписки, списанное
 * lava.top самостоятельно. Пытаемся привязать его к подписке, а если её нет —
 * хотя бы к человеку по адресу почты.
 */
async function adoptUnknownPayment(event: NormalizedEvent): Promise<PaymentRow | null> {
  if (!event.providerPaymentId || event.amount === null || event.currency === null) return null;

  const subscription = event.subscriptionRef
    ? await getLiveSubscriptionByRef(event.provider, event.subscriptionRef)
    : null;

  const supporterId =
    subscription?.supporter_id ??
    (event.email ? (await findSupporterByEmail(event.email))?.id : undefined);
  if (!supporterId) return null;

  return await insertKnownPayment({
    provider: event.provider,
    providerPaymentId: event.providerPaymentId,
    supporterId,
    subscriptionId: subscription?.id ?? null,
    kind: subscription
      ? "subscription_renewal"
      : event.recurring
        ? "subscription_initial"
        : "one_time",
    amount: event.amount,
    currency: event.currency,
    status: "pending",
    // Локаль неизвестна: счёт выставляли не мы. Такое бывает только у
    // lava.top — контура для иностранных карт, — поэтому en.
    locale: "en",
    raw: event.raw,
  });
}

async function applySucceeded(
  payment: PaymentRow,
  event: NormalizedEvent,
): Promise<ApplyResult> {
  const now = new Date();

  if (payment.kind === "one_time") return { ok: true };

  // Первый платёж подписки: заводим подписку, если её ещё нет.
  if (payment.kind === "subscription_initial") {
    // У ЮKassa ссылка на подписку — id сохранённого способа оплаты. У lava.top
    // родителем становится сам первый контракт, и присылать его отдельным
    // полем ей незачем — берём идентификатор платежа.
    const ref = event.subscriptionRef ?? event.providerPaymentId;
    if (!ref) {
      return {
        ok: false,
        note: "Первый платёж подписки прошёл, но провайдер не дал ссылки для продлений.",
      };
    }

    const existing = await getLiveSubscriptionByRef(payment.provider, ref);
    if (existing) {
      await updatePayment(payment.id, { subscription_id: existing.id });
      return { ok: true };
    }

    const subscriptionId = await createSubscription({
      supporterId: payment.supporter_id,
      provider: payment.provider,
      providerRef: ref,
      amount: Number(payment.amount),
      currency: payment.currency,
      // Списывать по расписанию нужно только ЮKassa: рекуррент lava.top
      // ведёт сама, и наша дата с её датой всё равно разошлась бы.
      nextChargeAt:
        payment.provider === "yookassa" ? nextChargeAt(now, now).toISOString() : null,
    });
    await updatePayment(payment.id, { subscription_id: subscriptionId });
    return { ok: true };
  }

  // Продление прошло: сдвигаем дату и обнуляем счётчик неудач.
  const subscription = payment.subscription_id
    ? await getSubscriptionById(payment.subscription_id)
    : event.subscriptionRef
      ? await getLiveSubscriptionByRef(payment.provider, event.subscriptionRef)
      : null;
  if (!subscription) return { ok: true, note: "Продление без подписки — сдвигать нечего." };

  await updateSubscription(subscription.id, {
    status: "active",
    failed_charges: 0,
    next_charge_at:
      subscription.provider === "yookassa"
        ? nextChargeAt(
            subscription.next_charge_at ? new Date(subscription.next_charge_at) : now,
            now,
          ).toISOString()
        : null,
  });
  return { ok: true };
}

async function applyFailed(payment: PaymentRow): Promise<ApplyResult> {
  if (payment.kind !== "subscription_renewal" || !payment.subscription_id) {
    return { ok: true };
  }
  return noteFailedCharge(payment.subscription_id);
}

/**
 * Неудачное списание. Три подряд — и подписка закрывается: дальше это уже не
 * «карта не прошла», а «человек ушёл», и долбиться в неё каждый месяц значит
 * копить отказы у эквайера.
 *
 * Экспортируется, потому что зовётся из двух мест: вебхука (провайдер сообщил
 * об отказе) и крона (запрос на списание вообще не прошёл).
 */
export async function noteFailedCharge(subscriptionId: string): Promise<ApplyResult> {
  const subscription = await getSubscriptionById(subscriptionId);
  if (!subscription) return { ok: true };

  const failed = subscription.failed_charges + 1;
  if (failed >= MAX_FAILED_CHARGES) {
    await updateSubscription(subscription.id, {
      status: "canceled",
      canceled_at: new Date().toISOString(),
      failed_charges: failed,
      next_charge_at: null,
    });
    return { ok: true, note: `Подписка закрыта после ${failed} неудачных списаний подряд.` };
  }

  await updateSubscription(subscription.id, {
    status: "past_due",
    failed_charges: failed,
    // Следующая попытка — в следующем месяце: ключ идемпотентности ЮKassa
    // всё равно не даст повторить списание внутри текущего.
    next_charge_at: nextChargeAt(
      subscription.next_charge_at ? new Date(subscription.next_charge_at) : new Date(),
      new Date(),
    ).toISOString(),
  });
  return { ok: true };
}
