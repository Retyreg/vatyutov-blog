import type { MetadataRoute } from "next";

import { listAllPublished, listTags } from "@/lib/blog";
import { LOCALES } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, tags] = await Promise.all([listAllPublished(), listTags()]);

  const staticPages = LOCALES.flatMap((locale) => [
    {
      url: `${SITE_URL}/${locale}`,
      changeFrequency: "weekly" as const,
      priority: 1,
      alternates: {
        languages: { ru: `${SITE_URL}/ru`, en: `${SITE_URL}/en` },
      },
    },
    {
      url: `${SITE_URL}/${locale}/archive`,
      changeFrequency: "monthly" as const,
      priority: 0.4,
      alternates: {
        languages: { ru: `${SITE_URL}/ru/archive`, en: `${SITE_URL}/en/archive` },
      },
    },
    {
      url: `${SITE_URL}/${locale}/about`,
      changeFrequency: "yearly" as const,
      priority: 0.5,
      alternates: {
        languages: { ru: `${SITE_URL}/ru/about`, en: `${SITE_URL}/en/about` },
      },
    },
    {
      url: `${SITE_URL}/${locale}/support`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
      alternates: {
        languages: { ru: `${SITE_URL}/ru/support`, en: `${SITE_URL}/en/support` },
      },
    },
    // Оферта — публичный документ, и платёжная система проверяет, что он
    // доступен. В карте сайта он с низким приоритетом, но быть обязан:
    // страницы возврата и управления подпиской, наоборот, закрыты noindex.
    {
      url: `${SITE_URL}/${locale}/offer`,
      changeFrequency: "yearly" as const,
      priority: 0.2,
      alternates: {
        languages: { ru: `${SITE_URL}/ru/offer`, en: `${SITE_URL}/en/offer` },
      },
    },
  ]);

  // Архивные страницы поисковику отдаём — они живые и по своим адресам, — но
  // приоритетом ниже свежих статей, чтобы не перевешивать блог сотней заметок
  // десятилетней давности.
  const articles = posts.map((post) => ({
    url: `${SITE_URL}/${post.locale}/blog/${post.slug}`,
    lastModified: new Date(post.updated_at ?? post.published_at),
    changeFrequency: "monthly" as const,
    priority: post.archived ? 0.3 : 0.8,
  }));

  const tagPages = LOCALES.flatMap((locale) =>
    tags.map((tag) => ({
      url: `${SITE_URL}/${locale}/tag/${tag.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.3,
    })),
  );

  return [...staticPages, ...articles, ...tagPages];
}
