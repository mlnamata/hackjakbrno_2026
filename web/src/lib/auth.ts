// Přihlášení personálu: role správce, lékař a sestra (účty viz accounts() a databáze na Pi) a role „demo“ pro porotu.
//   DOCTOR_PASSWORD  heslo lékaře (správce); DEMO_PASSWORD platí jako záloha pro lékaře
//   NURSE_PASSWORD   heslo sestry; bez něj se sestra nemůže přihlásit
//   SESSION_SECRET   volitelný klíč podpisu cookie (jinak se odvodí z hesel)
//   DEMO_MODE=0      vypne vstup do dema bez hesla (výchozí je zapnuto; /demo a tlačítko „Přihlásit do dema“), role „demo“ viz can() a docs/20
// Cookie je podepsaná (HMAC SHA-256) a obsahuje roli a čas vypršení. Bez jakéhokoli hesla je přihlášení vypnuté (lokální vývoj).
export type Role = "admin" | "doctor" | "nurse" | "demo";
export const COOKIE = "sf_session";
export const SESSION_TTL_S = 12 * 3600;
export const REMEMBER_TTL_S = 30 * 24 * 3600; // „Zapamatovat na tomto zařízení“: personál se nepřihlašuje každý den

export const DEMO_SESSION_TTL_S = 6 * 3600;

export const ROLE_LABEL: Record<Role, string> = { admin: "Správce", doctor: "Lékař", nurse: "Sestra", demo: "Porota (demo)" };

export const demoEnabled = () => process.env.DEMO_MODE !== "0"; // výchozí zapnuto, vypnout DEMO_MODE=0

// Rychlý vstup bez hesla z přihlašovací stránky (tlačítka Lékař / Sestra), jen při zapnutém DEMO_MODE.
// Platí i bez hesla v prostředí; v ostrém provozu s reálnými daty DEMO_MODE=0 (pak jen jméno a heslo).
export const QUICK_ACCOUNTS: Record<string, { role: "doctor" | "nurse"; label: string }> = {
  lekar: { role: "doctor", label: "Lékař" },
  sestra: { role: "nurse", label: "Sestra" },
};

export function passwordFor(role: Role): string | undefined {
  if (role === "demo") return undefined; // demo se nepřihlašuje heslem
  if (role === "admin") return process.env.ADMIN_PASSWORD || undefined;
  const p = role === "doctor" ? process.env.DOCTOR_PASSWORD || process.env.DEMO_PASSWORD : process.env.NURSE_PASSWORD;
  return p || undefined;
}

// Účty personálu: role se určí podle přihlašovacího jména, na přihlašovací stránce se nevybírá.
//   STAFF_USERS="jmeno:heslo:role[:Popisek];..." (role admin | doctor | nurse), např. "novakova:xyz:nurse:Sestra Nováková"
//   Výchozí účty bez STAFF_USERS: „admin“ s ADMIN_PASSWORD (správce, vidí vše a spravuje profily), „lekar“
//   s DOCTOR_PASSWORD (záloha DEMO_PASSWORD) a „sestra“ s NURSE_PASSWORD. Další účty zakládá správce v aplikaci
//   (Uživatelé), ukládají se v databázi na Pi (docs/27).
export type Account = { username: string; password: string; role: Exclude<Role, "demo">; label: string };

export function accounts(): Account[] {
  const out: Account[] = [];
  for (const part of (process.env.STAFF_USERS ?? "").split(";")) {
    const [u, p, r, ...l] = part.split(":").map((x) => x.trim());
    if (u && p && (r === "admin" || r === "doctor" || r === "nurse")) out.push({ username: u.toLowerCase(), password: p, role: r, label: l.join(":") || ROLE_LABEL[r] });
  }
  const ad = passwordFor("admin"), d = passwordFor("doctor"), n = passwordFor("nurse");
  if (ad && !out.some((a) => a.username === "admin")) out.push({ username: "admin", password: ad, role: "admin", label: ROLE_LABEL.admin });
  if (d && !out.some((a) => a.username === "lekar")) out.push({ username: "lekar", password: d, role: "doctor", label: ROLE_LABEL.doctor });
  if (n && !out.some((a) => a.username === "sestra")) out.push({ username: "sestra", password: n, role: "nurse", label: ROLE_LABEL.nurse });
  return out;
}

