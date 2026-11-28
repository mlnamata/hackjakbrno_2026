import { cookies } from "next/headers";
import { COOKIE, ROLE_LABEL, authEnabled, readSession } from "@/lib/auth";

export async function GET() {
  const role = await readSession((await cookies()).get(COOKIE)?.value);
  if (!role) return Response.json({ role: null }, { status: 401 });
  return Response.json({ role, label: ROLE_LABEL[role], auth: authEnabled() ? "on" : "off" });
}
