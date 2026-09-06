"use server";

import { redirect } from "next/navigation";

import { isLocale, type Locale } from "@/lib/i18n";
import { revalidateSupport } from "@/lib/revalidate";
import { cancelSupportSubscription } from "@/lib/support/cancel";
import { verifyManageToken } from "@/lib/support/crypto";

/**
 * Отмена подписки по ссылке управления.
 *
 * Токен проверяет сам action, а не только страница: страница — не граница
 * безопасности, action можно позвать напрямую.
 *
 * Клиентского компонента здесь нет: это обычная форма, отправляющая server
 * action, а результат приходит редиректом на ту же страницу с ?done=1 или
 * ?error=…. Ради одной кнопки поднимать useActionState незачем.
 */
export async function cancelSubscriptionAction(formData: FormData): Promise<void> {
  const value = (name: string) => {
    const raw = formData.get(name);
    return typeof raw === "string" ? raw : "";
  };

  const localeRaw = value("locale");
  const locale: Locale = isLocale(localeRaw) ? localeRaw : "en";
  const id = value("s");
  const token = value("t");

  const base = `/${locale}/support/manage?s=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`;

  if (!id || !token || !verifyManageToken(id, token)) redirect(`${base}&error=token`);

  try {
    await cancelSupportSubscription(id);
  } catch (error) {
    // Сообщение провайдера — в лог; человеку общий текст и адрес почты.
    console.error("[support/cancel]", error);
    redirect(`${base}&error=failed`);
  }

  revalidateSupport();
  redirect(`${base}&done=1`);
}
