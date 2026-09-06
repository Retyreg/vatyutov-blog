# vatyutov.com

Двуязычный блог (RU + EN) Дмитрия Ватютова. Next.js на Vercel, контент — в
схеме `blog` того же проекта Supabase, что и [VYUD Publisher](https://publisher.vyud.tech).

Публикация статьи = одна строка в `blog.posts` + один вызов `/api/revalidate`.
Передеплой не нужен.

## Стек

- Next.js 16 (App Router) + TypeScript + Tailwind v4
- Supabase (PostgreSQL) — схема `blog`, чтение анон-ключом через RLS
- Vercel: хостинг, билды, CDN, Web Analytics
- Cloudflare: только регистратор и DNS (записи **DNS only**, не proxied)

## Маршруты

| Путь | Что |
|---|---|
| `/` | 307 на `/ru` или `/en` по `Accept-Language` (`src/proxy.ts`) |
| `/[locale]` | лента статей локали |
| `/[locale]/blog/[slug]` | статья |
| `/[locale]/tag/[tag]` | лента по тегу |
| `/[locale]/about` | о себе |
| `/[locale]/support` | поддержать блог: форма, счётчик, стена благодарности |
| `/[locale]/offer` | публичная оферта и реквизиты |
| `/[locale]/support/thanks`, `/canceled`, `/manage` | возврат после оплаты и управление подпиской |
| `/rss/ru.xml`, `/rss/en.xml` | RSS, отдельно на язык |
| `/sitemap.xml`, `/robots.txt` | генерируются из БД |
| `/og/default.png` | дефолтная og-картинка |
| `POST /api/revalidate` | сброс кэша по секрету в заголовке |
| `POST /api/support/checkout` | приём формы поддержки, редирект на оплату |
| `POST /api/webhooks/yookassa`, `.../lavatop` | уведомления платёжных систем |
| `GET /api/cron/charge-subscriptions` | ежедневное автосписание по подпискам ЮKassa |

## Локальный запуск

```bash
cp .env.example .env.local   # заполнить значения
npm install
npm run dev
```

Переменные окружения:

| Переменная | Где нужна | Что это |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | клиент + сервер | URL проекта Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | клиент + сервер | анон-ключ; публичен по устройству, RLS отдаёт только опубликованное |
| `NEXT_PUBLIC_SITE_URL` | сборка | канонический адрес: `https://vatyutov.com` |
| `REVALIDATE_SECRET` | только сервер | общий секрет с BlogAdapter в Publisher |

Переменные админки — в разделе [«Админка /admin»](#админка-admin), переменные
платежей — в разделе [«Поддержка»](#поддержка-донаты-и-подписка). Все они
серверные, без `NEXT_PUBLIC_`.

Сервис-роль ключ сайту **не нужен**: он только читает, и читает ровно то, что
видит любой посетитель. `npm run verify:bundle` после сборки проверяет, что ни
имя, ни значение серверного секрета не уехали в клиентский бандл.

## Как опубликовать статью одним SQL-запросом

Выполнить в Supabase SQL Editor (или через MCP) — схема `blog`, запись только
сервисной ролью:

```sql
insert into blog.posts (locale, slug, title, excerpt, body_md, status, published_at, reading_time_min)
values (
  'ru',
  'kak-ya-perestal-boyatsya-evals',
  'Как я перестал бояться evals',
  'Короткий лид на пару предложений — он же description и текст в ленте.',
  $md$
## Подзаголовок

Обычный markdown. Ссылки, списки, таблицы, блоки кода — всё поддерживается.
$md$,
  'published',
  now(),
  6
);
```

Затем сбросить кэш:

```bash
curl -X POST https://vatyutov.com/api/revalidate \
  -H "x-revalidate-secret: $REVALIDATE_SECRET" \
  -H "content-type: application/json" \
  -d '{"paths":["/ru","/ru/blog/kak-ya-perestal-boyatsya-evals"]}'
```

Статья появится на сайте за несколько секунд.

`paths` — это то, что нужно сбросить дополнительно; ленты, обе RSS и
`sitemap.xml` эндпоинт сбрасывает сам при любом вызове. Для `sitemap.xml` это
единственный работающий путь: metadata-роуты Next не подхватывают сброс тега
данных и иначе живут со старым содержимым до истечения своего часа.

### Подводные камни

- `published_at` обязателен при `status='published'` — это отдельный CHECK в
  схеме. Без него RLS-политика (`published_at <= now()`) молча спрятала бы
  статью, и искать причину пришлось бы долго.
- `published_at` в будущем — валидный способ отложить публикацию: строка есть,
  но публике не видна до наступления времени.
- Уникальность — по паре `(locale, slug)`. Один и тот же slug на RU и EN жить
  может и должен.

### Перевод

Обе версии связываются общим `translation_group`. Переключатель языка в шапке
показывается **только** если парная статья существует и опубликована.

```sql
-- EN-версия существующей RU-статьи
insert into blog.posts (translation_group, locale, slug, title, excerpt, body_md, status, published_at)
select translation_group, 'en', 'how-i-stopped-worrying-about-evals', 'How I stopped worrying about evals',
       'Short lead.', $md$## Subheading

Markdown here.$md$, 'published', now()
from blog.posts
where locale = 'ru' and slug = 'kak-ya-perestal-boyatsya-evals';
```

### Теги

```sql
insert into blog.tags (slug, name_ru, name_en) values ('evals', 'Evals', 'Evals')
on conflict (slug) do nothing;

insert into blog.post_tags (post_id, tag_id)
select p.id, t.id
from blog.posts p, blog.tags t
where p.locale = 'ru' and p.slug = 'kak-ya-perestal-boyatsya-evals' and t.slug = 'evals'
on conflict do nothing;
```

## Схема БД

Миграции — в `migrations/`, у каждой есть `_rollback.sql`.

- `0001_blog_schema.sql` — схема `blog`: `posts`, `tags`, `post_tags`, индексы,
  триггер `updated_at`, гранты, RLS. **Применена.**
- `0002_publisher_blog_channel.sql` — две nullable-колонки в `public` для
  этапа 2 (канал `blog` внутри Publisher). **Применена** (колонка
  `posts.blog_meta` на месте).
- `0003_blog_source_post_id_plain_unique.sql` — обычный уникальный индекс
  на `posts.source_post_id`. **Применена.**
- `0004_blog_covers_bucket.sql` — публичный бакет Storage `blog-covers` для
  обложек из админки (10 МБ, только изображения). **Применена.**
- `0005_blog_archive.sql` — `archived` и `source_url` для перенесённых записей.
  **Применена.**
- `0006_blog_source_url_plain_unique.sql` — обычный уникальный индекс на
  `posts.source_url`. **Применена.**
- `0007_blog_support.sql` — поддержка блога: `supporters`, `payments`,
  `subscriptions`, `webhook_events`, вьюха `supporters_public`, функция
  `support_stats()`. **НЕ применена.**

RLS: `anon` видит только `status='published' and published_at <= now()`.
Запись — исключительно `service_role`.

Схема `blog` должна быть в списке **Supabase → Data API → Exposed schemas**,
иначе анон-ключ получает `PGRST106 Invalid schema: blog` и сайт не собирается.

## Кэш и ревалидация

Страницы статические с фолбэком `revalidate = 3600`. Запросы к Supabase
помечены тегом `blog:posts`, и `/api/revalidate` сбрасывает **и** тег данных,
**и** переданные пути. Сбрасывать только пути недостаточно: страница
перерисовалась бы, подставив в себя тот же закэшированный ответ PostgREST.

Отсюда же требование к DNS: записи на Vercel держим **DNS only**. Проксирование
Cloudflare добавляет второй слой кэша, из-за которого ревалидация перестаёт
быть видимой посетителям.

## Проверка после деплоя

```bash
# Ждём "server: Vercel" и "x-vercel-cache"; строки cf-cache-status быть не должно —
# она означала бы, что записи проксируются Cloudflare и появился второй слой кэша.
curl -sI https://vatyutov.com/ru | grep -iE "^server|x-vercel-cache|cf-cache-status"

curl -sI https://www.vatyutov.com | grep -iE "^HTTP|^location"   # ждём 308 на апекс
npm run verify                                                   # сборка + проверка бандла
```

Замеры на живом домене (Lighthouse, мобильный профиль): статья — Performance 97,
SEO 100, Accessibility 100, Best Practices 100; лента — Performance 99, остальные 100.

## Админка `/admin`

Панель публикации внутри этого же проекта: `src/app/admin`, server actions в
`src/app/admin/actions.ts`, форма в `src/components/admin/PostForm.tsx`.
Отдельного сервиса нет: пишет в ту же схему `blog` сервисным ключом, после
сохранения сама сбрасывает кэш через `revalidateBlog()` — ту же процедуру,
что и `/api/revalidate`.

- **Вход** — GitHub OAuth, пропускается один логин из `ADMIN_GITHUB_LOGIN`.
  Сессия — подписанная HMAC cookie на 30 дней, серверного хранилища сессий
  нет; сменить `ADMIN_SESSION_SECRET` = разлогинить всех.
- **RU и EN** — две версии одной статьи в одной форме (общий
  `translation_group`), любую можно оставить пустой. Slug у каждой свой;
  пустой берётся из другой версии.
- **Текст** — сырой markdown в textarea, ничего не преобразуется; кнопка
  «Предпросмотр» гоняет его через тот же `renderMarkdown`, что и сайт.
- **Обложка** — файл уходит в публичный бакет Storage `blog-covers`
  (миграция `0004`), в `cover_url` ложится публичный URL. Можно вставить и
  готовый URL руками.
- **Черновики и отложенная публикация** — статус `draft` и `published_at` в
  будущем: обе возможности уже в схеме, форма их просто выставляет.
- Страница закрыта от индексации: `noindex` в layout и `Disallow: /admin`
  в robots.txt; в sitemap её нет, он строится из БД.

Переменные окружения админки (все — только серверные, без `NEXT_PUBLIC_`):

| Переменная | Что это |
|---|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | OAuth App в GitHub; callback `https://vatyutov.com/api/admin/auth/callback` |
| `ADMIN_GITHUB_LOGIN` | единственный логин GitHub, которому разрешён вход |
| `ADMIN_SESSION_SECRET` | подпись cookie сессии, `openssl rand -hex 32` |
| `SUPABASE_SERVICE_ROLE_KEY` | запись в `blog.*` и загрузка обложек; используется только в `src/lib/admin/db.ts` под `server-only` |

`npm run verify:bundle` дополнительно проверяет, что ни `GITHUB_CLIENT_SECRET`,
ни `ADMIN_SESSION_SECRET`, ни сервисный ключ не попали в клиентский бандл.

Для локальной разработки GitHub-у нужен второй OAuth App с callback
`http://localhost:3000/api/admin/auth/callback`: у одного приложения один
callback URL.

## Поддержка: донаты и подписка

Читатель может поддержать блог разово или подпиской на месяц. Платного
контента при этом не появляется: всё открыто всем, поддержка ничего не
отпирает и не даёт никаких прав. Формы — на нашем домене, оплата — редиректом
на страницу платёжной системы и обратно; ни одного стороннего JS-виджета.

### Два контура, один интерфейс

| | `yookassa` | `lavatop` |
|---|---|---|
| Для кого | российские карты, СБП, SberPay, T-Pay | иностранные карты, PayPal |
| Валюта | RUB | USD (EUR поддержана схемой) |
| Получатель | самозанятый (НПД), чеки ЮKassa шлёт в «Мой налог» сама | lava.top как площадка |
| Рекуррент | сохранённый способ оплаты, списывает **наш** крон | ведёт **сам провайдер** |
| Отмена подписки | закрыть строку в базе — крон перестаёт списывать | обязательно сказать API lava.top |

Оба реализуют интерфейс `SupportProvider` (`src/lib/support/types.ts`):
`createCheckout` и `parseWebhook`. Выше `src/lib/support/providers/`
приложение имён провайдеров не знает и работает только с нормализованными
событиями.

Контур выбирается по локали (`/ru` → ЮKassa, `/en` → lava.top), а не по
гео-IP: человек сам знает, какая у него карта, а IP врёт на VPN и в поездках.
На обеих страницах есть переключатель.

### Данные

Схема `blog`, миграция `0007`. Наружу торчат только вьюха
`supporters_public` (имена тех, кто сам разрешил их показать **и** чей платёж
прошёл) и функция `support_stats()` (два числа). Сами таблицы `anon` не
видит — ни грантов, ни политик.

Почта в открытом виде не хранится нигде: `email_hash` — sha256 для поиска и
уникальности, `email_enc` — AES-256-GCM на `PII_ENCRYPTION_KEY`. Шифрование в
Node, а не `pgp_sym_encrypt`: запись идёт через PostgREST, и ключ уезжал бы
аргументом SQL-запроса в логи базы, к тому же шифротексту. Расшифровка —
только в `/admin/support`.

### Как это крутится

1. Форма `POST /api/support/checkout` (обычная форма, не `fetch`: из `fetch`
   редирект на провайдера пришёл бы opaque-ответом). Заводит человека и
   платёж в статусе `pending`, зовёт провайдера, отвечает 303 на его страницу
   оплаты.
2. Провайдер присылает вебхук. Он записывается в `webhook_events` — пара
   `(provider, event_id)` уникальна, и это защита от повторов на уровне базы,
   а не проверкой чтением, которая пропустила бы два одновременных ретрая.
3. Событие применяется к платежу и подписке, после чего сбрасывается кэш
   страницы поддержки: тег `blog:support`, затем пути `/ru/support` и
   `/en/support`.
4. Раз в сутки (`vercel.json`, 06:00 UTC) крон списывает по подпискам ЮKassa,
   у которых подошёл срок. Итог приходит вебхуком — у обоих контуров ровно
   один путь изменения состояния.

Ключ идемпотентности автосписания — `sub:{id}:{yyyy-mm}`: одна попытка в
календарный месяц, сколько бы раз ни отработал крон. Три неудачных списания
подряд закрывают подписку; счётчик `failed_charges` живёт поверх месяцев,
потому что «три подряд» внутри одного месяца этот ключ сделал бы
недостижимыми.

### Управление подпиской без личного кабинета

Ссылка `/[locale]/support/manage?s={id}&t={token}`, где токен — HMAC-SHA256 от
id подписки на `SUPPORT_TOKEN_SECRET`. Подобрать нельзя, пароль заводить не
нужно, отозвать все ссылки разом = сменить секрет. Ссылка показывается на
`/support/thanks` сразу после первого платежа — и больше нигде, поэтому там же
написано «сохраните её». Потерявшим есть ссылка «напишите мне» в футере
`/support`.

### Настройка кабинетов

**ЮKassa.** В анкете при подключении указать `https://vatyutov.com/ru/support`
(что продаётся) и `https://vatyutov.com/ru/offer` (оферта, контакты и
реквизиты) — без этих двух страниц анкету не примут. После подключения:
Интеграция → HTTP-уведомления, адрес `https://vatyutov.com/api/webhooks/yookassa`,
события `payment.succeeded`, `payment.canceled`, `refund.succeeded`. Подписи у
уведомлений нет, поэтому из тела берётся только id платежа, а состояние
перезапрашивается у API — включать в кабинете больше событий безопасно, лишние
игнорируются.

**lava.top.** Создать руками два продукта: один с произвольной ценой (разовые
донаты), один с месячной подпиской. В `LAVATOP_OFFER_*_ID` кладутся
идентификаторы **цен** офферов, а не продуктов — так в API. Интеграции →
Публичное API: ключ API и отдельный ключ вебхука, адрес
`https://vatyutov.com/api/webhooks/lavatop`. Вебхук приходит с заголовком
`X-Api-Key`; lava.top отправляет их с IP `158.160.60.174`, но в код это не
зашито — Vercel не даёт гарантий по цепочке прокси.

### Переменные окружения

| Переменная | Что это |
|---|---|
| `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY` | Basic-авторизация к API ЮKassa |
| `LAVATOP_API_KEY` | заголовок `X-Api-Key` в наших запросах к lava.top |
| `LAVATOP_WEBHOOK_KEY` | ключ входящих вебхуков lava.top; отдельный от предыдущего намеренно |
| `LAVATOP_OFFER_ONE_TIME_ID`, `LAVATOP_OFFER_MONTHLY_ID` | id цен офферов из кабинета |
| `SUPPORT_TOKEN_SECRET` | подпись ссылки управления подпиской, `openssl rand -hex 32` |
| `PII_ENCRYPTION_KEY` | шифрование почты, 32 байта: `openssl rand -hex 32` |
| `CRON_SECRET` | защита `/api/cron/charge-subscriptions`; Vercel сам шлёт его в `Authorization` |

`npm run verify:bundle` проверяет, что ни одно из этих имён (кроме
`YOOKASSA_SHOP_ID` и `LAVATOP_OFFER_*` — это идентификаторы, а не секреты) и
ни одно их значение не попало в клиентский бандл.

### Как проверить

```bash
npm test    # разбор вебхуков и расписание списаний на фикстурах из спек провайдеров
npm run verify
```

Тесты гоняют дословные payload из спеки lava.top
(`gate.lava.top/docs/documentation.yaml`) и уведомления ЮKassa — сети и базы им
не нужно.

Живая проверка вебхука (событие будет отброшено как чужое, но покажет, что
маршрут поднялся и ключ сверяется):

```bash
curl -si https://vatyutov.com/api/webhooks/lavatop \
  -H "X-Api-Key: wrong" -H "content-type: application/json" -d '{}'   # ждём 401
```

Крон вручную:

```bash
curl -si https://vatyutov.com/api/cron/charge-subscriptions \
  -H "Authorization: Bearer $CRON_SECRET"
```

Сквозная проверка платежа делается тестовым магазином ЮKassa: те же
`YOOKASSA_SHOP_ID` и `YOOKASSA_SECRET_KEY`, только тестовые, и тестовая карта
из их документации. Вебхук при этом должен приходить на публичный адрес —
локальный `localhost` платёжные системы не примут, нужен превью-деплой Vercel
и его адрес в кабинете.

### Подводные камни

- **ЮKassa знает только один адрес возврата** и приводит на него и после
  успеха, и после отказа. Что случилось, выясняет сама страница
  `/support/thanks` — по статусу нашей строки платежа, а не по параметрам URL.
- **Подписку заводит вебхук, а не форма.** Человек может вернуться с оплаты
  раньше, чем придёт уведомление, — тогда на `thanks` вместо ссылки
  управления написано «обновите страницу через минуту».
- **Кэш поддержки — отдельный тег `blog:support`.** Читать эти данные через
  `blogClient()` нельзя: в нём зашит `blog:posts`, и стена благодарности
  сбрасывалась бы при сохранении статьи, а прошедший платёж не сбрасывал бы
  ничего.
- **Стена благодарности требует успешного платежа.** Строка `supporters`
  создаётся при нажатии кнопки, до оплаты; фильтр по `succeeded` живёт во
  вьюхе, а не в коде страницы.
- **Возвраты lava.top не содержат ссылки на контракт** — только почту, сумму и
  валюту. Платёж ищется по ним; если не нашёлся, событие остаётся в
  `webhook_events` с заполненным `error` и разбирается руками.

## Что здесь НЕ живёт

Комментарии, поиск, email-подписка и рассылки. Авторизации читателей нет:
единственный аккаунт на сайте — админский.

Платного контента тоже нет и не планируется. Поддержка ничего не отпирает —
все статьи открыты всем и всегда, а `/support` не заводит ни ролей, ни
доступов. Клиентских SDK и виджетов платёжных систем в бандле нет: и ЮKassa,
и lava.top живут только в серверных модулях, оплата идёт редиректом на их
страницу.

Старая статическая версия сайта лежит в `legacy/` — она больше никуда не
деплоится.
