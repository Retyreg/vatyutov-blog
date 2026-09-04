import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import { adminEnv } from "@/lib/admin/env";

/**
 * Сессия админки — подписанная HMAC-SHA256 cookie без серверного хранилища.
 *
 * Нет таблицы сессий, нет Redis: содержимое cookie — логин GitHub и срок
 * годности, подпись не даёт их подделать. Отозвать все сессии разом =
 * поменять ADMIN_SESSION_SECRET.
 */
export const SESSION_COOKIE = "vt_admin";
export const OAUTH_STATE_COOKIE = "vt_oauth_state";
/** Cookie адресуется парой (имя, path): удалять её нужно с тем же path, что ставили. */
export const OAUTH_STATE_PATH = "/api/admin/auth";

const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 дней

export type AdminSession = { login: string; exp: number };

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeSession(login: string, secret = adminEnv("ADMIN_SESSION_SECRET")): string {
  const session: AdminSession = {
    login,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function decodeSession(
  raw: string | undefined,
  secret = process.env.ADMIN_SESSION_SECRET,
): AdminSession | null {
  if (!raw || !secret) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;

  const payload = raw.slice(0, dot);
  const provided = Buffer.from(raw.slice(dot + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as AdminSession;
    if (typeof session.login !== "string" || typeof session.exp !== "number") return null;
    if (session.exp <= Math.floor(Date.now() / 1000)) return null;
    // Секрет один на всех, но логин всё равно сверяем: смена ADMIN_GITHUB_LOGIN
    // должна выкидывать прежнего владельца, а не ждать истечения cookie.
    const allowed = process.env.ADMIN_GITHUB_LOGIN?.trim();
    if (!allowed || session.login.trim().toLowerCase() !== allowed.toLowerCase()) return null;
    return session;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

/** Текущая сессия или null. Для страниц и layout-ов. */
export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE)?.value);
}

/**
 * Для server actions и роутов: без сессии — исключение. Проверка на уровне
 * страницы не граница безопасности (action можно вызвать напрямую), поэтому
 * каждый action вызывает именно это.
 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}
