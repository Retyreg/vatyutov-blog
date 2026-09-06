"use client";

import { useSearchParams } from "next/navigation";

import { t, type Locale } from "@/lib/i18n";

/**
 * Сообщение об ошибке после неудачной отправки формы: /api/support/checkout
 * возвращает человека сюда с кодом в query.
 *
 * Отдельный компонент ровно из-за useSearchParams. Этот хук на статической
 * странице выключает пререндер всего поддерева до ближайшего <Suspense>: то,
 * что внутри границы, в HTML не попадает и рисуется только после гидратации.
 * Держать под ним саму форму значило бы отдавать /support с пустым местом
 * вместо формы и сделать её зависимой от JS — ровно то, чего мы избегали,
 * выбрав обычный method="post" вместо fetch.
 *
 * Поэтому граница обнимает эти пятнадцать строк, а форма пререндерится как
 * обычный HTML.
 */
export function SupportError({ locale }: { locale: Locale }) {
  const code = useSearchParams().get("error");
  if (!code) return null;

  const errors = t(locale).support.errors;

  return (
    <p
      role="alert"
      className="mt-8 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm"
    >
      {errors[code] ?? errors.provider_failed}
    </p>
  );
}
