-- Migration 0007 — поддержка блога: разовые донаты и ежемесячная подписка.
-- Проект Supabase VyudAI (ref: vdduyndldbetdhwtilks), схема blog.
--
-- Весь контент остаётся открытым: платёж ничего не отпирает. Поэтому здесь нет
-- ни ролей, ни доступов — только учёт денег и «стена благодарности».
--
-- Два платёжных контура: yookassa (RUB, самозанятый, рекуррент по сохранённому
-- способу оплаты — списания инициируем мы) и lavatop (USD/EUR, рекуррент ведёт
-- сама lava.top). Отсюда почти все развилки ниже: next_charge_at и счётчик
-- неудачных списаний нужны только первому.
--
-- Персональные данные. Email в открытом виде не хранится: email_hash —
-- sha256 нормализованного адреса (ключ идемпотентности и уникальности),
-- email_enc — AES-256-GCM на ключе PII_ENCRYPTION_KEY. Шифрование и
-- расшифровка происходят в Node, а не в Postgres: pgp_sym_encrypt через
-- PostgREST означал бы, что ключ ездит аргументом запроса и оседает в логах
-- базы и pg_stat_statements — то есть в одном месте с шифротекстом.
-- Расшифровка вызывается только из /admin/support.
--
-- Идемпотентна: всё через IF NOT EXISTS / DROP ... IF EXISTS.
-- Откат — в 0007_blog_support_rollback.sql.
--
-- Порядок создания таблиц продиктован внешними ключами:
-- supporters → subscriptions → payments.

-- ---------------------------------------------------------------- supporters

create table if not exists blog.supporters (
    id           uuid primary key default gen_random_uuid(),

    -- sha256(lower(trim(email))). Уникален: один человек — одна строка,
    -- сколько бы раз он ни поддержал. Хэш, а не сам адрес, потому что поиск
    -- «этот человек уже есть?» не требует уметь прочитать адрес.
    email_hash   text        not null unique,

    -- AES-256-GCM, base64: iv:tag:ciphertext. Нужен ровно для одного случая —
    -- посмотреть в админке, кому вернуть деньги или кто написал.
    email_enc    text        not null,

    -- Имя для стены благодарности: только то, что человек сам вписал.
    -- NULL — «поддержал молча».
    display_name text,
    is_public    boolean     not null default false,

    created_at   timestamptz not null default now()
);

comment on table blog.supporters is
    'Люди, поддержавшие блог. Email только в виде хэша и шифротекста — открытым не хранится нигде.';

-- ------------------------------------------------------------- subscriptions

create table if not exists blog.subscriptions (
    id             uuid primary key default gen_random_uuid(),

    -- restrict, а не cascade: удалить человека, за которым числятся платежи,
    -- нельзя — это молча испортило бы финансовую историю.
    supporter_id   uuid        not null references blog.supporters(id) on delete restrict,

    provider       text        not null check (provider in ('yookassa', 'lavatop')),

    -- yookassa — payment_method_id сохранённого способа оплаты;
    -- lavatop — parentContractId, он же идентификатор подписки на их стороне.
    provider_ref   text        not null,

    amount         numeric(12, 2) not null check (amount > 0),
    currency       text        not null check (currency in ('RUB', 'USD', 'EUR')),
    status         text        not null default 'active'
                                check (status in ('active', 'past_due', 'canceled')),

    -- Когда крон должен списать в следующий раз. Только для yookassa:
    -- у lava.top рекуррент на их стороне, и выдуманная нами дата
    -- расходилась бы с реальной.
    next_charge_at timestamptz,

    -- Подряд идущих неудачных списаний. Три — и подписка отменяется.
    -- Счётчик, а не подсчёт по payments: попытки размазаны по месяцам, а
    -- ключ идемпотентности ЮKassa (sub:{id}:{yyyy-mm}) разрешает одну попытку
    -- в календарный месяц — «три подряд» иначе просто недостижимо.
    failed_charges int         not null default 0,

    canceled_at    timestamptz,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now(),

    constraint subscriptions_next_charge_only_yookassa
        check (provider = 'yookassa' or next_charge_at is null)
);

-- Две ЖИВЫЕ подписки на один и тот же способ оплаты — это ошибка обработки
-- вебхука, за которую человек заплатит дважды. А вот отменить и через полгода
-- подписаться той же картой — нормально, поэтому индекс частичный.
create unique index if not exists subscriptions_provider_ref_live_key
    on blog.subscriptions (provider, provider_ref)
    where status <> 'canceled';

-- Единственный запрос крона: кого пора списывать.
create index if not exists subscriptions_due_idx
    on blog.subscriptions (next_charge_at)
    where provider = 'yookassa' and status in ('active', 'past_due');

create index if not exists subscriptions_supporter_idx
    on blog.subscriptions (supporter_id);

comment on table blog.subscriptions is
    'Ежемесячная поддержка. Для yookassa списания инициирует крон, для lavatop — сам провайдер.';

-- ------------------------------------------------------------------ payments

