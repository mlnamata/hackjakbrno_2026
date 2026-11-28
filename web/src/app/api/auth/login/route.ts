import { COOKIE, SESSION_TTL_S, authEnabled, issueSession, passwordFor, safeEqual, type Role } from "@/lib/auth";

export async function POST(request: Request) {
  if (!authEnabled()) return Response.json({ ok: true, role: "doctor", auth: "disabled" });

  const body = (await request.json().catch(() => ({}))) as { role?: string; password?: string };
  const role: Role = body.role === "nurse" ? "nurse" : "doctor";
  const expected = passwordFor(role);
  // porovnání v konstantním čase; chybné přihlášení se zpomalí
  if (!expected || !safeEqual(body.password ?? "", expected)) {
    await new Promise((r) => setTimeout(r, 700));
    return Response.json({ ok: false, error: "bad_password" }, { status: 401 });
  }
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true, role }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${await issueSession(role)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_S}${secure}`,
    },
  });
}
