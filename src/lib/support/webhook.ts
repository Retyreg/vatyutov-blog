import "server-only";

import { revalidateSupport } from "@/lib/revalidate";
import { finishWebhookEvent, recordWebhookEvent } from "@/lib/support/db";
import { applyEvent } from "@/lib/support/events";
import { provider } from "@/lib/support/providers";
import { WebhookAuthError, type SupportProviderId } from "@/lib/support/types";

/**
 * Общий приём вебхука. Оба маршрута — это одна строчка поверх этой функции:
 * различия провайдеров кончаются внутри parseWebhook.
 *
 * Порядок шагов важен и выбран так, чтобы ни одно событие не потерялось:
 *
 * 1. Сохранить тело как есть — до всякого разбора.
 * 2. Разобрать и проверить подлинность (у ЮKassa это поход в её API).
 * 3. Записать событие в blog.webhook_events. Уникальность (provider, event_id)
 *    здесь и есть защита от повторов: два одновременных ретрая не пройдут оба.
 * 4. Только теперь применять к платежам и подпискам.
 *
 * Про коды ответа. Пока событие не записано, ошибка отвечает 5xx: пусть
 * провайдер повторит. Как только записано — всегда 200, даже если применить
 * не удалось: повтор всё равно будет отброшен как дубль, а разбирать поломку
 * нужно по строке с заполненным error, а не по бесконечным ретраям.
 * ЮKassa ретраит, пока не увидит 2xx; lava.top делает 19 попыток.
 */
export async function handleWebhook(
  providerId: SupportProviderId,
  request: Request,
): Promise<Response> {
  // Клон читаем ради payload: сам request достанется parseWebhook нетронутым.
  const rawBody = await request.clone().text();
  let payload: unknown;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    // Колонка payload — jsonb и NOT NULL, поэтому непарсящееся тело
    // сохраняем как строку внутри объекта, а не теряем.
    payload = { unparsed: rawBody.slice(0, 10_000) };
  }

  let event;
  try {
    event = await provider(providerId).parseWebhook(request);
  } catch (error) {
    if (error instanceof WebhookAuthError) {
      console.error(`[webhook/${providerId}] неверный ключ`);
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    // Сюда попадает и недоступность API ЮKassa при перепроверке платежа.
    // Событие ещё не записано — просим повторить.
    console.error(`[webhook/${providerId}] разбор не удался`, error);
    return Response.json({ error: "Retry later" }, { status: 503 });
  }

  if (!event) {
    // Событие не про нас (промежуточный статус, неизвестный тип). Молча
    // подтверждаем: ретраить его бессмысленно.
    return Response.json({ ok: true, ignored: true });
  }

  let fresh: boolean;
  try {
    fresh = await recordWebhookEvent(providerId, event.eventId, payload);
  } catch (error) {
    console.error(`[webhook/${providerId}] не записалось событие`, error);
    return Response.json({ error: "Retry later" }, { status: 503 });
  }
  if (!fresh) return Response.json({ ok: true, duplicate: true });

  try {
    const result = await applyEvent(event);
    await finishWebhookEvent(
      providerId,
      event.eventId,
      result.ok ? undefined : result.note,
    );

    // Стену благодарности и счётчик меняет только успешный или отменённый
    // платёж — на промежуточных статусах кэш трогать незачем.
    if (event.status === "succeeded" || event.status === "refunded" || event.cancelsSubscription) {
      revalidateSupport();
    }
    return Response.json({ ok: true, applied: result.ok });
  } catch (error) {
    const note = error instanceof Error ? error.message : String(error);
    console.error(`[webhook/${providerId}] обработка сорвалась`, error);
    await finishWebhookEvent(providerId, event.eventId, note).catch(() => {});
    return Response.json({ ok: true, applied: false });
  }
}
