import "server-only";

import { createClient } from "@supabase/supabase-js";

import { adminEnv } from "@/lib/admin/env";
import type { Locale } from "@/lib/i18n";

/**
 * Клиент для записи: сервисный ключ, схема blog. Живёт ТОЛЬКО здесь и только
 * на сервере ("server-only" выше не даст импортировать модуль в клиентский
 * код; scripts/check-client-bundle.mjs дополнительно ищет имя и значение
 * ключа в собранном бандле).
 *
 * Кэш Next для этих запросов выключен явно: админка должна видеть строку
 * сразу после записи, а не через час.
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL не задана.");
  return createClient(
    url,
    adminEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      db: { schema: "blog" },
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    },
  );
}

export type PostStatus = "draft" | "published";

export type AdminPost = {
  id: string;
  translation_group: string;
  locale: Locale;
  slug: string;
  title: string;
  excerpt: string | null;
  body_md: string;
  cover_url: string | null;
  status: PostStatus;
  published_at: string | null;
  reading_time_min: number | null;
  seo: { title?: string; description?: string; og_image?: string } | null;
  source_post_id: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminTag = { id: string; slug: string; name_ru: string; name_en: string };

const POST_FIELDS =
  "id,translation_group,locale,slug,title,excerpt,body_md,cover_url,status,published_at,reading_time_min,seo,source_post_id,created_at,updated_at";

/** Все статьи всех статусов — для списка в админке. */
export async function listAdminPosts(): Promise<AdminPost[]> {
  const { data, error } = await adminClient()
    .from("posts")
    .select(POST_FIELDS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Не удалось прочитать статьи: ${error.message}`);
  return (data ?? []) as AdminPost[];
}

/** RU и EN версии одной статьи. Пустой массив — группы нет. */
export async function getGroup(translationGroup: string): Promise<AdminPost[]> {
  const { data, error } = await adminClient()
    .from("posts")
    .select(POST_FIELDS)
    .eq("translation_group", translationGroup);
  if (error) throw new Error(`Не удалось прочитать статью: ${error.message}`);
  return (data ?? []) as AdminPost[];
}

export async function listAdminTags(): Promise<AdminTag[]> {
  const { data, error } = await adminClient()
    .from("tags")
    .select("id,slug,name_ru,name_en")
    .order("slug");
  if (error) throw new Error(`Не удалось прочитать теги: ${error.message}`);
  return (data ?? []) as AdminTag[];
}

/** Теги, привязанные к статьям группы (обе версии делят один набор). */
export async function getGroupTagIds(postIds: string[]): Promise<string[]> {
  if (postIds.length === 0) return [];
  const { data, error } = await adminClient()
    .from("post_tags")
    .select("tag_id")
    .in("post_id", postIds);
  if (error) throw new Error(`Не удалось прочитать теги статьи: ${error.message}`);
  return Array.from(new Set((data ?? []).map((row) => (row as { tag_id: string }).tag_id)));
}
