import "server-only";

import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import { adminEnv } from "@/lib/admin/env";
import { withRetry } from "@/lib/fetch-retry";
import type { Locale } from "@/lib/i18n";
import { FALLBACK_REVALIDATE_SECONDS, SUPPORT_CACHE_TAG } from "@/lib/supabase";
import { emailHash, encryptEmail } from "@/lib/support/crypto";
import type {
  PaymentStatus,
  SubscriptionStatus,
  SupportCurrency,
  SupportKind,
  SupportProviderId,
} from "@/lib/support/types";

/**
 * Доступ к таблицам поддержки. Два клиента с разными правами:
 *
 * supportClient()  — анон-ключ, читает только blog.supporters_public и
 *                    blog.support_stats(); больше ему ничего и не выдано.
 * supportDb()      — сервисный ключ, всё остальное. Только из server-only
 *                    модулей и маршрутов.
 *
 * Отдельная фабрика для чтения, а не blogClient(), из-за тега кэша: в
 * blogClient() зашит blog:posts, и данные поддержки, прочитанные через него,
 * сбрасывались бы при сохранении статьи и НЕ сбрасывались бы вебхуком —
 * ровно наоборот тому, что нужно.
 */

function publicEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} не задана. Пропиши её в .env.local локально и в Vercel → Environment Variables.`,
    );
  }
  return value;
}

export function supportClient() {
  return createClient(
    publicEnv("NEXT_PUBLIC_SUPABASE_URL"),
    publicEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      db: { schema: "blog" },
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        // Повтор при 502/503/504 — см. fetch-retry.ts. Клиент только читает
        // (в том числе rpc support_stats — она STABLE), повтор безопасен.
        fetch: withRetry((input, init) =>
          fetch(input, {
            ...init,
            next: { tags: [SUPPORT_CACHE_TAG], revalidate: FALLBACK_REVALIDATE_SECONDS },
          }),
        ),
      },
    },
  );
}

export function supportDb() {
  return createClient(
    publicEnv("NEXT_PUBLIC_SUPABASE_URL"),
    adminEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      db: { schema: "blog" },
      auth: { persistSession: false, autoRefreshToken: false },
      // Деньги нельзя читать из кэша: вебхук и крон должны видеть строку в том
      // виде, в каком она есть прямо сейчас.
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    },
  );
}

// ------------------------------------------------------------------- типы

export type SupporterRow = {
  id: string;
  email_hash: string;
  email_enc: string;
  display_name: string | null;
  is_public: boolean;
  created_at: string;
};

export type PaymentRow = {
  id: string;
  provider: SupportProviderId;
  provider_payment_id: string;
  supporter_id: string;
  subscription_id: string | null;
  kind: SupportKind;
  amount: string;
  currency: SupportCurrency;
  status: PaymentStatus;
  locale: Locale;
  raw: unknown;
  created_at: string;
  updated_at: string;
};

export type SubscriptionRow = {
  id: string;
  supporter_id: string;
  provider: SupportProviderId;
  provider_ref: string;
  amount: string;
  currency: SupportCurrency;
  status: SubscriptionStatus;
  next_charge_at: string | null;
  failed_charges: number;
  canceled_at: string | null;
  created_at: string;
  updated_at: string;
};

const PAYMENT_FIELDS =
  "id,provider,provider_payment_id,supporter_id,subscription_id,kind,amount,currency,status,locale,raw,created_at,updated_at";
const SUBSCRIPTION_FIELDS =
  "id,supporter_id,provider,provider_ref,amount,currency,status,next_charge_at,failed_charges,canceled_at,created_at,updated_at";

function fail(what: string, message: string): never {
  throw new Error(`${what}: ${message}`);
}

// ------------------------------------------------------- публичное чтение

/**
 * Числа для страницы поддержки. Сумм здесь нет и не будет — только люди.
 *
 * Ошибка чтения не роняет страницу, а даёт нули. Это не глушение проблем, а
 * порядок выкатки: миграцию 0007 применяют отдельно и позже кода, и сборка
 * статической /support не должна падать из-за того, что функции в базе ещё
 * нет. Счётчик — украшение, форма — суть; терять вторую из-за первого нельзя.
 */
export async function getSupportStats(): Promise<{
  supporters: number;
  subscriptions: number;
}> {
  const { data, error } = await supportClient().rpc("support_stats");
  if (error) {
    console.warn(`[support] счётчик недоступен: ${error.message}`);
    return { supporters: 0, subscriptions: 0 };
  }

  // Функция объявлена как returns table — PostgREST отдаёт массив из одной строки.
  const row = (Array.isArray(data) ? data[0] : data) as
    | { supporters_count: number | string; active_subscriptions: number | string }
    | undefined;

  return {
    supporters: Number(row?.supporters_count ?? 0),
    subscriptions: Number(row?.active_subscriptions ?? 0),
  };
}

/**
 * Стена благодарности. Вьюха уже отфильтровала тех, кто не разрешил показывать
 * имя и чей платёж не прошёл. Пустой список при ошибке — по той же причине,
 * что и нули выше.
 */
export async function listPublicSupporters(
  limit = 200,
): Promise<{ display_name: string; created_at: string }[]> {
  const { data, error } = await supportClient()
    .from("supporters_public")
    .select("display_name,created_at")
    // Порядок задан и во вьюхе, но полагаться на него нельзя: PostgREST шлёт
    // свой SELECT ... LIMIT поверх неё, а сортировка внутри вьюхи такой запрос
    // ни к чему не обязывает — вернуться могут произвольные 200 строк.
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.warn(`[support] стена благодарности недоступна: ${error.message}`);
    return [];
  }
  return (data ?? []) as { display_name: string; created_at: string }[];
}

// --------------------------------------------------------------- люди

/**
 * Человек по адресу почты: заводит строку или обновляет существующую.
 *
 * Последняя отправка формы выигрывает целиком. Это не небрежность: если во
 * второй раз имя не вписали и галочку не поставили, самое честное прочтение —
 * «в этот раз меня показывать не надо», а не «оставь как было».
 *
 * email_enc перешифровывается каждый раз (новый IV) — это нормально для GCM и
 * заодно даёт ротацию без отдельной процедуры.
 */
export async function upsertSupporter(input: {
  email: string;
  displayName: string | null;
  isPublic: boolean;
}): Promise<string> {
  const { data, error } = await supportDb()
    .from("supporters")
    .upsert(
      {
        email_hash: emailHash(input.email),
        email_enc: encryptEmail(input.email),
        display_name: input.displayName,
        is_public: input.isPublic,
      },
      { onConflict: "email_hash" },
    )
    .select("id")
    .single();
  if (error) fail("Не удалось сохранить поддержавшего", error.message);
  return (data as { id: string }).id;
}

/**
 * Найти человека по адресу, ничего в нём не меняя.
 *
 * Отдельно от upsertSupporter не для красоты: у вебхука нет ни имени, ни
 * галочки согласия, и upsert затёр бы их пустыми значениями — человек тихо
 * исчез бы со стены благодарности после собственного продления подписки.
 */
export async function findSupporterByEmail(email: string): Promise<SupporterRow | null> {
  const { data, error } = await supportDb()
    .from("supporters")
    .select("id,email_hash,email_enc,display_name,is_public,created_at")
    .eq("email_hash", emailHash(email))
    .maybeSingle();
  if (error) fail("Не удалось найти поддержавшего", error.message);
  return (data as SupporterRow | null) ?? null;
}

export async function getSupporter(id: string): Promise<SupporterRow | null> {
  const { data, error } = await supportDb()
    .from("supporters")
    .select("id,email_hash,email_enc,display_name,is_public,created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) fail("Не удалось прочитать поддержавшего", error.message);
  return (data as SupporterRow | null) ?? null;
}

// ------------------------------------------------------------- платежи

/**
 * Строка платежа до похода к провайдеру.
 *
 * id генерируем сами, а не ждём от базы: он же уходит ключом идемпотентности в
 * ЮKassa и в метаданные обоих провайдеров, то есть нужен до вставки.
 * provider_payment_id временно заполнен меткой local:… — колонка NOT NULL, а
 * настоящий идентификатор появится только в ответе провайдера. Если поход
 * сорвётся, строка так и останется pending с меткой: это верная запись о том,
 * что человек нажал кнопку, а счёт не создался.
 */
export async function createPendingPayment(input: {
  provider: SupportProviderId;
  supporterId: string;
  subscriptionId?: string | null;
  kind: SupportKind;
  amount: number;
  currency: SupportCurrency;
  locale: Locale;
}): Promise<string> {
  const id = randomUUID();
  const { error } = await supportDb().from("payments").insert({
    id,
    provider: input.provider,
    provider_payment_id: `local:${id}`,
    supporter_id: input.supporterId,
    subscription_id: input.subscriptionId ?? null,
    kind: input.kind,
    amount: input.amount,
    currency: input.currency,
    status: "pending",
    locale: input.locale,
  });
  if (error) fail("Не удалось создать платёж", error.message);
  return id;
}

/** Настоящий идентификатор провайдера вместо метки local:…. */
export async function attachProviderPayment(
  paymentId: string,
  providerPaymentId: string,
): Promise<void> {
  const { error } = await supportDb()
    .from("payments")
    .update({ provider_payment_id: providerPaymentId })
    .eq("id", paymentId);
  if (error) fail("Не удалось связать платёж с провайдером", error.message);
}

export async function getPaymentById(id: string): Promise<PaymentRow | null> {
  const { data, error } = await supportDb()
    .from("payments")
    .select(PAYMENT_FIELDS)
    .eq("id", id)
    .maybeSingle();
  if (error) fail("Не удалось прочитать платёж", error.message);
  return (data as PaymentRow | null) ?? null;
}

export async function getPaymentByProviderId(
  provider: SupportProviderId,
  providerPaymentId: string,
): Promise<PaymentRow | null> {
  const { data, error } = await supportDb()
    .from("payments")
    .select(PAYMENT_FIELDS)
    .eq("provider", provider)
    .eq("provider_payment_id", providerPaymentId)
    .maybeSingle();
  if (error) fail("Не удалось прочитать платёж", error.message);
  return (data as PaymentRow | null) ?? null;
}

/**
 * Последний успешный платёж человека на такую сумму.
 *
 * Нужен ровно для одного случая: возврат и чарджбек lava.top не содержат
 * ссылки на контракт — только почту, сумму и валюту (проверено по спеке).
 * Ищем самый свежий подходящий; если не нашли, обработчик честно пишет это в
 * webhook_events, а не отмечает наугад чужой платёж возвращённым.
 */
export async function findSucceededPaymentByAmount(input: {
  provider: SupportProviderId;
  supporterId: string;
  amount: number;
  currency: SupportCurrency;
}): Promise<PaymentRow | null> {
  const { data, error } = await supportDb()
    .from("payments")
    .select(PAYMENT_FIELDS)
    .eq("provider", input.provider)
    .eq("supporter_id", input.supporterId)
    .eq("currency", input.currency)
    .eq("amount", input.amount)
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) fail("Не удалось найти платёж для возврата", error.message);
  return ((data ?? [])[0] as PaymentRow | undefined) ?? null;
}

/**
 * Была ли уже попытка продлить эту подписку в текущем месяце.
 *
 * Крон ходит каждые сутки, а списывать нужно раз в месяц. Ключ идемпотентности
 * ЮKassa (sub:{id}:{yyyy-mm}) не даст списать дважды, но без этой проверки
 * каждый суточный прогон создавал бы новую строку платежа, которой потом
 * присваивался бы тот же идентификатор провайдера — и упирался бы в
 * уникальность (provider, provider_payment_id).
 */
export async function findRenewalSince(
  subscriptionId: string,
  since: Date,
): Promise<PaymentRow | null> {
  const { data, error } = await supportDb()
    .from("payments")
    .select(PAYMENT_FIELDS)
    .eq("subscription_id", subscriptionId)
    .eq("kind", "subscription_renewal")
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) fail("Не удалось проверить попытки продления", error.message);
  return ((data ?? [])[0] as PaymentRow | undefined) ?? null;
}

export async function updatePayment(
  id: string,
  patch: {
    status?: PaymentStatus;
    subscription_id?: string | null;
    raw?: unknown;
    amount?: number;
    currency?: SupportCurrency;
  },
): Promise<void> {
  const { error } = await supportDb().from("payments").update(patch).eq("id", id);
  if (error) fail("Не удалось обновить платёж", error.message);
}

/**
 * Платёж, о котором мы узнали только из вебхука: продление подписки lava.top
 * списывает сама, счёт у себя мы не создавали.
 */
export async function insertKnownPayment(input: {
  provider: SupportProviderId;
  providerPaymentId: string;
  supporterId: string;
  subscriptionId: string | null;
  kind: SupportKind;
  amount: number;
  currency: SupportCurrency;
  status: PaymentStatus;
  locale: Locale;
  raw: unknown;
}): Promise<PaymentRow> {
  const { data, error } = await supportDb()
    .from("payments")
    .insert({
      provider: input.provider,
      provider_payment_id: input.providerPaymentId,
      supporter_id: input.supporterId,
      subscription_id: input.subscriptionId,
      kind: input.kind,
      amount: input.amount,
      currency: input.currency,
      status: input.status,
      locale: input.locale,
      raw: input.raw,
    })
    .select(PAYMENT_FIELDS)
    .single();
  if (error) fail("Не удалось записать платёж провайдера", error.message);
  return data as PaymentRow;
}

// ------------------------------------------------------------ подписки

export async function getSubscriptionById(id: string): Promise<SubscriptionRow | null> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .select(SUBSCRIPTION_FIELDS)
    .eq("id", id)
    .maybeSingle();
  if (error) fail("Не удалось прочитать подписку", error.message);
  return (data as SubscriptionRow | null) ?? null;
}

/** Живая подписка по идентификатору на стороне провайдера. */
export async function getLiveSubscriptionByRef(
  provider: SupportProviderId,
  providerRef: string,
): Promise<SubscriptionRow | null> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .select(SUBSCRIPTION_FIELDS)
    .eq("provider", provider)
    .eq("provider_ref", providerRef)
    .neq("status", "canceled")
    .maybeSingle();
  if (error) fail("Не удалось прочитать подписку", error.message);
  return (data as SubscriptionRow | null) ?? null;
}

/**
 * Живая подписка человека у этого провайдера.
 *
 * Нужна там, где события провайдера не содержат ссылки на контракт: возврат
 * lava.top с флагом subscription_cancelled приходит только с почтой, а
 * подписку закрывать надо.
 */
export async function getLiveSubscriptionBySupporter(
  provider: SupportProviderId,
  supporterId: string,
): Promise<SubscriptionRow | null> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .select(SUBSCRIPTION_FIELDS)
    .eq("provider", provider)
    .eq("supporter_id", supporterId)
    .neq("status", "canceled")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) fail("Не удалось прочитать подписку", error.message);
  return ((data ?? [])[0] as SubscriptionRow | undefined) ?? null;
}

export async function createSubscription(input: {
  supporterId: string;
  provider: SupportProviderId;
  providerRef: string;
  amount: number;
  currency: SupportCurrency;
  nextChargeAt: string | null;
}): Promise<string> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .insert({
      supporter_id: input.supporterId,
      provider: input.provider,
      provider_ref: input.providerRef,
      amount: input.amount,
      currency: input.currency,
      status: "active",
      next_charge_at: input.nextChargeAt,
    })
    .select("id")
    .single();
  if (error) fail("Не удалось создать подписку", error.message);
  return (data as { id: string }).id;
}

export async function updateSubscription(
  id: string,
  patch: {
    status?: SubscriptionStatus;
    next_charge_at?: string | null;
    failed_charges?: number;
    canceled_at?: string | null;
  },
): Promise<void> {
  const { error } = await supportDb().from("subscriptions").update(patch).eq("id", id);
  if (error) fail("Не удалось обновить подписку", error.message);
}

/** Кого пора списывать. Только ЮKassa: у lava.top рекуррент на её стороне. */
export async function listDueSubscriptions(now: Date): Promise<SubscriptionRow[]> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .select(SUBSCRIPTION_FIELDS)
    .eq("provider", "yookassa")
    .in("status", ["active", "past_due"])
    .lte("next_charge_at", now.toISOString())
    .order("next_charge_at", { ascending: true });
  if (error) fail("Не удалось прочитать подписки к списанию", error.message);
  return (data ?? []) as SubscriptionRow[];
}

// ------------------------------------------------------ события вебхуков

/**
 * Первый шаг обработки любого вебхука: записать событие.
 *
 * false — такое событие уже приходило, обрабатывать второй раз нельзя.
 * Уникальность (provider, event_id) в базе, а не проверка «а нет ли такого» —
 * потому что два ретрая провайдера могут прийти одновременно и проверка
 * чтением их обоих пропустит.
 */
export async function recordWebhookEvent(
  provider: SupportProviderId,
  eventId: string,
  payload: unknown,
): Promise<boolean> {
  const { data, error } = await supportDb()
    .from("webhook_events")
    .upsert(
      { provider, event_id: eventId, payload },
      { onConflict: "provider,event_id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) fail("Не удалось записать событие вебхука", error.message);
  return (data ?? []).length > 0;
}

/** Отметка «обработано» или «сломалось вот на чём». */
export async function finishWebhookEvent(
  provider: SupportProviderId,
  eventId: string,
  error?: string,
): Promise<void> {
  await supportDb()
    .from("webhook_events")
    .update({ processed_at: new Date().toISOString(), error: error ?? null })
    .eq("provider", provider)
    .eq("event_id", eventId);
}

// --------------------------------------------------------------- админка

export type AdminPaymentRow = PaymentRow & {
  supporters: { display_name: string | null; email_enc: string } | null;
};

export async function listPaymentsForAdmin(limit = 200): Promise<AdminPaymentRow[]> {
  const { data, error } = await supportDb()
    .from("payments")
    .select(`${PAYMENT_FIELDS},supporters(display_name,email_enc)`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) fail("Не удалось прочитать платежи", error.message);
  return (data ?? []) as unknown as AdminPaymentRow[];
}

export type AdminSubscriptionRow = SubscriptionRow & {
  supporters: { display_name: string | null; email_enc: string } | null;
};

export async function listSubscriptionsForAdmin(
  limit = 200,
): Promise<AdminSubscriptionRow[]> {
  const { data, error } = await supportDb()
    .from("subscriptions")
    .select(`${SUBSCRIPTION_FIELDS},supporters(display_name,email_enc)`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) fail("Не удалось прочитать подписки", error.message);
  return (data ?? []) as unknown as AdminSubscriptionRow[];
}
