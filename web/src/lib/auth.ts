// Přihlášení personálu: dvě role (lékař, sestra), každá se svým heslem z prostředí (Vercel env).
//   DOCTOR_PASSWORD  heslo lékaře (správce); DEMO_PASSWORD platí jako záloha pro lékaře
//   NURSE_PASSWORD   heslo sestry; bez něj se sestra nemůže přihlásit
//   SESSION_SECRET   volitelný klíč podpisu cookie (jinak se odvodí z hesel)
// Cookie je podepsaná (HMAC SHA-256) a obsahuje roli a čas vypršení. Bez jakéhokoli hesla je přihlášení vypnuté (lokální vývoj).
export type Role = "doctor" | "nurse";
export const COOKIE = "sf_session";
export const SESSION_TTL_S = 12 * 3600;

export const ROLE_LABEL: Record<Role, string> = { doctor: "Lékař", nurse: "Sestra" };

export function passwordFor(role: Role): string | undefined {
  const p = role === "doctor" ? process.env.DOCTOR_PASSWORD || process.env.DEMO_PASSWORD : process.env.NURSE_PASSWORD;
  return p || undefined;
}

export const authEnabled = () => Boolean(passwordFor("doctor") || passwordFor("nurse"));

function secret(): string {
  return process.env.SESSION_SECRET || `sf|${passwordFor("doctor") ?? ""}|${passwordFor("nurse") ?? ""}`;
}

async function hmac(msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function issueSession(role: Role): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S;
  return `${role}.${exp}.${await hmac(`${role}.${exp}`)}`;
}

export async function readSession(cookie: string | undefined): Promise<Role | null> {
  if (!authEnabled()) return "doctor"; // vypnuté přihlášení = plný přístup (jen lokální vývoj)
  if (!cookie) return null;
  const [role, exp, sig] = cookie.split(".");
  if ((role !== "doctor" && role !== "nurse") || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  if (!safeEqual(sig, await hmac(`${role}.${exp}`))) return null;
  return passwordFor(role) ? role : null; // role bez hesla (např. odebrané) neplatí
}

// ---- oprávnění ----
const NURSE_PAGES = [/^\/$/, /^\/pacienti(\/[^/]+)?$/, /^\/import$/, /^\/kiosk$/];
// Sestra nesmí: potvrzovat import, uzavírat zprávy ani je odesílat, přepínat NIS, výzkum, vyřizovat varování.
const NURSE_API_DENIED = [
  /^\/api\/v1\/imports\/[^/]+\/confirm$/, /^\/api\/v1\/reports/, /^\/api\/v1\/connectors/, /^\/api\/v1\/sim\//,
  /^\/api\/v1\/alerts\/[^/]+\/ack$/, /^\/api\/v1\/analytics\/(cohort|benchmark)/, /^\/api\/v1\/search/, /^\/api\/v1\/telemetry/,
  /^\/api\/v1\/export/, /^\/api\/admin\//,
  /^\/api\/v1\/staff\//, /^\/api\/v1\/notifications\//, /^\/api\/v1\/patient-app\/tokens$/,
];

export function can(role: Role, pathname: string): boolean {
  if (role === "doctor") return true;
  if (pathname.startsWith("/api/")) return !NURSE_API_DENIED.some((re) => re.test(pathname));
  return NURSE_PAGES.some((re) => re.test(pathname));
}
