/**
 * Яндекс.Метрика — единственная точка отправки целей.
 *
 * ID счётчика приходит из NEXT_PUBLIC_YM_ID (источник правды —
 * Marketing/Analytics/Web/metrika_sites.json). Пусто → счётчик не грузится,
 * trackGoal становится no-op, ничего не падает.
 *
 * Один счётчик на оба языка: /ru и /en различаются по URL страницы сами.
 *
 * Набор целей единый для всех сайтов экосистемы:
 *   tg_click     — клик по любой ссылке на t.me/* или tg://
 *   bot_start    — клик по ссылке на одного из ботов проекта (подмножество tg_click)
 *   form_submit  — успешный ответ сервера на отправку формы (не клик по кнопке)
 *   cta_click    — клик по главной CTA первого экрана (data-cta="primary")
 */

/** Функция ym плюс очередь стаба (ym.a), которую tag.js разбирает после загрузки. */
type YmFn = ((id: number, method: string, ...args: unknown[]) => void) & {
  a?: unknown[][];
  l?: number;
};

declare global {
  interface Window {
    ym?: YmFn;
  }
}

export const YM_ID = Number(process.env.NEXT_PUBLIC_YM_ID) || 0;

export type Goal = "tg_click" | "bot_start" | "form_submit" | "cta_click";

/** Боты проекта. Клик по ссылке на них — это и есть лид. Сравнение без учёта регистра. */
const BOT_HANDLES = ["vyudstudiobot", "vyud_meet_bot", "bobovyudbot", "aistack_leads_bot"];

/**
 * Тот же стаб, что в официальном сниппете: до загрузки tag.js вызовы копятся
 * в ym.a, сниппет делает m[i]=m[i]||… и переиспользует его, tag.js разбирает
 * очередь. Нужен, потому что next/script afterInteractive вставляет сниппет
 * в эффекте layout — позже эффектов страницы (например, TrackGoalOnMount).
 */
function ensureYm(): YmFn {
  if (typeof window.ym !== "function") {
    const stub = function (...args: unknown[]) {
      (stub.a = stub.a || []).push(args);
    } as YmFn;
    stub.l = Date.now();
    window.ym = stub;
  }
  return window.ym;
}

/** Достичь цели. Молча ничего не делает без счётчика или на сервере. */
export function trackGoal(goal: Goal): void {
  if (typeof window === "undefined" || !YM_ID) return;
  try {
    ensureYm()(YM_ID, "reachGoal", goal);
  } catch {
    // Аналитика не должна ломать UI.
  }
}

export function isTelegramHref(href: string): boolean {
  const h = href.toLowerCase();
  return h.startsWith("tg://") || /^(https?:)?\/\/(www\.)?t\.me\//.test(h);
}

export function isProjectBotHref(href: string): boolean {
  const h = href.toLowerCase();
  return isTelegramHref(h) && BOT_HANDLES.some((bot) => h.includes(bot));
}

/**
 * Делегированный обработчик кликов на document. Один на страницу;
 * навешивается в <YandexMetrika />. Смотрит на ближайшую ссылку и на
 * ближайший элемент с data-cta="primary" — оба могут совпасть в одном клике.
 */
export function handleDocumentClick(event: MouseEvent): void {
  const target = event.target as Element | null;
  if (!target || typeof target.closest !== "function") return;

  const link = target.closest("a[href]") as HTMLAnchorElement | null;
  if (link) {
    const href = link.getAttribute("href") ?? "";
    if (isTelegramHref(href)) {
      trackGoal("tg_click");
      if (isProjectBotHref(href)) trackGoal("bot_start");
    }
  }

  if (target.closest('[data-cta="primary"]')) trackGoal("cta_click");
}
