// Popis chyb spojení s Raspberry Pi pro proxy a stránku Nastavení.
/** Srozumitelný popis chyby spojení s Pi (bez adresy, ta se na veřejnost nedostane). */
export function describeFetchError(err: unknown): { code: string; detail: string } {
  const e = err as { name?: string; cause?: { code?: string; errors?: { code?: string }[] } };
  const code = e?.cause?.code ?? e?.cause?.errors?.[0]?.code ?? (e?.name === "TimeoutError" ? "ETIMEDOUT" : e?.name ?? "UNKNOWN");
  const hint: Record<string, string> = {
    ENOTFOUND: "Adresa Raspberry Pi se nenašla. Zkontrolujte BACKEND_URL na Vercelu (host, bez cesty).",
    EAI_AGAIN: "DNS adresy Raspberry Pi neodpovídá. Zkontrolujte BACKEND_URL na Vercelu.",
    ECONNREFUSED: "Raspberry Pi odmítlo spojení. Neběží backend nebo tunel (tailscale funnel status).",
    ECONNRESET: "Spojení s Raspberry Pi bylo přerušeno. Zkontrolujte tunel a backend.",
    ETIMEDOUT: "Raspberry Pi neodpovědělo včas. Je zapnuté a připojené k internetu? Běží tunel?",
    TimeoutError: "Raspberry Pi neodpovědělo včas. Je zapnuté a připojené k internetu? Běží tunel?",
    CERT_HAS_EXPIRED: "Certifikát adresy Raspberry Pi je neplatný.",
    UND_ERR_CONNECT_TIMEOUT: "Raspberry Pi neodpovědělo včas. Je zapnuté a připojené k internetu? Běží tunel?",
  };
  return { code, detail: hint[code] ?? `Spojení s Raspberry Pi selhalo (${code}). Zkontrolujte tunel a BACKEND_URL.` };
}
