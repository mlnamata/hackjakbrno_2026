import { COOKIE, accounts, readSessionUser, refreshDbAccounts } from "@/lib/auth";
import { backendFetch } from "@/lib/backend-server";

// Změna vlastního hesla přihlášeného uživatele (#71). Jen účty z databáze na Pi; účty z prostředí Vercelu
// (admin, lekar, sestra, STAFF_USERS) mají heslo v proměnných prostředí a v aplikaci se měnit nedají.
export async function POST(request: Request) {
  const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
  const s = await readSessionUser(cookie ? decodeURIComponent(cookie) : undefined);
  if (!s?.username) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (accounts().some((a) => a.username === s.username)) {
    return Response.json({ ok: false, error: "env_account", detail: "Heslo tohoto účtu je v nastavení serveru (Vercel), změní ho správce." }, { status: 400 });
  }
  const body = (await request.json().catch(() => ({}))) as { current_password?: string; new_password?: string };
  if (!body.current_password || !body.new_password || body.new_password.length < 8) {
    return Response.json({ ok: false, error: "invalid", detail: "Nové heslo musí mít aspoň 8 znaků." }, { status: 422 });
  }
  const r = await backendFetch(`/accounts/${encodeURIComponent(s.username)}/password`, {
    method: "POST", body: JSON.stringify({ current_password: body.current_password, new_password: body.new_password }),
  });
  if (!r) return Response.json({ ok: false, error: "backend_unreachable", detail: "Server není dostupný, zkuste to za chvíli." }, { status: 503 });
  if (r.status === 401) {
    await new Promise((res) => setTimeout(res, 700)); // zpomalení zkoušení hesel
    return Response.json({ ok: false, error: "bad_credentials", detail: "Současné heslo nesouhlasí." }, { status: 401 });
  }
  if (r.status === 422) return Response.json({ ok: false, error: "same_password", detail: "Nové heslo musí být jiné než současné." }, { status: 422 });
  if (!r.ok) return Response.json({ ok: false, error: "failed" }, { status: 502 });
  await refreshDbAccounts(); // proxy hned přestane vynucovat změnu
  return Response.json({ ok: true });
}
