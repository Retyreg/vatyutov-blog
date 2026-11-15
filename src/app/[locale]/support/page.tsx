import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SiteHeader } from "@/components/SiteHeader";
import { SupportError } from "@/components/SupportError";
import { SupportForm } from "@/components/SupportForm";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { AUTHOR, SITE_URL } from "@/lib/site";
import {
  DEFAULT_PROVIDER,
  MIN_AMOUNT,
  MONTHLY_AMOUNT,
  PRESETS,
  PROVIDER_CURRENCY,
  formatAmount,
} from "@/lib/support/config";
import { getSupportStats, listPublicSupporters } from "@/lib/support/db";
import { supportReadiness } from "@/lib/support/readiness";

/**
 * Страница поддержки: описание услуги с ценами, форма, счётчик и стена
 * благодарности.
 *
 * Описание и суммы показываются всегда и не зависят от того, залиты ли ключи
 * платёжных систем: это страница услуги, по которой ЮKassa проводит модерацию,
 * и «здесь пока ничего нет» её не проходит. Пока приём платежей не включён,
 * вместо рабочих кнопок стоят задизейбленные с подписью «скоро», а суммы,
 * условия и порядок возврата читаются в полном объёме.
 *
 * Числа берутся только из lib/support/config.ts и форматируются formatAmount:
 * в строках i18n цифр нет, чтобы правка пресета не разъезжалась с текстом.
 *
 * Контур витрины выбирается тем же выражением, что и в SupportForm: провайдер
 * по умолчанию для локали, если он готов, иначе первый готовый, а когда не
 * готов ни один — снова дефолт по локали. Иначе, пока залиты ключи только
 * ЮKassa, английская страница показывала бы форму в рублях, а цены под ней —
 * в долларах.
 *
 * Статика с часовым фолбэком. Числа и имена меняет вебхук провайдера, и он же
 * сбрасывает кэш через revalidateSupport() — час здесь на случай, если вебхук
 * почему-то не дошёл.
 *
 * searchParams страница не читает намеренно: они сделали бы её динамической.
 * Код ошибки после неудачной отправки формы читает SupportError — и только он
 * завёрнут в Suspense. Граница вокруг всей формы выключила бы её пререндер:
 * useSearchParams отменяет статическую отрисовку всего поддерева до ближайшего
 * Suspense, и в HTML вместо формы уехала бы пустая заглушка.
 */
export const revalidate = 3600;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const strings = t(locale).support;

  return {
    title: strings.title,
    description: strings.lead,
    alternates: {
      canonical: `${SITE_URL}/${locale}/support`,
      languages: {
        ru: `${SITE_URL}/ru/support`,
        en: `${SITE_URL}/en/support`,
        "x-default": `${SITE_URL}/en/support`,
      },
    },
    openGraph: {
      type: "website",
      url: `${SITE_URL}/${locale}/support`,
      title: `${strings.title} — ${t(locale).siteTitle}`,
      description: strings.lead,
      locale: locale === "ru" ? "ru_RU" : "en_US",
    },
  };
}

const heading = "font-display text-2xl font-bold tracking-tight";

