import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SiteHeader } from "@/components/SiteHeader";
import { SupportError } from "@/components/SupportError";
import { SupportForm } from "@/components/SupportForm";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { AUTHOR, SITE_URL } from "@/lib/site";
import { getSupportStats, listPublicSupporters } from "@/lib/support/db";
import { supportReadiness } from "@/lib/support/readiness";

/**
 * Страница поддержки: форма, счётчик и стена благодарности.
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
 *
 * Формы может не быть совсем: пока ключи платёжных систем не залиты, она
 * нерабочая, и вместо неё стоит честная строчка «настраивается» со ссылкой на
 * почту. Условие — в lib/support/readiness.ts.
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
  const [stats, supporters] = await Promise.all([getSupportStats(), listPublicSupporters()]);

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/support`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.title}
        </h1>

        <p className="mt-6 text-muted">{strings.lead}</p>

        {providers.length > 0 ? (
          <>
            <Suspense fallback={null}>
              <SupportError locale={typed} />
            </Suspense>

            <SupportForm locale={typed} providers={providers} />
          </>
        ) : (
          <div className="mt-10 rounded border border-hairline px-5 py-4">
            <p className="font-medium">{strings.soonTitle}</p>
            <p className="mt-2 text-sm text-muted">{strings.soonBody}</p>
            <p className="mt-4 text-sm">
              <a href={`mailto:${AUTHOR.email}`} className="font-semibold">
                {AUTHOR.email}
              </a>
            </p>
          </div>
        )}

        <p className="mt-8 text-sm">
          <Link href={`/${typed}/offer`} className="muted-link">
            {strings.offerLink}
          </Link>
          {" · "}
          <a href={`mailto:${AUTHOR.email}`} className="muted-link">
            {strings.lostLink}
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

        <h2 className="mt-12 font-display text-2xl font-bold tracking-tight">
          {strings.wallTitle}
        </h2>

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
