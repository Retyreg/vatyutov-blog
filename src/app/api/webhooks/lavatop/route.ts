import { handleWebhook } from "@/lib/support/webhook";

/**
 * Уведомления lava.top. Адрес прописывается в кабинете:
 * https://vatyutov.com/api/webhooks/lavatop
 *
 * Проверка подлинности — заголовок X-Api-Key, сверяется с LAVATOP_WEBHOOK_KEY
 * сравнением постоянного времени внутри провайдера.
 */
export async function POST(request: Request) {
  return handleWebhook("lavatop", request);
}
