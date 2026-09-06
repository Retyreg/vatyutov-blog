import type { Locale } from "@/lib/i18n";
import type { SupportCurrency, SupportProviderId } from "@/lib/support/types";

/**
 * Все числа и константы поддержки в одном месте: суммы правятся чаще, чем
 * логика, и искать их по десяти файлам не нужно.
 *
 * Этот модуль импортируется и клиентским компонентом формы — здесь не должно
 * появиться ни одного секрета и ни одного серверного импорта.
 */

/** Пресеты кнопок. Произвольную сумму человек всё равно может вписать сам. */
export const PRESETS: Record<SupportCurrency, number[]> = {
  RUB: [200, 500, 1000],
  USD: [5, 10, 25],
  EUR: [5, 10, 25],
};

/** Ежемесячная поддержка — одна сумма, без выбора: выбор здесь только мешает. */
export const MONTHLY_AMOUNT: Record<SupportCurrency, number> = {
  RUB: 300,
  USD: 5,
  EUR: 5,
};

/** Ниже этого комиссия провайдера съедает платёж целиком. */
export const MIN_AMOUNT: Record<SupportCurrency, number> = {
  RUB: 100,
  USD: 2,
  EUR: 2,
};

/**
 * Потолок. В ТЗ его нет, но эндпоинт публичный: без верхней границы опечатка
 * в поле суммы приводит человека на страницу оплаты с шестизначным счётом.
 */
export const MAX_AMOUNT: Record<SupportCurrency, number> = {
  RUB: 300_000,
  USD: 5_000,
  EUR: 5_000,
};

/** Назначение платежа. Оно же уходит в чек ЮKassa и в «Мой налог». */
export const PAYMENT_DESCRIPTION = "Поддержка блога vatyutov.com";

/**
 * Провайдер по умолчанию — по локали, а не по гео-IP: человек сам знает, какой
 * у него банк, а определение по IP регулярно ошибается на путешественниках и
 * на VPN.
 */
export const DEFAULT_PROVIDER: Record<Locale, SupportProviderId> = {
  ru: "yookassa",
  en: "lavatop",
};

/** У каждого контура своя валюта: ЮKassa здесь только рубли, lava.top — доллары. */
export const PROVIDER_CURRENCY: Record<SupportProviderId, SupportCurrency> = {
  yookassa: "RUB",
  lavatop: "USD",
};

export const PROVIDER_IDS: SupportProviderId[] = ["yookassa", "lavatop"];

/** Символ валюты для вёрстки. Форматирование сумм — в formatAmount. */
export const CURRENCY_SIGN: Record<SupportCurrency, string> = {
  RUB: "₽",
  USD: "$",
  EUR: "€",
};

/**
 * «500 ₽» и «$5». Знак валюты стоит там, где его ждут в этой валюте, а дробная
 * часть показывается только когда она есть: «$5», но «$7.50».
 */
export function formatAmount(amount: number, currency: SupportCurrency): string {
  const hasCents = Math.round(amount * 100) % 100 !== 0;
  const value = hasCents ? amount.toFixed(2) : String(Math.round(amount));
  return currency === "RUB" ? `${value} ₽` : `${CURRENCY_SIGN[currency]}${value}`;
}

/**
 * Сумма, пригодная для отправки провайдеру: два знака после запятой и внутри
 * границ. Возвращает null, если прислали мусор, бесконечность или выход за
 * пределы — вызывающий превращает это в понятную ошибку формы.
 */
export function normalizeAmount(
  raw: unknown,
  currency: SupportCurrency,
): number | null {
  const text = typeof raw === "string" ? raw.replace(",", ".").trim() : String(raw ?? "");
  const parsed = Number.parseFloat(text);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed * 100) / 100;
  if (rounded < MIN_AMOUNT[currency] || rounded > MAX_AMOUNT[currency]) return null;
  return rounded;
}
