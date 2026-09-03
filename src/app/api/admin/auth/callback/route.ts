import { NextResponse, type NextRequest } from "next/server";

import { adminEnv } from "@/lib/admin/env";
import {
  encodeSession,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_PATH,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/admin/session";

function fail(request: NextRequest, reason: string) {
  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.search = `?error=${reason}`;
  const response = NextResponse.redirect(url);
  response.cookies.delete({ name: OAUTH_STATE_COOKIE, path: OAUTH_STATE_PATH });
  return response;
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return fail(request, "state");
  }

  // Код → токен. redirect_uri обязан совпасть с тем, что был в старте.
  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: adminEnv("GITHUB_CLIENT_ID"),
      client_secret: adminEnv("GITHUB_CLIENT_SECRET"),
      code,
      redirect_uri: `${request.nextUrl.origin}/api/admin/auth/callback`,
    }),
    cache: "no-store",
  });
  const token = (await tokenResponse.json().catch(() => ({}))) as { access_token?: string };
  if (!tokenResponse.ok || !token.access_token) return fail(request, "github");

  // Токен → логин. Сам токен дальше не храним: он нужен был только для этого.
  const userResponse = await fetch("https://api.github.com/user", {
    headers: {
      authorization: `Bearer ${token.access_token}`,
      accept: "application/vnd.github+json",
      "user-agent": "vatyutov-blog-admin",
    },
    cache: "no-store",
  });
  const user = (await userResponse.json().catch(() => ({}))) as { login?: string };
  if (!userResponse.ok || !user.login) return fail(request, "github");

  // Единственный пользователь. Все остальные — 403, даже с валидным GitHub.
  if (user.login.toLowerCase() !== adminEnv("ADMIN_GITHUB_LOGIN").toLowerCase()) {
    return fail(request, "forbidden");
  }

  const url = request.nextUrl.clone();
  url.pathname = "/admin";
  url.search = "";
  const response = NextResponse.redirect(url);
  response.cookies.delete({ name: OAUTH_STATE_COOKIE, path: OAUTH_STATE_PATH });
  response.cookies.set(SESSION_COOKIE, encodeSession(user.login), sessionCookieOptions);
  return response;
}
