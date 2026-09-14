import { createClient } from "@supabase/supabase-js";

import { withRetry } from "@/lib/fetch-retry";

/**
 * Тег кэша данных для всего блога.
 *
 * Все запросы к Supabase помечаются им, и /api/revalidate сбрасывает его
 * вместе с путями. Без этого on-demand ревалидация переверстала бы страницу,
 * но подставила бы в неё тот же закэшированный ответ PostgREST — то есть
 * старый текст статьи при «обновлённой» странице.
 */
export const BLOG_CACHE_TAG = "blog:posts";

/**
 * Тег кэша данных страницы поддержки: стена благодарности и счётчик.
 *
 * Отдельный от blog:posts намеренно. Эти данные меняет вебхук провайдера, а не
 * публикация статьи, и события у них разные: с одним тегом сохранение статьи
 * сбрасывало бы стену благодарности, а прошедший платёж — не сбрасывал бы
 * ничего. Читаются они тоже отдельным клиентом (см. src/lib/support/db.ts):
 * тег зашит в fetch-обёртку, и через blogClient() данные поддержки получили бы
 * чужую метку.
 */
export const SUPPORT_CACHE_TAG = "blog:support";

/** Сколько живёт кэш данных, если ревалидация почему-то не пришла. */
export const FALLBACK_REVALIDATE_SECONDS = 3600;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} не задана. Пропиши её в .env.local локально и в Vercel → Environment Variables.`,
    );
  }
  return value;
}

/**
 * Клиент для чтения: anon-ключ, схема blog, RLS отдаёт только опубликованное.
 *
 * Сервис-роль здесь не используется НИКОГДА — сайт только читает, и читает то
 * же, что увидит любой посетитель. Это же делает невозможной утечку сервисного
 * ключа в клиентский бандл.
 */
export function blogClient() {
  return createClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      db: { schema: "blog" },
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        // Повтор при 502/503/504 — см. fetch-retry.ts. Клиент только читает,
        // так что повторить можно любой его запрос.
        fetch: withRetry((input, init) =>
          fetch(input, {
            ...init,
            next: { tags: [BLOG_CACHE_TAG], revalidate: FALLBACK_REVALIDATE_SECONDS },
          }),
        ),
      },
    },
  );
}
