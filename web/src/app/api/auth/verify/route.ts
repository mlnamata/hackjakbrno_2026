// Odemknutí tabletu: heslo právě přihlášeného uživatele. Tablet v režimu tablet se nepřihlašuje, proto bez přihlášení
// platí heslo kterékoli role personálu (lékař nebo sestra).
import { cookies } from "next/headers";
import { COOKIE, authEnabled, passwordFor, readSession, safeEqual } from "@/lib/auth";

export async function POST(request: Request) {
  if (!authEnabled()) return Response.json({ ok: true });
  const role = await readSession((await cookies()).get(COOKIE)?.value);
  if (!role) {
    const body = (await request.json().catch(() => ({}))) as { password?: string };
    const ok = (["doctor", "nurse"] as const).some((r) => { const p = passwordFor(r); return p && safeEqual(body.password ?? "", p); });
    if (ok) return Response.json({ ok: true });
    await new Promise((r) => setTimeout(r, 700));
    return Response.json({ ok: false }, { status: 401 });
  }
  // porota (DEMO_MODE) nemá heslo: tablet odemkne klepnutím, ať může zkusit celý tok předání
  if (role === "demo") return Response.json({ ok: true });
  const body = (await request.json().catch(() => ({}))) as { password?: string };
  const expected = passwordFor(role);
  if (expected && safeEqual(body.password ?? "", expected)) return Response.json({ ok: true });
  await new Promise((r) => setTimeout(r, 700));
  return Response.json({ ok: false }, { status: 401 });
}
