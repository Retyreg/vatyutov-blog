import type { SupportProviderId } from "@/lib/support/types";

/**
 * Правило «какие контуры готовы принимать деньги». Чистая функция от набора
 * переменных — без process.env и без server-only, чтобы её можно было прогнать
 * тестами во всех состояниях, а не только в том, которое случилось на сборке.
 *
 * Флаг здесь не отдельная переменная, которую надо не забыть переключить, а сам
 * факт наличия ключей: форма без них всё равно нерабочая — человек нажмёт
 * «Поддержать» и получит «платёжная система не ответила». Условие «показывать
 * форму» и условие «форма работает» — это одно условие, и держать их отдельно
 * значит однажды разъехаться.
 */

export type SupportEnv = Record<string, string | undefined>;

function has(env: SupportEnv, ...names: string[]): boolean {
  return names.every((name) => (env[name] ?? "").trim() !== "");
}

export function readinessFrom(env: SupportEnv): SupportProviderId[] {
  // Рубильник на случай, когда ключи есть, а принимать платежи нельзя:
  // провайдер лежит, идёт разбирательство, что угодно.
  if (["0", "false", "off"].includes((env.SUPPORT_ENABLED ?? "").trim().toLowerCase())) {
    return [];
  }

  // Ссылку управления подпиской и шифрование почты нечем сделать без этих
  // двух — а без них любой платёж оставит после себя нерасшифровываемую строку
  // и подписку, которую человек не сможет отменить. Это условие общее для
  // обоих контуров, поэтому проверяется раньше них.
  if (!has(env, "SUPPORT_TOKEN_SECRET", "PII_ENCRYPTION_KEY")) return [];

  const providers: SupportProviderId[] = [];
  if (has(env, "YOOKASSA_SHOP_ID", "YOOKASSA_SECRET_KEY")) providers.push("yookassa");
  // lava.top не работает без идентификаторов офферов: без них createCheckout
  // просто не из чего собрать. Поэтому они в том же условии, что и ключ.
  if (has(env, "LAVATOP_API_KEY", "LAVATOP_OFFER_ONE_TIME_ID", "LAVATOP_OFFER_MONTHLY_ID")) {
    providers.push("lavatop");
  }
  return providers;
}
