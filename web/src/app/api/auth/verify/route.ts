// Odemknutí tabletu (předání pacientovi i režim tablet): heslo kohokoli z personálu. Tablet v režimu tablet nemusí
// být přihlášený, proto se ověřuje proti všem účtům (lib/auth.ts accounts()).
import { cookies } from "next/headers";
import { COOKIE, accounts, authEnabled, readSession, safeEqual } from "@/lib/auth";

export async function POST(request: Request) {
  if (!authEnabled()) return Response.json({ ok: true });
  const role = await readSession((await cookies()).get(COOKIE)?.value);
  // porota (DEMO_MODE) nemá heslo: tablet odemkne klepnutím, ať může zkusit celý tok předání
  if (role === "demo") return Response.json({ ok: true });
  const body = (await request.json().catch(() => ({}))) as { password?: string };
  if (accounts().some((a) => safeEqual(body.password ?? "", a.password))) return Response.json({ ok: true });
  await new Promise((r) => setTimeout(r, 700));
  return Response.json({ ok: false }, { status: 401 });
}
