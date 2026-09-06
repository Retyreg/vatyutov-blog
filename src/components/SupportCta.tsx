import Link from "next/link";

import { t, type Locale } from "@/lib/i18n";

/**
 * Блок «Поддержать» в конце статьи.
 *
 * Серверный компонент и одна ссылка. Форму внутрь статьи не ставим намеренно:
 * она утащила бы в бандл каждой статьи клиентский код, а решение поддержать
 * блог принимается не в один клик с прокруткой до конца текста.
 */
export function SupportCta({ locale }: { locale: Locale }) {
  const strings = t(locale).support;

  return (
    <aside className="mt-16 rounded border border-hairline px-5 py-5">
      <p className="font-display font-bold">{strings.ctaTitle}</p>
      <p className="mt-2 text-sm text-muted">{strings.ctaText}</p>
      <p className="mt-4 text-sm">
        <Link href={`/${locale}/support`} className="font-semibold">
          {strings.ctaButton} →
        </Link>
      </p>
    </aside>
  );
}
