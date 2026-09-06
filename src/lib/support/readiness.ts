import "server-only";

import { readinessFrom } from "@/lib/support/readiness-rules";
import type { SupportProviderId } from "@/lib/support/types";

/**
 * Готовность контуров, посчитанная от окружения процесса. Само правило — в
 * readiness-rules.ts: там оно чистое и покрыто тестами во всех состояниях.
 *
 * Включение происходит само: залил ключи в Vercel, передеплоил — форма
 * появилась. Ни строчки кода править не нужно.
 *
 * Страница /support статическая, так что читается это на сборке. Отдельного
 * шага не появляется: env-переменные на Vercel и так подхватываются только
 * новой сборкой.
 */

export function supportReadiness(): { providers: SupportProviderId[] } {
  return { providers: readinessFrom(process.env) };
}

export function isProviderReady(id: SupportProviderId): boolean {
  return readinessFrom(process.env).includes(id);
}
