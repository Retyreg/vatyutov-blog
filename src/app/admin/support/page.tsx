import { redirect } from "next/navigation";

import { adminCancelSubscription } from "@/app/admin/support/actions";
import { getAdminSession } from "@/lib/admin/session";
import { formatAmount } from "@/lib/support/config";
import { decryptEmail } from "@/lib/support/crypto";
import {
  listPaymentsForAdmin,
  listSubscriptionsForAdmin,
  type AdminPaymentRow,
  type AdminSubscriptionRow,
} from "@/lib/support/db";

/**
 * Поддержка блога: платежи и подписки.
 *
 * Единственное место, где расшифровывается почта. Страница за админской
 * сессией и не индексируется — как и весь /admin (noindex в layout,
 * Disallow в robots.txt).
 *
 * force-dynamic: деньги нельзя показывать из часового кэша.
 */
export const dynamic = "force-dynamic";

/**
 * Порченый шифротекст или неверный ключ не должны валить всю страницу: одна
 * такая строка — повод показать прочерк, а не потерять доступ к остальным.
 */
function email(enc: string | undefined): string {
  if (!enc) return "—";
  try {
    return decryptEmail(enc);
  } catch {
    return "не расшифровалось";
  }
}

function dateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const PAYMENT_STATUS: Record<string, { text: string; className: string }> = {
  pending: { text: "ждём", className: "text-muted" },
  succeeded: { text: "прошёл", className: "text-green-700 dark:text-green-400" },
  canceled: { text: "не прошёл", className: "text-muted" },
  refunded: { text: "возвращён", className: "text-accent" },
};

const KIND: Record<string, string> = {
  one_time: "разовый",
  subscription_initial: "первый по подписке",
  subscription_renewal: "продление",
};

const SUBSCRIPTION_STATUS: Record<string, string> = {
  active: "активна",
  past_due: "списание не прошло",
  canceled: "отменена",
};

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ canceled?: string; error?: string }>;
}) {
  if (!(await getAdminSession())) redirect("/admin/login");

  const query = await searchParams;
  const [payments, subscriptions] = await Promise.all([
    listPaymentsForAdmin(),
    listSubscriptionsForAdmin(),
  ]);

  return (
    <>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Поддержка</h1>

      {query.canceled ? (
        <p className="mt-4 rounded border border-green-600/40 bg-green-500/10 px-4 py-3 text-sm">
          Подписка отменена.
        </p>
      ) : null}
      {query.error ? (
        <p className="mt-4 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
          {query.error === "id"
            ? "Некорректный идентификатор подписки."
            : "Отменить не получилось — смотри логи функции."}
        </p>
      ) : null}

      <h2 className="mt-10 font-display text-xl font-bold">
        Подписки ({subscriptions.length})
      </h2>

      {subscriptions.length === 0 ? (
        <p className="mt-4 text-muted">Пока ни одной.</p>
      ) : (
        <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
          {subscriptions.map((row: AdminSubscriptionRow) => (
            <li key={row.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
              <span className="font-medium">
                {formatAmount(Number(row.amount), row.currency)} / мес
              </span>
              <span className="text-sm text-muted">{row.provider}</span>
              <span className="text-sm">{SUBSCRIPTION_STATUS[row.status] ?? row.status}</span>
              <span className="font-mono text-xs text-muted">
                {email(row.supporters?.email_enc)}
              </span>
              <span className="text-xs text-muted">
                след. списание: {dateTime(row.next_charge_at)}
                {row.failed_charges > 0 ? ` · неудач подряд: ${row.failed_charges}` : ""}
              </span>

              {row.status !== "canceled" ? (
                <form action={adminCancelSubscription} className="ml-auto">
                  <input type="hidden" name="id" value={row.id} />
                  <button type="submit" className="text-sm text-red-600 dark:text-red-400">
                    Отменить
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 font-display text-xl font-bold">Платежи ({payments.length})</h2>

      {payments.length === 0 ? (
        <p className="mt-4 text-muted">Пока ни одного.</p>
      ) : (
        <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
          {payments.map((row: AdminPaymentRow) => {
            const status = PAYMENT_STATUS[row.status] ?? {
              text: row.status,
              className: "text-muted",
            };
            return (
              <li key={row.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                <span className="w-28 text-xs text-muted">{dateTime(row.created_at)}</span>
                <span className="font-medium">
                  {formatAmount(Number(row.amount), row.currency)}
                </span>
                <span className={`text-sm ${status.className}`}>{status.text}</span>
                <span className="text-sm text-muted">{KIND[row.kind] ?? row.kind}</span>
                <span className="text-sm text-muted">{row.provider}</span>
                <span className="font-mono text-xs text-muted">
                  {email(row.supporters?.email_enc)}
                </span>
                {row.supporters?.display_name ? (
                  <span className="text-xs text-muted">«{row.supporters.display_name}»</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
