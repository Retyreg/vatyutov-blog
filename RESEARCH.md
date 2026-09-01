# RESEARCH.md — этап 0, разведка Publisher перед блогом vatyutov.com

Дата: 2026-09-01. Источники: клон `github.com/Retyreg/VYUD-AI-Scheduler`
(HEAD `d6ac519`), живая база Supabase `VyudAI` (ref `vdduyndldbetdhwtilks`),
проверки через Supabase MCP и curl к Data API.

---

## 0. Главный вывод: страшного шага в проде нет

**Платформы не заданы ни Postgres-enum, ни CHECK-constraint.** Запрос по
`pg_constraint` для `posts` и `publisher_accounts` вернул только PK и FK.
`platform` — обычный `varchar NOT NULL`, `status` — `varchar` с default
`'scheduled'`, тоже без CHECK.

Значит ветка из брифа «если платформа задана Postgres-enum → ALTER TYPE ADD
VALUE отдельной транзакцией» **не нужна**. Набор платформ живёт в коде:
`backend/services/providers/__init__.py::_REGISTRY` плюс захардкоженные списки
во фронтенде. Добавление `blog` = регистрация класса в `_REGISTRY` + правка
списков в UI. Ноль DDL, ноль риска для существующих постов и аккаунтов.

---

## Что нужно от тебя, чтобы я начал этап 1

Три вопроса и один ack. Всё остальное в документе — справка.

- **A. Контент старого лендинга** (vision / traction / products / about):
  выбросить совсем или перенести текстом на `/[locale]/about`? По брифу
  `about` — статическая страница «о себе», это естественное место для части
  текста. (Подробности — §11.)
- **B. Старый деплой на VPS** (`deploy.sh` + `.github/workflows/deploy.yml`):
  удаляем, чтобы push в `main` не переписывал VPS параллельно с Vercel?
  По умолчанию не трогаю.
- **C. Старые файлы сайта** (`index.html`, `style.css`, `script.js`,
  `writing/`): удалить из корня или переложить в `legacy/`?
- **D. Ack на решения §8** — шесть штук, все с обоснованием. Если возражений
  нет, достаточно «§8 ок».

Плюс два действия руками с твоей стороны (§10): `blog` в Exposed schemas
Supabase и создание проекта/секретов на Vercel.

Миграции написаны и лежат в `migrations/`. **Ничего не применено.**

---

## 1. Фреймворк и структура бэкенда

| Что | Факт |
|---|---|
| Репозиторий | `github.com/Retyreg/VYUD-AI-Scheduler` |
| Бэкенд | FastAPI (Python), entrypoint `backend/main.py`, uvicorn, systemd `publisher-api`, порт 8000 |
| Фронтенд | SvelteKit, `frontend~/`, systemd `publisher-frontend`, порт 3000 |
| Сервер | `38.180.243.126`, код в `/root/publisher_app`, nginx + Let's Encrypt |
| Доступ к БД | НЕ Supabase SDK. Прямые HTTP-запросы к PostgREST (`{SUPABASE_URL}/rest/v1/...`) через httpx |
| Ключи | `SUPABASE_SERVICE_KEY` в бэкенде; RLS обходится намеренно, скоуп по `user_id` фильтруется в коде |

Роутеры подключаются в `backend/main.py:86-96`:

```
/api/auth  /api/posts  /api/accounts  /api/ai  /api/prompts
/api/api-keys  /api/media  /api/reels  /api/analytics  /api/admin
/api/credits/* + /api/telegram/webhook
```

Файлы, которые интересуют этап 2:
`backend/routers/posts.py` (419 строк), `backend/routers/accounts.py` (788),
`backend/services/scheduler.py` (907), `backend/services/providers/`.

Замечание про роутинг из CLAUDE.md проекта: роутеры объявляются **без**
собственного префикса, префикс задаёт `main.py`. Иначе получается `/api/x/x/...`.

---

## 2. Модель posts и accounts

Таблица аккаунтов называется **`publisher_accounts`**, не `accounts`
(в брифе и в CLAUDE.md Publisher написано `accounts` — это неточность).

**`public.posts`** (361 строка):

```
id uuid pk default gen_random_uuid()
content text NOT NULL          -- единственное текстовое поле, плоское
platform varchar NOT NULL      -- без enum, без CHECK
status varchar default 'scheduled'
scheduled_at timestamptz default now()
published_at timestamptz
created_at / updated_at timestamptz default now()
utm_tag varchar
channel_id varchar
user_id uuid -> auth.users(id)
platform_post_id text
account_id uuid -> publisher_accounts(id) ON DELETE CASCADE
retry_count int NOT NULL default 0
next_retry_at timestamptz
image_url text
prompt_id uuid -> prompts(id) ON DELETE SET NULL
generation_context jsonb       -- в текущем коде не читается и не пишется нигде
last_error text
attachments jsonb
```

