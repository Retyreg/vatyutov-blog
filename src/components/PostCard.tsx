import Link from "next/link";

import { readingTime, type PostListItem } from "@/lib/blog";
import { formatDate, t, type Locale } from "@/lib/i18n";

export function PostCard({ post, locale }: { post: PostListItem; locale: Locale }) {
  const strings = t(locale);

  return (
    <article className="border-b border-hairline py-8 first:pt-0">
      <h2 className="font-display text-2xl font-bold leading-snug tracking-tight">
        <Link href={`/${locale}/blog/${post.slug}`} className="no-underline hover:underline">
          {post.title}
        </Link>
      </h2>

      {post.excerpt ? (
        <p className="mt-3 text-muted">{post.excerpt}</p>
      ) : null}

      <p className="mt-3 font-mono text-xs uppercase tracking-wide text-muted">
        <time dateTime={post.published_at}>{formatDate(post.published_at, locale)}</time>
        {" · "}
        {strings.readingTime(readingTime(post))}
      </p>
    </article>
  );
}
