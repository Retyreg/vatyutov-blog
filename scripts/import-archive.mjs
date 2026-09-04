/**
 * Перенос записей с прежних площадок в схему blog.
 *
 * Источники и их особенности:
 *
 *   teletype — vatyutov.ru. Лента /data/rss?offset=N отдаёт полные тела в
 *     content:encoded, по 10 записей на страницу. Разметка чистая и
 *     семантическая. Записи идут в ОСНОВНУЮ ленту с исходными датами.
 *
 *   blogger — «Vatyutov. Tech». Публичная лента отдаёт полные тела в JSON.
 *     Разметка вставлена из Word: span и div вложены в несколько слоёв,
 *     встречаются o:p и v:* из офисных пространств имён. Записи идут в АРХИВ,
 *     короче MIN_WORDS слов пропускаются.
 *
 * Идемпотентность — по blog.posts.source_url (уникальный индекс, миграция
 * 0005). Повторный прогон обновляет запись, а не создаёт вторую.
 *
 * Картинки перезаливаются в Storage: исходные хосты уже осыпаются (fbcdn,
 * work-zilla, старые googleusercontent), и оставлять на них ссылки — значит
 * получить блог с дырами вместо иллюстраций через год. Не скачавшаяся
 * картинка остаётся ссылкой на оригинал, запись из-за неё не теряется.
 *
 * Запуск:
 *   node scripts/import-archive.mjs --source teletype --dry-run
 *   node scripts/import-archive.mjs --source blogger --limit 5
 *   node scripts/import-archive.mjs --source teletype
 */
import { createHash } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// ------------------------------------------------------------------ настройки

const BUCKET = "blog-covers";
/** Префикс внутри бакета: перенесённые картинки отделены от обложек. */
const MEDIA_PREFIX = "imported";
/** Записи короче этого не переносим: на сайте они выглядят как сбой переноса. */
const MIN_WORDS = 100;

/**
 * Адреса, которые не переносим: публикация вышла дважды, и её текст уже
 * приехал под другим адресом. Список живёт здесь, а не в разовой правке базы,
 * иначе следующий прогон переноса возвращает дубль обратно — так и случилось.
 * Редирект со второго адреса задан в scripts/generate-redirects.mjs.
 */
const DUPLICATE_SOURCES = new Set(["https://vatyutov.ru/-IXRH02Ic7s"]);
const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const flag = (name) => args.includes(`--${name}`);

const SOURCE = opt("source");
const DRY = flag("dry-run");
const LIMIT = Number.parseInt(opt("limit", "0"), 10) || 0;
const CACHE = opt("cache", ".import-cache");

if (!["teletype", "blogger"].includes(SOURCE)) {
  console.error("Укажи --source teletype или --source blogger");
  process.exit(1);
}

// --------------------------------------------------------------- окружение

function env(name) {
  const line = readFileSync(".env.local", "utf8")
    .split("\n")
    .find((l) => l.startsWith(`${name}=`));
  const value = line?.slice(name.length + 1).trim().replace(/^"|"$/g, "");
  if (!value) throw new Error(`${name} не задана в .env.local`);
  return value;
}

const SUPABASE_URL = env("NEXT_PUBLIC_SUPABASE_URL");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const restHeaders = {
  apikey: SERVICE_KEY,
  authorization: `Bearer ${SERVICE_KEY}`,
  "content-type": "application/json",
  "accept-profile": "blog",
  "content-profile": "blog",
};

// ------------------------------------------------------------ HTML → markdown

const BLOCK = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li",
  "blockquote", "pre", "figure", "figcaption", "hr", "table", "tr", "section", "article"]);

/**
 * Микро-разбор HTML в дерево. Полноценный парсер здесь не нужен: вход — две
 * известные площадки, и набор тегов у них снят заранее.
 */
