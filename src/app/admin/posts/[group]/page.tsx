import { notFound, redirect } from "next/navigation";

import { PostForm } from "@/components/admin/PostForm";
import { getGroup, getGroupTagIds, listAdminTags, type AdminPost } from "@/lib/admin/db";
import { getAdminSession } from "@/lib/admin/session";
import type { Locale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPostPage({
  params,
  searchParams,
}: {
  params: Promise<{ group: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  if (!(await getAdminSession())) redirect("/admin/login");
  const { group } = await params;
  if (!UUID.test(group)) notFound();

  const rows = await getGroup(group);
  if (rows.length === 0) notFound();

  const posts: Partial<Record<Locale, AdminPost>> = {};
  for (const row of rows) posts[row.locale] = row;

  const [tags, selectedTagIds, { saved }] = await Promise.all([
    listAdminTags(),
    getGroupTagIds(rows.map((row) => row.id)),
    searchParams,
  ]);

  return (
    <>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">
        {posts.ru?.title ?? posts.en?.title}
      </h1>
      <PostForm
        group={group}
        posts={posts}
        tags={tags}
        selectedTagIds={selectedTagIds}
        saved={saved === "1"}
      />
    </>
  );
}
