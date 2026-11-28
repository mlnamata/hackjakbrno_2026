// Volání backendu přes same-origin proxy /api/* (token přidá server). Při výpadku Pi nebo v offline režimu
// (NEXT_PUBLIC_DEMO_OFFLINE=1) vrací GET dotazy uložené ukázkové odpovědi z /mock (shared/contracts/examples).

const OFFLINE = process.env.NEXT_PUBLIC_DEMO_OFFLINE === "1";

const MOCK: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^\/patients\?.*|^\/patients$/, () => "patients.json"],
  [/^\/patients\/(S\d+)$/, (m) => `patient-${m[1]}.json`],
  [/^\/patients\/(S\d+)\/timeline$/, (m) => `timeline-${m[1]}.json`],
  [/^\/patients\/(S\d+)\/observations.*$/, (m) => `observations-${m[1]}.json`],
  [/^\/patients\/(S\d+)\/pap\/nightly.*$/, (m) => `pap-nightly-${m[1]}.json`],
  [/^\/patients\/(S\d+)\/pap\/summary.*$/, (m) => `pap-summary-${m[1]}.json`],
  [/^\/alerts.*$/, () => "alerts.json"],
  [/^\/analytics\/overview$/, () => "analytics-overview.json"],
  [/^\/patient-app\/demo-(S\d+)\/summary$/, (m) => `patient-app-summary-${m[1]}.json`],
];

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) {
    super(message);
  }
}

async function mock<T>(path: string): Promise<T> {
  for (const [re, file] of MOCK) {
    const m = path.match(re);
    if (m) {
      const r = await fetch(`/mock/${file(m)}`);
      if (r.ok) return (await r.json()) as T;
    }
  }
  throw new ApiError(503, "Backend nedostupný a pro tuto stránku nejsou offline data.");
}

export let lastSource: "live" | "offline" = "live";

/** GET při přechodném výpadku Pi (restart po nasazení, 502/503/504 nebo přerušené spojení) zkusí ještě dvakrát
 *  s krátkou prodlevou, teprve potom web přepne na offline data nebo ukáže chybu. Zápisy se neopakují. */
async function fetchRetrying(url: string, init: RequestInit, method: string): Promise<Response> {
  const delays = method === "GET" ? [600, 1500] : [];
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, init);
      if (![502, 503, 504].includes(r.status) || i >= delays.length) return r;
    } catch (e) {
      if (i >= delays.length) throw e;
    }
    await new Promise((res) => setTimeout(res, delays[i]));
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  if (OFFLINE && method === "GET") {
    lastSource = "offline";
    return mock<T>(path);
  }
  try {
    const r = await fetchRetrying(`/api/v1${path}`, { cache: "no-store", ...init }, method);
    const body = r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text();
    if (!r.ok) {
      if (method === "GET" && r.status >= 500) {
        lastSource = "offline";
        return mock<T>(path);
      }
      const detail = typeof body === "object" && body ? (body.detail ?? body.error) : body;
      const code = typeof detail === "string" ? detail : (detail && typeof detail === "object" && "error" in detail ? String(detail.error) : `HTTP ${r.status}`);
      throw new ApiError(r.status, code, detail);
    }
    lastSource = "live";
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (method === "GET") {
      lastSource = "offline";
      return mock<T>(path);
    }
    throw new ApiError(0, e instanceof Error ? e.message : String(e));
  }
}

export const postJson = <T,>(path: string, body: unknown, method = "POST") =>
  api<T>(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function czDate(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)}. ${Number(m)}. ${y}`;
}

export const fmt = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? "–" : v.toLocaleString("cs-CZ", { maximumFractionDigits: digits });
