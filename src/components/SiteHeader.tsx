import Link from "next/link";

import { otherLocale, t, type Locale } from "@/lib/i18n";

type Props = {
  locale: Locale;
  /**
   * Куда ведёт переключатель языка. undefined — переключателя нет.
   *
   * Это не «забыли передать»: на статье без перевода кнопки не должно быть
   * вовсе, а не должна вести на 404. Решение принимает страница, которая
   * одна и знает, есть ли парная публикация.
   */
  translationHref?: string;
};

export function SiteHeader({ locale, translationHref }: Props) {
  const strings = t(locale);
  const other = otherLocale(locale);

  return (
    <header className="border-b border-hairline">
      <nav className="container-wide flex items-baseline gap-6 py-5 text-sm">
        <Link
          href={`/${locale}`}
          className="font-display text-base font-bold tracking-tight no-underline"
        >
          {strings.siteTitle}
        </Link>

        <Link href={`/${locale}`} className="muted-link">
          {strings.navBlog}
        </Link>
        <Link href={`/${locale}/archive`} className="muted-link">
          {strings.navArchive}
        </Link>
        <Link href={`/${locale}/about`} className="muted-link">
          {strings.navAbout}
        </Link>
        <Link href={`/${locale}/support`} className="muted-link">
          {strings.support.nav}
        </Link>

        {translationHref ? (
          <Link
            href={translationHref}
            lang={other}
            hrefLang={other}
            className="muted-link ml-auto"
          >
            {strings.switchLanguage}
          </Link>
        ) : null}
      </nav>
    </header>
  );
}
