// Vstup pro porotu bez hesla (jen při DEMO_MODE=1). Role „demo“ má omezená práva, viz can() v lib/auth.ts.
import { COOKIE, DEMO_SESSION_TTL_S, demoEnabled, issueSession } from "@/lib/auth";

export async function POST() {
  if (!demoEnabled()) return Response.json({ ok: false, error: "demo_disabled" }, { status: 404 });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true, role: "demo" }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${await issueSession("demo")}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DEMO_SESSION_TTL_S}${secure}`,
    },
  });
}

/** Zjištění, jestli je demo režim zapnutý (pro přihlašovací stránku a /demo). */
export async function GET() {
  return Response.json({ enabled: demoEnabled() });
}
