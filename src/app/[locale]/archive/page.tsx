import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { listArchive, type PostListItem } from "@/lib/blog";
import { formatDate, isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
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
    title: strings.archiveTitle,
    description: strings.archiveLead,
    alternates: {
      canonical: `${SITE_URL}/${locale}/archive`,
      languages: {
        ru: `${SITE_URL}/ru/archive`,
        en: `${SITE_URL}/en/archive`,
        "x-default": `${SITE_URL}/en/archive`,
      },
    },
  };
}

/** Записи по годам, от новых к старым. Внутри года порядок как пришёл из БД. */
function byYear(posts: PostListItem[]): { year: string; posts: PostListItem[] }[] {
  const groups = new Map<string, PostListItem[]>();
  for (const post of posts) {
    const year = post.published_at.slice(0, 4);
    const list = groups.get(year) ?? [];
    list.push(post);
    groups.set(year, list);
  }
  return Array.from(groups, ([year, list]) => ({ year, posts: list })).sort((a, b) =>
    b.year.localeCompare(a.year),
  );
}

export default async function ArchivePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;
  const strings = t(typed);
  const years = byYear(await listArchive(typed));

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/archive`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {strings.archiveTitle}
        </h1>
        <p className="mt-4 text-lg text-muted">{strings.archiveLead}</p>

        {years.length === 0 ? (
          <p className="mt-12 text-muted">{strings.archiveEmpty}</p>
        ) : (
          years.map(({ year, posts }) => (
            <section key={year} className="mt-12">
              <h2 className="font-mono text-xs uppercase tracking-wide text-muted">
                {year}
              </h2>
              <ul className="mt-4 border-t border-hairline">
                {posts.map((post) => (
                  <li
                    key={post.id}
                    className="grid gap-1 border-b border-hairline py-3 sm:grid-cols-[6rem_1fr] sm:gap-4"
                  >
                    <time
                      dateTime={post.published_at}
                      className="font-mono text-xs uppercase tracking-wide text-muted sm:pt-1"
                    >
                      {formatDate(post.published_at, typed)}
                    </time>
                    <Link href={`/${typed}/blog/${post.slug}`} className="no-underline hover:underline">
                      {post.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </main>
    </>
  );
}
