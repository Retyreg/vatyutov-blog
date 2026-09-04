-- Migration 0005 — архивные записи и ссылка на исходную публикацию.
-- Проект Supabase VyudAI (ref: vdduyndldbetdhwtilks), схема blog.
--
-- Зачем. В блог переезжают две прежние площадки. Записи из блога на Blogger
-- (2014–2026, короткие заметки про продажи и менеджмент) не должны попадать в
-- основную ленту и в RSS: их полторы сотни, они утопят новые статьи и разошлют
-- подписчикам десятилетний архив как свежие публикации. При этом терять их
-- нельзя — они остаются на сайте, в отдельном разделе и в карте сайта.
--
-- archived — ровно этот флаг. Отдельная колонка, а не служебный тег: тег
-- виден читателю и его легко снять случайно, а поведение лент — это свойство
-- записи, а не её тема.
--
-- source_url — адрес, по которому запись была опубликована изначально.
-- Нужен и как атрибуция, и чтобы при повторном прогоне переноса найти уже
-- перенесённое, не плодя дублей.
--
-- Обе колонки аддитивные, с дефолтом на существующие строки, таблица не
-- переписывается. Идемпотентна. Откат — 0005_blog_archive_rollback.sql.

alter table blog.posts
    add column if not exists archived boolean not null default false;

comment on column blog.posts.archived is
    'true — запись показывается только в разделе /archive: вне лент, вне RSS, но в карте сайта и доступна по своему адресу.';

alter table blog.posts
    add column if not exists source_url text;

comment on column blog.posts.source_url is
    'Адрес исходной публикации (Teletype, Blogger). Ключ идемпотентности переноса.';

-- Повторный прогон переноса должен обновлять запись, а не создавать вторую.
create unique index if not exists posts_source_url_key
    on blog.posts (source_url) where source_url is not null;

-- Лента и RSS всегда спрашивают неархивные опубликованные записи по дате.
create index if not exists posts_archived_published_idx
    on blog.posts (archived, status, published_at desc);
