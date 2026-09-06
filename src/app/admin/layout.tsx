import type { Metadata } from "next";
import Link from "next/link";

import "../globals.css";
import { getAdminSession } from "@/lib/admin/session";

/**
 * Панель публикации. Собственный корневой layout — как и у публичной части,
 * общего app/layout.tsx в проекте нет намеренно (см. src/proxy.ts).
 * Индексироваться не должна: noindex здесь и Disallow в robots.txt.
 */
export const metadata: Metadata = {
  title: "Админка — vatyutov.com",
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();

  return (
    <html lang="ru">
      <body className="min-h-screen">
        <header className="border-b border-hairline">
          <div className="container-wide flex flex-wrap items-center gap-x-5 gap-y-2 py-3 text-sm">
            <Link href="/admin" className="font-display font-bold no-underline">
              Админка
            </Link>
            {session ? (
              <>
                <Link href="/admin" className="muted-link">
                  Статьи
                </Link>
                <Link href="/admin/posts/new" className="muted-link">
                  Новая статья
                </Link>
                <Link href="/admin/support" className="muted-link">
                  Поддержка
                </Link>
                <span className="ml-auto flex items-center gap-4 text-muted">
                  <span className="hidden sm:inline">{session.login}</span>
                  <form action="/api/admin/auth/logout" method="post">
                    <button type="submit" className="muted-link cursor-pointer">
                      Выйти
                    </button>
                  </form>
                </span>
              </>
            ) : null}
          </div>
        </header>
        <main className="container-wide py-8">{children}</main>
      </body>
    </html>
  );
}