/** Účet podle jména a hesla (heslo v konstantním čase). */
/** Jméno bez diakritiky a velkých písmen; běžné názvy rolí se přijmou jako výchozí účty („Lékař“ → lekar). */
const ALIASES: Record<string, string> = { lekar: "lekar", doktor: "lekar", doctor: "lekar", mudr: "lekar",
  sestra: "sestra", nurse: "sestra", spravce: "admin", admin: "admin", administrator: "admin" };
export function normalizeUsername(u: string): string {
  const n = u.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return ALIASES[n] ?? n;
}

export function findAccount(username: string, password: string): Account | null {
  const a = accounts().find((x) => x.username === normalizeUsername(username));
  return a && safeEqual(password, a.password) ? a : null;
}

export const authEnabled = () => accounts().length > 0;

function secret(): string {
  return process.env.SESSION_SECRET || `sf|${accounts().map((a) => `${a.username}:${a.password}`).join("|")}`;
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

export async function issueSession(role: Role, ttl?: number, username = ""): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + (ttl ?? (role === "demo" ? DEMO_SESSION_TTL_S : SESSION_TTL_S));
  const user = username.replace(/[^a-z0-9_-]/g, ""); // jméno v cookie (podepsané), kvůli zobrazení a auditu
  return `${role}.${exp}.${user}.${await hmac(`${role}.${exp}.${user}`)}`;
}

const ROLES = ["admin", "doctor", "nurse", "demo"] as const;

/** Role a jméno z podepsané cookie. Starší cookie bez jména (role.exp.sig) platí dál. */
export async function readSessionUser(cookie: string | undefined): Promise<{ role: Role; username: string } | null> {
  if (!authEnabled()) return { role: "admin", username: "" }; // vypnuté přihlášení = plný přístup (jen lokální vývoj)
  if (!cookie) return null;
  const parts = cookie.split(".");
  const [role, exp] = parts;
  const user = parts.length === 4 ? parts[2] : "";
  const sig = parts[parts.length - 1];
  if (!(ROLES as readonly string[]).includes(role) || !exp || !sig || parts.length < 3 || parts.length > 4) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const msg = parts.length === 4 ? `${role}.${exp}.${user}` : `${role}.${exp}`;
  if (!safeEqual(sig, await hmac(msg))) return null;
  if (role === "demo") return demoEnabled() ? { role, username: "" } : null; // po vypnutí DEMO_MODE neplatí ani vydané cookies
  // účet z prostředí musí dál existovat; účty z databáze (správce je zakládá) poznáme podle jména v cookie
  const fromEnv = accounts().some((a) => a.role === role && (!user || a.username === user))
    || (demoEnabled() && QUICK_ACCOUNTS[user]?.role === role);
  if (fromEnv) return { role: role as Role, username: user };
  if (!user) return null;
  // účet z databáze: zablokovaný, smazaný nebo s jinou rolí přestane platit hned, ne až po vypršení cookie
  let db = await dbAccounts();
  if (db && !db.has(user)) db = await dbAccounts(true); // právě založený účet ještě není v uloženém seznamu
  if (db) {
    const a = db.get(user);
    if (!a || !a.active || a.role !== role) return null;
  }
  return { role: role as Role, username: user };
}

/** Účet z databáze, který si musí změnit dočasné heslo od správce (#71). Kladnou odpověď z cache ověří čerstvě,
 *  aby uživatel po změně hesla nezůstal 30 s zamčený na stránce změny hesla. */
export async function mustChangePassword(cookie: string | undefined): Promise<boolean> {
  const s = await readSessionUser(cookie);
  if (!s?.username || accounts().some((a) => a.username === s.username)) return false; // účty z prostředí ne
  if (!(await dbAccounts())?.get(s.username)?.must_change) return false;
  return Boolean((await dbAccounts(true))?.get(s.username)?.must_change);
}

/** Po změně hesla načíst stav účtů znovu. */
export async function refreshDbAccounts(): Promise<void> {
  await dbAccounts(true);
}

// Stav účtů z databáze na Pi (správce je zakládá a blokuje), krátce v paměti, ať se Pi neptáme u každého požadavku.
// Když Pi neodpovídá, platí poslední známý stav; bez něj se cookie přijme (bez Pi stejně nefunguje žádná data).
type DbAccount = { role: string; active: boolean; must_change?: boolean };
let dbCache: { at: number; map: Map<string, DbAccount> } | null = null;
const DB_CACHE_MS = 30_000;
async function dbAccounts(fresh = false): Promise<Map<string, DbAccount> | null> {
  if (!fresh && dbCache && Date.now() - dbCache.at < DB_CACHE_MS) return dbCache.map;
  const { backendFetch } = await import("@/lib/backend-server");
  const r = await backendFetch("/accounts");
  if (r?.ok) {
    const list = (await r.json()) as { username: string; role: string; active: boolean; must_change?: boolean }[];
    dbCache = { at: Date.now(), map: new Map(list.map((a) => [a.username, { role: a.role, active: a.active, must_change: a.must_change }])) };
  }
  return dbCache?.map ?? null;
}

