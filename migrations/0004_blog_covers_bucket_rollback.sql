-- Откат 0004: удалить объекты бакета и сам бакет.
-- Уничтожает загруженные обложки — перед запуском убедиться, что они не нужны.

delete from storage.objects where bucket_id = 'blog-covers';
delete from storage.buckets where id = 'blog-covers';
