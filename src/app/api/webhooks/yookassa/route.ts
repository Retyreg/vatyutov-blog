import { handleWebhook } from "@/lib/support/webhook";

/**
 * Уведомления ЮKassa. Адрес прописывается в кабинете:
 * https://vatyutov.com/api/webhooks/yookassa
 *
 * Подписи у этих уведомлений нет — вся проверка внутри провайдера: из тела
 * берётся только идентификатор платежа, а состояние перезапрашивается у API.
 */
export async function POST(request: Request) {
  return handleWebhook("yookassa", request);
}
