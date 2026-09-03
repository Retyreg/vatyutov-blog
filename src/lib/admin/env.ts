import "server-only";

/**
 * Серверные переменные админки. Ни одна из них не имеет префикса
 * NEXT_PUBLIC_ — и не должна: это секреты и настройка доступа.
 */
export function adminEnv(name: AdminEnvName): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} не задана. Пропиши её в .env.local локально и в Vercel → Environment Variables.`,
    );
  }
  return value;
}

export type AdminEnvName =
  | "GITHUB_CLIENT_ID"
  | "GITHUB_CLIENT_SECRET"
  | "ADMIN_GITHUB_LOGIN"
  | "ADMIN_SESSION_SECRET"
  | "SUPABASE_SERVICE_ROLE_KEY";
