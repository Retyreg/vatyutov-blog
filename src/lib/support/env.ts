import "server-only";

/**
 * Серверные переменные поддержки. Ни у одной нет префикса NEXT_PUBLIC_ и быть
 * не должно: это ключи доступа к деньгам и к персональным данным.
 *
 * Отдельный модуль, а не общий с админкой: у /admin и у платежей разный набор
 * секретов, и держать их в одном перечислении значит однажды случайно
 * потребовать чужой ключ там, где он не нужен.
 */
export function supportEnv(name: SupportEnvName): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} не задана. Пропиши её в .env.local локально и в Vercel → Environment Variables.`,
    );
  }
  return value;
}

export type SupportEnvName =
  | "YOOKASSA_SHOP_ID"
  | "YOOKASSA_SECRET_KEY"
  | "LAVATOP_API_KEY"
  | "LAVATOP_WEBHOOK_KEY"
  | "LAVATOP_OFFER_ONE_TIME_ID"
  | "LAVATOP_OFFER_MONTHLY_ID"
  | "SUPPORT_TOKEN_SECRET"
  | "PII_ENCRYPTION_KEY"
  | "CRON_SECRET";
