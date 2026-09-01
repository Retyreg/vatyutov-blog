-- Откат 0002. Колонки nullable и никем, кроме blog-канала, не читаются.
alter table public.posts              drop column if exists blog_meta;
alter table public.publisher_accounts drop column if exists config;