create table if not exists blog.payments (
    id                  uuid primary key default gen_random_uuid(),

    provider            text not null check (provider in ('yookassa', 'lavatop')),

    -- yookassa — id платежа; lavatop — contractId (у продления он свой,
    -- поэтому уникальность не съедает рекуррентные списания).
    provider_payment_id text not null,

    supporter_id        uuid not null references blog.supporters(id) on delete restrict,

    -- set null, а не restrict: подписку можно было бы захотеть вычистить,
    -- но платежи по ней — это история денег, она остаётся.
    subscription_id     uuid references blog.subscriptions(id) on delete set null,

    kind                text not null
                             check (kind in ('one_time', 'subscription_initial', 'subscription_renewal')),

    amount              numeric(12, 2) not null check (amount > 0),
    currency            text not null check (currency in ('RUB', 'USD', 'EUR')),

    status              text not null default 'pending'
                             check (status in ('pending', 'succeeded', 'canceled', 'refunded')),

    -- Локаль, из которой пришли: нужна и для страницы возврата, и чтобы
    -- понимать, какой контур людям реально нужен.
    locale              text not null check (locale in ('ru', 'en')),

    -- Последний payload провайдера целиком. Дешёвая страховка: если мы
    -- разобрали событие неправильно, восстановить правду можно отсюда,
    -- а не запросом в поддержку провайдера.
    raw                 jsonb not null default '{}'::jsonb,

    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now(),

    unique (provider, provider_payment_id)
);

create index if not exists payments_supporter_idx on blog.payments (supporter_id);
create index if not exists payments_created_idx   on blog.payments (created_at desc);
create index if not exists payments_status_idx    on blog.payments (status, created_at desc);

comment on table blog.payments is
    'Все платежи обоих провайдеров. Строка появляется в статусе pending при создании счёта, статус доводит вебхук.';

-- ------------------------------------------------------------ webhook_events

-- Защита от повторов. Провайдеры ретраят уведомления (ЮKassa — пока не увидит
-- 200, поэтому мы всегда отвечаем 200), и без этой таблицы одно продление
-- легко превратилось бы в два платежа и два продления срока.
create table if not exists blog.webhook_events (
    id           uuid primary key default gen_random_uuid(),
    provider     text        not null check (provider in ('yookassa', 'lavatop')),

    -- Собственного id события у большинства вебхуков lava.top нет, поэтому
    -- ключ собирается из типа события и contractId — см. providers/lavatop.
    event_id     text        not null,

    payload      jsonb       not null,
    received_at  timestamptz not null default now(),

    -- NULL — событие принято, но обработка не дошла до конца. Вместе с error
    -- это список того, что нужно разобрать руками.
    processed_at timestamptz,
    error        text,

    unique (provider, event_id)
);

create index if not exists webhook_events_unprocessed_idx
    on blog.webhook_events (received_at desc)
    where processed_at is null;

-- ---------------------------------------------------------------- updated_at

drop trigger if exists subscriptions_set_updated_at on blog.subscriptions;
create trigger subscriptions_set_updated_at
    before update on blog.subscriptions
    for each row execute function blog.set_updated_at();

drop trigger if exists payments_set_updated_at on blog.payments;
create trigger payments_set_updated_at
    before update on blog.payments
    for each row execute function blog.set_updated_at();

-- ------------------------------------------------------- публичная витрина
--
-- Ни одна из таблиц выше не видна анону — ни грантов, ни политик. Наружу
-- торчат ровно две вещи: список имён и два числа.
--
-- Вьюха намеренно оставлена с security_invoker = off (дефолт PostgreSQL):
-- она исполняется с правами владельца, и именно это позволяет анону читать
-- сквозь неё, пока сама blog.supporters закрыта наглухо. С
-- security_invoker = on вьюха вернула бы пустоту.
--
-- Условие «есть успешный платёж» здесь не украшение: строка supporters
-- создаётся в момент нажатия кнопки, до оплаты. Без него на стене
-- благодарности оказался бы каждый, кто открыл форму и передумал.

drop view if exists blog.supporters_public;
create view blog.supporters_public as
    select s.display_name,
           s.created_at
    from blog.supporters s
    where s.is_public
      and s.display_name is not null
      and btrim(s.display_name) <> ''
      and exists (
          select 1 from blog.payments p
          where p.supporter_id = s.id and p.status = 'succeeded'
      )
    order by s.created_at desc;

comment on view blog.supporters_public is
    'Стена благодарности: только имена тех, кто сам разрешил их показать и чей платёж прошёл.';

-- Суммы наружу не отдаются намеренно — ни общая, ни средняя. Публике
-- показываем «сколько людей», а не «сколько денег».
drop function if exists blog.support_stats();
create function blog.support_stats()
returns table (supporters_count bigint, active_subscriptions bigint)
language sql
stable
security definer
-- Прибитый search_path обязателен для security definer: без него вызывающий
-- может подсунуть свою схему с таблицей payments и исполнить свой код с
-- правами владельца функции.
set search_path = pg_catalog, pg_temp
as $$
    select
        (select count(distinct p.supporter_id) from blog.payments p where p.status = 'succeeded'),
        (select count(*) from blog.subscriptions s where s.status = 'active');
$$;

-- ---------------------------------------------------------------- grants
--
-- RLS без грантов бессмысленна, и наоборот: anon получает permission denied
-- ещё до вычисления политик. Здесь ставка сделана на гранты — анону не выдано
-- ничего, RLS ниже включена как второй слой на случай ручной раздачи прав.

grant usage on schema blog to anon, authenticated, service_role;

grant all on blog.supporters, blog.payments, blog.subscriptions, blog.webhook_events
    to service_role;

revoke all on blog.supporters, blog.payments, blog.subscriptions, blog.webhook_events
    from anon, authenticated;

grant select on blog.supporters_public to anon, authenticated, service_role;

revoke execute on function blog.support_stats() from public;
grant execute on function blog.support_stats() to anon, authenticated, service_role;

-- ---------------------------------------------------------------- RLS

alter table blog.supporters     enable row level security;
alter table blog.payments       enable row level security;
alter table blog.subscriptions  enable row level security;
alter table blog.webhook_events enable row level security;

-- Политик нет и не должно быть: запись и чтение этих таблиц — только
-- service_role, который RLS обходит. Всё, что нужно публике, отдают
-- supporters_public и support_stats().
