import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostCard } from "@/components/PostCard";
import { SiteHeader } from "@/components/SiteHeader";
import { listPosts } from "@/lib/blog";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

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
  const strings = t(locale);

  return {
    title: strings.homeTitle,
    description: strings.siteDescription,
    alternates: {
      canonical: `${SITE_URL}/${locale}`,
      languages: {
        ru: `${SITE_URL}/ru`,
        en: `${SITE_URL}/en`,
        "x-default": `${SITE_URL}/en`,
      },
    },
    openGraph: {
      type: "website",
      url: `${SITE_URL}/${locale}`,
      title: strings.siteTitle,
      description: strings.siteDescription,
      locale: locale === "ru" ? "ru_RU" : "en_US",
    },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed);
  // Лента показывает всё: после переезда с Teletype записей больше сотни, и
  // страница с постраничной навигацией здесь была бы сложнее самой ленты.
  const posts = await listPosts(typed);

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.homeTitle}
        </h1>
        <p className="mt-4 text-lg text-muted">{strings.homeLead}</p>

        <div className="mt-12">
          {posts.length === 0 ? (
            <p className="text-muted">{strings.emptyFeed}</p>
          ) : (
            posts.map((post) => <PostCard key={post.id} post={post} locale={typed} />)
          )}
        </div>
      </main>
    </>
  );
}
