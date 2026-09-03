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
| `/rss/ru.xml`, `/rss/en.xml` | RSS, отдельно на язык |
| `/sitemap.xml`, `/robots.txt` | генерируются из БД |
| `/og/default.png` | дефолтная og-картинка |
| `POST /api/revalidate` | сброс кэша по секрету в заголовке |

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

## Что здесь НЕ живёт

Комментарии, поиск, email-подписка. Старая статическая версия сайта
лежит в `legacy/` — она больше никуда не деплоится.
