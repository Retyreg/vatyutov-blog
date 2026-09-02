-- Откат 0003: вернуть частичный индекс (апсерт по source_post_id перестанет работать).
drop index if exists blog.posts_source_post_id_key;
create unique index if not exists posts_source_post_id_key
    on blog.posts (source_post_id) where source_post_id is not null;
