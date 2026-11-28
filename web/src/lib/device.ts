// Štítek tohoto zařízení (např. „Ambulance 2 – tablet“), uložený jen v tomto prohlížeči. Posílá se s QR relací
// a ukazuje se v přehledu odeslaných dotazníků.
const KEY = "sf-device";
export const getDevice = (): string => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
export const setDevice = (v: string) => {
  try {
    if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY);
  } catch { /* bez úložiště */ }
};
