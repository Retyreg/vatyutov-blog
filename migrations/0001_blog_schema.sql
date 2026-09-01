-- Migration 0001 — схема `blog` в проекте Supabase VyudAI (ref: vdduyndldbetdhwtilks)
--
-- Блог vatyutov.com живёт целиком в отдельной схеме `blog`.
-- В `public` не добавляется НИЧЕГО — прод Publisher этой миграцией не затрагивается.
--
-- Идемпотентна: всё через IF NOT EXISTS / DROP ... IF EXISTS.
-- Откат — в 0001_blog_schema_rollback.sql.
--
-- ВАЖНО, отдельным шагом после миграции: схему `blog` нужно добавить в
-- Data API → Exposed schemas, иначе anon-ключ получит PGRST106 (проверено).

create schema if not exists blog;

-- ---------------------------------------------------------------- posts

create table if not exists blog.posts (
    id                uuid primary key default gen_random_uuid(),

    -- Связывает RU- и EN-версии одной статьи. Default = собственный uuid:
    -- одиночная статья без перевода — валидное состояние, отдельный шаг
    -- «придумай группу» не нужен.
    translation_group uuid        not null default gen_random_uuid(),

    locale            text        not null check (locale in ('ru', 'en')),
    slug              text        not null,
    title             text        not null,
    excerpt           text,
    body_md           text        not null,          -- канонический markdown
    cover_url         text,

    status            text        not null default 'draft'
                                  check (status in ('draft', 'published')),
    published_at      timestamptz,
    reading_time_min  int,
    seo               jsonb       not null default '{}'::jsonb,  -- {title, description, og_image}

    -- id поста в public.posts, из которого статья опубликована Publisher-ом.
    -- Ключ идемпотентности BlogAdapter: повторная публикация того же поста
    -- обновляет строку, даже если у неё поменялся slug. Заполняется только
    -- при публикации через Publisher; статьи, написанные напрямую в SQL,
    -- оставляют его NULL. FK намеренно НЕ ставим: схема blog не должна
    -- зависеть от жизненного цикла строк Publisher.
    source_post_id    uuid,

    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now(),

    unique (locale, slug),

    -- Страховка от главной ловушки RLS-политики ниже: строка со
    -- status='published' и published_at IS NULL прошла бы вставку, но была бы
    -- невидима для сайта (NULL <= now() → NULL → false). Пусть это будет
    -- громкая ошибка вставки, а не молча непубликующаяся статья.
    constraint posts_published_needs_timestamp
        check (status <> 'published' or published_at is not null)
);

create unique index if not exists posts_source_post_id_key
    on blog.posts (source_post_id) where source_post_id is not null;

create index if not exists posts_status_published_at_idx
    on blog.posts (status, published_at desc);

create index if not exists posts_translation_group_idx
    on blog.posts (translation_group);

-- ---------------------------------------------------------------- tags

create table if not exists blog.tags (
    id      uuid primary key default gen_random_uuid(),
    slug    text not null unique,
    name_ru text not null,
    name_en text not null
);

create table if not exists blog.post_tags (
    post_id uuid not null references blog.posts(id) on delete cascade,
    tag_id  uuid not null references blog.tags(id)  on delete cascade,
    primary key (post_id, tag_id)
);

create index if not exists post_tags_tag_id_idx on blog.post_tags (tag_id);

-- ---------------------------------------------------------------- updated_at

create or replace function blog.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists posts_set_updated_at on blog.posts;
create trigger posts_set_updated_at
    before update on blog.posts
    for each row execute function blog.set_updated_at();

-- ---------------------------------------------------------------- grants
--
-- RLS-политик без грантов недостаточно: без GRANT USAGE/SELECT anon получит
-- permission denied ещё до того, как политика будет вычислена.

grant usage on schema blog to anon, authenticated, service_role;

grant select on blog.posts, blog.tags, blog.post_tags to anon, authenticated;
grant all    on blog.posts, blog.tags, blog.post_tags to service_role;

-- Запись защищена тем, что anon/authenticated никогда не получали на неё
-- грантов выше. REVOKE ниже — подтяжка ремня на случай, если кто-то раздаст
-- права руками; сам по себе он сейчас no-op.
revoke insert, update, delete on blog.posts, blog.tags, blog.post_tags
    from anon, authenticated;

-- ---------------------------------------------------------------- RLS

alter table blog.posts     enable row level security;
alter table blog.tags      enable row level security;
alter table blog.post_tags enable row level security;

drop policy if exists "Anon reads published posts" on blog.posts;
create policy "Anon reads published posts"
    on blog.posts for select
    to anon, authenticated
    using (
        status = 'published'
        and published_at is not null
        and published_at <= now()
    );

-- Теги — публичный справочник, статуса у них нет.
drop policy if exists "Anon reads tags" on blog.tags;
create policy "Anon reads tags"
    on blog.tags for select
    to anon, authenticated
    using (true);

-- Связки видны только для уже опубликованных статей, иначе по тегам можно
-- было бы пересчитать черновики.
drop policy if exists "Anon reads tags of published posts" on blog.post_tags;
create policy "Anon reads tags of published posts"
    on blog.post_tags for select
    to anon, authenticated
    using (
        exists (
            select 1 from blog.posts p
            where p.id = post_id
              and p.status = 'published'
              and p.published_at is not null
              and p.published_at <= now()
        )
    );
