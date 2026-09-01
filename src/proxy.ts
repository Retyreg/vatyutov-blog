import { NextResponse, type NextRequest } from "next/server";

import { DEFAULT_LOCALE, LOCALES } from "@/lib/i18n";

/**
 * Корень сайта локали не имеет — уводим на язык из Accept-Language.
 *
 * Живёт здесь, а не в app/page.tsx, потому что у приложения нет корневого
 * layout-а: топовый layout лежит в app/[locale], чтобы <html lang> был
 * настоящим языком страницы, а не захардкоженным "en".
 */
export function proxy(request: NextRequest) {
  const locale = pickLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}`;
  return NextResponse.redirect(url, 307);
}

function pickLocale(header: string | null): string {
  if (!header) return DEFAULT_LOCALE;

  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { tag: tag.toLowerCase(), q: q ? Number.parseFloat(q.split("=")[1]) : 1 };
    })
    .filter((entry) => Number.isFinite(entry.q))
    .sort((a, b) => b.q - a.q);

  for (const entry of ranked) {
    const base = entry.tag.split("-")[0];
    if ((LOCALES as readonly string[]).includes(base)) return base;
  }
  return DEFAULT_LOCALE;
}

// Только корень. Всё остальное уже несёт локаль в пути, и лишний прогон
// прокси на каждой странице и каждом ассете здесь не нужен.
export const config = { matcher: "/" };
