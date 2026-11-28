// Stav konfigurace pro stránku Nastavení. Jen lékař (kontroluje proxy.ts i tato cesta). Nikdy nevrací hodnoty tajných údajů.
import { cookies } from "next/headers";
import { COOKIE, authEnabled, passwordFor, readSession } from "@/lib/auth";

export async function GET() {
  const role = await readSession((await cookies()).get(COOKIE)?.value);
  if (role !== "doctor") return Response.json({ error: "forbidden" }, { status: 403 });
  return Response.json({
    auth: authEnabled(),
    doctorPassword: Boolean(passwordFor("doctor")),
    nursePassword: Boolean(passwordFor("nurse")),
    sessionSecret: Boolean(process.env.SESSION_SECRET),
    backendUrl: Boolean(process.env.BACKEND_URL),
    backendToken: Boolean(process.env.BACKEND_TOKEN),
    offlineDemo: process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1",
  });
}
