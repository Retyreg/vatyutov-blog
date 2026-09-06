import { isLocale, type Locale } from "@/lib/i18n";
import {
  MONTHLY_AMOUNT,
  PAYMENT_DESCRIPTION,
  PROVIDER_CURRENCY,
  normalizeAmount,
} from "@/lib/support/config";
import { createPendingPayment, attachProviderPayment, upsertSupporter } from "@/lib/support/db";
import { isProviderId, provider } from "@/lib/support/providers";
import { isProviderReady } from "@/lib/support/readiness";
import type { SupportKind } from "@/lib/support/types";

/**
 * Приём формы поддержки: заводим человека и платёж, идём к провайдеру,
 * отправляем человека на его страницу оплаты.
 *
 * Обычная форма, а не fetch из клиента, и ответ — 303 на провайдера. Через
 * fetch редирект пришёл бы opaque-ответом, и никакой навигации бы не
 * случилось; заодно клиентскому компоненту не нужно уметь ничего, кроме
 * переключателей.
 *
 * Ошибки возвращают человека на /support с кодом в query — тексты живут в
 * i18n, а не здесь.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_MAX = 60;

/**
 * Простейший лимит по IP в памяти процесса.
 *
 * На Vercel у каждого инстанса своя карта, то есть это не защита от
 * распределённой атаки, а защита от случайного цикла и от одного скучающего
 * человека с curl. Ради этого поднимать Redis не нужно.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);

  // Карта не должна расти бесконечно на долгоживущем инстансе.
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((at) => now - at >= WINDOW_MS)) hits.delete(key);
    }
  }
  return recent.length > MAX_PER_WINDOW;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

function back(origin: string, locale: Locale, error: string): Response {
  return Response.redirect(`${origin}/${locale}/support?error=${error}`, 303);
}

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const localeRaw = field(form, "locale");
  const locale: Locale = isLocale(localeRaw) ? localeRaw : "en";

  if (rateLimited(clientIp(request))) return back(origin, locale, "rate");

  const providerId = field(form, "provider");
  if (!isProviderId(providerId)) return back(origin, locale, "provider");
  // Форму без залитых ключей страница и не покажет, но маршрут — не страница:
  // POST сюда можно отправить напрямую. Проверяем сами, иначе запрос дойдёт до
  // supportEnv и упадёт исключением там, где хватает понятной ошибки формы.
  if (!isProviderReady(providerId)) return back(origin, locale, "provider");

  const recurring = field(form, "recurring") === "monthly";
  const currency = PROVIDER_CURRENCY[providerId];

  // У подписки сумма не выбирается: она задана в конфиге, а у lava.top ещё и
  // ценой оффера. Принимать её из формы значило бы дать выбрать не ту.
  const amount = recurring
    ? MONTHLY_AMOUNT[currency]
    : normalizeAmount(field(form, "amount"), currency);
  if (amount === null) return back(origin, locale, "amount");

  const email = field(form, "email");
  if (!EMAIL.test(email) || email.length > 254) return back(origin, locale, "email");

  // Имя на стену благодарности. Переводы строк убираем: это одна строка в
  // списке, а не текст.
  const displayNameRaw = field(form, "display_name").replace(/\s+/g, " ").slice(0, NAME_MAX);
  const isPublic = form.get("is_public") === "on" && displayNameRaw.length > 0;
  const displayName = displayNameRaw || null;

  const kind: SupportKind = recurring ? "subscription_initial" : "one_time";

  try {
    const supporterId = await upsertSupporter({ email, displayName, isPublic });
    const paymentId = await createPendingPayment({
      provider: providerId,
      supporterId,
      kind,
      amount,
      currency,
      locale,
    });

    const checkout = await provider(providerId).createCheckout({
      amount,
      currency,
      recurring,
      email,
      locale,
      paymentId,
      // Адреса строим от текущего origin, а не от NEXT_PUBLIC_SITE_URL: иначе
      // превью-деплой возвращал бы человека в прод.
      returnUrl: `${origin}/${locale}/support/thanks?p=${paymentId}`,
      cancelUrl: `${origin}/${locale}/support/canceled`,
      description: PAYMENT_DESCRIPTION,
    });

    await attachProviderPayment(paymentId, checkout.providerPaymentId);
    return Response.redirect(checkout.redirectUrl, 303);
  } catch (error) {
    // Сообщение провайдера в лог, человеку — общий текст: в нём может быть
    // что угодно, вплоть до кусков нашего запроса.
    console.error("[support/checkout]", error);
    return back(origin, locale, "provider_failed");
  }
}
