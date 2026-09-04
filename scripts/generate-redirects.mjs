/**
 * Собирает постоянные редиректы со старых адресов на новые.
 *
 * Домен vatyutov.ru переезжает на этот сайт, а его записи перенесены сюда с
 * другими адресами: у Teletype это /HandMadeLLM, здесь — /ru/blog/handmadellm.
 * Без редиректов все внешние ссылки на прежний блог станут 404, а накопленный
 * вес страниц пропадёт.
 *
 * Список генерируется из базы, а не пишется руками: source_url в blog.posts —
 * это ровно тот адрес, с которого запись перенесена, и разойтись он не может.
 *
 * Запуск: node scripts/generate-redirects.mjs
 * Результат: src/lib/redirects.generated.ts, его читает next.config.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";

/** Домены, которые переезжают на этот сайт: только их пути нужны в редиректах. */
const MOVED_HOSTS = new Set(["vatyutov.ru", "www.vatyutov.ru"]);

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

const res = await fetch(
  `${SUPABASE_URL}/rest/v1/posts?select=locale,slug,source_url&source_url=not.is.null&order=published_at.desc`,
  {
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      "accept-profile": "blog",
    },
  },
);
if (!res.ok) throw new Error(`чтение записей: ${res.status} ${await res.text()}`);
const posts = await res.json();

/**
 * Адреса, у которых больше нет своей записи, но которые обязаны продолжать
 * работать. Одна публикация Teletype вышла дважды — под своим адресом и под
 * автоидентификатором; дубль удалён, а ссылки на него в интернете остались.
 */
const MERGED = {
  "/-IXRH02Ic7s": "https://vatyutov.ru/KimiOnPause",
};

const rules = new Map();
const skipped = [];

for (const post of posts) {
  let url;
  try {
    url = new URL(post.source_url);
  } catch {
    skipped.push({ source_url: post.source_url, why: "неразбираемый адрес" });
    continue;
  }
  if (!MOVED_HOSTS.has(url.hostname)) {
    skipped.push({ source_url: post.source_url, why: `чужой домен ${url.hostname}` });
    continue;
  }
  const path = url.pathname.replace(/\/+$/, "");
  if (!path || path === "/") continue;

  const destination = `/${post.locale}/blog/${post.slug}`;
  if (path === destination) continue;
  // Разные старые адреса могут вести на одну запись: у Teletype одна публикация
  // вышла дважды, под автоидентификатором и под своим адресом.
  rules.set(path, destination);
}

// Склеенные адреса ведут туда же, куда и уцелевшая запись.
const bySourceUrl = new Map(posts.map((p) => [p.source_url, `/${p.locale}/blog/${p.slug}`]));
for (const [path, survivorUrl] of Object.entries(MERGED)) {
  const destination = bySourceUrl.get(survivorUrl);
  if (destination) rules.set(path, destination);
  else skipped.push({ source_url: survivorUrl, why: "склейка: запись не найдена" });
}

const sorted = [...rules.entries()].sort(([a], [b]) => a.localeCompare(b));

const file = `/**
 * Постоянные редиректы со старых адресов vatyutov.ru.
 *
 * ФАЙЛ СГЕНЕРИРОВАН: node scripts/generate-redirects.mjs
 * Правки руками потеряются при следующей генерации. Источник правды —
 * blog.posts.source_url.
 */
export const LEGACY_REDIRECTS: { source: string; destination: string; permanent: true }[] = [
${sorted.map(([source, destination]) => `  { source: ${JSON.stringify(source)}, destination: ${JSON.stringify(destination)}, permanent: true },`).join("\n")}
];
`;

writeFileSync("src/lib/redirects.generated.ts", file);

console.log(`редиректов: ${sorted.length}`);
console.log(`пропущено записей: ${skipped.length}`);
const byReason = skipped.reduce((acc, s) => ({ ...acc, [s.why]: (acc[s.why] ?? 0) + 1 }), {});
for (const [why, count] of Object.entries(byReason)) console.log(`  ${why}: ${count}`);
console.log("файл: src/lib/redirects.generated.ts");
