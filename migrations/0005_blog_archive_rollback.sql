-- Откат 0005. Колонки удаляются вместе с содержимым: после отката все записи
-- снова равноправны и архивные попадут в ленту.

drop index if exists blog.posts_archived_published_idx;
drop index if exists blog.posts_source_url_key;

alter table blog.posts drop column if exists source_url;
alter table blog.posts drop column if exists archived;
