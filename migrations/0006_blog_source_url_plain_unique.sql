-- Migration 0006 — заменить частичный уникальный индекс на source_url обычным.
--
-- Та же ошибка, что и в 0003, только для другого поля, и найдена тем же
-- способом: перенос записей делает апсерт через PostgREST
-- (`on_conflict=source_url`, `Prefer: resolution=merge-duplicates`), а
-- Postgres принимает ON CONFLICT только по индексу, который целиком покрывает
-- цель конфликта. У частичного индекса в цель пришлось бы добавлять и его
-- предикат, чего PostgREST выразить не умеет: перенос падал с
-- «no unique or exclusion constraint matching the ON CONFLICT specification»
-- на всех 111 записях.
--
-- Обычный уникальный индекс делает то же самое: NULL-ы в Postgres не
-- конфликтуют друг с другом, поэтому статьи, написанные в панели и не имеющие
-- source_url, по-прежнему могут существовать в любом количестве.
--
-- Вывод на будущее: в этой схеме частичные уникальные индексы не годятся ни
-- для одного поля, по которому делается апсерт.

drop index if exists blog.posts_source_url_key;

create unique index if not exists posts_source_url_key
    on blog.posts (source_url);
