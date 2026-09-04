"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { adminClient, getGroup, type PostStatus } from "@/lib/admin/db";
import { requireAdmin } from "@/lib/admin/session";
import { COVER_BUCKET, normalizeSlug } from "@/lib/admin/slug";
import { LOCALES, type Locale } from "@/lib/i18n";
import { renderMarkdown } from "@/lib/markdown";
import { revalidateBlog } from "@/lib/revalidate";

export type ActionResult = { error: string } | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COVER_MAX_BYTES = 10 * 1024 * 1024;
const COVER_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

/**
 * Значение поля формы с нормализацией переводов строк.
 *
 * HTML-форма отправляет содержимое textarea с CRLF (это требование спецификации,
 * а не причуда браузера), и без нормализации в body_md уезжал бы markdown,
 * отличающийся от вставленного на один байт в каждой строке. Проверено сквозным
 * тестом: 494 байта на входе превращались в 510 в базе.
 */
function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.replace(/\r\n/g, "\n") : "";
}

/**
 * «YYYY-MM-DDTHH:mm» из <input type="datetime-local"> + смещение пояса
 * браузера в минутах (как у Date.getTimezoneOffset: для UTC+3 это -180) → ISO.
 * Пустая строка — даты нет; "invalid" — прислали мусор.
 */
function parseLocalDateTime(local: string, tzOffsetMin: string): string | null | "invalid" {
  if (!local.trim()) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local.trim());
  if (!match) return "invalid";
  const offset = Number.parseInt(tzOffsetMin, 10);
  const [, y, mo, d, h, mi, s] = match;
  const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, s ? +s : 0) + (Number.isFinite(offset) ? offset : 0) * 60_000;
  if (Number.isNaN(utc)) return "invalid";
  return new Date(utc).toISOString();
}

