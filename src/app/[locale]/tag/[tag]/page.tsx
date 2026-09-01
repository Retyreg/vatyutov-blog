import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostCard } from "@/components/PostCard";
import { SiteHeader } from "@/components/SiteHeader";
import { listPostsByTag, listTags, tagName } from "@/lib/blog";
import { isLocale, LOCALES, otherLocale, t, type Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

export async function generateStaticParams() {
  const tags = await listTags();
  return LOCALES.flatMap((locale) => tags.map((tag) => ({ locale, tag: tag.slug })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; tag: string }>;
}): Promise<Metadata> {
  const { locale, tag } = await params;
  if (!isLocale(locale)) return {};

  const known = (await listTags()).find((candidate) => candidate.slug === tag);
  const label = known ? tagName(known, locale) : tag;

  return {
    title: t(locale).tagTitle(label),
    alternates: {
      canonical: `${SITE_URL}/${locale}/tag/${tag}`,
      languages: {
        ru: `${SITE_URL}/ru/tag/${tag}`,
        en: `${SITE_URL}/en/tag/${tag}`,
        "x-default": `${SITE_URL}/en/tag/${tag}`,
      },
    },
  };
}

export default async function TagPage({
  params,
}: {
  params: Promise<{ locale: string; tag: string }>;
}) {
  const { locale, tag } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;

  const known = (await listTags()).find((candidate) => candidate.slug === tag);
  if (!known) notFound();

  const strings = t(typed);
  const posts = await listPostsByTag(typed, tag);

  return (
    <>
      <SiteHeader locale={typed} translationHref={`/${otherLocale(typed)}/tag/${tag}`} />

      <main className="container-prose py-14">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">
          {strings.tagTitle(tagName(known, typed))}
        </h1>

        <div className="mt-10">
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
