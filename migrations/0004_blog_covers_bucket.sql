-- Migration 0004 — публичный бакет Storage для обложек статей.
-- Проект Supabase VyudAI (ref: vdduyndldbetdhwtilks).
--
-- Отдельный бакет, а не post-media Publisher-а: у обложек свой лимит и свой
-- набор типов, и удалять/чистить их можно, не заглядывая в чужие файлы.
-- Загрузка — только сервисной ролью из админки (RLS на storage.objects
-- сервис-роль обходит, для anon политики на запись нет). Чтение публичного
-- бакета по /storage/v1/object/public/... работает без политик.
--
-- Идемпотентна. Откат — 0004_blog_covers_bucket_rollback.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'blog-covers',
    'blog-covers',
    true,
    10485760,  -- 10 МБ
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
    set public             = excluded.public,
        file_size_limit    = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