function parseHtml(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const VOID = new Set(["br", "img", "hr", "meta", "link", "source", "input"]);
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:.-]*)((?:\s+[^\s=>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s">]+))?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const [full, closing, tagRaw, attrRaw, selfClose, text] = m;
    if (full.startsWith("<!--")) continue;
    if (text !== undefined) {
      stack[stack.length - 1].children.push({ tag: "#text", value: text });
      continue;
    }
    const tag = tagRaw.toLowerCase();
    if (closing) {
      // Закрываем ближайший подходящий тег; лишние закрывашки игнорируем.
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    for (const a of attrRaw.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s">]+))/g)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    }
    const node = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(tag) && !selfClose) stack.push(node);
  }
  return root;
}

function decode(text) {
  const named = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", laquo: "«",
    raquo: "»", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘",
    ldquo: "“", rdquo: "”", bull: "•", middot: "·", deg: "°", copy: "©", reg: "®",
    trade: "™", euro: "€", times: "×", minus: "−", frac12: "½", shy: "",
  };
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number.parseInt(d, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (full, name) => named[name.toLowerCase()] ?? full);
}

/** Экранируем то, что иначе станет разметкой при обратном чтении markdown. */
function escapeMd(text) {
  return text.replace(/([\\`*_[\]])/g, "\\$1").replace(/^(\s*)([#>-])/gm, "$1\\$2");
}

/** Обрамляет текст разметкой, оставляя краевые пробелы снаружи. */
function wrap(text, marker) {
  const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!m || !m[2]) return text;
  return `${m[1]}${marker}${m[2]}${marker}${m[3]}`;
}

/**
 * Заголовок, целиком набранный жирным, — привычка вордовской вёрстки.
 * В markdown «## **Текст**» лишнее: заголовок и так выделен.
 */
function unemphasize(text) {
  return text
    .replace(/(?<!\\)\*\*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Убирает всю выделительную разметку: нужно там, где обёртка своя. */
function stripEmphasis(text) {
  return text.replace(/(?<!\\)[*_]{1,3}/g, "").replace(/\s{2,}/g, " ").trim();
}

function inline(node, ctx) {
  if (node.tag === "#text") {
    const raw = decode(node.value).replace(/\s+/g, " ");
    return ctx.raw ? raw : escapeMd(raw);
  }
  const kids = () => node.children.map((c) => inline(c, ctx)).join("");
  switch (node.tag) {
    case "br":
      // Жёсткий перенос строки в markdown — два пробела перед переводом.
      return "  \n";
    // Пробелы по краям выносим наружу разметки. Иначе <b>Слово </b><b>другое</b>
    // после trim склеивается в «**Слово****другое**» — так и было в Blogger.
    case "strong":
    case "b":
      return wrap(kids(), "**");
    case "em":
    case "i":
      return wrap(kids(), "*");
    case "code":
    case "tt":
    case "kbd":
    case "samp": {
      const t = node.children.map((c) => inline(c, { ...ctx, raw: true })).join("").trim();
      return t ? `\`${t}\`` : "";
    }
    case "a": {
      const href = node.attrs.href ?? "";
      // Blogger оборачивает каждую картинку в ссылку на неё же в полном
      // размере. Ссылка-обёртка вокруг одной картинки не несёт смысла и в
      // markdown выглядит как [![](url)](url) — оставляем саму картинку.
      const meaningful = node.children.filter(
        (c) => c.tag !== "#text" || decode(c.value).trim(),
      );
      if (meaningful.length === 1 && meaningful[0].tag === "img") {
        return inline(meaningful[0], ctx);
      }
      const t = kids().trim();
      if (!t) return "";
      if (!href || href.startsWith("#")) return t;
      return `[${t}](${ctx.mapUrl(href)})`;
    }
    case "img": {
      const src = node.attrs.src ?? "";
      if (!src) return "";
      const alt = decode(node.attrs.alt ?? "").replace(/[[\]]/g, "");
      return `\n\n![${alt}](${ctx.mapUrl(src)})\n\n`;
    }
    case "iframe": {
      const src = node.attrs.src ?? "";
      return src ? `\n\n[${src}](${src})\n\n` : "";
    }
    default:
      return kids();
  }
}

/**
 * Есть ли внутри блочные потомки.
 *
 * Абзац с жирным словом — это ОДИН абзац, а не три блока «текст», «жирное»,
 * «текст». Без этой проверки такой абзац рассыпался на куски: проверено на
 * перенесённых записях, где «Если вы не слышали об "Scrum", то…» превращалось
 * в три отдельных абзаца с болтающимися кавычками.
 */
function hasBlockChildren(node) {
  return node.children.some((c) => c.tag !== "#text" && BLOCK.has(c.tag));
}

/** Контейнер целиком строчный — собираем одним абзацем, иначе разбираем вглубь. */
function container(node, ctx, depth) {
  return hasBlockChildren(node) ? block(node, ctx, depth) : inline(node, ctx).trim();
}

function block(node, ctx, depth = 0) {
  const out = [];
  for (const child of node.children) {
    if (child.tag === "#text") {
      const t = decode(child.value).trim();
      if (t) out.push(escapeMd(t));
      continue;
    }
    switch (child.tag) {
      case "h1": {
        const t = unemphasize(inline(child, ctx));
        if (t) out.push(`# ${t}`);
        break;
      }
      case "h2": {
        const t = unemphasize(inline(child, ctx));
        if (t) out.push(`## ${t}`);
        break;
      }
      case "h3": {
        const t = unemphasize(inline(child, ctx));
        if (t) out.push(`### ${t}`);
        break;
      }
      case "h4":
      case "h5":
      case "h6": {
        const t = unemphasize(inline(child, ctx));
        if (t) out.push(`#### ${t}`);
        break;
      }
      case "hr": out.push("---"); break;
      case "pre": {
        const code = child.children.map((c) => inline(c, { ...ctx, raw: true })).join("");
        out.push("```\n" + code.replace(/\s+$/, "") + "\n```");
        break;
      }
      case "blockquote": {
        const inner = container(child, ctx, depth).trim();
        if (inner) out.push(inner.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n"));
        break;
      }
      case "ul":
      case "ol": {
        const ordered = child.tag === "ol";
        const items = child.children.filter((c) => c.tag === "li");
        const lines = items.map((li, i) => {
          const body = container(li, ctx, depth + 1).trim();
          const marker = ordered ? `${i + 1}. ` : "- ";
          const pad = " ".repeat(marker.length);
          return marker + body.split("\n").join(`\n${pad}`);
        });
        if (lines.length) out.push(lines.join("\n"));
        break;
      }
      case "figure": {
        const inner = container(child, ctx, depth).trim();
        if (inner) out.push(inner);
        break;
      }
      case "figcaption": {
        // Подпись оборачиваем курсивом сами. Если внутри уже был <em><strong>,
        // получалось «*Midjourney. ***Текст****» — четыре звёздочки подряд,
        // которые markdown разбирает как попало.
        const t = stripEmphasis(inline(child, ctx));
        if (t) out.push(`*${t}*`);
        break;
      }
      case "table": {
        // Таблиц во входных данных нет; если появится — отдаём текстом,
        // а не ломаем разметку выдуманным GFM.
        const t = block(child, ctx, depth).trim();
        if (t) out.push(t);
        break;
      }
      default: {
        if (BLOCK.has(child.tag)) {
          const inner = container(child, ctx, depth).trim();
          if (inner) out.push(inner);
        } else {
          const t = inline(child, ctx).trim();
          if (t) out.push(t);
        }
      }
    }
  }
  return out.filter(Boolean).join("\n\n");
}

/**
 * Разметка Blogger приходит из Word: слои span и div, офисные пространства
 * имён o: и v:, инлайновые стили. Всё это несёт ноль смысла и мешает разбору.
 */
function stripWordNoise(html) {
  return html
    .replace(/<\/?(?:o|v|w|st1|m):[^>]*>/gi, "")
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, "")
    .replace(/<\/?(?:font|span)(?:\s[^>]*)?>/gi, "")
    .replace(/\sstyle\s*=\s*"[^"]*"/gi, "")
    .replace(/\sclass\s*=\s*"[^"]*"/gi, "");
}

/**
 * Две страховки на выходе.
 *
 * Четыре звёздочки подряд — это два соседних жирных куска без пробела между
 * ними (<strong>/</strong><strong>To produce…</strong> в оригинале). Markdown
 * разбирает такое как попало, поэтому куски склеиваем в один.
 *
 * Непарный «**» превращает весь остаток статьи в жирный текст. Такое приходит
 * из исходников с незакрытым тегом; экранируем последний лишний маркер.
 */
function balanceEmphasis(md) {
  let out = md.replace(/(?<!\\)\*{4}/g, "");
  const count = (out.match(/(?<!\\)\*\*/g) ?? []).length;
  if (count % 2) {
    const last = out.lastIndexOf("**");
    if (last !== -1) out = `${out.slice(0, last)}\\*\\*${out.slice(last + 2)}`;
  }
  return out;
}

function htmlToMarkdown(html, ctx) {
  const cleaned = stripWordNoise(html);
  const md = balanceEmphasis(block(parseHtml(cleaned), ctx));
  return md
    .replace(/[ \t]+$/gm, (m) => (m === "  " ? m : ""))
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "") + "\n";
}

// ------------------------------------------------------------------ картинки

/**
 * Соответствие «исходный адрес картинки → адрес в Storage» переживает
 * перезапуск: перезаливка 265 картинок занимает минуты, и повторять её из-за
 * упавшей записи в базу незачем.
 */
const MAP_FILE = () => join(CACHE, `${SOURCE}-images.json`);
const uploaded = new Map(
  existsSync(join(CACHE, `${SOURCE}-images.json`))
    ? Object.entries(JSON.parse(readFileSync(join(CACHE, `${SOURCE}-images.json`), "utf8")))
    : [],
);
const imageStats = { ok: 0, failed: 0, skipped: 0, reused: 0 };
const failedImages = [];

function saveImageMap() {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(MAP_FILE(), JSON.stringify(Object.fromEntries(uploaded), null, 1));
}

async function rehostImage(url) {
  if (!/^https?:\/\//i.test(url)) return url;
  if (url.startsWith(SUPABASE_URL)) return url;
  if (uploaded.has(url)) {
    imageStats.reused += 1;
    return uploaded.get(url);
  }
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; vatyutov-blog-import/1.0)" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const ext = IMAGE_TYPES[type];
    if (!ext) throw new Error(`тип ${type || "неизвестен"}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > 10 * 1024 * 1024) throw new Error("больше 10 МБ");

    const name = `${MEDIA_PREFIX}/${createHash("sha1").update(url).digest("hex")}.${ext}`;
    const put = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        authorization: `Bearer ${SERVICE_KEY}`,
        "content-type": type,
        "cache-control": "31536000",
        "x-upsert": "true",
      },
      body: bytes,
    });
    if (!put.ok && put.status !== 409) throw new Error(`storage ${put.status}`);

    const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
    uploaded.set(url, publicUrl);
    saveImageMap();
    imageStats.ok += 1;
    return publicUrl;
  } catch (error) {
    // Осыпавшийся хост не должен ронять перенос всей записи: оставляем
    // исходную ссылку и складываем адрес в отчёт.
    imageStats.failed += 1;
    failedImages.push({ url, reason: String(error.message ?? error) });
    uploaded.set(url, url);
    return url;
  }
}

/** Собирает все адреса картинок записи, чтобы залить их до конвертации. */
function collectImages(html) {
  return [...stripWordNoise(html).matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => decode(m[1]));
}

// ------------------------------------------------------------------ источники

function cacheDir() {
  const dir = join(CACHE, SOURCE);
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function cached(name, fetcher) {
  const file = join(cacheDir(), name);
  if (existsSync(file)) return readFileSync(file, "utf8");
  const text = await fetcher();
  writeFileSync(file, text);
  return text;
}

function xmlTag(chunk, name) {
  const m = chunk.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return m ? m[1] : "";
}

async function loadTeletype() {
  const items = [];
  for (let offset = 0; offset < 200; offset += 10) {
    const xml = await cached(`r${offset}.xml`, async () => {
      const res = await fetch(`https://vatyutov.ru/data/rss?offset=${offset}`, {
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`лента Teletype: http ${res.status}`);
      return res.text();
    });
    const chunks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
    if (chunks.length === 0) break;
    for (const chunk of chunks) {
      items.push({
        title: decode(xmlTag(chunk, "title")).trim(),
        // Лента дописывает к ссылкам utm-метки, а сущности в них не разобраны.
        // В source_url должен лежать чистый канонический адрес: он показывается
        // читателю и служит ключом идемпотентности.
        url: cleanUrl(xmlTag(chunk, "link").trim()),
        date: new Date(xmlTag(chunk, "pubDate").trim()).toISOString(),
        html: xmlTag(chunk, "content:encoded") || xmlTag(chunk, "description"),
        locale: "ru",
        archived: false,
      });
    }
  }
  return dedupe(items);
}

