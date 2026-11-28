import { cookies } from "next/headers";
import { COOKIE, QUICK_ACCOUNTS, ROLE_LABEL, accounts, authEnabled, readSessionUser } from "@/lib/auth";
import { backendFetch } from "@/lib/backend-server";

export async function GET() {
  const s = await readSessionUser((await cookies()).get(COOKIE)?.value);
  if (!s) return Response.json({ role: null }, { status: 401 });
  let label: string | undefined = accounts().find((a) => a.username === s.username)?.label ?? QUICK_ACCOUNTS[s.username]?.label;
  // vlastní heslo mají jen účty od správce (databáze na Pi); výchozí účty mají heslo z prostředí nebo žádné
  const ownPassword = Boolean(s.username) && !label;
  if (!label && s.username) { // účet založený správcem (databáze na Pi): jméno a titul z profilu
    const r = await backendFetch("/accounts");
    if (r?.ok) label = ((await r.json()) as { username: string; label: string }[]).find((a) => a.username === s.username)?.label;
  }
  return Response.json({ role: s.role, username: s.username || null, label: label ?? ROLE_LABEL[s.role],
    roleLabel: ROLE_LABEL[s.role], auth: authEnabled() ? "on" : "off", ownPassword });
}
