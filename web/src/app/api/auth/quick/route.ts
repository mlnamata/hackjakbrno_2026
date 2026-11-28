// Rychlý vstup bez hesla (tlačítka Lékař / Sestra na /prihlaseni), jen při DEMO_MODE (výchozí zapnuto).
// Relace je plnohodnotná role lékaře nebo sestry, jen bez hesla; účet nese jméno lekar / sestra (audit, autor úkolu).
import { COOKIE, QUICK_ACCOUNTS, SESSION_TTL_S, demoEnabled, issueSession } from "@/lib/auth";

export async function POST(request: Request) {
  if (!demoEnabled()) return Response.json({ ok: false, error: "quick_disabled" }, { status: 404 });
  const { username } = (await request.json().catch(() => ({}))) as { username?: string };
  const acc = username ? QUICK_ACCOUNTS[username] : undefined;
  if (!acc || !username) return Response.json({ ok: false, error: "unknown_account" }, { status: 400 });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(JSON.stringify({ ok: true, role: acc.role, label: acc.label }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${await issueSession(acc.role, SESSION_TTL_S, username)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_S}${secure}`,
    },
  });
}
