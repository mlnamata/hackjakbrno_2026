// Ochrana personálních stránek a API demo heslem (cookie). Veřejné zůstává: přihlášení, tablet (/dotaznik, token v URL),
// pacientská aplikace, kiosk a health API. Bez DEMO_PASSWORD se nic nechrání (lokální vývoj).
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE, safeEqual, sessionToken } from "@/lib/auth";

const PUBLIC_API = [/^\/api\/auth\//, /^\/api\/v1\/health/, /^\/api\/v1\/kiosk\/sessions\/[^/]+(\/submit)?$/, /^\/api\/v1\/patient-app\/(?!tokens(?:\/|$))[^/]+\/(summary|notifications)$/];

export async function proxy(request: NextRequest) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (PUBLIC_API.some((re) => re.test(pathname))) return NextResponse.next();

  const cookie = request.cookies.get(COOKIE)?.value ?? "";
  if (safeEqual(cookie, await sessionToken(password))) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return Response.json({ error: "unauthorized", detail: "Přihlaste se heslem demo." }, { status: 401 });
  }
  const url = new URL("/prihlaseni", request.url);
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/pacienti/:path*", "/import/:path*", "/integrace/:path*", "/vyzkum/:path*", "/kiosk/:path*", "/status", "/api/:path*"],
};
