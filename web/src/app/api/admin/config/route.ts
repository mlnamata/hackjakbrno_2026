// Stav konfigurace pro stránku Nastavení. Jen správce (kontroluje proxy.ts i tato cesta). Nikdy nevrací hodnoty tajných údajů.
import { cookies } from "next/headers";
import { COOKIE, authEnabled, demoEnabled, passwordFor, readSession } from "@/lib/auth";
import { describeFetchError } from "@/lib/backend-errors";

/** Zkouška, jestli Vercel dosáhne na Raspberry Pi (health je veřejný, token nepotřebuje). */
async function probeBackend() {
  const base = process.env.BACKEND_URL?.trim();
  if (!base) return { ok: false, code: "NOT_CONFIGURED", detail: "Chybí BACKEND_URL." };
  const started = Date.now();
  try {
    const r = await fetch(`${base.replace(/\/+$/, "")}/api/v1/health`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    const body = (await r.json().catch(() => ({}))) as { status?: string; fhir?: string };
    return { ok: r.ok, status: r.status, ms: Date.now() - started, fhir: body.fhir ?? null, detail: r.ok ? "" : `Backend odpověděl HTTP ${r.status}.` };
  } catch (err) {
    return { ok: false, ...describeFetchError(err) };
  }
}

export async function GET() {
  const role = await readSession((await cookies()).get(COOKIE)?.value);
  if (role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 }); // jen správce (docs/27)
  return Response.json({
    auth: authEnabled(),
    adminPassword: Boolean(passwordFor("admin")),
    doctorPassword: Boolean(passwordFor("doctor")),
    nursePassword: Boolean(passwordFor("nurse")),
    sessionSecret: Boolean(process.env.SESSION_SECRET),
    backendUrl: Boolean(process.env.BACKEND_URL),
    backendToken: Boolean(process.env.BACKEND_TOKEN),
    demoMode: demoEnabled(),
    offlineDemo: process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1",
    backendProbe: await probeBackend(),
  });
}
