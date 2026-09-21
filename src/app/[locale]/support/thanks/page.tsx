import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { TrackGoalOnMount } from "@/components/TrackGoalOnMount";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { manageToken } from "@/lib/support/crypto";
import { getPaymentById } from "@/lib/support/db";

/**
 * Страница возврата после оплаты.
 *
 * ЮKassa знает только один адрес возврата и приводит сюда и после успеха, и
 * после отказа, — поэтому что именно случилось, страница выясняет сама, по
 * статусу нашей же строки платежа.
 *
 * Параметр p — id строки blog.payments. Он же пропуск: uuid не подобрать, а
 * показываем мы по нему только статус и ссылку управления собственной
 * подпиской человека. Ни почты, ни суммы чужого платежа отсюда не достать.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Страница личная и одноразовая: в выдаче ей делать нечего.
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ThanksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed).support;

  const { p } = await searchParams;
  const payment = p && UUID.test(p) ? await getPaymentById(p) : null;

  // Неудачный платёж — не «спасибо». Отправляем туда, где про это и написано.
  if (payment?.status === "canceled") redirect(`/${typed}/support/canceled`);

  const succeeded = payment?.status === "succeeded";
  const isSubscription = payment?.kind === "subscription_initial";

  return (
    <>
      <SiteHeader locale={typed} />
      {/* form_submit — только по подтверждённому провайдером платежу: форма
          поддержки уходит обычным POST с редиректом, «успешный ответ сервера»
          для неё — это статус succeeded нашей строки платежа. */}
      {succeeded ? <TrackGoalOnMount goal="form_submit" /> : null}

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.thanksTitle}
        </h1>

        <p className="mt-6">
          {succeeded ? strings.thanksLead : payment ? strings.thanksPending : strings.thanksLead}
        </p>

        {isSubscription ? (
          payment?.subscription_id ? (
            <div className="mt-10 rounded border border-hairline px-5 py-4">
              <Link
                href={`/${typed}/support/manage?s=${payment.subscription_id}&t=${manageToken(
                  payment.subscription_id,
                )}`}
                className="font-semibold"
              >
                {strings.thanksManage}
              </Link>
              <p className="mt-2 text-sm text-muted">{strings.thanksManageHint}</p>
            </div>
          ) : (
            // Подписку заводит вебхук провайдера, и он может прийти на
            // секунду позже, чем человек вернулся с оплаты.
            <p className="mt-10 text-sm text-muted">{strings.thanksManageSoon}</p>
          )
        ) : null}

        <p className="mt-12">
          <Link href={`/${typed}`} className="muted-link">
            ← {t(typed).backHome}
          </Link>
        </p>
      </main>
    </>
  );
}
