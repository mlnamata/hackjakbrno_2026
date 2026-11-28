// Mobilní aplikace pacienta: zapamatovaný odkaz v telefonu (po QR kódu nebo přihlášení přes Identitu občana).
const KEY = "sf-app-token";
export const rememberAppToken = (t: string) => { try { if (!t.startsWith("demo-")) localStorage.setItem(KEY, t); } catch { /* bez úložiště */ } };
export const rememberedAppToken = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const forgetAppToken = () => { try { localStorage.removeItem(KEY); } catch { /* bez úložiště */ } };

/** Manifest PWA pacienta: ikona na ploše otevře přímo aplikaci (ne přihlášení personálu). */
export function patientManifest(startUrl: string) {
  return {
    name: "ClinicFlow – moje terapie", short_name: "ClinicFlow", description: "Vaše terapie spánkové apnoe, hodnoty a zprávy z ambulance",
    start_url: startUrl, scope: "/pacient", display: "standalone", orientation: "portrait", lang: "cs",
    background_color: "#f4f6f9", theme_color: "#1e4bb8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