**`public.publisher_accounts`** (11 строк):

```
id uuid pk / platform varchar NOT NULL / token text NOT NULL (шифрованный)
channel_id varchar / channel_name varchar / name text
is_active bool default true / connected_at / created_at / updated_at
user_id uuid -> auth.users(id)
refresh_token text / token_expires_at / refresh_token_expires_at / expiry_alerted_at
last_checked_at / last_check_ok bool / last_check_error text
upload_token text
```

RLS включён на обеих: политики `auth.uid() = user_id` для CRUD и
`auth.role() = 'service_role'` на ALL. Бэкенд ходит service-ключом.

**Дырка для этапа 2:** у поста нет ни `title`, ни `slug`, ни `locale`.
BlogAdapter обязан их валидировать — значит им нужно место. Решение ниже.

---

## 3. Паттерн адаптеров — есть, и он ровно тот, что нужен

`backend/services/providers/base.py` — ABC `SocialProvider`:

```python
@classmethod
def from_account(cls, account: dict) -> "SocialProvider"     # abstract
async def publish(content: str, image_url: str|None) -> PostResult   # abstract
async def send_attachments(attachments: list, reply_to=None) -> None # default no-op
async def fetch_stats(platform_post_id: str|None) -> StatsResult     # default пустой
async def validate() -> tuple[bool, str]                             # default (True, "")
```

`PostResult(platform_post_id, raw)`, `StatsResult(views, likes, comments,
shares, subscribers, raw, unavailable_reason)`, `PartialPublishError`.

Реестр в `providers/__init__.py`: `telegram, linkedin, vk, instagram, x, ok`
(в CLAUDE.md Publisher список устарел — там ещё «VK в роадмапе»).
`get_provider(platform, account)` бросает `ValueError` на неизвестной платформе.

Ещё одно место, где платформа что-то значит:
`backend/services/llm_verify.py:43` — `NO_MARKDOWN_PLATFORMS = {"vk",
"instagram", "x", "ok"}`. **`blog` туда добавлять нельзя** — это
единственный канал, где markdown и есть смысл.

---

## 4. Шедулер

`backend/services/scheduler.py`, APScheduler (`AsyncIOScheduler`, UTC),
стартует из lifespan в `main.py`. Джобы:

| Джоба | Интервал |
|---|---|
| `auto_publish` → `check_and_publish_scheduled_posts` | 1 мин |
| `analytics_refresh` → `refresh_analytics` | 30 мин |
| `reconcile_stuck_publishing` | 5 мин |
| `token_expiry_alerts` | 24 ч |

Выборка «пора публиковать»:

```
or=(status.eq.scheduled,and(status.eq.retrying,next_retry_at.lte.{now}))
scheduled_at=lte.{now}   order=scheduled_at.asc
```

Дальше `_publish_post()`:

1. **`_claim_post()` — атомарный CAS.** Условный PATCH
   `status in (draft,scheduled,retrying,failed) → publishing`. PostgREST
   возвращает изменённые строки; пустой ответ = claim не наш, выходим.
   Это единственная защита от двойной публикации.
2. `_fetch_account()` + `_ensure_fresh_token()` (обновление токена для
   linkedin / instagram / x / ok; для остальных no-op).
3. `get_provider(platform, account).publish(content, image_url)`.
4. Успех → `status='published'`, `published_at=now()`,
   `platform_post_id=result.platform_post_id`, `next_retry_at=NULL`;
   затем `send_attachments()`; затем `_mark_account_health(ok=True)`.
5. `PartialPublishError` → сразу терминальный `failed`, без ретраев.
6. Прочее исключение → `_handle_failure()`: `MAX_RETRIES = 3`,
   backoff `RETRY_DELAYS = [5, 15, 45]` минут, статус `retrying`,
   причина в `last_error` (обрезается до 500 символов, показывается в UI).

Статусы фактически используемые: `draft, scheduled, publishing, published,
retrying, failed` (+ `cancelled` в документации, в коде клейма не участвует).
Посты, зависшие в `publishing` дольше 15 минут, разгребает
`reconcile_stuck_publishing`.

`publish_post_now(post_id)` гоняет пост через тот же `_publish_post`, так что
ручная публикация и шедулер неотличимы по эффектам.

