// Ochrana personálních stránek a API: podepsaná cookie s rolí (lékař / sestra), oprávnění dle lib/auth.ts.
// Veřejné zůstává: přihlášení, tablet /dotaznik (token v URL), /tablet (režim tablet: registrace a hlášení), pacientská aplikace (vč. relace ESS před kontrolou), kiosk sessions/{token}[/submit], health.
// Bez hesel v prostředí se nic nechrání (lokální vývoj).
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE, authEnabled, can, mustChangePassword, readSession } from "@/lib/auth";

const PUBLIC_API = [/^\/api\/auth\//, /^\/api\/v1\/health/, /^\/api\/v1\/kiosk\/sessions\/[^/]+(\/submit)?$/, /^\/api\/v1\/kiosk\/tablets\/(register|[^/]+\/poll)$/, /^\/api\/v1\/patient-app\/nia\/login$/, /^\/api\/v1\/patient-app\/(?!tokens(?:\/|$))[^/]+\/(summary|notifications|appointments|precheck|ess-session|values|components|component-requests|diary|sick|notes|threads|email|email\/resend)$/, /^\/api\/v1\/email\/(verify|unsubscribe)$/, /^\/api\/v1\/patient-app\/(?!tokens(?:\/|$))[^/]+\/threads\/\d+(\/(messages|image|attachment|images\/\d+|files\/[A-Za-z0-9.-]+))?$/, /^\/api\/v1\/patient-app\/(?!tokens(?:\/|$))[^/]+\/notes\/\d+$/, /^\/api\/v1\/patient-app\/(?!tokens(?:\/|$))[^/]+\/diary\/\d+(\/close)?$/];

export async function proxy(request: NextRequest) {
  if (!authEnabled()) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (PUBLIC_API.some((re) => re.test(pathname))) return NextResponse.next();

  const role = await readSession(request.cookies.get(COOKIE)?.value);
  const isApi = pathname.startsWith("/api/");

  if (!role) {
    if (isApi) return Response.json({ error: "unauthorized", detail: "Přihlaste se." }, { status: 401 });
    const url = new URL("/prihlaseni", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // dočasné heslo od správce: nejdřív změna hesla, jinam nepustit (#71)
  if (pathname === "/zmena-hesla") return NextResponse.next();
  if (await mustChangePassword(request.cookies.get(COOKIE)?.value)) {
    if (isApi) return Response.json({ error: "password_change_required", detail: "Nejdřív si změňte dočasné heslo." }, { status: 403 });
    return NextResponse.redirect(new URL("/zmena-hesla", request.url));
  }
  if (!can(role, pathname, request.method)) {
    if (isApi) return Response.json({ error: "forbidden", detail: "Tuto akci tento účet provést nesmí." }, { status: 403 });
    const url = new URL("/", request.url);
    url.searchParams.set("zakazano", "1");
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/zmena-hesla", "/uzivatele/:path*", "/dashboard/:path*", "/pacienti/:path*", "/import/:path*", "/dokument/:path*", "/integrace/:path*", "/kiosk/:path*", "/epoukaz/:path*", "/kalendar/:path*", "/pomucky/:path*", "/zpravy/:path*", "/zpravy-pacientu/:path*", "/nastaveni/:path*", "/diabetes/:path*", "/status", "/api/:path*"],
};
