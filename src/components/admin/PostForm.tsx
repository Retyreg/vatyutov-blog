"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";

import {
  deleteVersion,
  previewMarkdown,
  savePost,
  uploadCover,
  type ActionResult,
} from "@/app/admin/actions";
import type { AdminPost, AdminTag } from "@/lib/admin/db";
import { LOCALES, type Locale } from "@/lib/i18n";

const LOCALE_LABEL: Record<Locale, string> = { ru: "Русский", en: "English" };

const field =
  "mt-1 w-full rounded border border-hairline bg-transparent px-3 py-2 text-base outline-none focus:border-accent";
const label = "block text-sm font-semibold";
const hint = "mt-1 text-xs text-muted";

/** ISO → значение для <input type="datetime-local"> в локальном времени. */
function toLocalInput(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function PostForm({
  group,
  posts,
  tags,
  selectedTagIds,
  saved = false,
}: {
  group: string | null;
  posts: Partial<Record<Locale, AdminPost>>;
  tags: AdminTag[];
  selectedTagIds: string[];
  saved?: boolean;
}) {
  const [state, formAction, saving] = useActionState<ActionResult, FormData>(savePost, undefined);

  const first = posts.ru ?? posts.en;
  const [active, setActive] = useState<Locale>(posts.ru || !posts.en ? "ru" : "en");
  const [status, setStatus] = useState(first?.status ?? "draft");
  const [coverUrl, setCoverUrl] = useState(first?.cover_url ?? "");
  // Дата заполняется только в браузере: у сервера другой часовой пояс, и
  // серверная разметка не совпала бы с клиентской при гидрации. Поэтому поле
  // неконтролируемое, а смещение пояса добавляется в FormData при отправке —
  // сервер по ним восстанавливает UTC.
  const publishedRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (publishedRef.current && !publishedRef.current.value) {
      publishedRef.current.value = toLocalInput(first?.published_at);
    }
  }, [first?.published_at]);

  const [bodies, setBodies] = useState<Record<Locale, string>>({
    ru: posts.ru?.body_md ?? "",
    en: posts.en?.body_md ?? "",
  });
  const [slugs, setSlugs] = useState<Record<Locale, string>>({
    ru: posts.ru?.slug ?? "",
    en: posts.en?.slug ?? "",
  });
  const [preview, setPreview] = useState<Partial<Record<Locale, string>>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function togglePreview(locale: Locale) {
    if (preview[locale] !== undefined) {
      setPreview((prev) => ({ ...prev, [locale]: undefined }));
      return;
    }
    startTransition(async () => {
      const { html } = await previewMarkdown(bodies[locale]);
      setPreview((prev) => ({ ...prev, [locale]: html }));
    });
  }

  function onCoverChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const data = new FormData();
    data.set("file", file);
    data.set("hint", slugs.ru || slugs.en);
    startTransition(async () => {
      const result = await uploadCover(data);
      if ("error" in result) setUploadError(result.error);
      else setCoverUrl(result.url);
    });
    event.target.value = "";
  }

  return (
    <form
      // Не action={formAction}: после завершения action React сбрасывает
      // неконтролируемые поля формы, и при ошибке валидации заголовок с
      // описанием пропадали бы. Ручной вызов formAction форму не трогает.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set("tz_offset_min", String(new Date().getTimezoneOffset()));
        startTransition(() => formAction(data));
      }}
      className="mt-6 space-y-8"
    >
      {group ? <input type="hidden" name="group" value={group} /> : null}

      {saved && !state ? (
        <p className="rounded border border-green-600/40 bg-green-500/10 px-4 py-3 text-sm">
          Сохранено. Кэш сайта сброшен.
        </p>
      ) : null}
      {state?.error ? (
        <p className="rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
          {state.error}
        </p>
      ) : null}

      {/* Переключатель версий. Обе секции остаются в DOM: форма отправляет их вместе. */}
      <div className="flex gap-2" role="tablist">
        {LOCALES.map((locale) => {
          const filled = Boolean(bodies[locale].trim() || posts[locale]);
          const isActive = active === locale;
          return (
            <button
              key={locale}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(locale)}
              className={`rounded px-4 py-2 text-sm font-semibold ${
                isActive ? "bg-ink text-bg" : "border border-hairline text-muted"
              }`}
            >
              {LOCALE_LABEL[locale]}
              {filled ? " •" : ""}
            </button>
          );
        })}
      </div>

      {LOCALES.map((locale) => {
        const post = posts[locale];
        const other = locale === "ru" ? "en" : "ru";
        return (
          <section key={locale} hidden={active !== locale} className="space-y-5">
            {post ? <input type="hidden" name={`${locale}_id`} value={post.id} /> : null}

            <div>
              <label htmlFor={`${locale}_title`} className={label}>
                Заголовок
              </label>
              <input
                id={`${locale}_title`}
                name={`${locale}_title`}
                defaultValue={post?.title ?? ""}
                className={field}
                autoComplete="off"
              />
            </div>

            <div>
              <label htmlFor={`${locale}_slug`} className={label}>
                Slug
              </label>
              <input
                id={`${locale}_slug`}
                name={`${locale}_slug`}
                value={slugs[locale]}
                onChange={(e) => setSlugs((prev) => ({ ...prev, [locale]: e.target.value }))}
                placeholder={slugs[other] || "kak-ya-perestal-boyatsya-evals"}
                className={`${field} font-mono text-sm`}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <p className={hint}>
                Адрес: /{locale}/blog/{slugs[locale] || slugs[other] || "…"}. Пустой — возьмётся
                из другой версии.
              </p>
            </div>

            <div>
              <label htmlFor={`${locale}_excerpt`} className={label}>
                Описание
              </label>
              <textarea
                id={`${locale}_excerpt`}
                name={`${locale}_excerpt`}
                defaultValue={post?.excerpt ?? ""}
                rows={2}
                className={field}
              />
              <p className={hint}>Одно предложение, идёт в SEO description и в карточку.</p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor={`${locale}_body`} className={label}>
                  Текст (markdown)
                </label>
                <button
                  type="button"
                  onClick={() => togglePreview(locale)}
                  disabled={pending}
                  className="text-sm text-accent"
                >
                  {preview[locale] !== undefined ? "Редактор" : "Предпросмотр"}
                </button>
              </div>
              {preview[locale] !== undefined ? (
                <div
                  className="prose mt-2 rounded border border-hairline px-4 py-3"
                  // HTML из renderMarkdown: сырой HTML отброшен, остальное прошло
                  // rehype-sanitize — тот же путь, что у публичной статьи.
                  dangerouslySetInnerHTML={{ __html: preview[locale] ?? "" }}
                />
              ) : null}
              {/* Textarea остаётся в DOM и в режиме предпросмотра, чтобы текст ушёл на сервер. */}
              <textarea
                id={`${locale}_body`}
                name={`${locale}_body`}
                value={bodies[locale]}
                onChange={(e) => setBodies((prev) => ({ ...prev, [locale]: e.target.value }))}
                rows={24}
                hidden={preview[locale] !== undefined}
                className={`${field} font-mono text-sm leading-relaxed`}
                spellCheck={false}
              />
              <p className={hint}>
                Сырой markdown, как есть: `##`, таблицы, цитаты, код. Ничего не преобразуется.
              </p>
            </div>

            {post ? (
              <DeleteButton postId={post.id} group={post.translation_group} locale={locale} />
            ) : null}
          </section>
        );
      })}

      <fieldset className="space-y-5 border-t border-hairline pt-6">
        <legend className="sr-only">Общее для обеих версий</legend>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="status" className={label}>
              Статус
            </label>
            <select
              id="status"
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as "draft" | "published")}
              className={field}
            >
              <option value="draft">Черновик (не виден на сайте)</option>
              <option value="published">Опубликовано</option>
            </select>
          </div>
          <div>
            <label htmlFor="published_at" className={label}>
              Дата публикации
            </label>
            <input
              id="published_at"
              name="published_at_local"
              type="datetime-local"
              ref={publishedRef}
              defaultValue=""
              className={field}
            />
            <p className={hint}>
              Дата в будущем = отложенная публикация: статья появится сама в это время.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="cover_url" className={label}>
            Обложка
          </label>
          <input
            id="cover_url"
            name="cover_url"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            placeholder="https://…"
            className={`${field} font-mono text-sm`}
            autoCapitalize="off"
            autoCorrect="off"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <label className="cursor-pointer rounded border border-hairline px-3 py-1.5">
              {pending ? "Загружаю…" : "Загрузить файл"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                onChange={onCoverChange}
                disabled={pending}
                className="sr-only"
              />
            </label>
            {uploadError ? <span className="text-red-600">{uploadError}</span> : null}
          </div>
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt="" className="mt-3 max-h-48 rounded border border-hairline" />
          ) : null}
        </div>

        <div>
          <span className={label}>Теги</span>
          {tags.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <label
                  key={tag.id}
                  className="flex cursor-pointer items-center gap-2 rounded border border-hairline px-3 py-1.5 text-sm"
                >
                  <input
                    type="checkbox"
                    name="tags"
                    value={tag.id}
                    defaultChecked={selectedTagIds.includes(tag.id)}
                  />
                  {tag.name_ru}
                  <span className="text-muted">/ {tag.name_en}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className={hint}>Тегов пока нет — добавь первый ниже.</p>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <input
              name="new_tag_slug"
              placeholder="новый тег: slug"
              className={`${field} mt-0 font-mono text-sm`}
              autoCapitalize="off"
            />
            <input name="new_tag_ru" placeholder="название по-русски" className={`${field} mt-0`} />
            <input name="new_tag_en" placeholder="name in English" className={`${field} mt-0`} />
          </div>
        </div>
      </fieldset>

      <div className="sticky bottom-0 -mx-5 border-t border-hairline bg-bg px-5 py-3">
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded bg-ink px-5 py-3 font-semibold text-bg disabled:opacity-60 sm:w-auto"
        >
          {saving ? "Сохраняю…" : status === "published" ? "Опубликовать" : "Сохранить черновик"}
        </button>
      </div>
    </form>
  );
}

/**
 * Обычная кнопка, а не вложенная <form>: форма внутри формы невалидна, и её
 * submit всплывает во внешний обработчик, который гасит событие своим
 * preventDefault. Проверено сквозным тестом — удаление в таком виде молча
 * не срабатывало и вместо него пересохранялась статья.
 */
function DeleteButton({ postId, group, locale }: { postId: string; group: string; locale: Locale }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <p className="text-sm">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Удалить ${locale.toUpperCase()}-версию безвозвратно?`)) return;
          startTransition(async () => {
            const result = await deleteVersion(postId, group);
            if (result?.error) setError(result.error);
          });
        }}
        className="text-red-600 disabled:opacity-60"
      >
        {pending ? "Удаляю…" : `Удалить ${locale.toUpperCase()}-версию`}
      </button>
      {error ? <span className="ml-3 text-red-600">{error}</span> : null}
    </p>
  );
}
