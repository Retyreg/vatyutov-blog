-- Migration 0002 — поддержка канала `blog` на стороне Publisher.
-- Проект Supabase: VyudAI (ref: vdduyndldbetdhwtilks), схема public.
--
-- ЭТО ЕДИНСТВЕННОЕ, что нужно менять в public ради этапа 2.
-- Платформы НЕ заданы ни enum-ом, ни CHECK-constraint (проверено: у posts и
-- publisher_accounts есть только PK/FK, столбец platform — обычный varchar).
-- Поэтому ALTER TYPE ADD VALUE не нужен: 'blog' — просто новая строка,
-- набор платформ живёт в коде (services/providers/__init__.py::_REGISTRY).
--
-- Обе колонки: additive, nullable, без default, без переписывания таблицы.
-- Существующие строки и весь текущий код их не видят.

-- Поля статьи, которых нет в плоском posts.content: title, slug, locale,
-- excerpt, cover_url, tags, seo. Отдельная колонка, а не парсинг front-matter
-- из content: content уходит в соцсети как есть, и любой парсер разметки в нём
-- ломается на первой статье, начинающейся с «---».
alter table public.posts
    add column if not exists blog_meta jsonb;

comment on column public.posts.blog_meta is
    'Метаданные статьи для платформы blog: {title, slug, locale, excerpt, cover_url, tags[], seo{}}. NULL для всех остальных платформ.';

-- Несекретная конфигурация аккаунта-канала: {site_url, default_locale}.
-- Секрет /api/revalidate хранится в publisher_accounts.token — тем же
-- services/encryption.encrypt(), что и токены всех остальных платформ
-- (token NOT NULL, так что отдельного места ему всё равно нет).
alter table public.publisher_accounts
    add column if not exists config jsonb;

comment on column public.publisher_accounts.config is
    'Несекретные настройки канала. Для platform=blog: {site_url, default_locale}. NULL для остальных платформ.';
