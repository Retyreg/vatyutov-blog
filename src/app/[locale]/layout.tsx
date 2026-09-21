import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { Manrope, Inter, JetBrains_Mono } from "next/font/google";

import "../globals.css";
import { SiteFooter } from "@/components/SiteFooter";
import { YandexMetrika } from "@/components/YandexMetrika";
import { isLocale, LOCALES, t, type Locale } from "@/lib/i18n";
import { AUTHOR, SITE_URL } from "@/lib/site";

const display = Manrope({
  variable: "--font-syne",
  subsets: ["latin", "cyrillic"],
  weight: ["700", "800"],
  display: "swap",
});

const sans = Inter({
  variable: "--font-dm-sans",
  subsets: ["latin", "cyrillic"],
  display: "swap",
});

const mono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin", "cyrillic"],
  weight: ["400"],
  display: "swap",
});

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
  const strings = t(locale);

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: strings.siteTitle,
      template: `%s — ${strings.siteTitle}`,
    },
    description: strings.siteDescription,
    authors: [{ name: AUTHOR.name }],
    alternates: {
      types: {
        "application/rss+xml": [
          { url: `${SITE_URL}/rss/ru.xml`, title: "RSS (ru)" },
          { url: `${SITE_URL}/rss/en.xml`, title: "RSS (en)" },
        ],
      },
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;

  return (
    <html
      lang={typed}
      className={`${display.variable} ${sans.variable} ${mono.variable}`}
    >
      <body className="flex min-h-screen flex-col">
        <div className="flex-1">{children}</div>
        <SiteFooter locale={typed} />
        <Analytics />
        <YandexMetrika />
      </body>
    </html>
  );
}