export async function readSession(cookie: string | undefined): Promise<Role | null> {
  return (await readSessionUser(cookie))?.role ?? null;
}

// ---- oprávnění ----
const NURSE_PAGES = [/^\/$/, /^\/pacienti(\/[^/]+(\/protokol|\/objednavka|\/epoukaz|\/dokument|\/slozka|\/vysetreni(\/[^/]+)?)?)?$/, /^\/dokument$/, /^\/import$/, /^\/kiosk(\/dotazniky)?$/, /^\/pomucky$/, /^\/kalendar$/, /^\/epoukaz$/, /^\/zpravy-pacientu$/, /^\/objednavky$/,
  /^\/diabetes(\/pacienti(\/[^/]+)?)?$/]; // Cukr (náhled modulu diabetologie, lib/purpose.ts)
// Sestra nesmí: potvrzovat import, uzavírat zprávy ani je odesílat, přepínat NIS, vyřizovat varování.
const NURSE_API_DENIED = [
  /^\/api\/v1\/imports\/[^/]+\/confirm$/, /^\/api\/v1\/reports/, /^\/api\/v1\/connectors/, /^\/api\/v1\/sim\//,
  /^\/api\/v1\/alerts\/[^/]+\/ack$/, /^\/api\/v1\/analytics\/(cohort|benchmark)/, /^\/api\/v1\/search/, /^\/api\/v1\/telemetry/,
  /^\/api\/v1\/export/, /^\/api\/admin\//,
  /^\/api\/v1\/staff\//, /^\/api\/v1\/notifications\//, /^\/api\/v1\/email\/weekly\/dispatch$/, /^\/api\/v1\/patient-app\/tokens$/,
  /^\/api\/v1\/appointments\/bulk-cancel$/, // hromadné rušení jen lékař a správce (#72)
  /^\/api\/v1\/nis\//, // příjem termínů z NIS jen integrace / lékař a správce (#72)
  /^\/api\/v1\/patients\/[^/]+\/sick\/\d+\/extend$/, // prodloužení omluvy pro nemoc jen lékař (docs/28 §F4)
];

// Demo (porota) vidí a zkouší vše jako lékař na syntetických datech, ale nesmí do správy, spouštět rozesílání SMS
// ani zadávat telefony (osobní údaje) a nemění nastavení systému.
const DEMO_PAGES_DENIED = [/^\/nastaveni(\/|$)/, /^\/status$/];
const DEMO_API_DENIED: [RegExp, string | null][] = [
  [/^\/api\/admin\//, null], [/^\/api\/v1\/notifications\/dispatch$/, null], [/^\/api\/v1\/email\/weekly\/dispatch$/, null], [/^\/api\/v1\/patients\/[^/]+\/contact$/, "write"],
  [/^\/api\/v1\/patient-app\/tokens$/, null], [/^\/api\/v1\/patients\/[^/]+\/app(\/rotate)?$/, null], [/^\/api\/v1\/patients\/[^/]+\/followup\/send$/, null],
];

// Jen správce: správa uživatelů a profilů, konfigurace systému.
const ADMIN_ONLY = [/^\/uzivatele(\/|$)/, /^\/api\/admin\//, /^\/api\/v1\/accounts(\/|$)/];
export const isAdminOnly = (pathname: string) => ADMIN_ONLY.some((re) => re.test(pathname));

export function can(role: Role, pathname: string, method = "GET"): boolean {
  if (role === "admin") return true; // správce vidí a smí vše
  if (isAdminOnly(pathname)) return false;
  if (role === "doctor") return true;
  if (role === "demo") {
    if (pathname.startsWith("/api/")) {
      const write = !["GET", "HEAD"].includes(method.toUpperCase());
      return !DEMO_API_DENIED.some(([re, kind]) => re.test(pathname) && (kind === null || (kind === "write" && write)));
    }
    return !DEMO_PAGES_DENIED.some((re) => re.test(pathname));
  }
  if (pathname.startsWith("/api/")) return !NURSE_API_DENIED.some((re) => re.test(pathname));
  return NURSE_PAGES.some((re) => re.test(pathname));
}
