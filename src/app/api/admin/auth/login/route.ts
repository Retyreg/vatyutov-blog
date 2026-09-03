import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { adminEnv } from "@/lib/admin/env";
import { OAUTH_STATE_COOKIE, OAUTH_STATE_PATH } from "@/lib/admin/session";

/**
 * Старт GitHub OAuth. Отдельного «домена админки» нет: callback строится от
 * origin текущего запроса, поэтому на проде это vatyutov.com, а локально —
 * localhost:3000 со своим OAuth App (у GitHub один callback URL на приложение).
 */
export async function GET(request: NextRequest) {
  const state = randomBytes(16).toString("hex");
  const origin = request.nextUrl.origin;

  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", adminEnv("GITHUB_CLIENT_ID"));
  url.searchParams.set("redirect_uri", `${origin}/api/admin/auth/callback`);
  // Нужен только логин. Никаких прав на репозитории: в GitHub мы не пишем.
  url.searchParams.set("scope", "read:user");
  url.searchParams.set("state", state);

  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: OAUTH_STATE_PATH,
    maxAge: 10 * 60,
  });
  return response;
}
