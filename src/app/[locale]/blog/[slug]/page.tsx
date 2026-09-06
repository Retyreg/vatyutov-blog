import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteHeader } from "@/components/SiteHeader";
import { SupportCta } from "@/components/SupportCta";
import {
  getPost,
  getPostTags,
  getTranslation,
  listAllPublished,
  readingTime,
  tagName,
} from "@/lib/blog";
import { formatDate, isLocale, otherLocale, t, type Locale } from "@/lib/i18n";
import { plainExcerpt, renderMarkdown } from "@/lib/markdown";
import { AUTHOR, DEFAULT_OG_IMAGE, SITE_URL } from "@/lib/site";

export const revalidate = 3600;

export async function generateStaticParams() {
  const posts = await listAllPublished();
  return posts.map((post) => ({ locale: post.locale, slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};

  const post = await getPost(locale, slug);
  if (!post) return {};

  const description =
    post.seo?.description || post.excerpt || plainExcerpt(post.body_md);
  const image = post.seo?.og_image || post.cover_url || DEFAULT_OG_IMAGE;
  const canonical = `${SITE_URL}/${locale}/blog/${post.slug}`;

  // hreflang проставляем только на реально существующую пару. Ссылка на
  // несуществующий перевод — это 404 в разметке, которую поисковик увидит
  // раньше человека.
  const other = otherLocale(locale);
  const pair = await getTranslation(post.translation_group, other);
  const languages: Record<string, string> = { [locale]: canonical };
  if (pair) languages[other] = `${SITE_URL}/${other}/blog/${pair.slug}`;
  // x-default по брифу ведёт на английскую версию. Если её нет (статья вышла
  // только по-русски), x-default не выставляем вовсе: указывать им на русскую
  // страницу — значит соврать поисковику про «версию по умолчанию».
  if (languages.en) languages["x-default"] = languages.en;

  return {
    title: post.seo?.title || post.title,
    description,
    alternates: { canonical, languages },
    openGraph: {
      type: "article",
      url: canonical,
      title: post.seo?.title || post.title,
      description,
      images: [image],
      publishedTime: post.published_at,
      authors: [AUTHOR.name],
      locale: locale === "ru" ? "ru_RU" : "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: post.seo?.title || post.title,
      description,
      images: [image],
    },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const typed = locale as Locale;

  const post = await getPost(typed, slug);
  if (!post) notFound();

  const strings = t(typed);
  const other = otherLocale(typed);
  const [html, tags, pair] = await Promise.all([
    renderMarkdown(post.body_md),
    getPostTags(post.id),
    getTranslation(post.translation_group, other),
  ]);

  const canonical = `${SITE_URL}/${typed}/blog/${post.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.seo?.description || post.excerpt || plainExcerpt(post.body_md),
    image: post.seo?.og_image || post.cover_url || DEFAULT_OG_IMAGE,
    datePublished: post.published_at,
    inLanguage: typed,
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    author: { "@type": "Person", name: AUTHOR.name, url: SITE_URL },
    publisher: { "@type": "Person", name: AUTHOR.name, url: SITE_URL },
  };

  return (
    <>
      <SiteHeader
        locale={typed}
        translationHref={pair ? `/${other}/blog/${pair.slug}` : undefined}
      />

      <main className="container-prose py-14">
        <article>
          <header className="border-b border-hairline pb-8">
            <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight">
              {post.title}
            </h1>
            <p className="mt-4 font-mono text-xs uppercase tracking-wide text-muted">
              <time dateTime={post.published_at}>
                {formatDate(post.published_at, typed)}
              </time>
              {" · "}
              {strings.readingTime(readingTime(post))}
            </p>
          </header>

          <div
            className="prose mt-10"
            // Разметка приходит из renderMarkdown: сырой HTML из markdown там
            // отбрасывается, остальное проходит rehype-sanitize. Подставлять
            // сюда что-либо другое нельзя.
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </article>

        {tags.length > 0 ? (
          <p className="mt-12 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <span className="text-muted">{strings.tagsLabel}:</span>
            {tags.map((tag) => (
              <Link key={tag.id} href={`/${typed}/tag/${tag.slug}`} className="muted-link">
                {tagName(tag, typed)}
              </Link>
            ))}
          </p>
        ) : null}

        {post.archived && post.source_url ? (
          <p className="mt-12 border-t border-hairline pt-6 text-sm text-muted">
            {strings.archiveSource}:{" "}
            <a href={post.source_url} target="_blank" rel="noopener noreferrer nofollow">
              {post.source_url.replace(/^https?:\/\//, "")}
            </a>
          </p>
        ) : null}

        <SupportCta locale={typed} />

        <p className="mt-10">
          <Link
            href={post.archived ? `/${typed}/archive` : `/${typed}`}
            className="muted-link"
          >
            ← {post.archived ? strings.archiveTitle : strings.backHome}
          </Link>
        </p>
      </main>

      <script
        type="application/ld+json"
        // Сериализуем сами: содержимое — объект, который мы только что собрали
        // из полей статьи, а не строка из внешнего источника.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
