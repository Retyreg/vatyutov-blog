import "server-only";

import { decryptEmail } from "@/lib/support/crypto";
import { getSubscriptionById, getSupporter, updateSubscription } from "@/lib/support/db";
import { cancelSubscription as cancelLavaSubscription } from "@/lib/support/providers/lavatop";

/**
 * Отмена подписки. Одна процедура на два входа: ссылку управления, которой
 * пользуется читатель, и кнопку в админке.
 *
 * Разница между контурами существенная. У lava.top подписка живёт на её
 * стороне и будет списывать дальше, сколько бы мы ни правили свою таблицу, —
 * ей нужно сказать. У ЮKassa наоборот: списания инициирует наш крон, и
 * закрытой строки достаточно.
 */
export async function cancelSupportSubscription(id: string): Promise<"done" | "already"> {
  const subscription = await getSubscriptionById(id);
  if (!subscription) throw new Error("Подписка не найдена.");
  if (subscription.status === "canceled") return "already";

  if (subscription.provider === "lavatop") {
    const supporter = await getSupporter(subscription.supporter_id);
    if (!supporter) throw new Error("Не найден владелец подписки.");
    await cancelLavaSubscription(subscription.provider_ref, decryptEmail(supporter.email_enc));
  }

  await updateSubscription(subscription.id, {
    status: "canceled",
    canceled_at: new Date().toISOString(),
    next_charge_at: null,
  });
  return "done";
}
