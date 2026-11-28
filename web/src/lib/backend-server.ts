// Volání backendu na Pi přímo ze serveru webu (route handlery), s tokenem BACKEND_TOKEN. Nikdy z prohlížeče.
export async function backendFetch(path: string, init: RequestInit = {}): Promise<Response | null> {
  const base = process.env.BACKEND_URL?.trim();
  if (!base) return null;
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  if (process.env.BACKEND_TOKEN) headers.set("authorization", `Bearer ${process.env.BACKEND_TOKEN}`);
  try {
    return await fetch(`${base.replace(/\/+$/, "")}/api/v1${path}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  } catch {
    return null; // Pi nedostupné: přihlásí se jen účty z prostředí
  }
}
