import { COOKIE, safeEqual, sessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return Response.json({ ok: true, auth: "disabled" });

  const body = (await request.json().catch(() => ({}))) as { password?: string };
  const given = await sessionToken(body.password ?? "");
  const expected = await sessionToken(password);
  if (!safeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 600)); // zpomalení hádání hesla
    return Response.json({ ok: false, error: "bad_password" }, { status: 401 });
  }
  const res = Response.json({ ok: true });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.headers.append("set-cookie", `${COOKIE}=${expected}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${secure}`);
  return res;
}
