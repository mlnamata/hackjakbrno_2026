// Účel aplikace (přepínač na přihlášení a v menu): Spánek = digitální spánkové centrum (plná aplikace),
// Cukr = náhled modulu diabetologie (data ze senzorů glukózy, CGM) na stejném jádru. Volba se pamatuje v cookie
// (není bezpečnostní, jen předvyplní přihlášení); který účel právě běží, určuje adresa (/diabetes = Cukr).
export type Purpose = "sleep" | "sugar";

/** Modul Cukr je zatím skrytý: míříme jen na spánková centra. Přepínač i stránky /diabetes se ukážou po změně na true. */
export const SUGAR_ENABLED = false;

export const PURPOSE_COOKIE = "cf_purpose";

export const PURPOSES: Record<Purpose, { label: string; title: string; home: string; intro: string; preview: boolean }> = {
  sleep: {
    label: "Spánek",
    title: "Digitální spánkové centrum",
    home: "/",
    intro: "Digitální spánkové centrum: jeden datový tok od dotazníku po zprávu do nemocničního systému.",
    preview: false,
  },
  sugar: {
    label: "Cukr",
    title: "Diabetologie",
    home: "/diabetes",
    intro: "Diabetologie na stejném jádru: data ze senzorů glukózy (CGM), čas v cílovém rozmezí a pacienti k posouzení. Náhled na syntetických datech.",
    preview: true,
  },
};

export const parsePurpose = (v: string | null | undefined): Purpose => (SUGAR_ENABLED && v === "sugar" ? "sugar" : "sleep");

/** Účel podle adresy stránky: vše pod /diabetes je Cukr, zbytek Spánek. */
export const purposeFromPath = (path: string | null | undefined): Purpose =>
  SUGAR_ENABLED && path && (path === "/diabetes" || path.startsWith("/diabetes/")) ? "sugar" : "sleep";

/** Zapamatovat volbu na zařízení (rok). */
export function rememberPurpose(p: Purpose) {
  try { document.cookie = `${PURPOSE_COOKIE}=${p}; Path=/; Max-Age=${365 * 24 * 3600}; SameSite=Lax`; } catch { /* bez cookies */ }
}
