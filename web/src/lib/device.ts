// Štítek tohoto zařízení (např. „Ambulance 2 – tablet“), uložený jen v tomto prohlížeči. Posílá se s QR relací
// a ukazuje se v přehledu odeslaných dotazníků.
const KEY = "sf-device";
export const getDevice = (): string => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
export const setDevice = (v: string) => {
  try {
    if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY);
  } catch { /* bez úložiště */ }
};

// Režim tablet (/tablet): nastavuje se v Nastavení → Tento tablet. Zařízení si pamatuje název (a id od backendu).
export const TABLET_KEY = "sf-tablet";
export function setTabletMode(name: string) {
  try { localStorage.setItem(TABLET_KEY, JSON.stringify({ name })); } catch { /* bez úložiště */ }
  setDevice(name);
}
