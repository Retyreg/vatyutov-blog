import { redirect } from "next/navigation";

import { getAdminSession } from "@/lib/admin/session";

const ERRORS: Record<string, string> = {
  forbidden: "Этот GitHub-аккаунт не является владельцем блога. Доступ закрыт.",
  state: "Проверка state не прошла. Открой страницу заново и попробуй ещё раз.",
  github: "GitHub не отдал данные пользователя. Проверь Client ID / Secret и callback URL.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getAdminSession()) redirect("/admin");
  const { error } = await searchParams;

  return (
    <div className="container-prose py-10">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Вход</h1>
      <p className="mt-3 text-muted">
        Публикация статей vatyutov.com. Вход только для владельца через GitHub.
      </p>
      {error ? (
        <p className="mt-6 rounded border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
          {ERRORS[error] ?? "Не удалось войти."}
        </p>
      ) : null}
      <form action="/api/admin/auth/login" method="get" className="mt-8">
        <button
          type="submit"
          className="rounded bg-ink px-5 py-3 font-semibold text-bg"
        >
          Войти через GitHub
        </button>
      </form>
    </div>
  );
}
