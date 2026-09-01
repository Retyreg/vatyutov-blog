import "server-only";

import { listPosts } from "@/lib/blog";
import { plainExcerpt } from "@/lib/markdown";
import { t, type Locale } from "@/lib/i18n";
import { AUTHOR, SITE_URL } from "@/lib/site";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Отдельная лента на язык: подписчику RU-ленты незачем получать EN-версии. */
export async function renderFeed(locale: Locale): Promise<string> {
  const strings = t(locale);
  const posts = await listPosts(locale, 30);
  const self = `${SITE_URL}/rss/${locale}.xml`;

  const items = posts
    .map((post) => {
      const url = `${SITE_URL}/${locale}/blog/${post.slug}`;
      const description = post.excerpt ?? plainExcerpt(post.title);
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${new Date(post.published_at).toUTCString()}</pubDate>
      <description>${escapeXml(description)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(strings.siteTitle)}</title>
    <link>${SITE_URL}/${locale}</link>
    <description>${escapeXml(strings.siteDescription)}</description>
    <language>${locale}</language>
    <managingEditor>${AUTHOR.email} (${escapeXml(AUTHOR.name)})</managingEditor>
    <atom:link href="${self}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

export function feedResponse(xml: string): Response {
  return new Response(xml, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
