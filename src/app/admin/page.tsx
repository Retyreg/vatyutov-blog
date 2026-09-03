import Link from "next/link";
import { redirect } from "next/navigation";

import { listAdminPosts, type AdminPost } from "@/lib/admin/db";
import { getAdminSession } from "@/lib/admin/session";
import { LOCALES } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type Group = { group: string; posts: Partial<Record<(typeof LOCALES)[number], AdminPost>> };

function groupPosts(posts: AdminPost[]): Group[] {
  const map = new Map<string, Group>();
  for (const post of posts) {
    const entry = map.get(post.translation_group) ?? { group: post.translation_group, posts: {} };
    entry.posts[post.locale] = post;
    map.set(post.translation_group, entry);
  }
  return Array.from(map.values());
}

function statusLabel(post: AdminPost): { text: string; className: string } {
  if (post.status === "draft") return { text: "черновик", className: "text-muted" };
  if (post.published_at && new Date(post.published_at) > new Date()) {
    return { text: "запланировано", className: "text-accent" };
  }
  return { text: "опубликовано", className: "text-green-700 dark:text-green-400" };
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default async function AdminHomePage() {
  if (!(await getAdminSession())) redirect("/admin/login");
  const groups = groupPosts(await listAdminPosts());

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Статьи</h1>
        <Link
          href="/admin/posts/new"
          className="rounded bg-ink px-4 py-2 text-sm font-semibold text-bg! no-underline"
        >
          + Новая статья
        </Link>
      </div>

      {groups.length === 0 ? (
        <p className="mt-10 text-muted">Пока ни одной статьи. Создай первую.</p>
      ) : (
        <ul className="mt-8 divide-y divide-hairline">
          {groups.map(({ group, posts }) => (
            <li key={group} className="py-4">
              <Link
                href={`/admin/posts/${group}`}
                className="block no-underline hover:underline"
              >
                <span className="font-display text-lg font-bold leading-snug">
                  {posts.ru?.title ?? posts.en?.title}
                </span>
              </Link>
              <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                {LOCALES.map((locale) => {
                  const post = posts[locale];
                  if (!post) {
                    return (
                      <span key={locale} className="text-muted">
                        <span className="font-mono uppercase">{locale}</span> · версии нет
                      </span>
                    );
                  }
                  const status = statusLabel(post);
                  return (
                    <span key={locale} className="flex flex-wrap gap-x-2">
                      <span className="font-mono uppercase">{locale}</span>
                      <span className={status.className}>{status.text}</span>
                      <span className="text-muted">{formatDateTime(post.published_at)}</span>
                      <span className="text-muted">/{post.slug}</span>
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