async function loadBlogger() {
  const items = [];
  for (let start = 1; start < 400; start += 50) {
    const json = await cached(`p${start}.json`, async () => {
      const res = await fetch(
        `https://www.blogger.com/feeds/555543903094031412/posts/default?alt=json&max-results=50&start-index=${start}`,
        { signal: AbortSignal.timeout(60_000) },
      );
      if (!res.ok) throw new Error(`лента Blogger: http ${res.status}`);
      return res.text();
    });
    const entries = JSON.parse(json).feed.entry ?? [];
    if (entries.length === 0) break;
    for (const entry of entries) {
      const html = entry.content?.$t ?? entry.summary?.$t ?? "";
      const link = (entry.link ?? []).find((l) => l.rel === "alternate")?.href ?? "";
      items.push({
        title: (entry.title?.$t ?? "").trim(),
        url: cleanUrl(link),
        date: new Date(entry.published.$t).toISOString(),
        html,
        locale: detectLocale(html + " " + (entry.title?.$t ?? "")),
        archived: true,
      });
    }
  }
  return dedupe(items);
}

/** Канонический адрес: без параметров запроса и без HTML-сущностей. */
function cleanUrl(raw) {
  const decoded = decode(raw);
  const cut = decoded.split("?")[0].split("#")[0];
  return cut.replace(/\/+$/, "");
}