export default async function SupportPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed).support;

  const { providers } = supportReadiness();
  const ready = providers.length > 0;

  const preferred = DEFAULT_PROVIDER[typed];
  const provider = providers.includes(preferred) ? preferred : (providers[0] ?? preferred);
  const currency = PROVIDER_CURRENCY[provider];
  const methods = provider === "yookassa" ? strings.cardHintRu : strings.cardHintIntl;

  const [stats, supporters] = await Promise.all([getSupportStats(), listPublicSupporters()]);

  /**
   * Кнопка-заглушка. Настоящая кнопка живёт в форме, а эта существует только
   * пока формы нет: человеку видно, что здесь будет и почём.
   *
   * Бейдж «скоро» — внутри кнопки, а не рядом: disabled-кнопка выпадает из
   * таб-ордера, и соседний span скринридер с ней не свяжет. Внутри он входит
   * в доступное имя — «Поддержать скоро».
   *
   * Строка про акцепт стоит под кнопкой, потому что так написано в самой
   * оферте: «нажатие кнопки оплаты означает согласие». Обещание должно быть
   * видно там, где кнопка.
   */
  function soonButton(label: string) {
    return (
      <div className="mt-6">
        <button
          type="button"
          disabled
          className="cursor-not-allowed rounded bg-ink px-5 py-2.5 text-sm font-semibold text-bg! opacity-40"
        >
          {label}{" "}
          <span className="ml-3 font-mono text-xs font-normal uppercase tracking-wide">
            {strings.soon}
          </span>
        </button>
        <p className="mt-3 text-xs text-muted">
          {strings.acceptBefore}{" "}
          <Link href={`/${typed}/offer`} className="muted-link underline">
            {strings.acceptLink}
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/support`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.title}
        </h1>

        <section id="vip" className="mt-8 rounded border border-hairline p-6 sm:p-8">
          <h2 className={heading}>{strings.vipTitle}</h2>
          <p className="mt-3 font-semibold">{strings.vipPrice}</p>
          <p className="mt-4 text-muted">{strings.vipDescription}</p>
          <p className="mt-4 text-muted">{strings.vipPayment}</p>
          <a
            href={`mailto:${AUTHOR.email}?subject=${encodeURIComponent(strings.vipEmailSubject)}`}
            className="mt-5 inline-block rounded bg-ink px-5 py-2.5 text-sm font-semibold text-bg! hover:opacity-80"
          >
            {strings.vipButton}
          </a>
        </section>

        <p className="mt-6 text-muted">{strings.lead}</p>
        <p className="mt-4 text-muted">{strings.leadWhat}</p>
        <p className="mt-4 text-muted">{strings.leadOpen}</p>

        {ready ? (
          <>
            <Suspense fallback={null}>
              <SupportError locale={typed} />
            </Suspense>

            <SupportForm locale={typed} providers={providers} />
          </>
        ) : null}

        <section className="mt-14 border-t border-hairline pt-10">
          <h2 className={heading}>{strings.onceTitle}</h2>

          <p className="mt-3 text-muted">{strings.onceBody}</p>

          <ul className="mt-4 flex flex-wrap gap-2">
            {PRESETS[currency].map((preset) => (
              <li
                key={preset}
                className="rounded border border-hairline px-3 py-1.5 font-mono text-sm"
              >
                {formatAmount(preset, currency)}
              </li>
            ))}
          </ul>

          <p className="mt-3 text-sm text-muted">
            {strings.amountHint} {formatAmount(MIN_AMOUNT[currency], currency)}.
          </p>

          {ready ? null : soonButton(strings.submit)}
        </section>

        <section className="mt-12 border-t border-hairline pt-10">
          <h2 className={heading}>{strings.monthlyTitle}</h2>

          <p className="mt-3">
            <span className="font-display text-3xl font-extrabold">
              {formatAmount(MONTHLY_AMOUNT[currency], currency)}
            </span>{" "}
            <span className="text-muted">{strings.monthlyPrice}</span>
          </p>

          <p className="mt-3 text-muted">{strings.monthlyBody}</p>
          <p className="mt-3 text-muted">{strings.monthlyCancel}</p>

          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <Link href={`/${typed}/support/manage`} className="muted-link">
              {strings.manageLink}
            </Link>
            <a href={`mailto:${AUTHOR.email}`} className="muted-link">
              {strings.lostLink}
            </a>
          </p>

          {ready ? null : soonButton(strings.submitMonthly)}
        </section>

        <section className="mt-12 border-t border-hairline pt-10">
          <h2 className={heading}>{strings.howTitle}</h2>

          <p className="mt-3 text-muted">
            {strings.howMethods} {methods}.
          </p>

          <ol className="mt-6 border-t border-hairline">
            {strings.howSteps.map((step, index) => (
              <li
                key={index}
                className="grid gap-2 border-b border-hairline py-5 sm:grid-cols-[3rem_1fr] sm:gap-6"
              >
                <span className="font-mono text-xs uppercase tracking-wide text-muted">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="text-muted">{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href={`/${typed}/offer`} className="muted-link">
            {strings.offerLink}
          </Link>
          <a href={`mailto:${AUTHOR.email}`} className="muted-link">
            {AUTHOR.email}
          </a>
        </p>

        {/* Счётчик. Сумм здесь нет и не будет — их не отдаёт даже функция в базе. */}
        <dl className="mt-16 flex gap-10 border-t border-hairline pt-8">
          <div>
            <dt className="font-mono text-xs uppercase tracking-wide text-muted">
              {strings.statSupporters}
            </dt>
            <dd className="font-display text-3xl font-extrabold">{stats.supporters}</dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wide text-muted">
              {strings.statMonthly}
            </dt>
            <dd className="font-display text-3xl font-extrabold">{stats.subscriptions}</dd>
          </div>
        </dl>

        <h2 className={`mt-12 ${heading}`}>{strings.wallTitle}</h2>

        {supporters.length === 0 ? (
          <p className="mt-4 text-muted">{strings.wallEmpty}</p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-2 text-sm">
            {supporters.map((supporter, index) => (
              <li key={`${supporter.created_at}-${index}`} className="text-muted">
                {supporter.display_name}
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
