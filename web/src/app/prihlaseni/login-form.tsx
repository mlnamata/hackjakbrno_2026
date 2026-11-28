"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<"doctor" | "nurse">("doctor");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isTablet, setIsTablet] = useState(false); // toto zařízení se přihlásí do režimu tablet (/tablet) pod zadaným názvem
  const [tabletName, setTabletName] = useState("");

  async function enter(kind: "staff" | "demo") {
    const tname = tabletName.replace(/\s+/g, " ").trim();
    if (isTablet && !tname) { setError("Zadejte název tabletu."); return; }
    setBusy(true); setError(null);
    try {
      const r = kind === "demo"
        ? await fetch("/api/auth/demo", { method: "POST" }) // demo: bez hesla, omezená práva, syntetická data
        : await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, password }) });
      if (r.ok) {
        if (isTablet) { // tablet si název pamatuje, /tablet ho zaregistruje a začne čekat na pokyn personálu
          try { localStorage.setItem("sf-tablet", JSON.stringify({ name: tname })); localStorage.setItem("sf-device", tname); } catch { /* bez úložiště */ }
          router.push("/tablet");
          return;
        }
        const next = params.get("next");
        router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        return;
      }
      setError(r.status === 401 ? "Nesprávné heslo." : kind === "demo" ? "Demo vstup je vypnutý." : "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch {
      setError("Server neodpovídá.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-6 flex flex-col gap-3">
      <form onSubmit={(e) => { e.preventDefault(); void enter("staff"); }} className="flex flex-col gap-3">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-1 text-sm font-semibold">Přihlásit jako</legend>
          {([["doctor", "Lékař"], ["nurse", "Sestra"]] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={role === v} onClick={() => setRole(v)}
              className={`min-h-12 rounded-lg border text-[15px] font-semibold ${role === v ? "border-primary bg-primary text-white" : "border-line bg-white text-primary hover:bg-primary-soft"}`}>{l}</button>
          ))}
        </fieldset>
        <label className="mt-1 flex min-h-12 items-center gap-3 rounded-lg border border-line px-4 text-[15px] font-semibold">
          <input type="checkbox" checked={isTablet} onChange={(e) => setIsTablet(e.target.checked)} data-testid="login-tablet" className="size-5" />
          Toto zařízení je tablet
        </label>
        {isTablet && (
          <>
            <label htmlFor="tname" className="text-sm font-semibold">Název tabletu</label>
            <input id="tname" value={tabletName} onChange={(e) => setTabletName(e.target.value)} maxLength={40} placeholder="např. Ambulance 2" data-testid="login-tablet-name"
              className="h-12 rounded-lg border border-line px-4 text-[16px]" />
          </>
        )}
        <label htmlFor="pw" className="mt-1 text-sm font-semibold">Heslo</label>
        <input
          id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
          aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
          className="h-12 rounded-lg border border-line px-4 text-[16px]"
        />
        <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-[15px] font-semibold text-white hover:opacity-85 disabled:opacity-60">
          {busy ? "Přihlašuji…" : isTablet ? "Přihlásit tablet" : "Přihlásit"}
        </button>
      </form>
      {error && <p id="pw-err" role="alert" className="text-sm font-medium text-red-800">{error}</p>}
      <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true"><span className="h-px flex-1 bg-line" />nebo<span className="h-px flex-1 bg-line" /></div>
      <button type="button" disabled={busy} onClick={() => void enter("demo")}
        className="h-12 rounded-lg border border-primary bg-white text-[15px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
        Přihlásit do dema
      </button>
      <p className="text-center text-sm text-muted">Bez hesla, na syntetických datech.</p>
    </div>
  );
}
