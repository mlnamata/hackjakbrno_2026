"use client";

// Přihlášení co nejjednodušší (požadavek ambulance):
// - Tablet se nepřihlašuje: zaškrtne „Toto zařízení je tablet“, zadá název a hned čeká na dotazník. Zařízení si to
//   pamatuje, a když se znovu otevře přihlášení (např. z ikony na ploše), vrátí se samo do režimu tablet.
// - Personál: zapamatovaná role a „Zapamatovat na tomto zařízení“ (30 dní), takže se nepřihlašuje každý den.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { TABLET_KEY, setTabletMode } from "@/lib/device";

const ROLE_KEY = "sf-login-role";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bez úložiště */ } };

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState<"doctor" | "nurse">("doctor");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [isTablet, setIsTablet] = useState(false);
  const [tabletName, setTabletName] = useState("");

  useEffect(() => {
    // zařízení už je tablet → rovnou do režimu tablet, nikdo nic nezadává (zrušit jde na tabletu „Pro personál“)
    if (read(TABLET_KEY) && params.get("tablet") !== "0") { router.replace("/tablet"); return; }
    const r = read(ROLE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage je jen v prohlížeči
    if (r === "doctor" || r === "nurse") setRole(r);
  }, [router, params]);

  function startTablet() {
    const tname = tabletName.replace(/\s+/g, " ").trim();
    if (!tname) { setError("Zadejte název tabletu."); return; }
    setTabletMode(tname);
    router.push("/tablet");
  }

  async function enter(kind: "staff" | "demo") {
    setBusy(true); setError(null);
    try {
      const r = kind === "demo"
        ? await fetch("/api/auth/demo", { method: "POST" }) // demo: bez hesla, omezená práva, syntetická data
        : await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, password, remember }) });
      if (r.ok) {
        if (kind === "staff") write(ROLE_KEY, role);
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
      <form onSubmit={(e) => { e.preventDefault(); if (isTablet) startTablet(); else void enter("staff"); }} className="flex flex-col gap-3">
        <label className="flex min-h-12 items-center gap-3 rounded-lg border border-line px-4 text-[15px] font-semibold">
          <input type="checkbox" checked={isTablet} onChange={(e) => { setIsTablet(e.target.checked); setError(null); }} data-testid="login-tablet" className="size-5" />
          Toto zařízení je tablet
        </label>
        {isTablet ? (
          <>
            <label htmlFor="tname" className="text-sm font-semibold">Název tabletu</label>
            <input id="tname" value={tabletName} onChange={(e) => setTabletName(e.target.value)} maxLength={40} placeholder="např. Ambulance 2" data-testid="login-tablet-name" autoFocus
              className="h-12 rounded-lg border border-line px-4 text-[16px]" />
            <p className="text-sm text-muted">Tablet se nepřihlašuje. Jednou ho pojmenujete a už jen čeká, až mu personál pošle dotazník.</p>
            <button type="submit" className="h-12 rounded-lg bg-primary text-[15px] font-semibold text-white hover:opacity-85">Spustit tablet</button>
          </>
        ) : (
          <>
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1 text-sm font-semibold">Přihlásit jako</legend>
              {([["doctor", "Lékař"], ["nurse", "Sestra"]] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={role === v} onClick={() => setRole(v)}
                  className={`min-h-12 rounded-lg border text-[15px] font-semibold ${role === v ? "border-primary bg-primary text-white" : "border-line bg-white text-primary hover:bg-primary-soft"}`}>{l}</button>
              ))}
            </fieldset>
            <label htmlFor="pw" className="mt-1 text-sm font-semibold">Heslo</label>
            <input
              id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
              aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
              className="h-12 rounded-lg border border-line px-4 text-[16px]"
            />
            <label className="flex min-h-11 items-center gap-3 text-[15px]">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5" data-testid="login-remember" />
              Zapamatovat na tomto zařízení (30 dní)
            </label>
            <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-[15px] font-semibold text-white hover:opacity-85 disabled:opacity-60">
              {busy ? "Přihlašuji…" : "Přihlásit"}
            </button>
          </>
        )}
      </form>
      {error && <p id="pw-err" role="alert" className="text-sm font-medium text-red-800">{error}</p>}
      {!isTablet && (
        <>
          <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true"><span className="h-px flex-1 bg-line" />nebo<span className="h-px flex-1 bg-line" /></div>
          <button type="button" disabled={busy} onClick={() => void enter("demo")}
            className="h-12 rounded-lg border border-primary bg-white text-[15px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
            Přihlásit do dema
          </button>
          <p className="text-center text-sm text-muted">Bez hesla, na syntetických datech.</p>
        </>
      )}
    </div>
  );
}
