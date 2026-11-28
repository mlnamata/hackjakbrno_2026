import { COOKIE, REMEMBER_TTL_S, SESSION_TTL_S, authEnabled, findAccount, issueSession } from "@/lib/auth";

// Přihlášení jménem a heslem; role (lékař / sestra) se určí podle účtu (lib/auth.ts accounts()), nevybírá se.
export async function POST(request: Request) {
  if (!authEnabled()) return Response.json({ ok: true, role: "doctor", auth: "disabled" });

  const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string; remember?: boolean };
  const account = findAccount(body.username ?? "", body.password ?? "");
  if (!account) { // chybné přihlášení se zpomalí; neprozrazujeme, zda jméno existuje
    await new Promise((r) => setTimeout(r, 700));
    return Response.json({ ok: false, error: "bad_credentials" }, { status: 401 });
  }
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const ttl = body.remember ? REMEMBER_TTL_S : SESSION_TTL_S;
  return new Response(JSON.stringify({ ok: true, role: account.role, label: account.label }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${await issueSession(account.role, ttl)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure}`,
    },
  });
}