**Вывод:** BlogAdapter ничего не должен знать про статусы и ретраи. Он
реализует `publish()` и получает всю машину состояний даром.

---

## 5. Бакет Supabase Storage

Один публичный бакет — **`post-media`**:

- `backend/services/media_urls.py:13` — `MEDIA_BUCKET = "post-media"`,
  сюда же `is_own_media_url()` (проверка, что URL вложения — наш).
- `backend/routers/media.py` — `/upload` (картинки) и `/upload-document`.
- `backend/routers/ai.py:597` — `generate_image` пишет туда же, но литералом
  `bucket = "post-media"`, а не константой. Мелкий долг, трогать не обязательно.
- `backend/services/reels/storage.py:16` — тоже `post-media`, под `reels/...`.

В проекте есть второй бакет `sources`, приватный — блога не касается.

Публичный URL: `{SUPABASE_URL}/storage/v1/object/public/post-media/{filename}`.
Обложки блога кладём туда же. Новых хранилищ не заводим.

---

## 6. Кредиты публикацию не трогают

Списания (`_charge_or_402`) нашлись только в `backend/routers/ai.py` —
генерация текста, контент-план, генерация картинки. В прочитанных путях
публикации (`services/scheduler.py` целиком, `routers/posts.py` в части
создания и валидации) списаний нет. `posts.py` я прочитал не полностью, так
что формулирую осторожно: похоже, публикация в blog-канал ничего стоить не
будет — доперепроверю перед этапом 2, до тех пор монетизацию не трогаем.

---

## 7. Блокер, который я снять не могу: схема `blog` не отдаётся через Data API

Проверено эмпирически, anon-ключом:

```
GET /rest/v1/posts   Accept-Profile: blog
→ 406 PGRST106 "Only the following schemas are exposed: public, graphql_public"
```

Чтение `blog.posts` анон-ключом невозможно, пока `blog` не добавлена в
**Data API → Exposed schemas**. Это действие в дашборде Supabase — по нашим
правилам зона Димы (см. «Что делаешь руками» ниже). Гранты (`GRANT USAGE ON
SCHEMA` + `GRANT SELECT`) я кладу в миграцию 0001 — без них RLS-политики дадут
permission denied ещё до вычисления политики.

Альтернатива, которая обошлась бы без дашборда: читать сайтом не anon-ключом,
а service-role только на сервере (весь рендер и так статический / on-demand,
клиент в базу не ходит). Это отступление от брифа, поэтому по умолчанию не
делаю — но если не хочется трогать настройки прод-проекта Publisher, скажи,
и переключимся одной правкой в клиенте.

---

## 8. Решения, которые я принял (нужен твой ack)

**8.1. Где живут title/slug/locale поста Publisher → `public.posts.blog_meta jsonb`,
одна additive nullable-колонка.**
Альтернативы: (а) переиспользовать мёртвую `generation_context jsonb` — ноль
DDL, но имя врёт про содержимое; (б) парсить front-matter из `content` —
отвергаю: тот же `content` уходит в соцсети, и первая же статья, начинающаяся
с `---`, ломает парсер.

**8.2. Конфигурация blog-аккаунта.** `token` = зашифрованный секрет
`/api/revalidate` (той же `services/encryption.encrypt`, что и все токены;
`token` всё равно NOT NULL). `config jsonb` (новая nullable-колонка на
`publisher_accounts`) = `{site_url, default_locale}`. `channel_name` остаётся
человекочитаемым именем для UI.

**8.3. Идемпотентность BlogAdapter** — по `blog.posts.source_post_id`
(uuid поста Publisher, уникальный partial-индекс), а не только по
`(locale, slug)`. Иначе правка slug при повторной публикации родит дубль
вместо апдейта. Апсерт — тем же идиомом, что уже есть в `refresh_analytics`:
`Prefer: resolution=merge-duplicates` + `on_conflict`.

**8.4. Добавил CHECK, которого не было в брифе:**
`status <> 'published' or published_at is not null`. Причина: RLS-политика из
брифа (`published_at <= now()`) делает строку с `published_at IS NULL`
невидимой молча — `NULL <= now()` даёт NULL, то есть false. Пусть это будет
громкая ошибка вставки. Если считаешь лишним — уберу.

**8.5. `markdownToPlainText` пишем в репозитории Publisher, на Python** —
`backend/services/markdown_text.py` + тесты в `backend/tests/`. Функция нужна
соцканалам, а они целиком в Python. В репозитории сайта ей делать нечего.

