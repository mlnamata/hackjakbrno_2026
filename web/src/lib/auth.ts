// Demo přihlášení personálu (docs/04 §8): jedno sdílené heslo DEMO_PASSWORD, httpOnly cookie s odvozeným tokenem.
// Bez DEMO_PASSWORD (lokální vývoj) je přihlášení vypnuté. Tablet a pacientská aplikace jdou přes jednorázový token v URL.
export const COOKIE = "sf_session";

export async function sessionToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`somnoflow:v1:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
