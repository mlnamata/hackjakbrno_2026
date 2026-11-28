import { COOKIE, REMEMBER_TTL_S, SESSION_TTL_S, authEnabled, findAccount, issueSession, normalizeUsername, type Role } from "@/lib/auth";
import { backendFetch } from "@/lib/backend-server";

// Přihlášení jménem a heslem; role se určí podle účtu, nevybírá se (docs/27).
// 1) účty z prostředí (admin, lekar, sestra, STAFF_USERS), 2) účty, které založil správce (databáze na Pi).
export async function POST(request: Request) {
  if (!authEnabled()) return Response.json({ ok: true, role: "admin", auth: "disabled" });

  const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string; remember?: boolean };
  let who: { role: Role; label: string; username: string } | null = null;
  const env = findAccount(body.username ?? "", body.password ?? "");
  if (env) who = { role: env.role, label: env.label, username: env.username };
  else if (body.username && body.password) {
    const r = await backendFetch("/accounts/verify", { method: "POST", body: JSON.stringify({ username: normalizeUsername(body.username), password: body.password }) });
    if (r?.ok) { const a = await r.json(); who = { role: a.role, label: a.label, username: a.username }; }
  }
  if (!who) { // chybné přihlášení se zpomalí; neprozrazujeme, zda jméno existuje
    await new Promise((r) => setTimeout(r, 700));
    return Response.json({ ok: false, error: "bad_credentials" }, { status: 401 });
  }
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const ttl = body.remember ? REMEMBER_TTL_S : SESSION_TTL_S;
  return new Response(JSON.stringify({ ok: true, role: who.role, label: who.label }), {
    headers: {
      "content-type": "application/json",
      "set-cookie": `${COOKIE}=${await issueSession(who.role, ttl, who.username)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ttl}${secure}`,
    },
  });
}
