import "server-only";

import { blogClient } from "@/lib/supabase";
import type { Locale } from "@/lib/i18n";

export type Post = {
  id: string;
  translation_group: string;
  locale: Locale;
  slug: string;
  title: string;
  excerpt: string | null;
  body_md: string;
  cover_url: string | null;
  published_at: string;
  reading_time_min: number | null;
  seo: { title?: string; description?: string; og_image?: string } | null;
  /** Записи переехавших площадок: живут в /archive, вне лент и RSS. */
  archived: boolean;
  /** Адрес исходной публикации, если запись перенесена. */
  source_url: string | null;
};

export type Tag = { id: string; slug: string; name_ru: string; name_en: string };

/** Поля для лент: без body_md, чтобы не тащить мегабайты markdown в список. */
const LIST_FIELDS =
  "id,translation_group,locale,slug,title,excerpt,cover_url,published_at,reading_time_min,archived,source_url";

export type PostListItem = Omit<Post, "body_md" | "seo">;

/**
 * Каждый запрос ниже повторяет условие RLS-политики (`status='published'` и
 * `published_at <= now()`) явно. Дублирование намеренное: RLS остаётся
 * границей безопасности, но если схему когда-нибудь начнут читать сервисным
 * ключом — а он RLS обходит — запросы всё равно не отдадут черновик.
 */
function now(): string {
  return new Date().toISOString();
}

/**
 * Основная лента и RSS. Архивные записи исключены намеренно: их полторы
 * сотни, они старше блога на годы и в ленте утопили бы всё остальное.
 */
export async function listPosts(locale: Locale, limit = 500): Promise<PostListItem[]> {
  const { data, error } = await blogClient()
    .from("posts")
    .select(LIST_FIELDS)
    .eq("locale", locale)
    .eq("archived", false)
    .eq("status", "published")
    .lte("published_at", now())
    .order("published_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Не удалось прочитать ленту (${locale}): ${error.message}`);
  return (data ?? []) as PostListItem[];
}

export async function getPost(locale: Locale, slug: string): Promise<Post | null> {
  const { data, error } = await blogClient()
    .from("posts")
    .select("*")
    .eq("locale", locale)
    .eq("slug", slug)
    .eq("status", "published")
    .lte("published_at", now())
    .maybeSingle();

  if (error) throw new Error(`Не удалось прочитать статью ${locale}/${slug}: ${error.message}`);
  return (data as Post) ?? null;
}

/**
 * Парная статья на другом языке — только если она реально существует и
 * опубликована. Отсутствие перевода — нормальное состояние, не ошибка.
 */
export async function getTranslation(
  translationGroup: string,
  locale: Locale,
): Promise<{ slug: string } | null> {
  const { data, error } = await blogClient()
    .from("posts")
    .select("slug")
    .eq("translation_group", translationGroup)
    .eq("locale", locale)
    .eq("status", "published")
    .lte("published_at", now())
    .maybeSingle();

  // Ошибку не глотаем. «Перевода нет» и «база не ответила» выглядят на
  // странице одинаково — без переключателя языка и без hreflang, — но первое
  // нормально, а второе должно ронять сборку, а не тихо выкатывать статью с
  // неправильной разметкой для поисковика.
  if (error) {
    throw new Error(`Не удалось проверить перевод ${translationGroup} → ${locale}: ${error.message}`);
  }
  return (data as { slug: string }) ?? null;
}

export async function getPostTags(postId: string): Promise<Tag[]> {
  const { data, error } = await blogClient()
    .from("post_tags")
    .select("tags(id,slug,name_ru,name_en)")
    .eq("post_id", postId);

  if (error) return [];
  return (data ?? []).flatMap((row) => {
    const tag = (row as { tags: Tag | Tag[] | null }).tags;
    if (!tag) return [];
    return Array.isArray(tag) ? tag : [tag];
  });
}

/** Архив целиком, от новых к старым. Группировку по годам делает страница. */
export async function listArchive(locale: Locale): Promise<PostListItem[]> {
  const { data, error } = await blogClient()
    .from("posts")
    .select(LIST_FIELDS)
    .eq("locale", locale)
    .eq("archived", true)
    .eq("status", "published")
    .lte("published_at", now())
    .order("published_at", { ascending: false });

  if (error) throw new Error(`Не удалось прочитать архив (${locale}): ${error.message}`);
  return (data ?? []) as PostListItem[];
}

export async function listPostsByTag(locale: Locale, tagSlug: string): Promise<PostListItem[]> {
  const { data: tag } = await blogClient()
    .from("tags")
    .select("id")
    .eq("slug", tagSlug)
    .maybeSingle();
  if (!tag) return [];

  const { data: links } = await blogClient()
    .from("post_tags")
    .select("post_id")
    .eq("tag_id", (tag as { id: string }).id);

  const ids = (links ?? []).map((l) => (l as { post_id: string }).post_id);
  if (ids.length === 0) return [];

  const { data, error } = await blogClient()
    .from("posts")
    .select(LIST_FIELDS)
    .eq("locale", locale)
    .eq("archived", false)
    .eq("status", "published")
    .lte("published_at", now())
    .in("id", ids)
    .order("published_at", { ascending: false });

  if (error) return [];
  return (data ?? []) as PostListItem[];
}

export async function listTags(): Promise<Tag[]> {
  const { data } = await blogClient().from("tags").select("id,slug,name_ru,name_en").order("slug");
  return (data ?? []) as Tag[];
}

export function tagName(tag: Tag, locale: Locale): string {
  return locale === "ru" ? tag.name_ru : tag.name_en;
}

/** ~200 слов в минуту, минимум одна. Фолбэк, когда БД не проставила значение. */
export function readingTime(post: { body_md?: string; reading_time_min: number | null }): number {
  if (post.reading_time_min && post.reading_time_min > 0) return post.reading_time_min;
  const words = (post.body_md ?? "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Все опубликованные статьи обеих локалей — для generateStaticParams и sitemap. */
export async function listAllPublished(): Promise<
  { locale: Locale; slug: string; published_at: string; updated_at: string; archived: boolean }[]
> {
  const { data, error } = await blogClient()
    .from("posts")
    .select("locale,slug,published_at,updated_at,archived")
    .eq("status", "published")
    .lte("published_at", now())
    .order("published_at", { ascending: false });

  if (error) return [];
  return (data ?? []) as {
    locale: Locale;
    slug: string;
    published_at: string;
    updated_at: string;
    archived: boolean;
  }[];
}