**8.6. Аналитика blog-канала.** `fetch_stats()` возвращает пустой
`StatsResult` с выставленным `unavailable_reason` — тогда `refresh_analytics`
молчит про этот пост, вместо того чтобы логировать «пустая статистика» каждые
30 минут по каждой статье. `validate()` — дешёвый пинг сайта, чтобы бейдж
здоровья аккаунта работал как у остальных платформ.

---

## 9. План миграций

Оба файла лежат в `migrations/`, у каждого есть `_rollback.sql`.
**Ничего не применял.** Жду подтверждения.

| Файл | Что делает | Риск для прода Publisher |
|---|---|---|
| `0001_blog_schema.sql` | `create schema blog` + `posts` / `tags` / `post_tags`, индексы, триггер `updated_at`, гранты, RLS-политики | Нулевой: `public` не затрагивается вообще |
| `0002_publisher_blog_channel.sql` | `posts.blog_meta jsonb`, `publisher_accounts.config jsonb` | Минимальный: две nullable-колонки без default, таблица не переписывается, текущий код их не видит |

Порядок: 0001 нужен до этапа 1; 0002 — только перед этапом 2, раньше не нужен.
Обе аддитивны и обратимы.

RLS-политики в 0001:
- `blog.posts` — anon SELECT при `status='published' and published_at is not null
  and published_at <= now()`.
- `blog.tags` — anon SELECT `true` (у тегов нет статуса, политика из брифа к ним
  не применима буквально).
- `blog.post_tags` — anon SELECT только для связок опубликованных статей, иначе
  по тегам можно пересчитать черновики.
- Запись во всех трёх — только service_role (плюс явный `REVOKE` у anon).

---

## 10. Что делаешь руками ты (я не могу и не буду)

1. **Supabase → Settings → Data API → Exposed schemas: добавить `blog`.**
   Без этого сайт не прочитает ни одной статьи (п. 7).
2. **Cloudflare DNS** — записи на Vercel, DNS only (серое облако), SSL/TLS
   Full (strict), выключенные Auto Minify / Rocket Loader / Email Obfuscation /
   Always Online. Значения записей берём из UI Vercel при добавлении домена.
3. **Vercel** — создать проект `vatyutov-blog` в команде
   `vatyutovd-gmailcoms-projects` и внести секреты окружения:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `REVALIDATE_SECRET`, `NEXT_PUBLIC_SITE_URL`.
   Ввод новых секретов — всегда твоя зона.
4. **`REVALIDATE_SECRET`** — сгенерируй один раз, положи и в Vercel, и в
   blog-аккаунт Publisher (через UI Publisher, значение шифруется в `token`).

Всё остальное — миграции, код, деплой, смоук — беру на себя после твоего «го».

---

## 11. Что меняется в существующем vatyutov.com

Сейчас в этом репозитории лежит статический одностраничник (`index.html`,
`style.css`, `script.js`), деплой по SSH на VPS `78.140.246.185` в
`/var/www/vatyutov` (`deploy.sh` + `.github/workflows/deploy.yml`), аналитика —
Яндекс.Метрика `108977093`, одна статья `writing/six-ai-products-solo.html`.
Коммитов в репозитории нет ни одного.

Ты подтвердил: трафика и старого контента на домене нет, legacy-редиректы не
нужны. Поэтому:

- Next.js-приложение занимает домен целиком, `/` редиректит на `/ru` или `/en`
  по Accept-Language, главная локали — лента статей (как в брифе).
- Предлагаю вывести из строя старый деплой на VPS: удалить `deploy.sh` и
  `.github/workflows/deploy.yml`, чтобы push в `main` не переписывал сайт на
  VPS параллельно с Vercel. Пока не ответишь — оставляю оба файла на месте
  (вопрос B ниже).
- Аналитика — только Vercel Web Analytics. Метрика не переносится.
- Старые `index.html` / `style.css` / `script.js` / `writing/` из корня уходят
  (вопрос C ниже — удалить или сложить в `legacy/`).

---

## 12. Порядок дальше

1. Ты читаешь этот документ и миграции, говоришь «го» (и отвечаешь на вопрос
   про лендинг из п. 11 и на решения п. 8).
2. Я применяю `0001_blog_schema.sql`, ты включаешь `blog` в Exposed schemas,
   я проверяю чтение anon-ключом тем же curl-ом, что в п. 7.
3. Этап 1 целиком: Next.js + деплой + домен + чек-лист DNS/кэша + Lighthouse.
4. Только после зелёного этапа 1 — `0002` и этап 2 (BlogAdapter,
   `markdown_to_plain_text`, автоанонсы-черновики).
