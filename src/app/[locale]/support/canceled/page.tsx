import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { isLocale, LOCALES, t, type Locale } from "@/lib/i18n";

/** Платёж не состоялся. Ничего не читает и ни от чего не зависит — статика. */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function CanceledPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed).support;

  return (
    <>
      <SiteHeader locale={typed} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.canceledTitle}
        </h1>

        <p className="mt-6 text-muted">{strings.canceledLead}</p>

        <p className="mt-10 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href={`/${typed}/support`} className="muted-link">
            {strings.tryAgain}
          </Link>
          <Link href={`/${typed}`} className="muted-link">
            ← {t(typed).backHome}
          </Link>
        </p>
      </main>
    </>
  );
}
