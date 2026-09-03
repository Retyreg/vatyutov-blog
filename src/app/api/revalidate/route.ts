import { timingSafeEqual } from "node:crypto";

import { revalidateBlog } from "@/lib/revalidate";
import { BLOG_CACHE_TAG } from "@/lib/supabase";

/** Секрет живёт только на сервере — префикса NEXT_PUBLIC_ у него нет намеренно. */
const SECRET_HEADER = "x-revalidate-secret";

/**
 * Сравнение постоянного времени. Обычное === на секрете утекает его длину и
 * позицию первого несовпавшего байта через тайминг ответа.
 */
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected) {
    // Без секрета эндпоинт открыт всему интернету. Лучше 503, чем «работает».
    return Response.json({ error: "REVALIDATE_SECRET is not configured" }, { status: 503 });
  }

  const provided = request.headers.get(SECRET_HEADER) ?? "";
  if (!secretMatches(provided, expected)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  let paths: string[] = [];
  try {
    const body = (await request.json()) as { paths?: unknown };
    if (Array.isArray(body.paths)) {
      paths = body.paths.filter((p): p is string => typeof p === "string" && p.startsWith("/"));
    }
  } catch {
    // Пустое или битое тело — не ошибка: сброса тега данных уже достаточно,
    // чтобы следующая отрисовка любой страницы взяла свежие строки из БД.
  }

  const revalidated = revalidateBlog(paths);
  return Response.json({ revalidated: true, tag: BLOG_CACHE_TAG, paths: revalidated });
}
