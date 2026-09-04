-- Откат 0006: вернуть частичный индекс. После отката апсерт по source_url
-- снова перестанет работать — откатывать имеет смысл только вместе с 0005.

drop index if exists blog.posts_source_url_key;

create unique index if not exists posts_source_url_key
    on blog.posts (source_url) where source_url is not null;