function dedupe(items) {
  const byUrl = new Map();
  for (const item of items) if (item.url) byUrl.set(item.url, item);
  return [...byUrl.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function detectLocale(text) {
  const plain = text.replace(/<[^>]+>/g, " ");
  const cyr = (plain.match(/[а-яё]/gi) ?? []).length;
  const lat = (plain.match(/[a-z]/gi) ?? []).length;
  return cyr > lat ? "ru" : "en";
}

// ------------------------------------------------------------------- запись

function slugFromUrl(url, fallback) {
  const path = new URL(url).pathname.replace(/\.html?$/i, "").replace(/\/+$/, "");
  const last = path.split("/").filter(Boolean).pop() ?? "";
  const slug = last
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || fallback;
}

function plainText(md) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function excerptOf(md, max = 200) {
  const text = plainText(md);
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

/**
 * Уже перенесённые записи: адрес источника → занятый slug. Нужны, чтобы
 * повторный прогон не считал собственную запись чужой и не плодил суффиксы.
 */
async function loadExisting() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?select=locale,slug,source_url`, {
    headers: restHeaders,
  });
  if (!res.ok) throw new Error(`чтение существующих: ${res.status}`);
  const rows = await res.json();
  const taken = new Map();
  const mine = new Map();
  for (const r of rows) {
    taken.set(`${r.locale}/${r.slug}`, r.source_url ?? "");
    if (r.source_url) mine.set(r.source_url, `${r.locale}/${r.slug}`);
  }
  return { taken, mine };
}

/**
 * Схема требует уникальности пары (locale, slug). Совпадения реальны: у
 * Teletype встречаются автоидентификаторы, а у Blogger — две записи с
 * заголовком «Пост <дата>». Разводим годом, затем номером.
 */
function uniqueSlug(existing, locale, slug, sourceUrl, date) {
  const own = existing.mine.get(sourceUrl);
  if (own === `${locale}/${slug}`) return slug;

  const free = (candidate) => {
    const holder = existing.taken.get(`${locale}/${candidate}`);
    return holder === undefined || holder === sourceUrl;
  };
  if (free(slug)) return slug;

  const withYear = `${slug}-${date.slice(0, 4)}`;
  if (free(withYear)) return withYear;
  for (let i = 2; i < 50; i++) {
    const candidate = `${withYear}-${i}`;
    if (free(candidate)) return candidate;
  }
  throw new Error(`не удалось подобрать адрес для ${slug}`);
}

async function upsert(row) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?on_conflict=source_url`, {
    method: "POST",
    headers: { ...restHeaders, prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  return (await res.json())[0];
}

// --------------------------------------------------------------------- прогон

const load = SOURCE === "teletype" ? loadTeletype : loadBlogger;
let items = await load();
console.log(`${SOURCE}: получено ${items.length} записей`);

const taken = [];
const skipped = [];
for (const item of items) {
  const words = plainText(stripWordNoise(item.html).replace(/<[^>]+>/g, " ")).split(/\s+/).filter(Boolean).length;
  if (!item.title || !item.url) {
    skipped.push({ ...item, why: "нет заголовка или адреса" });
  } else if (DUPLICATE_SOURCES.has(item.url)) {
    skipped.push({ ...item, why: "дубль другой публикации" });
  } else if (item.archived && words < MIN_WORDS) {
    skipped.push({ ...item, why: `${words} слов` });
  } else {
    taken.push({ ...item, words });
  }
}
console.log(`  переносим ${taken.length}, пропускаем ${skipped.length}`);

const existing = DRY ? { taken: new Map(), mine: new Map() } : await loadExisting();
const queue = LIMIT ? taken.slice(0, LIMIT) : taken;
const report = [];
let index = 0;

for (const item of queue) {
  index += 1;
  const images = collectImages(item.html);
  const map = new Map();
  if (!DRY) {
    for (const url of images) map.set(url, await rehostImage(url));
  } else {
    imageStats.skipped += images.length;
  }

  const ctx = { raw: false, mapUrl: (u) => map.get(decode(u)) ?? decode(u) };
  const md = htmlToMarkdown(item.html, ctx);
  const baseSlug = slugFromUrl(item.url, `post-${item.date.slice(0, 10)}`);
  const slug = DRY
    ? baseSlug
    : uniqueSlug(existing, item.locale, baseSlug, item.url, item.date);
  if (!DRY) {
    existing.taken.set(`${item.locale}/${slug}`, item.url);
    existing.mine.set(item.url, `${item.locale}/${slug}`);
  }
  const cover = md.match(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/)?.[1] ?? null;
  const row = {
    locale: item.locale,
    slug,
    title: item.title,
    excerpt: excerptOf(md),
    body_md: md,
    cover_url: cover,
    status: "published",
    published_at: item.date,
    reading_time_min: Math.max(1, Math.round(plainText(md).split(/\s+/).length / 200)),
    archived: item.archived,
    source_url: item.url,
  };

  if (DRY) {
    report.push({ slug, date: item.date.slice(0, 10), locale: item.locale, words: item.words, images: images.length, title: item.title });
    if (index <= 2) {
      console.log(`\n--- ${item.title}\n${md.slice(0, 700)}\n---`);
    }
  } else {
    try {
      await upsert(row);
      report.push({ slug, date: item.date.slice(0, 10), locale: item.locale, images: images.length });
      if (index % 10 === 0) console.log(`  ...${index}/${queue.length}`);
    } catch (error) {
      console.error(`  ✗ ${slug}: ${error.message}`);
      report.push({ slug, error: String(error.message) });
    }
  }
}

mkdirSync(CACHE, { recursive: true });
writeFileSync(
  join(CACHE, `${SOURCE}-report.json`),
  JSON.stringify({ taken: report, skipped: skipped.map((s) => ({ title: s.title, url: s.url, why: s.why })), imageStats, failedImages }, null, 1),
);

console.log(
  `\nготово: записей ${report.filter((r) => !r.error).length}, ошибок ${report.filter((r) => r.error).length}`,
);
console.log(
  `картинки: перезалито ${imageStats.ok}, повторов ${imageStats.reused}, не удалось ${imageStats.failed}${DRY ? `, в сухом прогоне пропущено ${imageStats.skipped}` : ""}`,
);
console.log(`отчёт: ${join(CACHE, `${SOURCE}-report.json`)}`);
