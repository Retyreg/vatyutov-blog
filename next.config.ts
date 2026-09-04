import path from "node:path";

import type { NextConfig } from "next";

import { LEGACY_REDIRECTS } from "./src/lib/redirects.generated";

const nextConfig: NextConfig = {
  // Выше по дереву лежит чужой package-lock.json, и без этого Turbopack
  // выбирает корнем его каталог. Пришпиливаем корень к репозиторию.
  turbopack: { root: path.resolve(__dirname) },

  // Загрузка обложки в админке идёт через server action. Дефолтный лимит тела
  // 1 МБ мал для фотографии с телефона; сама проверка «не больше 10 МБ» — в
  // uploadCover, здесь только запас на multipart-обвязку.
  experimental: { serverActions: { bodySizeLimit: "12mb" } },

  // Домен vatyutov.ru переехал на этот сайт, а его записи лежат здесь по
  // другим адресам: было /HandMadeLLM, стало /ru/blog/handmadellm. Без этих
  // редиректов каждая внешняя ссылка на прежний блог стала бы 404, а вес
  // страниц пропал бы. Список генерируется из базы:
  // node scripts/generate-redirects.mjs
  async redirects() {
    return LEGACY_REDIRECTS;
  },

  // Заголовки безопасности: на прежней версии сайта они стояли в nginx,
  // а на Vercel nginx-а нет.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
