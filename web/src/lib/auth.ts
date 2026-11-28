import { createHmac, timingSafeEqual } from "node:crypto";

export const STAFF_COOKIE = "somnoflow_staff";

export function computeStaffCookieValue(password: string): string {
  return createHmac("sha256", password).update("somnoflow-staff-v1").digest("hex");
}

export function isStaffAuthConfigured(): boolean {
  return process.env.ENFORCE_STAFF_AUTH === "1" && Boolean(process.env.DEMO_PASSWORD?.trim());
}

export function verifyStaffPassword(candidate: string): boolean {
  const expected = process.env.DEMO_PASSWORD?.trim();
  if (!expected) return true;
  const a = Buffer.from(computeStaffCookieValue(candidate), "utf8");
  const b = Buffer.from(computeStaffCookieValue(expected), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hasValidStaffCookie(cookieValue: string | undefined): boolean {
  if (!isStaffAuthConfigured()) return true;
  const expected = process.env.DEMO_PASSWORD!.trim();
  if (!cookieValue) return false;
  const a = Buffer.from(cookieValue, "utf8");
  const b = Buffer.from(computeStaffCookieValue(expected), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Veřejné (pacientské a systémové) API cesty, které fungují bez přihlášení personálu:
 * - GET /api/v1/health (monitoring, smoke test)
 * - GET /api/v1/kiosk/sessions/{token} a POST /api/v1/kiosk/sessions/{token}/submit (iPad/telefon pacienta a poroty)
 *   POZOR: POST /api/v1/kiosk/sessions (založení relace sestrou) ZŮSTÁVÁ chráněné!
 * - GET /api/v1/patient-app/{token}/summary a /notifications (pacientská PWA s tokenem)
 */
export function isPublicApiPath(method: string, segments: string[]): boolean {
  const m = method.toUpperCase();
  if (segments[0] !== "v1") return false;
  if (m === "GET" && segments.length === 2 && segments[1] === "health") return true;
  if (segments[1] === "kiosk" && segments[2] === "sessions") {
    if (m === "GET" && segments.length === 4 && segments[3].length > 0) return true;
    if (m === "POST" && segments.length === 5 && segments[3].length > 0 && segments[4] === "submit") return true;
  }
  if (
    m === "GET" &&
    segments.length === 4 &&
    segments[1] === "patient-app" &&
    segments[2].length > 0 &&
    (segments[3] === "summary" || segments[3] === "notifications")
  ) {
    return true;
  }
  return false;
}
