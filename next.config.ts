import path from "node:path";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Выше по дереву лежит чужой package-lock.json, и без этого Turbopack
  // выбирает корнем его каталог. Пришпиливаем корень к репозиторию.
  turbopack: { root: path.resolve(__dirname) },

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
