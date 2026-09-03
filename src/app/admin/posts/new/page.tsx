import { redirect } from "next/navigation";

import { PostForm } from "@/components/admin/PostForm";
import { listAdminTags } from "@/lib/admin/db";
import { getAdminSession } from "@/lib/admin/session";

export const dynamic = "force-dynamic";

export default async function NewPostPage() {
  if (!(await getAdminSession())) redirect("/admin/login");
  const tags = await listAdminTags();

  return (
    <>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Новая статья</h1>
      <PostForm group={null} posts={{}} tags={tags} selectedTagIds={[]} />
    </>
  );
}
