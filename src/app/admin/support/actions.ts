"use server";

import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/admin/session";
import { revalidateSupport } from "@/lib/revalidate";
import { cancelSupportSubscription } from "@/lib/support/cancel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Отмена подписки из админки. Та же процедура, что и по ссылке управления, —
 * отличается только проверкой доступа: там HMAC-токен, здесь сессия.
 *
 * requireAdmin вызывается именно здесь, а не только на странице: проверка на
 * уровне страницы не граница безопасности, action можно позвать напрямую.
 */
export async function adminCancelSubscription(formData: FormData): Promise<void> {
  await requireAdmin();

  const raw = formData.get("id");
  const id = typeof raw === "string" ? raw : "";
  if (!UUID.test(id)) redirect("/admin/support?error=id");

  try {
    await cancelSupportSubscription(id);
  } catch (error) {
    console.error("[admin/support/cancel]", error);
    redirect("/admin/support?error=failed");
  }

  revalidateSupport();
  redirect("/admin/support?canceled=1");
}
