// Offline fronta tabletu: odpovědi, které se nepodařilo odeslat (výpadek Wi-Fi nebo Pi), čekají v localStorage
// a odešlou se, jakmile je spojení. Jedna fronta pro všechny relace, aby ji dosypal i kiosk po vrácení tabletu.
// Token je jednorázový: 410 (už použitý / vypršel), 404 a 422 se znovu neposílají, položka se zahodí.

export type QueuedSubmit = { token: string; payload: unknown; queued_at: string };

const KEY = "sf-queue";
const LEGACY_PREFIX = "sf-queue-"; // starší verze ukládala sf-queue-<token>
export const QUEUE_EVENT = "sf-queue-change";

function read(): QueuedSubmit[] {
  try {
    const items: QueuedSubmit[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    // převod starých klíčů na jednu frontu
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(LEGACY_PREFIX)) continue;
      const raw = localStorage.getItem(k);
      localStorage.removeItem(k);
      if (raw) items.push({ token: k.slice(LEGACY_PREFIX.length), payload: JSON.parse(raw), queued_at: new Date().toISOString() });
    }
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function write(items: QueuedSubmit[]) {
  try {
    if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
    else localStorage.removeItem(KEY);
  } catch { /* bez úložiště */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_EVENT));
}

export function enqueue(token: string, payload: unknown): boolean {
  const items = read().filter((i) => i.token !== token); // jeden token = jedna odpověď
  items.push({ token, payload, queued_at: new Date().toISOString() });
  write(items);
  return read().some((i) => i.token === token); // false = úložiště nedostupné (anonymní režim Safari)
}

export const pendingCount = (): number => read().length;

export type SendResult = { ok: true; body: Record<string, unknown> } | { ok: false; fatal: boolean; status: number };

/** Jedno odeslání odpovědí. fatal = nemá smysl opakovat (token použitý/neplatný, chybná data). */
export async function sendSubmit(token: string, payload: unknown): Promise<SendResult> {
  try {
    const res = await fetch(`/api/v1/kiosk/sessions/${encodeURIComponent(token)}/submit`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, body };
    return { ok: false, fatal: [404, 410, 422].includes(res.status), status: res.status };
  } catch {
    return { ok: false, fatal: false, status: 0 };
  }
}

let flushing: Promise<{ sent: number; left: number }> | null = null;

/** Pokusí se odeslat celou frontu. Souběžná volání sdílí jeden běh (žádné dvojí odeslání). */
export function flushQueue(): Promise<{ sent: number; left: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    for (const item of read()) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) break;
      const r = await sendSubmit(item.token, item.payload);
      if (r.ok || r.fatal) {
        if (r.ok) sent++;
        else console.warn(`Offline fronta: odpověď pro relaci zahozena (HTTP ${r.status}).`);
        write(read().filter((i) => i.token !== item.token));
      } else break; // spojení pořád chybí, zkusíme později
    }
    return { sent, left: read().length };
  })().finally(() => { flushing = null; });
  return flushing;
}
