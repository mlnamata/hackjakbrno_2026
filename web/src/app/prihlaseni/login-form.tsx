"use client";

// Přihlášení personálu: jméno a heslo, role (lékař / sestra) se určí podle účtu, nevybírá se.
// - „Zapamatovat na tomto zařízení“ (30 dní), poslední jméno si prohlížeč pamatuje.
// - Tablet se přihlašuje tady, bez hesla (požadavek ambulance): „Toto zařízení je tablet“ + název → čeká na dotazník.
//   Stejně jde i z Nastavení → Tento tablet. Když už zařízení tabletem je, přihlášení ho vrátí rovnou do čekání.
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { TABLET_KEY, setTabletMode } from "@/lib/device";

const USER_KEY = "sf-login-user";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* bez úložiště */ } };

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [isTablet, setIsTablet] = useState(false);
  const [tabletName, setTabletName] = useState("");

  useEffect(() => {
    // zařízení už je tablet → rovnou do režimu tablet (zrušit jde na tabletu „Pro personál“)
    if (read(TABLET_KEY) && params.get("tablet") !== "0") { router.replace("/tablet"); return; }
    const u = read(USER_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage je jen v prohlížeči
    if (u) setUsername(u);
  }, [router, params]);

  function startTablet() {
    const name = tabletName.replace(/\s+/g, " ").trim();
    if (!name) { setError("Zadejte název tabletu."); return; }
    setTabletMode(name);
    router.push("/tablet");
  }

  async function enter(kind: "staff" | "demo") {
    setBusy(true); setError(null);
    try {
      const r = kind === "demo"
        ? await fetch("/api/auth/demo", { method: "POST" }) // demo: bez hesla, omezená práva, syntetická data
        : await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password, remember }) });
      if (r.ok) {
        if (kind === "staff") write(USER_KEY, username.trim());
        const next = params.get("next");
        router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        return;
      }
      setError(r.status === 401 ? "Nesprávné jméno nebo heslo." : kind === "demo" ? "Demo vstup je vypnutý." : "Přihlášení se nepodařilo, zkuste to znovu.");
    } catch {
      setError("Server neodpovídá.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-6 flex flex-col gap-3">
      <form onSubmit={(e) => { e.preventDefault(); if (isTablet) startTablet(); else void enter("staff"); }} className="flex flex-col gap-3">
        <label className="flex min-h-12 items-center gap-3 rounded-md border border-line px-4 text-[15px] font-semibold">
          <input type="checkbox" checked={isTablet} onChange={(e) => { setIsTablet(e.target.checked); setError(null); }} data-testid="login-tablet" className="size-5" />
          Toto zařízení je tablet
        </label>
        {isTablet ? (
          <>
            <label htmlFor="tname" className="text-sm font-semibold">Název tabletu</label>
            <input id="tname" value={tabletName} onChange={(e) => setTabletName(e.target.value)} maxLength={40} placeholder="např. Ambulance 2" autoFocus data-testid="login-tablet-name"
              className="h-12 rounded-md border border-line px-4 text-[16px]" />
            <p className="text-sm text-muted">Tablet se nepřihlašuje heslem. Jednou ho pojmenujete a pak jen čeká, až mu personál pošle dotazník.</p>
            <button type="submit" disabled={!tabletName.trim()} className="h-12 rounded-md bg-primary text-[15px] font-semibold text-white hover:brightness-110 disabled:opacity-60">Spustit tablet</button>
          </>
        ) : (
        <>
        <label htmlFor="user" className="text-sm font-semibold">Přihlašovací jméno</label>
        <input
          id="user" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)}
          placeholder="např. horakova, sestra nebo lekar"
          aria-describedby="user-hint" placeholder="např. lekar nebo sestra"
          className="h-12 rounded-md border border-line px-4 text-[16px]"
        />
        <p id="user-hint" className="-mt-1 text-[0.85rem] text-muted">Výchozí účty: <strong>lekar</strong>, <strong>sestra</strong>{" "}(heslo stejné jako dřív). Vlastní účet vám založí správce.</p>
        <label htmlFor="pw" className="mt-1 text-sm font-semibold">Heslo</label>
        <input
          id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
          aria-describedby={error ? "pw-err" : undefined} aria-invalid={error ? true : undefined}
          className="h-12 rounded-md border border-line px-4 text-[16px]"
        />
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5" data-testid="login-remember" />
          Zapamatovat na tomto zařízení (30 dní)
        </label>
        <button type="submit" disabled={busy || !username.trim() || !password} className="h-12 rounded-md bg-primary text-[15px] font-semibold text-white hover:brightness-110 disabled:opacity-60">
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
            className="h-12 rounded-md border border-primary bg-white text-[15px] font-semibold text-primary hover:bg-primary-soft disabled:opacity-60">
            Přihlásit do dema
          </button>
          <p className="text-center text-sm text-muted">Bez hesla, na syntetických datech.</p>
        </>
      )}
    </div>
  );
}
