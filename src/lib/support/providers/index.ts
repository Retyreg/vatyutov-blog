import "server-only";

import { lavatop } from "@/lib/support/providers/lavatop";
import { yookassa } from "@/lib/support/providers/yookassa";
import type { SupportProvider, SupportProviderId } from "@/lib/support/types";

/**
 * Реестр провайдеров. Единственное место, где приложение знает их имена;
 * всё остальное работает с интерфейсом SupportProvider.
 */
const PROVIDERS: Record<SupportProviderId, SupportProvider> = { yookassa, lavatop };

export function provider(id: SupportProviderId): SupportProvider {
  return PROVIDERS[id];
}

/** Пришло ли из формы или из URL валидное имя контура. */
export function isProviderId(value: unknown): value is SupportProviderId {
  return value === "yookassa" || value === "lavatop";
}
