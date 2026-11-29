// Změny stavu žádosti o pomůcky, které udělal personál v tomto okně (tlačítka na Přehledu, ePoukaz, předpis z katalogu).
// Toast je nehlásí: kdo změnu udělal, o ní ví. Hlásí se změny odjinud (pacient, kolega na jiném počítači).
const TTL_MS = 2 * 60_000;
const own = new Map<number, { status: string; at: number }>();

export function noteOwnAidChange(id: number | null | undefined, status: string) {
  if (id) own.set(id, { status, at: Date.now() });
}

/** true = změnu udělalo toto okno (a záznam se spotřebuje). */
export function takeOwnAidChange(id: number, status: string): boolean {
  const o = own.get(id);
  if (!o) return false;
  own.delete(id);
  return o.status === status && Date.now() - o.at < TTL_MS;
}