/** ~200 слов в минуту, минимум одна — та же формула, что и фолбэк на сайте. */
function readingTime(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

type LocaleInput = {
  id: string | null;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  cover: string;
};

function readLocale(formData: FormData, locale: Locale): LocaleInput | null {
  const title = text(formData, `${locale}_title`).trim();
  const body = text(formData, `${locale}_body`);
  const excerpt = text(formData, `${locale}_excerpt`).trim();
  const slug = text(formData, `${locale}_slug`);
  const cover = text(formData, `${locale}_cover_url`).trim();
  const id = text(formData, `${locale}_id`);
  // Версия «есть», если в ней хоть что-то написано. Пустая вкладка — не ошибка,
  // а «перевода пока нет».
  // Одна обложка без текста — это не «версия есть», а забытое поле.
  if (!title && !body.trim() && !excerpt) return null;
  return { id: UUID.test(id) ? id : null, slug, title, excerpt, body, cover };
}

/**
 * Сохранение статьи: обе версии одной формой, общий translation_group.
 * Возвращает { error } для формы; при успехе редиректит на страницу правки.
 */
export async function savePost(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();

  const inputs: Partial<Record<Locale, LocaleInput>> = {};
  for (const locale of LOCALES) {
    const input = readLocale(formData, locale);
    if (input) inputs[locale] = input;
  }
  const present = LOCALES.filter((locale) => inputs[locale]);
  if (present.length === 0) return { error: "Заполни хотя бы одну версию — русскую или английскую." };

  const groupRaw = text(formData, "group");
  const group = UUID.test(groupRaw) ? groupRaw : randomUUID();
  const before = UUID.test(groupRaw) ? await getGroup(group) : [];
  const beforeByLocale = new Map(before.map((row) => [row.locale, row]));

  // Очищенные поля существующей версии — не «удалить», а неоднозначность:
  // молча оставить старую строку или молча снести её одинаково плохо.
  for (const locale of LOCALES) {
    if (!inputs[locale] && beforeByLocale.has(locale)) {
      return {
        error: `${locale.toUpperCase()}-версия существует, а поля пусты. Чтобы убрать её, нажми «Удалить ${locale.toUpperCase()}-версию»; чтобы оставить — верни текст.`,
      };
    }
  }

  // Slug по умолчанию общий: пустой slug одной версии берётся из другой.
  for (const locale of present) {
    const input = inputs[locale]!;
    input.slug = normalizeSlug(input.slug);
  }
  for (const locale of present) {
    const input = inputs[locale]!;
    if (!input.slug) {
      const other = present.find((l) => l !== locale && inputs[l]!.slug);
      if (other) input.slug = inputs[other]!.slug;
    }
  }

  for (const locale of present) {
    const input = inputs[locale]!;
    const name = locale.toUpperCase();
    if (!input.title) return { error: `${name}: нет заголовка.` };
    if (!input.slug) return { error: `${name}: нет slug (латиница, цифры, дефисы).` };
    if (!input.excerpt) {
      return { error: `${name}: нет описания — оно идёт в SEO description и в карточку.` };
    }
    if (!input.body.trim()) return { error: `${name}: пустой текст статьи.` };
  }

  const status: PostStatus = text(formData, "status") === "published" ? "published" : "draft";
  const publishedParsed = parseLocalDateTime(
    text(formData, "published_at_local"),
    text(formData, "tz_offset_min"),
  );
  if (publishedParsed === "invalid") return { error: "Дата публикации не распознана." };
  let publishedAt: string | null = publishedParsed;
  // Схема требует published_at при status='published' (CHECK-ограничение).
  if (status === "published" && !publishedAt) publishedAt = new Date().toISOString();

  for (const locale of present) {
    const cover = inputs[locale]!.cover;
    if (cover && !/^https?:\/\//.test(cover)) {
      return { error: `${locale.toUpperCase()}: обложка должна быть абсолютным URL (https://…).` };
    }
  }

  const db = adminClient();
  const savedIds: string[] = [];
  const paths: string[] = [];

  for (const locale of present) {
    const input = inputs[locale]!;
    // Устаревший id (вторая вкладка, версия пересоздана) не должен рождать
    // вторую строку той же локали в группе — уникальности на это в схеме нет.
    const existing =
      (input.id ? before.find((row) => row.id === input.id) : undefined) ??
      beforeByLocale.get(locale);

    const row = {
      locale,
      slug: input.slug,
      title: input.title,
      excerpt: input.excerpt,
      body_md: input.body,
      cover_url: input.cover || null,
      status,
      published_at: publishedAt,
      reading_time_min: readingTime(input.body),
    };

    if (existing) {
      const { error } = await db.from("posts").update(row).eq("id", existing.id);
      if (error) return { error: describeDbError(error.message, locale) };
      savedIds.push(existing.id);
      if (existing.slug !== input.slug) paths.push(`/${locale}/blog/${existing.slug}`);
    } else {
      const { data, error } = await db
        .from("posts")
        .insert({ ...row, translation_group: group })
        .select("id")
        .single();
      if (error) return { error: describeDbError(error.message, locale) };
      savedIds.push((data as { id: string }).id);
    }
    paths.push(`/${locale}/blog/${input.slug}`);
  }

  // Теги — общий набор на обе версии.
  const tagIds = formData.getAll("tags").filter((v): v is string => typeof v === "string" && UUID.test(v));
  const newTagSlug = normalizeSlug(text(formData, "new_tag_slug"));
  if (newTagSlug) {
    const nameRu = text(formData, "new_tag_ru").trim() || newTagSlug;
    const nameEn = text(formData, "new_tag_en").trim() || nameRu;
    const { data, error } = await db
      .from("tags")
      .upsert({ slug: newTagSlug, name_ru: nameRu, name_en: nameEn }, { onConflict: "slug" })
      .select("id")
      .single();
    if (error) return { error: `Тег не сохранился: ${error.message}` };
    tagIds.push((data as { id: string }).id);
  }

  const allIds = Array.from(new Set([...savedIds, ...before.map((row) => row.id)]));
  const { error: unlinkError } = await db.from("post_tags").delete().in("post_id", allIds);
  if (unlinkError) return { error: `Теги не обновились: ${unlinkError.message}` };
  if (tagIds.length > 0) {
    const links = allIds.flatMap((post_id) => tagIds.map((tag_id) => ({ post_id, tag_id })));
    const { error: linkError } = await db.from("post_tags").insert(links);
    if (linkError) return { error: `Теги не привязались: ${linkError.message}` };
  }

  revalidateBlog([...paths, ...(await tagPaths())]);

  // Точка расширения для шага 2 («в соцсети»): здесь после успешной
  // публикации можно дёрнуть VYUD Publisher, у него уже есть source_post_id.

  redirect(`/admin/posts/${group}?saved=1`);
}

/**
 * Страницы тегов пересобираются целиком после любой правки: набор статей в
 * них мог измениться в обе стороны, а какие именно теги были у строки до
 * правки — уже не важно.
 */
async function tagPaths(): Promise<string[]> {
  const { data } = await adminClient().from("tags").select("slug");
  return ((data ?? []) as { slug: string }[]).flatMap((tag) =>
    LOCALES.map((locale) => `/${locale}/tag/${tag.slug}`),
  );
}

function describeDbError(message: string, locale: Locale): string {
  if (message.includes("posts_locale_slug_key")) {
    return `${locale.toUpperCase()}: такой slug уже занят другой статьёй на этом языке.`;
  }
  return `${locale.toUpperCase()}: ${message}`;
}

/** Удаление одной языковой версии. Последняя версия группы уводит на список. */
export async function deleteVersion(postId: string, group: string): Promise<ActionResult> {
  await requireAdmin();
  if (!UUID.test(postId) || !UUID.test(group)) return { error: "Некорректный идентификатор." };

  const rows = await getGroup(group);
  const target = rows.find((row) => row.id === postId);
  if (!target) return { error: "Версия уже удалена." };

  const { error } = await adminClient().from("posts").delete().eq("id", postId);
  if (error) return { error: error.message };

  revalidateBlog([`/${target.locale}/blog/${target.slug}`, ...(await tagPaths())]);
  redirect(rows.length > 1 ? `/admin/posts/${group}` : "/admin");
}

/** Обложка → Supabase Storage (публичный бакет), обратно — публичный URL. */
export async function uploadCover(formData: FormData): Promise<{ url: string } | { error: string }> {
  await requireAdmin();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Файл не выбран." };
  const ext = COVER_TYPES[file.type];
  if (!ext) return { error: "Поддерживаются JPEG, PNG, WebP, GIF и AVIF." };
  if (file.size > COVER_MAX_BYTES) return { error: "Файл больше 10 МБ." };

  const hint = normalizeSlug(text(formData, "hint")) || "cover";
  const path = `${new Date().getUTCFullYear()}/${hint}-${Date.now()}.${ext}`;

  const storage = adminClient().storage.from(COVER_BUCKET);
  const { error } = await storage.upload(path, Buffer.from(await file.arrayBuffer()), {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) return { error: `Не загрузилось: ${error.message}` };

  return { url: storage.getPublicUrl(path).data.publicUrl };
}

/** Предпросмотр тем же рендерером, что и публичная статья. */
export async function previewMarkdown(md: string): Promise<{ html: string }> {
  await requireAdmin();
  return { html: await renderMarkdown(md) };
}
