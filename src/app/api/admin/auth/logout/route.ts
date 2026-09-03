import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/admin/session";

export async function POST(request: NextRequest) {
  // Чужая страница не должна разлогинивать владельца форс-сабмитом. Браузеры
  // проставляют Sec-Fetch-Site сами; без заголовка (старые клиенты, curl)
  // пропускаем — потерять здесь можно только удобство, не данные.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.search = "";
  const response = NextResponse.redirect(url, 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
