-- Migration 0003 — заменить частичный уникальный индекс на source_post_id обычным.
--
-- Зачем: BlogAdapter пишет статью апсертом через PostgREST
-- (`on_conflict=source_post_id`, `Prefer: resolution=merge-duplicates`).
-- Postgres принимает ON CONFLICT только по индексу, который целиком покрывает
-- цель конфликта; у частичного индекса в цель пришлось бы добавлять и его
-- предикат, а PostgREST такого синтаксиса не предоставляет — апсерт падал бы
-- с «no unique or exclusion constraint matching the ON CONFLICT specification».
--
-- Обычный уникальный индекс делает ровно то же самое: NULL-ы в Postgres не
-- конфликтуют друг с другом (NULL <> NULL), поэтому статьи, написанные напрямую
-- в SQL и не имеющие source_post_id, по-прежнему могут существовать в любом
-- количестве.

drop index if exists blog.posts_source_post_id_key;

create unique index if not exists posts_source_post_id_key
    on blog.posts (source_post_id);
