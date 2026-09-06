-- Откат 0007. Удаляет всю историю поддержки: платежи, подписки, людей.
-- Восстановить её будет неоткуда — у провайдеров останутся только их
-- собственные записи. Запускать только осознанно.
--
-- Порядок обратен созданию: payments ссылается и на supporters, и на
-- subscriptions.

drop view     if exists blog.supporters_public;
drop function if exists blog.support_stats();

drop table if exists blog.webhook_events;
drop table if exists blog.payments;
drop table if exists blog.subscriptions;
drop table if exists blog.supporters;
