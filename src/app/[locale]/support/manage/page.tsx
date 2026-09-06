import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { formatDate, isLocale, t, type Locale } from "@/lib/i18n";
import { AUTHOR } from "@/lib/site";
import { formatAmount } from "@/lib/support/config";
import { verifyManageToken } from "@/lib/support/crypto";
import { getSubscriptionById } from "@/lib/support/db";
import { cancelSubscriptionAction } from "@/app/[locale]/support/actions";

/**
 * Управление подпиской без личного кабинета.
 *
 * Пропуск — сама ссылка: id подписки плюс HMAC от него. Подобрать нельзя,
 * пароль заводить не нужно, а отозвать все ссылки разом = сменить
 * SUPPORT_TOKEN_SECRET.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ s?: string; t?: string; done?: string; error?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed).support;

  const query = await searchParams;
  const id = query.s ?? "";
  const token = query.t ?? "";

  const valid = id !== "" && token !== "" && verifyManageToken(id, token);
  const subscription = valid ? await getSubscriptionById(id) : null;

  const statusText = subscription
    ? subscription.status === "active"
      ? strings.manageStatusActive
      : subscription.status === "past_due"
        ? strings.manageStatusPastDue
        : strings.manageStatusCanceled
    : "";

  return (
    <>
      <SiteHeader locale={typed} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.manageTitle}
        </h1>

        {!subscription || query.error === "token" ? (
          <p className="mt-6">
            {strings.manageBadToken}{" "}
            <a href={`mailto:${AUTHOR.email}`} className="muted-link">
              {AUTHOR.email}
            </a>
          </p>
        ) : (
          <>
            {query.done ? (
              <p className="mt-6 rounded border border-green-600/40 bg-green-500/10 px-4 py-3 text-sm">
                {strings.manageDone}
              </p>
            ) : null}

            {query.error === "failed" ? (
              <p className="mt-6 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
                {strings.manageFailed}{" "}
                <a href={`mailto:${AUTHOR.email}`} className="muted-link">
                  {AUTHOR.email}
                </a>
              </p>
            ) : null}

            <dl className="mt-8 border-t border-hairline">
              <div className="grid gap-1 border-b border-hairline py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                <dt className="font-mono text-xs uppercase tracking-wide text-muted">
                  {strings.manageAmount}
                </dt>
                <dd>
                  {formatAmount(Number(subscription.amount), subscription.currency)}{" "}
                  {strings.perMonth}
                </dd>
              </div>

              <div className="grid gap-1 border-b border-hairline py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                <dt className="font-mono text-xs uppercase tracking-wide text-muted">
                  {strings.manageStatus}
                </dt>
                <dd>{statusText}</dd>
              </div>

              {subscription.next_charge_at && subscription.status !== "canceled" ? (
                <div className="grid gap-1 border-b border-hairline py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className="font-mono text-xs uppercase tracking-wide text-muted">
                    {strings.manageNext}
                  </dt>
                  <dd>{formatDate(subscription.next_charge_at, typed)}</dd>
                </div>
              ) : null}
            </dl>

            {subscription.status !== "canceled" ? (
              <form action={cancelSubscriptionAction} className="mt-8">
                <input type="hidden" name="locale" value={typed} />
                <input type="hidden" name="s" value={id} />
                <input type="hidden" name="t" value={token} />
                <button
                  type="submit"
                  className="rounded border border-hairline px-5 py-2.5 text-sm font-semibold"
                >
                  {strings.manageCancel}
                </button>
              </form>
            ) : null}
          </>
        )}

        <p className="mt-12">
          <Link href={`/${typed}/support`} className="muted-link">
            ← {strings.title}
          </Link>
        </p>
      </main>
    </>
  );
}
